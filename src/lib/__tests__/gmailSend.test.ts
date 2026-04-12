import { describe, it, expect } from 'vitest';
import { buildReplyRaw, interpolateTemplate } from '../gmailSend.js';
import type { ReplyOptions } from '../gmailSend.js';

function decodeRaw(raw: string): string {
  // Reverse base64url to utf-8
  let b64 = raw.replace(/-/g, '+').replace(/_/g, '/');
  while (b64.length % 4) b64 += '=';
  return Buffer.from(b64, 'base64').toString('utf-8');
}

const baseOptions: ReplyOptions = {
  to: 'sender@example.com',
  subject: 'Hello',
  bodyText: 'Thanks for your email!',
  inReplyTo: '<msg-123@mail.example.com>',
  references: '<msg-123@mail.example.com>',
  threadId: 'thread-1',
};

describe('buildReplyRaw', () => {
  it('produces valid RFC 2822 with correct headers', () => {
    const raw = buildReplyRaw(baseOptions, 'me@example.com');
    const decoded = decodeRaw(raw);

    expect(decoded).toContain('From: me@example.com');
    expect(decoded).toContain('To: sender@example.com');
    expect(decoded).toContain('Subject: Re: Hello');
    expect(decoded).toContain('Content-Type: text/plain; charset="UTF-8"');
    expect(decoded).toContain('In-Reply-To: <msg-123@mail.example.com>');
    expect(decoded).toContain('References: <msg-123@mail.example.com>');
    expect(decoded).toContain('Thanks for your email!');
  });

  it('does not double-prefix Re:', () => {
    const opts = { ...baseOptions, subject: 'Re: Already prefixed' };
    const decoded = decodeRaw(buildReplyRaw(opts, 'me@example.com'));
    expect(decoded).toContain('Subject: Re: Already prefixed');
    expect(decoded).not.toContain('Subject: Re: Re:');
  });

  it('omits In-Reply-To when empty', () => {
    const opts = { ...baseOptions, inReplyTo: '', references: '' };
    const decoded = decodeRaw(buildReplyRaw(opts, 'me@example.com'));
    expect(decoded).not.toContain('In-Reply-To:');
    expect(decoded).not.toContain('References:');
  });

  it('handles Unicode in body', () => {
    const opts = { ...baseOptions, bodyText: 'Merci beaucoup! 🎉' };
    const decoded = decodeRaw(buildReplyRaw(opts, 'me@example.com'));
    expect(decoded).toContain('Merci beaucoup! 🎉');
  });

  it('returns base64url without padding', () => {
    const raw = buildReplyRaw(baseOptions, 'me@example.com');
    expect(raw).not.toContain('+');
    expect(raw).not.toContain('/');
    expect(raw).not.toContain('=');
  });
});

describe('interpolateTemplate', () => {
  it('replaces known variables', () => {
    const result = interpolateTemplate(
      'Hi {{senderName}}, got your email about "{{subject}}".',
      { senderName: 'Alice', senderEmail: 'alice@example.com', subject: 'Meeting' },
    );
    expect(result).toBe('Hi Alice, got your email about "Meeting".');
  });

  it('leaves unknown variables untouched', () => {
    const result = interpolateTemplate('Hello {{unknown}}!', { senderName: 'Alice' });
    expect(result).toBe('Hello {{unknown}}!');
  });

  it('handles empty template', () => {
    expect(interpolateTemplate('', { senderName: 'Alice' })).toBe('');
  });

  it('handles template with no variables', () => {
    expect(interpolateTemplate('Plain text', {})).toBe('Plain text');
  });

  it('replaces multiple occurrences of same variable', () => {
    const result = interpolateTemplate('{{senderName}} said hi. Thanks {{senderName}}!', {
      senderName: 'Bob',
    });
    expect(result).toBe('Bob said hi. Thanks Bob!');
  });
});

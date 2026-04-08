import { describe, it, expect } from 'vitest';
import { gmail_v1 } from 'googleapis';
import { gmailMessageToEmailMessage } from '../gmailAdapter.js';

type Schema$Message = gmail_v1.Schema$Message;
type Schema$MessagePart = gmail_v1.Schema$MessagePart;

function toBase64Url(text: string): string {
  return Buffer.from(text, 'utf-8').toString('base64url');
}

function makeHeaders(
  overrides: Record<string, string> = {},
): gmail_v1.Schema$MessagePartHeader[] {
  const defaults: Record<string, string> = {
    From: 'Alice <alice@example.com>',
    To: 'bob@example.com',
    Subject: 'Test Subject',
    ...overrides,
  };
  return Object.entries(defaults).map(([name, value]) => ({ name, value }));
}

function makePlainMessage(overrides: Partial<Schema$Message> = {}): Schema$Message {
  return {
    id: 'msg-123',
    payload: {
      headers: makeHeaders(),
      mimeType: 'text/plain',
      body: { data: toBase64Url('Hello, this is plain text.') },
      parts: [],
    },
    ...overrides,
  };
}

function makeMultipartMessage(
  parts: Schema$MessagePart[],
  headerOverrides: Record<string, string> = {},
  msgOverrides: Partial<Schema$Message> = {},
): Schema$Message {
  return {
    id: 'msg-456',
    payload: {
      headers: makeHeaders(headerOverrides),
      mimeType: 'multipart/mixed',
      body: {},
      parts,
    },
    ...msgOverrides,
  };
}

// --- Basic extraction ---

describe('gmailMessageToEmailMessage', () => {
  it('extracts fields from a plain text message', () => {
    const result = gmailMessageToEmailMessage(makePlainMessage());

    expect(result.id).toBe('msg-123');
    expect(result.from).toBe('Alice <alice@example.com>');
    expect(result.to).toEqual(['bob@example.com']);
    expect(result.subject).toBe('Test Subject');
    expect(result.bodyText).toBe('Hello, this is plain text.');
    expect(result.hasAttachment).toBe(false);
  });

  it('lowercases header keys', () => {
    const result = gmailMessageToEmailMessage(makePlainMessage());
    expect(result.headers['from']).toBe('Alice <alice@example.com>');
    expect(result.headers['subject']).toBe('Test Subject');
    expect(result.headers['From']).toBeUndefined();
  });

  // --- Multiple recipients ---

  it('splits multiple To recipients', () => {
    const msg = makePlainMessage({
      payload: {
        headers: makeHeaders({ To: 'bob@example.com, carol@example.com,  dave@test.org ' }),
        mimeType: 'text/plain',
        body: { data: toBase64Url('body') },
      },
    });
    const result = gmailMessageToEmailMessage(msg);
    expect(result.to).toEqual(['bob@example.com', 'carol@example.com', 'dave@test.org']);
  });

  // --- HTML-only fallback ---

  it('falls back to stripped HTML when no text/plain part', () => {
    const msg = makeMultipartMessage([
      {
        mimeType: 'text/html',
        body: { data: toBase64Url('<p>Hello <b>World</b></p>') },
      },
    ]);
    const result = gmailMessageToEmailMessage(msg);
    expect(result.bodyText).toContain('Hello');
    expect(result.bodyText).toContain('World');
    expect(result.bodyText).not.toContain('<p>');
  });

  // --- Multipart with plain text preferred ---

  it('prefers text/plain over text/html in multipart/alternative', () => {
    const msg = makeMultipartMessage([
      {
        mimeType: 'multipart/alternative',
        body: {},
        parts: [
          {
            mimeType: 'text/plain',
            body: { data: toBase64Url('Plain version') },
          },
          {
            mimeType: 'text/html',
            body: { data: toBase64Url('<p>HTML version</p>') },
          },
        ],
      },
    ]);
    const result = gmailMessageToEmailMessage(msg);
    expect(result.bodyText).toBe('Plain version');
  });

  // --- Nested multipart ---

  it('finds text/plain in deeply nested multipart structure', () => {
    const msg = makeMultipartMessage([
      {
        mimeType: 'multipart/alternative',
        body: {},
        parts: [
          {
            mimeType: 'multipart/related',
            body: {},
            parts: [
              {
                mimeType: 'text/plain',
                body: { data: toBase64Url('Deep plain text') },
              },
            ],
          },
        ],
      },
    ]);
    const result = gmailMessageToEmailMessage(msg);
    expect(result.bodyText).toBe('Deep plain text');
  });

  // --- Attachment detection ---

  it('detects attachments by filename', () => {
    const msg = makeMultipartMessage([
      {
        mimeType: 'text/plain',
        body: { data: toBase64Url('See attached') },
      },
      {
        mimeType: 'application/pdf',
        filename: 'report.pdf',
        body: { attachmentId: 'att-1' },
      },
    ]);
    const result = gmailMessageToEmailMessage(msg);
    expect(result.hasAttachment).toBe(true);
    expect(result.bodyText).toBe('See attached');
  });

  it('returns hasAttachment false when no attachments', () => {
    const msg = makePlainMessage();
    expect(gmailMessageToEmailMessage(msg).hasAttachment).toBe(false);
  });

  // --- Missing / edge cases ---

  it('handles missing headers gracefully', () => {
    const msg: Schema$Message = {
      id: 'msg-empty',
      payload: {
        headers: [],
        mimeType: 'text/plain',
        body: { data: toBase64Url('body') },
      },
    };
    const result = gmailMessageToEmailMessage(msg);
    expect(result.from).toBe('');
    expect(result.to).toEqual([]);
    expect(result.subject).toBe('');
  });

  it('handles missing payload', () => {
    const msg: Schema$Message = { id: 'msg-no-payload' };
    const result = gmailMessageToEmailMessage(msg);
    expect(result.id).toBe('msg-no-payload');
    expect(result.from).toBe('');
    expect(result.bodyText).toBe('');
    expect(result.to).toEqual([]);
    expect(result.hasAttachment).toBe(false);
  });

  it('handles null message id', () => {
    const msg: Schema$Message = {
      payload: {
        headers: makeHeaders(),
        mimeType: 'text/plain',
        body: { data: toBase64Url('text') },
      },
    };
    const result = gmailMessageToEmailMessage(msg);
    expect(result.id).toBe('');
  });

  // --- Base64url decoding ---

  it('decodes base64url with special characters', () => {
    const text = 'Unicode: \u00e9\u00e8\u00ea \u2014 special chars & symbols < > "';
    const msg = makePlainMessage({
      payload: {
        headers: makeHeaders(),
        mimeType: 'text/plain',
        body: { data: toBase64Url(text) },
      },
    });
    const result = gmailMessageToEmailMessage(msg);
    expect(result.bodyText).toBe(text);
  });
});

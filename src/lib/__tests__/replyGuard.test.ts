import { describe, it, expect, vi, beforeEach } from 'vitest';
import { extractEmailAddress, extractSenderName } from '../replyGuard.js';

// Mock prisma before importing shouldSendReply
vi.mock('../prisma.js', () => ({
  prisma: {
    user: {
      findUniqueOrThrow: vi.fn(),
    },
    sentReply: {
      findUnique: vi.fn(),
    },
  },
}));

import { shouldSendReply } from '../replyGuard.js';
import { prisma } from '../prisma.js';
import type { EmailMessage } from '../email.js';

const mockedUser = prisma.user as any;
const mockedSentReply = prisma.sentReply as any;

function makeMessage(overrides: Partial<EmailMessage> = {}): EmailMessage {
  return {
    id: 'msg-1',
    from: 'sender@example.com',
    to: ['me@example.com'],
    subject: 'Test',
    bodyText: 'Hello',
    headers: {},
    hasAttachment: false,
    ...overrides,
  };
}

describe('extractEmailAddress', () => {
  it('extracts from angle-bracket format', () => {
    expect(extractEmailAddress('Alice <alice@example.com>')).toBe('alice@example.com');
  });

  it('handles plain email', () => {
    expect(extractEmailAddress('bob@example.com')).toBe('bob@example.com');
  });

  it('lowercases the result', () => {
    expect(extractEmailAddress('Alice <Alice@Example.COM>')).toBe('alice@example.com');
  });

  it('handles quoted display name', () => {
    expect(extractEmailAddress('"Alice B" <alice@example.com>')).toBe('alice@example.com');
  });
});

describe('extractSenderName', () => {
  it('extracts display name', () => {
    expect(extractSenderName('Alice <alice@example.com>')).toBe('Alice');
  });

  it('strips quotes from display name', () => {
    expect(extractSenderName('"Alice Bob" <alice@example.com>')).toBe('Alice Bob');
  });

  it('falls back to email when no display name', () => {
    expect(extractSenderName('alice@example.com')).toBe('alice@example.com');
  });
});

describe('shouldSendReply', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedUser.findUniqueOrThrow.mockResolvedValue({ email: 'me@example.com' });
    mockedSentReply.findUnique.mockResolvedValue(null);
  });

  it('allows reply when all checks pass', async () => {
    const result = await shouldSendReply('user-1', 'rule-1', makeMessage(), 'thread-1');
    expect(result).toEqual({ allowed: true });
  });

  it('blocks reply to own email', async () => {
    const msg = makeMessage({ from: 'Me <me@example.com>' });
    const result = await shouldSendReply('user-1', 'rule-1', msg, 'thread-1');
    expect(result.allowed).toBe(false);
    expect(result.reason).toContain('authenticated user');
  });

  it('blocks reply to noreply address', async () => {
    const msg = makeMessage({ from: 'noreply@company.com' });
    const result = await shouldSendReply('user-1', 'rule-1', msg, 'thread-1');
    expect(result.allowed).toBe(false);
    expect(result.reason).toContain('noreply');
  });

  it('blocks reply to no-reply address', async () => {
    const msg = makeMessage({ from: 'no-reply@company.com' });
    const result = await shouldSendReply('user-1', 'rule-1', msg, 'thread-1');
    expect(result.allowed).toBe(false);
    expect(result.reason).toContain('noreply');
  });

  it('blocks reply to mailer-daemon', async () => {
    const msg = makeMessage({ from: 'MAILER-DAEMON@mail.example.com' });
    const result = await shouldSendReply('user-1', 'rule-1', msg, 'thread-1');
    expect(result.allowed).toBe(false);
    expect(result.reason).toContain('noreply');
  });

  it('blocks reply to do-not-reply address', async () => {
    const msg = makeMessage({ from: 'do-not-reply@company.com' });
    const result = await shouldSendReply('user-1', 'rule-1', msg, 'thread-1');
    expect(result.allowed).toBe(false);
    expect(result.reason).toContain('noreply');
  });

  it('blocks reply when list-unsubscribe header present', async () => {
    const msg = makeMessage({ headers: { 'list-unsubscribe': '<mailto:unsub@list.com>' } });
    const result = await shouldSendReply('user-1', 'rule-1', msg, 'thread-1');
    expect(result.allowed).toBe(false);
    expect(result.reason).toContain('automated');
  });

  it('blocks reply when precedence is bulk', async () => {
    const msg = makeMessage({ headers: { precedence: 'bulk' } });
    const result = await shouldSendReply('user-1', 'rule-1', msg, 'thread-1');
    expect(result.allowed).toBe(false);
    expect(result.reason).toContain('automated');
  });

  it('blocks reply when auto-submitted header is set', async () => {
    const msg = makeMessage({ headers: { 'auto-submitted': 'auto-replied' } });
    const result = await shouldSendReply('user-1', 'rule-1', msg, 'thread-1');
    expect(result.allowed).toBe(false);
    expect(result.reason).toContain('automated');
  });

  it('allows reply when auto-submitted is "no"', async () => {
    const msg = makeMessage({ headers: { 'auto-submitted': 'no' } });
    const result = await shouldSendReply('user-1', 'rule-1', msg, 'thread-1');
    expect(result.allowed).toBe(true);
  });

  it('blocks duplicate reply (same rule + thread)', async () => {
    mockedSentReply.findUnique.mockResolvedValue({ id: 'existing' });
    const result = await shouldSendReply('user-1', 'rule-1', makeMessage(), 'thread-1');
    expect(result.allowed).toBe(false);
    expect(result.reason).toContain('Already replied');
  });
});

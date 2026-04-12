import { prisma } from './prisma.js';
import type { EmailMessage } from './email.js';

export interface ReplyGuardResult {
  allowed: boolean;
  reason?: string;
}

const NOREPLY_PATTERNS = [
  /\bnoreply@/i,
  /\bno-reply@/i,
  /\bdo-not-reply@/i,
  /\bmailer-daemon@/i,
  /\bpostmaster@/i,
];

export function extractEmailAddress(from: string): string {
  const match = from.match(/<([^>]+)>/);
  const addr = match ? match[1] : from.trim();
  return addr.toLowerCase();
}

export function extractSenderName(from: string): string {
  const match = from.match(/^(.+?)\s*<[^>]+>$/);
  if (match) {
    return match[1].replace(/^["']|["']$/g, '').trim();
  }
  return extractEmailAddress(from);
}

function isNoReplyAddress(email: string): boolean {
  return NOREPLY_PATTERNS.some((p) => p.test(email));
}

function isAutomatedEmail(headers: Record<string, string>): boolean {
  if (headers['list-unsubscribe']) return true;
  const precedence = headers['precedence'];
  if (precedence === 'bulk' || precedence === 'list' || precedence === 'junk') return true;
  const autoSubmitted = headers['auto-submitted'];
  if (autoSubmitted && autoSubmitted !== 'no') return true;
  return false;
}

export async function shouldSendReply(
  userId: string,
  ruleId: string,
  emailMessage: EmailMessage,
  threadId: string,
): Promise<ReplyGuardResult> {
  // 1. Block own emails
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  const senderEmail = extractEmailAddress(emailMessage.from);
  if (senderEmail === user.email.toLowerCase()) {
    return { allowed: false, reason: 'Sender is the authenticated user' };
  }

  // 2. Block noreply/automated addresses
  if (isNoReplyAddress(senderEmail)) {
    return { allowed: false, reason: `Sender is a noreply address: ${senderEmail}` };
  }

  // 3. Block mailing lists and automated emails
  if (isAutomatedEmail(emailMessage.headers)) {
    return { allowed: false, reason: 'Email is automated or from a mailing list' };
  }

  // 4. Block duplicate replies (same rule + thread)
  const existing = await prisma.sentReply.findUnique({
    where: { userId_ruleId_threadId: { userId, ruleId, threadId } },
  });
  if (existing) {
    return { allowed: false, reason: `Already replied to thread ${threadId} with rule ${ruleId}` };
  }

  return { allowed: true };
}

import { Prisma } from '../generated/prisma/client.js';
import { prisma } from './prisma.js';

export const Actions = {
  RULE_CREATED: 'rule_created',
  RULE_UPDATED: 'rule_updated',
  RULE_DELETED: 'rule_deleted',
  RULE_TEST_RUN: 'rule_test_run',
  RULE_APPLIED: 'rule_applied',
  NO_RULE_MATCHED: 'no_rule_matched',
  AUTO_REPLY_SENT: 'auto_reply_sent',
  AUTO_REPLY_SKIPPED: 'auto_reply_skipped',
  USER_LOGIN: 'user_login',
  USER_CREATED: 'user_created',
  WATCH_STARTED: 'watch_started',
  WATCH_FAILED: 'watch_failed',
  WEBHOOK_RECEIVED: 'webhook_received',
  WEBHOOK_ERROR: 'webhook_error',
} as const;

export async function logActivity(
  userId: string,
  action: string,
  details?: Prisma.InputJsonValue,
): Promise<void> {
  await prisma.activityLog.create({
    data: { userId, action, details: details ?? undefined },
  });
}

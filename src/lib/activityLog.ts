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

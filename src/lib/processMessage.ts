import { prisma } from './prisma.js';
import { getGmailClient } from './gmail.js';
import { gmailMessageToEmailMessage } from './gmailAdapter.js';
import { selectMatchingRule } from './evaluator.js';
import { findOrCreateLabel, applyLabel } from './gmailLabels.js';
import { logActivity, Actions } from './activityLog.js';

export interface ProcessResult {
  messageId: string;
  matched: boolean;
  ruleName?: string;
  labelName?: string;
}

export async function processMessage(
  userId: string,
  gmailMessageId: string,
): Promise<ProcessResult> {
  const { gmail } = await getGmailClient(userId);

  const res = await gmail.users.messages.get({
    userId: 'me',
    id: gmailMessageId,
    format: 'full',
  });

  const emailMessage = gmailMessageToEmailMessage(res.data);

  const rules = await prisma.rule.findMany({
    where: { userId, enabled: true },
  });

  const matchedRule = selectMatchingRule(rules, emailMessage);

  if (matchedRule) {
    const labelCache = new Map<string, string>();
    const labelId = await findOrCreateLabel(gmail, matchedRule.labelName, labelCache);
    await applyLabel(gmail, gmailMessageId, labelId);

    await logActivity(userId, Actions.RULE_APPLIED, {
      messageId: gmailMessageId,
      ruleName: matchedRule.name,
      ruleId: matchedRule.id,
      labelName: matchedRule.labelName,
      from: emailMessage.from,
      subject: emailMessage.subject,
    });

    return {
      messageId: gmailMessageId,
      matched: true,
      ruleName: matchedRule.name,
      labelName: matchedRule.labelName,
    };
  }

  await logActivity(userId, Actions.NO_RULE_MATCHED, {
    messageId: gmailMessageId,
    from: emailMessage.from,
    subject: emailMessage.subject,
  });

  return { messageId: gmailMessageId, matched: false };
}

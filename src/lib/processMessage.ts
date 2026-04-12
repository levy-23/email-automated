import { prisma } from './prisma.js';
import { getGmailClient } from './gmail.js';
import { gmailMessageToEmailMessage } from './gmailAdapter.js';
import { selectMatchingRule } from './evaluator.js';
import { findOrCreateLabel, applyLabel } from './gmailLabels.js';
import { logActivity, Actions } from './activityLog.js';
import { shouldSendReply, extractEmailAddress, extractSenderName } from './replyGuard.js';
import { sendReply, interpolateTemplate } from './gmailSend.js';

export interface ProcessResult {
  messageId: string;
  matched: boolean;
  ruleName?: string;
  labelName?: string;
  replySent?: boolean;
  replySkippedReason?: string;
}

export async function processMessage(
  userId: string,
  gmailMessageId: string,
): Promise<ProcessResult> {
  const { gmail } = await getGmailClient(userId);

  const gmailResponse = await gmail.users.messages.get({
    userId: 'me',
    id: gmailMessageId,
    format: 'full',
  });

  const emailMessage = gmailMessageToEmailMessage(gmailResponse.data);

  const rules = await prisma.rule.findMany({
    where: { userId, enabled: true },
  });

  const matchedRule = selectMatchingRule(rules, emailMessage);

  if (matchedRule) {
    // 1. Apply label (if configured)
    if (matchedRule.labelName) {
      const labelCache = new Map<string, string>();
      const labelId = await findOrCreateLabel(gmail, matchedRule.labelName, labelCache);
      await applyLabel(gmail, gmailMessageId, labelId);
    }

    await logActivity(userId, Actions.RULE_APPLIED, {
      messageId: gmailMessageId,
      ruleName: matchedRule.name,
      ruleId: matchedRule.id,
      labelName: matchedRule.labelName,
      from: emailMessage.from,
      subject: emailMessage.subject,
    });

    // 2. Send auto-reply (if configured)
    let replySent = false;
    let replySkippedReason: string | undefined;

    if (matchedRule.autoReplyEnabled && matchedRule.autoReplyBody) {
      const threadId = gmailResponse.data.threadId!;
      const guardResult = await shouldSendReply(userId, matchedRule.id, emailMessage, threadId);

      if (guardResult.allowed) {
        const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
        const variables = {
          senderName: extractSenderName(emailMessage.from),
          senderEmail: extractEmailAddress(emailMessage.from),
          subject: emailMessage.subject,
        };
        const body = interpolateTemplate(matchedRule.autoReplyBody, variables);

        const messageId = emailMessage.headers['message-id'] ?? '';
        const existingRefs = emailMessage.headers['references'] ?? '';
        const references = (existingRefs + ' ' + messageId).trim();

        const sentMessageId = await sendReply(
          gmail,
          {
            to: extractEmailAddress(emailMessage.from),
            subject: emailMessage.subject,
            bodyText: body,
            inReplyTo: messageId,
            references,
            threadId,
          },
          user.email,
        );

        await prisma.sentReply.create({
          data: { userId, ruleId: matchedRule.id, threadId, messageId: sentMessageId },
        });

        replySent = true;

        await logActivity(userId, Actions.AUTO_REPLY_SENT, {
          messageId: gmailMessageId,
          ruleName: matchedRule.name,
          ruleId: matchedRule.id,
          replyTo: extractEmailAddress(emailMessage.from),
          threadId,
        });
      } else {
        replySkippedReason = guardResult.reason;
        await logActivity(userId, Actions.AUTO_REPLY_SKIPPED, {
          messageId: gmailMessageId,
          ruleName: matchedRule.name,
          ruleId: matchedRule.id,
          reason: guardResult.reason,
        });
      }
    }

    return {
      messageId: gmailMessageId,
      matched: true,
      ruleName: matchedRule.name,
      labelName: matchedRule.labelName ?? undefined,
      replySent,
      replySkippedReason,
    };
  }

  await logActivity(userId, Actions.NO_RULE_MATCHED, {
    messageId: gmailMessageId,
    from: emailMessage.from,
    subject: emailMessage.subject,
  });

  return { messageId: gmailMessageId, matched: false };
}

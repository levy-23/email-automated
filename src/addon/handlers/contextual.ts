import type { Request, Response } from 'express';
import { prisma } from '../../lib/prisma.js';
import { createChildLogger } from '../../lib/logger.js';

const log = createChildLogger('addon-contextual');
import { getGmailClient } from '../../lib/gmail.js';
import { gmailMessageToEmailMessage } from '../../lib/gmailAdapter.js';
import { selectMatchingRule } from '../../lib/evaluator.js';
import {
  card,
  section,
  decoratedText,
  textParagraph,
  buttonList,
  actionButton,
  pushCardResponse,
  errorResponse,
  param,
} from '../cards/builders.js';

function getBaseUrl(): string {
  return process.env.BASE_URL || `http://localhost:${process.env.PORT || 3000}`;
}

/**
 * Contextual trigger: when viewing an email, show which rule would match it.
 */
export async function contextual(req: Request, res: Response): Promise<void> {
  const user = req.addonUser!;
  const messageId = req.body?.gmail?.messageId;

  if (!messageId) {
    res.json(pushCardResponse(
      card({ title: 'Email Automated' }, [
        section(undefined, [textParagraph('Open an email to see which rules would match it.')]),
      ]),
    ));
    return;
  }

  try {
    const { gmail } = await getGmailClient(user.id);

    const gmailMsg = await gmail.users.messages.get({
      userId: 'me',
      id: messageId,
      format: 'full',
    });

    if (!gmailMsg.data) {
      res.json(errorResponse('Could not fetch email.'));
      return;
    }

    const emailMessage = gmailMessageToEmailMessage(gmailMsg.data);

    const rules = await prisma.rule.findMany({
      where: { userId: user.id },
      orderBy: [{ priority: 'asc' }, { createdAt: 'asc' }],
    });

    const matchedRule = selectMatchingRule(rules, emailMessage);
    const baseUrl = getBaseUrl();

    if (matchedRule) {
      const widgets = [
        decoratedText({ text: matchedRule.name, topLabel: 'Matching Rule', icon: 'STAR' }),
        decoratedText({ text: `Priority ${matchedRule.priority}`, topLabel: 'Priority' }),
      ];

      if (matchedRule.labelName) {
        widgets.push(decoratedText({ text: matchedRule.labelName, topLabel: 'Label', icon: 'BOOKMARK' }));
      }
      if (matchedRule.autoReplyEnabled) {
        widgets.push(decoratedText({ text: 'Enabled', topLabel: 'Auto-Reply', icon: 'EMAIL' }));
      }

      widgets.push(
        buttonList([
          actionButton('Edit Rule', `${baseUrl}/addon/rules/form`, [param('ruleId', matchedRule.id)]),
        ]),
      );

      res.json(pushCardResponse(
        card({ title: 'Rule Match' }, [section(undefined, widgets)]),
      ));
    } else {
      res.json(pushCardResponse(
        card({ title: 'No Match' }, [
          section(undefined, [
            textParagraph('No rules match this email.'),
            buttonList([actionButton('Create Rule', `${baseUrl}/addon/rules/form`)]),
          ]),
        ]),
      ));
    }
  } catch (err) {
    log.error({ err }, 'Contextual trigger error');
    res.json(errorResponse('Failed to analyze email.'));
  }
}

import type { Request, Response } from 'express';
import { prisma } from '../../lib/prisma.js';
import { createChildLogger } from '../../lib/logger.js';

const log = createChildLogger('addon-ruleTest');
import { parseMatchCriteria } from '../../lib/ruleSchema.js';
import { evaluateRule } from '../../lib/evaluator.js';
import { logActivity, Actions } from '../../lib/activityLog.js';
import {
  card,
  section,
  textInput,
  decoratedText,
  buttonList,
  actionButton,
  textParagraph,
  pushCardResponse,
  errorResponse,
  param,
} from '../cards/builders.js';

function getBaseUrl(): string {
  return process.env.BASE_URL || `http://localhost:${process.env.PORT || 3000}`;
}

/**
 * Show test form for a specific rule.
 */
export async function ruleTestForm(req: Request, res: Response): Promise<void> {
  const user = req.addonUser!;
  const ruleId = req.body?.commonEventObject?.parameters?.ruleId;

  if (!ruleId) {
    res.json(errorResponse('Missing rule ID.'));
    return;
  }

  try {
    const rule = await prisma.rule.findFirst({
      where: { id: ruleId, userId: user.id },
      select: { id: true, name: true },
    });

    if (!rule) {
      res.json(errorResponse('Rule not found.'));
      return;
    }

    const baseUrl = getBaseUrl();
    const testCard = card({ title: `Test: ${rule.name}` }, [
      section('Sample Message', [
        textInput({ name: 'from', label: 'From', hint: 'e.g. alice@example.com' }),
        textInput({ name: 'subject', label: 'Subject' }),
        textInput({ name: 'bodyText', label: 'Body', multiline: true }),
        decoratedText({
          text: 'Has Attachment',
          switchControl: {
            name: 'hasAttachment',
            value: 'true',
            selected: false,
            action: { function: `${baseUrl}/addon/rules/test` },
          },
        }),
      ]),
      section(undefined, [
        buttonList([
          actionButton('Run Test', `${baseUrl}/addon/rules/test-run`, [param('ruleId', rule.id)]),
        ]),
      ]),
    ]);

    res.json(pushCardResponse(testCard));
  } catch (err) {
    log.error({ err }, 'Rule test form error');
    res.json(errorResponse('Failed to load test form.'));
  }
}

/**
 * Execute test and show result.
 */
export async function ruleTestRun(req: Request, res: Response): Promise<void> {
  const user = req.addonUser!;
  const ruleId = req.body?.commonEventObject?.parameters?.ruleId;
  const formInputs = req.body?.commonEventObject?.formInputs ?? {};

  if (!ruleId) {
    res.json(errorResponse('Missing rule ID.'));
    return;
  }

  try {
    const rule = await prisma.rule.findFirst({
      where: { id: ruleId, userId: user.id },
    });

    if (!rule) {
      res.json(errorResponse('Rule not found.'));
      return;
    }

    let criteria;
    try {
      criteria = parseMatchCriteria(rule.matchCriteria);
    } catch {
      res.json(errorResponse('Rule has invalid match criteria.'));
      return;
    }

    const from = formInputs.from?.stringInputs?.value?.[0] ?? '';
    const subject = formInputs.subject?.stringInputs?.value?.[0] ?? '';
    const bodyText = formInputs.bodyText?.stringInputs?.value?.[0] ?? '';
    const hasAttachment = formInputs.hasAttachment?.stringInputs?.value?.[0] !== undefined;

    if (!from) {
      res.json(errorResponse('"From" address is required for testing.'));
      return;
    }

    const testMessage = {
      id: 'test',
      from,
      to: [] as string[],
      subject,
      bodyText,
      headers: {} as Record<string, string>,
      hasAttachment,
    };

    const matched = evaluateRule(criteria, testMessage);

    await logActivity(user.id, Actions.RULE_TEST_RUN, { ruleId, matched });

    const resultWidgets = [
      textParagraph(matched ? '✅ <b>MATCHED</b>' : '❌ <b>NOT MATCHED</b>'),
      decoratedText({ text: rule.name, topLabel: 'Rule' }),
    ];

    if (matched) {
      if (rule.labelName) {
        resultWidgets.push(decoratedText({ text: rule.labelName, topLabel: 'Would apply label', icon: 'BOOKMARK' }));
      }
      if (rule.autoReplyEnabled) {
        resultWidgets.push(decoratedText({ text: 'Yes', topLabel: 'Would send auto-reply', icon: 'EMAIL' }));
      }
    }

    const baseUrl = getBaseUrl();
    const resultCard = card({ title: 'Test Result' }, [
      section(undefined, resultWidgets),
      section(undefined, [
        buttonList([
          actionButton('Test Again', `${baseUrl}/addon/rules/test`, [param('ruleId', ruleId)]),
        ]),
      ]),
    ]);

    res.json(pushCardResponse(resultCard));
  } catch (err) {
    log.error({ err }, 'Rule test run error');
    res.json(errorResponse('Failed to run test.'));
  }
}

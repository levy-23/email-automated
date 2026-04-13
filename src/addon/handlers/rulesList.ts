import type { Request, Response } from 'express';
import { prisma } from '../../lib/prisma.js';
import { createChildLogger } from '../../lib/logger.js';

const log = createChildLogger('addon-rulesList');
import { logActivity, Actions } from '../../lib/activityLog.js';
import {
  card,
  section,
  decoratedText,
  buttonList,
  actionButton,
  textParagraph,
  pushCardResponse,
  updateCardResponse,
  errorResponse,
  action,
  param,
} from '../cards/builders.js';
import type { Widget } from '../types.js';

function buildRulesCard(rules: Array<{
  id: string;
  name: string;
  enabled: boolean;
  priority: number;
  labelName: string | null;
  autoReplyEnabled: boolean;
}>, baseUrl: string) {
  if (rules.length === 0) {
    return card({ title: 'Rules' }, [
      section(undefined, [
        textParagraph('No rules yet. Create your first rule to start automating your inbox.'),
        buttonList([actionButton('Create Rule', `${baseUrl}/addon/rules/form`)]),
      ]),
    ]);
  }

  const ruleWidgets: Widget[] = rules.map((rule) => {
    const actions: string[] = [];
    if (rule.labelName) actions.push(`Label: ${rule.labelName}`);
    if (rule.autoReplyEnabled) actions.push('Auto-reply: ON');

    return decoratedText({
      text: rule.name,
      topLabel: `Priority ${rule.priority}`,
      bottomLabel: actions.join(' | ') || 'No actions',
      onClick: action(`${baseUrl}/addon/rules/form`, [param('ruleId', rule.id)]),
      switchControl: {
        name: `toggle_${rule.id}`,
        value: rule.id,
        selected: rule.enabled,
        action: action(`${baseUrl}/addon/rules/toggle`, [param('ruleId', rule.id)]),
      },
    });
  });

  return card({ title: 'Rules' }, [
    section(`${rules.length} rule${rules.length !== 1 ? 's' : ''}`, ruleWidgets),
    section(undefined, [
      buttonList([actionButton('Create Rule', `${baseUrl}/addon/rules/form`)]),
    ]),
  ]);
}

export async function rulesList(req: Request, res: Response): Promise<void> {
  const user = req.addonUser!;
  const baseUrl = process.env.BASE_URL || `http://localhost:${process.env.PORT || 3000}`;

  try {
    const rules = await prisma.rule.findMany({
      where: { userId: user.id },
      orderBy: [{ priority: 'asc' }, { createdAt: 'asc' }],
      select: {
        id: true,
        name: true,
        enabled: true,
        priority: true,
        labelName: true,
        autoReplyEnabled: true,
      },
    });

    res.json(pushCardResponse(buildRulesCard(rules, baseUrl)));
  } catch (err) {
    log.error({ err }, 'Rules list error');
    res.json(errorResponse('Failed to load rules.'));
  }
}

export async function ruleToggle(req: Request, res: Response): Promise<void> {
  const user = req.addonUser!;
  const baseUrl = process.env.BASE_URL || `http://localhost:${process.env.PORT || 3000}`;
  const ruleId = req.body?.commonEventObject?.parameters?.ruleId;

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

    await prisma.rule.update({
      where: { id: ruleId },
      data: { enabled: !rule.enabled },
    });

    await logActivity(user.id, Actions.RULE_UPDATED, {
      ruleId,
      changedFields: ['enabled'],
    });

    // Refresh the rules list
    const rules = await prisma.rule.findMany({
      where: { userId: user.id },
      orderBy: [{ priority: 'asc' }, { createdAt: 'asc' }],
      select: {
        id: true,
        name: true,
        enabled: true,
        priority: true,
        labelName: true,
        autoReplyEnabled: true,
      },
    });

    res.json(updateCardResponse(buildRulesCard(rules, baseUrl)));
  } catch (err) {
    log.error({ err }, 'Rule toggle error');
    res.json(errorResponse('Failed to toggle rule.'));
  }
}

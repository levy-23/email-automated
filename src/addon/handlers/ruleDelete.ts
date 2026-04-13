import type { Request, Response } from 'express';
import { prisma } from '../../lib/prisma.js';
import { createChildLogger } from '../../lib/logger.js';

const log = createChildLogger('addon-ruleDelete');
import { logActivity, Actions } from '../../lib/activityLog.js';
import {
  card,
  section,
  textParagraph,
  buttonList,
  actionButton,
  dangerButton,
  pushCardResponse,
  notifyAndRefresh,
  errorResponse,
  decoratedText,
  action,
  param,
} from '../cards/builders.js';

function getBaseUrl(): string {
  return process.env.BASE_URL || `http://localhost:${process.env.PORT || 3000}`;
}

/**
 * Show delete confirmation card.
 */
export async function ruleDeleteConfirm(req: Request, res: Response): Promise<void> {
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
    const confirmCard = card({ title: 'Delete Rule' }, [
      section(undefined, [
        textParagraph(`Are you sure you want to delete the rule "${rule.name}"? This action cannot be undone.`),
        buttonList([
          dangerButton('Delete', `${baseUrl}/addon/rules/delete`, [param('ruleId', rule.id)]),
          actionButton('Cancel', `${baseUrl}/addon/rules`),
        ]),
      ]),
    ]);

    res.json(pushCardResponse(confirmCard));
  } catch (err) {
    log.error({ err }, 'Delete confirm error');
    res.json(errorResponse('Failed to load confirmation.'));
  }
}

/**
 * Execute rule deletion.
 */
export async function ruleDelete(req: Request, res: Response): Promise<void> {
  const user = req.addonUser!;
  const baseUrl = getBaseUrl();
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

    await prisma.rule.delete({ where: { id: ruleId } });
    await logActivity(user.id, Actions.RULE_DELETED, { ruleId, name: rule.name });

    // Build refreshed rules list
    const rules = await prisma.rule.findMany({
      where: { userId: user.id },
      orderBy: [{ priority: 'asc' }, { createdAt: 'asc' }],
      select: { id: true, name: true, enabled: true, priority: true, labelName: true, autoReplyEnabled: true },
    });

    const rulesCard = card({ title: 'Rules' }, [
      section(
        `${rules.length} rule${rules.length !== 1 ? 's' : ''}`,
        rules.length > 0
          ? rules.map((r) => {
              const actions: string[] = [];
              if (r.labelName) actions.push(`Label: ${r.labelName}`);
              if (r.autoReplyEnabled) actions.push('Auto-reply: ON');
              return decoratedText({
                text: r.name,
                topLabel: `Priority ${r.priority}`,
                bottomLabel: actions.join(' | ') || 'No actions',
                onClick: action(`${baseUrl}/addon/rules/form`, [param('ruleId', r.id)]),
                switchControl: {
                  name: `toggle_${r.id}`,
                  value: r.id,
                  selected: r.enabled,
                  action: action(`${baseUrl}/addon/rules/toggle`, [param('ruleId', r.id)]),
                },
              });
            })
          : [textParagraph('No rules yet.')],
      ),
      section(undefined, [
        buttonList([actionButton('Create Rule', `${baseUrl}/addon/rules/form`)]),
      ]),
    ]);

    res.json(notifyAndRefresh('Rule deleted', rulesCard));
  } catch (err) {
    log.error({ err }, 'Rule delete error');
    res.json(errorResponse('Failed to delete rule.'));
  }
}

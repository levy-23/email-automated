import type { Request, Response } from 'express';
import { prisma } from '../../lib/prisma.js';
import { createChildLogger } from '../../lib/logger.js';

const log = createChildLogger('addon-activityList');
import {
  card,
  section,
  decoratedText,
  textParagraph,
  pushCardResponse,
  errorResponse,
} from '../cards/builders.js';

const ACTION_LABELS: Record<string, string> = {
  rule_created: 'Rule created',
  rule_updated: 'Rule updated',
  rule_deleted: 'Rule deleted',
  rule_test_run: 'Rule tested',
  rule_applied: 'Rule applied',
  no_rule_matched: 'No rule matched',
  auto_reply_sent: 'Auto-reply sent',
  auto_reply_skipped: 'Auto-reply skipped',
  user_login: 'User login',
  user_created: 'Account created',
  watch_started: 'Watch started',
  watch_failed: 'Watch failed',
  webhook_received: 'Webhook received',
  webhook_error: 'Webhook error',
};

const ACTION_ICONS: Record<string, string> = {
  rule_created: 'DESCRIPTION',
  rule_updated: 'DESCRIPTION',
  rule_deleted: 'DESCRIPTION',
  rule_test_run: 'DESCRIPTION',
  rule_applied: 'BOOKMARK',
  no_rule_matched: 'EMAIL',
  auto_reply_sent: 'EMAIL',
  auto_reply_skipped: 'EMAIL',
  user_login: 'PERSON',
  user_created: 'PERSON',
  watch_started: 'EVENT',
  watch_failed: 'EVENT',
  webhook_received: 'EVENT',
  webhook_error: 'EVENT',
};

export async function activityList(req: Request, res: Response): Promise<void> {
  const user = req.addonUser!;

  try {
    const activities = await prisma.activityLog.findMany({
      where: {
        userId: user.id,
        action: { not: 'webhook_process_error' },
      },
      orderBy: { createdAt: 'desc' },
      take: 20,
      select: { action: true, details: true, createdAt: true },
    });

    if (activities.length === 0) {
      res.json(pushCardResponse(
        card({ title: 'Recent Activity' }, [
          section(undefined, [textParagraph('No activity yet.')]),
        ]),
      ));
      return;
    }

    const widgets = activities.map((a) => {
      const label = ACTION_LABELS[a.action] ?? a.action;
      const icon = ACTION_ICONS[a.action] ?? 'EVENT';
      const details = a.details as Record<string, unknown> | null;
      const bottomParts: string[] = [];

      if (details?.name) bottomParts.push(String(details.name));
      if (details?.ruleName) bottomParts.push(String(details.ruleName));
      if (details?.matched !== undefined) bottomParts.push(details.matched ? 'Matched' : 'No match');

      const timeStr = a.createdAt.toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      });

      return decoratedText({
        text: label,
        topLabel: timeStr,
        bottomLabel: bottomParts.join(' - ') || undefined,
        icon,
      });
    });

    res.json(pushCardResponse(
      card({ title: 'Recent Activity' }, [
        section(`Last ${activities.length} actions`, widgets),
      ]),
    ));
  } catch (err) {
    log.error({ err }, 'Activity list error');
    res.json(errorResponse('Failed to load activity.'));
  }
}

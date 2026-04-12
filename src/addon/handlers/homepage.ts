import type { Request, Response } from 'express';
import { prisma } from '../../lib/prisma.js';
import {
  card,
  section,
  decoratedText,
  buttonList,
  actionButton,
  textParagraph,
  pushCardResponse,
  errorResponse,
} from '../cards/builders.js';

export async function homepage(req: Request, res: Response): Promise<void> {
  const user = req.addonUser!;
  const baseUrl = process.env.BASE_URL || `http://localhost:${process.env.PORT || 3000}`;

  try {
    const [ruleStats, recentActivityCount] = await Promise.all([
      prisma.rule.groupBy({
        by: ['enabled'],
        where: { userId: user.id },
        _count: true,
      }),
      prisma.activityLog.count({
        where: {
          userId: user.id,
          createdAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
        },
      }),
    ]);

    const activeCount = ruleStats.find((r) => r.enabled)?._count ?? 0;
    const totalCount = ruleStats.reduce((sum, r) => sum + r._count, 0);

    const homepageCard = card(
      { title: 'Email Automated', subtitle: user.email },
      [
        section('Overview', [
          decoratedText({
            text: `${totalCount} rule${totalCount !== 1 ? 's' : ''} (${activeCount} active)`,
            icon: 'DESCRIPTION',
          }),
          decoratedText({
            text: `${recentActivityCount} action${recentActivityCount !== 1 ? 's' : ''} in last 24h`,
            icon: 'EMAIL',
          }),
        ]),
        section(undefined, [
          buttonList([
            actionButton('View Rules', `${baseUrl}/addon/rules`),
            actionButton('Create Rule', `${baseUrl}/addon/rules/form`),
          ]),
        ]),
        section(undefined, [
          textParagraph('<font size="1"><font color="#999999"><a href="https://www.flaticon.com/free-icons/definition" title="definition icons">Icon by Freepik - Flaticon</a></font></font>'),
        ]),
      ],
    );

    res.json(pushCardResponse(homepageCard));
  } catch (err) {
    console.error('Homepage error:', err);
    res.json(errorResponse('Failed to load homepage. Please try again.'));
  }
}

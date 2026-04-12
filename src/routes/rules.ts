import { Router } from 'express';
import { z, ZodError } from 'zod';
import { prisma } from '../lib/prisma.js';
import { requireAuth } from '../middleware/auth.js';
import { MatchCriteriaSchema, parseMatchCriteria } from '../lib/ruleSchema.js';
import { evaluateRule } from '../lib/evaluator.js';
import { logActivity, Actions } from '../lib/activityLog.js';

const router = Router();

// --- Request body schemas ---

const CreateRuleBody = z
  .object({
    name: z.string().min(1).max(100),
    matchCriteria: MatchCriteriaSchema,
    labelName: z.string().min(1).max(100).optional(),
    enabled: z.boolean().optional().default(true),
    priority: z.number().int().min(0).optional().default(0),
    autoReplyEnabled: z.boolean().optional().default(false),
    autoReplyBody: z.string().min(1).max(5000).optional(),
  })
  .refine((data) => data.labelName || data.autoReplyEnabled, {
    message: 'Rule must have at least one action: labelName or autoReplyEnabled',
  })
  .refine((data) => !data.autoReplyEnabled || data.autoReplyBody, {
    message: 'autoReplyBody is required when autoReplyEnabled is true',
  });

const UpdateRuleBody = z
  .object({
    name: z.string().min(1).max(100).optional(),
    matchCriteria: MatchCriteriaSchema.optional(),
    labelName: z.string().min(1).max(100).nullable().optional(),
    enabled: z.boolean().optional(),
    priority: z.number().int().min(0).optional(),
    autoReplyEnabled: z.boolean().optional(),
    autoReplyBody: z.string().min(1).max(5000).nullable().optional(),
  })
  .refine((obj) => Object.keys(obj).length > 0, {
    message: 'At least one field must be provided',
  })
  .refine((data) => !data.autoReplyEnabled || data.autoReplyBody, {
    message: 'autoReplyBody is required when autoReplyEnabled is true',
  });

const TestMessageBody = z.object({
  from: z.string().min(1),
  to: z.array(z.string()).optional().default([]),
  subject: z.string().optional().default(''),
  bodyText: z.string().optional().default(''),
  headers: z.record(z.string(), z.string()).optional().default({}),
  hasAttachment: z.boolean().optional().default(false),
});

function formatZodError(error: ZodError) {
  return { error: 'Validation failed', issues: error.issues };
}

// --- Routes ---

// GET /rules — list current user's rules
router.get('/rules', requireAuth, async (req, res) => {
  const rules = await prisma.rule.findMany({
    where: { userId: req.user!.sub },
    orderBy: [{ priority: 'asc' }, { createdAt: 'asc' }],
  });
  res.json({ rules });
});

// POST /rules — create a new rule
router.post('/rules', requireAuth, async (req, res) => {
  const result = CreateRuleBody.safeParse(req.body);
  if (!result.success) {
    res.status(400).json(formatZodError(result.error));
    return;
  }

  const { name, matchCriteria, labelName, enabled, priority, autoReplyEnabled, autoReplyBody } = result.data;
  const userId = req.user!.sub;

  const rule = await prisma.rule.create({
    data: { userId, name, matchCriteria, labelName, enabled, priority, autoReplyEnabled, autoReplyBody },
  });

  await logActivity(userId, Actions.RULE_CREATED, { ruleId: rule.id, name });
  res.status(201).json({ rule });
});

// PATCH /rules/:id — partial update
router.patch('/rules/:id', requireAuth, async (req, res) => {
  const userId = req.user!.sub;
  const id = req.params.id as string;

  const existing = await prisma.rule.findFirst({
    where: { id, userId },
  });
  if (!existing) {
    res.status(404).json({ error: 'Rule not found' });
    return;
  }

  const result = UpdateRuleBody.safeParse(req.body);
  if (!result.success) {
    res.status(400).json(formatZodError(result.error));
    return;
  }

  const rule = await prisma.rule.update({
    where: { id: existing.id },
    data: result.data,
  });

  await logActivity(userId, Actions.RULE_UPDATED, {
    ruleId: rule.id,
    changes: Object.keys(result.data),
  });
  res.json({ rule });
});

// DELETE /rules/:id
router.delete('/rules/:id', requireAuth, async (req, res) => {
  const userId = req.user!.sub;
  const id = req.params.id as string;

  const existing = await prisma.rule.findFirst({
    where: { id, userId },
  });
  if (!existing) {
    res.status(404).json({ error: 'Rule not found' });
    return;
  }

  await prisma.rule.delete({ where: { id: existing.id } });
  await logActivity(userId, Actions.RULE_DELETED, {
    ruleId: existing.id,
    name: existing.name,
  });
  res.status(204).send();
});

// POST /rules/:id/test — dry-run with a sample message
router.post('/rules/:id/test', requireAuth, async (req, res) => {
  const userId = req.user!.sub;
  const id = req.params.id as string;

  const existing = await prisma.rule.findFirst({
    where: { id, userId },
  });
  if (!existing) {
    res.status(404).json({ error: 'Rule not found' });
    return;
  }

  const msgResult = TestMessageBody.safeParse(req.body);
  if (!msgResult.success) {
    res.status(400).json(formatZodError(msgResult.error));
    return;
  }

  let criteria;
  try {
    criteria = parseMatchCriteria(existing.matchCriteria);
  } catch {
    res.status(500).json({ error: 'Rule has invalid matchCriteria' });
    return;
  }

  const message = { id: 'test', ...msgResult.data };
  const matched = evaluateRule(criteria, message);

  await logActivity(userId, Actions.RULE_TEST_RUN, {
    ruleId: existing.id,
    matched,
  });
  res.json({
    matched,
    rule: {
      id: existing.id,
      name: existing.name,
      labelName: existing.labelName,
      autoReplyEnabled: existing.autoReplyEnabled,
    },
  });
});

export default router;

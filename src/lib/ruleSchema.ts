import { z } from 'zod';

// --- Regex safety ---

const MAX_REGEX_LENGTH = 200;
const CATASTROPHIC_REGEX = /\(.+[+*]\)[+*]/;

function isValidRegex(value: string): boolean {
  if (value.length > MAX_REGEX_LENGTH) return false;
  if (CATASTROPHIC_REGEX.test(value)) return false;
  try {
    new RegExp(value, 'i');
    return true;
  } catch {
    return false;
  }
}

// --- Individual condition schemas ---

const FromConditionSchema = z.object({
  field: z.literal('from'),
  operator: z.enum(['exact', 'contains', 'domain']),
  value: z.string().min(1),
});

const ToConditionSchema = z.object({
  field: z.literal('to'),
  operator: z.enum(['exact', 'contains']),
  value: z.string().min(1),
});

const SubjectConditionSchema = z
  .object({
    field: z.literal('subject'),
    operator: z.enum(['contains', 'equals', 'regex', 'startsWith']),
    value: z.string().min(1),
  })
  .refine(
    (c) => c.operator !== 'regex' || isValidRegex(c.value),
    { message: 'Invalid or unsafe regex pattern' },
  );

const BodyConditionSchema = z
  .object({
    field: z.literal('body'),
    operator: z.enum(['contains', 'regex']),
    value: z.string().min(1),
  })
  .refine(
    (c) => c.operator !== 'regex' || isValidRegex(c.value),
    { message: 'Invalid or unsafe regex pattern' },
  );

const HasAttachmentConditionSchema = z.object({
  field: z.literal('hasAttachment'),
  value: z.boolean(),
});

const HeaderConditionSchema = z.object({
  field: z.literal('header'),
  headerName: z.string().min(1),
  operator: z.enum(['exact', 'contains']),
  value: z.string().min(1),
});

// --- Combined condition schema ---

export const ConditionSchema = z.union([
  FromConditionSchema,
  ToConditionSchema,
  SubjectConditionSchema,
  BodyConditionSchema,
  HasAttachmentConditionSchema,
  HeaderConditionSchema,
]);

export type Condition = z.infer<typeof ConditionSchema>;

// --- Condition group (one level of nesting) ---

export const ConditionGroupSchema = z.object({
  combinator: z.enum(['all', 'any']),
  conditions: z.array(ConditionSchema).min(1),
});

export type ConditionGroup = z.infer<typeof ConditionGroupSchema>;

// --- Top-level match criteria ---

const ConditionOrGroupSchema = z.union([ConditionSchema, ConditionGroupSchema]);

export const MatchCriteriaSchema = z.object({
  combinator: z.enum(['all', 'any']),
  conditions: z.array(ConditionOrGroupSchema).min(1),
});

export type MatchCriteria = z.infer<typeof MatchCriteriaSchema>;

// --- Helpers ---

export function parseMatchCriteria(raw: unknown): MatchCriteria {
  return MatchCriteriaSchema.parse(raw);
}

export function isConditionGroup(
  item: Condition | ConditionGroup,
): item is ConditionGroup {
  return 'combinator' in item;
}

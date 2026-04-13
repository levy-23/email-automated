import type { Condition, ConditionGroup, MatchCriteria } from './ruleSchema.js';
import { isConditionGroup, parseMatchCriteria } from './ruleSchema.js';
import type { EmailMessage } from './email.js';
import type { Rule } from '../generated/prisma/client.js';
import { createChildLogger } from './logger.js';

const log = createChildLogger('evaluator');

// --- Evaluator (pure, synchronous, no I/O) ---

export function evaluateRule(
  criteria: MatchCriteria,
  message: EmailMessage,
): boolean {
  const results = criteria.conditions.map((c) =>
    isConditionGroup(c)
      ? evaluateGroup(c, message)
      : evaluateCondition(c, message),
  );
  return criteria.combinator === 'all'
    ? results.every(Boolean)
    : results.some(Boolean);
}

function evaluateGroup(
  group: ConditionGroup,
  message: EmailMessage,
): boolean {
  const results = group.conditions.map((c) => evaluateCondition(c, message));
  return group.combinator === 'all'
    ? results.every(Boolean)
    : results.some(Boolean);
}

function evaluateCondition(
  condition: Condition,
  message: EmailMessage,
): boolean {
  switch (condition.field) {
    case 'from':
      return evaluateFrom(condition.operator, condition.value, message.from);
    case 'to':
      return evaluateTo(condition.operator, condition.value, message.to);
    case 'subject':
      return evaluateString(condition.operator, condition.value, message.subject);
    case 'body':
      return evaluateString(condition.operator, condition.value, message.bodyText);
    case 'hasAttachment':
      return message.hasAttachment === condition.value;
    case 'header':
      return evaluateHeader(
        condition.operator,
        condition.headerName,
        condition.value,
        message.headers,
      );
  }
}

// --- Per-field predicates ---

function evaluateFrom(
  operator: 'exact' | 'contains' | 'domain',
  value: string,
  from: string,
): boolean {
  const lower = from.toLowerCase();
  const lowerVal = value.toLowerCase();

  switch (operator) {
    case 'exact':
      return lower === lowerVal;
    case 'contains':
      return lower.includes(lowerVal);
    case 'domain':
      return extractDomain(from) === lowerVal;
  }
}

function evaluateTo(
  operator: 'exact' | 'contains',
  value: string,
  to: string[],
): boolean {
  const lowerVal = value.toLowerCase();
  return to.some((addr) => {
    const lower = addr.toLowerCase();
    return operator === 'exact' ? lower === lowerVal : lower.includes(lowerVal);
  });
}

function evaluateString(
  operator: 'contains' | 'equals' | 'startsWith' | 'regex',
  value: string,
  text: string,
): boolean {
  const lower = text.toLowerCase();
  const lowerVal = value.toLowerCase();

  switch (operator) {
    case 'contains':
      return lower.includes(lowerVal);
    case 'equals':
      return lower === lowerVal;
    case 'startsWith':
      return lower.startsWith(lowerVal);
    case 'regex':
      try {
        return new RegExp(value, 'i').test(text);
      } catch {
        return false;
      }
  }
}

function evaluateHeader(
  operator: 'exact' | 'contains',
  headerName: string,
  value: string,
  headers: Record<string, string>,
): boolean {
  const headerValue = headers[headerName.toLowerCase()];
  if (headerValue === undefined) return false;
  const lower = headerValue.toLowerCase();
  const lowerVal = value.toLowerCase();
  return operator === 'exact' ? lower === lowerVal : lower.includes(lowerVal);
}

// --- Helpers ---

/** Extract domain from an email address like "Alice <alice@example.com>" or "alice@example.com" */
export function extractDomain(from: string): string {
  const match = from.match(/@([^>\s]+)/);
  return match ? match[1].toLowerCase() : '';
}

// --- Rule selector (first-match-wins) ---

export function selectMatchingRule(
  rules: Rule[],
  message: EmailMessage,
): Rule | null {
  const sorted = [...rules]
    .filter((r) => r.enabled)
    .sort(
      (a, b) =>
        a.priority - b.priority ||
        a.createdAt.getTime() - b.createdAt.getTime(),
    );

  for (const rule of sorted) {
    try {
      const criteria = parseMatchCriteria(rule.matchCriteria);
      if (evaluateRule(criteria, message)) return rule;
    } catch {
      log.warn({ ruleId: rule.id }, 'Skipping rule: invalid matchCriteria');
    }
  }
  return null;
}

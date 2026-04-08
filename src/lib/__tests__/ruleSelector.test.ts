import { describe, it, expect, vi } from 'vitest';
import { selectMatchingRule } from '../evaluator.js';
import type { EmailMessage } from '../email.js';
import type { Rule } from '../../generated/prisma/client.js';

function makeMessage(overrides: Partial<EmailMessage> = {}): EmailMessage {
  return {
    id: 'msg-1',
    from: 'Alice <alice@example.com>',
    to: ['bob@example.com'],
    subject: 'Hello World',
    bodyText: 'This is the body text.',
    headers: {},
    hasAttachment: false,
    ...overrides,
  };
}

function makeRule(overrides: Partial<Rule> & { matchCriteria: unknown }): Rule {
  return {
    id: 'rule-1',
    userId: 'user-1',
    name: 'Test Rule',
    enabled: true,
    priority: 0,
    labelName: 'test-label',
    createdAt: new Date('2026-01-01'),
    updatedAt: new Date('2026-01-01'),
    ...overrides,
  } as Rule;
}

const matchingCriteria = {
  combinator: 'all',
  conditions: [{ field: 'from', operator: 'domain', value: 'example.com' }],
};

const nonMatchingCriteria = {
  combinator: 'all',
  conditions: [{ field: 'from', operator: 'domain', value: 'other.com' }],
};

describe('selectMatchingRule', () => {
  it('returns the highest priority matching rule', () => {
    const rules = [
      makeRule({ id: 'r1', priority: 10, matchCriteria: matchingCriteria, labelName: 'low' }),
      makeRule({ id: 'r2', priority: 1, matchCriteria: matchingCriteria, labelName: 'high' }),
    ];
    const result = selectMatchingRule(rules, makeMessage());
    expect(result?.id).toBe('r2');
  });

  it('breaks priority ties by createdAt (earlier wins)', () => {
    const rules = [
      makeRule({
        id: 'r1',
        priority: 0,
        matchCriteria: matchingCriteria,
        createdAt: new Date('2026-02-01'),
      }),
      makeRule({
        id: 'r2',
        priority: 0,
        matchCriteria: matchingCriteria,
        createdAt: new Date('2026-01-01'),
      }),
    ];
    const result = selectMatchingRule(rules, makeMessage());
    expect(result?.id).toBe('r2');
  });

  it('skips disabled rules', () => {
    const rules = [
      makeRule({ id: 'r1', priority: 0, enabled: false, matchCriteria: matchingCriteria }),
      makeRule({ id: 'r2', priority: 1, matchCriteria: matchingCriteria }),
    ];
    const result = selectMatchingRule(rules, makeMessage());
    expect(result?.id).toBe('r2');
  });

  it('returns null when no rules match', () => {
    const rules = [
      makeRule({ id: 'r1', matchCriteria: nonMatchingCriteria }),
    ];
    const result = selectMatchingRule(rules, makeMessage());
    expect(result).toBeNull();
  });

  it('skips rules with invalid matchCriteria without throwing', () => {
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const rules = [
      makeRule({ id: 'r1', priority: 0, matchCriteria: { invalid: true } }),
      makeRule({ id: 'r2', priority: 1, matchCriteria: matchingCriteria }),
    ];
    const result = selectMatchingRule(rules, makeMessage());
    expect(result?.id).toBe('r2');
    expect(spy).toHaveBeenCalledWith(expect.stringContaining('r1'));
    spy.mockRestore();
  });
});

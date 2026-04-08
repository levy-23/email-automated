import { describe, it, expect } from 'vitest';
import { MatchCriteriaSchema, parseMatchCriteria } from '../ruleSchema.js';

describe('MatchCriteriaSchema', () => {
  it('accepts a valid "from exact" condition', () => {
    const criteria = {
      combinator: 'all',
      conditions: [{ field: 'from', operator: 'exact', value: 'alice@example.com' }],
    };
    expect(() => parseMatchCriteria(criteria)).not.toThrow();
  });

  it('accepts all condition types', () => {
    const criteria = {
      combinator: 'any',
      conditions: [
        { field: 'from', operator: 'domain', value: 'example.com' },
        { field: 'to', operator: 'contains', value: 'team' },
        { field: 'subject', operator: 'startsWith', value: '[URGENT]' },
        { field: 'body', operator: 'contains', value: 'invoice' },
        { field: 'hasAttachment', value: true },
        { field: 'header', headerName: 'x-priority', operator: 'exact', value: '1' },
      ],
    };
    expect(() => parseMatchCriteria(criteria)).not.toThrow();
  });

  it('accepts nested condition groups', () => {
    const criteria = {
      combinator: 'any',
      conditions: [
        {
          combinator: 'all',
          conditions: [
            { field: 'from', operator: 'domain', value: 'example.com' },
            { field: 'subject', operator: 'contains', value: 'urgent' },
          ],
        },
        { field: 'hasAttachment', value: true },
      ],
    };
    expect(() => parseMatchCriteria(criteria)).not.toThrow();
  });

  it('rejects invalid field', () => {
    const criteria = {
      combinator: 'all',
      conditions: [{ field: 'invalid', operator: 'exact', value: 'test' }],
    };
    expect(() => parseMatchCriteria(criteria)).toThrow();
  });

  it('rejects invalid operator for field', () => {
    const criteria = {
      combinator: 'all',
      conditions: [{ field: 'from', operator: 'regex', value: 'test' }],
    };
    expect(() => parseMatchCriteria(criteria)).toThrow();
  });

  it('rejects regex exceeding 200 chars', () => {
    const criteria = {
      combinator: 'all',
      conditions: [{ field: 'subject', operator: 'regex', value: 'a'.repeat(201) }],
    };
    expect(() => parseMatchCriteria(criteria)).toThrow();
  });

  it('rejects catastrophic regex pattern', () => {
    const criteria = {
      combinator: 'all',
      conditions: [{ field: 'subject', operator: 'regex', value: '(a+)+b' }],
    };
    expect(() => parseMatchCriteria(criteria)).toThrow();
  });

  it('rejects invalid regex syntax', () => {
    const criteria = {
      combinator: 'all',
      conditions: [{ field: 'body', operator: 'regex', value: '[invalid' }],
    };
    expect(() => parseMatchCriteria(criteria)).toThrow();
  });

  it('rejects empty conditions array', () => {
    const criteria = { combinator: 'all', conditions: [] };
    expect(() => parseMatchCriteria(criteria)).toThrow();
  });

  it('rejects missing required fields', () => {
    const criteria = {
      combinator: 'all',
      conditions: [{ field: 'from', operator: 'exact' }],
    };
    expect(() => parseMatchCriteria(criteria)).toThrow();
  });

  it('accepts valid regex under 200 chars', () => {
    const criteria = {
      combinator: 'all',
      conditions: [{ field: 'subject', operator: 'regex', value: '^\\[URGENT\\].*' }],
    };
    expect(() => parseMatchCriteria(criteria)).not.toThrow();
  });
});

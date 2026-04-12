import { describe, it, expect } from 'vitest';
import {
  formToMatchCriteria,
  matchCriteriaToFormValues,
  extractConditionsFromForm,
} from '../cards/conditions.js';
import type { MatchCriteria } from '../../lib/ruleSchema.js';

describe('formToMatchCriteria', () => {
  it('converts a single from:contains condition', () => {
    const result = formToMatchCriteria('all', [
      { type: 'from:contains', value: 'example.com', headerName: '' },
    ]);
    expect(result).toEqual({
      combinator: 'all',
      conditions: [{ field: 'from', operator: 'contains', value: 'example.com' }],
    });
  });

  it('converts multiple conditions with "any" combinator', () => {
    const result = formToMatchCriteria('any', [
      { type: 'from:domain', value: 'test.com', headerName: '' },
      { type: 'subject:contains', value: 'invoice', headerName: '' },
    ]);
    expect(result).toEqual({
      combinator: 'any',
      conditions: [
        { field: 'from', operator: 'domain', value: 'test.com' },
        { field: 'subject', operator: 'contains', value: 'invoice' },
      ],
    });
  });

  it('handles hasAttachment conditions', () => {
    const result = formToMatchCriteria('all', [
      { type: 'hasAttachment:true', value: '', headerName: '' },
    ]);
    expect(result).toEqual({
      combinator: 'all',
      conditions: [{ field: 'hasAttachment', value: true }],
    });
  });

  it('handles hasAttachment:false', () => {
    const result = formToMatchCriteria('all', [
      { type: 'hasAttachment:false', value: '', headerName: '' },
    ]);
    expect(result).toEqual({
      combinator: 'all',
      conditions: [{ field: 'hasAttachment', value: false }],
    });
  });

  it('handles header conditions', () => {
    const result = formToMatchCriteria('all', [
      { type: 'header:contains', value: 'bulk', headerName: 'Precedence' },
    ]);
    expect(result).toEqual({
      combinator: 'all',
      conditions: [{ field: 'header', headerName: 'Precedence', operator: 'contains', value: 'bulk' }],
    });
  });

  it('skips empty conditions (no type selected)', () => {
    const result = formToMatchCriteria('all', [
      { type: '', value: 'ignored', headerName: '' },
      { type: 'from:exact', value: 'alice@test.com', headerName: '' },
    ]);
    expect(result.conditions).toHaveLength(1);
    expect(result.conditions[0]).toEqual({ field: 'from', operator: 'exact', value: 'alice@test.com' });
  });

  it('skips conditions with missing value (except hasAttachment)', () => {
    const result = formToMatchCriteria('all', [
      { type: 'from:contains', value: '', headerName: '' },
      { type: 'hasAttachment:true', value: '', headerName: '' },
    ]);
    expect(result.conditions).toHaveLength(1);
    expect(result.conditions[0]).toEqual({ field: 'hasAttachment', value: true });
  });

  it('skips header conditions with missing headerName', () => {
    const result = formToMatchCriteria('all', [
      { type: 'header:exact', value: 'test', headerName: '' },
      { type: 'from:exact', value: 'a@b.com', headerName: '' },
    ]);
    expect(result.conditions).toHaveLength(1);
  });

  it('throws when no valid conditions remain', () => {
    expect(() =>
      formToMatchCriteria('all', [{ type: '', value: '', headerName: '' }]),
    ).toThrow('At least one condition is required');
  });

  it('converts all field types correctly', () => {
    const result = formToMatchCriteria('all', [
      { type: 'to:exact', value: 'bob@test.com', headerName: '' },
      { type: 'body:regex', value: 'invoice\\d+', headerName: '' },
      { type: 'subject:startsWith', value: 'Re:', headerName: '' },
      { type: 'subject:equals', value: 'Hello', headerName: '' },
    ]);
    expect(result.conditions).toHaveLength(4);
    expect(result.conditions[0]).toEqual({ field: 'to', operator: 'exact', value: 'bob@test.com' });
    expect(result.conditions[1]).toEqual({ field: 'body', operator: 'regex', value: 'invoice\\d+' });
    expect(result.conditions[2]).toEqual({ field: 'subject', operator: 'startsWith', value: 'Re:' });
    expect(result.conditions[3]).toEqual({ field: 'subject', operator: 'equals', value: 'Hello' });
  });
});

describe('matchCriteriaToFormValues', () => {
  it('converts flat conditions', () => {
    const criteria: MatchCriteria = {
      combinator: 'any',
      conditions: [
        { field: 'from', operator: 'domain', value: 'example.com' },
        { field: 'subject', operator: 'contains', value: 'test' },
      ],
    };
    const result = matchCriteriaToFormValues(criteria);
    expect(result.combinator).toBe('any');
    expect(result.hasNestedGroups).toBe(false);
    expect(result.conditions).toHaveLength(2);
    expect(result.conditions[0]).toEqual({ type: 'from:domain', value: 'example.com', headerName: '' });
    expect(result.conditions[1]).toEqual({ type: 'subject:contains', value: 'test', headerName: '' });
  });

  it('converts hasAttachment conditions', () => {
    const criteria: MatchCriteria = {
      combinator: 'all',
      conditions: [{ field: 'hasAttachment', value: true }],
    };
    const result = matchCriteriaToFormValues(criteria);
    expect(result.conditions[0]).toEqual({ type: 'hasAttachment:true', value: '', headerName: '' });
  });

  it('converts header conditions', () => {
    const criteria: MatchCriteria = {
      combinator: 'all',
      conditions: [{ field: 'header', headerName: 'X-Custom', operator: 'exact', value: 'yes' }],
    };
    const result = matchCriteriaToFormValues(criteria);
    expect(result.conditions[0]).toEqual({ type: 'header:exact', value: 'yes', headerName: 'X-Custom' });
  });

  it('flattens nested groups and sets hasNestedGroups flag', () => {
    const criteria: MatchCriteria = {
      combinator: 'all',
      conditions: [
        { field: 'from', operator: 'domain', value: 'example.com' },
        {
          combinator: 'any',
          conditions: [
            { field: 'subject', operator: 'contains', value: 'invoice' },
            { field: 'subject', operator: 'contains', value: 'payment' },
          ],
        },
      ],
    };
    const result = matchCriteriaToFormValues(criteria);
    expect(result.hasNestedGroups).toBe(true);
    expect(result.conditions).toHaveLength(3);
    expect(result.conditions[0].type).toBe('from:domain');
    expect(result.conditions[1].type).toBe('subject:contains');
    expect(result.conditions[2].type).toBe('subject:contains');
  });

  it('limits to MAX_CONDITIONS (5)', () => {
    const criteria: MatchCriteria = {
      combinator: 'all',
      conditions: [
        { combinator: 'any', conditions: [
          { field: 'from', operator: 'exact', value: '1@a.com' },
          { field: 'from', operator: 'exact', value: '2@a.com' },
          { field: 'from', operator: 'exact', value: '3@a.com' },
          { field: 'from', operator: 'exact', value: '4@a.com' },
          { field: 'from', operator: 'exact', value: '5@a.com' },
          { field: 'from', operator: 'exact', value: '6@a.com' },
        ]},
      ],
    };
    const result = matchCriteriaToFormValues(criteria);
    expect(result.conditions).toHaveLength(5);
  });
});

describe('extractConditionsFromForm', () => {
  it('extracts conditions from formInputs', () => {
    const formInputs = {
      cond_0_type: { stringInputs: { value: ['from:contains'] } },
      cond_0_value: { stringInputs: { value: ['example.com'] } },
      cond_0_header: { stringInputs: { value: [''] } },
      cond_1_type: { stringInputs: { value: ['subject:equals'] } },
      cond_1_value: { stringInputs: { value: ['Hello'] } },
      cond_1_header: { stringInputs: { value: [''] } },
    };

    const result = extractConditionsFromForm(formInputs, 2);
    expect(result).toHaveLength(2);
    expect(result[0]).toEqual({ type: 'from:contains', value: 'example.com', headerName: '' });
    expect(result[1]).toEqual({ type: 'subject:equals', value: 'Hello', headerName: '' });
  });

  it('handles missing form inputs gracefully', () => {
    const result = extractConditionsFromForm({}, 3);
    expect(result).toHaveLength(3);
    expect(result[0]).toEqual({ type: '', value: '', headerName: '' });
  });
});

describe('round-trip: formToMatchCriteria → matchCriteriaToFormValues', () => {
  it('round-trips flat conditions', () => {
    const conditions = [
      { type: 'from:domain', value: 'test.com', headerName: '' },
      { type: 'subject:contains', value: 'urgent', headerName: '' },
    ];
    const criteria = formToMatchCriteria('any', conditions);
    const result = matchCriteriaToFormValues(criteria);
    expect(result.combinator).toBe('any');
    expect(result.conditions).toEqual(conditions);
    expect(result.hasNestedGroups).toBe(false);
  });
});

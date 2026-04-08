import { describe, it, expect } from 'vitest';
import { evaluateRule, extractDomain } from '../evaluator.js';
import type { MatchCriteria } from '../ruleSchema.js';
import type { EmailMessage } from '../email.js';

function makeMessage(overrides: Partial<EmailMessage> = {}): EmailMessage {
  return {
    id: 'msg-1',
    from: 'Alice <alice@example.com>',
    to: ['bob@example.com'],
    subject: 'Hello World',
    bodyText: 'This is the body text.',
    headers: { 'x-priority': '1', 'list-unsubscribe': '<mailto:unsub@example.com>' },
    hasAttachment: false,
    ...overrides,
  };
}

// --- extractDomain ---

describe('extractDomain', () => {
  it('extracts domain from "Name <email@domain>"', () => {
    expect(extractDomain('Alice <alice@example.com>')).toBe('example.com');
  });

  it('extracts domain from bare email', () => {
    expect(extractDomain('alice@example.com')).toBe('example.com');
  });

  it('handles subdomain', () => {
    expect(extractDomain('bob@mail.example.com')).toBe('mail.example.com');
  });

  it('returns empty string when no @', () => {
    expect(extractDomain('no-email-here')).toBe('');
  });
});

// --- From conditions ---

describe('from conditions', () => {
  it('exact match', () => {
    const criteria: MatchCriteria = {
      combinator: 'all',
      conditions: [{ field: 'from', operator: 'exact', value: 'Alice <alice@example.com>' }],
    };
    expect(evaluateRule(criteria, makeMessage())).toBe(true);
  });

  it('exact match is case-insensitive', () => {
    const criteria: MatchCriteria = {
      combinator: 'all',
      conditions: [{ field: 'from', operator: 'exact', value: 'ALICE <ALICE@EXAMPLE.COM>' }],
    };
    expect(evaluateRule(criteria, makeMessage())).toBe(true);
  });

  it('contains match', () => {
    const criteria: MatchCriteria = {
      combinator: 'all',
      conditions: [{ field: 'from', operator: 'contains', value: 'alice' }],
    };
    expect(evaluateRule(criteria, makeMessage())).toBe(true);
  });

  it('domain match', () => {
    const criteria: MatchCriteria = {
      combinator: 'all',
      conditions: [{ field: 'from', operator: 'domain', value: 'example.com' }],
    };
    expect(evaluateRule(criteria, makeMessage())).toBe(true);
  });

  it('domain mismatch', () => {
    const criteria: MatchCriteria = {
      combinator: 'all',
      conditions: [{ field: 'from', operator: 'domain', value: 'other.com' }],
    };
    expect(evaluateRule(criteria, makeMessage())).toBe(false);
  });
});

// --- To conditions ---

describe('to conditions', () => {
  it('exact match in array', () => {
    const criteria: MatchCriteria = {
      combinator: 'all',
      conditions: [{ field: 'to', operator: 'exact', value: 'bob@example.com' }],
    };
    expect(evaluateRule(criteria, makeMessage())).toBe(true);
  });

  it('contains match in array', () => {
    const criteria: MatchCriteria = {
      combinator: 'all',
      conditions: [{ field: 'to', operator: 'contains', value: 'bob' }],
    };
    expect(evaluateRule(criteria, makeMessage())).toBe(true);
  });

  it('no match in array', () => {
    const criteria: MatchCriteria = {
      combinator: 'all',
      conditions: [{ field: 'to', operator: 'exact', value: 'nobody@example.com' }],
    };
    expect(evaluateRule(criteria, makeMessage())).toBe(false);
  });
});

// --- Subject conditions ---

describe('subject conditions', () => {
  it('contains', () => {
    const criteria: MatchCriteria = {
      combinator: 'all',
      conditions: [{ field: 'subject', operator: 'contains', value: 'hello' }],
    };
    expect(evaluateRule(criteria, makeMessage())).toBe(true);
  });

  it('equals (case-insensitive)', () => {
    const criteria: MatchCriteria = {
      combinator: 'all',
      conditions: [{ field: 'subject', operator: 'equals', value: 'hello world' }],
    };
    expect(evaluateRule(criteria, makeMessage())).toBe(true);
  });

  it('startsWith', () => {
    const criteria: MatchCriteria = {
      combinator: 'all',
      conditions: [{ field: 'subject', operator: 'startsWith', value: 'Hello' }],
    };
    expect(evaluateRule(criteria, makeMessage())).toBe(true);
  });

  it('regex match', () => {
    const criteria: MatchCriteria = {
      combinator: 'all',
      conditions: [{ field: 'subject', operator: 'regex', value: '^Hello\\s\\w+$' }],
    };
    expect(evaluateRule(criteria, makeMessage())).toBe(true);
  });

  it('regex no match', () => {
    const criteria: MatchCriteria = {
      combinator: 'all',
      conditions: [{ field: 'subject', operator: 'regex', value: '^Goodbye' }],
    };
    expect(evaluateRule(criteria, makeMessage())).toBe(false);
  });
});

// --- Body conditions ---

describe('body conditions', () => {
  it('contains', () => {
    const criteria: MatchCriteria = {
      combinator: 'all',
      conditions: [{ field: 'body', operator: 'contains', value: 'body text' }],
    };
    expect(evaluateRule(criteria, makeMessage())).toBe(true);
  });

  it('regex', () => {
    const criteria: MatchCriteria = {
      combinator: 'all',
      conditions: [{ field: 'body', operator: 'regex', value: 'body\\s+text' }],
    };
    expect(evaluateRule(criteria, makeMessage())).toBe(true);
  });
});

// --- hasAttachment ---

describe('hasAttachment condition', () => {
  it('matches true', () => {
    const criteria: MatchCriteria = {
      combinator: 'all',
      conditions: [{ field: 'hasAttachment', value: true }],
    };
    expect(evaluateRule(criteria, makeMessage({ hasAttachment: true }))).toBe(true);
  });

  it('matches false', () => {
    const criteria: MatchCriteria = {
      combinator: 'all',
      conditions: [{ field: 'hasAttachment', value: false }],
    };
    expect(evaluateRule(criteria, makeMessage({ hasAttachment: false }))).toBe(true);
  });

  it('does not match when opposite', () => {
    const criteria: MatchCriteria = {
      combinator: 'all',
      conditions: [{ field: 'hasAttachment', value: true }],
    };
    expect(evaluateRule(criteria, makeMessage({ hasAttachment: false }))).toBe(false);
  });
});

// --- Header conditions ---

describe('header conditions', () => {
  it('exact match', () => {
    const criteria: MatchCriteria = {
      combinator: 'all',
      conditions: [{ field: 'header', headerName: 'x-priority', operator: 'exact', value: '1' }],
    };
    expect(evaluateRule(criteria, makeMessage())).toBe(true);
  });

  it('contains match', () => {
    const criteria: MatchCriteria = {
      combinator: 'all',
      conditions: [{ field: 'header', headerName: 'list-unsubscribe', operator: 'contains', value: 'unsub' }],
    };
    expect(evaluateRule(criteria, makeMessage())).toBe(true);
  });

  it('missing header returns false', () => {
    const criteria: MatchCriteria = {
      combinator: 'all',
      conditions: [{ field: 'header', headerName: 'x-nonexistent', operator: 'exact', value: 'anything' }],
    };
    expect(evaluateRule(criteria, makeMessage())).toBe(false);
  });

  it('header name is case-insensitive', () => {
    const criteria: MatchCriteria = {
      combinator: 'all',
      conditions: [{ field: 'header', headerName: 'X-Priority', operator: 'exact', value: '1' }],
    };
    expect(evaluateRule(criteria, makeMessage())).toBe(true);
  });
});

// --- Combinators ---

describe('combinator: all', () => {
  it('passes when all conditions match', () => {
    const criteria: MatchCriteria = {
      combinator: 'all',
      conditions: [
        { field: 'from', operator: 'domain', value: 'example.com' },
        { field: 'subject', operator: 'contains', value: 'Hello' },
      ],
    };
    expect(evaluateRule(criteria, makeMessage())).toBe(true);
  });

  it('fails when one condition does not match', () => {
    const criteria: MatchCriteria = {
      combinator: 'all',
      conditions: [
        { field: 'from', operator: 'domain', value: 'example.com' },
        { field: 'subject', operator: 'contains', value: 'nonexistent' },
      ],
    };
    expect(evaluateRule(criteria, makeMessage())).toBe(false);
  });
});

describe('combinator: any', () => {
  it('passes when at least one condition matches', () => {
    const criteria: MatchCriteria = {
      combinator: 'any',
      conditions: [
        { field: 'from', operator: 'domain', value: 'other.com' },
        { field: 'subject', operator: 'contains', value: 'Hello' },
      ],
    };
    expect(evaluateRule(criteria, makeMessage())).toBe(true);
  });

  it('fails when no conditions match', () => {
    const criteria: MatchCriteria = {
      combinator: 'any',
      conditions: [
        { field: 'from', operator: 'domain', value: 'other.com' },
        { field: 'subject', operator: 'contains', value: 'nonexistent' },
      ],
    };
    expect(evaluateRule(criteria, makeMessage())).toBe(false);
  });
});

// --- Nested groups ---

describe('nested condition groups', () => {
  it('top-level "any" with nested "all" groups', () => {
    const criteria: MatchCriteria = {
      combinator: 'any',
      conditions: [
        {
          combinator: 'all',
          conditions: [
            { field: 'from', operator: 'domain', value: 'other.com' },
            { field: 'subject', operator: 'contains', value: 'Hello' },
          ],
        },
        {
          combinator: 'all',
          conditions: [
            { field: 'from', operator: 'domain', value: 'example.com' },
            { field: 'hasAttachment', value: false },
          ],
        },
      ],
    };
    // First group fails (wrong domain), second group passes
    expect(evaluateRule(criteria, makeMessage())).toBe(true);
  });

  it('top-level "all" with nested "any" group', () => {
    const criteria: MatchCriteria = {
      combinator: 'all',
      conditions: [
        { field: 'from', operator: 'domain', value: 'example.com' },
        {
          combinator: 'any',
          conditions: [
            { field: 'subject', operator: 'contains', value: 'nonexistent' },
            { field: 'body', operator: 'contains', value: 'body' },
          ],
        },
      ],
    };
    expect(evaluateRule(criteria, makeMessage())).toBe(true);
  });
});

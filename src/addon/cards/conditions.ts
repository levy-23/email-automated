import type { SelectionItem } from '../types.js';
import type { MatchCriteria, Condition } from '../../lib/ruleSchema.js';
import { isConditionGroup } from '../../lib/ruleSchema.js';

// Combined field:operator dropdown options
export const CONDITION_OPTIONS: SelectionItem[] = [
  { text: 'From - contains email/name', value: 'from:contains' },
  { text: 'From - exact full match', value: 'from:exact' },
  { text: 'From - domain (e.g. gmail.com)', value: 'from:domain' },
  { text: 'To - contains', value: 'to:contains' },
  { text: 'To - exact match', value: 'to:exact' },
  { text: 'Subject - contains', value: 'subject:contains' },
  { text: 'Subject - equals exactly', value: 'subject:equals' },
  { text: 'Subject - starts with', value: 'subject:startsWith' },
  { text: 'Subject - regex', value: 'subject:regex' },
  { text: 'Body - contains', value: 'body:contains' },
  { text: 'Body - regex', value: 'body:regex' },
  { text: 'Has Attachment - yes', value: 'hasAttachment:true' },
  { text: 'Has Attachment - no', value: 'hasAttachment:false' },
  { text: 'Header - exact match', value: 'header:exact' },
  { text: 'Header - contains', value: 'header:contains' },
];

export const MAX_CONDITIONS = 5;

export interface ConditionFormValues {
  type: string;   // "field:operator" e.g. "from:contains"
  value: string;  // the match value
  headerName: string; // only for header conditions
}

export interface FormValues {
  combinator: 'all' | 'any';
  conditions: ConditionFormValues[];
  hasNestedGroups: boolean; // true if the original had nested groups (lost on edit)
}

/**
 * Convert MatchCriteria JSON → flat form values for the add-on UI.
 * Nested groups are flattened: their conditions are pulled to the top level.
 */
export function matchCriteriaToFormValues(criteria: MatchCriteria): FormValues {
  let hasNestedGroups = false;
  const conditions: ConditionFormValues[] = [];

  for (const item of criteria.conditions) {
    if (isConditionGroup(item)) {
      hasNestedGroups = true;
      // Flatten: pull nested conditions to top level
      for (const nested of item.conditions) {
        conditions.push(conditionToFormValue(nested));
      }
    } else {
      conditions.push(conditionToFormValue(item));
    }
  }

  return {
    combinator: criteria.combinator,
    conditions: conditions.slice(0, MAX_CONDITIONS),
    hasNestedGroups,
  };
}

function conditionToFormValue(c: Condition): ConditionFormValues {
  if (c.field === 'hasAttachment') {
    return {
      type: `hasAttachment:${c.value}`,
      value: '',
      headerName: '',
    };
  }
  if (c.field === 'header') {
    return {
      type: `header:${c.operator}`,
      value: c.value,
      headerName: c.headerName,
    };
  }
  return {
    type: `${c.field}:${c.operator}`,
    value: c.value,
    headerName: '',
  };
}

/**
 * Convert flat form values → MatchCriteria JSON.
 * Only non-empty conditions (with a selected type) are included.
 */
export function formToMatchCriteria(
  combinator: 'all' | 'any',
  conditions: ConditionFormValues[],
): MatchCriteria {
  const parsed: Condition[] = [];

  for (const cond of conditions) {
    if (!cond.type) continue;

    const [field, operator] = cond.type.split(':');

    if (field === 'hasAttachment') {
      parsed.push({ field: 'hasAttachment', value: operator === 'true' });
      continue;
    }

    if (field === 'header') {
      if (!cond.value || !cond.headerName) continue;
      parsed.push({
        field: 'header',
        headerName: cond.headerName,
        operator: operator as 'exact' | 'contains',
        value: cond.value,
      });
      continue;
    }

    if (!cond.value) continue;

    switch (field) {
      case 'from':
        parsed.push({
          field: 'from',
          operator: operator as 'exact' | 'contains' | 'domain',
          value: cond.value,
        });
        break;
      case 'to':
        parsed.push({
          field: 'to',
          operator: operator as 'exact' | 'contains',
          value: cond.value,
        });
        break;
      case 'subject':
        parsed.push({
          field: 'subject',
          operator: operator as 'contains' | 'equals' | 'regex' | 'startsWith',
          value: cond.value,
        });
        break;
      case 'body':
        parsed.push({
          field: 'body',
          operator: operator as 'contains' | 'regex',
          value: cond.value,
        });
        break;
    }
  }

  if (parsed.length === 0) {
    throw new Error('At least one condition is required');
  }

  return { combinator, conditions: parsed };
}

/**
 * Extract condition form values from Google's formInputs object.
 */
export function extractConditionsFromForm(
  formInputs: Record<string, { stringInputs?: { value: string[] } }>,
  count: number,
): ConditionFormValues[] {
  const conditions: ConditionFormValues[] = [];

  for (let i = 0; i < count; i++) {
    const type = formInputs[`cond_${i}_type`]?.stringInputs?.value?.[0] ?? '';
    const value = formInputs[`cond_${i}_value`]?.stringInputs?.value?.[0] ?? '';
    const headerName = formInputs[`cond_${i}_header`]?.stringInputs?.value?.[0] ?? '';
    conditions.push({ type, value, headerName });
  }

  return conditions;
}

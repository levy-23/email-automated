import type { Request, Response } from 'express';
import { prisma } from '../../lib/prisma.js';
import { parseMatchCriteria } from '../../lib/ruleSchema.js';
import { logActivity, Actions } from '../../lib/activityLog.js';
import {
  card,
  section,
  decoratedText,
  textInput,
  dropdown,
  buttonList,
  actionButton,
  dangerButton,
  textParagraph,
  divider,
  pushCardResponse,
  notifyAndRefresh,
  errorResponse,
  action,
  param,
} from '../cards/builders.js';
import {
  CONDITION_OPTIONS,
  MAX_CONDITIONS,
  matchCriteriaToFormValues,
  formToMatchCriteria,
  extractConditionsFromForm,
} from '../cards/conditions.js';
import type { Widget, SelectionItem } from '../types.js';
import type { ConditionFormValues, FormValues } from '../cards/conditions.js';

function getBaseUrl(): string {
  return process.env.BASE_URL || `http://localhost:${process.env.PORT || 3000}`;
}

function buildRuleFormCard(opts: {
  ruleId?: string;
  name: string;
  priority: string;
  enabled: boolean;
  combinator: 'all' | 'any';
  conditions: ConditionFormValues[];
  conditionCount: number;
  labelName: string;
  autoReplyEnabled: boolean;
  autoReplyBody: string;
  hasNestedGroups?: boolean;
}): ReturnType<typeof card> {
  const baseUrl = getBaseUrl();
  const isEdit = !!opts.ruleId;
  const title = isEdit ? 'Edit Rule' : 'Create Rule';

  const widgets: Widget[] = [];

  // Basic info
  const basicWidgets: Widget[] = [
    textInput({ name: 'name', label: 'Rule Name', value: opts.name }),
    textInput({ name: 'priority', label: 'Priority (0 = highest)', value: opts.priority, hint: 'Lower number = higher priority' }),
    decoratedText({
      text: 'Enabled',
      switchControl: {
        name: 'enabled',
        value: 'true',
        selected: opts.enabled,
        action: action(`${baseUrl}/addon/rules/form`, opts.ruleId ? [param('ruleId', opts.ruleId)] : []),
      },
    }),
  ];

  // Match criteria section
  const conditionWidgets: Widget[] = [];

  if (opts.hasNestedGroups) {
    conditionWidgets.push(
      textParagraph('⚠ This rule has nested condition groups. Editing here will flatten them.'),
    );
  }

  // Combinator dropdown
  const combinatorItems: SelectionItem[] = [
    { text: 'Match ALL conditions', value: 'all', selected: opts.combinator === 'all' },
    { text: 'Match ANY condition', value: 'any', selected: opts.combinator === 'any' },
  ];
  conditionWidgets.push(dropdown({ name: 'combinator', label: 'Matching Mode', items: combinatorItems }));

  // Condition slots
  for (let i = 0; i < opts.conditionCount; i++) {
    const cond = opts.conditions[i] ?? { type: '', value: '', headerName: '' };
    conditionWidgets.push(divider());

    // Type dropdown with selected item
    const typeItems = CONDITION_OPTIONS.map((opt) => ({
      ...opt,
      selected: opt.value === cond.type,
    }));
    conditionWidgets.push(
      dropdown({ name: `cond_${i}_type`, label: `Condition ${i + 1}`, items: typeItems }),
    );
    conditionWidgets.push(
      textInput({ name: `cond_${i}_value`, label: 'Value', value: cond.value, hint: 'Not needed for "Has Attachment"' }),
    );
    conditionWidgets.push(
      textInput({ name: `cond_${i}_header`, label: 'Header Name', value: cond.headerName, hint: 'Only for Header conditions' }),
    );
  }

  // Add condition button (if under max)
  if (opts.conditionCount < MAX_CONDITIONS) {
    const addParams = [param('condCount', String(opts.conditionCount + 1))];
    if (opts.ruleId) addParams.push(param('ruleId', opts.ruleId));
    addParams.push(param('preserveForm', 'true'));
    conditionWidgets.push(
      buttonList([actionButton('+ Add Condition', `${baseUrl}/addon/rules/form`, addParams)]),
    );
  }

  // Actions section
  const actionWidgets: Widget[] = [
    textInput({ name: 'labelName', label: 'Label Name', value: opts.labelName, hint: 'Gmail label to apply (optional)' }),
    decoratedText({
      text: 'Auto-Reply',
      switchControl: {
        name: 'autoReplyEnabled',
        value: 'true',
        selected: opts.autoReplyEnabled,
        action: action(`${baseUrl}/addon/rules/form`, opts.ruleId ? [param('ruleId', opts.ruleId)] : []),
      },
    }),
    textInput({
      name: 'autoReplyBody',
      label: 'Auto-Reply Template',
      value: opts.autoReplyBody,
      multiline: true,
      hint: 'Variables: {{senderName}}, {{senderEmail}}, {{subject}}',
    }),
  ];

  // Submit buttons
  const submitParams = opts.ruleId ? [param('ruleId', opts.ruleId)] : [];
  const submitButtons: ReturnType<typeof actionButton>[] = [
    actionButton('Save Rule', `${baseUrl}/addon/rules/save`, submitParams),
  ];
  if (isEdit) {
    submitButtons.push(
      dangerButton('Delete', `${baseUrl}/addon/rules/delete-confirm`, [param('ruleId', opts.ruleId!)]),
    );
  }

  return card({ title }, [
    section('Basic Info', basicWidgets),
    section('Match Conditions', conditionWidgets),
    section('Actions', actionWidgets),
    section(undefined, [buttonList(submitButtons)]),
  ]);
}

/**
 * Show the create/edit rule form.
 */
export async function ruleForm(req: Request, res: Response): Promise<void> {
  const user = req.addonUser!;
  const params = req.body?.commonEventObject?.parameters ?? {};
  const formInputs = req.body?.commonEventObject?.formInputs ?? {};
  const ruleId = params.ruleId;
  const preserveForm = params.preserveForm === 'true';
  const condCountParam = params.condCount;

  try {
    // If preserveForm, re-render with current form values (e.g. after "Add Condition")
    if (preserveForm && condCountParam) {
      const condCount = Math.min(parseInt(condCountParam, 10) || 1, MAX_CONDITIONS);
      const existingConditions = extractConditionsFromForm(formInputs, condCount - 1);

      res.json(pushCardResponse(buildRuleFormCard({
        ruleId,
        name: formInputs.name?.stringInputs?.value?.[0] ?? '',
        priority: formInputs.priority?.stringInputs?.value?.[0] ?? '0',
        enabled: formInputs.enabled?.stringInputs?.value?.[0] !== undefined,
        combinator: (formInputs.combinator?.stringInputs?.value?.[0] as 'all' | 'any') ?? 'all',
        conditions: existingConditions,
        conditionCount: condCount,
        labelName: formInputs.labelName?.stringInputs?.value?.[0] ?? '',
        autoReplyEnabled: formInputs.autoReplyEnabled?.stringInputs?.value?.[0] !== undefined,
        autoReplyBody: formInputs.autoReplyBody?.stringInputs?.value?.[0] ?? '',
      })));
      return;
    }

    // Edit mode: load existing rule
    if (ruleId) {
      const rule = await prisma.rule.findFirst({
        where: { id: ruleId, userId: user.id },
      });

      if (!rule) {
        res.json(errorResponse('Rule not found.'));
        return;
      }

      let formValues: FormValues;
      try {
        const criteria = parseMatchCriteria(rule.matchCriteria);
        formValues = matchCriteriaToFormValues(criteria);
      } catch {
        formValues = { combinator: 'all', conditions: [], hasNestedGroups: false };
      }

      res.json(pushCardResponse(buildRuleFormCard({
        ruleId: rule.id,
        name: rule.name,
        priority: String(rule.priority),
        enabled: rule.enabled,
        combinator: formValues.combinator,
        conditions: formValues.conditions,
        conditionCount: Math.max(formValues.conditions.length, 1),
        labelName: rule.labelName ?? '',
        autoReplyEnabled: rule.autoReplyEnabled,
        autoReplyBody: rule.autoReplyBody ?? '',
        hasNestedGroups: formValues.hasNestedGroups,
      })));
      return;
    }

    // Create mode: empty form with 1 condition slot
    res.json(pushCardResponse(buildRuleFormCard({
      name: '',
      priority: '0',
      enabled: true,
      combinator: 'all',
      conditions: [],
      conditionCount: 1,
      labelName: '',
      autoReplyEnabled: false,
      autoReplyBody: '',
    })));
  } catch (err) {
    console.error('Rule form error:', err);
    res.json(errorResponse('Failed to load rule form.'));
  }
}

/**
 * Save (create or update) a rule from form submission.
 */
export async function ruleSave(req: Request, res: Response): Promise<void> {
  const user = req.addonUser!;
  const baseUrl = getBaseUrl();
  const params = req.body?.commonEventObject?.parameters ?? {};
  const formInputs = req.body?.commonEventObject?.formInputs ?? {};
  const ruleId = params.ruleId;

  try {
    const name = formInputs.name?.stringInputs?.value?.[0]?.trim();
    if (!name) {
      res.json(errorResponse('Rule name is required.'));
      return;
    }

    const priority = parseInt(formInputs.priority?.stringInputs?.value?.[0] ?? '0', 10);
    const enabled = formInputs.enabled?.stringInputs?.value?.[0] !== undefined;
    const combinator = (formInputs.combinator?.stringInputs?.value?.[0] as 'all' | 'any') ?? 'all';
    const labelName = formInputs.labelName?.stringInputs?.value?.[0]?.trim() || null;
    const autoReplyEnabled = formInputs.autoReplyEnabled?.stringInputs?.value?.[0] !== undefined;
    const autoReplyBody = formInputs.autoReplyBody?.stringInputs?.value?.[0]?.trim() || null;

    // Validate at least one action
    if (!labelName && !autoReplyEnabled) {
      res.json(errorResponse('Rule must have at least one action: a label name or auto-reply enabled.'));
      return;
    }

    if (autoReplyEnabled && !autoReplyBody) {
      res.json(errorResponse('Auto-reply body is required when auto-reply is enabled.'));
      return;
    }

    // Build match criteria from condition slots
    const condCount = Math.min(
      parseInt(params.condCount ?? '5', 10) || MAX_CONDITIONS,
      MAX_CONDITIONS,
    );
    const conditions = extractConditionsFromForm(formInputs, condCount);

    let matchCriteria;
    try {
      matchCriteria = formToMatchCriteria(combinator, conditions);
    } catch {
      res.json(errorResponse('At least one valid condition is required.'));
      return;
    }

    // Validate with Zod
    try {
      parseMatchCriteria(matchCriteria);
    } catch {
      res.json(errorResponse('Invalid match criteria. Please check your conditions.'));
      return;
    }

    if (ruleId) {
      // Update existing rule
      const existing = await prisma.rule.findFirst({
        where: { id: ruleId, userId: user.id },
      });
      if (!existing) {
        res.json(errorResponse('Rule not found.'));
        return;
      }

      await prisma.rule.update({
        where: { id: ruleId },
        data: { name, priority, enabled, matchCriteria, labelName, autoReplyEnabled, autoReplyBody },
      });

      await logActivity(user.id, Actions.RULE_UPDATED, {
        ruleId,
        changedFields: ['name', 'priority', 'enabled', 'matchCriteria', 'labelName', 'autoReplyEnabled', 'autoReplyBody'],
      });
    } else {
      // Create new rule
      const rule = await prisma.rule.create({
        data: {
          userId: user.id,
          name,
          priority: isNaN(priority) ? 0 : priority,
          enabled,
          matchCriteria,
          labelName,
          autoReplyEnabled,
          autoReplyBody,
        },
      });

      await logActivity(user.id, Actions.RULE_CREATED, { ruleId: rule.id, name });
    }

    // Refresh rules list
    const rules = await prisma.rule.findMany({
      where: { userId: user.id },
      orderBy: [{ priority: 'asc' }, { createdAt: 'asc' }],
      select: { id: true, name: true, enabled: true, priority: true, labelName: true, autoReplyEnabled: true },
    });

    // Import buildRulesCard to create the refreshed list — but to avoid circular deps,
    // just navigate back with notification
    const notification = ruleId ? 'Rule updated' : 'Rule created';
    const rulesCard = card({ title: 'Rules' }, [
      section(
        `${rules.length} rule${rules.length !== 1 ? 's' : ''}`,
        rules.map((r) => {
          const actions: string[] = [];
          if (r.labelName) actions.push(`Label: ${r.labelName}`);
          if (r.autoReplyEnabled) actions.push('Auto-reply: ON');
          return decoratedText({
            text: r.name,
            topLabel: `Priority ${r.priority}`,
            bottomLabel: actions.join(' | ') || 'No actions',
            onClick: action(`${baseUrl}/addon/rules/form`, [param('ruleId', r.id)]),
            switchControl: {
              name: `toggle_${r.id}`,
              value: r.id,
              selected: r.enabled,
              action: action(`${baseUrl}/addon/rules/toggle`, [param('ruleId', r.id)]),
            },
          });
        }),
      ),
      section(undefined, [
        buttonList([actionButton('Create Rule', `${baseUrl}/addon/rules/form`)]),
      ]),
    ]);

    res.json(notifyAndRefresh(notification, rulesCard));
  } catch (err) {
    console.error('Rule save error:', err);
    res.json(errorResponse('Failed to save rule. Please try again.'));
  }
}

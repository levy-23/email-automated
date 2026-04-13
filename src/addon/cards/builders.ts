import type {
  CardV2,
  CardHeader,
  Section,
  Widget,
  Button,
  Action,
  ActionParameter,
  RenderActions,
  Navigation,
  SelectionItem,
  Color,
  DecoratedText,
  TextInput,
  SelectionInput,
} from '../types.js';

// --- Card construction ---

export function card(header: CardHeader | undefined, sections: Section[]): CardV2 {
  const c: CardV2 = { sections };
  if (header) c.header = header;
  return c;
}

export function section(header: string | undefined, widgets: Widget[]): Section {
  const s: Section = { widgets };
  if (header) s.header = header;
  return s;
}

// --- Widget helpers ---

export function textParagraph(text: string): Widget {
  return { textParagraph: { text } };
}

export function decoratedText(opts: {
  text: string;
  topLabel?: string;
  bottomLabel?: string;
  icon?: string;
  wrapText?: boolean;
  onClick?: Action;
  switchControl?: {
    name: string;
    value: string;
    selected: boolean;
    action?: Action;
  };
}): Widget {
  const dt: DecoratedText = { text: opts.text };
  if (opts.topLabel) dt.topLabel = opts.topLabel;
  if (opts.bottomLabel) dt.bottomLabel = opts.bottomLabel;
  if (opts.wrapText) dt.wrapText = true;
  if (opts.icon) dt.startIcon = { knownIcon: opts.icon };
  if (opts.onClick) dt.onClick = { action: opts.onClick };
  if (opts.switchControl) {
    dt.switchControl = {
      name: opts.switchControl.name,
      value: opts.switchControl.value,
      selected: opts.switchControl.selected,
      controlType: 'SWITCH',
    };
    if (opts.switchControl.action) {
      dt.switchControl.onChangeAction = opts.switchControl.action;
    }
  }
  return { decoratedText: dt };
}

export function textInput(opts: {
  name: string;
  label: string;
  value?: string;
  hint?: string;
  multiline?: boolean;
}): Widget {
  const ti: TextInput = {
    name: opts.name,
    label: opts.label,
  };
  if (opts.value !== undefined) ti.value = opts.value;
  if (opts.hint) ti.hintText = opts.hint;
  if (opts.multiline) ti.type = 'MULTIPLE_LINE';
  return { textInput: ti };
}

export function dropdown(opts: {
  name: string;
  label: string;
  items: SelectionItem[];
  onChange?: Action;
}): Widget {
  const si: SelectionInput = {
    name: opts.name,
    label: opts.label,
    type: 'DROPDOWN',
    items: opts.items,
  };
  if (opts.onChange) si.onChangeAction = opts.onChange;
  return { selectionInput: si };
}

export function buttonList(buttons: Button[]): Widget {
  return { buttonList: { buttons } };
}

export function divider(): Widget {
  return { divider: {} };
}

// --- Button helpers ---

export function actionButton(text: string, functionUrl: string, params?: ActionParameter[]): Button {
  const action: Action = { function: functionUrl };
  if (params?.length) action.parameters = params;
  return { text, onClick: { action } };
}

export function linkButton(text: string, url: string): Button {
  return { text, onClick: { openLink: { url } } };
}

export function dangerButton(text: string, functionUrl: string, params?: ActionParameter[]): Button {
  const btn = actionButton(text, functionUrl, params);
  btn.color = { red: 0.8, green: 0.1, blue: 0.1, alpha: 1 } as Color;
  return btn;
}

// --- Action helpers ---

export function action(functionUrl: string, params?: ActionParameter[]): Action {
  const a: Action = { function: functionUrl };
  if (params?.length) a.parameters = params;
  return a;
}

export function param(key: string, value: string): ActionParameter {
  return { key, value };
}

// --- Response helpers ---

export function pushCardResponse(c: CardV2): RenderActions {
  return {
    action: {
      navigations: [{ pushCard: c }],
    },
  };
}

export function updateCardResponse(c: CardV2): RenderActions {
  return {
    action: {
      navigations: [{ updateCard: c }],
    },
  };
}

export function navResponse(navigations: Navigation[], notification?: string): RenderActions {
  const result: RenderActions = {
    action: { navigations },
  };
  if (notification) {
    result.action.notification = { text: notification };
  }
  return result;
}

export function notifyAndRefresh(notification: string, refreshedCard: CardV2): RenderActions {
  return {
    action: {
      navigations: [{ popToRoot: true }, { pushCard: refreshedCard }],
      notification: { text: notification },
    },
  };
}

export function errorResponse(message: string): RenderActions {
  return pushCardResponse(
    card({ title: 'Error' }, [
      section(undefined, [textParagraph(message)]),
    ]),
  );
}

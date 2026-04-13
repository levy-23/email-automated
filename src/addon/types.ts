// Card JSON types for Google Workspace Add-on (HTTP alternate runtimes)
// Reference: https://developers.google.com/workspace/add-ons/reference/rpc/google.apps.card.v1

export interface AddonUser {
  id: string;
  email: string;
  name: string | null;
  googleSub: string;
}

declare global {
  namespace Express {
    interface Request {
      addonUser?: AddonUser;
    }
  }
}

// --- Card JSON structures ---

export interface CardV2 {
  header?: CardHeader;
  sections?: Section[];
  fixedFooter?: FixedFooter;
}

export interface CardHeader {
  title: string;
  subtitle?: string;
  imageUrl?: string;
  imageType?: 'CIRCLE' | 'SQUARE';
}

export interface Section {
  header?: string;
  widgets: Widget[];
  collapsible?: boolean;
  uncollapsibleWidgetsCount?: number;
}

export interface FixedFooter {
  primaryButton?: Button;
  secondaryButton?: Button;
}

// --- Widget types ---

export type Widget =
  | { textParagraph: TextParagraph }
  | { decoratedText: DecoratedText }
  | { textInput: TextInput }
  | { selectionInput: SelectionInput }
  | { buttonList: ButtonList }
  | { divider: Record<string, never> };

export interface TextParagraph {
  text: string;
}

export interface DecoratedText {
  topLabel?: string;
  text: string;
  bottomLabel?: string;
  startIcon?: Icon;
  switchControl?: SwitchControl;
  onClick?: OnClick;
  wrapText?: boolean;
}

export interface TextInput {
  name: string;
  label: string;
  value?: string;
  hintText?: string;
  type?: 'SINGLE_LINE' | 'MULTIPLE_LINE';
  onChangeAction?: Action;
}

export interface SelectionInput {
  name: string;
  label: string;
  type: 'DROPDOWN' | 'CHECK_BOX' | 'RADIO_BUTTON' | 'SWITCH' | 'MULTI_SELECT';
  items: SelectionItem[];
  onChangeAction?: Action;
}

export interface SelectionItem {
  text: string;
  value: string;
  selected?: boolean;
}

export interface ButtonList {
  buttons: Button[];
}

export interface Button {
  text: string;
  onClick: OnClick;
  color?: Color;
  disabled?: boolean;
}

export interface Color {
  red?: number;
  green?: number;
  blue?: number;
  alpha?: number;
}

export interface SwitchControl {
  name: string;
  value: string;
  selected?: boolean;
  onChangeAction?: Action;
  controlType?: 'SWITCH' | 'CHECK_BOX';
}

export interface Icon {
  knownIcon?: string;
  iconUrl?: string;
}

export interface OnClick {
  action?: Action;
  openLink?: { url: string };
}

export interface Action {
  function: string;
  parameters?: ActionParameter[];
  loadIndicator?: 'SPINNER' | 'NONE';
}

export interface ActionParameter {
  key: string;
  value: string;
}

// --- Response types ---

export interface RenderActions {
  action: {
    navigations?: Navigation[];
    notification?: Notification;
  };
}

export type Navigation =
  | { pushCard: CardV2 }
  | { popCard: true }
  | { popToRoot: true }
  | { updateCard: CardV2 };

export interface Notification {
  text: string;
}

// --- Request types (what Google sends) ---

export interface AddonRequest {
  commonEventObject?: {
    hostApp?: string;
    platform?: string;
    userLocale?: string;
    timeZone?: { id: string };
    formInputs?: Record<string, FormInputValue>;
    parameters?: Record<string, string>;
  };
  authorizationEventObject?: {
    userIdToken?: string;
    systemIdToken?: string;
    userOAuthToken?: string;
  };
  gmail?: {
    messageId?: string;
    threadId?: string;
    accessToken?: string;
  };
}

export interface FormInputValue {
  stringInputs?: { value: string[] };
  dateTimeInput?: { msSinceEpoch: string };
  dateInput?: { msSinceEpoch: string };
  timeInput?: { hours: number; minutes: number };
}

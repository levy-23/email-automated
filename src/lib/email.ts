/** Provider-agnostic email representation. Gmail adapter (Phase 4) will map to this. */
export interface EmailMessage {
  id: string;
  from: string;
  to: string[];
  subject: string;
  bodyText: string;
  headers: Record<string, string>;
  hasAttachment: boolean;
}

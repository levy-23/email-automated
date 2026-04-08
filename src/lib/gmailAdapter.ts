import { gmail_v1 } from 'googleapis';
import { convert } from 'html-to-text';
import type { EmailMessage } from './email.js';

type MessagePart = gmail_v1.Schema$MessagePart;

function decodeBase64Url(data: string): string {
  return Buffer.from(data, 'base64url').toString('utf-8');
}

function findPartByMimeType(part: MessagePart, mimeType: string): MessagePart | null {
  if (part.mimeType === mimeType && part.body?.data) {
    return part;
  }
  for (const child of part.parts ?? []) {
    const found = findPartByMimeType(child, mimeType);
    if (found) return found;
  }
  return null;
}

function hasAttachment(part: MessagePart): boolean {
  if (part.filename && part.filename.length > 0) {
    return true;
  }
  for (const child of part.parts ?? []) {
    if (hasAttachment(child)) return true;
  }
  return false;
}

function extractBody(payload: MessagePart): string {
  // Prefer text/plain
  const plainPart = findPartByMimeType(payload, 'text/plain');
  if (plainPart?.body?.data) {
    return decodeBase64Url(plainPart.body.data);
  }

  // Fall back to stripped HTML
  const htmlPart = findPartByMimeType(payload, 'text/html');
  if (htmlPart?.body?.data) {
    return convert(decodeBase64Url(htmlPart.body.data));
  }

  return '';
}

export function gmailMessageToEmailMessage(msg: gmail_v1.Schema$Message): EmailMessage {
  const payload = msg.payload;
  const rawHeaders = payload?.headers ?? [];

  const headers: Record<string, string> = {};
  for (const h of rawHeaders) {
    if (h.name && h.value) {
      headers[h.name.toLowerCase()] = h.value;
    }
  }

  const from = headers['from'] ?? '';
  const subject = headers['subject'] ?? '';
  const toRaw = headers['to'] ?? '';
  const to = toRaw
    ? toRaw.split(',').map((addr) => addr.trim()).filter(Boolean)
    : [];

  const bodyText = payload ? extractBody(payload) : '';
  const attachment = payload ? hasAttachment(payload) : false;

  return {
    id: msg.id ?? '',
    from,
    to,
    subject,
    bodyText,
    headers,
    hasAttachment: attachment,
  };
}

import { gmail_v1 } from 'googleapis';

export interface ReplyOptions {
  to: string;
  subject: string;
  bodyText: string;
  inReplyTo: string;
  references: string;
  threadId: string;
}

export function interpolateTemplate(
  template: string,
  variables: Record<string, string>,
): string {
  return template.replace(/\{\{(\w+)\}\}/g, (match, key) => {
    return variables[key] ?? match;
  });
}

export function buildReplyRaw(options: ReplyOptions, fromEmail: string): string {
  const subject = options.subject.startsWith('Re:')
    ? options.subject
    : `Re: ${options.subject}`;

  const lines: string[] = [
    `From: ${fromEmail}`,
    `To: ${options.to}`,
    `Subject: ${subject}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
  ];

  if (options.inReplyTo) {
    lines.push(`In-Reply-To: ${options.inReplyTo}`);
  }
  if (options.references) {
    lines.push(`References: ${options.references}`);
  }

  lines.push('', options.bodyText);

  const raw = lines.join('\r\n');
  return Buffer.from(raw, 'utf-8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

export async function sendReply(
  gmail: gmail_v1.Gmail,
  options: ReplyOptions,
  fromEmail: string,
): Promise<string> {
  const raw = buildReplyRaw(options, fromEmail);

  const res = await gmail.users.messages.send({
    userId: 'me',
    requestBody: {
      raw,
      threadId: options.threadId,
    },
  });

  return res.data.id!;
}

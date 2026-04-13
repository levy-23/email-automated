import type { Request, Response } from 'express';
import {
  card,
  section,
  textParagraph,
  pushCardResponse,
} from '../cards/builders.js';

export async function guide(_req: Request, res: Response): Promise<void> {
  res.json(pushCardResponse(
    card({ title: 'Guide' }, [
      section('How It Works', [
        textParagraph(
          'Email Automated watches your inbox in real-time. When a new email arrives, it checks your rules in priority order (lowest number first). The first matching rule wins.',
        ),
      ]),
      section('Creating Rules', [
        textParagraph(
          '<b>Conditions</b> — Choose what to match: sender address, subject, body text, attachments, or email headers. Use "contains" for partial matches or "regex" for advanced patterns.',
        ),
        textParagraph(
          '<b>Actions</b> — Each rule can apply a Gmail label, send an auto-reply, or both. At least one action is required.',
        ),
        textParagraph(
          '<b>Priority</b> — Rules are checked in order from lowest to highest number. If two rules could match, only the first one runs. Use this to set up fallback rules.',
        ),
      ]),
      section('Condition Types', [
        textParagraph(
          '<b>From</b> — Match sender by email, name, or domain (e.g. gmail.com)\n'
          + '<b>To</b> — Match recipient address\n'
          + '<b>Subject</b> — Match subject line (contains, equals, starts with, or regex)\n'
          + '<b>Body</b> — Match email body text (contains or regex)\n'
          + '<b>Has Attachment</b> — Match emails with or without attachments\n'
          + '<b>Header</b> — Match specific email headers (advanced)',
        ),
      ]),
      section('Auto-Reply', [
        textParagraph(
          'Auto-replies are sent once per thread per rule to prevent loops. They are never sent to noreply addresses, mailing lists, or your own email. Use template variables: <b>{{senderName}}</b>, <b>{{senderEmail}}</b>, <b>{{subject}}</b>.',
        ),
      ]),
      section('Labels', [
        textParagraph(
          'Labels are created automatically in Gmail if they don\'t exist yet. You can also manually move emails in and out of labels directly in Gmail — drag and drop, or use the label button in the toolbar.',
        ),
      ]),
      section('Tips', [
        textParagraph(
          '• Use <b>"From - contains"</b> instead of "exact match" for sender emails — the from field often includes a display name\n'
          + '• Use <b>"From - domain"</b> to match all emails from a company (e.g. "amazon.com")\n'
          + '• Test your rules using the test feature before relying on them\n'
          + '• You can disable a rule temporarily without deleting it using the toggle in the rules list\n'
          + '• Gmail labels can be nested — use "Parent/Child" format (e.g. "Work/Invoices")\n'
          + '• Manually star, archive, or snooze emails in Gmail alongside automated labels',
        ),
      ]),
    ]),
  ));
}

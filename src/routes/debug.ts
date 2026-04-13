import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { getGmailClient } from '../lib/gmail.js';
import { processMessage } from '../lib/processMessage.js';
import { startWatch, stopWatch } from '../lib/gmailWatch.js';
import { sendReply } from '../lib/gmailSend.js';
import { gmailMessageToEmailMessage } from '../lib/gmailAdapter.js';
import { createChildLogger } from '../lib/logger.js';

const log = createChildLogger('debug');

const router = Router();

router.post('/debug/process-message', requireAuth, async (req, res) => {
  const { gmailMessageId } = req.body as { gmailMessageId?: string };
  if (!gmailMessageId) {
    res.status(400).json({ error: 'Missing gmailMessageId in request body' });
    return;
  }

  try {
    const result = await processMessage(req.user!.sub, gmailMessageId);
    res.json(result);
  } catch (err) {
    log.error({ err }, 'process-message error');
    res.status(500).json({ error: 'Failed to process message' });
  }
});

router.post('/debug/process-latest', requireAuth, async (req, res) => {
  try {
    const userId = req.user!.sub;
    const { gmail } = await getGmailClient(userId);

    const list = await gmail.users.messages.list({
      userId: 'me',
      maxResults: 1,
      labelIds: ['INBOX'],
    });

    const messageId = list.data.messages?.[0]?.id;
    if (!messageId) {
      res.status(404).json({ error: 'No messages found in inbox' });
      return;
    }

    const result = await processMessage(userId, messageId);
    res.json(result);
  } catch (err) {
    log.error({ err }, 'process-latest error');
    res.status(500).json({ error: 'Failed to process latest message' });
  }
});

router.post('/debug/start-watch', requireAuth, async (req, res) => {
  try {
    const userId = req.user!.sub;
    const { gmail } = await getGmailClient(userId);
    const topicName = process.env.PUBSUB_TOPIC!;
    const result = await startWatch(gmail, userId, topicName);
    res.json({ status: 'watching', ...result });
  } catch (err) {
    log.error({ err }, 'start-watch error');
    res.status(500).json({ error: 'Failed to start watch' });
  }
});

router.post('/debug/stop-watch', requireAuth, async (req, res) => {
  try {
    const userId = req.user!.sub;
    const { gmail } = await getGmailClient(userId);
    await stopWatch(gmail, userId);
    res.json({ status: 'stopped' });
  } catch (err) {
    log.error({ err }, 'stop-watch error');
    res.status(500).json({ error: 'Failed to stop watch' });
  }
});

router.post('/debug/renew-watches', requireAuth, async (req, res) => {
  try {
    const userId = req.user!.sub;
    const { gmail } = await getGmailClient(userId);
    const topicName = process.env.PUBSUB_TOPIC!;
    const result = await startWatch(gmail, userId, topicName);
    res.json({ status: 'renewed', ...result });
  } catch (err) {
    log.error({ err }, 'renew-watches error');
    res.status(500).json({ error: 'Failed to renew watch' });
  }
});

const SendTestReplyBody = z.object({
  gmailMessageId: z.string().min(1),
  replyBody: z.string().min(1),
});

router.post('/debug/send-test-reply', requireAuth, async (req, res) => {
  const parsed = SendTestReplyBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Validation failed', issues: parsed.error.issues });
    return;
  }

  try {
    const userId = req.user!.sub;
    const { gmail } = await getGmailClient(userId);

    const gmailMsg = await gmail.users.messages.get({
      userId: 'me',
      id: parsed.data.gmailMessageId,
      format: 'full',
    });

    const emailMessage = gmailMessageToEmailMessage(gmailMsg.data);
    const threadId = gmailMsg.data.threadId!;
    const messageId = emailMessage.headers['message-id'] ?? '';
    const references = ((emailMessage.headers['references'] ?? '') + ' ' + messageId).trim();

    // Extract sender email for the To field
    const toMatch = emailMessage.from.match(/<([^>]+)>/);
    const to = toMatch ? toMatch[1] : emailMessage.from.trim();

    const { email: fromEmail } = await (await import('../lib/prisma.js')).prisma.user.findUniqueOrThrow({
      where: { id: userId },
    });

    const sentId = await sendReply(
      gmail,
      {
        to,
        subject: emailMessage.subject,
        bodyText: parsed.data.replyBody,
        inReplyTo: messageId,
        references,
        threadId,
      },
      fromEmail,
    );

    res.json({ status: 'sent', sentMessageId: sentId, threadId });
  } catch (err) {
    log.error({ err }, 'send-test-reply error');
    res.status(500).json({ error: 'Failed to send test reply' });
  }
});

export default router;

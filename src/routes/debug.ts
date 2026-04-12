import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { getGmailClient } from '../lib/gmail.js';
import { processMessage } from '../lib/processMessage.js';
import { startWatch, stopWatch } from '../lib/gmailWatch.js';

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
    console.error('process-message error:', err);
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
    console.error('process-latest error:', err);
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
    console.error('start-watch error:', err);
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
    console.error('stop-watch error:', err);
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
    console.error('renew-watches error:', err);
    res.status(500).json({ error: 'Failed to renew watch' });
  }
});

export default router;

import { Router } from 'express';
import { prisma } from '../lib/prisma.js';
import { getGmailClient } from '../lib/gmail.js';
import { decodePubSubMessage, getNewMessageIds } from '../lib/gmailHistory.js';
import { processMessage } from '../lib/processMessage.js';
import { logActivity, Actions } from '../lib/activityLog.js';
import { startWatch, watchNeedsRenewal } from '../lib/gmailWatch.js';
import { createChildLogger } from '../lib/logger.js';

const log = createChildLogger('webhooks');

const router = Router();

router.post('/webhooks/gmail', async (req, res) => {
  // Respond quickly to avoid Pub/Sub redelivery
  try {
    const data = req.body?.message?.data;
    if (!data) {
      res.status(400).json({ error: 'Missing Pub/Sub message data' });
      return;
    }

    const { emailAddress, historyId: notifiedHistoryId } = decodePubSubMessage(data);
    log.info({ emailAddress, historyId: notifiedHistoryId }, 'Webhook received');

    // Look up user by email
    const user = await prisma.user.findUnique({
      where: { email: emailAddress },
      include: { googleAccount: true },
    });

    if (!user || !user.googleAccount) {
      log.warn({ emailAddress }, 'No user found for email');
      // Return 200 so Pub/Sub doesn't redeliver
      res.status(200).json({ status: 'ignored', reason: 'unknown_user' });
      return;
    }

    const startHistoryId = user.googleAccount.historyId;
    if (!startHistoryId) {
      log.warn({ userId: user.id }, 'No historyId stored, skipping');
      // Store the notified historyId so future notifications work
      await prisma.googleAccount.update({
        where: { userId: user.id },
        data: { historyId: notifiedHistoryId },
      });
      res.status(200).json({ status: 'ignored', reason: 'no_stored_history_id' });
      return;
    }

    const { gmail } = await getGmailClient(user.id);
    const { messageIds, latestHistoryId } = await getNewMessageIds(gmail, startHistoryId);

    // Update stored historyId to the latest
    await prisma.googleAccount.update({
      where: { userId: user.id },
      data: { historyId: latestHistoryId },
    });

    // Process each new message (with deduplication)
    const results = [];
    for (const messageId of messageIds) {
      try {
        // Check if already processed (Pub/Sub delivers at-least-once)
        const existing = await prisma.processedMessage.findUnique({
          where: { userId_gmailMessageId: { userId: user.id, gmailMessageId: messageId } },
        });
        if (existing) {
          log.info({ messageId }, 'Skipping already-processed message');
          continue;
        }

        const result = await processMessage(user.id, messageId);

        // Mark as processed
        await prisma.processedMessage.create({
          data: { userId: user.id, gmailMessageId: messageId },
        });

        results.push(result);
      } catch (err) {
        log.error({ err, messageId }, 'Failed to process message');
        await logActivity(user.id, Actions.WEBHOOK_ERROR, {
          messageId,
          error: String(err),
        });
      }
    }

    // Opportunistic watch renewal — if expiring within 1 day, renew
    if (watchNeedsRenewal(user.googleAccount.watchExpiration)) {
      try {
        const topicName = process.env.PUBSUB_TOPIC!;
        await startWatch(gmail, user.id, topicName);
        log.info({ emailAddress }, 'Renewed watch');
      } catch (err) {
        log.error({ err, emailAddress }, 'Failed to renew watch');
      }
    }

    log.info({ emailAddress, count: results.length }, 'Processed messages');
    res.status(200).json({ status: 'ok', processed: results.length });
  } catch (err) {
    log.error({ err }, 'Webhook error');
    // Still return 200 to prevent Pub/Sub infinite redelivery
    res.status(200).json({ status: 'error' });
  }
});

export default router;

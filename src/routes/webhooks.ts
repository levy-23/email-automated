import { Router } from 'express';
import { prisma } from '../lib/prisma.js';
import { getGmailClient } from '../lib/gmail.js';
import { decodePubSubMessage, getNewMessageIds } from '../lib/gmailHistory.js';
import { processMessage } from '../lib/processMessage.js';
import { logActivity } from '../lib/activityLog.js';
import { startWatch, watchNeedsRenewal } from '../lib/gmailWatch.js';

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

    // Look up user by email
    const user = await prisma.user.findUnique({
      where: { email: emailAddress },
      include: { googleAccount: true },
    });

    if (!user || !user.googleAccount) {
      console.warn(`Webhook: no user found for email ${emailAddress}`);
      // Return 200 so Pub/Sub doesn't redeliver
      res.status(200).json({ status: 'ignored', reason: 'unknown_user' });
      return;
    }

    const startHistoryId = user.googleAccount.historyId;
    if (!startHistoryId) {
      console.warn(`Webhook: no historyId stored for user ${user.id}, skipping`);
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
          console.log(`Webhook: skipping already-processed message ${messageId}`);
          continue;
        }

        const result = await processMessage(user.id, messageId);

        // Mark as processed
        await prisma.processedMessage.create({
          data: { userId: user.id, gmailMessageId: messageId },
        });

        results.push(result);
      } catch (err) {
        console.error(`Webhook: failed to process message ${messageId}:`, err);
        await logActivity(user.id, 'webhook_process_error', {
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
        console.log(`Webhook: renewed watch for ${emailAddress}`);
      } catch (err) {
        console.error(`Webhook: failed to renew watch for ${emailAddress}:`, err);
      }
    }

    console.log(`Webhook: processed ${results.length} messages for ${emailAddress}`);
    res.status(200).json({ status: 'ok', processed: results.length });
  } catch (err) {
    console.error('Webhook error:', err);
    // Still return 200 to prevent Pub/Sub infinite redelivery
    res.status(200).json({ status: 'error' });
  }
});

export default router;

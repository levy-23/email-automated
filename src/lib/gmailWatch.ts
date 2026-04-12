import { gmail_v1 } from 'googleapis';
import { prisma } from './prisma.js';

export interface WatchResult {
  historyId: string;
  expiration: string; // ms since epoch
}

/**
 * Start a Gmail push notification watch for the user's INBOX.
 * Returns the historyId and expiration, and persists them to GoogleAccount.
 */
export async function startWatch(
  gmail: gmail_v1.Gmail,
  userId: string,
  topicName: string,
): Promise<WatchResult> {
  const res = await gmail.users.watch({
    userId: 'me',
    requestBody: {
      topicName,
      labelIds: ['INBOX'],
    },
  });

  const historyId = res.data.historyId!;
  const expiration = res.data.expiration!;

  await prisma.googleAccount.update({
    where: { userId },
    data: {
      historyId,
      watchExpiration: new Date(Number(expiration)),
    },
  });

  return { historyId, expiration };
}

/**
 * Stop the Gmail push notification watch for the user.
 * Clears the stored watch state.
 */
export async function stopWatch(
  gmail: gmail_v1.Gmail,
  userId: string,
): Promise<void> {
  await gmail.users.stop({ userId: 'me' });

  await prisma.googleAccount.update({
    where: { userId },
    data: {
      historyId: null,
      watchExpiration: null,
    },
  });
}

/**
 * Check if the user's watch is about to expire (within 1 day)
 * or has already expired. Returns true if renewal is needed.
 */
export function watchNeedsRenewal(watchExpiration: Date | null): boolean {
  if (!watchExpiration) return true;

  const oneDayFromNow = Date.now() + 24 * 60 * 60 * 1000;
  return watchExpiration.getTime() < oneDayFromNow;
}

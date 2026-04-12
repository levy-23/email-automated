import { gmail_v1 } from 'googleapis';

/**
 * Decode a Pub/Sub push message's data field.
 * Returns { emailAddress, historyId }.
 */
export function decodePubSubMessage(data: string): {
  emailAddress: string;
  historyId: string;
} {
  const decoded = JSON.parse(Buffer.from(data, 'base64').toString('utf-8'));
  return {
    emailAddress: decoded.emailAddress,
    historyId: decoded.historyId,
  };
}

/**
 * Fetch new message IDs since the given historyId using history.list.
 * Returns { messageIds, latestHistoryId }.
 */
export async function getNewMessageIds(
  gmail: gmail_v1.Gmail,
  startHistoryId: string,
): Promise<{ messageIds: string[]; latestHistoryId: string }> {
  const messageIds: string[] = [];
  let pageToken: string | undefined;
  let latestHistoryId = startHistoryId;

  do {
    const res = await gmail.users.history.list({
      userId: 'me',
      startHistoryId,
      historyTypes: ['messageAdded'],
      labelId: 'INBOX',
      pageToken,
    });

    if (res.data.history) {
      for (const record of res.data.history) {
        if (record.messagesAdded) {
          for (const added of record.messagesAdded) {
            if (added.message?.id) {
              messageIds.push(added.message.id);
            }
          }
        }
      }
    }

    if (res.data.historyId) {
      latestHistoryId = res.data.historyId;
    }

    pageToken = res.data.nextPageToken ?? undefined;
  } while (pageToken);

  return { messageIds, latestHistoryId };
}

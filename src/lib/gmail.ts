import { google, gmail_v1 } from 'googleapis';
import { OAuth2Client } from 'google-auth-library';
import { prisma } from './prisma.js';
import { decrypt, encrypt } from './crypto.js';
import { createChildLogger } from './logger.js';

const log = createChildLogger('gmail');

export interface GmailClient {
  gmail: gmail_v1.Gmail;
  auth: OAuth2Client;
}

export async function getGmailClient(userId: string): Promise<GmailClient> {
  const account = await prisma.googleAccount.findUniqueOrThrow({
    where: { userId },
  });

  const refreshToken = decrypt(account.refreshTokenEncrypted);

  const auth = new OAuth2Client(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
  );

  auth.setCredentials({
    refresh_token: refreshToken,
    access_token: account.accessToken ?? undefined,
    expiry_date: account.accessTokenExpiresAt?.getTime() ?? undefined,
  });

  // Persist refreshed tokens back to DB — must never throw
  auth.on('tokens', (tokens) => {
    const update: Record<string, unknown> = {};

    if (tokens.access_token) {
      update.accessToken = tokens.access_token;
    }
    if (tokens.expiry_date) {
      update.accessTokenExpiresAt = new Date(tokens.expiry_date);
    }
    if (tokens.refresh_token) {
      update.refreshTokenEncrypted = encrypt(tokens.refresh_token);
    }

    if (Object.keys(update).length > 0) {
      prisma.googleAccount
        .update({ where: { userId }, data: update })
        .catch((err) => log.error({ err }, 'Failed to persist refreshed tokens'));
    }
  });

  const gmail = google.gmail({ version: 'v1', auth });

  return { gmail, auth };
}

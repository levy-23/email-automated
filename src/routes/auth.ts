import { Router } from 'express';
import { OAuth2Client } from 'google-auth-library';
import { prisma } from '../lib/prisma.js';
import { encrypt } from '../lib/crypto.js';
import { signToken } from '../lib/jwt.js';
import { requireAuth } from '../middleware/auth.js';
import { getGmailClient } from '../lib/gmail.js';
import { startWatch } from '../lib/gmailWatch.js';
import { logActivity, Actions } from '../lib/activityLog.js';
import { createChildLogger } from '../lib/logger.js';

const log = createChildLogger('auth');

const router = Router();

const oauth2Client = new OAuth2Client(
  process.env.GOOGLE_CLIENT_ID,
  process.env.GOOGLE_CLIENT_SECRET,
  process.env.GOOGLE_REDIRECT_URI,
);

const SCOPES = [
  'openid',
  'email',
  'profile',
  'https://www.googleapis.com/auth/gmail.modify',
  'https://www.googleapis.com/auth/gmail.labels',
];

router.get('/auth/google', (req, res) => {
  const state = req.query.redirect === 'dashboard' ? 'dashboard' : undefined;
  const url = oauth2Client.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent',
    scope: SCOPES,
    state,
  });
  res.redirect(url);
});

router.get('/auth/google/callback', async (req, res) => {
  const code = req.query.code as string | undefined;
  if (!code) {
    res.status(400).json({ error: 'Missing authorization code' });
    return;
  }

  try {
    const { tokens } = await oauth2Client.getToken(code);

    if (!tokens.id_token) {
      res.status(500).json({ error: 'No id_token returned from Google' });
      return;
    }

    const ticket = await oauth2Client.verifyIdToken({
      idToken: tokens.id_token,
      audience: process.env.GOOGLE_CLIENT_ID,
    });
    const payload = ticket.getPayload();
    if (!payload || !payload.sub || !payload.email) {
      res.status(500).json({ error: 'Invalid id_token payload' });
      return;
    }

    const { sub: googleSub, email, name, picture } = payload;

    const existingUser = await prisma.user.findUnique({ where: { googleSub } });

    const user = await prisma.user.upsert({
      where: { googleSub },
      create: { email, googleSub, name: name ?? null, avatarUrl: picture ?? null },
      update: { email, name: name ?? null, avatarUrl: picture ?? null },
    });

    await logActivity(
      user.id,
      existingUser ? Actions.USER_LOGIN : Actions.USER_CREATED,
      { email: user.email },
    );

    const accountData: {
      accessToken: string | null;
      accessTokenExpiresAt: Date | null;
      scopes: string[];
      refreshTokenEncrypted?: string;
    } = {
      accessToken: tokens.access_token ?? null,
      accessTokenExpiresAt: tokens.expiry_date ? new Date(tokens.expiry_date) : null,
      scopes: SCOPES,
    };

    if (tokens.refresh_token) {
      accountData.refreshTokenEncrypted = encrypt(tokens.refresh_token);
    }

    await prisma.googleAccount.upsert({
      where: { userId: user.id },
      create: {
        userId: user.id,
        refreshTokenEncrypted: accountData.refreshTokenEncrypted ?? (() => {
          throw new Error('No refresh token on first authorization');
        })(),
        accessToken: accountData.accessToken,
        accessTokenExpiresAt: accountData.accessTokenExpiresAt,
        scopes: accountData.scopes,
      },
      update: {
        accessToken: accountData.accessToken,
        accessTokenExpiresAt: accountData.accessTokenExpiresAt,
        scopes: accountData.scopes,
        ...(accountData.refreshTokenEncrypted && {
          refreshTokenEncrypted: accountData.refreshTokenEncrypted,
        }),
      },
    });

    // Auto-start Gmail push notification watch
    try {
      const { gmail } = await getGmailClient(user.id);
      const topicName = process.env.PUBSUB_TOPIC!;
      await startWatch(gmail, user.id, topicName);
      log.info({ email: user.email }, 'Watch started');
      await logActivity(user.id, Actions.WATCH_STARTED, { email: user.email });
    } catch (err) {
      log.error({ err, email: user.email }, 'Failed to start watch');
      await logActivity(user.id, Actions.WATCH_FAILED, { email: user.email, error: String(err) });
      // Non-fatal — user can manually start via debug endpoint
    }

    const token = signToken({ sub: user.id, email: user.email });

    // If request came from the dashboard, redirect back with token
    const redirectTo = req.query.state as string | undefined;
    if (redirectTo === 'dashboard') {
      res.redirect(`/dashboard#token=${encodeURIComponent(token)}`);
      return;
    }

    res.json({ token, user: { id: user.id, email: user.email, name: user.name } });
  } catch (err) {
    log.error({ err }, 'OAuth callback error');
    res.status(500).json({ error: 'Authentication failed' });
  }
});

router.get('/me', requireAuth, async (req, res) => {
  const user = await prisma.user.findUnique({
    where: { id: req.user!.sub },
    select: { id: true, email: true, name: true, avatarUrl: true, createdAt: true },
  });

  if (!user) {
    res.status(404).json({ error: 'User not found' });
    return;
  }

  res.json({ user });
});

export default router;

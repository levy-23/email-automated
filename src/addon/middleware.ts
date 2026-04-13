import type { Request, Response, NextFunction } from 'express';
import { prisma } from '../lib/prisma.js';
import type { AddonUser, RenderActions } from './types.js';
import { createChildLogger } from '../lib/logger.js';

const log = createChildLogger('addon-auth');

function authRequiredCard(baseUrl: string): RenderActions {
  return {
    action: {
      navigations: [
        {
          pushCard: {
            header: { title: 'Authorization Required' },
            sections: [
              {
                widgets: [
                  {
                    textParagraph: {
                      text: 'You need to authorize Email Automated before using this add-on. Click the button below to get started.',
                    },
                  },
                  {
                    buttonList: {
                      buttons: [
                        {
                          text: 'Authorize',
                          onClick: {
                            openLink: { url: `${baseUrl}/auth/google` },
                          },
                        },
                      ],
                    },
                  },
                ],
              },
            ],
          },
        },
      ],
    },
  };
}

function errorCard(message: string): RenderActions {
  return {
    action: {
      navigations: [
        {
          pushCard: {
            header: { title: 'Error' },
            sections: [
              {
                widgets: [
                  { textParagraph: { text: message } },
                ],
              },
            ],
          },
        },
      ],
    },
  };
}

export async function addonAuth(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const baseUrl = process.env.BASE_URL || `http://localhost:${process.env.PORT || 3000}`;

  // Google Workspace Add-ons send a userOAuthToken we can use to get user identity
  const oauthToken = req.body?.authorizationEventObject?.userOAuthToken;

  if (!oauthToken) {
    log.info('No userOAuthToken in request');
    res.json(authRequiredCard(baseUrl));
    return;
  }

  try {
    // Use the OAuth token to get the user's identity from Google's UserInfo API
    const userinfoRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${oauthToken}` },
    });

    if (!userinfoRes.ok) {
      log.error({ status: userinfoRes.status }, 'Userinfo request failed');
      res.json(errorCard('Failed to verify identity.'));
      return;
    }

    const userinfo = await userinfoRes.json() as { sub?: string; email?: string };

    if (!userinfo.sub) {
      res.json(errorCard('Could not determine user identity.'));
      return;
    }

    const user = await prisma.user.findUnique({
      where: { googleSub: userinfo.sub },
      select: { id: true, email: true, name: true, googleSub: true },
    });

    if (!user) {
      log.info({ googleSub: userinfo.sub }, 'No user found for googleSub');
      res.json(authRequiredCard(baseUrl));
      return;
    }

    req.addonUser = user as AddonUser;
    next();
  } catch (err) {
    log.error({ err }, 'Add-on auth error');
    res.json(errorCard('Authentication failed. Please try again.'));
  }
}

import crypto from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import PinoHttp from 'pino-http';
import { logger } from '../lib/logger.js';

export const requestLogger = (PinoHttp as unknown as typeof PinoHttp.default)({
  logger,
  genReqId: (req: IncomingMessage) =>
    (req.headers['x-request-id'] as string) ?? crypto.randomUUID(),
  autoLogging: {
    ignore: (req: IncomingMessage) => req.url === '/health',
  },
  redact: ['req.headers.authorization'],
});

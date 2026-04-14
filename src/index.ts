import 'dotenv/config';
import path from 'path';
import express from 'express';
import helmet from 'helmet';
import authRouter from './routes/auth.js';
import rulesRouter from './routes/rules.js';
import webhooksRouter from './routes/webhooks.js';
import addonRouter from './addon/router.js';
import { prisma } from './lib/prisma.js';
import { logger } from './lib/logger.js';
import { requestLogger } from './middleware/requestLogger.js';
import { notFoundHandler, errorHandler } from './middleware/errorHandler.js';
import { authLimiter, apiLimiter, webhookLimiter } from './middleware/rateLimiter.js';

const app = express();
const PORT = process.env.PORT || 3000;

if (process.env.NODE_ENV === 'production') {
  app.set('trust proxy', 1);
}

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'"],
      scriptSrcAttr: ["'unsafe-inline'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", "https:", "data:"],
    },
  },
}));
app.use(express.json({ limit: '1mb' }));
app.use(requestLogger);
app.use('/public', express.static(path.resolve('public')));

app.get('/', (_req, res) => {
  res.json({
    name: 'email-automated',
    status: 'ok',
    message: 'Hello from email-automated backend',
  });
});

app.get('/health', async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({
      status: 'healthy',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
    });
  } catch {
    logger.error('Health check: database connection failed');
    res.status(503).json({
      status: 'unhealthy',
      timestamp: new Date().toISOString(),
      error: 'Database connection failed',
    });
  }
});

app.get('/dashboard', (_req, res) => {
  res.sendFile(path.resolve('public/dashboard.html'));
});

app.get('/privacy-policy', (_req, res) => {
  res.sendFile(path.resolve('public/privacy-policy.html'));
});

app.get('/terms-of-service', (_req, res) => {
  res.sendFile(path.resolve('public/terms-of-service.html'));
});

app.use('/auth', authLimiter);
app.use('/rules', apiLimiter);
app.use('/me', apiLimiter);
app.use('/webhooks', webhookLimiter);

app.use(authRouter);
app.use(rulesRouter);
app.use(webhooksRouter);
app.use('/addon', addonRouter);

if (process.env.NODE_ENV !== 'production') {
  import('./routes/debug.js').then((m) => {
    app.use(m.default);
    // Mount error handlers after debug routes are loaded
    app.use(notFoundHandler);
    app.use(errorHandler);
  });
} else {
  app.use(notFoundHandler);
  app.use(errorHandler);
}

process.on('SIGTERM', async () => {
  await prisma.$disconnect();
  process.exit(0);
});

app.listen(PORT, () => {
  logger.info({ port: PORT }, `Server running on http://localhost:${PORT}`);
});
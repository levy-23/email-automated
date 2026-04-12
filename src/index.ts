import 'dotenv/config';
import express from 'express';
import authRouter from './routes/auth.js';
import rulesRouter from './routes/rules.js';
import webhooksRouter from './routes/webhooks.js';
import { prisma } from './lib/prisma.js';

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());

app.get('/', (_req, res) => {
  res.json({
    name: 'email-automated',
    status: 'ok',
    message: 'Hello from email-automated backend',
  });
});

app.get('/health', (_req, res) => {
  res.json({ status: 'healthy' });
});

app.use(authRouter);
app.use(rulesRouter);
app.use(webhooksRouter);

if (process.env.NODE_ENV !== 'production') {
  import('./routes/debug.js').then((m) => app.use(m.default));
}

process.on('SIGTERM', async () => {
  await prisma.$disconnect();
  process.exit(0);
});

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
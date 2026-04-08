import express from 'express';
import dotenv from 'dotenv';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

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

app.listen(PORT, () => {
  console.log(`✓ email-automated server running on http://localhost:${PORT}`);
});
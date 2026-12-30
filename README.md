# Email Automated

A Gmail automation service. It receives Gmail push notifications, fetches only the new messages, checks them against user-defined rules, then labels or auto-replies.

## How it works

```
Gmail -> Google Pub/Sub -> POST /webhooks/gmail
      -> history.list (new message IDs since the last stored historyId)
      -> skip already-processed messages
      -> evaluate rules -> apply label / send templated reply
      -> PostgreSQL (rules, processed messages, sent replies, activity log)
```

## Design notes

- **Deduplication:** Pub/Sub delivers at least once, so processed messages are unique per user and Gmail message ID.
- **Reply safety:** sent replies are unique per user, rule and thread.
- **Token storage:** refresh tokens are encrypted with AES-256-GCM.

## Stack

TypeScript, Node.js, Express, PostgreSQL, Prisma, Zod, Pino, Vitest, Docker. A Gmail add-on provides the rule editor.

## Run locally

You need Node.js, pnpm, Docker and a Google Cloud OAuth client.

```bash
pnpm install
cp .env.example .env   # fill in your own values
pnpm db:up             # set DATABASE_URL to match docker-compose.yml
pnpm prisma:generate
pnpm prisma:migrate
pnpm dev
```

Run tests with `pnpm test`.

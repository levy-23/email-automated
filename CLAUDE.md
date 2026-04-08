# email-automated — Project Context

This file is a handoff doc for Claude Code so it can pick up where the chat conversation left off.

## What this project is

A Gmail-only email automation tool (Outlook may come later). It will:
- Watch incoming Gmail messages via push notifications
- Sort them into labels based on user-defined rules (sender, keywords, subject/body)
- Optionally send templated auto-replies
- Be configured via a Google Workspace Add-on UI inside Gmail itself
- Be published to the Google Workspace Marketplace

The backend is the brain. The Gmail add-on is a thin config UI that calls the backend's REST API.

## Tech stack

- **Backend:** Node.js + TypeScript + Express
- **Database:** PostgreSQL (local via Docker, managed in prod later)
- **ORM:** Prisma 7 (with `@prisma/adapter-pg`)
- **Package manager:** pnpm
- **Auth:** JWT tokens (HS256, 7d expiry)
- **OAuth:** `google-auth-library` (OAuth2Client + verifyIdToken)
- **Validation:** Zod v4
- **Testing:** Vitest
- **Source control:** Git + GitHub (private repo)
- **OS:** macOS

## High-level build plan (10 phases)

1. **Project Setup & Foundations** ✅ DONE
2. **Backend Core (Auth + Storage)** ✅ DONE
3. **Rule Engine** ✅ DONE
4. **Gmail API Integration** ✅ DONE
5. **Push Notifications (Pub/Sub + Watch)** ← NEXT
6. Auto-Reply / Sending (optional, gated)
7. Gmail Add-on UI (Configuration)
8. Hardening (logging, monitoring, audit, privacy policy)
9. Deployment (Cloud Run + managed Postgres)
10. Verification & Publishing (OAuth verification, CASA assessment, Marketplace listing)

## Key files in the codebase

### Auth & infra (Phase 2)
- `src/lib/crypto.ts` — AES-256-GCM `encrypt`/`decrypt`. Format: `iv:authTag:ciphertext` (hex). Reads `ENCRYPTION_KEY`.
- `src/lib/jwt.ts` — `signToken`/`verifyToken`. Reads `JWT_SECRET`. Payload: `{ sub, email }`.
- `src/lib/prisma.ts` — Prisma client singleton using `PrismaPg` adapter.
- `src/middleware/auth.ts` — `requireAuth` (Bearer token).
- `src/routes/auth.ts` — `GET /auth/google`, `GET /auth/google/callback`, `GET /me`.
- `src/scripts/test-crypto.ts` — encryption smoke test.

### Rule engine (Phase 3)
- `src/lib/ruleSchema.ts` — Zod schemas for conditions, groups, and `MatchCriteria`. Regex safety: 200-char cap, catastrophic-pattern check, syntax check. Exports `parseMatchCriteria`, `isConditionGroup`, `MatchCriteriaSchema`.
- `src/lib/email.ts` — provider-agnostic `EmailMessage` interface: `{ id, from, to: string[], subject, bodyText, headers: Record<string,string>, hasAttachment }`.
- `src/lib/evaluator.ts` — pure `evaluateRule(criteria, message)`, per-condition predicates (case-insensitive), `extractDomain` helper, `selectMatchingRule(rules, message)` with first-match-wins, re-validation, and skip-on-invalid.
- `src/lib/activityLog.ts` — `logActivity(userId, action, details?)` + action constants.
- `src/routes/rules.ts` — CRUD + `POST /rules/:id/test`. All `requireAuth`, all scoped by `userId`.
- `src/lib/__tests__/` — 48 tests across schema, evaluator, selector.
- `vitest.config.ts` — test runner config.

### Gmail integration (Phase 4)
- `src/lib/gmail.ts` — `getGmailClient(userId)` → `{ gmail, auth }`. Decrypts refresh token, builds OAuth2Client, hooks `tokens` event to persist refreshed tokens. Only place that touches refresh tokens directly.
- `src/lib/gmailAdapter.ts` — `gmailMessageToEmailMessage(msg)`. Pure function: walks MessagePart tree for body (text/plain preferred, HTML fallback via `html-to-text`), lowercases headers, splits To recipients, detects attachments by filename.
- `src/lib/gmailLabels.ts` — `listLabels(gmail)`, `findOrCreateLabel(gmail, name, cache?)`, `applyLabel(gmail, messageId, labelId)`. Rules store label names; resolved to IDs at apply time.
- `src/lib/processMessage.ts` — `processMessage(userId, gmailMessageId)` → `ProcessResult`. Orchestrates: fetch → adapt → match rule → apply label → log. Returns `{ messageId, matched, ruleName?, labelName? }`.
- `src/routes/debug.ts` — `POST /debug/process-message`, `POST /debug/process-latest`. Gated to non-production. Both require auth.
- `src/lib/__tests__/gmailAdapter.test.ts` — 12 tests: plain text, HTML fallback, multipart, nested parts, attachments, missing headers/payload, base64url edge cases.

### Database schema
- `User` — id, email, googleSub (unique), name, avatarUrl, timestamps
- `GoogleAccount` — 1:1 with User. refreshTokenEncrypted, accessToken, accessTokenExpiresAt, scopes (String[]), timestamps
- `Rule` — userId, name, enabled, priority (Int, lower = higher priority), matchCriteria (Json), labelName, timestamps. Indexes on userId and (userId, enabled).
- `ActivityLog` — userId, action, details (Json?), createdAt. Index on (userId, createdAt).
- All FK relations cascade on User delete.

### Google Cloud setup
- Project created with dedicated Gmail account as owner
- Gmail API, Cloud Pub/Sub API, Workspace Marketplace SDK enabled
- OAuth consent screen: External, Testing mode, scopes `gmail.modify` + `gmail.labels`, test user added
- OAuth Web Application client created, redirect URI `http://localhost:3000/auth/google/callback`
- Credentials JSON stored outside repo at `~/Documents/email-automated-secrets/`

### Local infra
- `docker-compose.yml` — Postgres 16-alpine, user `emailauto`/pw `localdev`/db `email_automated`, port 5432
- `.env` — `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, `DATABASE_URL`, `ENCRYPTION_KEY`, `JWT_SECRET`
- `.env.example` documents required vars

### Current package.json scripts

```json
"scripts": {
  "dev": "tsx watch src/index.ts",
  "build": "tsc",
  "start": "node dist/index.js",
  "db:up": "docker compose up -d",
  "db:down": "docker compose down",
  "db:logs": "docker compose logs -f postgres",
  "prisma:studio": "prisma studio",
  "prisma:migrate": "prisma migrate dev",
  "prisma:generate": "prisma generate",
  "db:reset": "prisma migrate reset",
  "test:crypto": "tsx src/scripts/test-crypto.ts",
  "test": "vitest run",
  "test:watch": "vitest"
}
```

## Key design decisions (cumulative)

- **JWT over sessions** — chosen so the Gmail add-on (different origin) can authenticate cleanly
- **Key off `googleSub`, not email** — emails can change; Google's `sub` claim cannot
- **`Rule.matchCriteria` as Json** — flexibility while iterating; runtime-validated with Zod on every read and write
- **`onDelete: Cascade`** on User relations — clean account deletion for GDPR-style requests
- **GoogleAccount split from User** — leaves room for multi-account or multi-provider later
- **Refresh token only re-encrypted when Google returns one** — prevents wiping the stored token on subsequent OAuth round-trips that omit it
- **First-match-wins rule selection** — sorted by priority asc, then createdAt asc
- **Regex safety**: 200-char max, catastrophic-pattern detection, try/catch on construction
- **All string matching is case-insensitive**
- **`z.union` over `z.discriminatedUnion`** for ConditionSchema — Zod v4 doesn't allow duplicate discriminator values across union members
- **Internal `EmailMessage` shape decoupled from any provider** — Gmail adapter added in Phase 4
- **Body extraction: text/plain first, HTML fallback** — uses `html-to-text` for stripping; avoids reinventing the wheel
- **Token refresh persisted via `tokens` event** — never throws; logs errors and continues so requests aren't crashed
- **Label names in rules, IDs resolved at apply time** — `findOrCreateLabel` with optional per-request cache
- **Debug endpoints are HTTP routes, not CLI scripts** — reuses JWT auth flow, gated to non-production

## Phase 4 — Gmail API Integration ✅ DONE

Implemented: per-user Gmail client factory with auto-token-refresh, Gmail→EmailMessage adapter (part tree walker, base64url decode, HTML fallback), label management (find-or-create + apply), message processing orchestrator, debug endpoints for manual testing. 60 tests (48 existing + 12 new adapter tests) all passing. Smoke-tested end-to-end: sent email → `POST /debug/process-latest` → rule matched → label applied in Gmail.

## Phase 5 — Push Notifications (Pub/Sub + Watch) (next up)

**Goal:** by the end of this phase, the backend automatically processes incoming Gmail messages in real time. Google Cloud Pub/Sub delivers push notifications when new mail arrives; the backend receives them, extracts the message, and runs it through the existing `processMessage` pipeline from Phase 4.

### Detailed steps

**5.1 Google Cloud Pub/Sub setup**
- Create a Pub/Sub topic (e.g. `projects/{project-id}/topics/gmail-push`) in the Google Cloud project
- Create a push subscription pointing to the backend's webhook URL (e.g. `https://{host}/webhooks/gmail`)
- Grant the Gmail API service account (`gmail-api-push@system.gserviceaccount.com`) publish permissions on the topic
- For local dev, use a tunnel (ngrok or similar) to expose localhost

**5.2 Watch management** — `src/lib/gmailWatch.ts`:
- `startWatch(gmail, topicName)` — calls `gmail.users.watch({ userId: 'me', requestBody: { topicName, labelIds: ['INBOX'] } })`. Returns `{ historyId, expiration }`.
- `stopWatch(gmail)` — calls `gmail.users.stop({ userId: 'me' })`.
- Store `historyId` and `watchExpiration` on `GoogleAccount` (new columns via migration).
- Watches expire every 7 days — need a renewal mechanism (cron job or on-demand check).

**5.3 Prisma schema migration** — add to `GoogleAccount`:
- `historyId` (String?) — last known Gmail history ID
- `watchExpiration` (DateTime?) — when the current watch expires

**5.4 Webhook endpoint** — `src/routes/webhooks.ts`:
- `POST /webhooks/gmail` — receives Pub/Sub push messages
- Pub/Sub message body: `{ message: { data: base64(JSON), messageId, publishTime }, subscription }`
- Decode `data` → `{ emailAddress, historyId }`
- Look up user by email address
- Use `gmail.users.history.list({ userId: 'me', startHistoryId, historyTypes: ['messageAdded'] })` to get new message IDs since last known historyId
- For each new message: call `processMessage(userId, messageId)`
- Update stored `historyId` to the latest
- Return 200 to Pub/Sub (must respond quickly to avoid redelivery)

**5.5 Idempotency & deduplication**
- Pub/Sub delivers at-least-once — may send duplicates
- Track processed message IDs (simple approach: check if label already applied, or add a `ProcessedMessage` table/set)
- Ensure `processMessage` is safe to call multiple times for the same message

**5.6 Watch renewal**
- Option A: `POST /debug/renew-watches` endpoint (manual, for dev)
- Option B: Check watch expiration before processing and renew if within 1 day of expiry
- Option C: Cron job (more relevant in Phase 9 deployment)
- For now, implement Option A + B (opportunistic renewal)

**5.7 Wire up watch on auth** — after successful OAuth callback, automatically call `startWatch` for the user so they're immediately subscribed to push notifications.

**5.8 Tests**
- Unit tests for history parsing and Pub/Sub message decoding
- Manual smoke test: set up ngrok tunnel → authenticate → send email → verify label applied automatically

### Decisions to lock for Phase 5

- **History-based processing, not per-message** — Pub/Sub only tells us "something changed"; we use `history.list` to find exactly which messages were added since our last checkpoint
- **INBOX label filter on watch** — only get notified about inbox messages, not sent/draft/trash changes
- **Pub/Sub push (not pull)** — push subscription calls our webhook; no polling loop needed
- **Webhook has no JWT auth** — Pub/Sub can't send Bearer tokens; verify by checking the Pub/Sub message structure and that the email maps to a known user
- **Quick webhook response** — return 200 immediately; do processing synchronously but keep it fast (Phase 4's pipeline is already quick). If it becomes slow, consider background job queue later.

### New dependencies for Phase 5

- None expected — `googleapis` already includes Pub/Sub and History APIs

### Things to keep in mind during Phase 5

- Pub/Sub redelivers if the webhook doesn't respond with 2xx within the ack deadline (default 10s) — keep processing fast
- `history.list` can return an empty history if the historyId is current — handle gracefully
- `historyId` is opaque and monotonically increasing — always store the latest one returned
- A single Pub/Sub notification may correspond to multiple new messages (batch arrival)
- Watch must be re-established every 7 days — don't let it silently lapse
- For local development, ngrok or similar tunnel is required for Pub/Sub to reach localhost
- The Gmail API service account for Pub/Sub is `gmail-api-push@system.gserviceaccount.com` — this is a Google-managed account, not ours

## Things to keep in mind generally

- Don't commit `.env` or any credentials JSON
- Don't publish the OAuth consent screen — stay in Testing mode through Phase 9
- Pub/Sub watch subscriptions expire every 7 days (relevant in Phase 5)
- Solo dev work; user prefers step-by-step execution with confirmation between steps
- Update this file at the end of every phase with what was done and what's next

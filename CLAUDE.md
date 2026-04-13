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
- **Database:** PostgreSQL (local via Docker, Cloud SQL in prod)
- **ORM:** Prisma 7 (with `@prisma/adapter-pg`)
- **Package manager:** pnpm
- **Auth:** JWT tokens (HS256, 7d expiry)
- **OAuth:** `google-auth-library` (OAuth2Client + verifyIdToken)
- **Validation:** Zod v4
- **Logging:** Pino (structured JSON, Cloud Logging compatible)
- **Testing:** Vitest
- **Source control:** Git + GitHub (private repo)
- **OS:** macOS

## High-level build plan (10 phases)

1. **Project Setup & Foundations** ✅ DONE
2. **Backend Core (Auth + Storage)** ✅ DONE
3. **Rule Engine** ✅ DONE
4. **Gmail API Integration** ✅ DONE
5. **Push Notifications (Pub/Sub + Watch)** ✅ DONE
6. **Auto-Reply / Sending** ✅ DONE
7. **Gmail Add-on UI (Configuration)** ✅ DONE
8. **Hardening (logging, monitoring, audit, privacy policy)** ✅ DONE
9. **Deployment (Cloud Run + managed Postgres)** ✅ DONE
10. Verification & Publishing (OAuth verification, CASA assessment, Marketplace listing) ← NEXT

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
- `GoogleAccount` — 1:1 with User. refreshTokenEncrypted, accessToken, accessTokenExpiresAt, scopes (String[]), historyId (String?), watchExpiration (DateTime?), timestamps
- `Rule` — userId, name, enabled, priority (Int, lower = higher priority), matchCriteria (Json), labelName, timestamps. Indexes on userId and (userId, enabled).
- `ActivityLog` — userId, action, details (Json?), createdAt. Index on (userId, createdAt).
- `ProcessedMessage` — userId, gmailMessageId, processedAt. Unique on (userId, gmailMessageId). Index on userId.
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
- **History-based processing** — Pub/Sub notification triggers `history.list` to find new messages since last checkpoint
- **`ProcessedMessage` table for idempotency** — Pub/Sub at-least-once delivery requires dedup; unique constraint on (userId, gmailMessageId)
- **Webhook always returns 200** — even on errors, to prevent Pub/Sub infinite redelivery
- **Opportunistic watch renewal** — checked during webhook processing; also available via debug endpoint

## Phase 4 — Gmail API Integration ✅ DONE

Implemented: per-user Gmail client factory with auto-token-refresh, Gmail→EmailMessage adapter (part tree walker, base64url decode, HTML fallback), label management (find-or-create + apply), message processing orchestrator, debug endpoints for manual testing. 60 tests (48 existing + 12 new adapter tests) all passing. Smoke-tested end-to-end: sent email → `POST /debug/process-latest` → rule matched → label applied in Gmail.

## Phase 5 — Push Notifications (Pub/Sub + Watch) ✅ DONE

Implemented: Google Cloud Pub/Sub push notifications for real-time Gmail processing. Pub/Sub topic (`gmail-push`) and push subscription deliver notifications to `POST /webhooks/gmail` via ngrok tunnel (local dev). Webhook decodes Pub/Sub messages, fetches new messages via `history.list`, runs them through the Phase 4 `processMessage` pipeline. Idempotency via `ProcessedMessage` table (unique on userId+gmailMessageId). Watch auto-starts on OAuth callback, with opportunistic renewal in the webhook when expiration is within 1 day. Debug endpoints for manual start/stop/renew. 69 tests (60 existing + 9 new) all passing. Smoke-tested end-to-end: email sent → Pub/Sub notification → webhook → rule matched → label applied automatically.

### Key files added/modified in Phase 5
- `src/lib/gmailWatch.ts` — `startWatch(gmail, userId, topicName)`, `stopWatch(gmail, userId)`, `watchNeedsRenewal(expiration)`
- `src/lib/gmailHistory.ts` — `decodePubSubMessage(data)`, `getNewMessageIds(gmail, startHistoryId)` with pagination
- `src/routes/webhooks.ts` — `POST /webhooks/gmail` (Pub/Sub push endpoint, no JWT auth, dedup, opportunistic watch renewal)
- `src/routes/debug.ts` — added `POST /debug/start-watch`, `/debug/stop-watch`, `/debug/renew-watches`
- `src/routes/auth.ts` — auto `startWatch` after OAuth callback
- `prisma/schema.prisma` — `historyId`, `watchExpiration` on `GoogleAccount`; new `ProcessedMessage` model
- `src/lib/__tests__/gmailHistory.test.ts` — 4 tests for Pub/Sub message decoding
- `src/lib/__tests__/gmailWatch.test.ts` — 5 tests for watch renewal logic

### Decisions locked in Phase 5
- **History-based processing, not per-message** — Pub/Sub only tells us "something changed"; `history.list` finds exactly which messages were added
- **INBOX label filter on watch** — only notified about inbox messages
- **Pub/Sub push (not pull)** — push subscription calls webhook; no polling loop
- **Webhook has no JWT auth** — Pub/Sub can't send Bearer tokens; verified by email→user lookup
- **Quick webhook response** — return 200 always (even on error) to prevent infinite Pub/Sub redelivery
- **`ProcessedMessage` table for deduplication** — handles Pub/Sub at-least-once delivery
- **Opportunistic watch renewal** — renew in webhook if within 1 day of expiry, plus manual debug endpoints

### Google Cloud setup (Phase 5)
- Pub/Sub topic: `projects/email-automated-62/topics/gmail-push`
- Push subscription: `gmail-push-sub` → `https://<ngrok-url>/webhooks/gmail`
- Publisher: `gmail-api-push@system.gserviceaccount.com` granted `roles/pubsub.publisher`
- Local dev tunnel: ngrok (`*.ngrok-free.dev`)

## Phase 6 — Auto-Reply / Sending ✅ DONE

Implemented: optional auto-reply action on rules. When a rule matches, it can send a templated reply to the sender (in addition to or instead of labeling). Three-layer reply loop prevention: own-email check, noreply/automated address detection, per-rule-per-thread dedup via `SentReply` table. Simple template interpolation with `{{senderName}}`, `{{senderEmail}}`, `{{subject}}`. 97 tests (87 existing + 10 new) all passing. TypeScript compiles clean.

### Key files added/modified in Phase 6
- `src/lib/gmailSend.ts` — `buildReplyRaw(options, fromEmail)`, `sendReply(gmail, options, fromEmail)`, `interpolateTemplate(template, variables)`
- `src/lib/replyGuard.ts` — `shouldSendReply(userId, ruleId, emailMessage, threadId)`, `extractEmailAddress(from)`, `extractSenderName(from)`
- `src/lib/processMessage.ts` — extended with auto-reply branch after label application
- `src/lib/activityLog.ts` — added `AUTO_REPLY_SENT`, `AUTO_REPLY_SKIPPED` actions
- `src/routes/rules.ts` — `labelName` now optional, added `autoReplyEnabled` and `autoReplyBody` fields with cross-field validation
- `src/routes/debug.ts` — added `POST /debug/send-test-reply`
- `prisma/schema.prisma` — `autoReplyEnabled`, `autoReplyBody` on Rule; `labelName` now optional; new `SentReply` model
- `src/lib/__tests__/replyGuard.test.ts` — 15 tests for guard logic and address parsing
- `src/lib/__tests__/gmailSend.test.ts` — 10 tests for RFC 2822 building and template interpolation

### Database schema changes in Phase 6
- `Rule` — added `autoReplyEnabled` (Boolean, default false), `autoReplyBody` (String?), `labelName` changed from `String` to `String?`
- `SentReply` — new model: `id`, `userId`, `ruleId`, `threadId`, `messageId`, `sentAt`. Unique on `(userId, ruleId, threadId)`. Cascades on User delete.

### Decisions locked in Phase 6
- **Auto-reply fields on Rule, not a separate model** — simpler for solo dev, no joins needed
- **Explicit `autoReplyEnabled` boolean** — user can draft a template without activating it
- **`SentReply` table with `@@unique([userId, ruleId, threadId])`** — one reply per rule per thread prevents loops
- **Three-layer reply guard** — own-email check, noreply/automated patterns (incl. mailing list headers), per-thread dedup
- **`labelName` now optional** — rules can be reply-only, label-only, or both; Zod enforces at least one action
- **Template interpolation is `{{variable}}` only** — no code execution, text/plain only
- **No OAuth scope change needed** — `gmail.modify` already includes send permission
- **RFC 2822 replies use `In-Reply-To` + `References` + `threadId`** — proper Gmail threading

## Phase 7 — Gmail Add-on UI (Configuration) ✅ DONE

Implemented: Google Workspace Add-on (HTTP alternate runtimes) that renders in Gmail's right sidebar. Users can manage rules, toggle them on/off, create/edit/delete rules, test rules against sample messages, and see which rule matches the currently viewed email. All add-on endpoints live under `/addon/*` in the same Express app. Auth via Google ID token verification (separate from JWT auth for REST API). 115 tests (97 existing + 18 new) all passing. TypeScript compiles clean.

### Key files added in Phase 7
- `src/addon/types.ts` — Card JSON TypeScript types, `AddonUser` type, Request augmentation
- `src/addon/middleware.ts` — `addonAuth` middleware (Google ID token → user lookup, always returns Card JSON)
- `src/addon/router.ts` — Express router mounting all `/addon/*` endpoints
- `src/addon/cards/builders.ts` — Pure helper functions for Card JSON construction (card, section, widgets, buttons, responses)
- `src/addon/cards/conditions.ts` — Match criteria ↔ form values conversion (`formToMatchCriteria`, `matchCriteriaToFormValues`, `extractConditionsFromForm`)
- `src/addon/handlers/homepage.ts` — Homepage card (user info, rule count, recent activity, nav buttons)
- `src/addon/handlers/rulesList.ts` — Rules list with enable/disable toggle switches
- `src/addon/handlers/ruleForm.ts` — Create/edit rule form with match criteria builder + save handler
- `src/addon/handlers/ruleDelete.ts` — Delete confirmation + execute
- `src/addon/handlers/ruleTest.ts` — Test rule form + result display
- `src/addon/handlers/contextual.ts` — Contextual trigger (shows matching rule for currently viewed email)
- `src/addon/__tests__/conditions.test.ts` — 18 tests for match criteria conversion logic
- `deployment.json` — Google Workspace Add-on deployment descriptor
- `src/index.ts` — modified to mount addon router at `/addon`
- `.env.example` — added `BASE_URL` variable

### Add-on endpoints (all POST, all return Card JSON)
- `POST /addon/homepage` — Homepage trigger
- `POST /addon/rules` — List rules
- `POST /addon/rules/toggle` — Toggle rule enabled/disabled
- `POST /addon/rules/form` — Create/edit rule form
- `POST /addon/rules/save` — Save rule (create or update)
- `POST /addon/rules/delete-confirm` — Delete confirmation
- `POST /addon/rules/delete` — Execute delete
- `POST /addon/rules/test` — Test form
- `POST /addon/rules/test-run` — Execute test
- `POST /addon/contextual` — Contextual trigger (email view)

### Decisions locked in Phase 7
- **HTTP Add-on (Alternate Runtimes) over Apps Script** — same codebase, same deployment, no separate project
- **UserInfo API auth for add-on, JWT auth for REST API** — add-on receives `userOAuthToken` from Google, calls `/oauth2/v3/userinfo` to get user identity, looks up by `googleSub`. Separate auth path from REST API's JWT middleware
- **Flat conditions only in Card UI** — nested groups too complex for Card widgets; rules with nested groups show warning on edit
- **Combined field:operator dropdown** — single dropdown per condition (e.g., "From - contains") avoids dynamic form issues
- **Up to 5 conditions per rule in add-on** — "Add Condition" button re-renders form preserving existing values
- **Card navigation model** — pushCard/popToRoot/updateCard for proper back-button behavior
- **`BASE_URL` env var** — used for all action function URLs in Card JSON (ngrok for local dev, Cloud Run URL in prod)
- **No CORS needed** — Google's add-on infrastructure makes server-to-server calls
- **Card JSON responses use `{ action: { navigations: [...] } }`** — no `renderActions` wrapper; Google expects RenderActions proto fields directly at the top level
- **Deployment scopes include `openid` and `userinfo.email`** — required for the `userOAuthToken` to work with the UserInfo API
- **Static files served from `public/`** — logo image served via `/public/logo.png`

### GCP setup needed for Phase 7
- Enable "Google Workspace Add-ons API" in `email-automated-62`
- Deploy descriptor: `gcloud workspace-add-ons deployments create emailAutomated --deployment-file=deployment.json`
- Install for testing: `gcloud workspace-add-ons installations create emailAutomated`
- Update `deployment.json` with ngrok URL for local dev

## Phase 8 — Hardening ✅ DONE

Implemented: structured logging, global error handling, security headers, rate limiting, enhanced health checks, privacy policy & terms of service, and audit logging enhancements. 115 tests all passing. TypeScript compiles clean.

### Key files added in Phase 8
- `src/lib/logger.ts` — Pino singleton. `LOG_LEVEL` env var, `pino-pretty` in dev, JSON with Cloud Logging severity mapping in prod.
- `src/middleware/requestLogger.ts` — `pino-http` middleware. Correlation ID from `x-request-id` header or `crypto.randomUUID()`. Skips `/health`. Redacts `authorization` header.
- `src/middleware/errorHandler.ts` — Global Express error middleware (`notFoundHandler` + `errorHandler`). Handles Zod errors → 400, Prisma P2002 → 409, P2025 → 404, malformed JSON → 400, generic → 500. Returns `{ error, requestId }`.
- `src/middleware/rateLimiter.ts` — Three tiers: `authLimiter` (10/15min), `apiLimiter` (100/15min), `webhookLimiter` (300/min).
- `public/privacy-policy.html` — Privacy policy (GDPR, Google API Limited Use compliance). Contact: `email.automated62@gmail.com`.
- `public/terms-of-service.html` — Terms of service. Contact: `email.automated62@gmail.com`.

### Key files modified in Phase 8
- `src/index.ts` — Added helmet, body size limit (1mb), request logger, rate limiters, trust proxy (prod), enhanced health check (DB connectivity via `SELECT 1`), privacy/terms routes, 404 catch-all + global error handler.
- `src/lib/activityLog.ts` — Added actions: `USER_LOGIN`, `USER_CREATED`, `WATCH_STARTED`, `WATCH_FAILED`, `WEBHOOK_RECEIVED`, `WEBHOOK_ERROR`.
- `src/routes/auth.ts` — Audit logs for user login/creation, watch start/fail.
- `src/routes/webhooks.ts` — Logs `WEBHOOK_RECEIVED` on entry, uses `Actions.WEBHOOK_ERROR` constant.
- `src/addon/handlers/homepage.ts` — Privacy Policy and Terms of Service link buttons at bottom.
- `src/addon/handlers/activityList.ts` — Display labels and icons for new audit action types.
- `deployment.json` — Added `privacyPolicyUrl` and `termsOfServiceUrl`.
- `.env.example` — Added `PUBSUB_TOPIC` and `LOG_LEVEL`.
- All 17 source files with `console.log/error/warn` replaced with Pino structured logging.

### New dependencies in Phase 8
- `pino` — Structured JSON logging (prod)
- `pino-http` — Express request logging middleware (prod)
- `pino-pretty` — Human-readable dev logs (dev)
- `helmet` — Security headers (prod)
- `express-rate-limit` — Rate limiting (prod)

### Decisions locked in Phase 8
- **Pino over Winston** — faster, native JSON, Cloud Logging severity mapping out of the box
- **Child loggers per module** — `createChildLogger('name')` adds `module` field to all log entries
- **Correlation IDs from `x-request-id`** — Cloud Run sets this header; fallback to `crypto.randomUUID()`
- **Health check skipped in request logging** — reduces noise from liveness probes
- **Rate limiters as path-based middleware** — mounted before routers, no per-route wiring needed
- **Trust proxy only in production** — Cloud Run uses a load balancer; local dev doesn't need it
- **Privacy/terms as static HTML** — no templating needed; served via `res.sendFile`
- **Webhook always-return-200 preserved** — global error handler only catches other routes
- **No Prisma schema changes** — `ActivityLog.action` is a plain string, new action types need no migration

## Phase 9 — Deployment (Cloud Run + managed Postgres) ✅ DONE

Implemented: Multi-stage Dockerfile (deps → build → slim runtime), Cloud Run deployment script with Cloud SQL Postgres, Artifact Registry, Secret Manager for sensitive env vars, and auto-migration on container start. Docker image builds clean locally. 115 tests still passing. TypeScript compiles clean.

### Key files added in Phase 9
- `Dockerfile` — Three-stage build: install deps (with openssl for Prisma), generate Prisma client + compile TS, slim production runtime. Runs `prisma migrate deploy` on startup before `node dist/index.js`.
- `.dockerignore` — Excludes node_modules, dist, .env, tests, etc.
- `deploy.sh` — Full deployment script: enables GCP APIs, creates Artifact Registry repo, Cloud SQL Postgres instance (db-f1-micro, private IP), Secret Manager secrets, builds + pushes Docker image, deploys to Cloud Run with all env vars/secrets wired up.

### GCP infrastructure (Phase 9)
- **Cloud Run**: `email-automated` service, us-central1, 512Mi RAM, 1 CPU, 0–3 instances, port 8080
- **Cloud SQL**: `email-automated-db`, Postgres 16, db-f1-micro, private IP only, storage auto-increase
- **Artifact Registry**: `email-automated` Docker repo, us-central1
- **Secret Manager**: `DATABASE_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `JWT_SECRET`, `ENCRYPTION_KEY`
- **IAM**: Default Compute SA gets `secretmanager.secretAccessor` + `cloudsql.client` roles

### Post-deployment checklist
1. Set secret values in Secret Manager (DATABASE_URL format: `postgresql://emailauto:PASSWORD@/email_automated?host=/cloudsql/CONNECTION_NAME`)
2. Update `GOOGLE_REDIRECT_URI` and `BASE_URL` env vars with Cloud Run URL
3. Add Cloud Run callback URL to OAuth redirect URIs in GCP Console
4. Update Pub/Sub push subscription endpoint to Cloud Run URL
5. Update `deployment.json` URLs and redeploy the add-on

### Decisions locked in Phase 9
- **Multi-stage Docker build** — keeps final image small (~250MB); devDependencies excluded from runtime
- **`prisma migrate deploy` in CMD** — runs migrations on every container start; idempotent and ensures schema is always current
- **node:22-slim + openssl** — slim base reduces image size; openssl required by Prisma
- **Secret Manager over plain env vars** — sensitive values (DB password, JWT secret, encryption key, OAuth credentials) stored in Secret Manager, injected by Cloud Run
- **Cloud SQL private IP only** — no public IP; Cloud Run connects via Cloud SQL Auth Proxy (built into `--add-cloudsql-instances`)
- **db-f1-micro tier** — cheapest Cloud SQL tier; sufficient for initial launch, can be upgraded later
- **0 min instances** — scales to zero when idle to minimize costs; cold start ~5s acceptable for this use case
- **`--allow-unauthenticated` on Cloud Run** — the app handles its own auth (JWT + webhook endpoints); Cloud Run IAM auth would block Pub/Sub and add-on calls

## Things to keep in mind generally

- Don't commit `.env` or any credentials JSON
- Don't publish the OAuth consent screen — stay in Testing mode through Phase 10
- Pub/Sub watch subscriptions expire every 7 days (relevant in Phase 5)
- Solo dev work; user prefers step-by-step execution with confirmation between steps
- Update this file at the end of every phase with what was done and what's next

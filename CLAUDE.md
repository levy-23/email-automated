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
- **Source control:** Git + GitHub (private repo)
- **OS:** macOS

## High-level build plan (10 phases)

1. **Project Setup & Foundations** ✅ DONE
2. **Backend Core (Auth + Storage)** ✅ DONE
3. **Rule Engine** ✅ DONE
4. Gmail API Integration ← NEXT
5. Push Notifications (Pub/Sub + Watch)
6. Auto-Reply / Sending (optional, gated)
7. Gmail Add-on UI (Configuration)
8. Hardening (logging, monitoring, audit, privacy policy)
9. Deployment (Cloud Run + managed Postgres)
10. Verification & Publishing (OAuth verification, CASA assessment, Marketplace listing)

## Phase 2 — completed work

- 2.1 Local Postgres via Docker ✅
- 2.2 Install and configure Prisma ✅
- 2.3 Design DB schema + first migration ✅
- 2.4 Token encryption utility (AES-256-GCM) ✅
- 2.5 Google OAuth flow ✅
- 2.6 JWT issuance + middleware ✅
- 2.7 Protected `GET /me` test route ✅
- 2.8 Cleanup helpers ✅

### Files in place after Phase 2

- `src/lib/crypto.ts` — AES-256-GCM `encrypt`/`decrypt`. Format: `iv:authTag:ciphertext` (hex). Reads `ENCRYPTION_KEY` (64-char hex / 32 bytes).
- `src/lib/jwt.ts` — `signToken`/`verifyToken`. Reads `JWT_SECRET`. Payload: `{ sub, email }`.
- `src/lib/prisma.ts` — Prisma client singleton using `PrismaPg` adapter.
- `src/middleware/auth.ts` — `requireAuth` (Bearer token from Authorization header). Augments `Express.Request` with `user: JwtPayload`.
- `src/routes/auth.ts` — `GET /auth/google`, `GET /auth/google/callback` (verifies id_token, upserts User by `googleSub`, encrypts refresh token, returns JWT), `GET /me` (protected).
- `src/scripts/test-crypto.ts` — encryption smoke test.
- `prisma/schema.prisma` — User, GoogleAccount, Rule (matchCriteria as `Json`), ActivityLog.
- `prisma/migrations/20260408014515_init/` — initial migration.

### Google Cloud setup (already done)

- Project created with dedicated Gmail account as owner
- Gmail API, Cloud Pub/Sub API, Workspace Marketplace SDK enabled
- OAuth consent screen: External, Testing mode, scopes `gmail.modify` + `gmail.labels`, test user added
- OAuth Web Application client created, redirect URI `http://localhost:3000/auth/google/callback`
- Credentials JSON stored outside repo at `~/Documents/email-automated-secrets/`

### Local infra

- `docker-compose.yml` — Postgres 16-alpine, user `emailauto`/pw `localdev`/db `email_automated`, port 5432
- `.env` — populated with `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, `DATABASE_URL`, `ENCRYPTION_KEY`, `JWT_SECRET`
- `.env.example` documents all required vars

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

## Key design decisions

- **JWT over sessions** — chosen so the Gmail add-on (different origin) can authenticate cleanly
- **Key off `googleSub`, not email** — emails can change; Google's `sub` claim cannot
- **`Rule.matchCriteria` as Json** — flexibility while iterating; will be runtime-validated with Zod in Phase 3
- **`onDelete: Cascade`** on User relations — clean account deletion for GDPR-style requests
- **GoogleAccount split from User** — leaves room for multi-account or multi-provider later
- **Refresh token only re-encrypted when Google returns one** — prevents wiping the stored token on subsequent OAuth round-trips that omit it

## Phase 3 — Rule Engine (completed)

- 3.0 Schema drift fix — `scopes` was already `String[]`, removed deprecated `url` from `datasource` in schema.prisma (Prisma 7 reads it from `prisma.config.ts`) ✅
- 3.1 + 3.2 Rule types + Zod validation (`src/lib/ruleSchema.ts`) ✅
- 3.3 EmailMessage interface (`src/lib/email.ts`) + pure evaluator (`src/lib/evaluator.ts`) ✅
- 3.4 Rule selector — first-match-wins (`selectMatchingRule` in `src/lib/evaluator.ts`) ✅
- 3.5 CRUD endpoints (`src/routes/rules.ts`) — GET/POST/PATCH/DELETE + POST test dry-run ✅
- 3.6 Vitest tests — 48 tests covering schema validation, evaluator, and selector ✅
- 3.7 Activity logging helper (`src/lib/activityLog.ts`) ✅

### Files added/modified in Phase 3

- `src/lib/ruleSchema.ts` — Zod schemas for conditions (from/to/subject/body/hasAttachment/header), condition groups (one nesting level), and `MatchCriteria`. Regex safety: max 200 chars, catastrophic pattern rejection. Exports `parseMatchCriteria`, `isConditionGroup`, `MatchCriteriaSchema`.
- `src/lib/email.ts` — Provider-agnostic `EmailMessage` interface: `{ id, from, to: string[], subject, bodyText, headers: Record<string,string>, hasAttachment }`.
- `src/lib/evaluator.ts` — Pure `evaluateRule(criteria, message)`, per-condition predicates (all case-insensitive), `extractDomain` helper, `selectMatchingRule(rules, message)` with try/catch for invalid criteria.
- `src/lib/activityLog.ts` — `logActivity(userId, action, details?)` + action constants.
- `src/routes/rules.ts` — `GET /rules`, `POST /rules`, `PATCH /rules/:id`, `DELETE /rules/:id`, `POST /rules/:id/test`. All `requireAuth`-protected, all scoped by `userId`. Request bodies validated with Zod.
- `src/index.ts` — Added `rulesRouter` mount.
- `vitest.config.ts` — Vitest configuration.
- `src/lib/__tests__/ruleSchema.test.ts` — Schema validation tests (11 tests).
- `src/lib/__tests__/evaluator.test.ts` — Evaluator tests covering all condition types, combinators, nesting (32 tests).
- `src/lib/__tests__/ruleSelector.test.ts` — Selector tests: priority, tie-breaking, disabled rules, invalid criteria (5 tests).
- `prisma/schema.prisma` — Removed deprecated `url` from `datasource` block.
- `package.json` — Added `zod`, `vitest`, `test`/`test:watch` scripts.

### Key decisions made in Phase 3

- **First-match-wins** rule selection (sorted by priority asc, then createdAt asc)
- **Regex safety**: max 200 chars, catastrophic pattern detection via `/\(.+[+*]\)[+*]/`, try/catch around `new RegExp()` in evaluator
- **Re-validate on read**: `selectMatchingRule` parses criteria through Zod on each read; invalid rules are skipped with a warning
- **All string matching is case-insensitive**
- **`z.union` over `z.discriminatedUnion`** for `ConditionSchema` — Zod v4 doesn't allow duplicate discriminator values across union members

## Things to keep in mind generally

- Don't commit `.env` or any credentials JSON
- Don't publish the OAuth consent screen — stay in Testing mode through Phase 9
- Pub/Sub watch subscriptions expire every 7 days (relevant in Phase 5)
- Solo dev work; user prefers step-by-step execution with confirmation between steps
- Update this file at the end of every phase with what was done and what's next

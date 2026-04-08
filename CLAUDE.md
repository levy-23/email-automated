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
3. **Rule Engine** ← NEXT
4. Gmail API Integration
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

### ⚠️ Schema/migration drift to fix early in Phase 3

`GoogleAccount.scopes` is declared in `prisma/schema.prisma` as `String` but the migration created the column as `TEXT[]` (Postgres array). The migration is the source of truth and the OAuth callback code already passes the array. **Update `prisma/schema.prisma` to `scopes String[]` and run `pnpm prisma:generate`** (no migration needed since the DB already matches). Do this as the very first thing in Phase 3 before adding new columns.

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
  "test:crypto": "tsx src/scripts/test-crypto.ts"
}
```

## Key design decisions

- **JWT over sessions** — chosen so the Gmail add-on (different origin) can authenticate cleanly
- **Key off `googleSub`, not email** — emails can change; Google's `sub` claim cannot
- **`Rule.matchCriteria` as Json** — flexibility while iterating; will be runtime-validated with Zod in Phase 3
- **`onDelete: Cascade`** on User relations — clean account deletion for GDPR-style requests
- **GoogleAccount split from User** — leaves room for multi-account or multi-provider later
- **Refresh token only re-encrypted when Google returns one** — prevents wiping the stored token on subsequent OAuth round-trips that omit it

## Phase 3 — Rule Engine (next up)

Goal: given an email, decide which label to apply. Pure logic + data, no Gmail API calls yet (Phase 4).

### Detailed steps

**3.0 Fix the schema/migration drift** noted above (`scopes String[]`).

**3.1 Define rule schema as TypeScript types first.** Discriminated union of conditions:
- `from` — exact / contains / domain
- `to` — exact / contains
- `subject` — contains / equals / regex / startsWith
- `body` — contains / regex
- `hasAttachment` — boolean
- `header` — arbitrary header name + match (escape hatch)

Top-level combinator: `all` (AND) or `any` (OR) over N conditions. One level of nesting allowed (a top-level `any` can contain `all` groups). Keep flat for v1 sanity.

Action in v1: a single `labelName`. Multi-label, archive, mark-read, forward come later.

**3.2 Validate with Zod.** Install `zod`, define `RuleSchema`, derive TS types via `z.infer`. The DB column stays `Json` but every write goes through `RuleSchema.parse()` and every read re-validates. Bad rules return 400 with the Zod error formatted.

**3.3 Build the evaluator.** Pure function `evaluateRule(rule, message): boolean` over an internal `EmailMessage` interface defined in `src/lib/email.ts` (NOT Gmail's raw shape — isolation matters for the eventual Outlook port). One predicate per condition type. Stateless, synchronous, no I/O.

`EmailMessage` shape: `{ id, from, to, subject, bodyText, headers, hasAttachment }`.

**3.4 Build the rule selector.** `selectMatchingRule(rules, message): Rule | null`. **Strategy: first-match-wins** (sorted by `priority` ascending, then `createdAt`). Predictable, easy to debug, matches user expectations from existing email filters.

**3.5 CRUD endpoints** in `src/routes/rules.ts`, all `requireAuth`-protected, all scoped to `req.user.sub`:
- `GET /rules` — list current user's rules
- `POST /rules` — create (Zod-validated)
- `PATCH /rules/:id` — partial update
- `DELETE /rules/:id` — delete
- `POST /rules/:id/test` — dry-run with a sample message in the body, returns whether it matches

**Critical:** every query uses `WHERE id = ? AND userId = ?` to prevent IDOR. Never trust the path param alone.

**3.6 Tests with Vitest.** Install `vitest`, set up `pnpm test`, write unit tests for the evaluator covering every condition type, both combinators, and edge cases (empty rules, missing fields, regex special chars, case sensitivity, attachment flag).

**3.7 Activity logging helper.** `src/lib/activityLog.ts` exporting `logActivity(userId, action, details)`. Used by route handlers (NOT the evaluator — keep that pure). Used now for create/update/delete and dry-run; will get heavy use in Phase 5+.

**3.8 Manual smoke test.** Use curl/REST client:
1. Auth flow → grab JWT
2. `POST /rules` to create 2-3 rules
3. `POST /rules/:id/test` with fake messages
4. Verify matches and `ActivityLog` rows in Prisma Studio

### Decisions locked for Phase 3

- **First-match-wins** rule selection (one matching rule applies, then stop)
- **Vitest** for unit tests, set up in this phase (not deferred to Phase 8)
- **Regex allowed** in `subject`/`body` conditions, but: max pattern length 200 chars, max input length capped before evaluation, reject obviously catastrophic patterns at parse time where feasible
- **Internal `EmailMessage` shape** decoupled from any provider — Gmail adapter comes in Phase 4

### New dependencies for Phase 3

- `zod` (runtime)
- `vitest` (dev)

### Things to keep in mind during Phase 3

- The evaluator must be pure and synchronous — no DB calls, no I/O. Anything that needs I/O lives in the route handler or the selector.
- Don't import Gmail-specific types into the evaluator. Phase 4 will write the Gmail→`EmailMessage` adapter.
- All rule routes scope by `userId` in the WHERE clause to prevent IDOR.
- Re-validate JSON on read, not just write — cheap insurance against schema drift.
- Stay in Testing mode in the OAuth consent screen.

## Things to keep in mind generally

- Don't commit `.env` or any credentials JSON
- Don't publish the OAuth consent screen — stay in Testing mode through Phase 9
- Pub/Sub watch subscriptions expire every 7 days (relevant in Phase 5)
- Solo dev work; user prefers step-by-step execution with confirmation between steps
- Update this file at the end of every phase with what was done and what's next

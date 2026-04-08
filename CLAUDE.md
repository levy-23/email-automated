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
- **ORM:** Prisma
- **Package manager:** pnpm
- **Auth:** JWT tokens (not session cookies — chosen for cleaner cross-origin add-on integration)
- **Source control:** Git + GitHub (private repo)
- **OS:** macOS

## High-level build plan (10 phases)

1. **Project Setup & Foundations** ✅ DONE
2. **Backend Core (Auth + Storage)** ✅ DONE
3. Rule Engine
4. Gmail API Integration
5. Push Notifications (Pub/Sub + Watch)
6. Auto-Reply / Sending (optional, gated)
7. Gmail Add-on UI (Configuration)
8. Hardening (logging, monitoring, audit, privacy policy)
9. Deployment (Cloud Run + managed Postgres)
10. Verification & Publishing (OAuth verification, CASA assessment, Marketplace listing)

## Phase 2 detailed breakdown

- 2.1 Local Postgres via Docker ✅ DONE
- 2.2 Install and configure Prisma ✅ DONE
- 2.3 Design DB schema + first migration ✅ DONE
- 2.4 Token encryption utility (AES-256-GCM) ✅ DONE
- 2.5 Google OAuth flow (`/auth/google` + `/auth/google/callback`) ✅ DONE
- 2.6 JWT issuance + middleware ✅ DONE
- 2.7 Protected `GET /me` test route ✅ DONE
- 2.8 Cleanup helpers ✅ DONE

## What's already done

### Google Cloud setup
- Google Cloud project created with a dedicated new Gmail account as owner
- Gmail API, Cloud Pub/Sub API, and Google Workspace Marketplace SDK enabled
- OAuth consent screen configured (External, Testing mode)
- Scopes added: `gmail.modify`, `gmail.labels`
- Test user added (the project owner Gmail)
- OAuth Web Application client created
  - Redirect URI: `http://localhost:3000/auth/google/callback`
- Credentials JSON downloaded and stored outside the repo (in `~/Documents/email-automated-secrets/`)

### Local project
- Express + TypeScript skeleton, hello-world server runs on port 3000
- `tsconfig.json` configured (ES2022, NodeNext, strict)
- `package.json` has `"type": "module"`
- `.gitignore` excludes `node_modules`, `dist`, `.env`, `credentials*.json`
- `.env` populated with `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, `DATABASE_URL`, `ENCRYPTION_KEY`, `JWT_SECRET`
- `.env.example` documents required vars
- Pushed to private GitHub repo

### Database
- `docker-compose.yml` runs Postgres 16-alpine on port 5432
  - User: `emailauto` / Password: `localdev` / DB: `email_automated`
  - Named volume `postgres_data` for persistence
- Prisma installed and initialized
- First migration applied (`init`), creating four tables:
  - `User` (id, email, googleSub, name, avatarUrl, timestamps)
  - `GoogleAccount` (1:1 with User; refreshTokenEncrypted, accessToken, accessTokenExpiresAt, scopes)
  - `Rule` (userId, name, enabled, priority, matchCriteria as Json, labelName) — schema is intentionally loose for now, will be firmed up in Phase 3
  - `ActivityLog` (userId, action, details as Json)
- All tables verified via `psql \dt`

### Auth & security
- `src/lib/crypto.ts` — AES-256-GCM encrypt/decrypt for refresh tokens (format: `iv:authTag:ciphertext`, hex-encoded)
- `src/lib/jwt.ts` — JWT sign/verify (HS256, 7d expiry)
- `src/middleware/auth.ts` — `requireAuth` middleware (Bearer token from Authorization header)
- `src/routes/auth.ts` — Google OAuth flow (`/auth/google`, `/auth/google/callback`) + protected `GET /me`
- `src/lib/prisma.ts` — shared Prisma client singleton (uses `@prisma/adapter-pg`)
- `src/scripts/test-crypto.ts` — encryption smoke test

## Current package.json scripts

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

## Key design decisions made

- **JWT over sessions** — chosen so the Gmail add-on (different origin) can authenticate cleanly
- **Key off `googleSub`, not email** — emails can change; Google's `sub` claim cannot
- **`Rule.matchCriteria` as Json** — flexibility while iterating on the rule shape; promote to typed columns once stable
- **`onDelete: Cascade`** on User relations — clean account deletion for GDPR-style requests
- **GoogleAccount split from User** — leaves room for multi-account or multi-provider later

## What to do next

Pick up at **Phase 3 — Rule Engine**.

## Things to keep in mind

- Don't commit `.env` or any credentials JSON
- Don't publish the OAuth consent screen — stay in Testing mode through Phase 9
- The two scopes already configured (`gmail.modify`, `gmail.labels`) are restricted scopes; production will need OAuth verification + CASA assessment in Phase 10
- Pub/Sub watch subscriptions expire every 7 days (relevant in Phase 5)
- This is solo dev work; user prefers step-by-step execution with confirmation between steps

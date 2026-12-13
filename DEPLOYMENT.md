# Deployment Guide — Vercel + TiDB Serverless

This guide covers deploying **Dorm Master** (`dorm-master`, originally `kbss-dorm-system`) to Vercel with a TiDB Serverless MySQL-compatible database.

---

## Architecture Note: Single Unified Deployment

This repository is a **single Next.js 14 (App Router) deployment** serving both:

- **Backend API:** Route Handlers under `src/app/api/*`
- **Frontend UI:** Server and Client Components under `src/app/(public)`, `src/app/login`, `src/app/forgot-password`, `src/app/reset-password`, and `src/app/dashboard/*`
- **Request Guard:** `src/middleware.ts`

There is no separate backend server or API deployment to manage.

---

## 1. Database Setup (TiDB Serverless)

> **Multi-Tenancy Rollout Warning:** Apply the multi-tenant schema to a **NEW** database first (never directly against the existing pilot Production database without a verified backfill). Keep `DATABASE_URL` per-environment (local, preview/staging, production), and **do not point Production at the new database/schema until approved** and the pilot school's data migration is completed (`TODO(frank)`).
>
> Onboarding a real second school also requires data-protection steps (`TODO(frank)`).

1. Create a **TiDB Serverless** cluster (recommended region: `eu-central-1` / Frankfurt to sit close to Vercel `fra1`).
2. Create a database (e.g., `dorm_master`) and obtain the MySQL-compatible connection string with TLS (`?sslaccept=strict` or TiDB Cloud CA/SSL query string).
3. Apply the versioned Prisma migrations from your local machine using the target database URL:

```bash
npx prisma generate
npx prisma migrate deploy
```

> **`migrate deploy` vs `db push`:** This project uses versioned migration files (`prisma/migrations/`). Two migrations exist:
> - `0_init` — full initial schema (all 16 models)
> - `20261210193028_platform_billing_and_modules` — adds Subscription and Coupon models
>
> `npx prisma migrate deploy` applies these in order and records each in the `_prisma_migrations` table, making the schema state reproducible and auditable. Use `db push` only on throwaway databases (e.g. a local dev DB you are willing to wipe).

4. *(Optional — disposable demo database ONLY)* Seed fictional demo data:

```bash
ALLOW_SEED=true \
DEMO_ADMIN_PASSWORD="your-demo-admin-password" \
DEMO_DORMMASTER_PASSWORD="your-demo-dormmaster-password" \
npm run db:seed
```

The seed script refuses to run unless `ALLOW_SEED=true` and prints only the parsed database host and database name (never credentials).

---

## 2. Environment Variables (Vercel Project Settings)

Configure the following environment variables in **Vercel → Project → Settings → Environment Variables**:

| Variable | Purpose | Notes |
|---|---|---|
| `DATABASE_URL` | TiDB Serverless MySQL connection string | Keep secret; use `?sslaccept=strict` or TiDB TLS params |
| `SESSION_SECRET` | HS256 JWT signing key for `dorm_master_session` | Must be at least 32 characters (`openssl rand -hex 32`) |
| `APP_BASE_URL` | Canonical deployed URL (no trailing slash) | Used in password reset links, e.g. `https://your-app.vercel.app` |
| `RESEND_API_KEY` | Resend API key for password reset emails | Optional if password reset emails are not used |
| `RESEND_FROM` | Verified sender address in Resend | Must match a verified domain in Resend |

Do **not** set `ALLOW_SEED`, `DEMO_ADMIN_PASSWORD`, or `DEMO_DORMMASTER_PASSWORD` in Vercel production environment variables.

---

## 3. Vercel Build Settings

- **Framework Preset:** `Next.js`
- **Build Command:** `npm run build` (default)
- **Install Command:** `npm install` (default) — `package.json` includes:
  ```json
  "postinstall": "prisma generate --schema=prisma/schema.prisma || exit 0"
  ```
  so `@prisma/client` is generated automatically during Vercel dependency installation.
- **Node.js Version:** `20.x`

---

## 4. Function Region (`vercel.json`)

`vercel.json` specifies:

```json
{
  "regions": ["fra1"]
}
```

This places Vercel serverless functions in **Frankfurt (`fra1`)**, minimizing network latency to an `eu-central-1` TiDB Serverless cluster.

> **Vercel Plan Limitation:** Multi-region arrays require Pro/Enterprise plans, and depending on your Vercel plan/project settings, Hobby deployments may default to a single region or enforce Hobby plan region limits. Verify the active function region in your Vercel deployment logs.

---

## 5. Super-Admin Bootstrap

After migrations, create the platform owner account:

```bash
ALLOW_WRITE=true \
SUPER_ADMIN_EMAIL="you@example.com" \
SUPER_ADMIN_PASSWORD="yourpassword123" \
npm run bootstrap:super-admin
```

This script (`scripts/create-super-admin.ts`) requires `ALLOW_WRITE=true` and refuses to run otherwise. Run it once per new database.

---

## 6. Verify the Deployed Commit

The public health endpoint returns the deployed commit SHA without requiring authentication:

```
GET https://dorm-master.vercel.app/api/health
```

Expected response:

```json
{
  "status": "ok",
  "app": "dorm-master",
  "version": "0.1.0",
  "commit": "<VERCEL_GIT_COMMIT_SHA>",
  "environment": "production",
  "time": "<ISO-8601 timestamp>"
}
```

`commit` will be `"local"` if `VERCEL_GIT_COMMIT_SHA` is not set (local dev). On Vercel it is set automatically by the platform.

---

## 7. Post-Deploy Verification Checklist

- [ ] `GET /api/health` returns `{ "status": "ok" }` and the correct commit SHA (no login required).
- [ ] Visit `/` and confirm public pages (`/`, `/about`, `/contact`) load without errors.
- [ ] Visit `/login` and sign in with an `admin` account; confirm redirect to `/dashboard`.
- [ ] Confirm unauthenticated `GET /api/students` returns `401`.
- [ ] Confirm a `dorm_master` account receives `403` on `/api/admin/promote` and `/api/admin/archive`, and cannot see `specialNeedNote` or dorms outside their `dormScope`.
- [ ] Trigger a preview on `/dashboard/allocation/bulk` and confirm allocation commit writes `BedsAssignment` and `AuditLog`.
- [ ] Export one report to `.xlsx` from `/dashboard/reports` to verify `exceljs` runs cleanly in serverless Node.js.
- [ ] Check Vercel Runtime Logs to confirm structured JSON logs appear on stdout without filesystem write errors.

---

## Issues Encountered and Resolved

1. **`$transaction` TypeScript overload error in `src/app/api/admin/archive/route.ts` (and `bulk-delete`):**
   - *Symptom:* `const ops: Parameters<typeof prisma.$transaction>[0] = [...]` failed type-checking on Vercel because `prisma.$transaction` is overloaded and `Parameters<>` resolved to the interactive callback overload rather than the batch array overload.
   - *Fix:* Typed the batch array explicitly as `Prisma.PrismaPromise<unknown>[]` and passed it to `prisma.$transaction(ops)` (avoiding TiDB Serverless 5-second interactive transaction timeouts `P2028` without losing type safety).
2. **Read-only filesystem logging (`src/lib/logger.ts`):**
   - *Symptom:* `fs.mkdirSync` / `fs.appendFileSync` to `logs/app.log` is unsafe on Vercel's read-only serverless filesystem.
   - *Fix:* Restricted local file logging strictly to `process.env.NODE_ENV === "development"`, wrapped both JSON serialization/stdout logging and file writes in `try/catch`, and ensured structured JSON stdout logs always succeed without crashing requests.
3. **`jose` Edge-runtime build warnings (`CompressionStream` in `deflate.js`):**
   - *Symptom:* Next.js webpack warns during build when bundling `src/lib/session.ts` for Edge Middleware because `jose` includes JWE compression helpers referencing `CompressionStream`.
   - *Resolution:* Confirmed `src/lib/session.ts` only uses JWS (`SignJWT` with `alg: "HS256"` and `jwtVerify`), never JWE compression (`EncryptJWT` / `jwtDecrypt`). The warning is benign and left unsuppressed.
4. **`prisma generate` in `postinstall`:**
   - *Symptom:* Serverless builds on fresh caches can fail if `@prisma/client` has not been generated prior to `next build`.
   - *Fix:* `package.json` runs `prisma generate --schema=prisma/schema.prisma || exit 0` in `postinstall` (and CI runs `npx prisma generate` explicitly).

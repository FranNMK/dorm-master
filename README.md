<div align="center">
  <img src="public/brand/logo-emblem.svg" alt="Dorm-Master emblem" width="120" height="120" />
  <h1>Dorm-Master</h1>
  <p>Multi-tenant web platform for boarding and dormitory management — built for Kenyan secondary schools.</p>
</div>

---

## Reviewer Guide (Capstone)

| Required deliverable | Where to find it |
|---|---|
| Live application (frontend + backend) | https://dorm-master.vercel.app (one Next.js deployment; API routes in `src/app/api/`). Deployed commit: https://dorm-master.vercel.app/api/health |
| README | this file |
| DEPLOYMENT.md | [DEPLOYMENT.md](DEPLOYMENT.md) |
| CONTRIBUTIONS.md | [CONTRIBUTIONS.md](CONTRIBUTIONS.md) |
| Unit tests (`*.spec.ts`, `*.test.ts`) | [`src/lib/__tests__/`](src/lib/__tests__/) and [`src/lib/students/`](src/lib/students/) |
| End-to-end / route tests (`*.e2e-spec.ts`) | [`src/app/api/__tests__/`](src/app/api/__tests__/) |
| Test results | [docs/TEST_REPORT.md](docs/TEST_REPORT.md) |
| Commit history | https://github.com/FranNMK/dorm-master/commits/main |
| System design and stack decision | [ADRs](docs/phase-2-dorm-master/ADR.md), [Phase 1 design](docs/phase-1-kbss/SYSTEM_DESIGN.md) |

**Layout note:** the submission checklist names `api/` and `client/` folders. This project is one Next.js application: the API layer is `src/app/api/` (route handlers) and the UI is under `src/app/`. Tests follow Jest naming and sit beside the code they test. The stack differs from the course stack and the reasoning is documented in the ADRs.

---

## Project History — Two Phases

This project evolved through two distinct phases. Each phase has its own documentation folder:

| Phase | Folder | Description |
|---|---|---|
| **Phase 1** | [`docs/phase-1-kbss/`](docs/phase-1-kbss/README.md) | Single-school pilot built for **Kigumo Bendera Senior School** (`kbss-dorm-system`) |
| **Phase 2** | [`docs/phase-2-dorm-master/`](docs/phase-2-dorm-master/README.md) | Multi-tenant SaaS platform for any school (`dorm-master`) |

> **Quick read:** [`docs/phase-1-kbss/README.md`](docs/phase-1-kbss/README.md) explains what Phase 1 built and why it had to change.
> [`docs/phase-2-dorm-master/README.md`](docs/phase-2-dorm-master/README.md) explains every change made in Phase 2 and why.

---

## Problem Statement

Kenyan secondary school boarding facilities are managed with legacy MS Access databases or paper records — causing single-PC bottlenecks, bed allocation conflicts, no audit trails, and no role-based privacy controls. Dorm-Master replaces those workflows with a browser-accessible, cloud-backed, multi-school web platform.

---

## SDG Alignment

- **SDG 4 (Quality Education):** Supports safe, organised boarding operations and reduces administrative overhead across 8-4-4 (F3–F4) and CBC (G10–G12) cohorts.
- **SDG 10 (Reduced Inequalities):** Provides dedicated special-needs single-bed flagging (`requiresSingleBed`) and admin-only privacy-protected accommodation notes (`specialNeedNote`).
- **SDG 16 (Peace, Justice and Strong Institutions):** Enforces server-side RBAC, dorm-level scoping, non-destructive allocation history, and immutable audit log entries.

---

## Live Deployment

- **Live URL:** https://dorm-master.vercel.app
- **Health / deployed commit:** https://dorm-master.vercel.app/api/health (public, no login required)
- **Demo credentials:** provided in the submission document.

> Never list super-admin credentials in a public repository.

---

## Screenshots

Screenshots are stored under [`docs/screenshots/`](docs/screenshots/) using fictional data only.

| Screen | File |
|---|---|
| Login page | TODO(frank): `docs/screenshots/login.png` |
| Dashboard (KPI cards + charts) | TODO(frank): `docs/screenshots/dashboard.png` |
| Student bulk upload wizard | TODO(frank): `docs/screenshots/bulk-upload.png` |
| Allocation preview (auto-allocator) | TODO(frank): `docs/screenshots/allocation-preview.png` |
| Printed report (sample) | TODO(frank): `docs/screenshots/report-print.png` |
| School list (super-admin dashboard) | TODO(frank): `docs/screenshots/school-list.png` (add if the super-admin dashboard is live) |

---

## Current Features (Phase 2)

### School Staff Dashboard (`/dashboard/`)
- **Authentication:** Email + password, bcrypt, 8-hour HS256 JWT session (`dorm_master_session`)
- **Roles:** `admin`, `dorm_master` (with optional dorm-code scoping), `unassigned`
- **Students:** CRUD, 8-4-4 + CBC class support, bulk CSV/Excel upload wizard, bulk delete, year reassignment
- **Dorms, Cubes & Beds:** Full CRUD, bulk creation, repair tracking, bed categories
  - **Mass Add Dorms:** 1–8 rows saved at once, all-or-nothing (`POST /api/dorms/bulk`)
  - **Mass Add Beds:** 1–10 rows (dorm, cube, count, prefix defaulting to the first 3 letters of the dorm name). Beds alternate lower (odd) / upper (even) by position in the cube; if the cube's total is odd the last bed is `single`; "single only" rows add special beds. All-or-nothing (`POST /api/beds/bulk-multi`)
- **Bed Allocation:** Manual, bulk auto-allocator (stream interleaving, preview-before-commit), Special Bed Assignment for single-bed students
  - **Special-student bed rule (FR-15):** students flagged `requiresSingleBed` may take `single` beds (preferred) or `lower_odd` beds, never `upper_even`; other students never get `single` beds
  - **Mass Un-assign:** tick students or "Unassign all" for the current filters, with a confirm dialog (`POST /api/allocation/bulk-unassign`)
  - **Mass Re-assign:** tick students, pick one target dorm, review proposed beds (lower/upper type kept unless changed per row), then confirm (`POST /api/allocation/bulk-reassign/preview` and `/commit`)
- **Duty Roster:** Dorm Secretaries, Prefects (including **Mass Assign**: 1–10 rows, partial success with per-row results, `POST /api/prefects/bulk`), Cleaning Areas, Cleaning Groups, mass cleaner assignment
- **Unsaved-changes protection:** mass-entry forms warn on refresh/close and block switching dashboard tabs until the rows are saved or discarded (`src/lib/unsaved-changes.ts`)
- **Reports & Export:** 7 report types with print layout and `.xlsx` export
- **Analytics Dashboard:** KPI cards and charts (Recharts)
- **Admin Operations:** Academic years, Promote/Demote/Archive, AuditLog viewer, user management, school profile
- **Password Reset:** Email-based via Resend

### Super-Admin Dashboard (`/super-admin/`)
- **School Management:** Create schools, view stats, onboarding checklist, activate/suspend
- **Session Control:** Force-logout all sessions for a school instantly
- **Subscriptions:** Manually grant or extend module subscriptions per school (super-admin only — no online checkout)
- **Coupon Management:** Create `percent_off`, `fixed_off`, and `free_trial` coupon codes (super-admin only — no redemption flow in the live app)
- **Platform Analytics:** Cross-school KPIs, activity feed, audit log
- **Data Export:** Download a school's student data as CSV

> **Note on subscriptions and coupons:** The database schema, super-admin API (`/api/super-admin/schools/[id]/subscriptions`, `/api/super-admin/coupons`), and super-admin UI pages for subscriptions and coupons are present and functional. However, **no subscription check gates any school-staff route or dashboard page** — the demo school and all schools can use all features regardless of subscription status. No online payment or checkout flow (IntaSend or otherwise) is shipped. See Roadmap below.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Framework | Next.js 14.2 (App Router), React 18, TypeScript 5 |
| Styling | Tailwind CSS 3.4 (navy `#14213D` / amber `#E8A33D` / neutral `#FDFDFC` palette) |
| Charts | Recharts 3.11 |
| Database | TiDB Serverless (MySQL-compatible) |
| ORM | Prisma 5.22 with `tenantDb(schoolId)` scoped proxy |
| Auth | Custom `jose` HS256 JWT + `bcryptjs` (not Auth0) |
| Email | Resend 6.26 (password reset) |
| Validation | Zod 4.6 |
| Spreadsheets | `exceljs` 4.4, `papaparse` 5.7 |
| Testing | Jest 30.5, `ts-jest` 29.4 |
| Hosting | Vercel (`fra1` region) |

---

## Architecture Summary

```
Request
   │
   ├─► Middleware (Edge Runtime)
   │     JWT session check → route to /dashboard, /super-admin, or /login
   │     /api/health passes through without a session
   │
   ├─► /dashboard/* (school staff)
   │     requireTenantContext() → tenantDb(schoolId) → TiDB
   │     All queries automatically scoped to the session's schoolId
   │
   └─► /super-admin/* (platform owner)
         requireSuperAdmin() → unsafeDb → TiDB
         Cross-school reads — no tenant scoping
```

**Multi-tenancy guarantees:**
- `tenantDb(schoolId)` — Prisma proxy injects `schoolId` into every query
- Composite primary keys (`@@id([schoolId, stAdmNo])`) — cross-school relations impossible at DB level
- `schoolId` in JWT — cannot be spoofed; derived from signed session only
- ESLint — `unsafeDb` import blocked in all routes except auth and super-admin

---

## Local Setup

```bash
# 1. Install dependencies
npm install

# 2. Copy env template and fill in values
cp .env.example .env

# 3. Apply database migrations
npx prisma migrate deploy

# 4. Bootstrap the super-admin account (first time only)
ALLOW_WRITE=true \
SUPER_ADMIN_EMAIL="you@example.com" \
SUPER_ADMIN_PASSWORD="yourpassword123" \
npm run bootstrap:super-admin

# 5. (Optional — disposable demo DB only) Seed demo school
ALLOW_SEED=true \
DEMO_ADMIN_PASSWORD="demo-admin-pass" \
DEMO_DORMMASTER_PASSWORD="demo-dm-pass" \
npm run db:seed

# 6. Start dev server
npm run dev
```

---

## Environment Variables

| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | Yes | TiDB/MySQL connection string (no local `sslcert=` paths — use `sslaccept=strict` only) |
| `SESSION_SECRET` | Yes | HS256 JWT signing secret (minimum 32 characters) |
| `APP_BASE_URL` | Yes | Base URL for password reset links (no trailing slash) |
| `RESEND_API_KEY` | For password reset | Resend API key |
| `RESEND_FROM` | For password reset | Verified sender address in Resend |

Seed-only (never in production): `ALLOW_SEED`, `DEMO_ADMIN_PASSWORD`, `DEMO_DORMMASTER_PASSWORD`

Script-only: `ALLOW_WRITE`, `SUPER_ADMIN_EMAIL`, `SUPER_ADMIN_PASSWORD`

---

## Available Scripts

| Script | Purpose |
|---|---|
| `npm run dev` | Start local development server |
| `npm run build` | Production build |
| `npm start` | Run built production server |
| `npm run lint` | ESLint checks |
| `npm test` | Jest tests (no coverage) |
| `npm run test:cov` | Jest with coverage |
| `npm run db:seed` | Seed one generic demo school (requires `ALLOW_SEED=true`) |
| `npm run bootstrap:super-admin` | Create platform super-admin account (requires `ALLOW_WRITE=true`) |
| `npm run db:reset-user-password` | Reset an admin account password (requires `ALLOW_PASSWORD_RESET=true`) |

---

## Testing

```bash
npx tsc --noEmit   # Type check
npm run lint       # ESLint
npm test           # 133 tests across 12 suites (1 suite skipped without TEST_DATABASE_URL)
npm run test:cov   # With coverage
```

**Test suites:**
- `src/lib/__tests__/allocator.spec.ts` — allocation algorithm: stream interleaving, fallback, 3-bed gap, determinism
- `src/lib/__tests__/bulk-validation.spec.ts` — pure row-validation helpers: required fields, CBC/8-4-4 rules, case sensitivity, within-file duplicate gap documented
- `src/lib/__tests__/checkDormScope.test.ts`, `getSessionRole.test.ts`, `requireRole.test.ts`, `roleMapping.test.ts` — auth helpers
- `src/lib/__tests__/reportFrame.test.ts` — report frame utilities
- `src/lib/__tests__/tenantDb.test.ts` — `tenantDb` proxy: `schoolId` injection, isolation violation throw
- `src/lib/__tests__/tenancy.integration.test.ts` — live DB tenant isolation (**requires `TEST_DATABASE_URL`; skipped otherwise**)
- `src/app/api/__tests__/health.e2e-spec.ts` — `GET /api/health`: public access, response shape, env fallbacks, no secrets leaked
- `src/app/api/__tests__/bulk.e2e-spec.ts` — `POST /api/students/bulk`: auth, duplicates, tenant scoping, body `schoolId` ignored
- `src/app/api/__tests__/bulk-delete.e2e-spec.ts` — `DELETE /api/students/bulk-delete`: admin-only, dependent records, beds freed, audit log
- `src/app/api/__tests__/routes.e2e-spec.ts` — allocation, promote/demote/archive, student CRUD, RBAC, audit logging, privacy rules, FR-15 special-student bed rule
- `src/app/api/__tests__/dorms-bulk.e2e-spec.ts`, `beds-bulk-multi.e2e-spec.ts`, `allocation-bulk-unassign.e2e-spec.ts`, `allocation-bulk-reassign.e2e-spec.ts`, `prefects-bulk.e2e-spec.ts` — mass-entry endpoints: auth, limits, dorm scope, per-row errors, transactions, audit logs
- `src/lib/__tests__/bed-plan.test.ts`, `reassign.test.ts`, `unsaved-changes.test.ts`, `bulk-dorms-schema.test.ts`, `bulk-beds-schema.test.ts`, `bulk-unassign-schema.test.ts`, `bulk-prefects-schema.test.ts` — bed category planning, re-assign proposals, unsaved-changes helpers, mass-entry validators

Full results: [docs/TEST_REPORT.md](docs/TEST_REPORT.md)

---

## Project Structure

```
.
├── docs/
│   ├── README.md              ← Docs index — start here
│   ├── TEST_REPORT.md         ← Test results (suites, counts, coverage)
│   ├── phase-1-kbss/          ← Phase 1: single-school KBSS pilot
│   │   ├── README.md
│   │   ├── SYSTEM_DESIGN.md   ← ADR-01 to ADR-05 (architecture decisions)
│   │   ├── kigumo-bendera-dorm-srs.md  ← Original SRS
│   │   ├── kbss-dorm-plan.md  ← Original 10-task build plan
│   │   ├── kbss-cleaning-system-plan.md
│   │   ├── kbss-improvements-plan.md
│   │   ├── kbss-reports-print-plan.md
│   │   ├── academic-years-plan.md
│   │   ├── bed-allocation-revised-plan.md
│   │   └── student-bulk-operations-plan.md
│   └── phase-2-dorm-master/   ← Phase 2: multi-tenant SaaS platform
│       ├── README.md
│       ├── dorm-master-platform-plan.md  ← Full Phase 2 build plan (Tracks A, B, C)
│       ├── ADR.md             ← ADR-06 to ADR-12
│       ├── HISTORY.md
│       ├── MULTI_TENANCY.md
│       └── PITCH.md
├── prisma/
│   ├── schema.prisma          ← 16 models, 8 enums
│   ├── seed.ts                ← Demo school seed (guarded)
│   └── migrations/            ← Versioned migration history
├── scripts/
│   ├── create-super-admin.ts  ← Bootstrap platform owner account
│   └── reset-user-password.ts ← Reset an admin's password
├── public/
│   ├── brand/                 ← Dorm-Master logo assets
│   └── templates/             ← Downloadable upload templates (8-4-4 & CBC)
├── src/
│   ├── app/
│   │   ├── (public)/          ← Public marketing pages
│   │   ├── api/               ← REST route handlers
│   │   │   └── super-admin/   ← Platform owner API (requires super_admin role)
│   │   ├── dashboard/         ← School staff dashboard
│   │   ├── super-admin/       ← Platform owner dashboard
│   │   └── login/, forgot-password/, reset-password/
│   ├── components/            ← Shared UI components
│   ├── config/
│   │   └── brand.ts           ← Dorm-Master platform branding
│   └── lib/
│       ├── db.ts              ← unsafeDb + tenantDb(schoolId) proxy
│       ├── auth.ts            ← requireTenantContext, requireSuperAdmin, forceLogoutAt
│       ├── session.ts         ← JWT session (schoolId in payload)
│       ├── allocator.ts       ← Bulk bed allocation algorithm
│       ├── validators.ts      ← Zod schemas
│       └── students/
│           └── bulk-validation.ts  ← Pure row-validation helpers (testable, no I/O)
├── README.md                  ← You are here
├── DEPLOYMENT.md              ← Vercel + TiDB deployment guide
├── CONTRIBUTIONS.md           ← Attribution and commit history
└── vercel.json
```

---

## Known Limitations

- **Stateless sessions:** 8-hour JWT cookies; role changes take effect on next login (dormScope updates are live from DB on each request)
- **No login throttling:** Failed attempts are logged but no account lockout yet
- **Password reset tokens stored unhashed:** `Users.resetToken` is a plain random hex string
- **Within-file duplicate admission numbers:** the bulk upload route does not detect two rows with the same `stAdmNo` in a single upload — the first is inserted, the second is silently dropped by `createMany({ skipDuplicates: true })`. Documented in [docs/TEST_REPORT.md](docs/TEST_REPORT.md).

---

## Roadmap (not yet shipped)

The following items have partial groundwork in the codebase (database schema, super-admin management UI) but are **not reachable or functional for school-staff users** in the live app:

- **C1** — Module access enforcement (gate API routes behind active subscriptions) — the subscription data model and super-admin management exist, but no tenant route checks subscriptions
- **C2** — Pricing config (Sprout → Campus tiers) — schema and ADRs exist
- **C3** — Coupon redemption flow (school-side) — coupon CRUD exists in super-admin only; no redemption endpoint for schools
- **C4** — Online checkout flow (IntaSend: M-Pesa, card, bank transfer) — **not shipped, no payment env vars**
- **C5** — School billing dashboard (`/dashboard/billing`) — not shipped
- **C6** — Student quota enforcement per subscription tier — not shipped

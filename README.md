<div align="center">
  <img src="public/brand/logo-emblem.svg" alt="Dorm-Master emblem" width="120" height="120" />
  <h1>Dorm-Master</h1>
  <p>Multi-tenant web platform for boarding and dormitory management — built for Kenyan secondary schools.</p>
</div>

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
- **Demo school (seed with `ALLOW_SEED=true` on a disposable DB):**
  - Admin: `demo-admin@example.invalid` (password: `DEMO_ADMIN_PASSWORD`)
  - Dorm Master: `demo-dm@example.invalid` (password: `DEMO_DORMMASTER_PASSWORD`)

> ⚠️ Never run `npm run db:seed` against production data.

---

## Current Features (Phase 2)

### School Staff Dashboard (`/dashboard/`)
- **Authentication:** Email + password, bcrypt, 8-hour HS256 JWT session (`dorm_master_session`)
- **Roles:** `admin`, `dorm_master` (with optional dorm-code scoping), `unassigned`
- **Students:** CRUD, 8-4-4 + CBC class support, bulk CSV/Excel upload wizard, bulk delete, year reassignment
- **Dorms, Cubes & Beds:** Full CRUD, bulk creation, repair tracking, bed categories
- **Bed Allocation:** Manual, bulk auto-allocator (stream interleaving, preview-before-commit), Special Bed Assignment for single-bed students
- **Duty Roster:** Dorm Secretaries, Prefects, Cleaning Areas, Cleaning Groups, mass cleaner assignment
- **Reports & Export:** 7 report types with print layout and `.xlsx` export
- **Analytics Dashboard:** KPI cards and charts (Recharts)
- **Admin Operations:** Academic years, Promote/Demote/Archive, AuditLog viewer, user management, school profile
- **Password Reset:** Email-based via Resend

### Super-Admin Dashboard (`/super-admin/`)
- **School Management:** Create schools, view stats, onboarding checklist, activate/suspend
- **Session Control:** Force-logout all sessions for a school instantly
- **Subscriptions:** Manually grant or extend module subscriptions per school
- **Coupon System:** Create `percent_off`, `fixed_off`, and `free_trial` coupon codes
- **Platform Analytics:** Cross-school KPIs, activity feed, audit log
- **Data Export:** Download a school's student data as CSV

### Billing & Modules (Track C — in progress)
- Two purchasable modules: **Digital Dorm Management** and **Digital Duty Roster Management**
- Five pricing tiers per module based on student headcount: Sprout → Growth → Academy → Campus → Enterprise
- Yearly billing via **IntaSend** (M-Pesa, card, bank transfer)
- 15% bundle discount when both modules are purchased together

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
| Payments | IntaSend (M-Pesa, card, bank) |

---

## Architecture Summary

```
Request
   │
   ├─► Middleware (Edge Runtime)
   │     JWT session check → route to /dashboard, /super-admin, or /login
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
npm test           # 69 tests across 8 suites
```

**Test coverage:**
- Allocation algorithm (`allocator.spec.ts`) — stream interleaving, fallback, 3-bed gap, determinism
- Auth helpers (`requireRole`, `getSessionRole`, `checkDormScope`, `roleMapping`)
- API route authorization, RBAC, audit logging, privacy rules, tenant isolation (`routes.e2e-spec.ts`)
- Report frame utilities (`reportFrame.test.ts`)

---

## Project Structure

```
.
├── docs/
│   ├── README.md              ← Docs index — start here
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
│       └── validators.ts      ← Zod schemas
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
- **Enterprise schools:** 5,001+ student schools require manual quote — no self-serve checkout flow

---

## Roadmap (Track C — in progress)

- **C1** — Module access enforcement (gate API routes behind active subscriptions)
- **C2** — Pricing config (`src/config/pricing.ts` with Sprout → Campus tiers)
- **C3** — Coupon validation and redemption logic
- **C4** — IntaSend checkout flow (create payment link → webhook → activate subscription)
- **C5** — School billing dashboard (`/dashboard/billing`)
- **C6** — Student quota enforcement per subscription tier

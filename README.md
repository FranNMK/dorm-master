<div align="center">
  <img src="public/brand/logo-emblem.svg" alt="Dorm Master emblem" width="120" height="120" />
  <h1>Dorm Master (<code>dorm-master</code>)</h1>
  <p>Web-based boarding and dormitory management system — piloted at <strong>Kigumo Bendera Senior School</strong> to replace a legacy Microsoft Access database.</p>
</div>

---

## Problem Statement

Managing boarding facilities with a standalone desktop MS Access file creates single-device bottlenecks, no concurrent multi-staff access, manual bed allocation conflicts, no audit trail for year-end class promotions/archiving, and no role-based privacy controls for sensitive student accommodation notes. Dorm Master moves those workflows into a browser-accessible, role-guarded web platform backed by a cloud MySQL-compatible database.

---

## Naming History

This project began as **Kigumo Bendera Dorms** (`kbss-dorm-system`) for **Kigumo Bendera Senior School**, which remains the pilot school. It was renamed **Dorm-Master** (`dorm-master`) and evolved to a multi-school architecture where each school is stored in the database (`School` model); see [`docs/HISTORY.md`](docs/HISTORY.md) for the timeline.

---

## SDG Alignment

- **Primary — SDG 4 (Quality Education):** Supports safe, organised school boarding operations and reduces administrative overhead for school staff managing student accommodation across 8-4-4 (`F3`–`F4`) and CBC (`G10`–`G12`) cohorts.
- **Secondary — SDG 10 (Reduced Inequalities):** Provides dedicated special-needs single-bed flagging (`requiresSingleBed`) and privacy-protected accommodation notes (`specialNeedNote`, Admin-only) so students requiring single beds are handled individually rather than routed through random bulk allocation.
- **Secondary — SDG 16 (Peace, Justice and Strong Institutions):** Enforces server-side role-based access control (`admin` vs `dorm_master`), dorm-level scoping (`dormScope`), non-destructive allocation history (`BedsAssignment.endDate`), and immutable `AuditLog` entries for administrative bulk actions.

---

## Live Deployment & Demo Access

- **Live URL:** <!-- TODO(frank): add deployed Vercel production URL -->
- **Demo Schools (seeded only when `ALLOW_SEED=true` on a disposable demo database):**
  - **Demo Alpha High School (Fictional)** (`slug: demo-alpha-high`, `code: DALPHA`):
    - Admin: `demo-alpha-admin@example.invalid` (password from `DEMO_ADMIN_PASSWORD`)
    - Dorm Master (scoped to `DEMO_NORTH`): `demo-alpha-dm@example.invalid` (password from `DEMO_DORMMASTER_PASSWORD`)
  - **Demo Beta Academy (Fictional)** (`slug: demo-beta-academy`, `code: DBETA`):
    - Admin: `demo-beta-admin@example.invalid` (password from `DEMO_ADMIN_PASSWORD`)
    - Dorm Master (scoped to `DEMO_NORTH`): `demo-beta-dm@example.invalid` (password from `DEMO_DORMMASTER_PASSWORD`)

> **Warning:** Demo accounts are strictly for a disposable demo database. Never run `npm run db:seed` against production data. Passwords are supplied via `DEMO_ADMIN_PASSWORD` and `DEMO_DORMMASTER_PASSWORD` environment variables when seeding.

---

## Implemented Features (Verified in Code)

- **Authentication & RBAC:** Email + password login (`POST /api/auth/login`), logout (`POST /api/auth/logout`), password reset via Resend (`POST /api/auth/reset-request`, `POST /api/auth/reset-confirm`), signed HS256 JWT `httpOnly` session cookie (`dorm_master_session`, 8-hour expiry), and three roles (`admin`, `dorm_master`, `unassigned`).
- **Dorm-Scoped Access Control:** `dorm_master` accounts can be restricted to specific `dormCode` values via `Users.dormScope`, enforced server-side on dorm, cube, bed, student, allocation, secretary, analytics, and report endpoints.
- **Brand vs. School Configuration:** Product branding ([`src/config/brand.ts`](src/config/brand.ts)) is separated from active school details ([`src/config/school.ts`](src/config/school.ts)) across page metadata, report print headers/footers, Excel exports, and password reset emails.
- **Student Management:** Create, search, filter (class, stream, academic year, active/archived), and edit students (`F3`, `F4`, `G10`, `G11`, `G12`; optional/required CBC `assessmentNo`); Excel/CSV bulk upload wizard (`BulkUploadModal` using `exceljs` and `papaparse`); bulk delete; bulk academic year reassignment.
- **Dorms, Cubes & Beds:** CRUD plus bulk cube creation (`POST /api/cubes/bulk`) and bulk bed creation (`POST /api/beds/bulk`), cube-dorm consistency validation (FR-11), bed repair tracking (`ok` / `needs_repair`), and bed categories (`lower_odd`, `upper_even`, `single`).
- **Bed Allocation & History:**
  - Manual assign, unassign, and re-assign preserving closed history rows in `BedsAssignment` (`endDate`).
  - Automatic bulk allocator (`src/lib/allocator.ts`) with stream interleaving, `lower_odd` ↔ `upper_even` fallback, 3-bed gap separation check and swap repair within each dorm, and preview-before-commit (`/dashboard/allocation/bulk`).
  - Dedicated Special Bed Assignment workflow (`/dashboard/allocation/special`) for `requiresSingleBed` students and `single` beds, with `specialNeedNote` restricted to `admin` callers.
- **Secretaries, Prefects & Cleaning Management:** Year-scoped `DormSecretary` and `Prefect` roles, school-wide `CleaningArea` records, year-scoped `CleaningGroup` records supervised by active Prefects, and idempotent random mass assignment (`POST /api/cleaner-assignments/mass-assign`) excluding active Prefects and Secretaries.
- **Reports & Excel Export:** 7 reports (`beds-per-class`, `beds-per-dorm`, `unoccupied-beds`, `beds-for-repair`, `dorm-secretaries`, `dorm-cleaners`, `class-lists`) with print layout (school heading + `Powered by Dorm Master` footer) and `.xlsx` export via `exceljs`.
- **Analytics Dashboard:** KPI cards and Recharts visualizations (`Bed Occupancy`, `Beds Per Dorm`, `Students Per Class`) via `GET /api/analytics`.
- **Admin Operations:** Academic year management, previewable bulk Promote / Demote / Archive actions, immutable `AuditLog` viewer, and Staff User management.

---

## Tech Stack

| Layer | Technology | Notes |
|---|---|---|
| Framework | Next.js 14.2.35 (App Router), React 18, TypeScript 5 | Full-stack monolith |
| Styling & Charts | Tailwind CSS 3.4, Recharts 3.11 | Responsive UI & dashboard charts (flat `#14213D` / `#FDFDFC` / `#E8A33D` palette) |
| Database & ORM | TiDB Serverless (MySQL-compatible), Prisma 5.22.0 | Schema in `prisma/schema.prisma` |
| Authentication | Custom session auth (`jose` HS256 JWT + `bcryptjs`) | Not Auth0; replaced earlier Auth0 setup |
| Email | Resend 6.26 | Password reset emails |
| Validation | Zod 4.6 | Schema validation on risky API routes |
| Spreadsheets | `exceljs` 4.4, `papaparse` 5.7 | Report exports & bulk student import |
| Testing | Jest 30.5, `ts-jest` 29.4 | Unit & route-handler tests |
| Hosting | Vercel (`fra1` region in `vercel.json`) | Single deployment for UI + API |

---

## Architecture Summary

The application is a **Next.js 14 App Router monolith**:

- **UI Layer:** Public pages under `src/app/(public)/`, authentication pages (`/login`, `/forgot-password`, `/reset-password`), and staff dashboard pages under `src/app/dashboard/`.
- **API Layer:** REST-style Route Handlers under `src/app/api/*` communicating directly with TiDB Serverless via the tenant-scoped Prisma client (`tenantDb(schoolId)` in `src/lib/db.ts`).
- **Edge/Request Guard:** `src/middleware.ts` verifies the `kbss_session` cookie on `/dashboard/*` and `/api/*` (excluding `/api/auth/*` and static assets), redirecting unauthenticated page requests to `/login` and returning `401` JSON for unauthenticated API calls.

---

## Multi-School Architecture

The architecture supports multiple schools in a single shared database using a `School` tenant root, `schoolId` on all tenant tables, composite natural keys, and `tenantDb(schoolId)` isolation (see [docs/MULTI_TENANCY.md](docs/MULTI_TENANCY.md)).

- **Pilot School Status:** Only the pilot school (**Kigumo Bendera Senior School**) is real; any other schools in `prisma/seed.ts` are strictly fictional demo fixtures.
- **Data-Protection Requirement:** Onboarding a real second school requires completing data-protection steps first (`TODO(frank)` — tenant data-processing agreement, backup/restore isolation, and access-control review).

---

## Local Setup

### Prerequisites

- Node.js 20+
- npm
- A TiDB Serverless (or MySQL 8+) database

### Steps

```bash
# 1. Install dependencies
npm install

# 2. Copy environment template and fill in values
cp .env.example .env.local

# 3. Generate Prisma client
npx prisma generate

# 4. Push schema to your database
npx prisma db push

# 5. (Optional — disposable demo database ONLY) Seed fictional demo data
ALLOW_SEED=true \
DEMO_ADMIN_PASSWORD="replace-with-demo-admin-pass" \
DEMO_DORMMASTER_PASSWORD="replace-with-demo-dm-pass" \
npm run db:seed

# 6. Start development server
npm run dev
```

Open `http://localhost:3000`.

---

## Environment Variables

See [`.env.example`](.env.example) for the runtime variables required by the application (environment variable names are unchanged from the initial release):

| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | Yes | MySQL/TiDB Serverless connection string |
| `SESSION_SECRET` | Yes | Signing secret for `dorm_master_session` JWT (minimum 32 characters) |
| `APP_BASE_URL` | Yes | Base URL used to construct metadata and password reset links (no trailing slash) |
| `RESEND_API_KEY` | For password reset email | Resend API key used by `/api/auth/reset-request` |
| `RESEND_FROM` | For password reset email | Verified sender email address in Resend |

Demo seed-only variables (never set in production): `ALLOW_SEED` (must be `"true"`), `DEMO_ADMIN_PASSWORD`, `DEMO_DORMMASTER_PASSWORD`.

---

## Available Scripts

| Script | Command | Purpose |
|---|---|---|
| `npm run dev` | `next dev` | Start local development server |
| `npm run build` | `next build` | Production build |
| `npm start` | `next start` | Run built production server |
| `npm run lint` | `next lint` | Run ESLint checks |
| `npm test` | `jest --config jest.config.js --no-coverage` | Run Jest unit and route-handler tests |
| `npm run test:cov` | `jest --config jest.config.js --coverage` | Run Jest with coverage report |
| `npm run test:watch` | `jest --config jest.config.js --watch` | Run Jest in watch mode |
| `npm run db:seed` | Compiles and runs `prisma/seed.ts` | Idempotent demo seed (requires `ALLOW_SEED=true`) |

---

## Testing

Tests use Jest (`jest.config.js`) with `ts-jest`:

- **Unit tests:** `src/lib/__tests__/*.test.ts` (`checkDormScope`, `getSessionRole`, `requireRole`, `roleMapping`) and `src/lib/__tests__/allocator.spec.ts` (allocator interleaving, fallback, 3-bed gap rule, `requiresSingleBed` exclusion, unplaced reporting, determinism, cross-dorm independence).
- **Route-handler tests:** `src/app/api/__tests__/routes.e2e-spec.ts` (imports Next.js route handlers directly with mocked `@/lib/db` and `@/lib/session` to verify 401/403 RBAC, preview read-only behavior, occupied-bed rejection, `AuditLog` writes, `specialNeedNote` omission for `dorm_master`, `dormScope` enforcement, Zod 400 validation, and safe 500 handling).

Run all checks locally:

```bash
npx tsc --noEmit
npm run lint
npm test
```

Latest verified run in this repo: **6 test suites passed, 54 tests passed**.

---

## Screenshots

<!-- TODO(frank): capture and embed screenshots using fictional demo data only (never real student records):
- Public landing page & login screen
- Analytics dashboard
- Bulk bed allocation preview & Special Bed Assignment screen
- Reports & Excel export view
-->

---

## Project Structure

```text
.
├── .github/workflows/ci.yml   # GitHub Actions CI (Node 20)
├── docs/                      # System design, history, pitch, and historical SRS/plans
├── prisma/
│   ├── schema.prisma          # Database schema (13 models, 7 enums)
│   └── seed.ts                # Guarded idempotent demo seed script
├── public/
│   ├── brand/                 # Dorm Master emblem, mark, mono, apple-touch, and OG assets
│   └── templates/             # Downloadable 8-4-4 and CBC upload templates
├── scripts/                   # Template generation script
├── src/
│   ├── app/
│   │   ├── (public)/          # Public pages (/, /about, /contact) & school images
│   │   ├── api/               # Next.js Route Handlers (API endpoints)
│   │   ├── dashboard/         # Authenticated staff dashboard pages
│   │   ├── login/, forgot-password/, reset-password/
│   │   └── layout.tsx, globals.css, icon.svg, favicon.ico
│   ├── components/            # Shared UI, layout, report, and student components
│   ├── config/                # brand.ts (Dorm Master) & school.ts (pilot school)
│   ├── lib/                   # allocator, auth, session, db, logger, validators, api-handler
│   └── middleware.ts          # Route protection middleware
├── jest.config.js
├── next.config.mjs
└── vercel.json                # Region config (fra1)
```

---

## Known Limitations

- **Single-school deployment:** School identity is currently read from `src/config/school.ts`; multi-school tenancy is not yet implemented.
- **Stateless sessions:** `dorm_master_session` is an 8-hour HS256 JWT cookie (upgraded from `kbss_session`, which invalidates pre-rebrand sessions once); there are no refresh tokens or server-side token revocation lists (logging out clears the cookie on the client, and role/scope changes take effect on `dormScope` DB lookups immediately while role claims update on next login).
- **Schema sync via `db push`:** The project uses `prisma db push` against TiDB Serverless rather than versioned `prisma migrate` SQL history.
- **No login throttling / account lockout:** Failed login attempts are logged via `src/lib/logger.ts`, but rate-limiting and account lockout (`failedAttempts` / `lockedUntil`) are not yet implemented.
- **Password reset token storage:** `Users.resetToken` is stored as a random hex token on the user row rather than a one-way hash.

---

## Roadmap

- **Multi-school support:** Replace static `src/config/school.ts` with a database-backed `School` model and tenant-scoped queries.
- **Login throttling & lockout:** Add login attempt throttling and temporary account lockout (15-minute cooldown after 5 failed attempts).
- **Hashed reset tokens:** Hash password reset tokens before storing in `Users.resetToken`.
- **Database migrations:** Adopt Prisma migration history (`prisma migrate`) once schema stabilizes for production upgrades.
- **Test coverage:** Expand route-handler test coverage to cleaning-group mass assignment and secretary endpoints.

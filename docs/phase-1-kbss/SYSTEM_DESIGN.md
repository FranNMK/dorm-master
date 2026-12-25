# System Design — Dorm Master (`dorm-master`)

This document explains the architectural, database, authentication, algorithmic, and security decisions behind **Dorm Master** (originally **Kigumo Bendera Dorms** / `kbss-dorm-system`, piloted at **Kigumo Bendera Senior School**) as implemented in the repository.

---

## 1. Architecture Decision Records (ADRs)

### ADR-01: Next.js 14 Full-Stack Monolith vs. Separate NestJS Backend

- **Why:** The school has zero software licensing budget and relies on free-tier hosting. Managing two separate deployments (e.g. a standalone NestJS API + a Next.js frontend) adds deployment coordination, CORS configuration, cold-start overhead across two services, and extra maintenance.
- **What:** A unified **Next.js 14 App Router** application where UI pages (`src/app/(public)`, `src/app/dashboard/*`) and API Route Handlers (`src/app/api/*`) live in one codebase and deploy as a single Vercel project.
- **Where:** `src/app/api/*` (API handlers), `src/app/dashboard/*` (staff UI), `src/middleware.ts` (request guard), `src/lib/*` (shared business logic, auth, validation, Prisma client).
- **How:** Route Handlers validate inputs with Zod (`src/lib/validators.ts`), wrap execution with `withErrorHandler` (`src/lib/api-handler.ts`), enforce RBAC/scope via `src/lib/auth.ts`, and query the database via the Prisma singleton (`src/lib/db.ts`).

### ADR-02: TiDB Serverless (MySQL-Compatible) vs. PostgreSQL

- **Why:** A serverless MySQL-compatible database gives zero-cost free-tier scaling with standard relational foreign keys, unique constraints, and TLS connectivity from serverless Node.js functions.
- **What:** Prisma 5 (`provider = "mysql"`) connected to TiDB Serverless (`eu-central-1`), co-located near Vercel `fra1` (`vercel.json`).
- **Where:** `prisma/schema.prisma`, `src/lib/db.ts`, `vercel.json`.
- **How & Trade-offs:** TiDB Serverless imposes a 5-second interactive transaction timeout (`P2028`). Therefore, multi-step bulk writes (`archive`, `bulk-delete`, `promote`, `demote`, `allocation/bulk/commit`, `students/bulk`, `cleaner-assignments/mass-assign`) read prerequisites first and execute atomic writes using **Prisma batch transactions** (`prisma.$transaction(Prisma.PrismaPromise<unknown>[])`) rather than long interactive callbacks.

### ADR-03: Custom Session Auth (`jose` + `bcryptjs` + Resend) vs. Auth0

- **Why:** Auth0 (`@auth0/nextjs-auth0` v4) was initially integrated in commit `9b6e973`, but later replaced in commit `57cbbf5`. External OAuth/Auth0 adds third-party tenant setup friction for school staff accounts, increases middleware bundle size (`~96.8 kB` down to `~34.7 kB`), and requires managing external claims (`app_metadata.role`) synced into the local `Users` table.
- **What:** Self-contained email + password authentication backed directly by the `Users` table in TiDB.
- **Where:** `src/lib/session.ts`, `src/lib/auth.ts`, `src/middleware.ts`, `src/app/api/auth/*`, `src/app/(login|forgot-password|reset-password)/page.tsx`.
- **How:** Passwords are hashed with `bcryptjs` (cost 12). Login (`POST /api/auth/login`) issues a signed HS256 JWT stored in an `httpOnly`, `sameSite=lax` cookie (`dorm_master_session`, 8-hour TTL) using `jose`. Password resets use 32-byte random hex tokens (`resetToken`, 1-hour `resetExpiry`) emailed via Resend.

### ADR-04: Rebrand to `dorm-master` and Brand-vs-School Configuration Separation

- **Why:** The boarding, bed-allocation, and duty-management workflows apply to any boarding secondary school, and the primary day-to-day users are dorm masters. Separating product branding from school identity prepares the codebase for future multi-school support without prematurely introducing multi-tenancy or database migrations before the pilot deployment stabilizes.
- **What:** Rebranded the product slug to `dorm-master` (`Dorm Master`) and introduced [`src/config/brand.ts`](../src/config/brand.ts) alongside [`src/config/school.ts`](../src/config/school.ts) (`SchoolConfig` + `getSchoolConfig()`), keeping **Kigumo Bendera Senior School** as the active pilot school.
- **Where:** `src/config/brand.ts`, `src/config/school.ts`, `src/app/layout.tsx`, `src/app/(public)/*`, `src/app/login/page.tsx`, `src/components/layout/DashboardLayoutClient.tsx`, `src/components/reports/ReportShell.tsx`, `src/app/api/reports/[report]/export/route.ts`, `src/app/api/auth/reset-request/route.ts`, `src/lib/session.ts`, `src/lib/logger.ts`.
- **How & Trade-offs:** Report/print headers and Excel headings read the active school from `getSchoolConfig()`, while footers, page metadata, emails, and workbook creators read from `brandConfig`. Replacing the static `schoolConfig` object with a database-backed `School` lookup later will require minimal refactoring at call sites. Renaming the session cookie from `kbss_session` to `dorm_master_session` invalidates existing browser sessions once on upgrade. Database names, environment variable names, and school asset tags were intentionally left unchanged to avoid breaking live infrastructure.

### ADR-05: Shared-Database Multi-Tenancy (`schoolId` + `tenantDb(schoolId)`)

- **Why:** Dorm-Master is designed to support multiple schools while keeping operational overhead and free-tier database costs low (one TiDB/MySQL database and one schema).
- **What:** Every tenant table includes `schoolId` (nullable only on `Users` for a future super-admin role). Natural keys (`Student`, `Dorm`, `Bed`) and unique constraints are composite with `schoolId`, and all foreign keys between tenant tables are composite so cross-school relations are impossible at the database level.
- **Where:** `prisma/schema.prisma`, `src/lib/db.ts` (`unsafeDb`, `tenantDb(schoolId)`), `src/lib/session.ts` (`schoolId` JWT claim), `src/lib/auth.ts` (`getTenantContext`, `requireTenantContext`), `.eslintrc.json` (`no-restricted-imports`), `src/lib/school.ts` (`getCurrentSchool`).
- **How:** Application routes and server components derive `schoolId` exclusively from the authenticated session via `requireTenantContext()` / `getTenantContext()` and query through `tenantDb(ctx.schoolId)`, which injects `where.schoolId`, enforces `data.schoolId`, strips client-supplied `schoolId` on updates, and disables raw SQL. ESLint blocks `unsafeDb` outside the three pre-session auth routes (`login`, `reset-request`, `reset-confirm`). See [docs/MULTI_TENANCY.md](./MULTI_TENANCY.md).

---

## 2. Data Model Summary

Defined in `prisma/schema.prisma` (14 models, 8 enums):

- **`School`**: Tenant root (`id`, `name`, unique `slug`, unique `code`, nullable `motto`/`address`/`phone`/`email`, `status` active/suspended).

- **`AcademicYear`**: Shared reference table (`isCurrent` flag) scoping students, bed assignments, secretaries, prefects, and cleaning assignments.
- **`Student`**: Core student record (`stAdmNo` PK, `cClass`, `stream`, optional `assessmentNo` for CBC, `status` active/archived, `requiresSingleBed`, Admin-only `specialNeedNote`). Bed assignment is never duplicated on `Student`.
- **`Dorm` → `Cube` → `Bed`**: Physical hierarchy. `Bed` has `bedCategory` (`lower_odd`, `upper_even`, `single`), `bedStatus` (`ok`, `needs_repair`), and derived `isOccupied`. API routes validate FR-11 (a bed's `cubeId` must belong to the same `dormCode`).
- **`BedsAssignment`**: Allocation history (`startDate`, nullable `endDate`). Closing an allocation sets `endDate` and frees the bed; history is preserved.
- **`DormSecretary` & `Prefect`**: Year-scoped leadership roles referencing `Student.stAdmNo`.
- **`CleaningArea` → `CleaningGroup` → `CleanerAssignment`**: School-wide areas, year-scoped groups supervised by an active `Prefect`, and 1-duty-per-year `CleanerAssignment` rows.
- **`AuditLog`**: Immutable log for destructive and bulk operations (`archive`, `promote`, `promote_graduate`, `demote`, `bulk_delete`, `bulk_upload`, `bulk_reassign_year`, `bulk_allocate`, `special_assign`, `user_create`, `role_change`).
- **`User`**: Staff accounts (`admin`, `dorm_master`, `unassigned`) with JSON `dormScope`.

```mermaid
erDiagram
    School ||--o{ AcademicYear : owns
    School ||--o{ Student : owns
    School ||--o{ Dorm : owns
    School ||--o{ AuditLog : owns
    School ||--o{ User : employs

    AcademicYear ||--o{ Student : scopes
    AcademicYear ||--o{ BedsAssignment : scopes
    AcademicYear ||--o{ DormSecretary : scopes
    AcademicYear ||--o{ Prefect : scopes
    AcademicYear ||--o{ CleaningGroup : scopes
    AcademicYear ||--o{ CleanerAssignment : scopes

    Dorm ||--o{ Cube : contains
    Dorm ||--o{ Bed : houses
    Dorm ||--o{ DormSecretary : has
    Cube ||--o{ Bed : groups

    Student ||--o{ BedsAssignment : assigned
    Bed ||--o{ BedsAssignment : occupied_by

    Student ||--o{ DormSecretary : serves_as
    Student ||--o{ Prefect : serves_as
    Student ||--o{ CleaningGroup : supervises
    Student ||--o{ CleanerAssignment : performs

    CleaningArea ||--o{ CleaningGroup : contains
    CleaningGroup ||--o{ CleanerAssignment : assigns

    User {
        int id PK
        int schoolId FK
        string email UK
        string role
        json dormScope
    }
    AuditLog {
        int id PK
        int schoolId FK
        string userId
        string action
        string targetTable
        int rowCount
    }
```

---

## 3. Bulk Bed Allocation Algorithm (`src/lib/allocator.ts`)

1. **Exclusion of Special-Needs Students & Single Beds (FR-15):** Students with `requiresSingleBed = true` and beds with `bedCategory = single` are excluded from `runAllocator` and handled manually via `/dashboard/allocation/special`. In manual assignment, flagged students may take `single` (preferred) or `lower_odd` beds, never `upper_even`; non-flagged students never take `single` (`isBedCategoryAllowed()` in `src/lib/allocator.ts`).
2. **Stream Interleaving:** Eligible students are grouped by `stream`, shuffled within each stream with a Mulberry32 PRNG (`seed`), and interleaved round-robin across streams so consecutive assignments cycle through streams.
3. **Cascading Category Fallback (FR-16):** Students are first placed in vacant `ok` beds matching `primaryCategory` (`lower_odd` or `upper_even`). If the primary pool empties, remaining students cascade to the opposite bunk category (`lower_odd` ↔ `upper_even`) within the selected dorms only (`isFallback = true`). `single` beds are never used as fallback. Any remaining students are returned in `unplaced` (`no_vacant_beds`).
4. **3-Bed Gap Rule & Repair Pass (FR-17):** Within each dorm (`dormCode`), any two placed students of the same `stream` whose trailing bed numbers (`bedSuffix(bedNo)`) are `< 3` apart trigger a repair search. The pass swaps one student's bed with another student of a different stream in the same dorm if the swap resolves the conflict without introducing a new violation. Unresolvable pairs are returned in `flaggedStreamViolations` for manual review. There is **no** cross-dorm constraint.
5. **Preview Before Commit (FR-18):** `POST /api/allocation/bulk/preview` runs purely in memory and writes nothing. Staff can re-roll with a new seed or swap rows in the UI before calling `POST /api/allocation/bulk/commit`, which re-checks every bed/student for concurrent conflicts and commits valid assignments + `AuditLog` in a single batch `$transaction`.

---

## 4. Security Model

- **Transport & Cookie Security:** `dorm_master_session` is `httpOnly`, `sameSite=lax`, and `secure` in production, signed with `SESSION_SECRET` (validated to be >= 32 chars in `src/lib/session.ts`).
- **Middleware Gate (`src/middleware.ts`):** Protects `/dashboard/*` (redirects to `/login`) and `/api/*` excluding `/api/auth/*` (returns `401` JSON).
- **Server-Side RBAC (`src/lib/auth.ts`):** Every route calls `requireRole([...])`. Admin-only endpoints (`promote`, `demote`, `archive`, `audit`, `users`, `bulk-delete`, `bulk-reassign-year`, `dorm`/`academic-year` mutations) reject `dorm_master` and `unassigned` callers with `403`.
- **Server-Side Dorm Scope (`getSessionDormScope`):** `dorm_master` callers are restricted to `Users.dormScope` (`string[]`) across dorms, cubes, beds, allocations, secretaries, analytics, reports, and assigned students; empty or null `dormScope` grants access to zero dorms.
- **Privacy (FR-15):** `Student.specialNeedNote` is selected and writable only when `role === UserRole.admin`; `dorm_master` responses omit the field across student CRUD and `class-lists` reports.
- **Validation & Error Hygiene:** Risky endpoints validate JSON bodies with Zod (`src/lib/validators.ts`) and wrap handlers with `withErrorHandler` (`src/lib/api-handler.ts`), returning clean JSON errors without stack traces.

---

## 5. System Limitations

- No refresh tokens or server-side JWT revocation list (8-hour stateless session).
- No brute-force login throttling or account lockout yet (failed logins are logged to stdout JSON).
- Schema changes rely on `prisma db push` rather than generated migration history.
- Password reset tokens are stored directly on `Users.resetToken` rather than hashed.

> **Historical document:** This file describes the original Auth0-based plan; see [`docs/SYSTEM_DESIGN.md` (ADR-03)](SYSTEM_DESIGN.md#adr-03-custom-session-auth-jose--bcryptjs--resend-vs-auth0) for the current custom session auth design.

# Kigumo Bendera Dorms — Implementation Plan

**Source of truth:** `kigumo-bendera-dorm-srs.md`
**Repo name:** `kigumo-bendera-dorms`
**Stack:** Next.js 14 (App Router) · TypeScript · Tailwind CSS · Prisma · TiDB Serverless (MySQL) · Auth0 (`@auth0/nextjs-auth0` v3) · Vercel

---

## Overview

Rebuild the legacy MS Access dorm management system used at Kigumo Bendera Senior School as a
modern web application. The app is staff-only (no student self-service), has two roles (Admin,
Dorm Master), and must be functionally equivalent to the legacy Access switchboard at parity v1.

The build is split into 10 sequential sub-tasks. Each sub-task is self-contained: it can be
reviewed, tested, and approved before the next begins. Every sub-task ends with a note section
for the implementer to record any SRS deviations discovered.

**Design rules (non-negotiable):**
- Flat colors only — no gradients anywhere
- Three colors: Primary `#14213D` (navy), Neutral `#FDFDFC` (base/bg), Accent `#E8A33D` (amber)
- Tints/shades of those three for hover/disabled — never a new hue
- Single sans-serif font family (Inter or system-ui), 2–3 weights max
- Mobile-responsive at 375 px / 768 px / 1280 px+
- Tables degrade to stacked card layout on mobile — no horizontal-scroll-only tables
- No shadows, glassmorphism, or decorative flourishes

---

## Sub-Task 1 — Project Scaffold

**Status:** [x] done

### Intent
Bootstrap the Next.js project, configure Prisma with TiDB Serverless, deploy to Vercel, and
verify the pipeline works end-to-end before any feature work begins.

### Expected Outcomes
- `next dev` runs locally with no errors
- `prisma migrate dev` applies the initial schema to TiDB Serverless
- Vercel deployment succeeds on push to `main`
- `/` renders a placeholder home page (to be replaced in Sub-Task 3)

### Todo List
1. `npx create-next-app@latest` with TypeScript, Tailwind, App Router
2. `npm install prisma @prisma/client`
3. Configure `datasource db` in `prisma/schema.prisma` for MySQL (TiDB)
4. Add all models from SRS §6 to the schema (no data yet — schema only)
5. `npx prisma migrate dev --name init`
6. Push to GitHub; confirm Vercel CI passes
7. Add `DATABASE_URL` to Vercel environment variables (production + preview)

### Relevant Context
- TiDB Serverless connection string uses `mysql://` protocol with `?ssl-mode=require`
- Use `@db.VarChar(N)` on string fields where a max length is meaningful

### Deviations from SRS
_Record any deviations here after implementation._

---

## Sub-Task 2 — Auth0 Integration + Role-Based Route Protection

**Status:** [x] done

### Intent
Implement authentication (Auth0) and the two-role authorization model (Admin / Dorm Master).
No feature pages yet — just login/logout, session management, and the route guards that all
subsequent sub-tasks will rely on.

### Expected Outcomes
- `/login` redirects to Auth0 Universal Login; callback lands at `/dashboard`
- Unauthenticated requests to any `/dashboard/**` or `/api/**` route return 401/redirect
- `getSession()` returns the user's role from `app_metadata.role` custom claim
- `requireRole([admin])` helper returns a 403 response if the caller lacks the required role
- A first-login "no role" state is handled: user sees a "pending access" message rather than
  a broken dashboard
- `dormScope` is read from `app_metadata.dormScope` and attached to the session

### Todo List
1. `npm install @auth0/nextjs-auth0`
2. Configure Auth0 application (SPA + API); set callback/logout URLs for `localhost` and Vercel
3. Add Auth0 env vars: `AUTH0_SECRET`, `AUTH0_BASE_URL`, `AUTH0_ISSUER_BASE_URL`,
   `AUTH0_CLIENT_ID`, `AUTH0_CLIENT_SECRET`
4. Create `src/app/api/auth/[auth0]/route.ts` — Auth0 SDK handler
5. Create `src/middleware.ts` — protect all `/dashboard/**` and `/api/**` paths
6. Create `src/lib/auth.ts`:
   - `getSession()` — returns `{ userId, role, dormScope }` or null
   - `requireRole(roles[])` — returns a 403 `NextResponse` if role check fails, else null
7. Create `/login` page (redirect-only) and `/dashboard` landing page (role-aware greeting)
8. Seed one Admin user via Auth0 dashboard (`app_metadata: { role: "admin" }`)

### Relevant Context
- SRS §4.1 (FR-1 through FR-4)
- Custom claims must be namespaced in Auth0 rules/actions (e.g. `https://kbss/role`)
- `dormScope` is a JSON array of `dormCode` strings; null means no restriction

### Deviations from SRS
_Record any deviations here after implementation._

---

## Sub-Task 3 — Homepage with Carousel

**Status:** [x] done

### Intent
Replace the placeholder `/` with the public-facing homepage. This is the only public page;
everything else is behind Auth0. The homepage doubles as the product landing page for the
portfolio aspect of this project.

### Expected Outcomes
- `/` renders a hero section + image carousel + brief "About the system" blurb
- "Login" button in the nav links to `/login`
- Page is fully responsive (375 / 768 / 1280 px)
- No JavaScript required to view the page (carousel can be CSS-only or minimal JS)
- Lighthouse performance score ≥ 90 on mobile

### Todo List
1. Create `src/app/(public)/page.tsx` — hero + carousel + about section
2. Create `src/components/public/PublicNav.tsx` — minimal nav with Login button
3. Source 3–5 school/dorm placeholder images (or use solid-color placeholders)
4. Implement carousel: CSS scroll-snap or a tiny React state toggle — no external carousel lib
5. Add `src/app/(public)/layout.tsx` — public layout (no dashboard nav)
6. Verify the `/login` route redirects correctly to Auth0

### Relevant Context
- Design rules: navy / amber / neutral, flat colors, no gradients
- The carousel is decorative — don't over-engineer it

### Deviations from SRS
_Record any deviations here after implementation._

---

## Sub-Task 4 — Students Module (CRUD + Search)

**Status:** [x] done

### Intent
Implement the core student data-entry and search screens. Students are the central entity —
every other module (allocation, secretaries, cleaners, promote/demote) references them.

### Expected Outcomes
- `GET /api/students` — list with filters: `class`, `stream`, `yearId`, `status`, `search`
  (name or admNo prefix); paginated
- `POST /api/students` — create new student; validates required fields
- `PATCH /api/students/[admNo]` — edit student; prevents changing `stAdmNo`
- `/dashboard/students` — table of active students; search/filter bar; "New Student" button;
  "Edit" action per row
- On mobile: stacked card list instead of table
- Admin sees archived students toggle; Dorm Master sees only active by default

### Todo List
1. Add `GET /api/students` with pagination and filters
2. Add `POST /api/students` with validation
3. Add `PATCH /api/students/[admNo]` — update mutable fields only
4. Create `src/app/dashboard/students/page.tsx` — student list with search/filter
5. Create `src/components/students/StudentForm.tsx` — shared create/edit form component
6. Wire "New Student" button to a modal or slide-in panel using `StudentForm`
7. Wire "Edit" row action to `StudentForm` pre-populated with existing values
8. Protect all routes: both roles can create/edit; Admin-only for archive

### Relevant Context
- SRS §4.2 (FR-5, FR-6, FR-7)
- `cClass` values: `F3 | F4 | G10 | G11 | G12`
- `stream` values: `S | N | L | B | V` (senior) or `10M | 10B | 10N | 10S | 10L` (Grade 10)
- `assessmentNo` is nullable — only for G10/G11/G12

### Deviations from SRS
_Record any deviations here after implementation._

---

## Sub-Task 5 — Dorms / Cubes / Beds Modules

**Status:** [x] done

### Intent
Implement the three physical-infrastructure modules. These are prerequisite to bed allocation.

### Expected Outcomes
- Full CRUD for `Dorms`, `Cubes`, `Beds` via API routes and dashboard pages
- Bed creation enforces FR-11: cube must belong to the same dorm as the bed
- Beds table shows `bedCategory` (Lower/Odd, Upper/Even, Single), `bedStatus`, `isOccupied`
- Dorm Master's view is scoped to their assigned dorms (`dormScope` check)

### Todo List
1. `GET/POST /api/dorms` + `PATCH /api/dorms/[code]`
2. `GET/POST /api/cubes` + `PATCH /api/cubes/[id]`
3. `GET/POST /api/beds` + `PATCH /api/beds/[bedNo]`
4. FR-11 enforcement in `POST /api/beds`: verify `cubeId` belongs to same `dormCode`
5. Create dashboard pages: `/dashboard/dorms`, `/dashboard/cubes`, `/dashboard/beds`
6. `dormScope` filter applied to dorm/bed queries for Dorm Master role

### Relevant Context
- SRS §4.3 (FR-8 through FR-11)
- `Bed.isOccupied` is managed by the allocation module — do NOT allow direct user editing
- `bedCategory` column added in Sub-Task B of `bed-allocation-revised-plan.md`

### Deviations from SRS
_Record any deviations here after implementation._

---

## Sub-Task 6 — Bed Allocation Module

**Status:** [x] done (FR-12 / FR-13 — manual assign and unassign only)

> **FR-14 through FR-18 (bulk allocation, special-needs assignment, stream separation,
> category fallback, preview-before-commit) are tracked separately.**
> See: `docs/bed-allocation-revised-plan.md`

### Intent
Implement the core operational workflow: assigning a student to a bed, and
un-assigning / re-assigning. This module creates `BedsAssignment` records and
is the primary day-to-day tool for dorm masters.

### Expected Outcomes
- `/dashboard/allocation` — shows current active allocations as a table/card list
- "Assign" action: select student (autocomplete by name/adm no) and vacant bed
  (dropdown filtered by dorm); submits `POST /api/allocation`
- API rejects assigning a student to an already-occupied bed (FR-12)
- "Un-assign" sets `EndDate = today` on the current open allocation record;
  does NOT delete (FR-13)
- "Re-assign" is: un-assign current bed, then assign to a new bed in the same
  form flow
- Filter allocations by dorm, class, year

### Todo List
1. [x] Create `POST /api/allocation` — assigns student to bed
2. [x] Create `PATCH /api/allocation/[id]/unassign` — closes the allocation
3. [x] Create `GET /api/allocation` — list active allocations with join to Students, Beds, Dorms
4. [x] Create `src/app/dashboard/allocation/page.tsx` + components

### Relevant Context
- SRS §4.4 (FR-12, FR-13) — revised spec now at §4.4 Bed allocation (revised)
- Re-assignment is a two-step operation: close current → open new; implemented as a
  single form flow using two API calls in a transaction

### Deviations from SRS
- The revised SRS §4.4 (FR-14–FR-18) adds bulk allocation, special-needs flow, stream
  separation, category fallback, and preview-before-commit. These are new features tracked
  in `docs/bed-allocation-revised-plan.md`, not deviations from the original implementation.

---

## Sub-Task 7 — Reports (View + Print + Export)

**Status:** [ ] pending

### Intent
Implement all seven reports from SRS §4.6 as filterable on-screen tables with
Print and Export-to-Excel actions.

### Expected Outcomes
- Seven report pages under `/dashboard/reports/`:
  1. `beds-per-class` — beds allocation grouped by class
  2. `beds-per-dorm` — beds allocation grouped by dorm
  3. `unoccupied-beds` — beds where `IsOccupied = false`
  4. `beds-for-repair` — beds where `BedStatus = needs_repair`
  5. `dorm-secretaries` — current `DormSecretaries` with student names
  6. `dorm-cleaners` — current `DormCleaners` with student names
  7. `class-lists` — students grouped by class and stream
- Each report has a filter bar (year, dorm, class as applicable)
- "Print" button triggers `window.print()` with a print stylesheet that hides nav
  and buttons, shows only the table
- "Export to Excel" calls a `/api/reports/[report]/export` route that streams an
  `.xlsx` file via `exceljs`
- Print stylesheet added to the root layout (hidden in screen media, visible in
  print media)

### Todo List
1. `npm install exceljs`
2. Create `src/app/api/reports/[report]/route.ts` — parametric JSON data endpoint
   for each of the 7 reports
3. Create `src/app/api/reports/[report]/export/route.ts` — streams `.xlsx` using
   `exceljs`; headers include school name, report title, date; data rows match the
   on-screen columns
4. Create `src/app/dashboard/reports/layout.tsx` — shared filter bar + Print/Export
   buttons
5. Create one page per report; each is a client component that fetches from the JSON
   endpoint and renders a table (or stacked cards on mobile)
6. Add `src/styles/print.css` (or Tailwind print: variants) — hide `nav`, `aside`,
   `.no-print` elements; ensure tables print at full width with borders

### Relevant Context
- SRS §4.6 (FR-21, FR-22)
- Excel export format should match the legacy `.xls` sample files (school name in
  header row, column names, data rows, no extra formatting)
- `exceljs` runs on the Node.js side (API route) — never import it in a client component

### Deviations from SRS
_Record any deviations here after implementation._

---

## Sub-Task 8 — Dorm Secretaries & Dorm Cleaners Modules

**Status:** [ ] pending

### Intent
Implement the two role-assignment modules. These fix the legacy design flaw where
secretaries/cleaners were stored as duplicate person records rather than FK references
to existing students.

### Expected Outcomes
- `/dashboard/secretaries` and `/dashboard/cleaners` — list current assignees
- "Assign" form: select an existing student (autocomplete), select dorm, select year;
  enforces one active secretary and one active cleaner per student per year (FR-20)
- "Remove" sets an `EndDate` equivalent (or a soft-delete flag) — does not delete the row
- API routes protected by `requireRole`

### Todo List
1. Create `GET/POST /api/secretaries`, `PATCH /api/secretaries/[id]`
2. Create `GET/POST /api/cleaners`, `PATCH /api/cleaners/[id]`
3. In `POST /api/secretaries`: enforce uniqueness — one active secretary per dorm per year
4. In `POST /api/cleaners`: enforce uniqueness — one active cleaner per dorm per year
5. Create dashboard pages and components following the established pattern
6. Student autocomplete shows only active students not already holding the same role
   in the same year

### Relevant Context
- SRS §4.5 (FR-19, FR-20)
- FK into `Students.stAdmNo` — never duplicate the person record
- `DormSecretaries.Role` field distinguishes secretary type if needed

### Deviations from SRS
_Record any deviations here after implementation._

---

## Sub-Task 9 — Promote / Demote / Archive (Admin-Only)

**Status:** [x] done

### Intent
Implement the three bulk student-lifecycle operations. All three are Admin-only, all three
require a preview confirmation step, and all three write to `AuditLog`.

### Expected Outcomes
- `/dashboard/admin/promote` — select cohort, preview affected count, confirm
- `/dashboard/admin/demote` — same pattern
- `/dashboard/admin/archive` — same pattern; archived students disappear from active lists
- Every action writes `AuditLog` row: userId, action, targetTable, rowCount, timestamp
- Archived students' `BedsAssignment` history is preserved — not cascade-deleted

### Todo List
1. `POST /api/admin/promote` — bulk update `cClass` for cohort; write AuditLog
2. `POST /api/admin/demote` — same, reverse direction
3. `POST /api/admin/archive` — set `status = archived`, `archivedAt = now()`; close any
   open `BedsAssignment` (set `endDate = today`); write AuditLog
4. `GET /api/admin/audit` — list AuditLog entries (admin only, paginated)
5. Create dashboard pages with preview step for each action
6. `GET /api/admin/users` + `PATCH /api/admin/users/[id]` — user role management

### Relevant Context
- SRS §4.7 (FR-23 through FR-26)
- Promote/Demote must validate that the target `cClass` exists in the enum before updating
- Archive must not hard-delete — only soft-delete

### Deviations from SRS
_Record any deviations here after implementation._

---

## Sub-Task 10 — Polish Pass

**Status:** [ ] pending

### Intent
Final quality pass: fix any rough edges in UX, ensure all pages are mobile-responsive,
add empty states, loading states, and error states throughout, and verify all role-based
access controls are working correctly end-to-end.

### Expected Outcomes
- Every list page has an empty state (no data illustration + prompt to add first record)
- Every form shows field-level validation errors inline
- Loading spinners on async actions (form submits, table fetches)
- No broken Dorm Master / Admin permission leaks found by manual testing
- All pages render correctly at 375px, 768px, 1280px
- `npm run build` passes with no TypeScript errors

### Todo List
1. Add `EmptyState` component and wire into all list pages
2. Add loading skeleton to all tables
3. Audit every API route for missing `requireRole` guards
4. Run `npm run build` and fix all type errors
5. Manual test with a Dorm Master account (scoped to one dorm) — verify no data leaks
6. Manual test report pages — print and Excel export for each of the 7 reports

### Relevant Context
- Design rules: flat colors, navy/amber/neutral
- Mobile breakpoints: 375px / 768px / 1280px+
- All destructive actions should have a confirmation dialog

### Deviations from SRS
_Record any deviations here after implementation._

---

## Resolved Decisions (formerly Open Questions from SRS §8)

| Question | Decision |
|---|---|
| Should archived students be editable? | Read-only for Dorm Masters; Admin can edit (but not un-archive from the student form — only from the dedicated restore action) |
| Should Dorm Master be able to create new dorms/cubes? | No — infrastructure (dorms, cubes) is Admin-only; Dorm Master can only manage beds and allocations within their scope |
| Assessment number format | Free text (no format enforcement) — the school uses both numeric and alphanumeric patterns |
| Re-assignment UX | Single form: select new bed → system closes old allocation and opens new one in a single transaction |
| Bulk allocation access | Both Admin and Dorm Master; Dorm Master scoped to their `dormScope` |
| Special-needs note visibility | Admin sees full `SpecialNeedNote`; Dorm Master sees only the `RequiresSingleBed` flag |

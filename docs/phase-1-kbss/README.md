# Phase 1 — Kigumo Bendera Dorm System (`kbss-dorm-system`)

> **Status:** Complete — superseded by Phase 2 (Dorm-Master)
>
> **Date range:** Project inception → multi-tenancy refactor
>
> **Repo name at the time:** `kbss-dorm-system`
>
> **Package name at the time:** `kbss-dorm-system`

---

## What Phase 1 Was

Phase 1 was a **single-school, single-tenant** web application built exclusively for
**Kigumo Bendera Senior School (KBSS)** to replace their legacy Microsoft Access boarding
database. It was a staff-only tool with two roles (`admin`, `dorm_master`) and was
hard-wired to one school at the code, config, and database level.

---

## The Problem It Solved

Kigumo Bendera Senior School managed their boarding facilities using a standalone MS Access
desktop file. This created:

- **Single-PC bottleneck** — only one staff member could access records at a time
- **No concurrent updates** — Dorm Masters could not work simultaneously
- **Manual bed allocation conflicts** — double-booking and same-stream clustering
- **No allocation history** — once a student moved beds, the previous record was gone
- **No role-based privacy** — special-needs accommodation notes were visible to everyone
- **No audit trail** — class promotions and archiving had no record of who did what or when

---

## What Was Built in Phase 1

| Feature | Description |
|---|---|
| **Authentication** | Email + password login, `bcryptjs` hashing, `jose` HS256 JWT session cookie (`kbss_session`) |
| **Role-Based Access** | `admin` and `dorm_master` roles; Dorm Masters scoped to specific dormitories via `dormScope` |
| **Student Management** | Full CRUD, 8-4-4 (F3/F4) and CBC (G10–G12) class support, bulk CSV/Excel upload |
| **Dorms, Cubes & Beds** | CRUD, bed categories (`lower_odd`, `upper_even`, `single`), repair tracking |
| **Bed Allocation** | Manual assign/unassign, bulk auto-allocator with stream interleaving and preview |
| **Special Bed Assignment** | Dedicated workflow for `requiresSingleBed` students (admin-only `specialNeedNote`) |
| **Secretaries, Prefects, Cleaners** | Year-scoped role assignments and mass-assignment for cleaning duties |
| **Reports & Export** | 7 report types with print layout and `.xlsx` export via `exceljs` |
| **Analytics Dashboard** | KPI cards and Recharts visualizations |
| **Admin Operations** | Academic year management, bulk Promote/Demote/Archive, AuditLog, user management |
| **Password Reset** | Email-based reset via Resend |

---

## Phase 1 Limitations (Why It Had to Change)

| Limitation | Impact |
|---|---|
| **Hard-coded school identity** | School name, motto, logo were embedded in `src/config/school.ts` and scattered across layouts, email templates, and report headers |
| **No `School` database model** | The database had no concept of a tenant — every table row implicitly belonged to KBSS |
| **No `schoolId` on any table** | There was no way to store data for more than one school without clashing primary keys (e.g. two schools could not both have a student with admission number `001`) |
| **Single-school session** | The JWT session payload had no `schoolId` — it only carried `userId`, `email`, `name`, and `role` |
| **No super-admin** | There was no way to manage or provision schools from the application itself |
| **CLI-only school operations** | Any schema or data changes required direct database or terminal access |
| **`db push` schema management** | No versioned migration history — risky for production schema changes |
| **Auth0 → custom session migration** | The original plan used Auth0 (see `kbss-dorm-plan.md`); this was replaced with custom `jose` JWT sessions (see ADR-03 in `SYSTEM_DESIGN.md`) |

---

## Phase 1 Document Index

### Architecture & Requirements

| File | Description |
|---|---|
| [`kigumo-bendera-dorm-srs.md`](kigumo-bendera-dorm-srs.md) | Original Software Requirements Specification for Kigumo Bendera Senior School |
| [`SYSTEM_DESIGN.md`](SYSTEM_DESIGN.md) | Architecture Decision Records ADR-01 to ADR-05 (stack, auth migration, allocator, security) |
| [`kbss-dorm-plan.md`](kbss-dorm-plan.md) | Original 10-sub-task implementation plan (Auth0-based, historical) |

### Feature Plans (all implemented)

| File | Description |
|---|---|
| [`academic-years-plan.md`](academic-years-plan.md) | Academic year management page and student year-reassignment |
| [`bed-allocation-revised-plan.md`](bed-allocation-revised-plan.md) | Revised bulk bed allocation algorithm (FR-12 to FR-18) |
| [`student-bulk-operations-plan.md`](student-bulk-operations-plan.md) | Bulk student upload (.xlsx/.csv), filtering, and batch operations |
| [`kbss-cleaning-system-plan.md`](kbss-cleaning-system-plan.md) | Cleaning Areas, Cleaning Groups, Cleaner Assignment, and Prefects module |
| [`kbss-improvements-plan.md`](kbss-improvements-plan.md) | 9 UX/analytics improvements: logger, analytics dashboard, sidebar, loading bar, etc. |
| [`kbss-reports-print-plan.md`](kbss-reports-print-plan.md) | Print and Excel export bug fixes for the reports section |

### Diagrams

| File | Description |
|---|---|
| [`allocationsForBed.png`](allocationsForBed.png) | Allocation flow diagram |
| [`ArchitectureDesign.png`](ArchitectureDesign.png) | Phase 1 architecture diagram |
| [`designfordata.png`](designfordata.png) | Data model diagram |
| [`studentModule.png`](studentModule.png) | Student module UI diagram |

# KBSS Cleaning Areas & Duty Assignment System — Plan

## Top-Level Overview

Extend the existing dorm cleaners feature into a full **Cleaning Duty Management System** with three major pillars:

1. **Cleaning Areas & Groups** — A new `CleaningArea` master table (school-wide, reusable across years) with optional `CleaningGroup` sub-areas, each carrying a headcount, a **required supervisor (must be an active Prefect)**, and an assignment condition (open/class-only/stream-only).
2. **Prefects Module** — A new `Prefect` table modelled after `DormSecretary` with a free-text custom role name and a scope category (`dormitory`, `tuition`, `both`). Prefects and DormSecretaries are excluded from cleaning duty entirely. One prefect may supervise multiple groups.
3. **Cleaner Assignment Overhaul** — Drop the existing `DormCleaner` model (fresh start, no old data migration needed) and introduce `CleanerAssignment` linking a student to a `CleaningGroup` for a given academic year. Add a **Mass Assign** flow that randomly fills groups using a Fisher-Yates shuffle, respecting headcounts, exclusion rules, and assignment conditions.

---

## Architecture Diagram (chat-only — not stored in plan)

```
CleaningArea  1──* CleaningGroup  1──* CleanerAssignment *──1 Student
                       |
                  supervisorAdmNo (nullable FK → Student)
```

---

## Sub-Tasks

---

### Sub-Task 1 — Database Schema: New & Revised Models

**Intent**
Introduce `CleaningArea`, `CleaningGroup`, `Prefect`, and `CleanerAssignment` models. Drop (replace) the existing `DormCleaner` model — fresh start, no old data to preserve. The new schema supports groups, mandatory prefect supervisors, assignment conditions, and prefect tracking.

**Expected Outcomes**
- Prisma schema compiles cleanly (`prisma validate`)
- Migration runs without errors (`prisma migrate dev`)
- `DormCleaner` table is dropped and replaced by `CleanerAssignment`; old API routes for `/api/cleaners` will be removed in Sub-Task 4

**Todo List**
1. Add `PrefectScope` enum: `dormitory | tuition | both`
2. Add `Prefect` model:
   - `id`, `stAdmNo` (FK → Student), `yearId` (FK → AcademicYear), `roleName` (custom free-text, e.g. "Head Boy", "Sports Captain"), `scope` (PrefectScope), `isActive Boolean @default(true)`
   - Unique: `(stAdmNo, yearId, roleName)`
   - Index: `(yearId)`
3. Add `AssignmentCondition` enum: `open | class_only | stream_only`
4. Add `CleaningArea` model (school-wide, year-independent master record):
   - `id`, `name` (VarChar 150, unique), `description` (Text, nullable), `isActive Boolean @default(true)`, `createdAt`
   - No yearId — areas are reusable across years
5. Add `CleaningGroup` model (sub-area under a CleaningArea, year-scoped):
   - `id`, `areaId` (FK → CleaningArea), `yearId` (FK → AcademicYear), `groupName` (VarChar 100), `headcount` (Int), `supervisorAdmNo` (**required**, not nullable, FK → Student — must be an active Prefect for that yearId, enforced at API layer), `condition` (AssignmentCondition @default(open)), `conditionValue` (nullable VarChar 20 — stores the class code e.g. `G10` or stream code e.g. `10M` when condition ≠ open), `isActive Boolean @default(true)`
   - Unique: `(areaId, yearId, groupName)`
   - Index: `(areaId, yearId)`
6. Add `CleanerAssignment` model (replaces `DormCleaner`):
   - `id`, `stAdmNo` (FK → Student), `groupId` (FK → CleaningGroup), `yearId` (FK → AcademicYear), `isActive Boolean @default(true)`, `assignedAt DateTime @default(now())`
   - Unique: `(stAdmNo, yearId)` — one cleaning duty per student per year
   - Index: `(groupId, yearId)`
7. **Remove** `DormCleaner` model from schema entirely and drop the `DormCleaners` table in the migration.
8. Remove `dormCleaners DormCleaner[]` relation from `Student`, `Dorm`, and `AcademicYear` models; add new relations for `Prefect`, `CleaningGroup` (supervisor side), and `CleanerAssignment`.
9. Run `prisma migrate dev --name replace_cleaning_system` and `prisma generate`.

**Relevant Context**
- `prisma/schema.prisma` — existing schema; add new models after `DormCleaner` block
- Existing pattern: `DormSecretary` for role + FK to Student + yearId + isActive — mirror this for `Prefect`
- Existing `@@unique` and `@@index` conventions to follow

**Status** — `[ ] pending`

---

### Sub-Task 2 — Prefects Management Module (UI + API)

**Intent**  
Create the Prefects section so admins can search for a student and assign them a named role with a scope. Mirrors the DormSecretaries page exactly, with the addition of free-text role name and scope selector.

**Expected Outcomes**
- `/dashboard/prefects` page renders with assign form + paginated list
- `GET /api/prefects` returns paginated prefect records with student details
- `POST /api/prefects` creates a new prefect assignment (validates no duplicate active role per student per year)
- `PATCH /api/prefects/[id]` deactivates a prefect (soft delete)
- Prefects appear in the nav sidebar under the same group as Secretaries

**Todo List**
1. Create `src/app/api/prefects/route.ts` — `GET` (paginated, filtered by yearId) and `POST` (stAdmNo, yearId, roleName, scope)
2. Create `src/app/api/prefects/[id]/route.ts` — `GET` single, `PATCH` deactivate
3. Create `src/app/dashboard/prefects/page.tsx` — search student, free-text role name input, scope dropdown (Dormitory / Tuition / Both), submit assigns; list below with remove button
4. Add "Prefects" link to dashboard sidebar nav (same group as Secretaries in `DashboardLayoutClient.tsx`)
5. Duplicate check: `(stAdmNo, yearId, roleName)` — a student can hold multiple different named roles in a year but not the same role twice

**Relevant Context**
- `src/app/dashboard/secretaries/page.tsx` — template to mirror (466-479 lines pattern)
- `src/app/api/secretaries/route.ts` — template for API route
- `src/components/layout/DashboardLayoutClient.tsx` — sidebar nav links location
- Prisma `Prefect` model from Sub-Task 1

**Status** — `[ ] pending`

---

### Sub-Task 3 — Cleaning Areas & Groups Management (UI + API)

**Intent**  
Provide a dedicated management page where admins create, edit, and deactivate Cleaning Areas and define Groups under each area — including headcount, supervisor selection, and assignment condition.

**Expected Outcomes**
- `/dashboard/cleaning-areas` page shows list of all CleaningAreas with expand-to-show-groups
- Create / Edit Area form: name, description, isActive toggle
- Create / Edit Group form (within an area, year-scoped): group name, headcount, supervisor (searchable student — only prefects/secretaries shown as supervisor candidates), condition (Open / Class Only / Stream Only), conditionValue shown when condition ≠ Open
- `GET /api/cleaning-areas` — list areas (optionally with groups for a given yearId)
- `POST /api/cleaning-areas` — create area
- `PATCH /api/cleaning-areas/[id]` — edit name/description/isActive
- `GET /api/cleaning-groups?areaId=&yearId=` — list groups under an area for a year
- `POST /api/cleaning-groups` — create group
- `PATCH /api/cleaning-groups/[id]` — edit group (name, headcount, supervisor, condition, conditionValue, isActive)

**Todo List**
1. Create `src/app/api/cleaning-areas/route.ts` — `GET` list, `POST` create
2. Create `src/app/api/cleaning-areas/[id]/route.ts` — `PATCH` edit / soft-deactivate
3. Create `src/app/api/cleaning-groups/route.ts` — `GET` list (with `areaId` + `yearId` filter), `POST` create
4. Create `src/app/api/cleaning-groups/[id]/route.ts` — `PATCH` edit
5. Create `src/app/dashboard/cleaning-areas/page.tsx`:
   - Top section: "New Area" button → inline/modal form (name, description)
   - Area list: each row expandable showing its groups for the selected year
   - Per area: edit button (name/description), deactivate toggle
   - Per group row: group name, headcount, supervisor name, condition badge, assigned count / headcount, edit and deactivate buttons
   - "Add Group" button per area → group form (groupName, headcount, supervisorSearch, condition selector, conditionValue input shown conditionally)
   - Year selector at top (defaults to current year) scopes groups displayed
6. Supervisor search field: query `/api/students?search=...` but visually label candidates as "Prefect" or "Secretary" if they appear in those tables for the current year (fetch the exclusion lists and annotate)
7. Condition field logic: if `class_only` → show class dropdown (F3/F4/G10/G11/G12); if `stream_only` → show stream input (free text)

**Relevant Context**
- `src/app/dashboard/dorms/page.tsx` — existing CRUD page pattern
- `src/app/api/dorms/route.ts` — existing API pattern
- `prisma/schema.prisma` — `CleaningArea`, `CleaningGroup` models from Sub-Task 1
- Student search: existing pattern `/api/students?search=...` used in cleaners and secretaries pages

**Status** — `[ ] pending`

---

### Sub-Task 4 — Cleaner Assignment: Manual Single-Assign (UI + API)

**Intent**
Remove the old `/api/cleaners` routes and refactor `/dashboard/cleaners` entirely to use `CleanerAssignment`. Individual students can be manually assigned to a specific Cleaning Group via cascading dropdowns.

**Expected Outcomes**
- `/dashboard/cleaners` assign form has: Year → Area → Group (cascading dropdowns) → Student search
- Submission creates a `CleanerAssignment` record
- List shows: Student | Adm No. | Class | Area | Group | Supervisor | Year | Actions
- Deactivate (remove) works via PATCH to `CleanerAssignment`
- Students who are active Prefects or DormSecretaries for the current year are blocked from being assigned (API returns 409 with descriptive message)

**Todo List**
1. **Delete** `src/app/api/cleaners/route.ts` and `src/app/api/cleaners/[id]/route.ts` (old DormCleaner-based routes)
2. Create `src/app/api/cleaner-assignments/route.ts` — `GET` (paginated, filters: areaId, groupId, yearId) and `POST` (stAdmNo, groupId, yearId — validates prefect/secretary exclusion)
3. Create `src/app/api/cleaner-assignments/[id]/route.ts` — `GET` single, `PATCH` deactivate
4. Exclusion check in POST: query `Prefect` and `DormSecretary` tables for active records matching `(stAdmNo, yearId)`; return 409 with descriptive message if found
5. Refactor `src/app/dashboard/cleaners/page.tsx` completely:
   - Assign form: year → area dropdown → group dropdown (filtered by selected area + year) → student search
   - Table: Area | Group | Supervisor | Student | Adm No. | Class | Year | Actions
   - Keep existing pagination and year-filter behaviour

**Relevant Context**
- `src/app/dashboard/cleaners/page.tsx` — file to refactor (230-466 lines)
- `src/app/api/secretaries/route.ts` — auth/session pattern to replicate (cleaners route will be deleted)
- Exclusion pattern: query both `Prefect` and `DormSecretary` via parallel `Promise.all([findFirst, findFirst])`
- `CleanerAssignment` unique constraint `(stAdmNo, yearId)` enforced at DB level

**Status** — `[ ] pending`

---

### Sub-Task 5 — Mass Assign: Random Duty Distribution Algorithm

**Intent**  
Implement the core mass-assignment engine: given one or more selected class codes, collect all eligible students, exclude prefects/secretaries, then distribute them into groups using a **Fisher-Yates shuffle** (cryptographically unbiased uniform random). Fill each group to its `headcount`; leftover students remain unassigned. Stream-only and class-only conditions are respected per group.

**Expected Outcomes**
- `POST /api/cleaner-assignments/mass-assign` accepts `{ yearId, classes: string[] }` and returns `{ assigned: number, skipped: number, groups: { groupId, groupName, filled: number, headcount }[] }`
- Prefects and DormSecretaries active in `yearId` are excluded from assignment pool
- Groups with `condition = stream_only` only receive students whose `stream` exactly matches `conditionValue` (e.g. `10M`, `4N`) — **enforced strictly; no cross-stream assignment allowed**
- Groups with `condition = class_only` only receive students whose `cClass` matches `conditionValue` (e.g. `G10`)
- Groups with `condition = open` receive any student from the selected classes pool
- Students already holding an active `CleanerAssignment` for the same year are skipped (idempotent re-run)
- Assignment is wrapped in a Prisma `$transaction` — all-or-nothing per run

**Todo List**
1. Create `src/app/api/cleaner-assignments/mass-assign/route.ts` — `POST` handler
2. Algorithm steps inside the handler:
   a. Fetch all active students whose `cClass` is in the requested `classes` array
   b. Fetch all active `Prefect.stAdmNo` for `yearId` → exclusion set A
   c. Fetch all active `DormSecretary.stAdmNo` for `yearId` → exclusion set B
   d. Fetch all existing active `CleanerAssignment.stAdmNo` for `yearId` → exclusion set C (already assigned)
   e. Eligible pool = students not in A ∪ B ∪ C
   f. Fetch all active `CleaningGroup` records for `yearId` ordered by `areaId, id` — only groups with remaining capacity (`headcount - currentAssignedCount`)
   g. For each group, filter eligible pool by group's condition (open / class_only / stream_only)
   h. Apply **Fisher-Yates shuffle** to the filtered pool for that group
   i. Take up to `remaining capacity` students from the shuffled pool, create `CleanerAssignment` rows
   j. Remove assigned students from the global eligible pool to prevent double-assignment
   k. Wrap all inserts in `prisma.$transaction([...])`
3. Return summary: `{ assigned, skipped, groups[] }`
4. Auth: requires `admin` or `dorm_master` role

**Algorithm Note**  
Fisher-Yates (Knuth shuffle) implementation in TypeScript:
```
for i from n-1 downto 1:
    j = Math.floor(Math.random() * (i + 1))
    swap(arr[i], arr[j])
```
This runs in O(n) and is uniform — every permutation is equally probable. No external library needed.

**Relevant Context**
- `src/app/api/cleaners/route.ts` — auth pattern to replicate (`requireRole`)
- `src/lib/db.ts` — Prisma singleton
- Student model fields: `cClass`, `stream`, `stAdmNo`, `status`
- `CleaningGroup.conditionValue` holds the class or stream code to match

**Status** — `[ ] pending`

---

### Sub-Task 6 — Mass Assign UI: Class Picker & Assignment Panel

**Intent**  
Add a "Mass Assign" panel to `/dashboard/cleaners` that lets the user pick one or more class codes, preview the eligible pool size, trigger mass assignment, and see the result summary.

**Expected Outcomes**
- "Mass Assign" button/tab on the cleaners page opens a panel
- Multi-select class picker shows available classes (F3, F4, G10, G11, G12 — derived from students in the current year)
- "Preview" shows: estimated eligible students (excludes prefects/secretaries/already-assigned), total group capacity available
- "Assign" button calls `POST /api/cleaner-assignments/mass-assign`
- Result toast/summary: "X students assigned across Y groups. Z students left unassigned."
- After assign, the main assignment list refreshes

**Todo List**
1. Add `MassAssignPanel` component in `src/components/cleaners/MassAssignPanel.tsx`
2. Component state: `selectedClasses: string[]`, `isLoading`, `result`
3. Fetch distinct class codes from `/api/students?distinct=cClass&yearId=...` or hardcode the known class codes (F3, F4, G10, G11, G12) — confirm which approach matches existing patterns
4. Multi-select toggle buttons for class codes (similar to existing filter chips in other pages)
5. Submit calls `POST /api/cleaner-assignments/mass-assign` with `{ yearId, classes }`
6. Show result summary panel after completion with breakdown per group
7. Integrate `MassAssignPanel` into `src/app/dashboard/cleaners/page.tsx` above the assignment table

**Relevant Context**
- `src/app/dashboard/cleaners/page.tsx` — integration point
- Existing toast/notification pattern used in allocation pages
- `src/app/api/students/route.ts` — check if distinct cClass query is supported

**Status** — `[ ] pending`

---

### Sub-Task 7 — Reports: Update Dorm Cleaners Report

**Intent**  
Update the existing dorm cleaners report to reflect the new `CleanerAssignment` data model, showing Area, Group, and Supervisor columns instead of the old free-text area field.

**Expected Outcomes**
- `/dashboard/reports/dorm-cleaners` renders data from `CleanerAssignment` (not old `DormCleaner`)
- Columns: Area | Group | Supervisor | Adm No. | Student Name | Class | Year
- Grouped by Area then Group in the table
- Filter by year works; dorm filter removed (areas are school-wide) — replaced with area filter
- `GET /api/reports/[report]` case `dorm-cleaners` updated to query `CleanerAssignment`

**Todo List**
1. Update `src/app/api/reports/[report]/route.ts` — `dorm-cleaners` case: replace `DormCleaner` query with `CleanerAssignment` including `group → area` and `group → supervisor → student` relations
2. Update `src/app/dashboard/reports/dorm-cleaners/page.tsx` — replace columns, update grouping logic, replace dorm filter with area filter (dropdown populated from `CleaningArea` list)
3. Remove the old `DormCleaner`-based `dorm-cleaners` case entirely — replace it with the new `CleanerAssignment` query (fresh start, no legacy fallback needed)

**Relevant Context**
- `src/app/api/reports/[report]/route.ts` lines 115–131 — existing `dorm-cleaners` case
- `src/app/dashboard/reports/dorm-cleaners/page.tsx` — full file to update
- `ReportShell` component used for year/filter wrappers

**Status** — `[ ] pending`

---

### Sub-Task 8 — Navigation & Polish

**Intent**  
Wire all new pages into the sidebar, ensure role-based access is consistent, and add the Cleaning Areas link to the navigation alongside Cleaners.

**Expected Outcomes**
- Sidebar shows: Cleaners | Cleaning Areas | Prefects (grouped logically under a "Duties" section or alongside Secretaries)
- All new pages enforce `admin` or `dorm_master` role check server-side
- Mobile layout handles new pages correctly (existing responsive pattern)

**Todo List**
1. Update `src/components/layout/DashboardLayoutClient.tsx` — add nav links for `/dashboard/cleaning-areas` and `/dashboard/prefects`
2. Verify all new API routes use `requireRole(['admin', 'dorm_master'])` consistently
3. Spot-check mobile card layouts on new pages for responsive correctness

**Relevant Context**
- `src/components/layout/DashboardLayoutClient.tsx` — existing nav structure
- `src/lib/auth.ts` — `requireRole()` function

**Status** — `[ ] pending`

---

## Data Flow Summary

```
Admin creates CleaningArea  →  Admin adds CleaningGroups (with headcount, supervisor, condition)
                                         ↓
Admin triggers Mass Assign (selects classes F3+F4)
                                         ↓
System fetches eligible students (active, in selected classes, not prefect/secretary/already assigned)
                                         ↓
Per group: filter by condition → Fisher-Yates shuffle → take up to headcount → insert CleanerAssignment
                                         ↓
Remaining students → unassigned (admin can manually assign via single-assign form)
```

---

## Key Design Decisions

| Decision | Choice | Reason |
|---|---|---|
| Prefects table | New `Prefect` model, not extending `DormSecretary` | Custom free-text role name + scope field; avoids polluting existing `SecretaryRole` enum |
| Old DormCleaner model | **Dropped entirely** | Fresh dev environment; no production data to preserve |
| New assignments table | `CleanerAssignment` → `CleaningGroup` | Enables group-level tracking, mandatory supervisor, headcount management |
| Random algorithm | Fisher-Yates O(n) | Uniform distribution, no library dependency |
| Assignment condition | Per-group field (`open/class_only/stream_only`) + `conditionValue` | Flexible: same area can have open groups and stream-locked groups side by side |
| Supervisor candidates | **Restricted to active Prefects only** | Enforced at API layer on group create/edit; one prefect may supervise many groups |
| Classroom cleaner rule | `stream_only` condition is mandatory for classroom groups | Each stream has one room; only that stream's members can be assigned to clean it |
| Year scoping | `CleaningArea` is year-independent; `CleaningGroup` + `CleanerAssignment` are year-scoped | Areas reusable across years, assignments fresh each year |

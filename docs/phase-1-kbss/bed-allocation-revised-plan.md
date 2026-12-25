> **Historical document:** This file describes the original Auth0-based plan; see [`SYSTEM_DESIGN.md` (ADR-03)](SYSTEM_DESIGN.md#adr-03-custom-session-auth-jose--bcryptjs--resend-vs-auth0) for the current auth design.

# Bed Allocation Revised — Implementation Plan

**Source of truth:** `kigumo-bendera-dorm-srs.md` (§4.4, to be updated)
**Related plan:** `kbss-dorm-plan.md` (Sub-Task 6, to be updated)
**Stack:** Next.js 14 · TypeScript · Tailwind CSS · Prisma · TiDB Serverless (MySQL) · Auth0

---

## Overview

This plan replaces the original §4.4 Bed Allocation (FR-12–FR-13) and §4.5 Dorm
Secretaries/Cleaners (FR-14–FR-15) numbering with a revised and significantly expanded §4.4
(FR-12 through FR-18). The old secretary/cleaner requirements are renumbered to FR-19–FR-20
in the SRS but their implementation is unchanged.

The new requirements add:
- A **bed category** concept (Lower/Odd, Upper/Even, Single) on the `Bed` model
- A **special/single-bed** flag on `Student` (`requiresSingleBed`, `specialNeedNote`)
- **Bulk automatic allocation** (FR-14) with cascading category fallback (FR-16),
  stream-separation enforcement (FR-17), and a **preview-before-commit** stage (FR-18)
- A dedicated **Special Bed Assignment** screen for flagged students (FR-15)
- Full AuditLog integration for every allocation batch

The work is split into four sequential sub-tasks: schema, API, UI core, UI bulk allocator.

---

## Impact on Existing Code

| Area | Change |
|------|--------|
| `prisma/schema.prisma` | New `BedCategory` enum; `bedCategory` column on `Bed`; `requiresSingleBed` + `specialNeedNote` on `Student` |
| `GET /api/allocation` | Add `bedCategory` in Bed select |
| `POST /api/allocation` | Enforce: single-bed category beds reject non-flagged students; flagged students reject non-single beds |
| `GET /api/beds` | Expose `bedCategory` |
| `GET /api/students` | Expose `requiresSingleBed`; strip `specialNeedNote` for `dorm_master` callers |
| New `POST /api/allocation/bulk/preview` | Runs allocator, returns staged result (not written) |
| New `POST /api/allocation/bulk/commit` | Writes the staged result to DB + AuditLog |
| New `POST /api/allocation/special` | Manual single-bed assignment for flagged students |
| `src/app/dashboard/allocation/page.tsx` | Add "Bulk Allocate" button; surface `bedCategory` column |
| New `src/app/dashboard/allocation/bulk/page.tsx` | Bulk allocation wizard (FR-14, FR-16, FR-17, FR-18) |
| New `src/app/dashboard/allocation/special/page.tsx` | Special Bed Assignment screen (FR-15) |
| `kigumo-bendera-dorm-srs.md` | Replace §4.4 and renumber §4.5 FRs |
| `kbss-dorm-plan.md` | Update Sub-Task 6; add new sub-task stubs |

---

## Sub-Task A — SRS + Plan Document Updates

**Status:** [x] done

### Intent
Update the two source-of-truth docs so every downstream sub-task and future maintainer is working
from the revised spec, not the old one. These are purely textual changes — no code.

### Expected Outcomes
- `kigumo-bendera-dorm-srs.md` §4.4 replaced with the full FR-12–FR-18 text, §4.5 renumbered
  to FR-19–FR-20, and the Data Model section updated with the two new Student fields.
- `kbss-dorm-plan.md` Sub-Task 6 updated to "done (original FR-12/FR-13 only)" and a short
  cross-reference note added pointing to this plan file.

### Todo List
1. In `kigumo-bendera-dorm-srs.md`:
   - Replace §4.4 text with the full FR-12–FR-18 spec as provided.
   - Renumber §4.5 header to keep Dorm Secretaries/Cleaners as FR-19–FR-20.
   - In §6 Data Model, add `requiresSingleBed` and `specialNeedNote` to the Students line.
2. In `kbss-dorm-plan.md` Sub-Task 6:
   - Change status note to reflect original FR-12/FR-13 done; revised FR-14–FR-18 tracked here.
   - Add a "See also: `bed-allocation-revised-plan.md`" line.

### Relevant Context
- Current §4.4 is at lines 92–94 of `kigumo-bendera-dorm-srs.md`.
- Current §4.5 (FR-14/FR-15) is at lines 96–99 — renumber to FR-19/FR-20.
- Sub-Task 6 is at lines 282–329 of `kbss-dorm-plan.md`.

---

## Sub-Task B — Schema: BedCategory + Student Special-Needs Fields

**Status:** [x] done

### Intent
Add the `BedCategory` enum and the two new `Student` fields to the Prisma schema and migrate the
database. This is the foundation everything else depends on.

### Expected Outcomes
- `prisma/schema.prisma` has a new `BedCategory` enum with values:
  `lower_odd | upper_even | single`
- `Bed` model has a new `bedCategory BedCategory @default(lower_odd)` column.
- `Student` model has two new columns:
  - `requiresSingleBed Boolean @default(false)`
  - `specialNeedNote String? @db.Text` (nullable)
- A new Prisma index on `Bed(bedCategory, isOccupied, dormCode)` for fast vacant-bed queries.
- A new Prisma index on `Student(requiresSingleBed)` for filtering the special-needs pool.
- `prisma migrate dev` (or the equivalent TiDB-safe migration) applied successfully.
- Existing bed and student records default gracefully (`lower_odd` / `false` / `null`).

### Todo List
1. Add `enum BedCategory { lower_odd upper_even single }` to `prisma/schema.prisma`.
2. Add `bedCategory BedCategory @default(lower_odd)` to the `Bed` model.
3. Add `@@index([bedCategory, isOccupied, dormCode])` to `Bed`.
4. Add `requiresSingleBed Boolean @default(false)` to `Student`.
5. Add `specialNeedNote String? @db.Text` to `Student`.
6. Add `@@index([requiresSingleBed])` to `Student`.
7. Run `npx prisma migrate dev --name add_bed_category_and_special_needs`.
8. Run `npx prisma generate` to regenerate the Prisma client.
9. Confirm that existing seed/test data (if any) still passes after migration.

### Relevant Context
- `prisma/schema.prisma`: `Bed` model at lines 133–150; `Student` model at lines 65–88.
- `BedStatus` enum (lines 22–25) is a reference pattern for the new enum.
- TiDB is MySQL-wire-compatible; `ALTER TABLE` migrations work the same way.
- `specialNeedNote` is `@db.Text` (not VarChar) because the reason can be long.

---

## Sub-Task C — API: Manual Assignment Guards + Bulk Allocator Endpoints

**Status:** [x] done

### Intent
Extend the allocation API with the category-aware guards on the existing manual-assign endpoint,
and add two new endpoints for the bulk allocator (preview and commit) plus one for special
bed assignment. No UI changes yet.

### Expected Outcomes
- `POST /api/allocation` (existing):
  - Now also checks: if bed is `single` category, student must have `requiresSingleBed = true`.
  - And: if student has `requiresSingleBed = true`, bed must be `single` or `lower_odd` (never `upper_even`) — revised rule; see `isBedCategoryAllowed()` in `src/lib/allocator.ts`.
  - Error responses are clear and specific (400 with descriptive message).
- `GET /api/beds` exposes `bedCategory` in its response.
- `GET /api/students` exposes `requiresSingleBed`; strips `specialNeedNote` from the response
  when the caller's role is `dorm_master` (admin sees it, dorm master sees only the flag).
- `POST /api/allocation/bulk/preview` (new):
  - Body: `{ classCode, yearId, primaryCategory, dormCodes? }`.
  - Runs the allocation algorithm (see Algorithm note below) in-memory.
  - Returns a staged preview object (never writes to DB):
    ```json
    {
      "seed": "<random-seed>",
      "allocated": [{ "stAdmNo", "stName", "stream", "bedNo", "dormCode", "category", "isFallback" }],
      "flaggedStreamViolations": [{ "stAdmNo", "bedNo", "conflictWith": "stAdmNo", "reason": "..." }],
      "unplaced": [{ "stAdmNo", "stName", "reason": "no_vacant_beds" }]
    }
    ```
  - Accepts an optional `seed` param to allow re-roll with a deterministic seed.
- `POST /api/allocation/bulk/commit` (new):
  - Body: the `allocated` array from the preview (plus `seed`, `yearId`, `actor`).
  - Validates each pairing is still valid (bed still vacant, student still unassigned) before writing.
  - Writes all `BedsAssignment` rows + `Bed.isOccupied = true` in a single transaction.
  - Writes one `AuditLog` row: action `"bulk_allocate"`, targetTable `"BedsAssignment"`,
    details include `{ classCode, primaryCategory, countAllocated, countFallback, countFlagged, seed }`.
  - Returns `{ committed: number, conflicts: [] }` — any bed stolen between preview and commit is
    reported as a conflict (not silently skipped).
- `POST /api/allocation/special` (new):
  - Body: `{ stAdmNo, bedNo, yearId }`.
  - Validates: student has `requiresSingleBed = true`, bed has `bedCategory = single`, bed is vacant.
  - Writes `BedsAssignment` + marks bed occupied + writes `AuditLog` row (action `"special_assign"`).

### Allocation Algorithm (for bulk/preview)

The algorithm runs entirely in server memory — no intermediate DB writes:

1. **Pool**: fetch all `active` students in `classCode` for `yearId` where
   `requiresSingleBed = false` and no open allocation this year.
2. **Beds**: fetch all vacant (`isOccupied = false`, `bedStatus = ok`) beds where
   `bedCategory = primaryCategory` (and `dormCode IN dormCodes` if scoped).
3. **Interleave** students by stream (round-robin across streams) before random shuffle
   within each stream, then attempt to place them in order.
4. **Stream-separation check** (FR-17): within a single dorm, two students of the same stream
   may not occupy beds whose numeric suffix (extracted from `bedNo`) differs by fewer than 3.
   - Run a repair pass: for any violation, try swapping the offending student with another
     already-placed student in the same dorm where the swap resolves both parties' constraints.
   - Any violation that cannot be swapped away is added to `flaggedStreamViolations`.
5. **Fallback** (FR-16): after primary category beds are exhausted, continue placing remaining
   unplaced students into `upper_even` (if primary was `lower_odd`) or `lower_odd` (if primary
   was `upper_even`) in the selected dorms. `single` beds are **never** part of fallback.
   Mark each fallback placement with `isFallback = true`.
6. After both categories are exhausted within selected dorms, remaining students are added to
   `unplaced` with `reason: "no_vacant_beds"`. The batch does **not** expand into other dorms.

### Relevant Context
- `src/app/api/allocation/route.ts` — existing POST to extend (lines 64–138).
- `src/lib/auth.ts` — `requireRole()`, `getSessionUser()`, `getSessionRole()`.
- `src/lib/db.ts` — Prisma singleton.
- AuditLog pattern: see `src/app/api/admin/promote/route.ts` for how to write audit entries.
- `bedNo` strings follow the convention from existing data (e.g. `"DORM_A-001"`); the numeric
  suffix for FR-17 distance check should be extracted as the trailing digit sequence.

---

## Sub-Task D — UI: Bulk Allocation Wizard + Special Bed Assignment Screen

**Status:** [x] done

### Intent
Build the two new frontend screens and integrate the "Bulk Allocate" entry point into the
existing allocation page.

### Expected Outcomes

**Existing `/dashboard/allocation/page.tsx`:**
- A new "Bulk Allocate" button (Admin only) that links to `/dashboard/allocation/bulk`.
- A new "Special Assignments" button (Admin + Dorm Master) that links to `/dashboard/allocation/special`.
- The allocation table now shows a `Category` column.

**New `/dashboard/allocation/bulk/page.tsx` — Bulk Allocation Wizard:**
- Step 1 — Config panel: select class, year, primary category (Lower/Odd or Upper/Even),
  and optionally filter by dorms (multi-select). "Preview" button triggers
  `POST /api/allocation/bulk/preview`.
- Step 2 — Preview table: shows all proposed student→bed assignments with columns
  Student, Adm No, Stream, Bed, Dorm, Category (with "Fallback" badge if applicable).
  - A separate "Stream Violations" section lists flagged pairs.
  - A separate "Unplaced Students" section lists students with no bed found.
  - Three actions: "Re-roll" (re-calls preview with new seed), "Confirm", "Cancel".
  - The preview state is held in component state only — nothing is written yet.
- Confirm triggers `POST /api/allocation/bulk/commit`; on success shows a summary toast
  and redirects back to `/dashboard/allocation`.
- Admin and Dorm Master can access this page; Dorm Master's dorm multi-select is pre-filtered
  to their assigned dorms and cannot be expanded beyond their `dormScope`.

**New `/dashboard/allocation/special/page.tsx` — Special Bed Assignment:**
- Filter/search panel: shows only students where `requiresSingleBed = true` and no open
  allocation for the current year. Optional dorm filter.
- For each student, a "Assign Bed" action opens an inline or modal form showing only
  vacant `single` category beds (with optional dorm filter scoped to the user's `dormScope`).
- On submit, calls `POST /api/allocation/special`.
- Admin role sees the `specialNeedNote`; Dorm Master sees only the flag (no note shown).
- Available to both Admin and Dorm Master.

**Student form/edit (`/dashboard/students`):**
- Add `requiresSingleBed` checkbox and `specialNeedNote` textarea to the student create/edit form.
- `specialNeedNote` field is only rendered for Admin users — Dorm Master's form omits it entirely.

### Todo List
1. Update `src/app/dashboard/allocation/page.tsx`: add "Bulk Allocate" and "Special Assignments"
   buttons; add `bedCategory` column to the table.
2. Create `src/app/dashboard/allocation/bulk/page.tsx` (client component):
   - Config panel (class selector, year selector, primary category radio, dorm multi-select
     — pre-filtered to `dormScope` for Dorm Master, unrestricted for Admin).
   - Preview table with fallback badges, violations section, unplaced section.
   - Row-swap UX: user selects two rows (checkbox), clicks "Swap Beds" — the two rows exchange
     their `bedNo` and `dormCode` values in client state; stream-violation flags are re-evaluated
     client-side and updated immediately; no re-roll needed for a swap.
   - Re-roll / Confirm / Cancel actions.
3. Create `src/app/dashboard/allocation/special/page.tsx` (client component):
   - Student list filtered to `requiresSingleBed = true`, unassigned for current year.
   - Assign Bed modal/inline form with vacant single-bed dropdown.
   - Role-conditional rendering of `specialNeedNote`.
4. Update the student create/edit form component (`src/components/students/StudentForm.tsx`
   or equivalent) to include `requiresSingleBed` and admin-only `specialNeedNote`.
5. Update `GET /api/students` handler to include the two new fields in the response
   (with `specialNeedNote` stripped for `dorm_master` callers — done in Sub-Task C, wired here).

### Relevant Context
- Existing allocation page: `src/app/dashboard/allocation/page.tsx` (260 lines).
- Student form: `src/components/students/` — check `StudentForm.tsx` or equivalent.
- Design rules from `kbss-dorm-plan.md` Overview: flat colors, navy/amber/neutral palette,
  no gradients, tables degrade to stacked cards on mobile.
- "Bulk Allocate" button should use the amber accent (`#E8A33D`) to distinguish it as a
  high-impact action; pair with a confirmation state before triggering commit.
- AuditLog writes happen server-side in Sub-Task C endpoints — no UI work needed for logging.

---

## Resolved Design Decisions

| Decision | Choice |
|----------|--------|
| How is bed category stored? | New `BedCategory` enum column on `Bed` — not derived from `bedNo` naming |
| What are the category values? | `lower_odd`, `upper_even`, `single` (matches FR-14 "Lower/Odd, Upper/Even") |
| Does fallback chain include `single`? | No — `single` is never in the fallback chain (FR-16 explicit) |
| Where is preview state held? | Client-side React state only; nothing staged in DB between preview and commit |
| What if a bed is taken between preview and commit? | Commit validates all pairs again; stolen beds reported as conflicts, not silently skipped |
| Can Dorm Master run bulk allocation? | Yes — both Admin and Dorm Master, but Dorm Master's dorm selection is constrained to their `dormScope`. AuditLog records the actor's userId in both cases. |
| Can Dorm Master do special assignment? | Yes — both Admin and Dorm Master, scoped to their dorms |
| FR-17 numeric suffix extraction | Extract trailing digit run from `bedNo` (e.g. `"DORM_A-014"` → `14`). Distance = absolute difference of suffixes. Same-stream students' beds must differ by ≥ 3. Odd-numbered beds are `lower_odd` category; even-numbered beds are `upper_even` — so beds in the same category within a dorm naturally alternate parity, and the ≥3 check on the suffix enforces minimum spacing within that parity group. |
| Manual pairing adjustment in preview | Row-swap UX: select two rows → "Swap Beds" exchanges their `bedNo`/`dormCode` in client state and re-evaluates FR-17 flags immediately. No full re-roll required for a swap. |

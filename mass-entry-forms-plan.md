# Mass Entry Forms Plan (Dorms, Beds, Allocation, Prefects)

## Top-Level Overview

Add multi-row "save all at once" workflows to four dashboard tabs of the Next.js 14 + Prisma (TiDB) app, plus bulk unassign / re-assign in Bed Allocation. Follow existing conventions:

- Tenant-scoped `tenantDb(ctx.schoolId)`, `requireTenantContext`, `withErrorHandler` / `parseJsonBody`, Zod schemas in [`src/lib/validators.ts`](src/lib/validators.ts).
- Inline panel forms with `fieldCls`, `FormRow`, red error banner, "Saving…" button state.
- Audit log entries for bulk writes, transactions for multi-step writes.
- Tests: unit tests in `src/lib/__tests__/*.spec.ts` for pure logic, e2e in `src/app/api/__tests__/*.e2e-spec.ts`.

### Decisions confirmed with the user
- **Special-student bed rule (changed):** students with `requiresSingleBed` may take `single` OR `lower_odd` beds, preferring `single` first. `upper_even` is NEVER allowed. Applies to manual allocation, special allocation, and re-assign. The reverse rule (non-special students cannot take `single`) stays.
- **Mass beds parity:** computed from the cube's TOTAL bed count after adding (existing + new). Inside a cube, position odd = `lower_odd`, even = `upper_even`; if the final total is odd, the last bed is `single`. Existing beds are never re-categorised.
- **Mass re-assign:** tick students in the allocation table -> choose ONE target dorm -> confirm modal lists each student with a proposed bed. Same lower/upper type kept by default, per-row dropdown to override. Special students only get single or lower beds.

### Limits
| Form | Min rows | Max rows |
|---|---|---|
| Mass dorms | 1 | 8 |
| Mass beds | 1 | 10 |
| Mass prefects | 1 | 10 |

### Assumptions / open edge cases (flag at implementation)
- Bed prefix default = first 3 letters of the selected dorm name, uppercase, editable per row.
- Two rows in the same submission with the same prefix must continue numbering sequentially (no collisions); same cube in two rows is processed in row order for parity.
- If a cube already ends with a `single` bed and more beds are added, the old single stays single (not changed); new beds follow the position rule.
- Bed numbering continues the existing logic in [`src/app/api/beds/bulk/route.ts`](src/app/api/beds/bulk/route.ts) (`PREFIX-001`, after highest existing number).

---

## Sub-Tasks

### 1. Mass Add Dorms
**Intent:** Add several dorms in one save from a rows/columns grid.

**Expected Outcomes**
- "Mass add" panel on Dormitories tab with a row-based grid (dormCode, dName, patron, capacity), starts with 1 row, "+" button adds rows up to 8, remove button down to min 1.
- One Save creates all dorms atomically; row-level validation errors (duplicate dormCode in form or DB) are shown against the row and nothing is saved on failure.
- Unsaved-changes guard (shared with sub-task 2).

**Todo List**
1. Add `bulkDormsSchema` (array 1–8, per-row same rules as the single dorm create, no duplicate `dormCode` within the payload) to validators.
2. Create `POST /api/dorms/bulk` (admin only, like single dorm POST); check existing codes; create in one transaction; write AuditLog.
3. Build `BulkDormForm` (row state, add/remove, per-row errors) and toggle it from the dorms page header.
4. Add e2e test for the endpoint (auth, limits, duplicates) and a validator unit test.

**Relevant Context**
- [`src/app/dashboard/dorms/page.tsx`](src/app/dashboard/dorms/page.tsx) (`DormForm`, panel state)
- [`src/app/api/dorms/route.ts`](src/app/api/dorms/route.ts) (single create to mirror)
- [`src/lib/validators.ts`](src/lib/validators.ts), [`src/lib/api-handler.ts`](src/lib/api-handler.ts)

**Implementation notes (for later sub-tasks 4, 7, 5/6):**
- Validator: `bulkDormsSchema` + `MAX_BULK_DORMS` in [`src/lib/validators.ts`](src/lib/validators.ts). Payload is `{ dorms: [...] }` (wrapped in an object, not a bare array). Per-row `dormCode` is trimmed + UPPERCASED, `capacity` coerces to int >= 0 (default 0). Duplicate `dormCode` in the payload is a `superRefine` issue with path `["dorms", i, "dormCode"]` (points at the later row). Unit test: [`src/lib/__tests__/bulk-dorms-schema.test.ts`](src/lib/__tests__/bulk-dorms-schema.test.ts).
- Route: [`src/app/api/dorms/bulk/route.ts`](src/app/api/dorms/bulk/route.ts), `withErrorHandler` + `parseJsonBody`, admin only. Flow: validate -> one `findMany` for existing codes -> if any, `409 { error, rowErrors: [{ index, field, message }] }` -> else one batch `db.$transaction([...creates, auditLog.create])` (batch array form, same as `bulk/commit`), returns `201 { created, dorms }`. AuditLog: `action: "bulk_create_dorms"`, `targetTable: "Dorms"`, `rowCount`, `details.dormCodes`.
- Error contract the UI relies on (reuse for beds/prefects): Zod failures return `400` with `issues: [{ path: "dorms.1.dormCode", message }]` (from `withErrorHandler`); domain conflicts return `409` with `rowErrors: [{ index, field, message }]`. The client maps both to per-row, per-field messages (`/^dorms\.(\d+)\.(\w+)$/` on `issue.path`).
- E2E: [`src/app/api/__tests__/dorms-bulk.e2e-spec.ts`](src/app/api/__tests__/dorms-bulk.e2e-spec.ts) (own mockPrisma, same pattern as `bulk.e2e-spec.ts`; note a failing-transaction test logs an expected `console.error` from the logger).
- UI: `BulkDormForm` lives inside [`src/app/dashboard/dorms/page.tsx`](src/app/dashboard/dorms/page.tsx) (no shared component yet). Panel state is now `mode: "create" | "edit" | "bulk"`, opened by a "Mass Add" header button. Reusable row-form patterns to copy/extract for sub-tasks 4 and 7:
  - Row state is an array of string-valued objects (`capacity` kept as a string, converted on submit); `emptyRow()` factory; `MAX_BULK_ROWS` constant; "+ Add row" disabled at max, per-row "✕" remove disabled at 1 row; "{n} of {max} rows" counter; Save button label shows the row count.
  - Errors: top red banner (`Nothing was saved.` for all-or-nothing) plus `rowErrors: Record<rowIndex, Partial<Record<field, string>>>` rendered under each input (red border). Editing a cell clears that cell's error; removing a row clears all row errors (indices shift). Client-side pre-validation runs first (required, numeric, in-form duplicates) before the request.
  - Dirty guard: `const dirty = isAnyRowDirty(rows); const confirmDiscard = useUnsavedChangesWarning(dirty);` Cancel does `if (confirmDiscard()) onCancel();`; success calls `onSuccess()` directly. For defaulted fields (e.g. bed prefix) pass a `baseline` to `isAnyRowDirty`, but note it takes a single shared baseline, so per-row defaults need `isRowDirty` per row.
  - Layout: `<table>` inside `overflow-x-auto` with `min-w-[640px]`; inputs use the page-local `iCls()`. `FormRow`/`iCls` are still page-local helpers duplicated per page.
- Prefects (sub-task 7) is partial-success, so its route should return per-row results rather than the all-or-nothing 409 used here.

**Status:** [x] done

---

### 2. Shared Unsaved-Changes Guard + Row Editor Helpers
**Intent:** One reusable way to block accidental refresh/navigation when a mass form has unsaved data, used by dorms, beds, prefects.

**Expected Outcomes**
- Hook (e.g. `useUnsavedChangesWarning(isDirty)`) that registers `beforeunload` while dirty and confirms before in-app cancel/close of the panel.
- Dirty = any row has user-entered data; clears after a successful save.

**Todo List**
1. Create hook under `src/lib` or `src/components` (matching existing folder usage).
2. Wire into the three mass forms (cancel button uses `confirm()` per current convention).

**Relevant Context:** no existing implementation in the repo (verified by the exploration); existing confirm pattern is native `confirm()` in [`src/app/dashboard/allocation/page.tsx`](src/app/dashboard/allocation/page.tsx).

**Implementation notes (for later sub-tasks 1, 4, 7):**
- Created [`src/lib/unsaved-changes.ts`](src/lib/unsaved-changes.ts) (no `src/hooks` folder exists; the project keeps shared logic in `src/lib`). Imports `react`, so only import it from client components (`"use client"`).
- Hook: `useUnsavedChangesWarning(isDirty: boolean): () => boolean`. While `isDirty` is true it registers a `beforeunload` handler on `window` (removed on clean/unmount). It returns `confirmDiscard`, which returns `true` when not dirty, otherwise shows native `confirm()` and returns the answer. Usage: `const confirmDiscard = useUnsavedChangesWarning(dirty);` then in the Cancel/close button: `if (confirmDiscard()) onClose();`.
- Compute `dirty` with `isAnyRowDirty(rows, baseline?)` (or `isRowDirty(row, baseline?)`): a row is dirty when any field is non-empty and differs from `baseline` (use `baseline` for defaulted fields such as a prefix auto-filled from the dorm name). Pass `{ ...row }` objects or plain records. After a successful save, reset rows (or close the panel) so `dirty` becomes false; call `onClose()` directly after save, not via `confirmDiscard`.
- Other pure exports (unit-tested): `confirmDiscardIfDirty(isDirty, message?, confirmFn?)`, `beforeUnloadHandler`, `registerBeforeUnloadWarning(target)`, `DISCARD_CHANGES_MESSAGE`.
- Tests: [`src/lib/__tests__/unsaved-changes.test.ts`](src/lib/__tests__/unsaved-changes.test.ts) (the hook itself is not rendered in tests, since Jest runs in the node env; its logic lives in the pure functions).
- Todo item 2 (wiring into the three mass forms) is intentionally NOT done here; it is done within sub-tasks 1, 4 and 7 when those forms are built.

**Status:** [x] done

---
**Follow-up (tab switching, REVISED):** in-app navigation is now REFUSED while a mass form holds unsaved rows. The sidebar links in `DashboardLayoutClient.tsx` and the page's own nav buttons call `blockNavigationIfUnsaved()`, which alerts and cancels the navigation; the user must Save or Cancel (confirm discard) first. Every mass form must register its rows with `saveDraft` so this guard sees them, and nav buttons on those pages must call `blockNavigationIfUnsaved()` before `router.push`. Draft helpers (kept from the earlier iteration): `src/lib/unsaved-changes.ts` now also exports in-memory drafts: `saveDraft(key, rows, dirty)`, `loadDraft(key)`, `hasDraft(key)`, `clearDraft(key)`, and `acquireUnloadWarning()` (ref-counted refresh warning). Mass forms (dorms done; beds and prefects to follow) must: initialise rows from `loadDraft(KEY)`, call `saveDraft` in an effect on `[rows, dirty]`, call `clearDraft` on successful save and on confirmed cancel, and re-open their panel on page mount when `hasDraft(KEY)` is true. Draft lives in module memory: it survives client-side tab navigation but is dropped on a full refresh (after the browser confirmation).



### 3. Special-Student Bed Rule Change (backend core)
**Intent:** Implement "single or lower_odd, prefer single, never upper_even" for special students in one shared place so all flows agree.

**Expected Outcomes**
- Pure helper (e.g. in [`src/lib/allocator.ts`](src/lib/allocator.ts) or a new small lib file) answering "is bed category allowed for this student" and "preference order".
- `POST /api/allocation` and `POST /api/allocation/special` accept `single` and `lower_odd` for flagged students, reject `upper_even`; non-flagged still rejected on `single`.
- Special allocation page lists single beds first, then lower beds.
- Bulk allocator behaviour unchanged (special students stay excluded per FR-14) unless told otherwise.

**Todo List**
1. Add helper + unit tests.
2. Update guards in [`src/app/api/allocation/route.ts`](src/app/api/allocation/route.ts) (lines ~125–135) and [`src/app/api/allocation/special/route.ts`](src/app/api/allocation/special/route.ts).
3. Update special page bed filter/sort in [`src/app/dashboard/allocation/special/page.tsx`](src/app/dashboard/allocation/special/page.tsx).
4. Update tests in `routes.e2e-spec.ts` and docs mention of FR-15 if referenced.

**Relevant Context:** `Student.requiresSingleBed`, `Bed.bedCategory` (`lower_odd | upper_even | single`) in [`prisma/schema.prisma`](prisma/schema.prisma).

**Implementation notes (for later sub-tasks, esp. 6):**
- Helpers live in [`src/lib/allocator.ts`](src/lib/allocator.ts) (pure, exported):
  - `allowedBedCategories(requiresSingleBed)` -> ordered preference list. Special: `[single, lower_odd]`; non-special: `[lower_odd, upper_even]`.
  - `isBedCategoryAllowed(requiresSingleBed, bedCategory)` -> boolean guard (used by both API routes).
  - `bedCategoryPreference(requiresSingleBed, bedCategory)` -> sort rank (0 = most preferred; `Number.MAX_SAFE_INTEGER` if disallowed).
- Unit tests: `special-student bed rule helpers` block in [`src/lib/__tests__/allocator.spec.ts`](src/lib/__tests__/allocator.spec.ts). E2E: `FR-15 special-student bed rule` block in [`src/app/api/__tests__/routes.e2e-spec.ts`](src/app/api/__tests__/routes.e2e-spec.ts).
- `POST /api/allocation` and `POST /api/allocation/special` now use `isBedCategoryAllowed`; `runAllocator` is unchanged (special students and `single` beds still excluded from bulk).
- Special page fetches `/api/beds` twice (`category=single`, then `category=lower_odd`; the beds API accepts only one category per request) and shows single beds first, then lower.
- Docs updated: SRS FR-15, SYSTEM_DESIGN section 3, bed-allocation-revised-plan. Sub-task 8 still owns README/mass-endpoint doc updates.

**Status:** [x] done

---

### 4. Mass Add Beds
**Intent:** Add beds across many dorms/cubes in one save with automatic bunk/single categorisation.

**Expected Outcomes**
- Mass form starts with 1 row, max 10, min 1. Each row: dorm, cube (cascaded to the dorm), number of beds, prefix (defaults to first 3 letters of dorm name, editable), plus a row option for "single beds only" (special beds) so single beds can be added explicitly.
- Server assigns categories: odd position -> `lower_odd`, even -> `upper_even`, trailing odd bed -> `single`, based on the cube's total after adding (existing + new). "Single only" rows create all beds as `single`.
- Whole submission saves in one transaction; clear per-row errors; live preview of generated bed numbers/categories optional but recommended.
- Unsaved-changes guard active (sub-task 2).

**Todo List**
1. Pure function `planBedCategories(existingCount, newCount)` + unit tests (cases: 0+11, 10+1, 11+1, 4+3).
2. Add `bulkBedsSchema` (rows 1–10; count 1–200 per row, prefix non-empty).
3. New route `POST /api/beds/bulk-multi` (or extend `/api/beds/bulk` with a `rows` payload, keeping the existing single-row contract working) with dorm scope checks, cube-belongs-to-dorm check, sequential numbering across rows sharing a prefix, transaction, AuditLog.
4. Replace/extend `BulkBedForm` with the multi-row UI; default prefix on dorm change unless user edited it.
5. e2e test + category unit tests.

**Relevant Context**
- [`src/app/dashboard/beds/page.tsx`](src/app/dashboard/beds/page.tsx) (`BulkBedForm`, ~lines 125–260)
- [`src/app/api/beds/bulk/route.ts`](src/app/api/beds/bulk/route.ts) (numbering logic, cube/dorm validation, dorm scope)
- Existing single-bed form remains for one-off edits.

**Implementation notes (for later sub-tasks, esp. 7, 8):**
- Pure planner: [`src/lib/bed-plan.ts`](src/lib/bed-plan.ts) (no Prisma/React imports, so usable in client + server). `planBedCategories(existingCount, newCount, finalTotal = existing + new)` -> `("lower_odd"|"upper_even"|"single")[]`; `planBulkBeds(rows, existingCountByCube, maxNumberByPrefix)` plans a whole submission (shared prefix numbering continues across rows; shared cube parity continues in row order, only the cube's true last bed can be the trailing `single`; `singleOnly` rows are all `single`). Tests: [`bed-plan.test.ts`](src/lib/__tests__/bed-plan.test.ts) (0+11, 10+1, 11+1, 4+3, ...).
- Validator: `bulkBedsSchema` + `MAX_BULK_BED_ROWS` in [`src/lib/validators.ts`](src/lib/validators.ts). Payload `{ rows: [{ dormCode, cubeId, count 1–200, prefix (trimmed, UPPERCASED, max 10), singleOnly? }] }`. Test: [`bulk-beds-schema.test.ts`](src/lib/__tests__/bulk-beds-schema.test.ts).
- Route: [`src/app/api/beds/bulk-multi/route.ts`](src/app/api/beds/bulk-multi/route.ts) (`POST /api/beds/bulk-multi`; the old `/api/beds/bulk` single-row route is untouched). Roles admin + dorm_master. Error contract: Zod -> `400 issues` (`rows.1.count`); dorm_master row outside `dormScope` -> `403 { rowErrors }` (all offending rows listed); unknown dorm / unknown cube / cube not in the row's dorm -> `409 { rowErrors: [{ index, field, message }] }` (fields `dormCode` / `cubeId`). Success `201 { created, beds }` via one `db.$transaction([bed.createMany, auditLog.create])`; AuditLog `action: "bulk_create_beds"`, `targetTable: "Beds"`, `rowCount`, `details.rows[]`. Prefix numbering is school-wide (same as the old route). Concurrent submissions are not locked; a duplicate `bedNo` would make the transaction fail with a 500 (no partial save).
- E2E: [`beds-bulk-multi.e2e-spec.ts`](src/app/api/__tests__/beds-bulk-multi.e2e-spec.ts). Gotcha: `tenantDb` turns `findUnique` into `findFirst`, so mock `user.findFirst` (not `findUnique`) for the dorm_master scope lookup.
- UI: `BulkBedForm` in [`src/app/dashboard/beds/page.tsx`](src/app/dashboard/beds/page.tsx) replaced the old single-row bulk form (header button now "Mass Add Beds"). Same row-form pattern as dorms (max 10, min 1, per-cell errors, draft key `beds-bulk`, `hasDraft` re-opens the panel on mount, `clearDraft` on save/confirmed cancel, in-page nav buttons use `blockNavigationIfUnsaved()`). Reusable for prefects: a `prefixEdited` flag stops auto-defaulting once the user edits a field; dirtiness is computed from a `dirtyView(row)` projection so auto-filled values do not count as user data (simpler than per-row `isRowDirty` baselines); cubes are cascaded per row via `/api/cubes?dormCode=` cached by dorm; the per-cube existing bed count comes from `/api/beds?cubeId=&limit=1` (`total`) and drives the live preview, which runs the same `planBulkBeds` (preview numbering assumes no existing beds with the prefix, so it is approximate).

**Status:** [x] done

---

### 5. Bulk Unassign (Bed Allocation)
**Intent:** Unassign many students at once.

**Expected Outcomes**
- Checkbox column + select-all in the allocation table; "Unassign selected" and an "Unassign all" option (all currently active allocations, respecting filters/dorm scope).
- Confirm modal showing count (and student list for selected) before executing.
- One transaction: set `endDate`, `isOccupied=false` for each bed, AuditLog row. History preserved.

**Todo List**
1. `bulkUnassignSchema` (assignIds[] or `all: true` with filters).
2. `POST /api/allocation/bulk-unassign` mirroring [`src/app/api/allocation/[id]/unassign/route.ts`](src/app/api/allocation/[id]/unassign/route.ts), with dorm scope enforcement.
3. UI: selection state, action bar, confirm modal component.
4. Tests.

**Relevant Context:** [`src/app/dashboard/allocation/page.tsx`](src/app/dashboard/allocation/page.tsx); existing modal pattern [`src/components/layout/LogoutModal.tsx`](src/components/layout/LogoutModal.tsx).

**Implementation notes (for sub-task 6):**
- Validator: `bulkUnassignSchema` + `MAX_BULK_UNASSIGN_IDS` (500) in [`src/lib/validators.ts`](src/lib/validators.ts). Body is exactly one of `{ assignIds: number[] }` (deduped) or `{ all: true, filters?: { dormCode?, class?, yearId? } }`; mixing both, neither, or `filters` with `assignIds` is a 400. Test: [`bulk-unassign-schema.test.ts`](src/lib/__tests__/bulk-unassign-schema.test.ts).
- Route: [`src/app/api/allocation/bulk-unassign/route.ts`](src/app/api/allocation/bulk-unassign/route.ts), `withErrorHandler` + `parseJsonBody`, admin + dorm_master. Returns `200 { unassigned, skipped: [{ assignId, reason }] }` with reason `not_found | already_closed | out_of_scope` (dorm_master out-of-scope ids are SKIPPED, not a 403). For `all: true`, a dorm_master filtering by an out-of-scope `dormCode` gets `403`; with no dorm filter the query is restricted to `dormScope`. Filter semantics mirror `GET /api/allocation`. One batch `db.$transaction([bedsAssignment.updateMany (endDate, where endDate null), bed.updateMany (isOccupied false), auditLog.create])`; no transaction/audit when nothing qualifies. AuditLog: `action: "bulk_unassign"`, `targetTable: "BedsAssignment"`, `rowCount`, `details { mode, filters, assignIds, stAdmNos, bedNos, skipped }`. Never deletes.
- E2E: [`allocation-bulk-unassign.e2e-spec.ts`](src/app/api/__tests__/allocation-bulk-unassign.e2e-spec.ts). Mock `user.findFirst` (not `findUnique`) for `dormScope`.
- Reusable modal: [`src/components/allocation/ConfirmModal.tsx`](src/components/allocation/ConfirmModal.tsx) (LogoutModal styling; Escape/backdrop cancel, disabled while `busy`). Props: `title, message, items?, maxVisible? (default 8, then "+N more"), confirmLabel, busyLabel?, destructive?, busy?, error?, onConfirm, onCancel`. It only takes plain strings and has no children slot, so the re-assign modal (per-row bed-type dropdowns, shortage warnings) will need either a `children` prop added to it or its own modal that copies the same shell/classes. Keep the parent in charge of `busy`/`error` state.
- Selection state shape in [`page.tsx`](src/app/dashboard/allocation/page.tsx): `selectedIds: Set<number>` of `assignId`s for the CURRENT page only (cleared by an effect on `[filterDorm, filterClass, filterYear, page]` and after a successful bulk action). Derived: `selectedAllocations = allocations.filter(a => selectedIds.has(a.assignId))` (full `Allocation` rows incl. `student.stAdmNo/cClass`, `bed.bedNo/bedCategory/dormCode`, which re-assign needs for the "keep category" proposal), `allOnPageSelected`, helpers `toggleOne(id)` / `toggleAll()`. Modal state: `bulkConfirm: "selected" | "all" | null`, `bulkBusy`, `bulkError`; result banner via `notice`. Checkbox column + action bar already exist, so re-assign can add a "Re-assign selected" button to the same action bar and reuse `selectedAllocations`. "Unassign all" is page-independent (server resolves the filter), whereas selection is page-local.

**Status:** [x] done

---

### 6. Bulk Re-assign (Bed Allocation)
**Intent:** Move ticked students to a new dorm while keeping bed type unless overridden.

**Expected Outcomes**
- Select students -> choose one target dorm -> modal proposes a vacant bed per student with the same category (lower stays lower, upper stays upper). Per-row dropdown overrides the category.
- Special students: only `single` first, then `lower_odd`; upper never offered.
- Student whose proposed bed cannot be found is flagged in the modal ("no vacant bed") and excluded/blocked until resolved.
- Confirm applies in one transaction: end old assignment, free old bed, create new assignment, occupy new bed, AuditLog. Re-validates at commit (beds not stolen), returning conflicts like `bulk/commit`.

**Todo List**
1. Pure proposal function `proposeReassignments(selected, targetBeds, overrides)` + unit tests (keeps type, special rule, shortage).
2. `POST /api/allocation/bulk-reassign/preview` (proposals, no writes) and `POST /api/allocation/bulk-reassign/commit` (validated writes), plus Zod schemas.
3. Confirm modal UI with per-row bed-type dropdown and shortage warnings.
4. Tests.

**Relevant Context:** [`src/app/api/allocation/bulk/commit/route.ts`](src/app/api/allocation/bulk/commit/route.ts) (re-validation + transaction pattern), single re-assign modal in the allocation page, helper from sub-task 3.

**Implementation notes (for sub-tasks 7, 8):**
- Pure logic: [`src/lib/reassign.ts`](src/lib/reassign.ts) — `proposeReassignments(selected, targetBeds, targetDormCode, overrides)` and `defaultReassignCategory`. Keeps the current category by default; per-student overrides; special students get `[single, lower_odd]` (default falls back single -> lower_odd, an explicit override does NOT silently fall back); non-special never `single`; a bed is never proposed twice; lowest bed number first; students already in the target dorm get `reason: "same_dorm"`, no vacant bed gets `reason: "no_vacant_bed"` (both have `bedNo: null` and block the commit). Tests: [`reassign.test.ts`](src/lib/__tests__/reassign.test.ts).
- Validators in [`src/lib/validators.ts`](src/lib/validators.ts): `bulkReassignPreviewSchema` (`assignIds`, `targetDormCode`, `overrides` keyed by assignId) and `bulkReassignCommitSchema` (`targetDormCode`, `moves: [{ assignId, bedNo }]`), `MAX_BULK_REASSIGN` = 500.
- Routes: [`preview`](src/app/api/allocation/bulk-reassign/preview/route.ts) (no writes; `200 { targetDormCode, proposals, skipped }`, skip reasons `not_found | already_closed | out_of_scope`; 403 if the target dorm is outside a dorm_master's scope; 400 for an unknown dorm) and [`commit`](src/app/api/allocation/bulk-reassign/commit/route.ts) (re-validates every move: allocation still open, source dorm in scope, bed in target dorm, vacant, status ok, `isBedCategoryAllowed`, no duplicate bed; ONE `$transaction` = close old assignments, free old beds, create new assignments with the same `yearId`, occupy new beds, one AuditLog `bulk_reassign`; `200 { reassigned, conflicts }`, `409` when nothing is valid). Valid moves are committed even if some conflict (same as `bulk/commit`).
- E2E: [`allocation-bulk-reassign.e2e-spec.ts`](src/app/api/__tests__/allocation-bulk-reassign.e2e-spec.ts). Mock `user.findFirst` for `dormScope`; `tenantDb` also turns `dorm.findUnique` into `findFirst`, so both are mocked.
- UI: "Re-assign selected (n)" in the action bar of [`page.tsx`](src/app/dashboard/allocation/page.tsx), reusing `selectedIds`. The preview endpoint is re-called whenever the target dorm or a per-row override changes, so the row dropdown re-proposes the bed. Confirm is disabled while any row is blocking. [`ConfirmModal`](src/components/allocation/ConfirmModal.tsx) gained `children`, `wide` and `confirmDisabled` props (the unassign usage is unchanged).
- Not changed: the existing single-student "Re-assign" panel (`AssignForm`) is untouched.
- Housekeeping: two earlier delegated attempts at this sub-task wrongly produced an unrelated `EqualizerLoader` (`src/components/ui/EqualizerLoader.tsx`, used by the bulk allocate page, plus `globals.css`). That is outside this plan; review or revert it separately.

**Status:** [x] done

---

### 7. Mass Prefect Allocation
**Intent:** Assign several prefects in one save.

**Expected Outcomes**
- Rows/columns form (student search, role name, scope; year selected once for the form), starts at 1 row, "+" to add up to 10, remove to min 1.
- Save submits all rows; duplicates inside the form or existing `(stAdmNo, yearId, roleName)` are reported per row. Confirmed: PARTIAL success for prefects (valid rows saved, failed rows reported with reasons and kept in the form); dorms and beds are ALL-OR-NOTHING.
- Unsaved-changes guard active.

**Todo List**
1. `bulkPrefectsSchema` (1–10 rows).
2. `POST /api/prefects/bulk` mirroring [`src/app/api/prefects/route.ts`](src/app/api/prefects/route.ts) validation (student active, year valid), single transaction, AuditLog.
3. Mass form UI reusing the existing student autocomplete from `AssignForm`.
4. Tests.

**Relevant Context:** [`src/app/dashboard/prefects/page.tsx`](src/app/dashboard/prefects/page.tsx) (`AssignForm`), Prisma `Prefect` unique key.

**Implementation notes (for sub-task 8):**
- Validator: `bulkPrefectsSchema` + `MAX_BULK_PREFECTS` (10) in [`src/lib/validators.ts`](src/lib/validators.ts). Payload `{ yearId, rows: [{ stAdmNo, roleName, scope }] }` (year chosen once; `yearId` coerced to a positive int; `stAdmNo`/`roleName` trimmed; `scope` is `dormitory | tuition | both`). Duplicates are intentionally NOT a schema error (partial success: the route reports them per row). Test: [`bulk-prefects-schema.test.ts`](src/lib/__tests__/bulk-prefects-schema.test.ts).
- Route: [`src/app/api/prefects/bulk/route.ts`](src/app/api/prefects/bulk/route.ts), `withErrorHandler` + `parseJsonBody`, roles admin + dorm_master (same as the single route, which has no dorm-scope rules). Per-row contract (PARTIAL success): `200 { saved, results: [{ index, ok: true } | { index, ok: false, message }] }` even when `saved` is 0. The codebase has no 207 convention, so 200 is used. `400` only for payload-shape errors (`issues` paths like `rows.1.scope`) or an unknown academic year (`issues: [{ path: "yearId" }]`). Row failures: student not found/not active, duplicate of an earlier row in the payload (same stAdmNo + roleName, case-insensitive; the earlier row is the one saved), existing `(schoolId, stAdmNo, yearId, roleName)`. Valid rows are created via one batch `db.$transaction([...prefect.create, auditLog.create])`; no transaction/audit when nothing is valid. AuditLog `action: "bulk_create_prefects"`, `targetTable: "Prefects"`, `rowCount` = saved rows, `details { yearId, prefects[], rejected }`. Note: an existing-role check is case-sensitive per the DB collation; the payload-duplicate check is case-insensitive.
- E2E: [`prefects-bulk.e2e-spec.ts`](src/app/api/__tests__/prefects-bulk.e2e-spec.ts) (auth, limits 1/10/11, invalid year, per-row duplicates, partial success, all-rows-failed, audit log, no leak on 500).
- UI: `BulkPrefectForm` + `StudentPicker` (per-row autocomplete, same `/api/students?status=active` lookup as `AssignForm`) in [`src/app/dashboard/prefects/page.tsx`](src/app/dashboard/prefects/page.tsx); "Mass Assign" header button next to the unchanged single `AssignForm`. Year dropdown is shared by the whole form. After a save: all rows saved -> `clearDraft` + panel closes; partial -> saved rows are removed from the form, failed rows stay with their reason under the student cell, the list refreshes and a green "N prefects saved" notice shows. Draft key `prefects-bulk` stores `{ yearId, rows }`; `hasDraft` re-opens the panel on mount; `clearDraft` on full success and confirmed cancel; `dirtyView` ignores the default scope and year. The prefects page has no in-page `router.push` nav buttons, so no `blockNavigationIfUnsaved()` call was needed there (the sidebar already uses it).

**Status:** [x] done

---

### 8. Docs and Validation
**Intent:** Keep project docs and the test report consistent and verify.

**Todo List**
1. Update README/docs mentions of FR-15 special bed rule and new mass endpoints.
2. Run `npm test`, typecheck and lint; fix failures.

**Result:** README (features + test suites list) and `docs/phase-2-dorm-master/MULTI_TENANCY.md` (route list) updated; FR-15 wording was already updated in Sub-task 3. `npm test` 305 passed / 1 skipped (24 suites), `npx tsc --noEmit` clean, `npm run lint` clean. `docs/TEST_REPORT.md` was NOT regenerated (it still reports the earlier 133-test run) — regenerate it before submission if it must match.

**Status:** [x] done

---

## Suggested Order
3 -> 2 -> 1 -> 4 -> 5 -> 6 -> 7 -> 8 (sub-task 3 is a dependency of 6; sub-task 2 is a dependency of 1, 4, 7).

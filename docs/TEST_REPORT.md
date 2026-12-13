# Test Report — Dorm-Master

**Date:** 2026-12-13
**Branch:** docs/resubmission-fixes
**Commit at time of run:** `ad5a558c979b53fa53547f3778df302b5033e5f7` *(this file is added in a later commit on the same branch; see `git log` for the exact SHA of the docs commit)*

---

## How to reproduce

```bash
npm test            # all tests, no coverage
npm run test:cov    # all tests with coverage report
```

No environment variables are required except for the integration test (see below).

---

## Full run summary (`npm run test:cov`)

| Metric | Value |
|---|---|
| **Test suites passed** | 12 |
| **Test suites skipped** | 1 (see note) |
| **Tests passed** | 133 |
| **Tests skipped** | 1 |
| **Tests failed** | 0 |
| **Total tests** | 134 |

> **Skipped suite:** `src/lib/__tests__/tenancy.integration.test.ts` — skipped automatically when `TEST_DATABASE_URL` is not set. It tests real Prisma tenant isolation against a live database. Set `TEST_DATABASE_URL` to a disposable test database to run it.

---

## Test files

| File | Type | Tests | Purpose |
|---|---|---|---|
| `src/lib/__tests__/allocator.spec.ts` | unit spec | 7 | Bulk bed allocation algorithm: stream interleaving, fallback, 3-bed gap, determinism |
| `src/lib/__tests__/bulk-validation.spec.ts` | unit spec | 34 | Pure row validation helpers: required fields, CBC/8-4-4 rules, case sensitivity, within-file duplicate gap, tenant-scoping of findDuplicateRows |
| `src/lib/__tests__/checkDormScope.test.ts` | unit test | — | `checkDormScope` auth helper |
| `src/lib/__tests__/getSessionRole.test.ts` | unit test | — | `getSessionRole` auth helper |
| `src/lib/__tests__/requireRole.test.ts` | unit test | — | `requireRole` auth helper |
| `src/lib/__tests__/roleMapping.test.ts` | unit test | — | Role-to-string mapping |
| `src/lib/__tests__/reportFrame.test.ts` | unit test | — | Report frame utilities |
| `src/lib/__tests__/tenantDb.test.ts` | unit test | — | `tenantDb` proxy: `schoolId` injection, isolation violation throw, non-tenant models, `$transaction` passthrough |
| `src/lib/__tests__/tenancy.integration.test.ts` | integration | — | Live DB tenant isolation (requires `TEST_DATABASE_URL`) — **skipped without env var** |
| `src/app/api/__tests__/health.e2e-spec.ts` | e2e spec | 9 | `GET /api/health`: public access (no session), response shape, env var fallbacks, no secrets leaked |
| `src/app/api/__tests__/bulk.e2e-spec.ts` | e2e spec | 20 | `POST /api/students/bulk`: auth (401/403), duplicates skipped, tenant scoping, body `schoolId` ignored, within-file duplicate gap documented |
| `src/app/api/__tests__/bulk-delete.e2e-spec.ts` | e2e spec | 16 | `DELETE /api/students/bulk-delete`: admin-only (403 for dorm_master/super_admin), dependent records deleted, beds freed, audit log, tenant scoping, input validation |
| `src/app/api/__tests__/routes.e2e-spec.ts` | e2e spec | 21 | Allocation, promote/demote/archive, student CRUD, RBAC, audit logging, privacy, tenant isolation |

---

## Coverage for key modules

| Module | Stmts | Branch | Funcs | Lines |
|---|---|---|---|---|
| `src/lib/students/bulk-validation.ts` | 100% | 89.28% | 100% | 100% |
| `src/lib/allocator.ts` | 93.6% | 80.35% | 100% | 95.14% |
| `src/app/api/health/route.ts` | 100% | 100% | 100% | 100% |
| `src/app/api/students/bulk/route.ts` | 100% | 64.28% | 100% | 100% |
| `src/app/api/students/bulk-delete/route.ts` | 100% | 100% | 100% | 100% |
| All files combined | 78.81% | 52.49% | 80.18% | 79.97% |

> **Branch coverage note for `bulk/route.ts`:** the uncovered branch (line 78) is the `isCBC` flag path for `assessmentNo` in `createMany.data`; the `isCBC = false` path (8-4-4 classes) is not exercised by the current route-level tests. The logic itself is covered by `bulk-validation.spec.ts`.
>
> **Branch coverage note for `bulk-validation.ts`:** lines 78–80 are the `assessmentNo` passthrough for non-required classes (G10, F3, F4). These are exercised in the spec but the branch-coverage tool marks them partially due to the `|| undefined` short-circuit; all meaningful cases are tested.

---

## Known gaps documented in tests

| Gap | Location | Test that proves it |
|---|---|---|
| Within-file duplicate admission numbers are not detected | `validateBulkRows` in `bulk-validation.ts` | `bulk-validation.spec.ts` → "DOCUMENTS GAP: both rows with the same stAdmNo pass validateBulkRows" |
| `createMany({ skipDuplicates: true })` silently drops the second occurrence — not counted in `skipped` or `errors` | `bulk/route.ts` lines 115–127 | `bulk.e2e-spec.ts` → "DOCUMENTS GAP: two rows with the same stAdmNo..." |

**Proposed fix (awaiting approval):** Add a `seenInFile Set<string>` inside `validateBulkRows`. If `admNo` is already in the set, push an error with reason `"ADMNO already in this upload — only the first occurrence is kept"` and skip the row (first occurrence kept, later ones become errors). This is a behaviour change requiring explicit approval before implementation.

---

## Subscription / module gating

No subscription or module-access check exists in any school-staff API route or dashboard page. Subscription data is managed exclusively through the super-admin API (`/api/super-admin/schools/[id]/subscriptions`) and is never read by the tenant (school) routes. The demo school cannot be blocked by a subscription check.

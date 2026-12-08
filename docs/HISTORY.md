# Project History

## `feat/multi-school-tenancy` — Multi-School Tenanted Architecture

- Added `School` tenant root model and `SchoolStatus` enum (`active` / `suspended`) in `prisma/schema.prisma`.
- Added `schoolId` to all 13 tenant tables (`User.schoolId` nullable at DB level for a future super-admin role) with composite natural keys (`Student`, `Dorm`, `Bed`), composite foreign keys, and `schoolId`-leading indexes.
- Added `schoolId` to `SessionPayload` JWT claims (`src/lib/session.ts`) and `getTenantContext()` / `requireTenantContext()` in `src/lib/auth.ts`.
- Replaced raw `prisma` export with `unsafeDb` and `tenantDb(schoolId)` in `src/lib/db.ts`, enforced by ESLint `no-restricted-imports` in `.eslintrc.json`.
- Converted all 44 tenant-scoped API routes and `src/app/dashboard/students/[id]/page.tsx` to `tenantDb(ctx.schoolId)`.
- Added `getCurrentSchool()` (`src/lib/school.ts`), dynamic school identity in the dashboard header, and an admin-only School Profile page (`/dashboard/admin/school`, `GET`/`PATCH /api/admin/school`).
- Unified all 7 reports, print views, Excel exports, and password-reset email footers via `src/lib/report-frame.ts` and `src/config/brand.ts` (`"Powered by Dorm-Master"`).
- Added CLI onboarding script `scripts/create-school.ts`, updated `prisma/seed.ts` for two fictional demo schools, added unit/e2e/integration tests, and added a MySQL 8.0 service container to `.github/workflows/ci.yml`.

# Multi-Tenancy Architecture Design (`Dorm-Master`)

> **Status:** Implemented on `feat/multi-school-tenancy` (pending DB rollout and pilot data backfill)
>
> **Scope:** Database- and application-level multi-school isolation in Dorm-Master using a shared database, shared schema, and `schoolId` tenant discriminator on all tenant tables. A future super-admin platform is out of scope for this work, though `User.schoolId` is kept nullable at the database level so it is not blocked.
>
> **Important Note on Existing Data:** Migrating the existing pilot school's production data (Kigumo Bendera Senior School) into a `School` record and backfilling `schoolId` is a **separate later task** and is intentionally excluded from this implementation.
>
> **Data-Protection Note:** Onboarding a real second school requires data-protection steps (tenant data processing agreement, backup/restore isolation review, and retention/access controls — `TODO(frank)`).

---

## 1. Current Schema Inventory

All models currently live in `prisma/schema.prisma` with `provider = "mysql"` (TiDB/MySQL) and default `relationMode` (standard foreign keys, unchanged).

| Model (`@@map`) | Current Primary Key | Current Unique Constraints | Current Indexes |
| --- | --- | --- | --- |
| `AcademicYear` (`AcademicYear`) | `yearId` (`Int @id @default(autoincrement())`) | `label` (`@unique`) | — |
| `Student` (`Students`) | `stAdmNo` (`String @id @db.VarChar(20)`) | — | `[cClass, stream]`, `[status]`, `[yearId]`, `[assessmentNo]`, `[requiresSingleBed]` |
| `Dorm` (`Dorms`) | `dormCode` (`String @id @db.VarChar(20)`) | — | — |
| `Cube` (`Cubes`) | `cubeId` (`Int @id @default(autoincrement())`) | — | `[dormCode]` |
| `Bed` (`Beds`) | `bedNo` (`String @id @db.VarChar(20)`) | — | `[dormCode, isOccupied]`, `[dormCode, cubeId]`, `[cubeId]`, `[bedCategory, isOccupied, dormCode]` |
| `BedsAssignment` (`BedsAssignment`) | `assignId` (`Int @id @default(autoincrement())`) | — | `[stAdmNo, endDate]`, `[bedNo, endDate]`, `[yearId]` |
| `DormSecretary` (`DormSecretaries`) | `id` (`Int @id @default(autoincrement())`) | `[stAdmNo, yearId, role]` | `[dormCode, yearId]` |
| `Prefect` (`Prefects`) | `id` (`Int @id @default(autoincrement())`) | `[stAdmNo, yearId, roleName]` | `[yearId]` |
| `CleaningArea` (`CleaningAreas`) | `id` (`Int @id @default(autoincrement())`) | `name` (`@unique`) | — |
| `CleaningGroup` (`CleaningGroups`) | `id` (`Int @id @default(autoincrement())`) | `[areaId, yearId, groupName]` | `[areaId, yearId]` |
| `CleanerAssignment` (`CleanerAssignments`) | `id` (`Int @id @default(autoincrement())`) | `[stAdmNo, yearId]` | `[groupId, yearId]` |
| `AuditLog` (`AuditLog`) | `id` (`Int @id @default(autoincrement())`) | — | `[timestamp]`, `[userId]` |
| `User` (`Users`) | `id` (`Int @id @default(autoincrement())`) | `email` (`@unique`) | — |

---

## 2. Proposed Multi-Tenant Schema

### 2.1 New Model: `School` (`Schools`)

New enum: `SchoolStatus` (`active`, `suspended`).

| Field | Type & Attributes | Notes |
| --- | --- | --- |
| `id` | `Int @id @default(autoincrement())` | Surrogate tenant key |
| `name` | `String @db.VarChar(150)` | Display name |
| `slug` | `String @unique @db.VarChar(100)` | URL-safe unique identifier |
| `code` | `String @unique @db.VarChar(20)` | Short unique school code |
| `motto` | `String? @db.VarChar(255)` | Nullable |
| `address` | `String? @db.VarChar(255)` | Nullable |
| `phone` | `String? @db.VarChar(50)` | Nullable |
| `email` | `String? @db.VarChar(255)` | Nullable |
| `status` | `SchoolStatus @default(active)` | `active` / `suspended` |
| `createdAt` | `DateTime @default(now())` | |
| `updatedAt` | `DateTime @updatedAt` | |

### 2.2 Tenant Models (`schoolId`, Composite Keys, Relations, and Indexes)

Every tenant table receives `schoolId Int` (except `User`, where `schoolId Int?` is nullable at the DB level for a future super admin, but required by the application for `admin` and `dorm_master`). All foreign keys to natural-key or surrogate-key tenant tables become **composite foreign keys** including `schoolId` so cross-school relations are impossible at the database level. All secondary indexes lead with `schoolId`.

| Model | Proposed PK | Proposed Unique Constraints | Proposed Indexes | Proposed Composite / Tenant Relations |
| --- | --- | --- | --- | --- |
| `AcademicYear` | `yearId` (`@id @default(autoincrement())`) | `@@unique([schoolId, yearId])`, `@@unique([schoolId, label])` | `@@index([schoolId])` | `school` (`schoolId -> School.id`) |
| `Student` | `@@id([schoolId, stAdmNo])` | — | `@@index([schoolId, cClass, stream])`, `@@index([schoolId, status])`, `@@index([schoolId, yearId])`, `@@index([schoolId, assessmentNo])`, `@@index([schoolId, requiresSingleBed])` | `school` (`schoolId -> School.id`); `year` (`[schoolId, yearId] -> AcademicYear[schoolId, yearId]`) |
| `Dorm` | `@@id([schoolId, dormCode])` | — | `@@index([schoolId])` | `school` (`schoolId -> School.id`) |
| `Cube` | `cubeId` (`@id @default(autoincrement())`) | `@@unique([schoolId, cubeId])` | `@@index([schoolId, dormCode])` | `school` (`schoolId -> School.id`); `dorm` (`[schoolId, dormCode] -> Dorm[schoolId, dormCode]`) |
| `Bed` | `@@id([schoolId, bedNo])` | — | `@@index([schoolId, dormCode, isOccupied])`, `@@index([schoolId, dormCode, cubeId])`, `@@index([schoolId, cubeId])`, `@@index([schoolId, bedCategory, isOccupied, dormCode])` | `school` (`schoolId -> School.id`); `dorm` (`[schoolId, dormCode] -> Dorm[schoolId, dormCode]`); `cube` (`[schoolId, cubeId] -> Cube[schoolId, cubeId]`) |
| `BedsAssignment` | `assignId` (`@id @default(autoincrement())`) | — | `@@index([schoolId, stAdmNo, endDate])`, `@@index([schoolId, bedNo, endDate])`, `@@index([schoolId, yearId])` | `school` (`schoolId -> School.id`); `student` (`[schoolId, stAdmNo] -> Student[schoolId, stAdmNo]`); `bed` (`[schoolId, bedNo] -> Bed[schoolId, bedNo]`); `academicYear` (`[schoolId, yearId] -> AcademicYear[schoolId, yearId]`) |
| `DormSecretary` | `id` (`@id @default(autoincrement())`) | `@@unique([schoolId, stAdmNo, yearId, role])` | `@@index([schoolId, dormCode, yearId])` | `school` (`schoolId -> School.id`); `student` (`[schoolId, stAdmNo] -> Student[schoolId, stAdmNo]`); `dorm` (`[schoolId, dormCode] -> Dorm[schoolId, dormCode]`); `academicYear` (`[schoolId, yearId] -> AcademicYear[schoolId, yearId]`) |
| `Prefect` | `id` (`@id @default(autoincrement())`) | `@@unique([schoolId, stAdmNo, yearId, roleName])` | `@@index([schoolId, yearId])` | `school` (`schoolId -> School.id`); `student` (`[schoolId, stAdmNo] -> Student[schoolId, stAdmNo]`); `academicYear` (`[schoolId, yearId] -> AcademicYear[schoolId, yearId]`) |
| `CleaningArea` | `id` (`@id @default(autoincrement())`) | `@@unique([schoolId, id])`, `@@unique([schoolId, name])` | `@@index([schoolId])` | `school` (`schoolId -> School.id`) |
| `CleaningGroup` | `id` (`@id @default(autoincrement())`) | `@@unique([schoolId, id])`, `@@unique([schoolId, areaId, yearId, groupName])` | `@@index([schoolId, areaId, yearId])` | `school` (`schoolId -> School.id`); `area` (`[schoolId, areaId] -> CleaningArea[schoolId, id]`); `academicYear` (`[schoolId, yearId] -> AcademicYear[schoolId, yearId]`); `supervisor` (`[schoolId, supervisorAdmNo] -> Student[schoolId, stAdmNo]`) |
| `CleanerAssignment` | `id` (`@id @default(autoincrement())`) | `@@unique([schoolId, stAdmNo, yearId])` | `@@index([schoolId, groupId, yearId])` | `school` (`schoolId -> School.id`); `student` (`[schoolId, stAdmNo] -> Student[schoolId, stAdmNo]`); `group` (`[schoolId, groupId] -> CleaningGroup[schoolId, id]`); `academicYear` (`[schoolId, yearId] -> AcademicYear[schoolId, yearId]`) |
| `AuditLog` | `id` (`@id @default(autoincrement())`) | — | `@@index([schoolId, timestamp])`, `@@index([schoolId, userId])` | `school` (`schoolId -> School.id`) |
| `User` | `id` (`@id @default(autoincrement())`) | `email` (`@unique`, globally unique) | `@@index([schoolId])` | `school` (`schoolId -> School.id`, optional `School?`) |

---

## 3. Codebase Inventory: Files Touching Tenant Models

### 3.1 Lib Modules
- `src/lib/db.ts` — exports raw `prisma` client (will export `unsafeDb` and `tenantDb(schoolId)`).
- `src/lib/session.ts` — `SessionPayload` JWT claims (`createSessionCookie`, `getSession`); will carry `schoolId`.
- `src/lib/auth.ts` — `getSessionDormScope()` queries `prisma.user`; will add `getTenantContext()` returning `{ userId, role, schoolId, dormScope }`.

### 3.2 Server Components
- `src/app/dashboard/students/[id]/page.tsx` — `generateMetadata` and `EditStudentPage` query `Student` directly via Prisma.
- *(Note: Other `src/app/dashboard/**` pages are client components or static wrappers that fetch from `/api/*`.)*

### 3.3 API Route Handlers
**Auth routes (allowlisted for `unsafeDb` where lookup precedes session):**
- `src/app/api/auth/login/route.ts` (`User` lookup by globally unique `email`)
- `src/app/api/auth/reset-request/route.ts` (`User` lookup & token update by `email`; reads `School` for email footer)
- `src/app/api/auth/reset-confirm/route.ts` (`User` lookup by `resetToken` & password update)

**Tenant-scoped API routes (to be converted to `tenantDb(ctx.schoolId)`):**
- **Academic Years:** `src/app/api/academic-years/route.ts`, `src/app/api/academic-years/[yearId]/route.ts`
- **Admin:** `src/app/api/admin/archive/route.ts`, `src/app/api/admin/audit/route.ts`, `src/app/api/admin/demote/route.ts`, `src/app/api/admin/preview/route.ts`, `src/app/api/admin/promote/route.ts`, `src/app/api/admin/users/route.ts`, `src/app/api/admin/users/[id]/route.ts`
- **Allocation:** `src/app/api/allocation/route.ts`, `src/app/api/allocation/special/route.ts`, `src/app/api/allocation/[id]/unassign/route.ts`, `src/app/api/allocation/bulk/preview/route.ts`, `src/app/api/allocation/bulk/commit/route.ts`, `src/app/api/allocation/bulk-unassign/route.ts`, `src/app/api/allocation/bulk-reassign/preview/route.ts`, `src/app/api/allocation/bulk-reassign/commit/route.ts`
- **Analytics:** `src/app/api/analytics/route.ts`
- **Beds:** `src/app/api/beds/route.ts`, `src/app/api/beds/[id]/route.ts`, `src/app/api/beds/bulk/route.ts`, `src/app/api/beds/bulk-multi/route.ts`
- **Cleaners & Cleaning Areas/Groups:** `src/app/api/cleaner-assignments/route.ts`, `src/app/api/cleaner-assignments/[id]/route.ts`, `src/app/api/cleaner-assignments/mass-assign/route.ts`, `src/app/api/cleaner-assignments/mass-unassign/route.ts`, `src/app/api/cleaning-areas/route.ts`, `src/app/api/cleaning-areas/[id]/route.ts`, `src/app/api/cleaning-areas/bulk-create/route.ts`, `src/app/api/cleaning-groups/route.ts`, `src/app/api/cleaning-groups/[id]/route.ts`
- **Cubes:** `src/app/api/cubes/route.ts`, `src/app/api/cubes/[id]/route.ts`, `src/app/api/cubes/bulk/route.ts`
- **Dorms:** `src/app/api/dorms/route.ts`, `src/app/api/dorms/[id]/route.ts`, `src/app/api/dorms/bulk/route.ts`
- **Prefects:** `src/app/api/prefects/route.ts`, `src/app/api/prefects/[id]/route.ts`, `src/app/api/prefects/bulk/route.ts`
- **Reports & Export:** `src/app/api/reports/[report]/route.ts`, `src/app/api/reports/[report]/export/route.ts`
- **Secretaries:** `src/app/api/secretaries/route.ts`, `src/app/api/secretaries/[id]/route.ts`
- **Students:** `src/app/api/students/route.ts`, `src/app/api/students/[id]/route.ts`, `src/app/api/students/bulk/route.ts`, `src/app/api/students/bulk-delete/route.ts`, `src/app/api/students/bulk-reassign-year/route.ts`, `src/app/api/students/streams-classes/route.ts`

---

## 4. Risks & Mitigations

1. **Composite Primary & Unique Key Changes (`Student`, `Dorm`, `Bed`):**
   Changing `@id` on `Student` (`stAdmNo`), `Dorm` (`dormCode`), and `Bed` (`bedNo`) to composite `@@id([schoolId, ...])` changes Prisma's generated `WhereUniqueInput` types (e.g. `where: { schoolId_stAdmNo: { schoolId, stAdmNo } }`). Every `findUnique`, `update`, `delete`, and `upsert` on these models must be updated or routed through `tenantDb(schoolId)`.
   *Mitigation:* `prisma generate` + `npx tsc --noEmit` will surface every affected call site, and the `tenantDb` extension will inject `schoolId` into composite keys or convert single-field unique lookups to scoped `findFirst` / `updateMany` / `deleteMany` where appropriate.
2. **Existing Sessions:**
   Existing `kbss_session` JWT cookies issued before this change do not contain `schoolId`.
   *Mitigation:* `getTenantContext()` will reject any session missing `schoolId` for `admin` or `dorm_master` with `401 Unauthorized` (or redirect to `/login` in server components), forcing a clean re-login.
3. **Existing Production Data & Schema Migration:**
   Adding a non-nullable `schoolId` column and composite PKs/FKs to populated tables cannot be applied directly via `prisma db push` without first creating a `School` row and backfilling `schoolId`.
   *Mitigation:* Migrating the existing pilot school's data (Kigumo Bendera Senior School) is explicitly a **separate later task**. Schema changes will first be validated against a fresh/new database.
4. **Hard-Coded School Branding:**
   On `main`, school-specific strings (`"Kigumo Bendera Senior School"`, `"Kigumo Bendera Dorms"`) are currently hard-coded in layouts, pages, email templates, and Excel exports rather than a single `src/config/school.ts` file.
   *Mitigation:* Phase 4–5 will centralize school identity via `getCurrentSchool()` and a shared report/print/export header/footer helper while keeping login and public pages Dorm-Master branded.
5. **Relational Integrity in TiDB / MySQL:**
   Composite foreign keys require an explicit `@unique([schoolId, ...])` or `@@id([schoolId, ...])` on the referenced parent table (`AcademicYear`, `Cube`, `CleaningArea`, `CleaningGroup`). `prisma/schema.prisma` must keep its current `relationMode`.

---

## 5. Isolation Guarantees

1. **Session-Derived Tenant Context:** `getTenantContext()` (`src/lib/auth.ts`) reads `schoolId` strictly from the signed HS256 `kbss_session` JWT (`src/lib/session.ts`). Request query params, route params, and JSON request bodies never supply `schoolId`. Sessions without a valid `schoolId` for `admin` or `dorm_master` are rejected (`401`).
2. **Scoped Prisma Client (`tenantDb(schoolId)`):** `src/lib/db.ts` exports the raw client only as `unsafeDb` and wraps all tenant queries via `tenantDb(schoolId)`:
   - `findMany`, `findFirst`, `findFirstOrThrow`, `count`, `aggregate`, `groupBy` automatically inject `where.schoolId`.
   - `findUnique` / `findUniqueOrThrow` enforce `schoolId` inside `schoolId_*` composite keys or convert single-key lookups to scoped `findFirst` / `findFirstOrThrow`.
   - `create` / `createMany` set `data.schoolId = schoolId` and throw on any mismatching `schoolId`.
   - `update`, `updateMany`, `delete`, `deleteMany`, `upsert` scope `where` to `schoolId` and strip any client-supplied `data.schoolId`.
   - Raw SQL methods (`$queryRaw`, `$executeRaw`, `$queryRawUnsafe`, `$executeRawUnsafe`) are not exposed and throw if accessed.
   - `$transaction` callbacks receive a scoped `tx`, and batch arrays execute pre-scoped operations.
3. **Database-Level Composite Foreign Keys:** Composite primary/unique keys (`@@id([schoolId, stAdmNo])`, `@@id([schoolId, dormCode])`, `@@id([schoolId, bedNo])`, `@@unique([schoolId, yearId])`, etc.) and composite foreign keys make cross-school relations impossible even at the SQL layer.
4. **ESLint Enforcement:** `.eslintrc.json` forbids importing `unsafeDb` under `src/app/api`, `src/app/dashboard`, and `src/components` except for the three allowlisted auth routes (`login`, `reset-request`, `reset-confirm`).

---

## 6. Checklist for Adding a New Tenant Table Safely

1. Add `schoolId Int` (and relation `school School @relation(fields: [schoolId], references: [id])`) to the model in `prisma/schema.prisma`.
2. Make natural keys composite (`@@id([schoolId, ...])`) or add `@@unique([schoolId, id])` if child tables will reference it.
3. Scope all `@unique` constraints with `schoolId` (`@@unique([schoolId, ...])`), and lead all `@@index` definitions with `schoolId`.
4. Use composite foreign keys (`fields: [schoolId, fkId], references: [schoolId, pkId]`) for every relation to another tenant table.
5. Add the Prisma model name (PascalCase) to `TENANT_MODELS` in `src/lib/db.ts`.
6. Use `requireTenantContext(...)` + `tenantDb(ctx.schoolId)` in all routes/server components touching the model; never import `unsafeDb`.
7. Add unit tests in `src/lib/__tests__/tenantDb.test.ts` and route isolation tests in `src/app/api/__tests__/routes.e2e-spec.ts`.

---

## 7. Known Limits

- **No Super-Admin Portal Yet:** `User.schoolId` is nullable in the schema to avoid blocking a future super-admin role, but no super-admin UI or cross-school API exists yet.
- **School Onboarding via CLI Only:** New schools are provisioned with `scripts/create-school.ts` (`ALLOW_WRITE=true`).
- **Pilot Data Migration Pending:** Existing single-tenant production data for Kigumo Bendera Senior School requires a dedicated backfill script before pointing Production at the new schema (`TODO(frank)`).
- **Email Uniqueness:** `Users.email` is globally unique, so a staff member cannot reuse the exact same email address across two different schools.


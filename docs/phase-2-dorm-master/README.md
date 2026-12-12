# Phase 2 — Dorm-Master (`dorm-master`)

> **Status:** Active — in production
>
> **Transition from:** Phase 1 (`kbss-dorm-system`) single-school pilot
>
> **Repo name:** `dorm-master` (renamed from `kbss-dorm-system`)
>
> **Package name:** `dorm-master`

---

## Why Phase 2 Was Necessary

Phase 1 successfully replaced the KBSS MS Access database, but its hard-wired
single-school design created a ceiling. Five forces drove the transition:

### 1. Other Schools Needed the Same Solution

Word spread from Kigumo Bendera Senior School. Other boarding schools in the region had
the same MS Access problem. The Phase 1 architecture literally could not support a second
school — not because of capacity, but because there was no data model for it. Every
database table assumed there was only one school in existence.

### 2. The Database Had No Tenant Concept

Without a `School` model and a `schoolId` discriminator on every table, two schools
would collide:
- Student admission number `001` at School A and `001` at School B would clash
- Dorm code `NORTH` at School A and `NORTH` at School B would be the same row
- There was no way to give School B its own admin without it seeing School A's data

### 3. School Identity Was Hardcoded

The school name, motto, logo, and email domain were embedded in:
- `src/config/school.ts`
- Report print headers and Excel export footers
- Password reset email templates
- Dashboard layout headers

Onboarding a new school would have required editing source code and redeploying.

### 4. No Platform-Level Management

There was no way to:
- Create a new school without touching the database directly
- Suspend or deactivate a school
- See how schools were performing across the platform
- Manage subscriptions or access control at the platform level

### 5. Commercial Viability Required Multi-Tenancy

To grow beyond a single-school pilot into a sustainable product, the system needed:
- Per-school subscription billing
- A platform owner dashboard (super-admin)
- Module-based feature gating so schools pay for what they use
- The ability to onboard schools without developer involvement

---

## What Changed in Phase 2

### Database & Schema

| Change | Detail |
|---|---|
| New `School` model | Tenant root — every other table now belongs to a `School` |
| `schoolId` on all 13 tenant tables | Composite natural keys (`Student`, `Dorm`, `Bed`) prevent cross-school data collisions at the DB layer |
| `Subscription` model | Tracks which modules each school has active, their tier, and expiry |
| `Coupon` and `CouponRedemption` models | Platform-wide discount and free-trial coupon system |
| `enabledModules`, `studentQuota`, `forceLogoutAt` on `School` | Per-school feature flags, billing tier limits, and instant session invalidation |
| `super_admin` role added to `UserRole` enum | Platform owner role with `schoolId = null` |
| Versioned Prisma migrations | Replaced `prisma db push` with `prisma migrate` for safe production schema changes |

### Application Architecture

| Change | Detail |
|---|---|
| `tenantDb(schoolId)` | Prisma proxy that automatically scopes ALL queries to the session's school — no route can read another school's data |
| `unsafeDb` | Raw Prisma client, restricted to auth routes and super-admin routes only (ESLint enforced) |
| `schoolId` in JWT session | Every session now carries the school the user belongs to |
| `requireTenantContext()` | Replaces `requireRole()` — validates session, role, AND schoolId in one call |
| `forceLogoutAt` enforcement | Super-admin can instantly invalidate all sessions for a school |
| React `cache()` for DB lookups | Prevents connection pool exhaustion by deduplicating per-request DB calls |

### New Features

| Feature | Description |
|---|---|
| **Super-Admin Dashboard** (`/super-admin/`) | Platform owner panel: manage schools, view KPIs, audit logs, grant subscriptions |
| **Create School** | Super-admin web UI to create a new school with its first admin account |
| **Force Logout** | Instantly invalidate all sessions for a school (e.g. on suspension) |
| **School Export** | Download a school's student data as CSV |
| **Coupon System** | Create `percent_off`, `fixed_off`, and `free_trial` coupons for checkout discounts |
| **Subscription Management** | Manually grant or extend subscriptions per school per module |
| **Platform Activity Feed** | Live audit log across all schools for the super-admin |
| **`create-super-admin` script** | Terminal bootstrap script to create the first platform owner account |

### Pricing & Modules

The system now has two purchasable modules, priced per school size, billed yearly:

| Module | Key |
|---|---|
| Digital Dorm Management | `dorm_management` |
| Digital Duty Roster Management | `duty_roster` |

Tier names (Sprout → Growth → Academy → Campus → Enterprise) replace the old concept
of a single school with unlimited access. See [`dorm-master-platform-plan.md`](dorm-master-platform-plan.md)
for the full pricing tables.

Payment is processed via **IntaSend** (M-Pesa, card, bank transfer) — Kenya-native
payment gateway replacing the original Stripe design intention.

---

## Phase 2 Document Index

| File | Description |
|---|---|
| [`dorm-master-platform-plan.md`](dorm-master-platform-plan.md) | **Master build plan** — Tracks A, B, C with full todo lists and statuses |
| [`ADR.md`](ADR.md) | Architecture Decision Records ADR-06 to ADR-12 for Phase 2 decisions |
| [`HISTORY.md`](HISTORY.md) | Git-level changelog of the multi-tenancy refactor |
| [`MULTI_TENANCY.md`](MULTI_TENANCY.md) | Deep-dive into the tenant isolation architecture (`tenantDb`, `schoolId`, composite keys) |
| [`PITCH.md`](PITCH.md) | 2-minute capstone pitch outline for the project |

---

## Migration Notes (Phase 1 → Phase 2)

### What stays the same
- All existing Phase 1 features work identically for school admins and dorm masters
- The UI style (navy/amber/neutral palette, same Tailwind classes) is unchanged
- The `dorm_master_session` JWT cookie name is unchanged
- All 46 existing API routes still work — only their internal `tenantDb` scoping was added

### What breaks on upgrade
- Old `kbss_session` cookies (Phase 1) are invalid — users must log in again after upgrade
- `src/config/school.ts` is no longer the source of school identity — school data comes from the database
- Scripts that worked with the old single-school schema need `schoolId` added

### How an existing Phase 1 school is migrated
1. Create a `School` row for the existing school
2. Backfill `schoolId` on all existing data rows
3. Create an admin `User` row linked to the school
4. Run `prisma migrate deploy` against the production database
5. Use `npm run bootstrap:super-admin` to create the platform owner account

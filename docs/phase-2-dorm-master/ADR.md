# Architecture Decision Records — Phase 2 (Dorm-Master)

> Phase 1 ADRs (ADR-01 through ADR-05) are in [`../SYSTEM_DESIGN.md`](../SYSTEM_DESIGN.md).
> This file covers decisions made during and after the Phase 2 platform transition.

---

## ADR-06 — Shared Database, Shared Schema Multi-Tenancy (Row-Level Isolation)

**Decision:** Use a single shared TiDB database with a `schoolId` discriminator column
on every tenant table, enforced by a Prisma proxy (`tenantDb(schoolId)`).

**Alternatives considered:**
- Separate database per school — rejected: too expensive on TiDB Serverless, complex to manage
- Separate schema per school — rejected: not supported by TiDB in a practical way
- Separate table prefix per school — rejected: incompatible with Prisma

**Reasons for decision:**
- TiDB Serverless pricing is per-cluster; one cluster for all schools is most cost-effective
- Prisma's `$extends` API allows transparent query scoping without changing any route code
- Composite primary keys (`@@id([schoolId, stAdmNo])`) enforce isolation at the DB layer
- All 46 existing routes were migrated without changing their logic — only the client changed

**Trade-offs:**
- A bug in `tenantDb` could theoretically expose cross-school data — mitigated by unit tests
  and ESLint restrictions on `unsafeDb` imports
- Schema changes affect all schools simultaneously — mitigated by versioned migrations

---

## ADR-07 — `super_admin` Role with `schoolId = null`

**Decision:** Add `super_admin` as a fourth `UserRole` enum value. Super-admin accounts
have `schoolId = null` — they do not belong to any school.

**Reasons for decision:**
- Reuses the existing `Users` table and authentication flow
- `tenantDb` already throws on `schoolId <= 0`, so super-admin routes naturally cannot
  use it — they must use `unsafeDb` explicitly
- `SessionPayload.schoolId` was already typed as `number | null`, so no breaking change
- The only way to create a super-admin account is via `npm run bootstrap:super-admin` —
  it cannot be done through the web UI, preventing privilege escalation

---

## ADR-08 — `forceLogoutAt` on School (Session Invalidation)

**Decision:** Add a `forceLogoutAt DateTime?` field to the `School` model. When set,
any session issued before this timestamp is considered invalid.

**Problem it solves:** When a school is suspended or force-logged-out by the super-admin,
existing JWT cookies remain valid until their 8-hour expiry. Without `forceLogoutAt`,
suspended school staff could continue using the app for up to 8 hours.

**Implementation:**
- Middleware cannot check `forceLogoutAt` (Edge Runtime, no PrismaClient)
- Check runs in `getTenantContext()` in `src/lib/auth.ts` (Node.js runtime)
- Result is cached with `React.cache()` (per-request dedup) + 60-second TTL Map (cross-request)
- The force-logout API route calls `clearForceLogoutCache()` immediately so the new timestamp
  takes effect on the very next request without waiting for the TTL

---

## ADR-09 — IntaSend as Payment Provider (over Stripe)

**Decision:** Use IntaSend for payment processing instead of Stripe.

**Reasons:**
- IntaSend is Kenya-native and supports M-Pesa STK Push natively — the primary payment
  method for Kenyan schools
- Stripe requires a US/EU business entity for full features; IntaSend supports Kenyan
  businesses directly
- IntaSend supports cards and bank transfers in addition to M-Pesa
- IntaSend has a hosted payment page (redirect model) similar to Stripe Checkout,
  reducing PCI-DSS scope

**Trade-offs:**
- IntaSend's API documentation and SDK maturity is behind Stripe
- No native subscription/recurring billing — yearly renewals must be triggered manually
  or via webhook + server-side logic

---

## ADR-10 — Two Purchasable Modules (Not Feature Flags)

**Decision:** Expose exactly two product modules (`dorm_management`, `duty_roster`)
rather than individual feature flags.

**Reasons:**
- Two coherent modules map to two staff roles and two distinct workflows
- Pricing is cleaner — schools understand "Dorm Management" and "Duty Roster"
  as products, not checkbox feature lists
- `dorm_management` is the prerequisite for `duty_roster` — this dependency is
  easy to enforce with two modules
- Future modules (e.g. `finance`, `transport`) can be added without changing the
  existing module structure

**What each module contains:**
- `dorm_management` — students, dorms, cubes, beds, allocation, academic years,
  reports, analytics
- `duty_roster` — cleaning areas, cleaning groups, cleaner assignments,
  dorm secretaries, prefects

---

## ADR-11 — Yearly Billing with Student-Count Tiers

**Decision:** Bill schools yearly with pricing based on their student headcount,
using five named tiers: Sprout, Growth, Academy, Campus, Enterprise.

**Reasons:**
- Yearly billing reduces churn and administrative overhead for schools
- Student count is the most intuitive sizing metric for schools
- Named tiers (Sprout → Campus) are more memorable than raw student numbers
- Enterprise tier (5,001+ students) is handled manually — these are large contracts
  that benefit from direct negotiation

**Bundle discount:** 15% off when both modules are purchased together,
incentivising full-platform adoption.

---

## ADR-12 — Coupon System (percent_off / fixed_off / free_trial)

**Decision:** Build a super-admin-managed coupon system with three coupon types.

**Reasons:**
- `free_trial` coupons let schools try the system before paying — reduces sales friction
- `percent_off` supports partner deals and early-bird campaigns
- `fixed_off` supports targeted promotions (e.g. "KES 2,000 off for schools in Muranga")
- All coupons are created by the super-admin — schools cannot generate their own discounts
- `CouponRedemption` table prevents double-use per school per module

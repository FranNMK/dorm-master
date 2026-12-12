# Dorm-Master Platform Plan

## Overview

This plan covers three parallel tracks for evolving the Dorm-Master system from a
single-school app into a managed multi-tenant SaaS platform:

**Track A — Foundation**: Clean up demo artefacts, add `super_admin` role to the schema,
and add a terminal script for bootstrapping the first super-admin account.

**Track B — Super-Admin Dashboard**: A protected web panel at `/super-admin/` where the
platform owner manages schools, monitors activity, controls school status, handles support
tasks, and manages a coupon/discount system.

**Track C — Billing, Modules & IntaSend**: A pricing model with two purchasable modules,
per-student-count billing tiers, IntaSend payment integration, yearly subscriptions with
coupon/discount support.

Multi-tenancy at the application layer is **already complete and production-ready** —
`tenantDb(schoolId)` automatically scopes all queries, all 46 API routes are correctly
isolated, and the JWT session carries `schoolId`. No changes are needed to the existing
tenant isolation logic.

---

## Confirmed Product Decisions

### Modules (2 purchasable modules)

| Module Key | Display Name | Description |
|---|---|---|
| `dorm_management` | Digital Dorm Management | Dorms, beds, cubes, allocation, students, reports. The core module. |
| `duty_roster` | Digital Duty Roster Management | Cleaning areas, cleaning groups, cleaner assignments, dorm secretaries, prefects. |

Both modules can be purchased independently or together (bundle discount).

### Plan Tiers (per module, billed yearly, based on student headcount)

**Digital Dorm Management pricing:**

| Tier | Student Range | Yearly Price (KES) |
|---|---|---|
| Sprout | 1 – 150 students | 8,000 |
| Growth | 151 – 500 students | 18,000 |
| Academy | 501 – 1,500 students | 38,000 |
| Campus | 1,501 – 5,000 students | 75,000 |
| Enterprise | 5,001+ students | Custom / contact sales |

**Digital Duty Roster Management pricing (add-on):**

| Tier | Student Range | Yearly Price (KES) |
|---|---|---|
| Sprout | 1 – 150 students | 4,000 |
| Growth | 151 – 500 students | 9,000 |
| Academy | 501 – 1,500 students | 18,000 |
| Campus | 1,501 – 5,000 students | 35,000 |
| Enterprise | 5,001+ students | Custom / contact sales |

**Bundle discount (both modules):** 15% off combined yearly price.

> Note: "Enterprise" tier requires manual quote. Those schools contact the platform owner
> and the super-admin sets their plan manually without a payment flow.

### Payment Provider: IntaSend

IntaSend is a Kenya-based payment gateway supporting M-Pesa STK Push, card payments,
and bank transfers. Integration approach:

- **Checkout**: IntaSend hosted payment page (school admin is redirected to IntaSend,
  completes payment, then redirected back)
- **Webhooks**: IntaSend fires a webhook to `POST /api/webhooks/intasend` on successful
  payment — the handler activates the subscription
- **SDK**: `intasend-node` npm package
- **Sandbox**: Available for testing without real money

### Coupon System

Super-admin creates coupon codes that schools enter at checkout. Coupon types:

| Type | Example | Use case |
|---|---|---|
| `percent_off` | 20% off | Early-bird discount, partner deal |
| `free_trial` | 30 days free | Let a school try before they pay |
| `fixed_off` | KES 2,000 off | Promotional campaigns |

Coupons have optional expiry dates, usage limits, and can be restricted to specific
modules or tier sizes.

### Super-Admin Login

Same `/login` page as school staff. The middleware detects `role === "super_admin"` and
routes to `/super-admin/` instead of `/dashboard/`.

---

## Track A — Foundation

### A1. Schema — super_admin role, billing, module, and coupon tables

**Intent**
Add `super_admin` to `UserRole`, add billing and module fields to `School`, and add new
`Subscription`, `Coupon`, and `CouponRedemption` models to support the payment and
discount system.

**Expected Outcomes**
- `UserRole` enum: `admin | dorm_master | unassigned | super_admin`
- `School` model gains: `enabledModules Json?`, `studentQuota Int @default(150)`
- New `Subscription` model tracks active module subscriptions per school
- New `Coupon` model stores coupon codes with type, value, expiry, usage limit
- New `CouponRedemption` model records each use of a coupon by a school
- Prisma migration applied

**New Models:**

```
Subscription {
  id              Int       @id @default(autoincrement())
  schoolId        Int
  moduleKey       String    // "dorm_management" | "duty_roster"
  tierKey         String    // "sprout" | "growth" | "academy" | "campus" | "enterprise"
  status          String    // "active" | "expired" | "cancelled" | "trial"
  startsAt        DateTime
  expiresAt       DateTime?
  intasendRef     String?   // IntaSend payment reference
  createdAt       DateTime  @default(now())
  school          School    @relation(...)
  @@index([schoolId, moduleKey])
  @@map("Subscriptions")
}

Coupon {
  id              Int       @id @default(autoincrement())
  code            String    @unique @db.VarChar(50)
  type            String    // "percent_off" | "fixed_off" | "free_trial"
  value           Decimal   // percent (0-100) or KES amount or trial days
  description     String?   @db.VarChar(255)
  expiresAt       DateTime?
  maxRedemptions  Int?      // null = unlimited
  usedCount       Int       @default(0)
  moduleKey       String?   // null = any module
  createdAt       DateTime  @default(now())
  createdBy       Int       // super_admin userId
  isActive        Boolean   @default(true)
  redemptions     CouponRedemption[]
  @@map("Coupons")
}

CouponRedemption {
  id              Int       @id @default(autoincrement())
  couponId        Int
  schoolId        Int
  moduleKey       String
  discountAmount  Decimal   // actual KES amount discounted
  redeemedAt      DateTime  @default(now())
  coupon          Coupon    @relation(...)
  school          School    @relation(...)
  @@unique([couponId, schoolId, moduleKey])
  @@map("CouponRedemptions")
}
```

**Todo List**
1. Add `super_admin` to `UserRole` enum in `prisma/schema.prisma`
2. Add `enabledModules Json?` and `studentQuota Int @default(150)` to `School` model
3. Add `forceLogoutAt DateTime?` to `School` model (for session invalidation)
4. Add `Subscription`, `Coupon`, `CouponRedemption` models as designed above
5. Add `School` relations to new models
6. Run `prisma migrate dev --name platform-billing-and-modules`

**Relevant Context**
- `prisma/schema.prisma` — `UserRole` enum at line 32, `School` model at line 65
- `src/lib/session.ts` — `SessionPayload.schoolId: number | null` already supports null
- `src/lib/db.ts` — `TENANT_MODELS` set must include `Subscription` (scoped per school)
- `Coupon` and `CouponRedemption` are **not** tenant-scoped — they are managed by
  super_admin and accessed via `unsafeDb` only

**Status**: [x] done

**Migration applied**: `platform-billing-and-modules`

---

### A2. Seed file — single generic demo school

**Intent**
Replace the two hardcoded fictional demo schools in `prisma/seed.ts` with one clean
generic demo school. The demo school gets both modules enabled with a trial subscription.

**Expected Outcomes**
- `npm run db:seed` creates exactly one school (slug `demo`, code `DEMO`)
- One admin (`demo-admin@example.invalid`), one dorm master (`demo-dm@example.invalid`)
- Two dorms, 40 beds, 20 fictional students
- One `Subscription` row for each module with `status: "trial"`, `expiresAt: 90 days`
- Safety guards (`ALLOW_SEED=true`, `DEMO_ADMIN_PASSWORD`, `DEMO_DORMMASTER_PASSWORD`)
  remain unchanged

**Todo List**
1. Replace `DEMO_SCHOOLS` array with a single `DEMO_SCHOOL` constant
2. Remove the loop over schools — seed runs once
3. Seed a trial `Subscription` for `dorm_management` and `duty_roster` modules
4. Set `enabledModules: ["dorm_management", "duty_roster"]` on the demo school
5. Set `studentQuota: 150` (Sprout tier) on the demo school

**Relevant Context**
- `prisma/seed.ts` — `DEMO_SCHOOLS` array at line 22, loop at line 87
- `package.json` line 19 — seed script command stays unchanged

**Status**: [x] done

---

### A3. Test fixtures — update stale demo references

**Intent**
Update e2e test session fixtures to match the new single-demo-school pattern and remove
stale `dorm-master-demo.local` email references.

**Expected Outcomes**
- `ADMIN_SESSION.email` → `demo-admin@example.invalid`
- `DM_SESSION.email` → `demo-dm@example.invalid`
- All tests pass (`npm test`)

**Todo List**
1. Update `src/app/api/__tests__/routes.e2e-spec.ts` lines 84–93
2. Run `npm test` to confirm no regressions

**Relevant Context**
- `src/app/api/__tests__/routes.e2e-spec.ts` lines 84–93

**Status**: [x] done

---

### A4. Bootstrap script — create first super-admin from terminal

**Intent**
A safe terminal script (`scripts/create-super-admin.ts`) that provisions the platform
owner's super-admin account. This is the ONLY way to create a `super_admin` account.

**Expected Outcomes**
- Creates one `User` with `role = super_admin`, `schoolId = null`
- Requires `ALLOW_WRITE=true`, `SUPER_ADMIN_EMAIL`, `SUPER_ADMIN_PASSWORD` (min 12 chars)
- Refuses if email already exists or password too short
- `package.json` gets `"bootstrap:super-admin"` script entry

**Todo List**
1. Create `scripts/create-super-admin.ts` (same safety pattern as `reset-user-password.ts`)
2. Add `"bootstrap:super-admin"` to `package.json` scripts using same tsc-then-node pattern
3. Add usage comment at top of script

**Relevant Context**
- `scripts/reset-user-password.ts` — reference safety pattern
- `package.json` lines 19–20 — tsc-then-node pattern

**Status**: [x] done

---

## Track B — Super-Admin Dashboard

### B1. Auth — session and middleware for super_admin

**Intent**
Extend the login flow and middleware so `super_admin` accounts can log in with
`schoolId = null` and are routed to `/super-admin/` instead of `/dashboard/`.

**Expected Outcomes**
- Login route allows `super_admin` through even when `schoolId` is null
- Middleware routes `super_admin` sessions to `/super-admin/`
- Middleware blocks `super_admin` from `/dashboard/`
- Middleware blocks non-super-admin from `/super-admin/`
- New `requireSuperAdmin()` helper in `src/lib/auth.ts`

**Todo List**
1. `src/app/api/auth/login/route.ts` — remove the `schoolId == null → 403` block for
   `super_admin` role; create session with `schoolId: null`
2. `src/middleware.ts` — add guard: `/super-admin/*` requires `super_admin` role;
   redirect others to `/login`; block `super_admin` from `/dashboard/*`
3. `src/lib/auth.ts` — add `requireSuperAdmin()` function that returns session or 401

**Relevant Context**
- `src/app/api/auth/login/route.ts` lines 56–62 — the schoolId null check
- `src/middleware.ts` — existing route guard pattern
- `src/lib/session.ts` — `SessionPayload.schoolId: number | null`

**Status**: [x] done

---

### B2. Super-admin API routes

**Intent**
Backend API routes under `/api/super-admin/` for the dashboard UI. All use `unsafeDb`
and require `requireSuperAdmin()`.

**Expected Outcomes**

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/super-admin/schools` | All schools + student count, subscription status |
| POST | `/api/super-admin/schools` | Create school + first admin user |
| GET | `/api/super-admin/schools/[id]` | School detail: stats + onboarding checklist |
| PATCH | `/api/super-admin/schools/[id]` | Update status, modules, studentQuota |
| POST | `/api/super-admin/schools/[id]/force-logout` | Set forceLogoutAt = now() |
| GET | `/api/super-admin/schools/[id]/export` | Export school data as CSV |
| GET | `/api/super-admin/schools/[id]/subscriptions` | List subscriptions for school |
| POST | `/api/super-admin/schools/[id]/subscriptions` | Manually grant/extend subscription |
| GET | `/api/super-admin/audit` | Cross-school paginated audit log |
| GET | `/api/super-admin/activity` | Recent AuditLog entries across all schools |
| GET | `/api/super-admin/coupons` | List all coupons |
| POST | `/api/super-admin/coupons` | Create a new coupon |
| PATCH | `/api/super-admin/coupons/[id]` | Edit or deactivate a coupon |
| GET | `/api/super-admin/stats` | Platform-wide KPIs for the dashboard home |

**Todo List**
1. Create `src/app/api/super-admin/schools/route.ts` — GET + POST
2. Create `src/app/api/super-admin/schools/[id]/route.ts` — GET + PATCH
3. Create `src/app/api/super-admin/schools/[id]/force-logout/route.ts` — POST
4. Create `src/app/api/super-admin/schools/[id]/export/route.ts` — GET (CSV stream)
5. Create `src/app/api/super-admin/schools/[id]/subscriptions/route.ts` — GET + POST
6. Create `src/app/api/super-admin/audit/route.ts` — GET (paginated)
7. Create `src/app/api/super-admin/activity/route.ts` — GET
8. Create `src/app/api/super-admin/coupons/route.ts` — GET + POST
9. Create `src/app/api/super-admin/coupons/[id]/route.ts` — PATCH
10. Create `src/app/api/super-admin/stats/route.ts` — GET
11. Add Zod schemas for all request bodies

**Relevant Context**
- `src/lib/auth.ts` — `requireSuperAdmin()` from B1
- `src/lib/db.ts` `unsafeDb` — must be used in all super-admin routes
- `src/app/api/admin/users/route.ts` — reference for user creation pattern

**Status**: [x] done

---

### B3. Middleware — forceLogoutAt session invalidation

**Intent**
Add `forceLogoutAt DateTime?` to `School` and enforce it in middleware so suspending
a school or calling force-logout immediately invalidates all active sessions.

**Expected Outcomes**
- Sessions issued before `School.forceLogoutAt` are rejected and cleared
- Performance: `forceLogoutAt` lookup is cached with a 60-second TTL per schoolId
  to avoid a DB hit on every request
- Reactivating a school (super-admin PATCH sets `forceLogoutAt = null`) restores access

**Todo List**
1. `forceLogoutAt` already added to schema in A1
2. Add TTL-cached lookup helper `getSchoolForceLogoutAt(schoolId)` in `src/lib/auth.ts`
3. Update `src/middleware.ts` to check `forceLogoutAt` for sessions where
   `schoolId != null`; clear cookie and redirect if JWT `iat` < `forceLogoutAt`

**Relevant Context**
- `src/middleware.ts` — where to add the check
- `src/lib/session.ts` — JWT payload includes `iat` (issued-at) automatically via jose

**Status**: [x] done

---

### B4. Super-admin dashboard UI

**Intent**
Front-end pages under `/super-admin/` for the platform owner.

**Expected Outcomes**

| Path | Page |
|------|------|
| `/super-admin` | Home: platform KPIs, recent activity feed |
| `/super-admin/schools` | Schools table: search, status badge, subscription status |
| `/super-admin/schools/new` | Create school form |
| `/super-admin/schools/[id]` | School detail: stats, onboarding checklist, users list |
| `/super-admin/schools/[id]/subscriptions` | View + manually grant subscriptions |
| `/super-admin/audit` | Cross-school audit log |
| `/super-admin/coupons` | Coupon list + create form |

**UI components needed:**
- `SchoolStatusBadge` — active (green) / suspended (red)
- `OnboardingChecklist` — has dorms? has beds? has academic year? has students? has users?
- `SubscriptionStatusBadge` — active / trial / expired / none
- `ModuleTogglePanel` — enable/disable modules per school
- `ActivityFeed` — paginated recent AuditLog entries
- `CouponForm` — create coupon with type selector, value, expiry, usage limit
- `CouponTable` — list coupons with usage stats

**Todo List**
1. Create `src/app/super-admin/layout.tsx` — requires `super_admin`, sidebar nav
2. Create `src/app/super-admin/page.tsx` — KPIs + activity feed
3. Create `src/app/super-admin/schools/page.tsx` — schools table
4. Create `src/app/super-admin/schools/new/page.tsx` — create form
5. Create `src/app/super-admin/schools/[id]/page.tsx` — detail + onboarding
6. Create `src/app/super-admin/schools/[id]/subscriptions/page.tsx`
7. Create `src/app/super-admin/audit/page.tsx`
8. Create `src/app/super-admin/coupons/page.tsx` — list + create
9. Create shared components in `src/components/super-admin/`

**Relevant Context**
- `src/app/dashboard/layout.tsx` — reference layout pattern
- Same Tailwind utility classes — no new CSS framework

**Status**: [x] done

---

## Track C — Billing, Modules & IntaSend

### C1. Module access enforcement

**Intent**
Create a module access layer that gates optional API routes behind active subscriptions.
A school can only use a module if it has an active (or trial) `Subscription` row for it.

**Expected Outcomes**
- `src/config/modules.ts` defines the two modules with their keys, display names, and
  which API route groups they gate
- `src/lib/module-access.ts` exports `requireModule(schoolId, moduleKey)` — checks
  the `Subscription` table for an active/trial row; returns 403 with a helpful upgrade
  message if none found
- `Digital Dorm Management` module gates: beds, dorms, cubes, allocation, students,
  academic years, analytics, reports
- `Digital Duty Roster Management` module gates: cleaning-areas, cleaning-groups,
  cleaner-assignments, secretaries, prefects
- `dorm_management` is the prerequisite for `duty_roster` — cannot subscribe to
  Duty Roster without Dorm Management active

**Todo List**
1. Create `src/config/modules.ts` — module definitions
2. Create `src/lib/module-access.ts` — `requireModule(schoolId, moduleKey)` using
   `tenantDb` to query `Subscription` where `moduleKey` and `status IN ('active','trial')`
   and `expiresAt > now()` (or null)
3. Add `requireModule` check to all Duty Roster API routes (cleaning-areas, cleaning-groups,
   cleaner-assignments, secretaries, prefects)
4. Note: Dorm Management routes do NOT need the check initially — if a school has no
   subscription at all they simply have no data and cannot log in (schoolId enforcement
   already blocks access)
5. Update `GET /api/admin/school` to return `enabledModules` and subscription status so
   the dashboard nav can hide module links

**Relevant Context**
- `src/app/api/cleaning-areas/route.ts` and similar routes — where gates go
- `src/lib/auth.ts` `requireTenantContext` — reference pattern

**Status**: [ ] pending

---

### C2. Pricing config

**Intent**
Define the pricing structure as a static config file. This is the single source of truth
for all pricing logic — checkout, invoice display, upgrade prompts, and coupon calculations
all read from this config.

**Expected Outcomes**
- `src/config/pricing.ts` exports `PRICING` — a nested object keyed by module then tier
- Each entry has: `tierKey`, `displayName`, `studentMin`, `studentMax`, `yearlyKes`
- A `getBestTier(studentCount, moduleKey)` helper returns the correct tier for a given
  school size
- A `calculateCheckoutTotal(modules[], studentCount, couponCode?)` helper returns
  the final amount in KES after bundle discount and any coupon
- Bundle discount (15% off) applied when both modules purchased together

**Pricing (confirmed):**

```
DORM_MANAGEMENT:
  sprout:     1–150 students      →  KES 8,000 / year
  growth:     151–500 students    →  KES 18,000 / year
  academy:    501–1,500 students  →  KES 38,000 / year
  campus:     1,501–5,000 students → KES 75,000 / year
  enterprise: 5,001+              →  contact sales

DUTY_ROSTER:
  sprout:     1–150 students      →  KES 4,000 / year
  growth:     151–500 students    →  KES 9,000 / year
  academy:    501–1,500 students  →  KES 18,000 / year
  campus:     1,501–5,000 students → KES 35,000 / year
  enterprise: 5,001+              →  contact sales

BUNDLE_DISCOUNT: 15%
```

**Todo List**
1. Create `src/config/pricing.ts` with the full pricing table
2. Implement `getBestTier(studentCount, moduleKey)` helper
3. Implement `calculateCheckoutTotal(modules[], studentCount, couponCode?)` helper
   that applies bundle discount then coupon discount
4. Write unit tests for `calculateCheckoutTotal` covering: single module, bundle,
   percent coupon, fixed coupon, free trial coupon, stacked discounts

**Relevant Context**
- No DB table needed — pricing is code-defined (super-admin updates prices by deploying)

**Status**: [ ] pending

---

### C3. Coupon system

**Intent**
Implement coupon validation and redemption logic used both at checkout (school-side)
and in the super-admin dashboard (creation, management).

**Expected Outcomes**
- `src/lib/coupons.ts` exports:
  - `validateCoupon(code, moduleKey, schoolId)` — checks the `Coupon` table, returns
    `{ valid, type, value, discountKes }` or `{ valid: false, reason }`
  - `redeemCoupon(couponId, schoolId, moduleKey, discountAmount)` — writes
    `CouponRedemption` row and increments `Coupon.usedCount`
- Validation rules:
  - Code must exist and `isActive = true`
  - `expiresAt` must be in the future (or null)
  - `usedCount < maxRedemptions` (or `maxRedemptions` is null)
  - `moduleKey` matches (or coupon `moduleKey` is null = any module)
  - Same school cannot redeem the same coupon twice for the same module
- `free_trial` coupon: creates a `Subscription` with `status = "trial"` and
  `expiresAt = now() + value days` (skips payment)
- `percent_off` and `fixed_off`: reduce the IntaSend checkout amount

**Todo List**
1. Create `src/lib/coupons.ts` with `validateCoupon` and `redeemCoupon`
2. `Coupon` and `CouponRedemption` models added in A1 — no extra migration needed
3. Free trial coupons bypass the IntaSend flow entirely and directly create a
   trial `Subscription` row

**Relevant Context**
- `Coupon` and `CouponRedemption` models from A1 schema
- `src/config/pricing.ts` (C2) — needed to calculate `discountKes` for `percent_off`

**Status**: [ ] pending

---

### C4. IntaSend checkout flow

**Intent**
Implement the end-to-end payment flow: a school admin selects modules to subscribe to,
optionally applies a coupon, is redirected to IntaSend's hosted checkout page, and on
successful payment their subscriptions are activated via a webhook.

**Expected Outcomes**

**School-facing flow:**
1. School admin visits `/dashboard/billing` — sees current subscriptions, quota usage,
   pricing for available modules
2. Clicks "Subscribe" or "Upgrade" for a module
3. Optionally enters a coupon code (live validation via `POST /api/billing/validate-coupon`)
4. Clicks "Checkout" → calls `POST /api/billing/create-checkout` with selected modules
5. API creates an IntaSend payment link and returns the URL
6. Browser redirects to IntaSend hosted page
7. On success, IntaSend redirects to `/dashboard/billing?payment=success`
8. IntaSend fires webhook to `POST /api/webhooks/intasend`
9. Webhook handler verifies signature, activates `Subscription` rows, updates
   `enabledModules` on the school

**New API routes:**
- `POST /api/billing/validate-coupon` — calls `validateCoupon()`, returns discount info
- `POST /api/billing/create-checkout` — calls IntaSend API to create a payment link,
  stores pending subscription intent, returns `{ checkoutUrl }`
- `POST /api/webhooks/intasend` — receives IntaSend webhook, verifies HMAC signature,
  activates subscriptions
- `GET /api/billing/status` — returns current subscriptions + quota usage for the
  logged-in school

**IntaSend integration notes:**
- Use `intasend-node` npm package (or direct HTTPS calls to IntaSend API if SDK is
  insufficient)
- Store `INTASEND_PUBLISHABLE_KEY` and `INTASEND_SECRET_KEY` in `.env`
- Webhook secret in `INTASEND_WEBHOOK_SECRET`
- For sandbox/testing: IntaSend provides a test API mode — toggle via
  `INTASEND_TEST_MODE=true`
- Payment reference stored on `Subscription.intasendRef` for reconciliation

**Todo List**
1. Install `intasend-node` package (or confirm direct API calls preferred)
2. Create `src/lib/intasend.ts` — wrapper around IntaSend API (create payment link,
   verify webhook signature)
3. Create `src/app/api/billing/validate-coupon/route.ts` — POST
4. Create `src/app/api/billing/create-checkout/route.ts` — POST
5. Create `src/app/api/billing/status/route.ts` — GET
6. Create `src/app/api/webhooks/intasend/route.ts` — POST (webhook handler)
7. Add `INTASEND_PUBLISHABLE_KEY`, `INTASEND_SECRET_KEY`, `INTASEND_WEBHOOK_SECRET`,
   `INTASEND_TEST_MODE` to `.env.example`
8. Store a pending checkout state so the webhook can match back to the right school
   and modules (use a `PendingCheckout` DB table or encode in the payment reference)

**Relevant Context**
- `src/app/api/auth/reset-request/route.ts` — reference for external API call pattern
- `src/lib/coupons.ts` (C3) — called by validate-coupon and create-checkout routes
- `src/config/pricing.ts` (C2) — called by create-checkout to compute amount

**Status**: [ ] pending

---

### C5. Billing dashboard UI (school-facing)

**Intent**
A billing page at `/dashboard/billing` where a school admin can see their current
subscriptions, quota usage, upgrade/subscribe, and apply coupon codes.

**Expected Outcomes**
- Shows current active subscriptions per module with expiry date and tier name
- Shows quota usage bar: "X of Y students used (Sprout tier)"
- Shows pricing cards for unsubscribed modules
- Coupon code input with live validation feedback
- "Checkout" button initiates the IntaSend flow
- Post-payment success/failure banners

**Todo List**
1. Create `src/app/dashboard/billing/page.tsx`
2. Create `src/components/billing/SubscriptionCard.tsx`
3. Create `src/components/billing/PricingCard.tsx`
4. Create `src/components/billing/CouponInput.tsx` (with debounced live validation)
5. Create `src/components/billing/QuotaUsageBar.tsx`

**Relevant Context**
- `src/app/dashboard/` — existing dashboard page patterns
- `src/app/api/billing/status` (C4) — data source

**Status**: [ ] pending

---

### C6. Student quota enforcement

**Intent**
Enforce the per-tier student limit at the API layer. When a school's active subscription
tier has a student cap, creating or bulk-importing students beyond the cap is rejected
with a helpful upgrade prompt.

**Expected Outcomes**
- `src/lib/plan-quota.ts` exports `checkStudentQuota(schoolId)` — reads the school's
  active Dorm Management subscription tier, looks up the tier's `studentMax` from
  `src/config/pricing.ts`, counts current active students, returns
  `{ allowed, current, limit, tierKey }`
- `POST /api/students` and `POST /api/students/bulk` call `checkStudentQuota` before
  creating records
- Error response: `{ error: "Student limit reached (150/150 on Sprout plan). Upgrade to Growth to add more students.", upgradeUrl: "/dashboard/billing" }`
- Schools with no active subscription can still create students up to the free trial
  limit (150 students) if they are on a trial — otherwise they are blocked entirely

**Todo List**
1. Create `src/lib/plan-quota.ts` with `checkStudentQuota(schoolId)`
2. Add quota check to `POST /api/students/route.ts`
3. Add quota check to `POST /api/students/bulk/route.ts` (check remaining slots vs
   batch size before attempting any inserts)
4. Add current quota usage to `GET /api/billing/status` response (C4)

**Relevant Context**
- `src/app/api/students/route.ts` — where the check goes
- `src/config/pricing.ts` (C2) — tier limits
- `src/lib/module-access.ts` (C1) — reference pattern for quota helper

**Status**: [ ] pending

---

## Implementation Order

```
A1 (schema) → A2 (seed) → A3 (tests) → A4 (bootstrap script)
     ↓
     B1 (auth) → B2 (super-admin API) → B3 (force-logout middleware) → B4 (super-admin UI)
     ↓
     C1 (module access) → C2 (pricing config) → C3 (coupons) → C4 (IntaSend) → C5 (billing UI) → C6 (quota)
```

A tasks must be done first. B1 must precede all B tasks. C2 must precede C3 and C4.
B and C tracks can proceed in parallel after A is complete.

---

## Non-Goals (explicitly out of scope for this plan)

- Changing existing tenant isolation logic (already production-ready)
- Mobile app or PWA
- Real-time WebSockets (activity feed is polled)
- Multi-region data residency
- White-labelling / per-school custom domains
- Auth0 or any external identity provider
- Enterprise schools (5,001+ students) payment flow — manual quote process only

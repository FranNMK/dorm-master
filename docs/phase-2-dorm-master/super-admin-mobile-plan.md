# Super-Admin Mobile Responsiveness Plan

## Top-Level Overview

The super-admin section (`/super-admin/`) is currently desktop-only. The layout has a
fixed `w-56` sidebar that sits beside the main content — on small screens the sidebar
squeezes the content area to an unusable width and wide tables overflow horizontally.

This plan makes the entire super-admin section professionally responsive on mobile
(320 px+) using the **same pattern already proven in the main dashboard**
(`DashboardLayoutClient.tsx`): a sticky top header bar with a hamburger button that
slides a full-height sidebar in as an overlay, with a dark backdrop to dismiss it.

The scope is exactly 7 files:
- `src/app/super-admin/layout.tsx` — the shell (most impactful change)
- `src/app/super-admin/page.tsx` — KPI cards + activity feed
- `src/app/super-admin/schools/page.tsx` — schools table
- `src/app/super-admin/schools/[id]/page.tsx` — school detail + subscription table
- `src/app/super-admin/schools/new/page.tsx` — new school form
- `src/app/super-admin/audit/page.tsx` — audit log table
- `src/app/super-admin/coupons/page.tsx` — coupons table + create form

No new dependencies. No new components directory. Everything stays inside the
existing file structure. All Tailwind classes used must be from the existing token
set: `text-primary`, `border-primary/20`, `bg-neutral`, `text-neutral-text`,
`text-accent`, `rounded-sm`.

---

## Sub-Task 1 — Layout: mobile top-bar + slide-in sidebar

**Intent**
Replace the static `flex` layout (sidebar always visible) with a mobile-first layout:
a full-width sticky top header containing the app brand, hamburger button, session
email, and sign-out — plus a slide-in sidebar overlay on mobile and a persistent
sidebar on `md+` screens. This mirrors `DashboardLayoutClient.tsx` exactly.

**Expected Outcomes**
- On mobile (< 768 px): only the top header is visible; tapping ☰ slides in the sidebar
  from the left over a dimmed backdrop; tapping the backdrop closes it
- On desktop (≥ 768 px): sidebar is always visible, no overlay, no hamburger shown
- Active nav link is visually highlighted (uses `usePathname`)
- Sign-out button moves to the sidebar footer on desktop, top bar on mobile
- Layout is a `"use client"` component because it needs `useState` / `usePathname`
- The server part (session check + redirect) becomes a thin server wrapper that passes
  `session.email` and `session.name` as props to the client layout component

**Todo List**
1. Create `src/app/super-admin/SuperAdminLayoutClient.tsx` — the `"use client"` layout
   component with:
   - State: `sidebarOpen: boolean`
   - Top header: brand label, hamburger (`md:hidden`), email truncated, sign-out form
   - Overlay: `fixed inset-0 z-20 bg-primary/60 md:hidden` when `sidebarOpen`
   - Sidebar: `fixed md:relative z-30 top-14 md:top-0 w-64 bg-neutral border-r
     border-primary/15 flex flex-col`, translated off-screen on mobile when closed
   - Nav links with `usePathname` active state (exact match for `/super-admin`, prefix
     for all others)
   - Sidebar footer: email + sign-out form
   - Main: `flex-1 overflow-y-auto p-4 md:p-6`
2. Rewrite `src/app/super-admin/layout.tsx` to be a thin server component that:
   - Calls `getSession()`, redirects to `/login` if not `super_admin`
   - Renders `<SuperAdminLayoutClient email={session.email} name={session.name}>`
   - Passes `{children}`

**Relevant Context**
- `src/components/layout/DashboardLayoutClient.tsx` — exact pattern to mirror
- Current `src/app/super-admin/layout.tsx` — the file being replaced

**Status**: [ ] pending

---

## Sub-Task 2 — Dashboard page: KPI grid + activity feed

**Intent**
Make the KPI stat cards and activity feed table readable on mobile. The 6-column KPI
grid already has `grid-cols-2 sm:grid-cols-3 lg:grid-cols-6` — that is already correct.
The activity feed table has 4 columns with fixed widths that overflow on mobile.

**Expected Outcomes**
- KPI grid: no change needed (already responsive)
- Activity feed: replace the 4-column table with a stacked card list on mobile
  (`block md:hidden`) and keep the existing table on desktop (`hidden md:block`)
- Each mobile card shows: timestamp, school name, action, actor — stacked vertically
  with clear label hierarchy

**Todo List**
1. In `src/app/super-admin/page.tsx`, inside the activity feed section:
   - Add a `<div className="space-y-2 md:hidden">` card list as the mobile view
   - Wrap the existing `<div className="space-y-2">` row layout in `<div className="hidden md:block">`
   - Each mobile card: `border border-primary/10 rounded-sm p-3` with school name
     bold on top, action below, timestamp + actor at the bottom in muted text

**Relevant Context**
- `src/app/super-admin/page.tsx` lines 121–151 — the activity feed section

**Status**: [ ] pending

---

## Sub-Task 3 — Schools list: mobile card list fallback

**Intent**
The schools table has 7 columns (Name, Code, Status, Students, Users, Subscriptions,
Actions). On narrow screens it overflows. Replace with a card list on mobile.

**Expected Outcomes**
- Mobile (< 768 px): each school is a `border rounded-sm p-3` card showing name,
  code badge, status badge, student/user/subscription counts in a mini grid, and a
  "View" link button
- Desktop: existing `<table>` unchanged
- Search input spans full width on mobile

**Todo List**
1. In `src/app/super-admin/schools/page.tsx`:
   - Add `<div className="md:hidden space-y-2">` card list below the search input,
     hidden on desktop
   - Wrap existing table `<div>` in `<div className="hidden md:block">` 
   - Card markup: school name as heading, `code` as `font-mono text-xs`, status badge,
     3-col mini stats grid (Students / Users / Subscriptions), View button full-width

**Relevant Context**
- `src/app/super-admin/schools/page.tsx` lines 114–172 — the table block

**Status**: [ ] pending

---

## Sub-Task 4 — School detail: stacked layout + responsive subscription table

**Intent**
The school detail page has: a header with 3 action buttons, a 5-col stats grid, an
onboarding checklist, a subscription table, and a school info grid. On mobile the action
buttons wrap messily and the subscription table overflows.

**Expected Outcomes**
- Header: school name + badges stacked, action buttons below in a `flex-wrap gap-2`
  row (already `flex-wrap` but needs `w-full sm:w-auto` on each button)
- Stats grid: `grid-cols-2 sm:grid-cols-5` (currently `grid-cols-2 sm:grid-cols-5` —
  already correct, just verify)
- Subscription table: add `overflow-x-auto` wrapper and add mobile card list fallback
  with same card pattern as schools list
- Grant subscription form: `grid-cols-1 sm:grid-cols-2 lg:grid-cols-4` responsive grid
  (currently `grid-cols-2 sm:grid-cols-4` which collapses badly at 320 px)
- School info grid: already `grid-cols-2 sm:grid-cols-3` — correct

**Todo List**
1. In `src/app/super-admin/schools/[id]/page.tsx`:
   - Action buttons: add `w-full sm:w-auto justify-center` to each button so they
     stack full-width on mobile and inline on desktop
   - Subscription section: wrap table div in `<div className="overflow-x-auto">` and
     add `md:hidden` card list + `hidden md:block` table wrapper
   - `GrantSubscriptionForm`: change `grid-cols-2 sm:grid-cols-4` to
     `grid-cols-1 sm:grid-cols-2 lg:grid-cols-4`

**Relevant Context**
- `src/app/super-admin/schools/[id]/page.tsx` lines 336–466

**Status**: [ ] pending

---

## Sub-Task 5 — Audit log: overflow-x-auto + mobile card list

**Intent**
The audit table has 6 columns including wide text columns (action, actor). On mobile
it overflows. Add mobile card fallback and horizontal scroll wrapper.

**Expected Outcomes**
- Mobile: each audit entry is a compact card showing school name, action (monospace),
  target table + row count, actor, and timestamp
- Desktop: existing table unchanged
- Pagination controls are already `flex items-center gap-3` — correct on all sizes

**Todo List**
1. In `src/app/super-admin/audit/page.tsx`:
   - Add `md:hidden` card list (school bold, action in mono, timestamp muted)
   - Wrap table in `hidden md:block overflow-x-auto`

**Relevant Context**
- `src/app/super-admin/audit/page.tsx` lines 114–167

**Status**: [ ] pending

---

## Sub-Task 6 — Coupons: overflow-x-auto + mobile card list + form grid fix

**Intent**
The coupon table has 8 columns and the create form uses `grid-cols-3` which collapses
poorly at mobile widths. Fix both.

**Expected Outcomes**
- Mobile: each coupon is a card showing code (monospace), type, value, module, expiry,
  redemption count, active status badge, and deactivate button if active
- Desktop: existing 8-column table unchanged
- Create form grid: `grid-cols-1 sm:grid-cols-2 lg:grid-cols-3` (currently
  `grid-cols-1 sm:grid-cols-2 lg:grid-cols-3` — already correct, just verify the
  `sm:col-span-2 lg:col-span-1` on description field)

**Todo List**
1. In `src/app/super-admin/coupons/page.tsx`:
   - Add `md:hidden` card list + `hidden md:block` table wrapper
   - Each card: code bold monospace, type + value in a row, module + expiry in a row,
     redemptions count, active badge, deactivate button at bottom if active
   - Verify create form grid is fully responsive (no changes needed if already correct)

**Relevant Context**
- `src/app/super-admin/coupons/page.tsx` lines 166–246 (table) and 248–357 (form)

**Status**: [ ] pending

---

## Sub-Task 7 — New School form: verify mobile layout

**Intent**
The new school form already uses `grid-cols-1 sm:grid-cols-2` throughout and
`max-w-2xl mx-auto` for centering. It is likely already responsive. Verify and fix
any padding or input sizing issues on mobile.

**Expected Outcomes**
- Form sections render cleanly at 320 px with no overflow
- Breadcrumb + heading row wraps gracefully on small screens
- No table involved — the main risk is just padding

**Todo List**
1. Read `src/app/super-admin/schools/new/page.tsx` and confirm all grid usage is
   `grid-cols-1 sm:grid-cols-2`
2. Add `px-4` outer padding guard if the `max-w-2xl` container lacks horizontal
   breathing room on very small screens
3. Ensure action buttons at the bottom stack on mobile: `flex flex-col sm:flex-row gap-3`

**Relevant Context**
- `src/app/super-admin/schools/new/page.tsx` lines 111–299

**Status**: [ ] pending

---

## Implementation Order

```
Sub-Task 1 (layout shell) → Sub-Task 2 (dashboard) → Sub-Task 3 (schools list)
  → Sub-Task 4 (school detail) → Sub-Task 5 (audit) → Sub-Task 6 (coupons)
  → Sub-Task 7 (new school form)
```

Sub-Task 1 must go first — it provides the mobile shell that all other pages render
inside. Sub-tasks 2–7 are independent of each other after Sub-Task 1.

---

## Non-Goals

- No new npm packages
- No changes to API routes
- No changes to the main `/dashboard` layout
- No animations beyond the existing `transition-all duration-200` pattern
- No dark mode

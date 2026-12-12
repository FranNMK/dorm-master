# KBSS Dorm System — Improvements Plan

## Top-Level Overview

This plan covers 9 areas of work:
1. Fix the audit API unnecessary transaction (bug)
2. Remove `@next/font` deprecated warning (cleanup)
3. Remove `capacity` from dorms UI — derive bed count from actual beds
4. Fix reports section — dorm filter broken on all 7 report pages
5. Add structured system logger writing to `logs/app.log`
6. Build a full analytics dashboard with KPI cards, pie/bar charts, filters by class/dorm/year
7. Add NProgress-style top loading bar on tab/page navigation
8. Add logout confirmation modal with spinner
9. Add collapsible sidebar with toggle button

Each sub-task is scoped to be implemented one at a time and verified before moving on.

---

## Sub-Task 1 — Fix Bug: Remove Unnecessary Transaction in Audit API

**Status:** `[x] done`

**Intent:**
The `GET /api/admin/audit` route wraps two read-only SELECT queries in a `prisma.$transaction()`. This adds unnecessary DB overhead (write lock acquisition, round-trip overhead) with no benefit since neither query writes data. Logs show `BEGIN`/`COMMIT` for every audit GET request.

**Expected Outcomes:**
- `/api/admin/audit` runs the count and findMany in parallel using `Promise.all` instead
- No `BEGIN`/`COMMIT` wrappers appear in the terminal logs for GET audit requests

**Todo List:**
1. Open `src/app/api/admin/audit/route.ts`
2. Replace `prisma.$transaction([count, findMany])` with `Promise.all([count, findMany])`

**Relevant Context:**
- File: `src/app/api/admin/audit/route.ts` lines 30–38

---

## Sub-Task 2 — Fix Warning: Remove `@next/font` Deprecated Package

**Status:** `[x] done`

**Intent:**
The project uses `@next/font` which is deprecated. All imports must switch to the built-in `next/font`. This removes the startup warning.

**Expected Outcomes:**
- `@next/font` is removed from `package.json`
- Any `import ... from "@next/font"` usages are updated to `next/font`
- The startup deprecation warning no longer appears

**Todo List:**
1. Search the entire `src/` tree for `from "@next/font"` imports
2. Update each import to the equivalent `next/font` import
3. Remove `"@next/font"` from `package.json` dependencies

**Relevant Context:**
- `package.json` line 16: `"@next/font": "^14.2.15"`

---

## Sub-Task 3 — Remove `capacity` from Dormitories UI; Derive Count from Beds

**Status:** `[x] done`

**Intent:**
The `Dorm.capacity` field is a manually entered integer that becomes inconsistent with the actual number of beds added. The user wants the bed count to be the only source of truth — derived automatically from `_count.beds` on the dorm. 

**Decision confirmed:** Keep the DB column (no migration needed), but:
- Remove `capacity` from the create/edit form entirely
- Remove the `Capacity` column from the dorms table
- Make `capacity` optional (defaults to 0) in the POST/PATCH API so existing code doesn't break
- Internally, wherever occupancy calculations need "total beds" use `_count.beds` not `capacity`

**Expected Outcomes:**
- Dorms table shows: Code | Name | Patron | Cubes | Beds | Actions
- Create/Edit dorm form has fields: Dorm Code, Dorm Name, Patron only
- API accepts POST without `capacity` (defaults 0)
- The dorm description text in the page header no longer mentions "capacity"

**Todo List:**
1. Open `src/app/dashboard/dorms/page.tsx`
2. Remove `capacity` from `DormFormData` interface and `useState` initial value
3. Remove the "Capacity (beds)" `FormRow` from the form JSX
4. Remove the `capacity` check from `handleSubmit` validation
5. Remove `capacity` from the PATCH body sent in `handleSubmit`
6. Remove the `capacity` column definition from the `COLUMNS` array
7. Remove `capacity` from the `Dorm` TypeScript interface on the page
8. Open `src/app/api/dorms/route.ts` — make `capacity` optional in POST validation, default to `0`
9. Open `src/app/api/dorms/[id]/route.ts` — confirm `capacity` is already optional in PATCH (no change needed)

**Relevant Context:**
- `src/app/dashboard/dorms/page.tsx` — form (line 82–85), columns (line 125), interface (line 11)
- `src/app/api/dorms/route.ts` lines 41–43 — POST validation requires capacity

---

## Sub-Task 4 — Fix Reports: Dorm Filter Not Populating

**Status:** `[x] done`

**Intent:**
All 7 report pages call `fetch("/api/dorms").then(r => r.json())` and pass the result directly to `setDorms(d)`. But the API returns `{ dorms: [...], total, page, limit }`, not a bare array. So `d` is an object, not an array — the dorm filter dropdown is always empty.

**Expected Outcomes:**
- All report pages extract `.dorms` from the API response correctly
- Dorm filter dropdowns in all 7 reports populate with actual dorm names
- Filtering by dorm works and updates the report data

**Todo List:**
1. Open each of the 7 report pages under `src/app/dashboard/reports/`
2. In each one, find the `fetch("/api/dorms")` call and change `setDorms(d)` to `setDorms(d.dorms ?? [])`
3. Report pages to fix: `beds-per-class`, `beds-per-dorm`, `unoccupied-beds`, `beds-for-repair`, `dorm-secretaries`, `dorm-cleaners`, `class-lists`
4. Also check: the `dorms` state is typed as `Dorm[]` — confirm the type matches what the API returns

**Relevant Context:**
- Each report page has a `useEffect` that calls `Promise.all([fetch academic-years, fetch dorms])`
- `src/app/api/dorms/route.ts` line 31: returns `{ dorms, total, page, limit }`
- `src/components/reports/ReportShell.tsx` — `dorms` prop expects `FilterOption[]` with `.value` and `.label`

---

## Sub-Task 5 — Add Structured System Logger (writes to `logs/app.log`)

**Status:** `[x] done`

**Intent:**
There is no server-side activity log. Add a lightweight logger that appends JSON-line entries (with timestamps) to `logs/app.log`. Log critical events: login success, login failure, logout, and any unhandled API errors. This gives visibility into what's happening when the system is running.

**Expected Outcomes:**
- `src/lib/logger.ts` exists with `logger.info(event, meta)`, `logger.warn(event, meta)`, `logger.error(event, meta)` functions
- Each log line in `logs/app.log` is a JSON object with: `{ ts, level, event, ...meta }`
- Example entries:
  - `{"ts":"2025-01-01T08:00:00.000Z","level":"info","event":"login_success","email":"admin@kbss.ac.ke","ip":"127.0.0.1"}`
  - `{"ts":"...","level":"warn","event":"login_failed","email":"wrong@test.com","ip":"..."}`
  - `{"ts":"...","level":"info","event":"logout","email":"admin@kbss.ac.ke"}`
- Login and logout routes use the logger
- The `logs/` directory is created automatically if it doesn't exist
- `logs/app.log` is added to `.gitignore`

**Todo List:**
1. Create `src/lib/logger.ts` — uses Node.js `fs.appendFileSync` to write JSON lines to `logs/app.log`, creates the dir if missing, also `console.log`s to stdout
2. Open `src/app/api/auth/login/route.ts` — add `logger.info("login_success", { email, ip })` on success and `logger.warn("login_failed", { email, ip })` on wrong password or not found
3. Open `src/app/api/auth/logout/route.ts` — add `logger.info("logout", { email })` (read email from session before clearing)
4. Add `logs/` to `.gitignore`

**Relevant Context:**
- `src/app/api/auth/login/route.ts` — login handler
- `src/app/api/auth/logout/route.ts` — logout handler
- `src/lib/session.ts` — session reading (`getSession()`)
- Node.js `fs` and `path` modules available server-side

---

## Sub-Task 6 — Build Full Analytics Dashboard

**Status:** `[x] done`

**Intent:**
The main dashboard shows only menu cards. Replace the top of the page with a live analytics section showing:
- KPI stat cards (total students, total beds, occupied, unoccupied, beds for repair) — **these update when filters change**
- A pie chart of overall bed occupancy (occupied vs. unoccupied) — updates with filters
- A bar chart of occupied beds per dorm — updates with filters
- A per-dorm breakdown table (dorm name, total beds, occupied, unoccupied, % occupancy)
- Filters: by academic class (F3, F4, G10, G11, G12), by dorm, by academic year

**Filter behaviour (confirmed):** When a filter is active, ALL displayed numbers — KPI cards, charts, and table — reflect only the filtered subset. Example: filtering by "Simba" dorm makes KPI cards show only Simba's bed counts.

The menu cards remain below the analytics section for navigation.

**Expected Outcomes:**
- `GET /api/analytics` endpoint exists, returning the full raw dataset in one response
- The dashboard derives filtered KPI numbers client-side from the raw data whenever a filter changes
- Dashboard client component renders KPI tiles + charts + table, all reactive to the same filter state
- Charts use `recharts` — if not installed, add it
- Loading skeleton shown while data fetches
- Analytics section is clearly labelled "Overview" or "Analytics"

**Analytics API response shape (always returns full unfiltered data; filtering is client-side):**
```json
{
  "perDorm": [
    { "dormCode": "A", "dName": "Simba", "totalBeds": 120, "occupiedBeds": 110, "unoccupiedBeds": 10, "bedsForRepair": 2 }
  ],
  "perClass": [
    { "cClass": "F3", "studentCount": 110, "assignedCount": 95 }
  ],
  "dorms": [{ "dormCode": "A", "dName": "Simba" }],
  "years": [{ "yearId": 30001, "label": "2024/2025", "isCurrent": true }]
}
```

**Client-side derived KPIs (computed from filtered perDorm + perClass):**
- `totalStudents` = sum of `perClass[].studentCount` (filtered by class if class filter active)
- `totalBeds` = sum of `perDorm[].totalBeds` (filtered by dorm if dorm filter active)
- `occupiedBeds` = sum of `perDorm[].occupiedBeds`
- `unoccupiedBeds` = sum of `perDorm[].unoccupiedBeds`
- `bedsForRepair` = sum of `perDorm[].bedsForRepair`

**Todo List:**
1. Check if `recharts` is in `package.json`; if not, add it
2. Create `src/app/api/analytics/route.ts` — queries: per-dorm bed stats (total, occupied, unoccupied, for-repair), per-class student + assignment counts, list of dorms and years for filter dropdowns
3. Convert `src/app/dashboard/page.tsx` from a server component to a client component (`"use client"`)
4. Add `useEffect` that fetches `/api/analytics` on mount; store raw data in state
5. Add filter state: `selectedClass`, `selectedDorm`, `selectedYear` — all default to `""` (all)
6. Add a `useMemo` or derived variables that apply the active filters to `perDorm` and `perClass`, then compute the 5 KPI numbers from the filtered arrays
7. Build `StatCard` component for the KPI tiles (inline or in `src/components/ui/StatCard.tsx`)
8. Add filter controls: class dropdown, dorm dropdown, year dropdown
9. Add a `PieChart` from recharts showing occupied vs. unoccupied (from filtered totals)
10. Add a `BarChart` from recharts showing occupied bed count per dorm (from filtered perDorm)
11. Add the per-dorm summary table (from filtered perDorm)
12. Keep the existing menu cards section below analytics
13. Add loading skeleton for the analytics section

**Relevant Context:**
- `src/app/dashboard/page.tsx` — currently server component, no stats
- `src/components/ui/EmptyState.tsx` — `LoadingCards` for skeleton pattern
- Recharts: `PieChart`, `BarChart`, `Bar`, `Cell`, `Tooltip`, `Legend`, `ResponsiveContainer`
- Tailwind classes consistent with existing style: `border-primary/20`, `bg-neutral`, `text-primary`

---

## Sub-Task 7 — Add NProgress-Style Loading Bar on Navigation

**Status:** `[x] done`

**Intent:**
When navigating between sidebar tabs there is no visual feedback while the new page loads. Add a thin animated progress bar at the top of the viewport (NProgress style) that starts when a navigation begins and completes when the page finishes rendering.

**Expected Outcomes:**
- A thin colored bar (using the accent color) slides across the top of the screen during page navigation
- The bar appears immediately on link click, animates to ~80%, then completes when the new route renders
- Works for all sidebar navigation links
- Also shows on the login form submit → dashboard redirect
- Uses the `next-nprogress-bar` package (lightweight, works with Next.js App Router) OR a custom implementation using `usePathname` change detection

**Todo List:**
1. Add `next-nprogress-bar` package (or implement custom using `usePathname`)
2. If using `next-nprogress-bar`: wrap the app in its `AppProgressBar` provider in `src/app/layout.tsx` or in `DashboardLayoutClient.tsx`
3. Configure bar color to match the accent color (`#FCA311` from the design system)
4. Test that it appears on sidebar navigation and disappears when page loads
5. Also add a spinner state to the login button (check `src/app/login/page.tsx` — ensure it's fully covered)

**Relevant Context:**
- `src/components/layout/DashboardLayoutClient.tsx` — sidebar nav links
- `src/app/layout.tsx` — root layout where a client provider can be added
- `src/app/login/page.tsx` — login form, check button loading state

---

## Sub-Task 8 — Add Logout Confirmation Modal

**Status:** `[x] done`

**Intent:**
Clicking "Logout" currently calls the API immediately with no confirmation. A confirmation modal prevents accidental logouts.

**Expected Outcomes:**
- Clicking "Logout" in the header opens a small modal: "Are you sure you want to log out?"
- Two buttons: "Cancel" (closes modal) and "Confirm Logout" (calls API + redirects)
- While the logout request is in-flight, the Confirm button shows a spinner and is disabled
- Modal uses the same backdrop/style as existing modals (`fixed inset-0 z-50 bg-primary/60 backdrop-blur-sm`)
- Pressing Escape or clicking the backdrop also closes the modal

**Todo List:**
1. Create `src/components/layout/LogoutModal.tsx` — a simple focused component with the confirmation UI
2. Add `showLogoutModal` state to `DashboardLayoutClient`
3. Change the Logout button onClick to `setShowLogoutModal(true)`
4. Render `<LogoutModal>` at the bottom of the layout when `showLogoutModal` is true
5. On confirm: set `isLoggingOut` state → true, call `fetch("/api/auth/logout", { method: "POST" })`, then `window.location.href = "/login"`
6. On cancel or Escape key: close the modal

**Relevant Context:**
- `src/components/layout/DashboardLayoutClient.tsx` lines 76–84 — current logout button
- `src/components/students/ReassignYearModal.tsx` — simpler existing modal to follow for pattern/style

---

## Sub-Task 9 — Add Collapsible Sidebar

**Status:** `[x] done`

**Intent:**
The sidebar is always full-width on desktop. Add a toggle button that collapses it to show only icons (or hides it entirely) to give more horizontal space for the main content area on smaller desktops. On mobile it already works as an overlay — this change applies to `md:` and larger screens only.

**Expected Outcomes:**
- A toggle button (chevron/arrow icon or hamburger) is visible at the top of the sidebar on desktop
- Clicking it collapses the sidebar to a narrow icon-only strip (e.g. 48px wide) or hides it
- The nav items show only their icon initial in collapsed mode, with a tooltip on hover
- The main content area expands to fill the freed space
- The collapsed/expanded state persists in `localStorage` so it survives page refreshes
- On mobile the existing overlay behavior is unchanged

**Todo List:**
1. Add `sidebarCollapsed` state to `DashboardLayoutClient` with `localStorage` persistence
2. Add a toggle button at the top of the `<aside>` element (desktop only, `hidden md:flex`)
3. Apply conditional width classes: `w-64` (expanded) vs `w-12` (collapsed) with `transition-all duration-200`
4. In collapsed mode, hide nav item text labels, show only a 2-letter abbreviation or emoji initial
5. Add `title` attribute to collapsed nav links for tooltip accessibility
6. Adjust the `<main>` layout to respond to sidebar width change (the flex layout already handles this)

**Relevant Context:**
- `src/components/layout/DashboardLayoutClient.tsx` — full sidebar implementation
- Nav items in `NAV_ITEMS` array — will need icon/abbreviation added to each item for collapsed state

---

## Implementation Order

```
Sub-task 1 → Sub-task 2 → Sub-task 3 → Sub-task 4
   (bugs/cleanup first)

Sub-task 5 → Sub-task 6 → Sub-task 7 → Sub-task 8 → Sub-task 9
   (new features, left to right)
```

## Notes

- All styling follows existing Tailwind conventions: `border-primary/20`, `bg-neutral`, `text-primary`, `text-accent`, `rounded-sm`
- Do not add npm packages unless strictly needed (logger: none needed; charts: recharts; progress bar: next-nprogress-bar)
- The `logs/` directory must be in `.gitignore`
- No DB migrations are needed for any sub-task

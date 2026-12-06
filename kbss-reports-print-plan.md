# KBSS Reports — Print & Export Fix Plan

## Top-Level Overview

The reports section has two related issues with printing and exporting:

**Problem 1 — Print cuts off data or shows blank**
Every report page wraps the data table in `<div className="hidden md:block ... print-table">`.
Tailwind generates `display: none` for `hidden` and `display: block` for `md:block` using a breakpoint media query.
When the browser's print preview renders at a paper width narrower than `md` (768px), the `md:block` rule does not apply and `hidden` wins — the table is `display: none` and nothing prints.
Even on a wide screen, the CSS `@media print` override of `.print-table { display: block }` has lower specificity than Tailwind's responsive utility, so it may not win.
**Fix:** Add an explicit `@media print` rule that forces the `.print-table` wrapper to `display: block !important` (already present in globals.css) AND override the `hidden` class so the table is always visible during print.
The simplest fix is to add `print:block` Tailwind utility (available in Tailwind v3) to the desktop table div, replacing or supplementing `hidden md:block`. This ensures the table is always rendered during print regardless of paper width.

**Problem 2 — Print only shows what is on screen (pagination)**
Currently all report pages fetch ALL data with no pagination — the full dataset is in the client DOM. So `window.print()` already has all rows available. This is correct. No change needed here.

**Problem 3 — Excel export already works correctly**
The export route re-queries the DB independently with the same filters. It always exports ALL matching rows. No change needed.

**Problem 4 — Print header grouping (class-lists)**
The class-lists report mixes all classes together. For print, group rows by class with a visible header row between each class group so the printed document is easier to read. Same for beds-per-class.

---

## Sub-Task 1 — Fix CSS: Make Print Table Always Visible During Print

**Status:** `[ ] pending`

**Intent:**
The `hidden md:block` Tailwind classes on the desktop table wrapper cause the table to be invisible in print preview on narrow paper widths. Add `print:block` to ensure it always shows during print, and add a CSS override to handle Tailwind specificity.

**Expected Outcomes:**
- Printing any report page always shows the full data table, regardless of paper size/orientation
- The mobile cards section (`md:hidden`) is hidden during print (already works via `.no-print` class)
- All rows in the fetched dataset appear in print preview (no truncation)
- School header, title, and date appear at the top of the printed page

**Todo List:**
1. Open `src/app/globals.css` — in the `@media print` block, add a rule to force any `hidden` element that is also a `.print-table` to display as block
2. Open each of the 7 report pages and change the desktop table div from `className="hidden md:block ... print-table"` to `className="hidden md:block print:block ... print-table"` — the `print:block` Tailwind utility overrides `hidden` during print
3. Also ensure the mobile cards div has `className="md:hidden no-print"` (it already does via `no-print` class) so it hides during print
4. Verify: on `beds-per-class`, `beds-per-dorm`, `unoccupied-beds`, `beds-for-repair`, `dorm-secretaries`, `dorm-cleaners`, `class-lists` — all 7 pages

**Relevant Context:**
- `src/app/globals.css` — `@media print` block at line 11
- All 7 report pages — desktop table div has `hidden md:block` on the outer wrapper
- Tailwind v3 supports `print:` variant (enabled by default for `display` utilities)

---

## Sub-Task 2 — Improve Print Layout: Group Rows by Class / Dorm

**Status:** `[ ] pending`

**Intent:**
When printing class-lists or beds-per-class, all rows are shown in one flat table. Add a visual group separator (a shaded header row) between each class group so the printed document is easier to read and use. Same for beds-per-dorm (group by dorm name).

**Expected Outcomes:**
- Group separator rows are visible **on screen and in print** — not hidden in either context
- Class-lists shows a shaded "Form 3" header row, then all F3 students, then a "Form 4" header row, etc.
- Beds-per-class groups rows by class with a visible header row for each class
- Beds-per-dorm groups rows by dorm name with a visible header row for each dorm
- dorm-secretaries and dorm-cleaners group rows by dorm with a visible header row
- When printing across multiple pages, the **`<thead>` repeats on every page** via CSS `thead { display: table-header-group }` (browsers support this natively for `<table>`)
- Group separator header rows also repeat where possible using CSS `page-break-inside: avoid` on each group block

**Todo List:**
1. Open `src/app/dashboard/reports/class-lists/page.tsx` — in the table `<tbody>`, instead of `rows.map(r => ...)`, group rows by `r.cClass` first, then render a `<tr>` separator for each class group before its rows
2. Open `src/app/dashboard/reports/beds-per-class/page.tsx` — same grouping by `r.student.cClass`
3. Open `src/app/dashboard/reports/beds-per-dorm/page.tsx` — group by `r.bed.dorm.dName`
4. Open `src/app/dashboard/reports/dorm-secretaries/page.tsx` — group by `r.dorm.dName`
5. Open `src/app/dashboard/reports/dorm-cleaners/page.tsx` — group by `r.dorm.dName`
6. The separator row style: `<tr className="bg-primary/10"><td colSpan={N} className="px-4 py-1.5 text-xs font-bold text-primary uppercase tracking-wide">{groupLabel}</td></tr>`

**Relevant Context:**
- Each report page already has the full data set in `rows` state
- Group key: class-lists → `r.cClass`; beds-per-class → `r.student.cClass`; beds-per-dorm → `r.bed.dorm.dName`; dorm-secretaries/cleaners → `r.dorm.dName`

---

## Sub-Task 3 — Add Print-Specific Page Break Hints

**Status:** `[ ] pending`

**Intent:**
When a report has many rows that span multiple printed pages, class group sections should ideally start on a fresh page or at least not break mid-group. Add CSS `page-break-before: auto` hints to group separator rows so browsers try to keep groups together.

**Expected Outcomes:**
- Each class/dorm group separator row has `print:break-before-auto` applied
- The existing `tr { page-break-inside: avoid }` rule in globals.css continues to prevent rows splitting mid-row
- Print preview looks clean with groups starting at logical boundaries

**Todo List:**
1. Open `src/app/globals.css` — add `.print-group-header { break-before: auto; }` rule inside `@media print`
2. Add `className="print-group-header ..."` to each group separator `<tr>` added in Sub-task 2

**Relevant Context:**
- `src/app/globals.css` `@media print` block

---

## Notes

- Sub-tasks 1, 2, 3 build on each other — do in order
- Excel export already works fully (independent DB query, all rows, all filters) — no changes needed there
- No API changes needed — all data is already fetched client-side before print
- The `print:` Tailwind variant works for `display` utilities in Tailwind v3 (the project uses Tailwind v3.4.1)

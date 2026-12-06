# Naming & Rebrand History

This document records the rename from **Kigumo Bendera Dorms** (`kbss-dorm-system`) to **Dorm Master** (`dorm-master`) and clarifies what changed and what intentionally remained unchanged.

---

## Timeline

1. **Legacy Baseline:** Kigumo Bendera Senior School managed boarding records in a standalone Microsoft Access database ("Kigumo Bendera High School Dorms System").
2. **Capstone v1.0 (`capstone-v1.0` at `99719fa`):** Built and verified the Next.js 14 + Prisma + TiDB Serverless web application under the name **Kigumo Bendera Dorms** (`kbss-dorm-system`, `package.json` name `kbss-scaffold`).
3. **Rebrand to Dorm Master (`chore/rebrand-dorm-master`):** Renamed the product to **Dorm Master** (`dorm-master`) because the boarding, bed-allocation, and duty-management workflows apply to any boarding school and the users are dorm masters. **Kigumo Bendera Senior School** remains the pilot school and first tenant; the system is currently single-school.

---

## What Changed

- **Brand & School Config Separation:** Added [`src/config/brand.ts`](../src/config/brand.ts) (`productName: "dorm-master"`, `displayName: "Dorm Master"`, logos, support/noreply placeholders) and [`src/config/school.ts`](../src/config/school.ts) (`schoolName: "Kigumo Bendera Senior School"`, location, accessor `getSchoolConfig()`).
- **UI Text, Metadata & Navigation:** Updated root layout metadata (title template `%s — Dorm Master`, description, Open Graph image), `/login`, `/forgot-password`, `/reset-password`, public pages (`/`, `/about`, `/contact`), dashboard header/nav, and dashboard page titles.
- **Brand Artwork & Icons:** Wired `public/brand/logo-emblem.svg` (login page and README header), `public/brand/logo-mark.svg` (dashboard top bar and public nav), `src/app/icon.svg` and `src/app/favicon.ico` (mark-only), `public/brand/apple-touch-icon.png`, and `public/brand/og-image.png` (`1200×630`).
- **Reports, Exports & Emails:** Report print headers and Excel headings read the active school name; report footers, Excel footers, workbook creator (`Dorm Master`), export filenames (`dorm-master-<report>-<date>.xlsx`), and Resend reset email subject/from-name/footer read from `brandConfig` + `schoolConfig`.
- **Session Cookie Name:** Renamed `kbss_session` to `dorm_master_session` in [`src/lib/session.ts`](../src/lib/session.ts). **Impact:** Existing browser sessions issued under `kbss_session` are invalidated once upon deployment; staff simply sign in again to receive `dorm_master_session`.
- **Identifiers & Demo Data:** Updated `package.json` (`name: "dorm-master"`, `repository`, `homepage`, seed cache folder), `src/lib/logger.ts` (`service: "dorm-master"`), `DashboardLayoutClient.tsx` sidebar localStorage key (`dorm_master_sidebar_collapsed`), `jest.config.js` (`displayName`), `.github/workflows/ci.yml` workflow/job names, and demo seed/test emails (`@dorm-master-demo.local`).

---

## What Did NOT Change

- **Database Name & Schema:** TiDB/MySQL database names (e.g. `kbss_dorms` in [`.env.example`](../.env.example) / [`DEPLOYMENT.md`](../DEPLOYMENT.md), `kbss_ci` in [`.github/workflows/ci.yml`](../.github/workflows/ci.yml)) and Prisma table/column names in [`prisma/schema.prisma`](../prisma/schema.prisma) were left untouched.
- **Environment Variable Names:** `DATABASE_URL`, `SESSION_SECRET`, `APP_BASE_URL`, `RESEND_API_KEY`, `RESEND_FROM`, `ALLOW_SEED`, `DEMO_ADMIN_PASSWORD`, and `DEMO_DORMMASTER_PASSWORD` were left unchanged.
- **School Identity & Asset Tags:** Kigumo Bendera Senior School remains the pilot school in [`src/config/school.ts`](../src/config/school.ts), and existing school asset tags / historical SRS and plan documents were preserved.
- **Single-School Scope:** Multi-tenancy was not implemented yet; `src/config/school.ts` serves as a clean seam for a future database-backed `School` record.

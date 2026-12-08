# 2-Minute Capstone Pitch Outline — Dorm Master

> Target length: ~2 minutes (approx. 260–300 spoken words).
> Fill in the `<!-- TODO(frank): ... -->` items before recording.

---

## 0:00 – 0:25 | The Problem

- Kigumo Bendera Senior School previously managed boarding records using a legacy standalone Microsoft Access database.
- Pain points: single-PC access, no concurrent updates by Dorm Masters, manual bed allocation prone to double-booking and same-stream clustering, no historical bed-assignment trail, and no privacy boundary around special-needs accommodation notes.

## 0:25 – 1:15 | The Solution & Live Demo Walkthrough

- Built **Dorm Master** (`dorm-master`, piloted at Kigumo Bendera Senior School), a Next.js 14 + TypeScript + Prisma + TiDB Serverless web application deployed on Vercel (`fra1`).
- **Demo steps (use disposable demo DB with `DEMO-*` records only):**
  1. Show role-based login (`/login`) and Analytics Dashboard (`/dashboard`).
     <!-- TODO(frank): insert live demo URL and exact screen-recording clip notes -->
  2. Show Student records (`/dashboard/students`), highlighting 8-4-4 + CBC support, bulk Excel/CSV upload, and Admin-only `specialNeedNote` privacy vs. Dorm Master view.
  3. Show Bulk Bed Allocation (`/dashboard/allocation/bulk`): select class + primary category (`lower_odd`), preview stream-interleaved allocation with cascading `upper_even` fallback and 3-bed gap repair, then commit atomically with `AuditLog`.
  4. Show Special Bed Assignment (`/dashboard/allocation/special`) for `requiresSingleBed` students and one-click `.xlsx` report export (`/dashboard/reports`).

## 1:15 – 1:40 | Engineering & Verification Status

- Unified Next.js App Router monolith with custom `jose` HS256 JWT sessions, server-side RBAC + `dormScope` enforcement, Zod payload validation, and GitHub Actions CI (`tsc`, `eslint`, `jest`, `next build`).
- Automated test suite covers the allocation algorithm (`allocator.spec.ts`), auth helpers, and API route authorization/privacy/audit behavior (`routes.e2e-spec.ts`) — **54 tests passing across 6 suites**.
- <!-- TODO(frank): add verified Vercel deployment status and any user/school feedback once confirmed -->

## 1:40 – 2:00 | Next Steps

- Add login attempt throttling (5 failures → 15-minute lockout) and hashed reset tokens.
- Migrate schema management from `prisma db push` to versioned `prisma migrate` workflows.
- <!-- TODO(frank): add school rollout timeline or next-term onboarding plan -->

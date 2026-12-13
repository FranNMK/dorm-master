# Contributions & Attribution

This document records repository commit activity and provides a structured template for personal authorship and AI-assistance attribution for the **Dorm Master** (`dorm-master`, originally Kigumo Bendera Dorms / `kbss-dorm-system`) capstone submission.

---

## Git Identity Note

`git shortlog -sn HEAD` currently shows four author identities:

| Identity | Commits |
|---|---|
| `KBSS Dev` | 59 |
| `Francis Kienji` | 7 |
| `FranNMK` | 3 |
| `Francis` | 1 |
| **Total** | **70** |

**TODO(frank):** Confirm whether all four identities are yours by writing either "all four identities are me" or listing any that are not. Once confirmed, a `.mailmap` file will be added to consolidate them in `git shortlog` output. Commits made through an AI assistant (e.g., GitHub Copilot, Claude) carry your configured git author identity — this is factually noted in the AI Assistance Disclosure section below.

*Counts and HEAD SHA verified at time of commit on this branch (`docs/resubmission-fixes`). Run `git shortlog -sn HEAD` again after any further commits to get the final totals for the main branch.*

---

## Git Commit Summary

Output from `git shortlog -sn HEAD` on branch `docs/resubmission-fixes`, HEAD `dff0d1fbd478752697041beac2219da0cbd31bbb` (2026-12-13):

**Total commits:** 70
**First commit date:** 2026-09-09
**Most recent commit date:** 2026-12-13

---

## Major Commit Milestones (`git log --oneline`)

- `dfcb65b` — Initial commit from Create Next App
- `ba02573` — Project scaffold, Prisma schema, Tailwind tokens, `src/lib/db.ts`
- `9b6e973`, `9ec3fed` — Initial Auth0 v4 integration and unit tests
- `58f195e`, `98fff38` — Public homepage, carousel, and local school images
- `e0b1ffe`, `9c26fbe`, `5c0535f`, `6c50cb6` — Core modules: Students, Dorms/Cubes/Beds, Bed Allocation, Reports, Secretaries/Cleaners, Admin
- `57cbbf5` — Replace Auth0 with custom email+password session auth (`jose` + `bcryptjs` + Resend)
- `56ac0b4`, `aac31a4` — Bulk student upload/delete/year-reassign, Academic Years, Bulk Bed Allocation, Special Bed Assignment
- `0054c90` — Security: remove `.env` from git tracking and strengthen `.gitignore`
- `ebbf560` — Cleaning areas/groups/assignments, Prefects, Analytics dashboard, and print improvements
- `6a7677a`–`0387197` — Production build fixes, server-side `dormScope` & `specialNeedNote` hardening, demo seed script, allocator & route-handler tests, Zod validation, CI workflow, super-admin mobile responsiveness
- `ad5a558`, `c0c1313`, `dff0d1f` — Resubmission: public `/api/health` endpoint, extracted `bulk-validation.ts`, new e2e tests, `TEST_REPORT.md`, README and docs update (branch `docs/resubmission-fixes`)

---

## Areas Touched (derived from `git log --stat`)

The most frequently modified files across the commit history (top 20 by number of commits touching the file):

| File / Area | Commits touching it |
|---|---|
| `package.json` / `package-lock.json` | 15 / 11 |
| `src/lib/auth.ts` | 9 |
| `src/app/api/reports/[report]/export/route.ts` | 9 |
| `README.md` | 9 |
| `src/components/layout/DashboardLayoutClient.tsx` | 8 |
| `src/app/layout.tsx` | 7 |
| `src/app/dashboard/page.tsx` | 7 |
| `src/app/api/__tests__/routes.e2e-spec.ts` | 7 |
| `prisma/schema.prisma` | 7 |
| `src/middleware.ts` | 6 |
| `src/app/dashboard/students/[id]/page.tsx` | 6 |
| `src/app/api/auth/reset-request/route.ts` | 6 |
| `src/app/api/allocation/route.ts` | 6 |
| `src/lib/session.ts` | 5 |
| `src/app/api/students/route.ts` | 5 |
| `src/app/api/students/bulk/route.ts` | 5 |
| `src/app/api/students/[id]/route.ts` | 5 |
| `prisma/seed.ts` | 5 |
| `src/app/(public)/page.tsx` | 5 |
| `src/config/brand.ts` | 4 |

---

## What I Personally Built

<!-- TODO(frank): describe in your own words what you personally designed, wrote, and verified. Suggested topics:
  - Requirements gathering (SRS for Kigumo Bendera Senior School)
  - Database modeling (Prisma schema: 16 models, 8 enums, composite tenant keys)
  - Domain rules you encoded: 8-4-4 vs CBC class structures, stream separation, special-needs bed flagging, dorm-scope access control
  - UI/UX flows you designed: bulk upload wizard, allocation preview-before-commit, print layouts
  - Deployment configuration: Vercel project setup, TiDB Serverless region, Resend DNS, super-admin bootstrap
  - Security decisions: JWT over sessions, bcrypt, forceLogoutAt, unsafeDb ESLint guard, tenant proxy design
  - Any Phase 1 → Phase 2 architectural decisions you made and why
-->

---

## AI Assistance Disclosure

<!-- TODO(frank): document honestly where AI coding assistants were used. Suggested topics:
  - Which tools were used (e.g., GitHub Copilot, Claude/IBM Bob, ChatGPT)
  - What they were used for: scaffolding, code generation, test writing, documentation formatting, code review / hardening
  - How you reviewed, tested, and verified all AI-generated changes before committing
  - Which parts of the codebase were written entirely by you without AI assistance
-->

**Factual note:** Commits made through an AI coding assistant carry the git author identity configured in the local git environment (the `user.name` / `user.email` set in `.gitconfig`). All commits in this repository therefore appear under one of the four identities listed above regardless of whether a human or an AI tool authored the specific lines. The `git shortlog` counts above reflect commit authorship as recorded by git, not necessarily line-by-line authorship.

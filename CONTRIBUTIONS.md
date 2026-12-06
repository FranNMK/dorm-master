# Contributions & Attribution

This document records repository commit activity and provides a structured template for personal authorship and AI-assistance attribution for the **Dorm Master** (`dorm-master`, originally Kigumo Bendera Dorms / `kbss-dorm-system`) capstone submission.

---

## Git Commit Summary

Output from `git shortlog -sn HEAD` (as of commit `7d7a8d9`, before final documentation commit):

| Author | Commits |
|---|---|
| `KBSS Dev` | 22 |
| `Francis` | 1 |
| **Total** | **23** |

<!-- TODO(frank): re-run `git shortlog -sn HEAD` after the final commit if you want the table updated to include the documentation commit, and clarify if `KBSS Dev` and `Francis` are both your git author identities. -->

### Major Commit Milestones (`git log --oneline`)

- `dfcb65b` — Initial commit from Create Next App
- `ba02573` — Project scaffold, Prisma schema, Tailwind tokens, `src/lib/db.ts`
- `9b6e973`, `9ec3fed` — Initial Auth0 v4 integration and unit tests
- `58f195e`, `98fff38` — Public homepage, carousel, and local school images
- `e0b1ffe`, `9c26fbe`, `5c0535f`, `6c50cb6` — Core modules: Students, Dorms/Cubes/Beds, Bed Allocation, Reports, Secretaries/Cleaners, Admin
- `57cbbf5` — Replace Auth0 with custom email+password session auth (`jose` + `bcryptjs` + Resend)
- `56ac0b4`, `aac31a4` — Bulk student upload/delete/year-reassign, Academic Years, Bulk Bed Allocation, Special Bed Assignment
- `0054c90` — Security: remove `.env` from git tracking and strengthen `.gitignore`
- `ebbf560` — Cleaning areas/groups/assignments, Prefects, Analytics dashboard, and print improvements
- `6a7677a`–`7d7a8d9` — Production build fixes, server-side `dormScope` & `specialNeedNote` hardening, demo seed script, allocator & route-handler tests, Zod validation, and CI workflow

---

## What I Personally Built

<!-- TODO(frank): describe in your own words the modules, requirements gathering (SRS), database modeling, UI/UX flows, domain rules (8-4-4 vs CBC, stream separation, special-needs workflow), and deployment configuration you personally designed, wrote, and verified. -->

---

## AI Assistance Disclosure

<!-- TODO(frank): document honestly where AI coding assistants were used (e.g., scaffolding, test generation, code review/hardening, documentation formatting) and how you reviewed, tested, and verified all changes. -->

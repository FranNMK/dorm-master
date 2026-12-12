# Dorm-Master — Documentation Index

All project documentation lives in this folder, organised into two phases.  
Start here if you're new to the codebase.

---

## Phase 1 — KBSS Pilot (`docs/phase-1-kbss/`)

> **Single-school era** — built specifically for Kigumo Bendera Senior School.  
> All files here are historical / reference documents.

| File | Description |
|---|---|
| [`README.md`](phase-1-kbss/README.md) | Phase 1 overview and feature summary |
| [`SYSTEM_DESIGN.md`](phase-1-kbss/SYSTEM_DESIGN.md) | Architecture Decision Records ADR-01 to ADR-05 (stack choices, auth migration, allocator design) |
| [`kigumo-bendera-dorm-srs.md`](phase-1-kbss/kigumo-bendera-dorm-srs.md) | Original Software Requirements Specification for the KBSS pilot |
| [`kbss-dorm-plan.md`](phase-1-kbss/kbss-dorm-plan.md) | Original 10-sub-task implementation plan (Auth0-based, historical) |
| [`kbss-cleaning-system-plan.md`](phase-1-kbss/kbss-cleaning-system-plan.md) | Plan: Cleaning Areas, Cleaning Groups, and Duty Assignment module |
| [`kbss-improvements-plan.md`](phase-1-kbss/kbss-improvements-plan.md) | Plan: 9 UX/analytics improvements (logger, analytics dashboard, sidebar, etc.) |
| [`kbss-reports-print-plan.md`](phase-1-kbss/kbss-reports-print-plan.md) | Plan: Print and Excel export bug fixes for the reports section |
| [`academic-years-plan.md`](phase-1-kbss/academic-years-plan.md) | Plan: Academic Year management page and student year-reassignment |
| [`bed-allocation-revised-plan.md`](phase-1-kbss/bed-allocation-revised-plan.md) | Plan: Revised bed allocation algorithm (FR-12 to FR-18) |
| [`student-bulk-operations-plan.md`](phase-1-kbss/student-bulk-operations-plan.md) | Plan: Bulk student upload, filtering, and operations |

---

## Phase 2 — Dorm-Master Platform (`docs/phase-2-dorm-master/`)

> **Multi-tenant SaaS era** — transforms the pilot into a managed platform  
> that any Kenyan boarding school can subscribe to.

| File | Description |
|---|---|
| [`README.md`](phase-2-dorm-master/README.md) | Phase 2 overview, migration notes, and feature checklist |
| [`dorm-master-platform-plan.md`](phase-2-dorm-master/dorm-master-platform-plan.md) | **Master build plan** — Tracks A (Foundation), B (Super-Admin), C (Billing & IntaSend) with full todo lists and status |
| [`ADR.md`](phase-2-dorm-master/ADR.md) | Architecture Decision Records ADR-06 to ADR-12 (multi-tenancy, billing, super-admin, Edge Runtime) |
| [`HISTORY.md`](phase-2-dorm-master/HISTORY.md) | Changelog: `feat/multi-school-tenancy` branch summary |
| [`MULTI_TENANCY.md`](phase-2-dorm-master/MULTI_TENANCY.md) | Deep-dive: tenant isolation implementation, `tenantDb()` proxy, ESLint enforcement |
| [`PITCH.md`](phase-2-dorm-master/PITCH.md) | 2-minute capstone pitch outline |

---

## Project-Root Docs

These files live in the repo root (not inside `docs/`) because they are operational references:

| File | Description |
|---|---|
| [`README.md`](../README.md) | Project overview, features, architecture, and directory tree |
| [`DEPLOYMENT.md`](../DEPLOYMENT.md) | Step-by-step Vercel + TiDB Serverless deployment guide |
| [`CONTRIBUTIONS.md`](../CONTRIBUTIONS.md) | Commit history, authorship attribution, and AI-assistance disclosure |

---

## Quick Navigation

**"Where is the Phase 2 build plan?"**  
→ [`docs/phase-2-dorm-master/dorm-master-platform-plan.md`](phase-2-dorm-master/dorm-master-platform-plan.md)

**"What architecture decisions were made?"**  
→ Phase 1 ADRs (stack, auth, allocator): [`docs/phase-1-kbss/SYSTEM_DESIGN.md`](phase-1-kbss/SYSTEM_DESIGN.md)  
→ Phase 2 ADRs (multi-tenancy, billing, Edge Runtime): [`docs/phase-2-dorm-master/ADR.md`](phase-2-dorm-master/ADR.md)

**"What is the original SRS?"**  
→ [`docs/phase-1-kbss/kigumo-bendera-dorm-srs.md`](phase-1-kbss/kigumo-bendera-dorm-srs.md)

**"How do I deploy?"**  
→ [`DEPLOYMENT.md`](../DEPLOYMENT.md)

# Global Saving Loader Plan

## Overview
`EqualizerLoader` (bars + percentage + progress bar) is only used on the bulk-allocation commit. Saves everywhere else (about 40 `fetch` write calls across ~20 pages/modals) show nothing but a disabled button, so the app feels stuck. Goal: show the same loader for every save/delete, with a progress percentage that finishes at 100% when the request completes.

## Approach (decided)
Instead of editing every page, mount ONE provider in the root layout that wraps `window.fetch`:
- Any non-GET/HEAD request is tracked and drives a single shared `EqualizerLoader` overlay.
- Covers current AND future save calls automatically, including `super-admin` pages and modals.
- Anti-flicker: overlay appears only if a request is still running after ~350 ms, and once shown stays at least ~600 ms. Instant saves never flash it.
- Progress: estimated percentage while waiting (the browser gives no real upload progress for `fetch`); jumps to 100% when the last tracked request finishes, held briefly, then hides.
- Context-aware label chosen from the URL (e.g. "Saving dormitories…", "Re-assigning students…", "Deleting…"), with generic fallbacks.

### Excluded on purpose
- `GET`/`HEAD` requests (reads).
- `/api/auth/*` (login, logout, password reset: they navigate away or have their own UI).
- `*/preview` endpoints (no writes; the re-assign preview fires on every dropdown change).
- `/api/students/bulk` (the CSV upload wizard already has its own phased progress UI).
- Any request sent with header `x-skip-loader: 1` (escape hatch for future calls).

## Sub-tasks

### 1. Request tracker (pure logic)
**Intent:** Decide which requests are tracked, what to call them, and expose a tiny subscribable store; wrap `fetch` safely.
**Todo:** `src/lib/saving-tracker.ts` with `shouldTrackRequest`, `labelForRequest`, `beginRequest`/store (`subscribe`, `getSnapshot`), `installSavingTracker(target)` (returns uninstall, idempotent, always ends tracking even on network errors). Unit tests in `src/lib/__tests__/saving-tracker.test.ts`.
**Status:** [x] done

### 2. Provider + overlay
**Intent:** Render the shared loader with anti-flicker timing.
**Todo:** `src/components/layout/SavingProvider.tsx` (installs the tracker in an effect, renders `EqualizerLoader` with `progress={100}` while finishing); mount in `src/app/layout.tsx` inside `ProgressBarProvider`.
**Status:** [x] done

### 3. Remove duplicate usage
**Intent:** The bulk-allocation page's own loader would now stack with the global one.
**Todo:** remove the local `<EqualizerLoader>` from `src/app/dashboard/allocation/bulk/page.tsx` (the global overlay labels `/api/allocation/bulk/commit` as "Allocating students…").
**Status:** [x] done

### 4. Verify and commit
**Todo:** `npm test`, `npx tsc --noEmit`, `npm run lint`; commit the mass-entry work and the loader work as two commits on the current branch (not pushed).
**Status:** [x] done

## Known limits
- Progress is an estimate, not byte-accurate.
- Requests started with something other than `fetch` (e.g. native form posts, `navigator.sendBeacon`) are not tracked.
- Server Actions are not used in this codebase, so nothing else needs hooking.

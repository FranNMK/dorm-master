import { useCallback, useEffect } from "react";

export const DISCARD_CHANGES_MESSAGE =
  "You have unsaved changes. Discard them and close this panel?";

type BeforeUnloadTarget = {
  addEventListener: (type: "beforeunload", listener: (e: BeforeUnloadEvent) => void) => void;
  removeEventListener: (type: "beforeunload", listener: (e: BeforeUnloadEvent) => void) => void;
};

/** `beforeunload` listener that triggers the browser's native "leave site?" prompt. */
export function beforeUnloadHandler(e: BeforeUnloadEvent): void {
  e.preventDefault();
  // Required by some browsers to show the prompt.
  e.returnValue = "";
}

/** Registers the handler on `target` and returns a cleanup function. */
export function registerBeforeUnloadWarning(target: BeforeUnloadTarget): () => void {
  target.addEventListener("beforeunload", beforeUnloadHandler);
  return () => target.removeEventListener("beforeunload", beforeUnloadHandler);
}

/**
 * Returns true when it is safe to close/cancel a panel: either nothing is dirty,
 * or the user confirmed discarding. `confirmFn` defaults to native `window.confirm`.
 */
export function confirmDiscardIfDirty(
  isDirty: boolean,
  message: string = DISCARD_CHANGES_MESSAGE,
  confirmFn: (message: string) => boolean = (m) => window.confirm(m),
): boolean {
  if (!isDirty) return true;
  return confirmFn(message);
}

function hasValue(v: unknown): boolean {
  if (v === null || v === undefined) return false;
  if (typeof v === "string") return v.trim() !== "";
  return true;
}

/**
 * A row is dirty when any field differs from its baseline (default) value and
 * is non-empty. Fields in `baseline` (e.g. a defaulted prefix) are ignored while
 * unchanged.
 */
export function isRowDirty(
  row: Record<string, unknown>,
  baseline: Record<string, unknown> = {},
): boolean {
  return Object.entries(row).some(
    ([key, value]) => hasValue(value) && value !== baseline[key],
  );
}

/** True when any row has user-entered data. */
export function isAnyRowDirty(
  rows: Record<string, unknown>[],
  baseline: Record<string, unknown> = {},
): boolean {
  return rows.some((row) => isRowDirty(row, baseline));
}

// ── Shared, ref-counted refresh warning ───────────────────────────────────
// Several owners (mounted forms and in-memory drafts) can need the warning at
// once; it is only removed when the last owner releases it.
let warningOwners = 0;
let releaseWarning: (() => void) | null = null;

/** Turns on the refresh/close warning; returns an idempotent release function. */
export function acquireUnloadWarning(): () => void {
  if (typeof window === "undefined") return () => {};
  if (warningOwners++ === 0) releaseWarning = registerBeforeUnloadWarning(window);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (--warningOwners === 0) {
      releaseWarning?.();
      releaseWarning = null;
    }
  };
}

// ── In-memory drafts ──────────────────────────────────────────────────────
// Module state survives client-side navigation (switching dashboard tabs) but
// is wiped by a full page load, so a confirmed refresh discards the draft.
const drafts = new Map<string, { value: unknown; release: () => void }>();

/** Stores `value` while `dirty`; clears the draft when it is no longer dirty. */
export function saveDraft<T>(key: string, value: T, dirty: boolean): void {
  if (!dirty) {
    clearDraft(key);
    return;
  }
  const existing = drafts.get(key);
  if (existing) existing.value = value;
  else drafts.set(key, { value, release: acquireUnloadWarning() });
}

export function loadDraft<T>(key: string): T | undefined {
  return drafts.get(key)?.value as T | undefined;
}

export function hasDraft(key: string): boolean {
  return drafts.has(key);
}

export function clearDraft(key: string): void {
  const existing = drafts.get(key);
  if (!existing) return;
  drafts.delete(key);
  existing.release();
}

export const NAVIGATION_BLOCKED_MESSAGE =
  "You have unsaved rows in a mass-entry form. Save them or press Cancel to discard them before leaving this page.";

/** True while any mass-entry form holds unsaved data. */
export function hasUnsavedDrafts(): boolean {
  return drafts.size > 0;
}

/**
 * Call before an in-app navigation. Returns true (and tells the user why) when
 * the navigation must be refused because unsaved data exists.
 */
export function blockNavigationIfUnsaved(
  notify: (message: string) => void = (m) => window.alert(m),
): boolean {
  if (!hasUnsavedDrafts()) return false;
  notify(NAVIGATION_BLOCKED_MESSAGE);
  return true;
}

/**
 * Warns on refresh/tab close while `isDirty` is true. Returns `confirmDiscard`,
 * to be called from cancel/close handlers: `if (confirmDiscard()) closePanel();`
 */
export function useUnsavedChangesWarning(isDirty: boolean): () => boolean {
  useEffect(() => {
    if (!isDirty) return;
    return acquireUnloadWarning();
  }, [isDirty]);

  return useCallback(() => confirmDiscardIfDirty(isDirty), [isDirty]);
}

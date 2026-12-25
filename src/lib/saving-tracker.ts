/**
 * Global "saving" tracker.
 *
 * Wraps `window.fetch` so every write request (POST / PUT / PATCH / DELETE to this
 * app's /api/*) is counted. A single provider (SavingProvider) subscribes to the
 * store and shows the shared EqualizerLoader while writes are in flight, so no
 * individual page needs its own loading overlay.
 *
 * This file has no React or DOM imports: the pure parts are unit-tested in node.
 */

const WRITE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/** Send this header with a request to opt out of the global loader. */
export const SKIP_LOADER_HEADER = "x-skip-loader";

/** Paths (same-origin) that must never show the loader. */
const EXCLUDED: RegExp[] = [
  /^\/api\/auth\//, // login / logout / password reset have their own UI or navigate away
  /\/preview$/, // read-only previews (the re-assign preview fires on every dropdown change)
  /^\/api\/students\/bulk$/, // CSV upload wizard has its own phased progress screen
];

/** First match wins. [pattern, label] */
const LABELS: Array<[RegExp, string]> = [
  [/^\/api\/allocation\/bulk-reassign\/commit$/, "Re-assigning students…"],
  [/^\/api\/allocation\/bulk-unassign$/, "Un-assigning students…"],
  [/^\/api\/allocation\/bulk\/commit$/, "Allocating students…"],
  [/^\/api\/allocation\/special$/, "Saving special bed…"],
  [/^\/api\/allocation\/[^/]+\/unassign$/, "Un-assigning student…"],
  [/^\/api\/allocation/, "Saving allocation…"],
  [/^\/api\/dorms\/bulk$/, "Saving dormitories…"],
  [/^\/api\/dorms/, "Saving dormitory…"],
  [/^\/api\/beds\/bulk/, "Saving beds…"],
  [/^\/api\/beds/, "Saving bed…"],
  [/^\/api\/cubes\/bulk$/, "Saving cubes…"],
  [/^\/api\/cubes/, "Saving cube…"],
  [/^\/api\/prefects\/bulk$/, "Saving prefects…"],
  [/^\/api\/prefects/, "Saving prefect…"],
  [/^\/api\/secretaries/, "Saving secretary…"],
  [/^\/api\/cleaner-assignments\/mass-assign$/, "Assigning cleaners…"],
  [/^\/api\/cleaner-assignments\/mass-unassign$/, "Removing cleaners…"],
  [/^\/api\/cleaner-assignments/, "Saving cleaner…"],
  [/^\/api\/cleaning-areas/, "Saving cleaning areas…"],
  [/^\/api\/cleaning-groups/, "Saving cleaning groups…"],
  [/^\/api\/academic-years/, "Saving academic year…"],
  [/^\/api\/admin\/promote$/, "Promoting students…"],
  [/^\/api\/admin\/demote$/, "Demoting students…"],
  [/^\/api\/admin\/archive$/, "Archiving students…"],
  [/^\/api\/admin\/users/, "Saving user…"],
  [/^\/api\/admin\/school/, "Saving school profile…"],
  [/^\/api\/students\/bulk-delete$/, "Deleting students…"],
  [/^\/api\/students\/bulk-reassign-year$/, "Updating students…"],
  [/^\/api\/students/, "Saving student…"],
  [/^\/api\/super-admin/, "Saving…"],
];

export interface RequestInfoLike {
  url: string;
  method: string;
  headers?: HeadersInit;
}

function baseHref(): string {
  return typeof window !== "undefined" && window.location ? window.location.href : "http://localhost/";
}

/** Same-origin pathname, or null for external / unparsable URLs. */
function sameOriginPath(url: string): string | null {
  try {
    const base = new URL(baseHref());
    const u = new URL(url, base);
    return u.origin === base.origin ? u.pathname : null;
  } catch {
    return null;
  }
}

/** True when this request should drive the global loader. */
export function shouldTrackRequest({ url, method, headers }: RequestInfoLike): boolean {
  if (!WRITE_METHODS.has(method.toUpperCase())) return false;
  const path = sameOriginPath(url);
  if (path === null || !path.startsWith("/api/")) return false;
  if (EXCLUDED.some((re) => re.test(path))) return false;
  try {
    if (headers && new Headers(headers).get(SKIP_LOADER_HEADER)) return false;
  } catch {
    /* unreadable headers: treat as not opted out */
  }
  return true;
}

/** Human label shown under the bars, e.g. "Saving dormitories…". */
export function labelForRequest({ url, method }: Pick<RequestInfoLike, "url" | "method">): string {
  const path = sameOriginPath(url) ?? "";
  const hit = LABELS.find(([re]) => re.test(path));
  if (method.toUpperCase() === "DELETE") return "Deleting…";
  return hit ? hit[1] : "Saving…";
}

// ── Store ──────────────────────────────────────────────────────────────────
export interface SavingState {
  /** Number of tracked requests currently in flight. */
  active: number;
  /** Label of the most recent request (kept after it finishes so the exit animation keeps its text). */
  label: string;
}

const IDLE: SavingState = { active: 0, label: "Saving…" };
let state: SavingState = IDLE;
const listeners = new Set<() => void>();

function setState(next: SavingState) {
  state = next;
  listeners.forEach((l) => l());
}

export function subscribeSaving(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getSavingSnapshot(): SavingState {
  return state;
}

export function getSavingServerSnapshot(): SavingState {
  return IDLE;
}

/** Marks one request as started; the returned function ends it (idempotent). */
export function beginRequest(label: string): () => void {
  setState({ active: state.active + 1, label });
  let ended = false;
  return () => {
    if (ended) return;
    ended = true;
    setState({ active: Math.max(0, state.active - 1), label: state.label });
  };
}

/** Test helper: forget everything. */
export function resetSavingState(): void {
  state = IDLE;
  listeners.clear();
}

// ── fetch wrapper ──────────────────────────────────────────────────────────
type FetchLike = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

function describe(input: RequestInfo | URL, init?: RequestInit): RequestInfoLike {
  let url: string;
  let method = "GET";
  let headers: HeadersInit | undefined;

  if (typeof input === "string") url = input;
  else if (typeof URL !== "undefined" && input instanceof URL) url = input.href;
  else {
    const req = input as Request;
    url = req.url;
    method = req.method;
    headers = req.headers;
  }
  if (init?.method) method = init.method;
  if (init?.headers) headers = init.headers;
  return { url, method, headers };
}

/**
 * Replaces `target.fetch` with a tracking wrapper. Returns an uninstall function
 * that restores the original only if the wrapper is still the active one.
 * Tracking always ends, even when the request rejects (network error / abort).
 */
export function installSavingTracker(target: { fetch: FetchLike }): () => void {
  const original = target.fetch;

  const wrapped: FetchLike = (input, init) => {
    const info = describe(input, init);
    if (!shouldTrackRequest(info)) return original.call(target, input, init);

    const end = beginRequest(labelForRequest(info));
    let pending: Promise<Response>;
    try {
      pending = original.call(target, input, init);
    } catch (err) {
      end();
      throw err;
    }
    return pending.then(
      (res) => {
        end();
        return res;
      },
      (err) => {
        end();
        throw err;
      }
    );
  };

  target.fetch = wrapped;
  return () => {
    if (target.fetch === wrapped) target.fetch = original;
  };
}

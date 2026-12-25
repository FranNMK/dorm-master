import {
  shouldTrackRequest,
  labelForRequest,
  installSavingTracker,
  beginRequest,
  getSavingSnapshot,
  resetSavingState,
  subscribeSaving,
  SKIP_LOADER_HEADER,
} from "../saving-tracker";

const win = { location: { href: "http://localhost:3000/dashboard/dorms" } };

beforeAll(() => {
  (globalThis as unknown as { window: unknown }).window = win;
});
afterAll(() => {
  delete (globalThis as unknown as { window?: unknown }).window;
});
beforeEach(() => resetSavingState());

const req = (url: string, method = "POST", headers?: HeadersInit) => ({ url, method, headers });

describe("shouldTrackRequest", () => {
  it.each(["POST", "PUT", "PATCH", "DELETE", "post"])("tracks %s to /api", (m) => {
    expect(shouldTrackRequest(req("/api/dorms", m))).toBe(true);
  });

  it("ignores reads", () => {
    expect(shouldTrackRequest(req("/api/dorms", "GET"))).toBe(false);
    expect(shouldTrackRequest(req("/api/dorms", "HEAD"))).toBe(false);
  });

  it("tracks absolute same-origin URLs", () => {
    expect(shouldTrackRequest(req("http://localhost:3000/api/beds/bulk-multi"))).toBe(true);
  });

  it("ignores other origins and non-api paths", () => {
    expect(shouldTrackRequest(req("https://example.com/api/dorms"))).toBe(false);
    expect(shouldTrackRequest(req("/not-api/dorms"))).toBe(false);
  });

  it("ignores auth endpoints", () => {
    expect(shouldTrackRequest(req("/api/auth/login"))).toBe(false);
    expect(shouldTrackRequest(req("/api/auth/logout"))).toBe(false);
  });

  it("ignores preview endpoints (no writes)", () => {
    expect(shouldTrackRequest(req("/api/allocation/bulk/preview"))).toBe(false);
    expect(shouldTrackRequest(req("/api/allocation/bulk-reassign/preview"))).toBe(false);
  });

  it("ignores the student CSV upload (own progress UI) but not other student writes", () => {
    expect(shouldTrackRequest(req("/api/students/bulk"))).toBe(false);
    expect(shouldTrackRequest(req("/api/students/bulk-delete", "DELETE"))).toBe(true);
    expect(shouldTrackRequest(req("/api/students/123", "PATCH"))).toBe(true);
  });

  it("honours the opt-out header", () => {
    expect(shouldTrackRequest(req("/api/dorms", "POST", { [SKIP_LOADER_HEADER]: "1" }))).toBe(false);
    expect(shouldTrackRequest(req("/api/dorms", "POST", { "Content-Type": "application/json" }))).toBe(true);
  });
});

describe("labelForRequest", () => {
  it.each([
    ["/api/dorms/bulk", "POST", "Saving dormitories…"],
    ["/api/dorms", "POST", "Saving dormitory…"],
    ["/api/beds/bulk-multi", "POST", "Saving beds…"],
    ["/api/prefects/bulk", "POST", "Saving prefects…"],
    ["/api/allocation/bulk/commit", "POST", "Allocating students…"],
    ["/api/allocation/bulk-unassign", "POST", "Un-assigning students…"],
    ["/api/allocation/bulk-reassign/commit", "POST", "Re-assigning students…"],
    ["/api/allocation/42/unassign", "PATCH", "Un-assigning student…"],
    ["/api/admin/promote", "POST", "Promoting students…"],
    ["/api/something-new", "POST", "Saving…"],
  ])("%s %s -> %s", (url, method, label) => {
    expect(labelForRequest({ url, method })).toBe(label);
  });

  it("any DELETE says Deleting", () => {
    expect(labelForRequest({ url: "/api/dorms/D1", method: "DELETE" })).toBe("Deleting…");
  });
});

describe("store", () => {
  it("counts concurrent requests and ends each exactly once", () => {
    const a = beginRequest("A");
    const b = beginRequest("B");
    expect(getSavingSnapshot()).toEqual({ active: 2, label: "B" });
    a();
    a(); // idempotent
    expect(getSavingSnapshot().active).toBe(1);
    b();
    expect(getSavingSnapshot().active).toBe(0);
  });

  it("notifies subscribers", () => {
    const listener = jest.fn();
    const off = subscribeSaving(listener);
    const end = beginRequest("x");
    end();
    expect(listener).toHaveBeenCalledTimes(2);
    off();
    beginRequest("y");
    expect(listener).toHaveBeenCalledTimes(2);
  });
});

describe("installSavingTracker", () => {
  function makeTarget(impl: (...a: unknown[]) => Promise<Response>) {
    return { fetch: jest.fn(impl) as unknown as (i: RequestInfo | URL, n?: RequestInit) => Promise<Response> };
  }

  it("tracks a write request for its whole duration", async () => {
    let resolve!: (r: Response) => void;
    const target = makeTarget(() => new Promise<Response>((r) => { resolve = r; }));
    installSavingTracker(target);

    const p = target.fetch("/api/dorms/bulk", { method: "POST" });
    expect(getSavingSnapshot()).toEqual({ active: 1, label: "Saving dormitories…" });
    resolve({ ok: true } as Response);
    await p;
    expect(getSavingSnapshot().active).toBe(0);
  });

  it("stops tracking when the request rejects and still rejects to the caller", async () => {
    const target = makeTarget(() => Promise.reject(new Error("offline")));
    installSavingTracker(target);
    await expect(target.fetch("/api/dorms", { method: "POST" })).rejects.toThrow("offline");
    expect(getSavingSnapshot().active).toBe(0);
  });

  it("stops tracking when fetch throws synchronously", () => {
    const target = {
      fetch: (() => { throw new Error("boom"); }) as unknown as (i: RequestInfo | URL, n?: RequestInit) => Promise<Response>,
    };
    installSavingTracker(target);
    expect(() => target.fetch("/api/dorms", { method: "POST" })).toThrow("boom");
    expect(getSavingSnapshot().active).toBe(0);
  });

  it("does not track reads, previews or auth calls", async () => {
    const target = makeTarget(() => Promise.resolve({ ok: true } as Response));
    installSavingTracker(target);
    const listener = jest.fn();
    subscribeSaving(listener);
    await target.fetch("/api/dorms");
    await target.fetch("/api/allocation/bulk-reassign/preview", { method: "POST" });
    await target.fetch("/api/auth/login", { method: "POST" });
    expect(listener).not.toHaveBeenCalled();
  });

  it("passes arguments through unchanged", async () => {
    const original = jest.fn().mockResolvedValue({ ok: true } as Response);
    const target = { fetch: original as unknown as (i: RequestInfo | URL, n?: RequestInit) => Promise<Response> };
    installSavingTracker(target);
    const init = { method: "POST", body: "{}" };
    await target.fetch("/api/dorms", init);
    expect(original).toHaveBeenCalledWith("/api/dorms", init);
  });

  it("uninstall restores the original fetch", () => {
    const target = makeTarget(() => Promise.resolve({} as Response));
    const original = target.fetch;
    const uninstall = installSavingTracker(target);
    expect(target.fetch).not.toBe(original);
    uninstall();
    expect(target.fetch).toBe(original);
  });

  it("uninstall does not clobber a newer wrapper", () => {
    const target = makeTarget(() => Promise.resolve({} as Response));
    const uninstall = installSavingTracker(target);
    const other = jest.fn();
    target.fetch = other as unknown as typeof target.fetch;
    uninstall();
    expect(target.fetch).toBe(other);
  });
});

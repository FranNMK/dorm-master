/**
 * Tests for GET /api/health
 *
 * The health endpoint must:
 *   - Return 200 with no session (public route)
 *   - Return { status: "ok", app, version, commit, environment, time }
 *   - Never call the database
 *   - Use VERCEL_GIT_COMMIT_SHA / VERCEL_ENV when set, fallback when not
 */

// React.cache() is a server-only API — provide identity fallback for Jest
jest.mock("react", () => ({
  ...jest.requireActual("react"),
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  cache: (fn: any) => fn,
}));

import { GET } from "@/app/api/health/route";

const originalEnv = process.env;

afterEach(() => {
  process.env = { ...originalEnv };
  jest.restoreAllMocks();
});

describe("GET /api/health", () => {
  it("returns 200 with no session and no Authorization header", async () => {
    const res = await GET();
    expect(res.status).toBe(200);
  });

  it("returns status ok and required fields", async () => {
    const res = await GET();
    const body = await res.json();
    expect(body.status).toBe("ok");
    expect(typeof body.app).toBe("string");
    expect(typeof body.version).toBe("string");
    expect(typeof body.commit).toBe("string");
    expect(typeof body.environment).toBe("string");
    expect(typeof body.time).toBe("string");
  });

  it("app field matches brandConfig.productName", async () => {
    const { brandConfig } = await import("@/config/brand");
    const res = await GET();
    const body = await res.json();
    expect(body.app).toBe(brandConfig.productName);
  });

  it("commit defaults to 'local' when VERCEL_GIT_COMMIT_SHA is not set", async () => {
    process.env = { ...originalEnv };
    delete process.env.VERCEL_GIT_COMMIT_SHA;
    const res = await GET();
    const body = await res.json();
    expect(body.commit).toBe("local");
  });

  it("commit reflects VERCEL_GIT_COMMIT_SHA when set", async () => {
    process.env = { ...originalEnv, VERCEL_GIT_COMMIT_SHA: "abc123def456" };
    const res = await GET();
    const body = await res.json();
    expect(body.commit).toBe("abc123def456");
  });

  it("environment defaults to 'development' when VERCEL_ENV is not set", async () => {
    process.env = { ...originalEnv };
    delete process.env.VERCEL_ENV;
    const res = await GET();
    const body = await res.json();
    expect(body.environment).toBe("development");
  });

  it("environment reflects VERCEL_ENV when set", async () => {
    process.env = { ...originalEnv, VERCEL_ENV: "production" };
    const res = await GET();
    const body = await res.json();
    expect(body.environment).toBe("production");
  });

  it("time is a valid ISO 8601 string", async () => {
    const before = Date.now();
    const res = await GET();
    const after = Date.now();
    const body = await res.json();
    const parsed = new Date(body.time).getTime();
    expect(parsed).toBeGreaterThanOrEqual(before);
    expect(parsed).toBeLessThanOrEqual(after);
  });

  it("does not expose DATABASE_URL or SESSION_SECRET", async () => {
    process.env = {
      ...originalEnv,
      DATABASE_URL: "mysql://secret",
      SESSION_SECRET: "topsecret",
    };
    const res = await GET();
    const text = await res.text();
    expect(text).not.toContain("mysql://secret");
    expect(text).not.toContain("topsecret");
  });
});

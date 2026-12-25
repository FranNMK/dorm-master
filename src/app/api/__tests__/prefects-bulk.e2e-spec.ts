/**
 * Route-level e2e tests for POST /api/prefects/bulk
 *
 * Verifies: auth (401/403), validation + limits (400), invalid year (400), per-row
 * reporting for duplicates / inactive students (partial success), single transaction,
 * AuditLog, and no leak on 500.
 */
import { NextRequest } from "next/server";
import { UserRole } from "@prisma/client";

jest.mock("react", () => ({
  ...jest.requireActual("react"),
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  cache: (fn: any) => fn,
}));

const mockGetSession = jest.fn();
jest.mock("@/lib/session", () => ({
  getSession: () => mockGetSession(),
}));

const mockPrisma = {
  academicYear: { findFirst: jest.fn() },
  student: { findMany: jest.fn() },
  prefect: { findMany: jest.fn(), create: jest.fn() },
  auditLog: { create: jest.fn() },
  school: { findUnique: jest.fn().mockResolvedValue(null) },
  user: {
    findUnique: jest.fn().mockResolvedValue(null),
    findFirst: jest.fn().mockResolvedValue(null),
  },
  $transaction: jest.fn(),
};

jest.mock("@/lib/db", () => {
  const actual = jest.requireActual("@/lib/db");
  return {
    unsafeDb: mockPrisma,
    tenantDb: (schoolId: number) => actual.tenantDb(schoolId, mockPrisma),
  };
});

import { POST as bulkPrefectsPOST } from "@/app/api/prefects/bulk/route";

function req(body: unknown): NextRequest {
  return new NextRequest("http://localhost/api/prefects/bulk", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

const ADMIN_SESSION = {
  userId: 1,
  email: "admin@school1.test",
  name: "Admin",
  role: UserRole.admin,
  schoolId: 1,
};

const row = (n: number, extra: Record<string, unknown> = {}) => ({
  stAdmNo: `A${n}`,
  roleName: `Role ${n}`,
  scope: "dormitory",
  ...extra,
});

const payload = (rows: unknown[], extra: Record<string, unknown> = {}) => ({ yearId: 5, rows, ...extra });

describe("POST /api/prefects/bulk", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetSession.mockResolvedValue(ADMIN_SESSION);
    mockPrisma.$transaction.mockImplementation((ops: unknown[]) => Promise.all(ops));
    mockPrisma.academicYear.findFirst.mockResolvedValue({ yearId: 5 });
    // Every admission number A1..A20 is an active student by default
    mockPrisma.student.findMany.mockImplementation(({ where }: { where: { stAdmNo: { in: string[] } } }) =>
      Promise.resolve(where.stAdmNo.in.map((stAdmNo) => ({ stAdmNo }))),
    );
    mockPrisma.prefect.findMany.mockResolvedValue([]);
    mockPrisma.prefect.create.mockImplementation(({ data }: { data: unknown }) => Promise.resolve(data));
    mockPrisma.auditLog.create.mockResolvedValue({});
  });

  // ── Auth ──────────────────────────────────────────────────────────────────
  it("returns 401 with no session", async () => {
    mockGetSession.mockResolvedValue(null);
    const res = await bulkPrefectsPOST(req(payload([row(1)])));
    expect(res.status).toBe(401);
  });

  it("returns 403 for an unassigned user", async () => {
    mockGetSession.mockResolvedValue({ ...ADMIN_SESSION, role: UserRole.unassigned });
    const res = await bulkPrefectsPOST(req(payload([row(1)])));
    expect(res.status).toBe(403);
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
  });

  it("allows a dorm_master (same roles as the single route)", async () => {
    mockGetSession.mockResolvedValue({ ...ADMIN_SESSION, role: UserRole.dorm_master });
    mockPrisma.user.findFirst.mockResolvedValue({ dormScope: null });
    mockPrisma.user.findUnique.mockResolvedValue({ dormScope: null });
    const res = await bulkPrefectsPOST(req(payload([row(1)])));
    expect(res.status).toBe(200);
    expect((await res.json()).saved).toBe(1);
  });

  // ── Validation / limits ───────────────────────────────────────────────────
  it("returns 400 for an empty rows array", async () => {
    const res = await bulkPrefectsPOST(req(payload([])));
    expect(res.status).toBe(400);
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
  });

  it("accepts exactly 1 row", async () => {
    const res = await bulkPrefectsPOST(req(payload([row(1)])));
    expect(res.status).toBe(200);
    expect((await res.json()).saved).toBe(1);
  });

  it("accepts exactly 10 rows", async () => {
    const rows = Array.from({ length: 10 }, (_, i) => row(i + 1));
    const res = await bulkPrefectsPOST(req(payload(rows)));
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.saved).toBe(10);
    expect(body.results).toHaveLength(10);
  });

  it("returns 400 for 11 rows", async () => {
    const rows = Array.from({ length: 11 }, (_, i) => row(i + 1));
    const res = await bulkPrefectsPOST(req(payload(rows)));
    expect(res.status).toBe(400);
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
  });

  it("returns 400 with a row-pathed issue for an invalid scope", async () => {
    const res = await bulkPrefectsPOST(req(payload([row(1), row(2, { scope: "nope" })])));
    const body = await res.json();
    expect(res.status).toBe(400);
    expect(body.issues[0].path).toBe("rows.1.scope");
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
  });

  it("returns 400 when yearId is missing", async () => {
    const res = await bulkPrefectsPOST(req({ rows: [row(1)] }));
    expect(res.status).toBe(400);
  });

  it("returns 400 for an unknown academic year and saves nothing", async () => {
    mockPrisma.academicYear.findFirst.mockResolvedValue(null);
    const res = await bulkPrefectsPOST(req(payload([row(1)])));
    const body = await res.json();
    expect(res.status).toBe(400);
    expect(body.issues[0].path).toBe("yearId");
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
  });

  // ── Per-row failures / partial success ────────────────────────────────────
  it("reports a duplicate inside the payload on the later row only and saves the first", async () => {
    const res = await bulkPrefectsPOST(
      req(payload([row(1), row(2), row(1, { roleName: " role 1 ", scope: "both" })])),
    );
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.saved).toBe(2);
    expect(body.results[0]).toEqual({ index: 0, ok: true });
    expect(body.results[1]).toEqual({ index: 1, ok: true });
    expect(body.results[2]).toMatchObject({ index: 2, ok: false });
    expect(body.results[2].message).toMatch(/duplicate/i);
    expect(mockPrisma.prefect.create).toHaveBeenCalledTimes(2);
  });

  it("allows the same student with a different role", async () => {
    const res = await bulkPrefectsPOST(req(payload([row(1), row(1, { roleName: "Other" })])));
    expect((await res.json()).saved).toBe(2);
  });

  it("reports an existing (student, year, role) per row and saves the rest", async () => {
    mockPrisma.prefect.findMany.mockResolvedValue([{ stAdmNo: "A2", roleName: "Role 2" }]);
    const res = await bulkPrefectsPOST(req(payload([row(1), row(2), row(3)])));
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.saved).toBe(2);
    expect(body.results[1]).toEqual({
      index: 1,
      ok: false,
      message: "This student already holds this role in this academic year.",
    });
    expect(body.results[0].ok).toBe(true);
    expect(body.results[2].ok).toBe(true);
    // existing lookup is scoped to the chosen year
    expect(mockPrisma.prefect.findMany.mock.calls[0][0].where).toMatchObject({ yearId: 5 });
  });

  it("reports unknown / inactive students per row", async () => {
    mockPrisma.student.findMany.mockResolvedValue([{ stAdmNo: "A1" }]);
    const res = await bulkPrefectsPOST(req(payload([row(1), row(2)])));
    const body = await res.json();
    expect(body.saved).toBe(1);
    expect(body.results[1]).toMatchObject({ index: 1, ok: false, message: "Student not found or not active" });
    // only active students are looked up
    expect(mockPrisma.student.findMany.mock.calls[0][0].where).toMatchObject({ status: "active" });
  });

  it("returns 200 with saved 0, no transaction and no audit when every row fails", async () => {
    mockPrisma.student.findMany.mockResolvedValue([]);
    const res = await bulkPrefectsPOST(req(payload([row(1), row(2)])));
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.saved).toBe(0);
    expect(body.results.every((r: { ok: boolean }) => !r.ok)).toBe(true);
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
    expect(mockPrisma.auditLog.create).not.toHaveBeenCalled();
  });

  // ── Success path ──────────────────────────────────────────────────────────
  it("creates valid rows in one transaction with normalized values and the session schoolId", async () => {
    mockGetSession.mockResolvedValue({ ...ADMIN_SESSION, schoolId: 42 });
    const res = await bulkPrefectsPOST(
      req(payload([row(1, { roleName: "  Head Boy ", schoolId: 999 }), row(2, { scope: "both" })])),
    );
    expect(res.status).toBe(200);
    expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
    const creates = mockPrisma.prefect.create.mock.calls.map((c) => c[0].data);
    expect(creates).toEqual([
      { schoolId: 42, stAdmNo: "A1", yearId: 5, roleName: "Head Boy", scope: "dormitory", isActive: true },
      { schoolId: 42, stAdmNo: "A2", yearId: 5, roleName: "Role 2", scope: "both", isActive: true },
    ]);
  });

  it("writes one AuditLog row (rowCount = saved rows) inside the same transaction", async () => {
    mockPrisma.prefect.findMany.mockResolvedValue([{ stAdmNo: "A2", roleName: "Role 2" }]);
    await bulkPrefectsPOST(req(payload([row(1), row(2), row(3)])));
    expect(mockPrisma.auditLog.create).toHaveBeenCalledTimes(1);
    const arg = mockPrisma.auditLog.create.mock.calls[0][0];
    expect(arg.data).toMatchObject({
      schoolId: 1,
      userId: ADMIN_SESSION.email,
      action: "bulk_create_prefects",
      targetTable: "Prefects",
      rowCount: 2,
    });
    // 2 prefect creates + audit as one batch
    expect(mockPrisma.$transaction.mock.calls[0][0]).toHaveLength(3);
  });

  it("returns 500 without leaking details when the transaction fails", async () => {
    mockPrisma.$transaction.mockRejectedValueOnce(new Error("SENSITIVE_INTERNAL_TRACE"));
    const res = await bulkPrefectsPOST(req(payload([row(1)])));
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toContain("SENSITIVE_INTERNAL_TRACE");
  });
});

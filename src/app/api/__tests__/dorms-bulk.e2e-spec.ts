/**
 * Route-level e2e tests for POST /api/dorms/bulk
 *
 * Verifies: auth (401/403), validation + limits (400), duplicates in payload (400)
 * and against the DB (409 with per-row errors), all-or-nothing transaction, AuditLog.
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
  dorm: {
    findMany: jest.fn(),
    create: jest.fn(),
  },
  auditLog: {
    create: jest.fn(),
  },
  school: {
    findUnique: jest.fn().mockResolvedValue(null),
  },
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

import { POST as bulkDormsPOST } from "@/app/api/dorms/bulk/route";

function req(body: unknown): NextRequest {
  return new NextRequest("http://localhost/api/dorms/bulk", {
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

const dormRow = (n: number, extra: Record<string, unknown> = {}) => ({
  dormCode: `d${n}`,
  dName: `Dorm ${n}`,
  patron: "Mr. Kamau",
  capacity: 20,
  ...extra,
});

describe("POST /api/dorms/bulk", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetSession.mockResolvedValue(ADMIN_SESSION);
    mockPrisma.$transaction.mockImplementation((ops: unknown[]) => Promise.all(ops));
    mockPrisma.dorm.findMany.mockResolvedValue([]);
    mockPrisma.dorm.create.mockImplementation(({ data }: { data: unknown }) =>
      Promise.resolve(data)
    );
    mockPrisma.auditLog.create.mockResolvedValue({});
  });

  // ── Auth ──────────────────────────────────────────────────────────────────
  it("returns 401 with no session", async () => {
    mockGetSession.mockResolvedValue(null);
    const res = await bulkDormsPOST(req({ dorms: [dormRow(1)] }));
    expect(res.status).toBe(401);
  });

  it("returns 403 for dorm_master (admin only)", async () => {
    mockGetSession.mockResolvedValue({ ...ADMIN_SESSION, role: UserRole.dorm_master });
    mockPrisma.user.findUnique.mockResolvedValue({ dormScope: null });
    const res = await bulkDormsPOST(req({ dorms: [dormRow(1)] }));
    expect(res.status).toBe(403);
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
  });

  // ── Validation / limits ───────────────────────────────────────────────────
  it("returns 400 for an empty dorms array", async () => {
    const res = await bulkDormsPOST(req({ dorms: [] }));
    expect(res.status).toBe(400);
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
  });

  it("returns 400 for more than 8 dorms", async () => {
    const dorms = Array.from({ length: 9 }, (_, i) => dormRow(i + 1));
    const res = await bulkDormsPOST(req({ dorms }));
    expect(res.status).toBe(400);
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
  });

  it("accepts exactly 8 dorms", async () => {
    const dorms = Array.from({ length: 8 }, (_, i) => dormRow(i + 1));
    const res = await bulkDormsPOST(req({ dorms }));
    expect(res.status).toBe(201);
    expect((await res.json()).created).toBe(8);
  });

  it("returns 400 with a row-pathed issue when a required field is blank", async () => {
    const res = await bulkDormsPOST(req({ dorms: [dormRow(1), dormRow(2, { patron: " " })] }));
    const body = await res.json();
    expect(res.status).toBe(400);
    expect(body.issues[0].path).toBe("dorms.1.patron");
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
  });

  it("returns 400 for a duplicate dormCode inside the payload and saves nothing", async () => {
    const res = await bulkDormsPOST(
      req({ dorms: [dormRow(1), dormRow(2, { dormCode: "D1" })] })
    );
    const body = await res.json();
    expect(res.status).toBe(400);
    expect(body.issues[0].path).toBe("dorms.1.dormCode");
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
  });

  // ── Duplicates against the DB ─────────────────────────────────────────────
  it("returns 409 with per-row errors when dormCodes already exist and saves nothing", async () => {
    mockPrisma.dorm.findMany.mockResolvedValue([{ dormCode: "D2" }]);
    const res = await bulkDormsPOST(req({ dorms: [dormRow(1), dormRow(2), dormRow(3)] }));
    const body = await res.json();
    expect(res.status).toBe(409);
    expect(body.rowErrors).toEqual([
      { index: 1, field: "dormCode", message: 'Dorm code "D2" already exists' },
    ]);
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
    expect(mockPrisma.dorm.create).not.toHaveBeenCalled();
  });

  // ── Success path ──────────────────────────────────────────────────────────
  it("creates all dorms in one transaction with normalized values and the session schoolId", async () => {
    mockGetSession.mockResolvedValue({ ...ADMIN_SESSION, schoolId: 42 });
    const res = await bulkDormsPOST(
      req({
        dorms: [
          dormRow(1, { dormCode: " dorm_a ", schoolId: 999 }),
          { dormCode: "B", dName: "Bee", patron: "Ms. Wanjiru" },
        ],
      })
    );
    const body = await res.json();
    expect(res.status).toBe(201);
    expect(body.created).toBe(2);
    expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);

    const creates = mockPrisma.dorm.create.mock.calls.map((c) => c[0].data);
    expect(creates).toEqual([
      { schoolId: 42, dormCode: "DORM_A", dName: "Dorm 1", capacity: 20, patron: "Mr. Kamau" },
      { schoolId: 42, dormCode: "B", dName: "Bee", capacity: 0, patron: "Ms. Wanjiru" },
    ]);
  });

  it("writes one AuditLog row inside the same transaction", async () => {
    await bulkDormsPOST(req({ dorms: [dormRow(1), dormRow(2)] }));
    expect(mockPrisma.auditLog.create).toHaveBeenCalledTimes(1);
    const arg = mockPrisma.auditLog.create.mock.calls[0][0];
    expect(arg.data).toMatchObject({
      schoolId: 1,
      userId: ADMIN_SESSION.email,
      action: "bulk_create_dorms",
      targetTable: "Dorms",
      rowCount: 2,
      details: { dormCodes: ["D1", "D2"] },
    });
    // All ops (2 dorm creates + audit) passed as one batch
    expect(mockPrisma.$transaction.mock.calls[0][0]).toHaveLength(3);
  });

  it("returns 500 without leaking details when the transaction fails", async () => {
    mockPrisma.$transaction.mockRejectedValueOnce(new Error("SENSITIVE_INTERNAL_TRACE"));
    const res = await bulkDormsPOST(req({ dorms: [dormRow(1)] }));
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toContain("SENSITIVE_INTERNAL_TRACE");
  });
});

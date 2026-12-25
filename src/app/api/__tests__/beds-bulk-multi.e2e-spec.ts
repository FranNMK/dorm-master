/**
 * Route-level e2e tests for POST /api/beds/bulk-multi
 *
 * Verifies: auth, validation/limits (400), dorm scope (403), unknown dorm/cube and
 * cube-not-in-dorm (409 rowErrors), category parity, sequential numbering across rows
 * sharing a prefix, single-only rows, all-or-nothing transaction and AuditLog.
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
  dorm: { findMany: jest.fn() },
  cube: { findMany: jest.fn() },
  bed: { findMany: jest.fn(), createMany: jest.fn() },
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

import { POST as bulkMultiPOST } from "@/app/api/beds/bulk-multi/route";

function req(body: unknown): NextRequest {
  return new NextRequest("http://localhost/api/beds/bulk-multi", {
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

const row = (extra: Record<string, unknown> = {}) => ({
  dormCode: "D1",
  cubeId: 1,
  count: 3,
  prefix: "sim",
  ...extra,
});

/** bed.findMany is used three times: cube counts, prefix numbers, final fetch. */
function mockBedFinds(opts: { cubeBeds?: { cubeId: number }[]; prefixBeds?: { bedNo: string }[] } = {}) {
  mockPrisma.bed.findMany.mockImplementation((args: { where: Record<string, unknown> }) => {
    if (args.where.cubeId) return Promise.resolve(opts.cubeBeds ?? []);
    if (args.where.OR) return Promise.resolve(opts.prefixBeds ?? []);
    return Promise.resolve([]);
  });
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const createdData = (): any[] => mockPrisma.bed.createMany.mock.calls[0][0].data;

describe("POST /api/beds/bulk-multi", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetSession.mockResolvedValue(ADMIN_SESSION);
    mockPrisma.$transaction.mockImplementation((ops: unknown[]) => Promise.all(ops));
    mockPrisma.dorm.findMany.mockResolvedValue([{ dormCode: "D1" }, { dormCode: "D2" }]);
    mockPrisma.cube.findMany.mockResolvedValue([
      { cubeId: 1, dormCode: "D1" },
      { cubeId: 2, dormCode: "D1" },
      { cubeId: 3, dormCode: "D2" },
    ]);
    mockBedFinds();
    mockPrisma.bed.createMany.mockResolvedValue({ count: 0 });
    mockPrisma.auditLog.create.mockResolvedValue({});
  });

  // ── Auth ──────────────────────────────────────────────────────────────────
  it("returns 401 with no session", async () => {
    mockGetSession.mockResolvedValue(null);
    const res = await bulkMultiPOST(req({ rows: [row()] }));
    expect(res.status).toBe(401);
  });

  it("returns 403 for an unassigned user", async () => {
    mockGetSession.mockResolvedValue({ ...ADMIN_SESSION, role: UserRole.unassigned });
    const res = await bulkMultiPOST(req({ rows: [row()] }));
    expect(res.status).toBe(403);
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
  });

  // ── Validation / limits ───────────────────────────────────────────────────
  it("returns 400 for empty rows and for more than 10 rows", async () => {
    expect((await bulkMultiPOST(req({ rows: [] }))).status).toBe(400);
    const rows = Array.from({ length: 11 }, () => row());
    expect((await bulkMultiPOST(req({ rows }))).status).toBe(400);
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
  });

  it("accepts exactly 10 rows", async () => {
    const rows = Array.from({ length: 10 }, () => row({ count: 2 }));
    const res = await bulkMultiPOST(req({ rows }));
    expect(res.status).toBe(201);
    expect((await res.json()).created).toBe(20);
  });

  it("returns 400 with a row-pathed issue for count out of range or blank prefix", async () => {
    let res = await bulkMultiPOST(req({ rows: [row(), row({ count: 201 })] }));
    let body = await res.json();
    expect(res.status).toBe(400);
    expect(body.issues[0].path).toBe("rows.1.count");

    res = await bulkMultiPOST(req({ rows: [row({ prefix: " " })] }));
    body = await res.json();
    expect(res.status).toBe(400);
    expect(body.issues[0].path).toBe("rows.0.prefix");
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
  });

  // ── Dorm scope ────────────────────────────────────────────────────────────
  it("returns 403 with rowErrors when a dorm_master row is outside their scope", async () => {
    mockGetSession.mockResolvedValue({ ...ADMIN_SESSION, role: UserRole.dorm_master });
    mockPrisma.user.findFirst.mockResolvedValue({ dormScope: ["D1"] });
    const res = await bulkMultiPOST(req({ rows: [row(), row({ dormCode: "D2", cubeId: 3 })] }));
    const body = await res.json();
    expect(res.status).toBe(403);
    expect(body.rowErrors).toEqual([
      { index: 1, field: "dormCode", message: 'Dorm "D2" is outside your assigned dorm scope' },
    ]);
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
  });

  it("allows a dorm_master to add beds inside their scope", async () => {
    mockGetSession.mockResolvedValue({ ...ADMIN_SESSION, role: UserRole.dorm_master });
    mockPrisma.user.findFirst.mockResolvedValue({ dormScope: ["D1"] });
    const res = await bulkMultiPOST(req({ rows: [row()] }));
    expect(res.status).toBe(201);
  });

  // ── Domain conflicts ──────────────────────────────────────────────────────
  it("returns 409 rowErrors for unknown dorm, unknown cube and cube in another dorm", async () => {
    const res = await bulkMultiPOST(
      req({
        rows: [
          row({ dormCode: "NOPE" }),
          row({ cubeId: 99 }),
          row({ cubeId: 3 }), // cube 3 belongs to D2
        ],
      })
    );
    const body = await res.json();
    expect(res.status).toBe(409);
    expect(body.rowErrors).toEqual(
      expect.arrayContaining([
        { index: 0, field: "dormCode", message: 'Dorm "NOPE" not found' },
        { index: 1, field: "cubeId", message: "Cube #99 not found" },
        { index: 2, field: "cubeId", message: 'Cube #3 does not belong to dorm "D1"' },
      ])
    );
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
    expect(mockPrisma.bed.createMany).not.toHaveBeenCalled();
  });

  // ── Success path ──────────────────────────────────────────────────────────
  it("assigns categories from the cube's total: 0 existing + 3 new -> lower, upper, single", async () => {
    const res = await bulkMultiPOST(req({ rows: [row()] }));
    expect(res.status).toBe(201);
    expect(createdData()).toEqual([
      expect.objectContaining({ schoolId: 1, bedNo: "SIM-001", dormCode: "D1", cubeId: 1, bedCategory: "lower_odd" }),
      expect.objectContaining({ bedNo: "SIM-002", bedCategory: "upper_even" }),
      expect.objectContaining({ bedNo: "SIM-003", bedCategory: "single" }),
    ]);
  });

  it("uses existing beds in the cube for parity and continues numbering after the highest", async () => {
    mockBedFinds({
      cubeBeds: [{ cubeId: 1 }, { cubeId: 1 }, { cubeId: 1 }, { cubeId: 1 }],
      prefixBeds: [{ bedNo: "SIM-004" }, { bedNo: "SIM-010" }],
    });
    await bulkMultiPOST(req({ rows: [row({ count: 3 })] }));
    expect(createdData().map((d) => [d.bedNo, d.bedCategory])).toEqual([
      ["SIM-011", "lower_odd"],
      ["SIM-012", "upper_even"],
      ["SIM-013", "single"],
    ]);
  });

  it("numbers sequentially across rows sharing a prefix and processes a shared cube in row order", async () => {
    await bulkMultiPOST(
      req({ rows: [row({ count: 3 }), row({ count: 2, cubeId: 1 }), row({ count: 1, cubeId: 2 })] })
    );
    expect(createdData().map((d) => [d.bedNo, d.cubeId, d.bedCategory])).toEqual([
      ["SIM-001", 1, "lower_odd"],
      ["SIM-002", 1, "upper_even"],
      ["SIM-003", 1, "lower_odd"],
      ["SIM-004", 1, "upper_even"],
      ["SIM-005", 1, "single"],
      ["SIM-006", 2, "single"],
    ]);
  });

  it("makes every bed single for a singleOnly row and does not re-categorise existing beds", async () => {
    mockBedFinds({ cubeBeds: [{ cubeId: 1 }, { cubeId: 1 }, { cubeId: 1 }] });
    await bulkMultiPOST(req({ rows: [row({ count: 3, singleOnly: true })] }));
    expect(createdData().map((d) => d.bedCategory)).toEqual(["single", "single", "single"]);
    expect(mockPrisma.bed.createMany).toHaveBeenCalledTimes(1);
  });

  it("writes one AuditLog row inside the same transaction", async () => {
    const res = await bulkMultiPOST(req({ rows: [row({ count: 2 }), row({ cubeId: 2, count: 1 })] }));
    expect((await res.json()).created).toBe(3);
    expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
    expect(mockPrisma.$transaction.mock.calls[0][0]).toHaveLength(2); // createMany + audit
    expect(mockPrisma.auditLog.create.mock.calls[0][0].data).toMatchObject({
      schoolId: 1,
      userId: ADMIN_SESSION.email,
      action: "bulk_create_beds",
      targetTable: "Beds",
      rowCount: 3,
    });
  });

  it("returns 500 without leaking details when the transaction fails", async () => {
    mockPrisma.$transaction.mockRejectedValueOnce(new Error("SENSITIVE_INTERNAL_TRACE"));
    const res = await bulkMultiPOST(req({ rows: [row()] }));
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toContain("SENSITIVE_INTERNAL_TRACE");
  });
});

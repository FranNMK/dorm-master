/**
 * Route-level e2e tests for POST /api/allocation/bulk-reassign/{preview,commit}
 *
 * Verifies: auth, validation (400), dorm scope (403 / skipped), the special-student
 * bed rule, conflict detection at commit, the single transaction
 * (close old + free old bed + create new + occupy new + AuditLog), and no hard deletes.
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
  dorm: { findUnique: jest.fn(), findFirst: jest.fn() },
  bedsAssignment: {
    findMany: jest.fn(),
    updateMany: jest.fn(),
    create: jest.fn(),
    deleteMany: jest.fn(),
    delete: jest.fn(),
  },
  bed: { findMany: jest.fn(), updateMany: jest.fn() },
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

import { POST as previewPOST } from "@/app/api/allocation/bulk-reassign/preview/route";
import { POST as commitPOST } from "@/app/api/allocation/bulk-reassign/commit/route";

function req(path: string, body: unknown): NextRequest {
  return new NextRequest(`http://localhost/api/allocation/bulk-reassign/${path}`, {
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

const asg = (
  assignId: number,
  opts: { dorm?: string; category?: string; special?: boolean; endDate?: Date | null; yearId?: number } = {}
) => ({
  assignId,
  stAdmNo: `S${assignId}`,
  bedNo: `OLD-${assignId}`,
  yearId: opts.yearId ?? 7,
  endDate: opts.endDate ?? null,
  student: { stName: `Student ${assignId}`, requiresSingleBed: opts.special ?? false },
  bed: { dormCode: opts.dorm ?? "D1", bedCategory: opts.category ?? "lower_odd" },
});

const vacantBed = (bedNo: string, bedCategory: string, extra: Record<string, unknown> = {}) => ({
  bedNo,
  dormCode: "D2",
  isOccupied: false,
  bedStatus: "ok",
  bedCategory,
  ...extra,
});

function asDormMaster(scope: string[]) {
  mockGetSession.mockResolvedValue({ ...ADMIN_SESSION, role: UserRole.dorm_master });
  mockPrisma.user.findFirst.mockResolvedValue({ dormScope: scope });
}

beforeEach(() => {
  jest.clearAllMocks();
  mockGetSession.mockResolvedValue(ADMIN_SESSION);
  mockPrisma.user.findFirst.mockResolvedValue(null);
  mockPrisma.dorm.findUnique.mockResolvedValue({ dormCode: "D2" });
  mockPrisma.dorm.findFirst.mockResolvedValue({ dormCode: "D2" });
  mockPrisma.$transaction.mockImplementation((ops: unknown[]) => Promise.all(ops));
  mockPrisma.bedsAssignment.findMany.mockResolvedValue([]);
  mockPrisma.bedsAssignment.updateMany.mockResolvedValue({ count: 0 });
  mockPrisma.bedsAssignment.create.mockResolvedValue({});
  mockPrisma.bed.findMany.mockResolvedValue([]);
  mockPrisma.bed.updateMany.mockResolvedValue({ count: 0 });
  mockPrisma.auditLog.create.mockResolvedValue({});
});

describe("POST /api/allocation/bulk-reassign/preview", () => {
  it("returns 401 with no session", async () => {
    mockGetSession.mockResolvedValue(null);
    const res = await previewPOST(req("preview", { assignIds: [1], targetDormCode: "D2" }));
    expect(res.status).toBe(401);
  });

  it("returns 403 for an unassigned user", async () => {
    mockGetSession.mockResolvedValue({ ...ADMIN_SESSION, role: UserRole.unassigned });
    const res = await previewPOST(req("preview", { assignIds: [1], targetDormCode: "D2" }));
    expect(res.status).toBe(403);
  });

  it("returns 400 for empty assignIds or a missing target dorm", async () => {
    expect((await previewPOST(req("preview", { assignIds: [], targetDormCode: "D2" }))).status).toBe(400);
    expect((await previewPOST(req("preview", { assignIds: [1] }))).status).toBe(400);
  });

  it("returns 400 for an unknown target dorm", async () => {
    mockPrisma.dorm.findUnique.mockResolvedValue(null);
    mockPrisma.dorm.findFirst.mockResolvedValue(null);
    const res = await previewPOST(req("preview", { assignIds: [1], targetDormCode: "NOPE" }));
    expect(res.status).toBe(400);
  });

  it("returns 403 when a dorm_master targets a dorm outside their scope", async () => {
    asDormMaster(["D1"]);
    const res = await previewPOST(req("preview", { assignIds: [1], targetDormCode: "D2" }));
    expect(res.status).toBe(403);
    expect(mockPrisma.bed.findMany).not.toHaveBeenCalled();
  });

  it("keeps the bed category and writes nothing", async () => {
    mockPrisma.bedsAssignment.findMany.mockResolvedValue([
      asg(1, { category: "lower_odd" }),
      asg(2, { category: "upper_even" }),
    ]);
    mockPrisma.bed.findMany.mockResolvedValue([
      { bedNo: "T-001", bedCategory: "lower_odd" },
      { bedNo: "T-002", bedCategory: "upper_even" },
    ]);
    const res = await previewPOST(req("preview", { assignIds: [1, 2], targetDormCode: "D2" }));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.proposals[0]).toMatchObject({ assignId: 1, bedNo: "T-001", category: "lower_odd" });
    expect(body.proposals[1]).toMatchObject({ assignId: 2, bedNo: "T-002", category: "upper_even" });
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
    expect(mockPrisma.auditLog.create).not.toHaveBeenCalled();
    // Only vacant, OK beds of the target dorm are considered
    const where = mockPrisma.bed.findMany.mock.calls[0][0].where;
    expect(where).toMatchObject({ dormCode: "D2", isOccupied: false, bedStatus: "ok", schoolId: 1 });
  });

  it("applies overrides and the special-student rule", async () => {
    mockPrisma.bedsAssignment.findMany.mockResolvedValue([
      asg(1, { category: "lower_odd" }),
      asg(2, { category: "upper_even", special: true }),
    ]);
    mockPrisma.bed.findMany.mockResolvedValue([
      { bedNo: "T-001", bedCategory: "lower_odd" },
      { bedNo: "T-002", bedCategory: "upper_even" },
      { bedNo: "T-003", bedCategory: "single" },
    ]);
    const res = await previewPOST(
      req("preview", { assignIds: [1, 2], targetDormCode: "D2", overrides: { "1": "upper_even" } })
    );
    const body = await res.json();

    expect(body.proposals[0]).toMatchObject({ assignId: 1, bedNo: "T-002", category: "upper_even" });
    expect(body.proposals[1]).toMatchObject({ assignId: 2, bedNo: "T-003", category: "single" });
    expect(body.proposals[1].allowedCategories).toEqual(["single", "lower_odd"]);
  });

  it("flags a shortage with reason no_vacant_bed", async () => {
    mockPrisma.bedsAssignment.findMany.mockResolvedValue([asg(1, { category: "upper_even" })]);
    mockPrisma.bed.findMany.mockResolvedValue([{ bedNo: "T-001", bedCategory: "lower_odd" }]);
    const body = await (await previewPOST(req("preview", { assignIds: [1], targetDormCode: "D2" }))).json();
    expect(body.proposals[0]).toMatchObject({ bedNo: null, reason: "no_vacant_bed" });
  });

  it("skips not-found, closed and out-of-scope allocations", async () => {
    asDormMaster(["D2", "D1"]);
    mockPrisma.bedsAssignment.findMany.mockResolvedValue([
      asg(2, { endDate: new Date() }),
      asg(3, { dorm: "D9" }),
      asg(4),
    ]);
    mockPrisma.bed.findMany.mockResolvedValue([{ bedNo: "T-001", bedCategory: "lower_odd" }]);
    const body = await (
      await previewPOST(req("preview", { assignIds: [1, 2, 3, 4], targetDormCode: "D2" }))
    ).json();

    expect(body.skipped).toEqual([
      { assignId: 1, reason: "not_found" },
      { assignId: 2, reason: "already_closed" },
      { assignId: 3, reason: "out_of_scope" },
    ]);
    expect(body.proposals).toHaveLength(1);
    expect(body.proposals[0].assignId).toBe(4);
  });
});

describe("POST /api/allocation/bulk-reassign/commit", () => {
  const move = (assignId: number, bedNo: string) => ({ assignId, bedNo });

  it("returns 401 with no session", async () => {
    mockGetSession.mockResolvedValue(null);
    const res = await commitPOST(req("commit", { targetDormCode: "D2", moves: [move(1, "T-001")] }));
    expect(res.status).toBe(401);
  });

  it("returns 400 for no moves / missing dorm", async () => {
    expect((await commitPOST(req("commit", { targetDormCode: "D2", moves: [] }))).status).toBe(400);
    expect((await commitPOST(req("commit", { moves: [move(1, "T-001")] }))).status).toBe(400);
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
  });

  it("returns 403 when a dorm_master targets a dorm outside their scope", async () => {
    asDormMaster(["D1"]);
    const res = await commitPOST(req("commit", { targetDormCode: "D2", moves: [move(1, "T-001")] }));
    expect(res.status).toBe(403);
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
  });

  it("moves students in ONE transaction with an audit log and no deletes", async () => {
    mockPrisma.bedsAssignment.findMany.mockResolvedValue([asg(1), asg(2, { yearId: 8 })]);
    mockPrisma.bed.findMany.mockResolvedValue([
      vacantBed("T-001", "lower_odd"),
      vacantBed("T-002", "upper_even"),
    ]);
    const res = await commitPOST(
      req("commit", { targetDormCode: "D2", moves: [move(1, "T-001"), move(2, "T-002")] })
    );
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ reassigned: 2, conflicts: [] });
    expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);

    const close = mockPrisma.bedsAssignment.updateMany.mock.calls[0][0];
    expect(close.where).toMatchObject({ assignId: { in: [1, 2] }, endDate: null, schoolId: 1 });
    expect(close.data.endDate).toBeInstanceOf(Date);

    const bedCalls = mockPrisma.bed.updateMany.mock.calls.map((c) => c[0]);
    const freed = bedCalls.find((c) => c.data.isOccupied === false);
    const taken = bedCalls.find((c) => c.data.isOccupied === true);
    expect(freed.where.bedNo).toEqual({ in: ["OLD-1", "OLD-2"] });
    expect(taken.where.bedNo).toEqual({ in: ["T-001", "T-002"] });

    const created = mockPrisma.bedsAssignment.create.mock.calls.map((c) => c[0].data);
    expect(created).toEqual([
      expect.objectContaining({ schoolId: 1, stAdmNo: "S1", bedNo: "T-001", yearId: 7, endDate: null }),
      expect.objectContaining({ schoolId: 1, stAdmNo: "S2", bedNo: "T-002", yearId: 8, endDate: null }),
    ]);

    expect(mockPrisma.auditLog.create).toHaveBeenCalledTimes(1);
    const audit = mockPrisma.auditLog.create.mock.calls[0][0].data;
    expect(audit).toMatchObject({
      schoolId: 1,
      userId: "admin@school1.test",
      action: "bulk_reassign",
      targetTable: "BedsAssignment",
      rowCount: 2,
    });
    expect(audit.details.targetDormCode).toBe("D2");
    expect(audit.details.moves).toHaveLength(2);

    expect(mockPrisma.bedsAssignment.deleteMany).not.toHaveBeenCalled();
    expect(mockPrisma.bedsAssignment.delete).not.toHaveBeenCalled();
  });

  it("reports conflicts and still commits the valid moves", async () => {
    mockPrisma.bedsAssignment.findMany.mockResolvedValue([asg(1), asg(2), asg(3)]);
    mockPrisma.bed.findMany.mockResolvedValue([
      vacantBed("T-001", "lower_odd"),
      vacantBed("T-002", "lower_odd", { isOccupied: true }),
      vacantBed("T-003", "lower_odd", { bedStatus: "needs_repair" }),
    ]);
    const res = await commitPOST(
      req("commit", {
        targetDormCode: "D2",
        moves: [move(1, "T-001"), move(2, "T-002"), move(3, "T-003")],
      })
    );
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.reassigned).toBe(1);
    expect(body.conflicts).toHaveLength(2);
    expect(body.conflicts.join(" ")).toMatch(/T-002.*taken/);
    expect(body.conflicts.join(" ")).toMatch(/T-003.*OK status/);
    expect(mockPrisma.bedsAssignment.create).toHaveBeenCalledTimes(1);
  });

  it("returns 409 and writes nothing when no move is valid", async () => {
    mockPrisma.bedsAssignment.findMany.mockResolvedValue([asg(1)]);
    mockPrisma.bed.findMany.mockResolvedValue([vacantBed("T-001", "lower_odd", { isOccupied: true })]);
    const res = await commitPOST(req("commit", { targetDormCode: "D2", moves: [move(1, "T-001")] }));
    const body = await res.json();

    expect(res.status).toBe(409);
    expect(body.reassigned).toBe(0);
    expect(body.conflicts).toHaveLength(1);
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
    expect(mockPrisma.auditLog.create).not.toHaveBeenCalled();
  });

  it("rejects upper_even for a special student and single for a regular student", async () => {
    mockPrisma.bedsAssignment.findMany.mockResolvedValue([asg(1, { special: true }), asg(2)]);
    mockPrisma.bed.findMany.mockResolvedValue([
      vacantBed("T-001", "upper_even"),
      vacantBed("T-002", "single"),
    ]);
    const res = await commitPOST(
      req("commit", { targetDormCode: "D2", moves: [move(1, "T-001"), move(2, "T-002")] })
    );
    const body = await res.json();

    expect(res.status).toBe(409);
    expect(body.conflicts.join(" ")).toMatch(/T-001.*upper_even.*not allowed/);
    expect(body.conflicts.join(" ")).toMatch(/T-002.*single.*not allowed/);
  });

  it("allows single and lower_odd for a special student", async () => {
    mockPrisma.bedsAssignment.findMany.mockResolvedValue([asg(1, { special: true }), asg(2, { special: true })]);
    mockPrisma.bed.findMany.mockResolvedValue([vacantBed("T-001", "single"), vacantBed("T-002", "lower_odd")]);
    const res = await commitPOST(
      req("commit", { targetDormCode: "D2", moves: [move(1, "T-001"), move(2, "T-002")] })
    );
    expect(res.status).toBe(200);
    expect((await res.json()).reassigned).toBe(2);
  });

  it("flags a bed outside the target dorm, a reused bed and a stale/closed allocation", async () => {
    mockPrisma.bedsAssignment.findMany.mockResolvedValue([asg(1), asg(2), asg(3, { endDate: new Date() }), asg(4)]);
    mockPrisma.bed.findMany.mockResolvedValue([
      vacantBed("T-001", "lower_odd", { dormCode: "D5" }),
      vacantBed("T-002", "lower_odd"),
      vacantBed("T-003", "lower_odd"),
    ]);
    const res = await commitPOST(
      req("commit", {
        targetDormCode: "D2",
        moves: [move(1, "T-001"), move(2, "T-002"), move(4, "T-002"), move(3, "T-003")],
      })
    );
    const body = await res.json();

    expect(body.reassigned).toBe(1);
    const text = body.conflicts.join(" | ");
    expect(text).toMatch(/T-001 is not in dorm D2/);
    expect(text).toMatch(/T-002 was taken/);
    expect(text).toMatch(/no longer assigned/);
  });

  it("skips students already in the target dorm", async () => {
    mockPrisma.bedsAssignment.findMany.mockResolvedValue([asg(1, { dorm: "D2" })]);
    mockPrisma.bed.findMany.mockResolvedValue([vacantBed("T-001", "lower_odd")]);
    const res = await commitPOST(req("commit", { targetDormCode: "D2", moves: [move(1, "T-001")] }));
    expect(res.status).toBe(409);
    expect((await res.json()).conflicts[0]).toMatch(/already in dorm D2/);
  });

  it("flags moves for students whose current dorm is outside a dorm_master's scope", async () => {
    asDormMaster(["D2"]);
    mockPrisma.bedsAssignment.findMany.mockResolvedValue([asg(1, { dorm: "D1" })]);
    mockPrisma.bed.findMany.mockResolvedValue([vacantBed("T-001", "lower_odd")]);
    const res = await commitPOST(req("commit", { targetDormCode: "D2", moves: [move(1, "T-001")] }));
    expect(res.status).toBe(409);
    expect((await res.json()).conflicts[0]).toMatch(/outside your assigned dorm scope/);
  });

  it("does not leak details when the transaction fails", async () => {
    mockPrisma.bedsAssignment.findMany.mockResolvedValue([asg(1)]);
    mockPrisma.bed.findMany.mockResolvedValue([vacantBed("T-001", "lower_odd")]);
    mockPrisma.$transaction.mockRejectedValue(new Error("secret db failure"));
    const res = await commitPOST(req("commit", { targetDormCode: "D2", moves: [move(1, "T-001")] }));
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toContain("secret db failure");
  });
});

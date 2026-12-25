/**
 * Route-level e2e tests for POST /api/allocation/bulk-unassign
 *
 * Verifies: auth, validation (400), selected vs all, dorm scope (skip / 403),
 * skipped results, single transaction (close assignments + free beds + AuditLog),
 * and that nothing is hard-deleted.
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
  bedsAssignment: { findMany: jest.fn(), updateMany: jest.fn(), deleteMany: jest.fn(), delete: jest.fn() },
  bed: { updateMany: jest.fn() },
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

import { POST as bulkUnassignPOST } from "@/app/api/allocation/bulk-unassign/route";

function req(body: unknown): NextRequest {
  return new NextRequest("http://localhost/api/allocation/bulk-unassign", {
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

const asg = (assignId: number, dormCode = "D1", endDate: Date | null = null) => ({
  assignId,
  bedNo: `B-${assignId}`,
  stAdmNo: `S${assignId}`,
  endDate,
  bed: { dormCode },
});

describe("POST /api/allocation/bulk-unassign", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetSession.mockResolvedValue(ADMIN_SESSION);
    mockPrisma.$transaction.mockImplementation((ops: unknown[]) => Promise.all(ops));
    mockPrisma.bedsAssignment.findMany.mockResolvedValue([]);
    mockPrisma.bedsAssignment.updateMany.mockResolvedValue({ count: 0 });
    mockPrisma.bed.updateMany.mockResolvedValue({ count: 0 });
    mockPrisma.auditLog.create.mockResolvedValue({});
  });

  // ── Auth ──────────────────────────────────────────────────────────────────
  it("returns 401 with no session", async () => {
    mockGetSession.mockResolvedValue(null);
    const res = await bulkUnassignPOST(req({ assignIds: [1] }));
    expect(res.status).toBe(401);
  });

  it("returns 403 for an unassigned user", async () => {
    mockGetSession.mockResolvedValue({ ...ADMIN_SESSION, role: UserRole.unassigned });
    const res = await bulkUnassignPOST(req({ assignIds: [1] }));
    expect(res.status).toBe(403);
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
  });

  // ── Validation ────────────────────────────────────────────────────────────
  it("returns 400 when neither assignIds nor all is given", async () => {
    const res = await bulkUnassignPOST(req({}));
    expect(res.status).toBe(400);
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
  });

  it("returns 400 for an empty assignIds array", async () => {
    const res = await bulkUnassignPOST(req({ assignIds: [] }));
    expect(res.status).toBe(400);
  });

  it("returns 400 when both assignIds and all are given", async () => {
    const res = await bulkUnassignPOST(req({ assignIds: [1], all: true }));
    expect(res.status).toBe(400);
  });

  // ── Selected ──────────────────────────────────────────────────────────────
  it("unassigns selected allocations in one transaction with an audit log", async () => {
    mockPrisma.bedsAssignment.findMany.mockResolvedValue([asg(1), asg(2)]);
    const res = await bulkUnassignPOST(req({ assignIds: [1, 2] }));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ unassigned: 2, skipped: [] });

    expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
    const closeArgs = mockPrisma.bedsAssignment.updateMany.mock.calls[0][0];
    expect(closeArgs.where).toMatchObject({ assignId: { in: [1, 2] }, endDate: null, schoolId: 1 });
    expect(closeArgs.data.endDate).toBeInstanceOf(Date);

    const bedArgs = mockPrisma.bed.updateMany.mock.calls[0][0];
    expect(bedArgs.where).toMatchObject({ bedNo: { in: ["B-1", "B-2"] }, schoolId: 1 });
    expect(bedArgs.data).toEqual({ isOccupied: false });

    expect(mockPrisma.auditLog.create).toHaveBeenCalledTimes(1);
    const audit = mockPrisma.auditLog.create.mock.calls[0][0].data;
    expect(audit).toMatchObject({
      schoolId: 1,
      userId: "admin@school1.test",
      action: "bulk_unassign",
      targetTable: "BedsAssignment",
      rowCount: 2,
    });
    expect(audit.details).toMatchObject({ mode: "selected", assignIds: [1, 2], bedNos: ["B-1", "B-2"] });
  });

  it("never hard-deletes allocation history", async () => {
    mockPrisma.bedsAssignment.findMany.mockResolvedValue([asg(1)]);
    await bulkUnassignPOST(req({ assignIds: [1] }));
    expect(mockPrisma.bedsAssignment.deleteMany).not.toHaveBeenCalled();
    expect(mockPrisma.bedsAssignment.delete).not.toHaveBeenCalled();
  });

  it("de-duplicates repeated ids", async () => {
    mockPrisma.bedsAssignment.findMany.mockResolvedValue([asg(1)]);
    const res = await bulkUnassignPOST(req({ assignIds: [1, 1, 1] }));
    const body = await res.json();
    expect(body).toEqual({ unassigned: 1, skipped: [] });
    expect(mockPrisma.bedsAssignment.findMany.mock.calls[0][0].where.assignId).toEqual({ in: [1] });
  });

  it("skips not-found and already-closed ids and unassigns the rest", async () => {
    mockPrisma.bedsAssignment.findMany.mockResolvedValue([asg(1), asg(2, "D1", new Date())]);
    const res = await bulkUnassignPOST(req({ assignIds: [1, 2, 3] }));
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.unassigned).toBe(1);
    expect(body.skipped).toEqual([
      { assignId: 2, reason: "already_closed" },
      { assignId: 3, reason: "not_found" },
    ]);
    expect(mockPrisma.bedsAssignment.updateMany.mock.calls[0][0].where.assignId).toEqual({ in: [1] });
  });

  it("does not open a transaction when nothing can be unassigned", async () => {
    const res = await bulkUnassignPOST(req({ assignIds: [9] }));
    const body = await res.json();
    expect(body).toEqual({ unassigned: 0, skipped: [{ assignId: 9, reason: "not_found" }] });
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
    expect(mockPrisma.auditLog.create).not.toHaveBeenCalled();
  });

  // ── Dorm scope ────────────────────────────────────────────────────────────
  it("skips out-of-scope allocations for a dorm_master", async () => {
    mockGetSession.mockResolvedValue({ ...ADMIN_SESSION, role: UserRole.dorm_master });
    mockPrisma.user.findFirst.mockResolvedValue({ dormScope: ["D1"] });
    mockPrisma.bedsAssignment.findMany.mockResolvedValue([asg(1, "D1"), asg(2, "D2")]);

    const res = await bulkUnassignPOST(req({ assignIds: [1, 2] }));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ unassigned: 1, skipped: [{ assignId: 2, reason: "out_of_scope" }] });
    expect(mockPrisma.bedsAssignment.updateMany.mock.calls[0][0].where.assignId).toEqual({ in: [1] });
    expect(mockPrisma.bed.updateMany.mock.calls[0][0].where.bedNo).toEqual({ in: ["B-1"] });
  });

  it("lets an admin (no dorm scope) unassign in any dorm", async () => {
    mockPrisma.bedsAssignment.findMany.mockResolvedValue([asg(1, "D1"), asg(2, "D2")]);
    const res = await bulkUnassignPOST(req({ assignIds: [1, 2] }));
    expect((await res.json()).unassigned).toBe(2);
  });

  // ── All ───────────────────────────────────────────────────────────────────
  it("unassigns all active allocations matching the filters", async () => {
    mockPrisma.bedsAssignment.findMany.mockResolvedValue([
      { assignId: 5, bedNo: "B-5", stAdmNo: "S5" },
      { assignId: 6, bedNo: "B-6", stAdmNo: "S6" },
    ]);
    const res = await bulkUnassignPOST(req({ all: true, filters: { dormCode: "D1", class: "F3", yearId: 2 } }));
    const body = await res.json();

    expect(body).toEqual({ unassigned: 2, skipped: [] });
    const where = mockPrisma.bedsAssignment.findMany.mock.calls[0][0].where;
    expect(where).toMatchObject({
      endDate: null,
      bed: { is: { dormCode: "D1" } },
      student: { is: { cClass: "F3" } },
      yearId: 2,
    });
    const audit = mockPrisma.auditLog.create.mock.calls[0][0].data;
    expect(audit.rowCount).toBe(2);
    expect(audit.details).toMatchObject({ mode: "all", filters: { dormCode: "D1", class: "F3", yearId: 2 } });
  });

  it("unassigns all with no filters (only open rows)", async () => {
    mockPrisma.bedsAssignment.findMany.mockResolvedValue([{ assignId: 5, bedNo: "B-5", stAdmNo: "S5" }]);
    const res = await bulkUnassignPOST(req({ all: true }));
    expect((await res.json()).unassigned).toBe(1);
    const where = mockPrisma.bedsAssignment.findMany.mock.calls[0][0].where;
    expect(where.endDate).toBeNull();
    expect(where.bed).toBeUndefined();
  });

  it("restricts 'all' to the dorm_master's scope when no dorm filter is given", async () => {
    mockGetSession.mockResolvedValue({ ...ADMIN_SESSION, role: UserRole.dorm_master });
    mockPrisma.user.findFirst.mockResolvedValue({ dormScope: ["D1", "D3"] });
    mockPrisma.bedsAssignment.findMany.mockResolvedValue([{ assignId: 5, bedNo: "B-5", stAdmNo: "S5" }]);

    const res = await bulkUnassignPOST(req({ all: true }));
    expect(res.status).toBe(200);
    expect(mockPrisma.bedsAssignment.findMany.mock.calls[0][0].where.bed).toEqual({
      is: { dormCode: { in: ["D1", "D3"] } },
    });
  });

  it("returns 403 when a dorm_master filters 'all' by an out-of-scope dorm", async () => {
    mockGetSession.mockResolvedValue({ ...ADMIN_SESSION, role: UserRole.dorm_master });
    mockPrisma.user.findFirst.mockResolvedValue({ dormScope: ["D1"] });
    const res = await bulkUnassignPOST(req({ all: true, filters: { dormCode: "D2" } }));
    expect(res.status).toBe(403);
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
  });

  // ── Transaction atomicity ─────────────────────────────────────────────────
  it("returns 500 when the transaction fails (nothing partially reported as done)", async () => {
    mockPrisma.bedsAssignment.findMany.mockResolvedValue([asg(1)]);
    mockPrisma.$transaction.mockRejectedValue(new Error("tx failed"));
    const spy = jest.spyOn(console, "error").mockImplementation(() => {});
    const res = await bulkUnassignPOST(req({ assignIds: [1] }));
    spy.mockRestore();
    expect(res.status).toBe(500);
  });
});

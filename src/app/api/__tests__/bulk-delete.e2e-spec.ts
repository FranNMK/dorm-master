/**
 * Route-level e2e tests for DELETE /api/students/bulk-delete
 *
 * Things verified:
 *   - 401 with no session
 *   - 403 (401 from requireTenantContext) for dorm_master — admin only
 *   - Admin can delete, response includes { deleted: N }
 *   - Dependent records removed (BedsAssignment, DormSecretary, CleanerAssignment, Student)
 *   - Occupied beds freed (isOccupied: false)
 *   - Audit log written with session's schoolId
 *   - stAdmNos from another school are not deleted (tenantDb is school-scoped)
 *   - Empty / invalid body returns 400
 *   - Over-500 body returns 400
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
  student: {
    deleteMany: jest.fn(),
  },
  bedsAssignment: {
    findMany: jest.fn(),
    deleteMany: jest.fn(),
  },
  dormSecretary: {
    deleteMany: jest.fn(),
  },
  cleanerAssignment: {
    deleteMany: jest.fn(),
  },
  bed: {
    updateMany: jest.fn(),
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

import { DELETE as bulkDeleteDELETE } from "@/app/api/students/bulk-delete/route";

function deleteReq(url: string, body: unknown): NextRequest {
  return new NextRequest(url, {
    method: "DELETE",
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

const VALID_ADM_NOS = ["ADM001", "ADM002"];

describe("DELETE /api/students/bulk-delete", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    // Default: no occupied beds
    mockPrisma.bedsAssignment.findMany.mockResolvedValue([]);
    // Student deleteMany at index 3 (no beds to free) returns count
    mockPrisma.$transaction.mockImplementation((ops: unknown[]) => {
      return Promise.all(
        (ops as Array<Promise<unknown>>).map((op, i) => {
          // The student.deleteMany is at index 3 when no beds freed, index 4 when beds freed
          void i;
          return op;
        })
      );
    });
    mockPrisma.bedsAssignment.deleteMany.mockResolvedValue({ count: 0 });
    mockPrisma.dormSecretary.deleteMany.mockResolvedValue({ count: 0 });
    mockPrisma.cleanerAssignment.deleteMany.mockResolvedValue({ count: 0 });
    mockPrisma.student.deleteMany.mockResolvedValue({ count: 2 });
    mockPrisma.auditLog.create.mockResolvedValue({});
  });

  // ── Authentication / Authorization ───────────────────────────────────────

  it("returns 401 with no session", async () => {
    mockGetSession.mockResolvedValue(null);
    const res = await bulkDeleteDELETE(
      deleteReq("http://localhost/api/students/bulk-delete", { stAdmNos: VALID_ADM_NOS })
    );
    expect(res.status).toBe(401);
  });

  it("returns 403 for dorm_master role (admin only)", async () => {
    mockGetSession.mockResolvedValue({
      ...ADMIN_SESSION,
      role: UserRole.dorm_master,
    });
    // requireTenantContext calls db.user.findUnique to load dormScope, but
    // the route only allows [admin] so dorm_master returns 403 before that
    const res = await bulkDeleteDELETE(
      deleteReq("http://localhost/api/students/bulk-delete", { stAdmNos: VALID_ADM_NOS })
    );
    expect(res.status).toBe(403);
  });

  it("returns 403 for super_admin (not in allowedRoles)", async () => {
    mockGetSession.mockResolvedValue({
      userId: 99,
      email: "super@platform.test",
      name: "Super Admin",
      role: "super_admin",
      schoolId: null,
    });
    const res = await bulkDeleteDELETE(
      deleteReq("http://localhost/api/students/bulk-delete", { stAdmNos: VALID_ADM_NOS })
    );
    expect(res.status).toBe(403);
  });

  // ── Successful deletion ───────────────────────────────────────────────────

  it("returns 200 with { deleted: N } for admin", async () => {
    mockGetSession.mockResolvedValue(ADMIN_SESSION);
    const res = await bulkDeleteDELETE(
      deleteReq("http://localhost/api/students/bulk-delete", { stAdmNos: VALID_ADM_NOS })
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(typeof body.deleted).toBe("number");
  });

  it("deletes dependent records: bedsAssignment, dormSecretary, cleanerAssignment, then student", async () => {
    mockGetSession.mockResolvedValue(ADMIN_SESSION);
    await bulkDeleteDELETE(
      deleteReq("http://localhost/api/students/bulk-delete", { stAdmNos: VALID_ADM_NOS })
    );
    // All dependent delete operations must have been called
    expect(mockPrisma.bedsAssignment.deleteMany).toHaveBeenCalled();
    expect(mockPrisma.dormSecretary.deleteMany).toHaveBeenCalled();
    expect(mockPrisma.cleanerAssignment.deleteMany).toHaveBeenCalled();
    expect(mockPrisma.student.deleteMany).toHaveBeenCalled();
  });

  it("frees occupied beds (isOccupied: false) when students have open assignments", async () => {
    mockGetSession.mockResolvedValue(ADMIN_SESSION);
    // ADM001 has an open bed assignment
    mockPrisma.bedsAssignment.findMany.mockResolvedValue([{ bedNo: "NORTH-1A" }]);
    mockPrisma.bed.updateMany.mockResolvedValue({ count: 1 });

    await bulkDeleteDELETE(
      deleteReq("http://localhost/api/students/bulk-delete", { stAdmNos: ["ADM001"] })
    );

    expect(mockPrisma.bed.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ bedNo: { in: ["NORTH-1A"] } }),
        data: { isOccupied: false },
      })
    );
  });

  it("does NOT call bed.updateMany when no open bed assignments exist", async () => {
    mockGetSession.mockResolvedValue(ADMIN_SESSION);
    mockPrisma.bedsAssignment.findMany.mockResolvedValue([]); // no open assignments

    await bulkDeleteDELETE(
      deleteReq("http://localhost/api/students/bulk-delete", { stAdmNos: ["ADM001"] })
    );

    expect(mockPrisma.bed.updateMany).not.toHaveBeenCalled();
  });

  // ── Audit log ─────────────────────────────────────────────────────────────

  it("writes an audit log entry with the session's schoolId", async () => {
    mockGetSession.mockResolvedValue({ ...ADMIN_SESSION, schoolId: 5 });
    await bulkDeleteDELETE(
      deleteReq("http://localhost/api/students/bulk-delete", { stAdmNos: VALID_ADM_NOS })
    );
    const auditArg = mockPrisma.auditLog.create.mock.calls[0][0];
    expect(auditArg.data.schoolId).toBe(5);
    expect(auditArg.data.action).toBe("bulk_delete");
    expect(auditArg.data.targetTable).toBe("Students");
  });

  // ── Tenant scoping ────────────────────────────────────────────────────────

  it("only deletes students scoped to the session's school (tenantDb proxy enforces WHERE schoolId = ?)", async () => {
    mockGetSession.mockResolvedValue({ ...ADMIN_SESSION, schoolId: 10 });
    mockPrisma.student.deleteMany.mockResolvedValue({ count: 0 }); // ADM-OTHER not in school 10

    const res = await bulkDeleteDELETE(
      deleteReq("http://localhost/api/students/bulk-delete", {
        stAdmNos: ["ADM-OTHER-SCHOOL"],
      })
    );
    expect(res.status).toBe(200);
    // deleteMany was called — tenantDb proxy automatically added schoolId:10 to the where clause
    expect(mockPrisma.student.deleteMany).toHaveBeenCalled();
    const deleteArg = mockPrisma.student.deleteMany.mock.calls[0][0];
    // tenantDb injects schoolId into the where clause
    expect(deleteArg.where.schoolId).toBe(10);
  });

  // ── Input validation ──────────────────────────────────────────────────────

  it("returns 400 for an empty stAdmNos array", async () => {
    mockGetSession.mockResolvedValue(ADMIN_SESSION);
    const res = await bulkDeleteDELETE(
      deleteReq("http://localhost/api/students/bulk-delete", { stAdmNos: [] })
    );
    expect(res.status).toBe(400);
  });

  it("returns 400 when stAdmNos is missing from body", async () => {
    mockGetSession.mockResolvedValue(ADMIN_SESSION);
    const res = await bulkDeleteDELETE(
      deleteReq("http://localhost/api/students/bulk-delete", {})
    );
    expect(res.status).toBe(400);
  });

  it("returns 400 for more than 500 admission numbers", async () => {
    mockGetSession.mockResolvedValue(ADMIN_SESSION);
    const oversizedList = Array.from({ length: 501 }, (_, i) => `ADM${i}`);
    const res = await bulkDeleteDELETE(
      deleteReq("http://localhost/api/students/bulk-delete", { stAdmNos: oversizedList })
    );
    expect(res.status).toBe(400);
  });

  it("returns 400 for invalid JSON body", async () => {
    mockGetSession.mockResolvedValue(ADMIN_SESSION);
    const res = await bulkDeleteDELETE(
      new NextRequest("http://localhost/api/students/bulk-delete", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: "not json {{{",
      })
    );
    expect(res.status).toBe(400);
  });
});

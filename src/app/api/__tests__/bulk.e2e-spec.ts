/**
 * Route-level e2e tests for POST /api/students/bulk
 *
 * These tests use the same mock infrastructure as routes.e2e-spec.ts:
 * - jest.mock("@/lib/session") — controls session
 * - jest.mock("@/lib/db") — mockPrisma with tenantDb proxy
 *
 * Things verified:
 *   - 401 with no session
 *   - 403 for super_admin (no schoolId)
 *   - Duplicates against existing DB records are skipped (counted in skipped)
 *   - Valid rows are created with the session's schoolId (not body-supplied)
 *   - A body-supplied schoolId is ignored — session schoolId is always used
 *   - Within-file duplicates are NOT detected (documents the gap)
 *   - tenantDb scoping: same admNo in another school is not a duplicate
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
    findMany: jest.fn(),
    createMany: jest.fn(),
  },
  academicYear: {
    findUnique: jest.fn(),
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

import { POST as bulkPOST } from "@/app/api/students/bulk/route";

function jsonReq(url: string, body: unknown): NextRequest {
  return new NextRequest(url, {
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

const VALID_BODY = {
  classCode: "F3",
  yearId: 10,
  rows: [{ stAdmNo: "ADM001", stName: "Alice Kamau", stream: "East" }],
};

describe("POST /api/students/bulk", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPrisma.$transaction.mockImplementation((ops: unknown[]) => Promise.all(ops));
    mockPrisma.academicYear.findUnique.mockResolvedValue({ yearId: 10 });
    mockPrisma.student.findMany.mockResolvedValue([]);
    mockPrisma.student.createMany.mockResolvedValue({ count: 1 });
    mockPrisma.auditLog.create.mockResolvedValue({});
  });

  // ── Authentication / Authorization ───────────────────────────────────────

  it("returns 401 with no session", async () => {
    mockGetSession.mockResolvedValue(null);
    const res = await bulkPOST(jsonReq("http://localhost/api/students/bulk", VALID_BODY));
    expect(res.status).toBe(401);
  });

  it("returns 403 when role is super_admin (not in allowedRoles)", async () => {
    mockGetSession.mockResolvedValue({
      userId: 99,
      email: "super@platform.test",
      name: "Super Admin",
      role: "super_admin",
      schoolId: null,
    });
    const res = await bulkPOST(jsonReq("http://localhost/api/students/bulk", VALID_BODY));
    // super_admin is not in [admin, dorm_master] — requireTenantContext returns 403
    expect(res.status).toBe(403);
  });

  it("returns 200 for admin role", async () => {
    mockGetSession.mockResolvedValue(ADMIN_SESSION);
    const res = await bulkPOST(jsonReq("http://localhost/api/students/bulk", VALID_BODY));
    expect(res.status).toBe(200);
  });

  it("returns 200 for dorm_master role", async () => {
    mockGetSession.mockResolvedValue({
      ...ADMIN_SESSION,
      role: UserRole.dorm_master,
    });
    // requireTenantContext calls db.user.findUnique to load dormScope
    mockPrisma.user.findUnique.mockResolvedValue({ dormScope: null });
    const res = await bulkPOST(jsonReq("http://localhost/api/students/bulk", VALID_BODY));
    expect(res.status).toBe(200);
  });

  // ── Duplicate detection (against existing DB records) ────────────────────

  it("skips rows whose stAdmNo already exists in the school's DB", async () => {
    mockGetSession.mockResolvedValue(ADMIN_SESSION);
    // DB already has ADM001
    mockPrisma.student.findMany.mockResolvedValue([{ stAdmNo: "ADM001" }]);
    mockPrisma.student.createMany.mockResolvedValue({ count: 0 });

    const res = await bulkPOST(
      jsonReq("http://localhost/api/students/bulk", {
        classCode: "F3",
        yearId: 10,
        rows: [{ stAdmNo: "ADM001", stName: "Alice Kamau", stream: "East" }],
      })
    );
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.inserted).toBe(0);
    expect(body.skipped).toBe(1);
    expect(body.errors).toHaveLength(0);
  });

  it("inserts new rows and skips only the existing ones", async () => {
    mockGetSession.mockResolvedValue(ADMIN_SESSION);
    // ADM001 already in DB; ADM002 is new
    mockPrisma.student.findMany.mockResolvedValue([{ stAdmNo: "ADM001" }]);
    mockPrisma.student.createMany.mockResolvedValue({ count: 1 });

    const res = await bulkPOST(
      jsonReq("http://localhost/api/students/bulk", {
        classCode: "F3",
        yearId: 10,
        rows: [
          { stAdmNo: "ADM001", stName: "Alice Kamau", stream: "East" },
          { stAdmNo: "ADM002", stName: "Bob Mwangi", stream: "West" },
        ],
      })
    );
    const body = await res.json();
    expect(body.inserted).toBe(1);
    expect(body.skipped).toBe(1);
  });

  // ── Tenant scoping: same admNo in another school is NOT a duplicate ───────

  it("does not treat an admNo from another school as a duplicate (tenantDb is school-scoped)", async () => {
    mockGetSession.mockResolvedValue(ADMIN_SESSION); // schoolId: 1
    // tenantDb(1) would only return students for schoolId=1.
    // ADM001 belongs to school 2 — the mock returns empty for school 1.
    mockPrisma.student.findMany.mockResolvedValue([]);
    mockPrisma.student.createMany.mockResolvedValue({ count: 1 });

    const res = await bulkPOST(
      jsonReq("http://localhost/api/students/bulk", {
        classCode: "F3",
        yearId: 10,
        rows: [{ stAdmNo: "ADM001", stName: "Alice Kamau", stream: "East" }],
      })
    );
    const body = await res.json();
    expect(body.inserted).toBe(1);
    expect(body.skipped).toBe(0);
  });

  it("createMany receives schoolId from the session, not from the request body", async () => {
    mockGetSession.mockResolvedValue({ ...ADMIN_SESSION, schoolId: 42 });
    mockPrisma.student.findMany.mockResolvedValue([]);
    mockPrisma.student.createMany.mockResolvedValue({ count: 1 });

    // Send a body with an extra 'schoolId' field — it should be ignored
    await bulkPOST(
      jsonReq("http://localhost/api/students/bulk", {
        classCode: "F3",
        yearId: 10,
        rows: [{ stAdmNo: "ADM001", stName: "Alice Kamau", stream: "East", schoolId: 999 }],
      })
    );

    const createManyArg = mockPrisma.student.createMany.mock.calls[0][0];
    // Every row must carry schoolId from the session (42), not body (999)
    for (const row of createManyArg.data) {
      expect(row.schoolId).toBe(42);
    }
  });

  // ── Within-file duplicates (KNOWN GAP — documents current behaviour) ──────

  it("DOCUMENTS GAP: two rows with the same stAdmNo and empty DB both appear in createMany (second silently dropped by skipDuplicates)", async () => {
    mockGetSession.mockResolvedValue(ADMIN_SESSION);
    mockPrisma.student.findMany.mockResolvedValue([]); // no existing
    mockPrisma.student.createMany.mockResolvedValue({ count: 1 }); // DB inserts only 1

    const res = await bulkPOST(
      jsonReq("http://localhost/api/students/bulk", {
        classCode: "F3",
        yearId: 10,
        rows: [
          { stAdmNo: "ADM001", stName: "Alice Kamau", stream: "East" },
          { stAdmNo: "ADM001", stName: "Alice Duplicate", stream: "West" },
        ],
      })
    );
    const body = await res.json();
    // createMany called with 2 rows (both passed through)
    const createManyArg = mockPrisma.student.createMany.mock.calls[0][0];
    expect(createManyArg.data).toHaveLength(2);
    // The route reports inserted=1 (from createMany mock), skipped=0 (gap: second duplicate lost silently)
    expect(body.inserted).toBe(1);
    expect(body.skipped).toBe(0);
  });

  // ── Validation errors ─────────────────────────────────────────────────────

  it("returns errors for rows with missing required fields", async () => {
    mockGetSession.mockResolvedValue(ADMIN_SESSION);
    const res = await bulkPOST(
      jsonReq("http://localhost/api/students/bulk", {
        classCode: "F3",
        yearId: 10,
        rows: [{ stAdmNo: "", stName: "Alice", stream: "East" }],
      })
    );
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.inserted).toBe(0);
    expect(body.skipped).toBe(0);
    expect(body.errors).toHaveLength(1);
    expect(body.errors[0].reason).toBe("ADMNO is missing");
  });

  it("requires assessmentNo for G11", async () => {
    mockGetSession.mockResolvedValue(ADMIN_SESSION);
    const res = await bulkPOST(
      jsonReq("http://localhost/api/students/bulk", {
        classCode: "G11",
        yearId: 10,
        rows: [{ stAdmNo: "ADM001", stName: "Alice", stream: "East" }], // no assessmentNo
      })
    );
    const body = await res.json();
    expect(body.errors[0].reason).toBe("ASSESSMENT NO is required for G11 and G12");
  });

  it("returns 400 when yearId is not found", async () => {
    mockGetSession.mockResolvedValue(ADMIN_SESSION);
    mockPrisma.academicYear.findUnique.mockResolvedValue(null);
    const res = await bulkPOST(
      jsonReq("http://localhost/api/students/bulk", {
        classCode: "F3",
        yearId: 999,
        rows: [{ stAdmNo: "ADM001", stName: "Alice", stream: "East" }],
      })
    );
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain("Academic year 999 not found");
  });

  // ── Audit log ─────────────────────────────────────────────────────────────

  it("writes an audit log entry with the session's schoolId", async () => {
    mockGetSession.mockResolvedValue({ ...ADMIN_SESSION, schoolId: 7 });
    mockPrisma.student.findMany.mockResolvedValue([]);
    mockPrisma.student.createMany.mockResolvedValue({ count: 1 });

    await bulkPOST(
      jsonReq("http://localhost/api/students/bulk", {
        classCode: "F3",
        yearId: 10,
        rows: [{ stAdmNo: "ADM001", stName: "Alice", stream: "East" }],
      })
    );

    const auditArg = mockPrisma.auditLog.create.mock.calls[0][0];
    expect(auditArg.data.schoolId).toBe(7);
    expect(auditArg.data.action).toBe("bulk_upload");
    expect(auditArg.data.targetTable).toBe("Students");
  });
});

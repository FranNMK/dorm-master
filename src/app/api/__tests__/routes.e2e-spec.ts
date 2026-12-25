import { NextRequest } from "next/server";
import { UserRole, BedCategory, BedStatus } from "@prisma/client";

// React.cache() is a server-only API not available in Jest — provide identity fallback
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
    findUnique: jest.fn(),
    findFirst: jest.fn(),
    count: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    updateMany: jest.fn(),
    delete: jest.fn(),
    deleteMany: jest.fn(),
  },
  bed: {
    findMany: jest.fn(),
    findUnique: jest.fn(),
    findFirst: jest.fn(),
    update: jest.fn(),
    updateMany: jest.fn(),
  },
  bedsAssignment: {
    findMany: jest.fn(),
    findFirst: jest.fn(),
    create: jest.fn(),
    updateMany: jest.fn(),
  },
  academicYear: {
    findMany: jest.fn(),
    findFirst: jest.fn(),
    findUnique: jest.fn(),
  },
  dorm: {
    findMany: jest.fn(),
    findUnique: jest.fn(),
    findFirst: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  },
  auditLog: {
    create: jest.fn(),
    updateMany: jest.fn(),
  },
  user: {
    findUnique: jest.fn(),
    findFirst: jest.fn(),
  },
  school: {
    findUnique: jest.fn().mockResolvedValue(null), // no forceLogoutAt by default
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

import { POST as promotePOST } from "@/app/api/admin/promote/route";
import { POST as demotePOST } from "@/app/api/admin/demote/route";
import { POST as archivePOST } from "@/app/api/admin/archive/route";
import { POST as previewPOST } from "@/app/api/allocation/bulk/preview/route";
import { POST as commitPOST } from "@/app/api/allocation/bulk/commit/route";
import { POST as allocationPOST } from "@/app/api/allocation/route";
import { POST as specialPOST } from "@/app/api/allocation/special/route";
import { GET as studentsGET } from "@/app/api/students/route";
import { GET as studentByIdGET, PATCH as studentByIdPATCH } from "@/app/api/students/[id]/route";
import { GET as reportGET } from "@/app/api/reports/[report]/route";

function jsonReq(url: string, method: string, body?: unknown): NextRequest {
  return new NextRequest(url, {
    method,
    headers: { "Content-Type": "application/json" },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

const ADMIN_SESSION = {
  userId: 1,
  email: "demo-admin@example.invalid",
  name: "Demo Admin",
  role: UserRole.admin,
  schoolId: 1,
};

const DORM_MASTER_SESSION = {
  userId: 2,
  email: "demo-dm@example.invalid",
  name: "Demo Dorm Master",
  role: UserRole.dorm_master,
  schoolId: 1,
};

describe("API Route Handlers (e2e-spec)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    // Default batch $transaction implementation resolves all ops in array
    mockPrisma.$transaction.mockImplementation((ops: unknown[]) => Promise.all(ops));
  });

  // ── 1. Unauthenticated requests get 401 ──────────────────────────────────
  describe("Unauthenticated access", () => {
    beforeEach(() => {
      mockGetSession.mockResolvedValue(null);
    });

    it("returns 401 on POST /api/admin/promote", async () => {
      const res = await promotePOST(jsonReq("http://localhost/api/admin/promote", "POST", { class: "F3" }));
      expect(res.status).toBe(401);
    });

    it("returns 401 on POST /api/allocation/bulk/preview", async () => {
      const res = await previewPOST(
        jsonReq("http://localhost/api/allocation/bulk/preview", "POST", {
          classCode: "F3",
          yearId: 1,
          primaryCategory: "lower_odd",
        })
      );
      expect(res.status).toBe(401);
    });

    it("returns 401 on GET /api/students", async () => {
      const res = await studentsGET(new NextRequest("http://localhost/api/students"));
      expect(res.status).toBe(401);
    });
  });

  // ── 2. dorm_master gets 403 on admin promote / demote / archive ──────────
  describe("Role authorization (dorm_master blocked from admin endpoints)", () => {
    beforeEach(() => {
      mockGetSession.mockResolvedValue(DORM_MASTER_SESSION);
    });

    it("returns 403 when dorm_master calls POST /api/admin/promote", async () => {
      const res = await promotePOST(jsonReq("http://localhost/api/admin/promote", "POST", { class: "F3" }));
      expect(res.status).toBe(403);
    });

    it("returns 403 when dorm_master calls POST /api/admin/demote", async () => {
      const res = await demotePOST(jsonReq("http://localhost/api/admin/demote", "POST", { class: "F4" }));
      expect(res.status).toBe(403);
    });

    it("returns 403 when dorm_master calls POST /api/admin/archive", async () => {
      const res = await archivePOST(jsonReq("http://localhost/api/admin/archive", "POST", { class: "F4" }));
      expect(res.status).toBe(403);
    });
  });

  // ── 3. Allocation preview writes nothing ─────────────────────────────────
  describe("POST /api/allocation/bulk/preview", () => {
    it("computes preview in-memory without writing to DB and excludes requiresSingleBed", async () => {
      mockGetSession.mockResolvedValue(ADMIN_SESSION);
      mockPrisma.student.findMany.mockResolvedValue([
        { stAdmNo: "DEMO-0001", stName: "Demo Student 1", stream: "S" },
        { stAdmNo: "DEMO-0002", stName: "Demo Student 2", stream: "N" },
      ]);
      mockPrisma.bed.findMany.mockResolvedValue([
        { bedNo: "DN-001", dormCode: "DEMO_NORTH", bedCategory: BedCategory.lower_odd },
        { bedNo: "DN-005", dormCode: "DEMO_NORTH", bedCategory: BedCategory.lower_odd },
      ]);

      const res = await previewPOST(
        jsonReq("http://localhost/api/allocation/bulk/preview", "POST", {
          classCode: "F3",
          yearId: 1,
          primaryCategory: "lower_odd",
          seed: 42,
        })
      );

      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.allocated).toHaveLength(2);

      // Assert DB query excluded requiresSingleBed
      expect(mockPrisma.student.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ requiresSingleBed: false }),
        })
      );

      // Assert ZERO writes occurred
      expect(mockPrisma.$transaction).not.toHaveBeenCalled();
      expect(mockPrisma.bedsAssignment.create).not.toHaveBeenCalled();
      expect(mockPrisma.bed.update).not.toHaveBeenCalled();
      expect(mockPrisma.auditLog.create).not.toHaveBeenCalled();
    });
  });

  // ── 4. Bulk commit rejects an occupied bed ───────────────────────────────
  describe("POST /api/allocation/bulk/commit", () => {
    it("rejects an occupied bed and returns 409 when no valid pairings remain", async () => {
      mockGetSession.mockResolvedValue(ADMIN_SESSION);
      mockPrisma.bed.findMany.mockResolvedValue([
        { bedNo: "DN-001", dormCode: "DEMO_NORTH", isOccupied: true, bedStatus: BedStatus.ok },
      ]);
      mockPrisma.bedsAssignment.findMany.mockResolvedValue([]);

      const res = await commitPOST(
        jsonReq("http://localhost/api/allocation/bulk/commit", "POST", {
          yearId: 1,
          seed: 42,
          classCode: "F3",
          primaryCategory: "lower_odd",
          allocated: [
            {
              stAdmNo: "DEMO-0001",
              stName: "Demo Student 1",
              stream: "S",
              bedNo: "DN-001",
              dormCode: "DEMO_NORTH",
              category: BedCategory.lower_odd,
              isFallback: false,
            },
          ],
        })
      );

      expect(res.status).toBe(409);
      const data = await res.json();
      expect(data.committed).toBe(0);
      expect(data.conflicts).toEqual([
        expect.stringContaining("DN-001 was assigned to another student"),
      ]);
      expect(mockPrisma.$transaction).not.toHaveBeenCalled();
    });
  });

  // ── 5. Archive, promote, and demote write AuditLog rows ──────────────────
  describe("Admin audit logging", () => {
    beforeEach(() => {
      mockGetSession.mockResolvedValue(ADMIN_SESSION);
    });

    it("archive writes an AuditLog row in the atomic batch", async () => {
      mockPrisma.student.findMany.mockResolvedValue([{ stAdmNo: "DEMO-0001" }]);
      mockPrisma.bedsAssignment.findMany.mockResolvedValue([{ bedNo: "DN-001" }]);
      mockPrisma.bedsAssignment.updateMany.mockResolvedValue({ count: 1 });
      mockPrisma.bed.updateMany.mockResolvedValue({ count: 1 });
      mockPrisma.student.updateMany.mockResolvedValue({ count: 1 });
      mockPrisma.auditLog.create.mockResolvedValue({ id: 10 });

      const res = await archivePOST(
        jsonReq("http://localhost/api/admin/archive", "POST", { class: "F4" })
      );

      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ archived: 1 });
      expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
      expect(mockPrisma.auditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            action: "archive",
            targetTable: "Students",
            rowCount: 1,
          }),
        })
      );
    });

    it("promote writes an AuditLog row", async () => {
      mockPrisma.student.updateMany.mockResolvedValue({ count: 5 });
      mockPrisma.auditLog.create.mockResolvedValue({ id: 11 });

      const res = await promotePOST(
        jsonReq("http://localhost/api/admin/promote", "POST", { class: "F3" })
      );

      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ promoted: 5, from: "F3", to: "F4" });
      expect(mockPrisma.auditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            action: "promote",
            targetTable: "Students",
          }),
        })
      );
    });

    it("demote writes an AuditLog row", async () => {
      mockPrisma.student.updateMany.mockResolvedValue({ count: 3 });
      mockPrisma.auditLog.create.mockResolvedValue({ id: 12 });

      const res = await demotePOST(
        jsonReq("http://localhost/api/admin/demote", "POST", { class: "F4" })
      );

      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ demoted: 3, from: "F4", to: "F3" });
      expect(mockPrisma.auditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            action: "demote",
            targetTable: "Students",
          }),
        })
      );
    });
  });

  // ── 6. dorm_master privacy & dormScope enforcement ───────────────────────
  describe("dorm_master privacy (specialNeedNote) and dormScope", () => {
    beforeEach(() => {
      mockGetSession.mockResolvedValue(DORM_MASTER_SESSION);
      mockPrisma.user.findUnique.mockResolvedValue({ dormScope: ["DEMO_NORTH"] });
      mockPrisma.user.findFirst.mockResolvedValue({ dormScope: ["DEMO_NORTH"] });
    });

    it("omits specialNeedNote on GET /api/students for dorm_master", async () => {
      mockPrisma.student.findMany.mockResolvedValue([
        {
          stAdmNo: "DEMO-0005",
          stName: "Demo Student 0005",
          cClass: "F3",
          stream: "S",
          requiresSingleBed: true,
        },
      ]);
      mockPrisma.student.count.mockResolvedValue(1);

      const res = await studentsGET(new NextRequest("http://localhost/api/students"));
      expect(res.status).toBe(200);

      expect(mockPrisma.student.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          select: expect.objectContaining({
            specialNeedNote: false,
          }),
        })
      );
    });

    it("omits specialNeedNote on GET and PATCH /api/students/[id] for dorm_master", async () => {
      mockPrisma.student.findUnique.mockResolvedValue({
        stAdmNo: "DEMO-0005",
        stName: "Demo Student 0005",
        cClass: "F3",
        stream: "S",
        requiresSingleBed: true,
        bedsAssignments: [],
      });
      mockPrisma.student.update.mockResolvedValue({
        stAdmNo: "DEMO-0005",
        stName: "Demo Student 0005 Updated",
        cClass: "F3",
        stream: "S",
        requiresSingleBed: true,
        year: { label: "2025/2026" },
      });

      const getRes = await studentByIdGET(new NextRequest("http://localhost/api/students/DEMO-0005"), {
        params: { id: "DEMO-0005" },
      });
      expect(getRes.status).toBe(200);
      expect(mockPrisma.student.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({
          select: expect.objectContaining({ specialNeedNote: false }),
        })
      );

      const patchRes = await studentByIdPATCH(
        jsonReq("http://localhost/api/students/DEMO-0005", "PATCH", {
          stName: "Demo Student 0005 Updated",
        }),
        { params: { id: "DEMO-0005" } }
      );
      expect(patchRes.status).toBe(200);
      const patchBody = await patchRes.json();
      expect(patchBody).not.toHaveProperty("specialNeedNote");
      expect(mockPrisma.student.update).toHaveBeenCalledWith(
        expect.objectContaining({
          select: expect.objectContaining({ specialNeedNote: false }),
        })
      );
    });

    it("omits specialNeedNote on GET /api/reports/class-lists for dorm_master", async () => {
      mockPrisma.student.findMany.mockResolvedValue([
        {
          stAdmNo: "DEMO-0005",
          stName: "Demo Student 0005",
          cClass: "F3",
          stream: "S",
          requiresSingleBed: true,
          year: { label: "2025/2026" },
          bedsAssignments: [],
        },
      ]);

      const res = await reportGET(new NextRequest("http://localhost/api/reports/class-lists"), {
        params: { report: "class-lists" },
      });
      expect(res.status).toBe(200);
      const findManyArg = mockPrisma.student.findMany.mock.calls[0][0];
      expect(findManyArg.select).toBeDefined();
      expect(findManyArg.select.specialNeedNote).toBeUndefined();
    });

    it("returns 403 when dorm_master requests a student assigned to a dorm outside dormScope", async () => {
      mockPrisma.student.findUnique.mockResolvedValue({
        stAdmNo: "DEMO-0099",
        stName: "Other Dorm Student",
        cClass: "F3",
        stream: "S",
        requiresSingleBed: false,
        bedsAssignments: [{ bed: { bedNo: "DW-001", dormCode: "DEMO_WEST" } }],
      });

      const res = await studentByIdGET(new NextRequest("http://localhost/api/students/DEMO-0099"), {
        params: { id: "DEMO-0099" },
      });
      expect(res.status).toBe(403);
    });
  });

  // ── 6b. FR-15 special-student bed rule ───────────────────────────────────
  describe("FR-15 special-student bed rule", () => {
    const bedOf = (bedNo: string, bedCategory: BedCategory) => ({
      bedNo,
      dormCode: "DEMO_NORTH",
      bedCategory,
      isOccupied: false,
      bedStatus: BedStatus.ok,
    });
    const studentOf = (requiresSingleBed: boolean) => ({
      stAdmNo: "DEMO-0005",
      stName: "Demo Student 0005",
      status: "active",
      requiresSingleBed,
    });
    const body = { stAdmNo: "DEMO-0005", bedNo: "DN-001", yearId: 1 };

    beforeEach(() => {
      mockGetSession.mockResolvedValue(ADMIN_SESSION);
      mockPrisma.bedsAssignment.findFirst.mockResolvedValue(null);
      mockPrisma.bedsAssignment.create.mockResolvedValue({ id: 1 });
      mockPrisma.bed.update.mockResolvedValue({});
      mockPrisma.auditLog.create.mockResolvedValue({ id: 1 });
    });

    it.each([
      ["POST /api/allocation", allocationPOST, "http://localhost/api/allocation"],
      ["POST /api/allocation/special", specialPOST, "http://localhost/api/allocation/special"],
    ])("%s accepts single and lower_odd beds for a flagged student", async (_n, handler, url) => {
      mockPrisma.student.findUnique.mockResolvedValue(studentOf(true));
      for (const cat of [BedCategory.single, BedCategory.lower_odd]) {
        mockPrisma.bed.findUnique.mockResolvedValue(bedOf("DN-001", cat));
        const res = await handler(jsonReq(url, "POST", body));
        expect(res.status).toBe(201);
      }
    });

    it.each([
      ["POST /api/allocation", allocationPOST, "http://localhost/api/allocation"],
      ["POST /api/allocation/special", specialPOST, "http://localhost/api/allocation/special"],
    ])("%s rejects upper_even beds for a flagged student", async (_n, handler, url) => {
      mockPrisma.student.findUnique.mockResolvedValue(studentOf(true));
      mockPrisma.bed.findUnique.mockResolvedValue(bedOf("DN-001", BedCategory.upper_even));
      const res = await handler(jsonReq(url, "POST", body));
      expect(res.status).toBe(400);
      expect(mockPrisma.bedsAssignment.create).not.toHaveBeenCalled();
    });

    it("POST /api/allocation still rejects a single bed for a non-flagged student", async () => {
      mockPrisma.student.findUnique.mockResolvedValue(studentOf(false));
      mockPrisma.bed.findUnique.mockResolvedValue(bedOf("DN-001", BedCategory.single));
      const res = await allocationPOST(jsonReq("http://localhost/api/allocation", "POST", body));
      expect(res.status).toBe(400);
      expect(mockPrisma.bedsAssignment.create).not.toHaveBeenCalled();
    });

    it("POST /api/allocation still accepts lower and upper beds for a non-flagged student", async () => {
      mockPrisma.student.findUnique.mockResolvedValue(studentOf(false));
      for (const cat of [BedCategory.lower_odd, BedCategory.upper_even]) {
        mockPrisma.bed.findUnique.mockResolvedValue(bedOf("DN-001", cat));
        const res = await allocationPOST(jsonReq("http://localhost/api/allocation", "POST", body));
        expect(res.status).toBe(201);
      }
    });
  });

  // ── 7. Zod validation & safe error handling ──────────────────────────────
  describe("Validation and error handling", () => {
    beforeEach(() => {
      mockGetSession.mockResolvedValue(ADMIN_SESSION);
    });

    it("returns 400 on invalid Zod payload without touching DB", async () => {
      const res = await promotePOST(
        jsonReq("http://localhost/api/admin/promote", "POST", { class: "INVALID" })
      );
      expect(res.status).toBe(400);
      const data = await res.json();
      expect(data.error).toBeTruthy();
      expect(mockPrisma.$transaction).not.toHaveBeenCalled();
    });

    it("returns 500 JSON without leaking stack trace when DB throws unexpectedly", async () => {
      const errSpy = jest.spyOn(console, "error").mockImplementation(() => {});
      mockPrisma.student.updateMany.mockResolvedValue({ count: 0 });
      mockPrisma.auditLog.create.mockResolvedValue({ id: 99 });
      mockPrisma.$transaction.mockRejectedValueOnce(new Error("SENSITIVE_INTERNAL_TRACE"));

      try {
        const res = await promotePOST(
          jsonReq("http://localhost/api/admin/promote", "POST", { class: "F3" })
        );
        expect(res.status).toBe(500);
        const data = await res.json();
        expect(data).toEqual({ error: "Internal server error" });
        expect(JSON.stringify(data)).not.toContain("SENSITIVE_INTERNAL_TRACE");
      } finally {
        errSpy.mockRestore();
      }
    });
  });

  // ── 8. Multi-school tenant isolation ─────────────────────────────────────
  describe("Multi-school tenant isolation", () => {
    const SCHOOL_A_ADMIN = { ...ADMIN_SESSION, schoolId: 10 };

    it("scopes student reads to session schoolId so school A cannot read school B records", async () => {
      mockGetSession.mockResolvedValue(SCHOOL_A_ADMIN);
      mockPrisma.student.findMany.mockResolvedValue([]);
      mockPrisma.student.count.mockResolvedValue(0);

      const res = await studentsGET(new NextRequest("http://localhost/api/students?schoolId=99"));
      expect(res.status).toBe(200);
      expect(mockPrisma.student.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ schoolId: 10 }),
        })
      );

      mockPrisma.student.findUnique.mockResolvedValue(null);
      const byIdRes = await studentByIdGET(new NextRequest("http://localhost/api/students/ADM-001"), {
        params: { id: "ADM-001" },
      });
      expect(byIdRes.status).toBe(404);
      expect(mockPrisma.student.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { schoolId_stAdmNo: { schoolId: 10, stAdmNo: "ADM-001" } },
        })
      );
    });

    it("scopes student updates to session schoolId and ignores request-body schoolId", async () => {
      mockGetSession.mockResolvedValue(SCHOOL_A_ADMIN);
      mockPrisma.student.findUnique.mockResolvedValue({
        stAdmNo: "ADM-001",
        stName: "Student A",
        cClass: "F3",
        stream: "S",
        bedsAssignments: [],
      });
      mockPrisma.student.update.mockResolvedValue({
        stAdmNo: "ADM-001",
        stName: "Updated Name",
        cClass: "F3",
        stream: "S",
        assessmentNo: null,
        yearId: 1,
        status: "active",
        archivedAt: null,
        requiresSingleBed: false,
        specialNeedNote: null,
        year: { label: "2026" },
      });

      const res = await studentByIdPATCH(
        jsonReq("http://localhost/api/students/ADM-001", "PATCH", {
          stName: "Updated Name",
          schoolId: 999,
        }),
        { params: { id: "ADM-001" } }
      );
      expect(res.status).toBe(200);
      const updateArg = mockPrisma.student.update.mock.calls[0][0];
      expect(updateArg.where).toEqual({
        schoolId_stAdmNo: { schoolId: 10, stAdmNo: "ADM-001" },
        schoolId: 10,
      });
      expect(updateArg.data.schoolId).toBeUndefined();
    });

    it("rejects session without schoolId with 401", async () => {
      mockGetSession.mockResolvedValue({
        userId: 1,
        email: "legacy@kbss.ac.ke",
        name: "Legacy",
        role: UserRole.admin,
        schoolId: null,
      });
      const res = await studentsGET(new NextRequest("http://localhost/api/students"));
      expect(res.status).toBe(401);
    });

    it("scopes dorm_master queries by both schoolId and dormScope", async () => {
      mockGetSession.mockResolvedValue({ ...DORM_MASTER_SESSION, schoolId: 20 });
      mockPrisma.user.findFirst.mockResolvedValue({ dormScope: ["NORTH"] });
      mockPrisma.student.findMany.mockResolvedValue([]);
      mockPrisma.student.count.mockResolvedValue(0);

      const res = await studentsGET(new NextRequest("http://localhost/api/students"));
      expect(res.status).toBe(200);
      const findManyArg = mockPrisma.student.findMany.mock.calls[0][0];
      expect(findManyArg.where.schoolId).toBe(20);
      expect(JSON.stringify(findManyArg.where)).toContain("NORTH");
    });
  });
});

/**
 * POST /api/allocation/special
 *
 * Manual single-bed assignment for students flagged as RequiresSingleBed.
 *
 * Body: { stAdmNo, bedNo, yearId }
 *
 * Validates:
 *   - Student has requiresSingleBed = true
 *   - Bed has bedCategory = "single"
 *   - Bed is vacant and OK
 *   - Student has no open allocation this year
 *
 * Writes BedsAssignment + marks bed occupied + AuditLog.
 *
 * GET /api/allocation/special
 *   Lists active special-bed allocations (student.requiresSingleBed = true).
 *
 * FR-15
 */
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRole, getSessionUser, getSessionDormScope } from "@/lib/auth";
import { UserRole } from "@prisma/client";

export async function GET(request: NextRequest) {
  const denied = await requireRole([UserRole.admin, UserRole.dorm_master]);
  if (denied) return denied;

  const sp = request.nextUrl.searchParams;
  const dormCode = sp.get("dormCode");
  const yearId = sp.get("yearId");
  const page = Math.max(1, parseInt(sp.get("page") ?? "1"));
  const limit = Math.min(200, parseInt(sp.get("limit") ?? "50"));
  const skip = (page - 1) * limit;

  const scope = await getSessionDormScope();
  if (scope !== null && dormCode && !scope.includes(dormCode)) {
    return NextResponse.json(
      { error: `Forbidden — dorm "${dormCode}" is outside your assigned dorm scope` },
      { status: 403 }
    );
  }

  const where: Record<string, unknown> = {
    endDate: null,
    student: { is: { requiresSingleBed: true } },
  };
  if (dormCode) {
    where.bed = { is: { dormCode } };
  } else if (scope !== null) {
    where.bed = { is: { dormCode: { in: scope } } };
  }
  if (yearId) where.yearId = Number(yearId);

  const [allocations, total] = await Promise.all([
    prisma.bedsAssignment.findMany({
      where,
      include: {
        student: {
          select: {
            stAdmNo: true,
            stName: true,
            cClass: true,
            stream: true,
            requiresSingleBed: true,
          },
        },
        bed: {
          select: {
            bedNo: true,
            dormCode: true,
            bedCategory: true,
            dorm: { select: { dName: true } },
          },
        },
        academicYear: { select: { label: true } },
      },
      orderBy: [{ bed: { dormCode: "asc" } }, { bed: { bedNo: "asc" } }],
      skip,
      take: limit,
    }),
    prisma.bedsAssignment.count({ where }),
  ]);

  return NextResponse.json({ allocations, total, page, limit });
}

export async function POST(request: NextRequest) {
  const denied = await requireRole([UserRole.admin, UserRole.dorm_master]);
  if (denied) return denied;

  const body = await request.json();
  const { stAdmNo, bedNo, yearId } = body as {
    stAdmNo: string;
    bedNo: string;
    yearId: number;
  };

  if (!stAdmNo?.trim() || !bedNo?.trim() || !yearId) {
    return NextResponse.json(
      { error: "stAdmNo, bedNo, and yearId are required" },
      { status: 400 }
    );
  }

  const [student, bed] = await Promise.all([
    prisma.student.findUnique({ where: { stAdmNo: stAdmNo.trim() } }),
    prisma.bed.findUnique({ where: { bedNo: bedNo.trim() } }),
  ]);

  if (!student) {
    return NextResponse.json({ error: "Student not found" }, { status: 404 });
  }
  if (student.status === "archived") {
    return NextResponse.json({ error: "Cannot assign an archived student" }, { status: 400 });
  }
  if (!student.requiresSingleBed) {
    return NextResponse.json(
      { error: `${student.stName} is not flagged as RequiresSingleBed. Use the standard assignment screen.` },
      { status: 400 }
    );
  }

  if (!bed) {
    return NextResponse.json({ error: "Bed not found" }, { status: 404 });
  }

  const scope = await getSessionDormScope();
  if (scope !== null && !scope.includes(bed.dormCode)) {
    return NextResponse.json(
      { error: `Forbidden — dorm "${bed.dormCode}" is outside your assigned dorm scope` },
      { status: 403 }
    );
  }
  if (bed.bedCategory !== "single") {
    return NextResponse.json(
      { error: `Bed ${bedNo} is not a single bed (category: ${bed.bedCategory}). Special assignment requires a single-category bed.` },
      { status: 400 }
    );
  }
  if (bed.isOccupied) {
    return NextResponse.json(
      { error: `Bed ${bedNo} is already occupied. Un-assign it first.` },
      { status: 409 }
    );
  }
  if (bed.bedStatus !== "ok") {
    return NextResponse.json(
      { error: `Bed ${bedNo} is not available (status: ${bed.bedStatus}).` },
      { status: 400 }
    );
  }

  // Check student doesn't already have an open allocation this year
  const existing = await prisma.bedsAssignment.findFirst({
    where: { stAdmNo: stAdmNo.trim(), yearId: Number(yearId), endDate: null },
    include: { bed: { select: { bedNo: true, dormCode: true } } },
  });
  if (existing) {
    return NextResponse.json(
      {
        error: `${student.stName} is already assigned to bed ${existing.bed.bedNo} for this year. Un-assign first.`,
      },
      { status: 409 }
    );
  }

  const user = await getSessionUser();

  const [assignment] = await prisma.$transaction([
    prisma.bedsAssignment.create({
      data: {
        stAdmNo: stAdmNo.trim(),
        bedNo: bedNo.trim(),
        yearId: Number(yearId),
        startDate: new Date(),
        endDate: null,
      },
      include: {
        student: { select: { stName: true, cClass: true, stream: true } },
        bed: {
          select: {
            bedNo: true,
            dormCode: true,
            bedCategory: true,
            dorm: { select: { dName: true } },
          },
        },
        academicYear: { select: { label: true } },
      },
    }),
    prisma.bed.update({
      where: { bedNo: bedNo.trim() },
      data: { isOccupied: true },
    }),
    prisma.auditLog.create({
      data: {
        userId: user?.email ?? "unknown",
        action: "special_assign",
        targetTable: "BedsAssignment",
        rowCount: 1,
        details: {
          stAdmNo: stAdmNo.trim(),
          bedNo: bedNo.trim(),
          dormCode: bed.dormCode,
          yearId,
        },
      },
    }),
  ]);

  return NextResponse.json(assignment, { status: 201 });
}

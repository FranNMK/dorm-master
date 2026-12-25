/**
 * POST /api/allocation/special
 *
 * Manual bed assignment for students flagged as RequiresSingleBed.
 *
 * Body: { stAdmNo, bedNo, yearId }
 *
 * Validates:
 *   - Student has requiresSingleBed = true
 *   - Bed has bedCategory "single" or "lower_odd" (single preferred; never "upper_even")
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
import { tenantDb } from "@/lib/db";
import { requireTenantContext } from "@/lib/auth";
import { UserRole } from "@prisma/client";
import { withErrorHandler, parseJsonBody } from "@/lib/api-handler";
import { assignBedSchema } from "@/lib/validators";
import { isBedCategoryAllowed } from "@/lib/allocator";

export const GET = withErrorHandler(async (request: NextRequest) => {
  const { ctx, error } = await requireTenantContext([UserRole.admin, UserRole.dorm_master]);
  if (error) return error;

  const db = tenantDb(ctx.schoolId);

  const sp = request.nextUrl.searchParams;
  const dormCode = sp.get("dormCode");
  const yearId = sp.get("yearId");
  const page = Math.max(1, parseInt(sp.get("page") ?? "1"));
  const limit = Math.min(200, parseInt(sp.get("limit") ?? "50"));
  const skip = (page - 1) * limit;

  const scope = ctx.dormScope;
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
    db.bedsAssignment.findMany({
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
    db.bedsAssignment.count({ where }),
  ]);

  return NextResponse.json({ allocations, total, page, limit });
});

export const POST = withErrorHandler(async (request: NextRequest) => {
  const { ctx, error } = await requireTenantContext([UserRole.admin, UserRole.dorm_master]);
  if (error) return error;

  const db = tenantDb(ctx.schoolId);
  const { stAdmNo, bedNo, yearId } = await parseJsonBody(request, assignBedSchema);

  const [student, bed] = await Promise.all([
    db.student.findUnique({
      where: { schoolId_stAdmNo: { schoolId: ctx.schoolId, stAdmNo: stAdmNo.trim() } },
    }),
    db.bed.findUnique({
      where: { schoolId_bedNo: { schoolId: ctx.schoolId, bedNo: bedNo.trim() } },
    }),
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

  const scope = ctx.dormScope;
  if (scope !== null && !scope.includes(bed.dormCode)) {
    return NextResponse.json(
      { error: `Forbidden — dorm "${bed.dormCode}" is outside your assigned dorm scope` },
      { status: 403 }
    );
  }
  if (!isBedCategoryAllowed(true, bed.bedCategory)) {
    return NextResponse.json(
      { error: `Bed ${bedNo} is not allowed (category: ${bed.bedCategory}). Special assignment requires a single or lower bed.` },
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
  const existing = await db.bedsAssignment.findFirst({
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

  const [assignment] = await db.$transaction([
    db.bedsAssignment.create({
      data: {
        schoolId: ctx.schoolId,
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
    db.bed.update({
      where: { schoolId_bedNo: { schoolId: ctx.schoolId, bedNo: bedNo.trim() } },
      data: { isOccupied: true },
    }),
    db.auditLog.create({
      data: {
        schoolId: ctx.schoolId,
        userId: ctx.email,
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
});

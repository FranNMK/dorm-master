/**
 * GET  /api/cleaner-assignments        — list CleanerAssignments (paginated)
 * POST /api/cleaner-assignments        — manually assign a student to a CleaningGroup
 */
import { NextRequest, NextResponse } from "next/server";
import { tenantDb } from "@/lib/db";
import { requireTenantContext } from "@/lib/auth";
import { UserRole } from "@prisma/client";
import { logger } from "@/lib/logger";

export async function GET(request: NextRequest) {
  const { ctx, error } = await requireTenantContext([UserRole.admin, UserRole.dorm_master]);
  if (error) return error;

  const db = tenantDb(ctx.schoolId);

  const sp = request.nextUrl.searchParams;
  const yearId = sp.get("yearId") ? Number(sp.get("yearId")) : undefined;
  const areaId = sp.get("areaId") ? Number(sp.get("areaId")) : undefined;
  const groupId = sp.get("groupId") ? Number(sp.get("groupId")) : undefined;
  const showAll = sp.get("showAll") === "true";
  const page = Math.max(1, parseInt(sp.get("page") ?? "1"));
  const limit = Math.min(200, parseInt(sp.get("limit") ?? "50"));
  const skip = (page - 1) * limit;

  const where = {
    ...(showAll ? {} : { isActive: true }),
    ...(yearId && { yearId }),
    ...(groupId && { groupId }),
    ...(areaId && { group: { areaId } }),
  };

  const [data, total] = await Promise.all([
    db.cleanerAssignment.findMany({
      where,
      include: {
        student: { select: { stAdmNo: true, stName: true, cClass: true, stream: true } },
        group: {
          include: {
            area: { select: { name: true } },
            supervisor: { select: { stAdmNo: true, stName: true } },
          },
        },
        academicYear: { select: { label: true } },
      },
      orderBy: [{ group: { area: { name: "asc" } } }, { group: { groupName: "asc" } }, { student: { stName: "asc" } }],
      skip,
      take: limit,
    }),
    db.cleanerAssignment.count({ where }),
  ]);

  return NextResponse.json({ data, total, page, limit });
}

export async function POST(request: NextRequest) {
  const { ctx, error } = await requireTenantContext([UserRole.admin, UserRole.dorm_master]);
  if (error) return error;

  const db = tenantDb(ctx.schoolId);

  const body = await request.json();
  const { stAdmNo, groupId, yearId } = body;

  if (!stAdmNo || !groupId || !yearId) {
    return NextResponse.json(
      { error: "stAdmNo, groupId, and yearId are required" },
      { status: 400 },
    );
  }

  const numYearId = Number(yearId);
  const numGroupId = Number(groupId);

  // Exclusion check: student must not be an active Prefect or DormSecretary this year
  const [isPrefect, isSecretary] = await Promise.all([
    db.prefect.findFirst({ where: { stAdmNo, yearId: numYearId, isActive: true } }),
    db.dormSecretary.findFirst({ where: { stAdmNo, yearId: numYearId, isActive: true } }),
  ]);

  if (isPrefect) {
    return NextResponse.json(
      { error: "This student is an active Prefect and cannot be assigned cleaning duty." },
      { status: 409 },
    );
  }
  if (isSecretary) {
    return NextResponse.json(
      { error: "This student is an active Dorm Secretary and cannot be assigned cleaning duty." },
      { status: 409 },
    );
  }

  // Duplicate check: reject if the student already has an ACTIVE assignment this year.
  // Allow re-assignment if previous row was soft-deleted (isActive=false) — upsert reactivates it.
  const existing = await db.cleanerAssignment.findUnique({
    where: { schoolId_stAdmNo_yearId: { schoolId: ctx.schoolId, stAdmNo, yearId: numYearId } },
  });
  if (existing?.isActive) {
    return NextResponse.json(
      { error: "This student already has a cleaning assignment for this academic year." },
      { status: 409 },
    );
  }

  const record = await db.cleanerAssignment.upsert({
    where: { schoolId_stAdmNo_yearId: { schoolId: ctx.schoolId, stAdmNo, yearId: numYearId } },
    create: { schoolId: ctx.schoolId, stAdmNo, groupId: numGroupId, yearId: numYearId, isActive: true },
    update: { groupId: numGroupId, isActive: true },
    include: {
      student: { select: { stAdmNo: true, stName: true, cClass: true, stream: true } },
      group: {
        include: {
          area: { select: { name: true } },
          supervisor: { select: { stAdmNo: true, stName: true } },
        },
      },
      academicYear: { select: { label: true } },
    },
  });

  logger.info("cleaner_assigned", { stAdmNo: record.stAdmNo, groupId: record.groupId, yearId: record.yearId });
  return NextResponse.json(record, { status: 201 });
}

/**
 * GET  /api/cleaning-groups        — list CleaningGroups (filtered by areaId + yearId)
 * POST /api/cleaning-groups        — create a new CleaningGroup under an area
 */
import { NextRequest, NextResponse } from "next/server";
import { tenantDb } from "@/lib/db";
import { requireTenantContext } from "@/lib/auth";
import { UserRole, AssignmentCondition } from "@prisma/client";
import { logger } from "@/lib/logger";

export async function GET(request: NextRequest) {
  const { ctx, error } = await requireTenantContext([UserRole.admin, UserRole.dorm_master]);
  if (error) return error;

  const db = tenantDb(ctx.schoolId);
  const sp = request.nextUrl.searchParams;
  const areaId = sp.get("areaId") ? Number(sp.get("areaId")) : undefined;
  const yearId = sp.get("yearId") ? Number(sp.get("yearId")) : undefined;
  const showAll = sp.get("showAll") === "true";

  const data = await db.cleaningGroup.findMany({
    where: {
      ...(showAll ? {} : { isActive: true }),
      ...(areaId && { areaId }),
      ...(yearId && { yearId }),
    },
    include: {
      area: { select: { name: true } },
      supervisor: { select: { stAdmNo: true, stName: true, cClass: true, stream: true } },
      academicYear: { select: { label: true } },
      _count: { select: { cleanerAssignments: { where: { isActive: true } } } },
    },
    orderBy: [{ areaId: "asc" }, { groupName: "asc" }],
  });

  return NextResponse.json(data);
}

export async function POST(request: NextRequest) {
  const { ctx, error } = await requireTenantContext([UserRole.admin, UserRole.dorm_master]);
  if (error) return error;

  const db = tenantDb(ctx.schoolId);

  const body = await request.json();
  const { areaId, yearId, groupName, headcount, supervisorAdmNo, condition, conditionValue } = body;

  if (!areaId || !yearId || !groupName?.trim() || !headcount || !supervisorAdmNo) {
    return NextResponse.json(
      { error: "areaId, yearId, groupName, headcount, and supervisorAdmNo are required" },
      { status: 400 },
    );
  }

  if (Number(headcount) < 1) {
    return NextResponse.json({ error: "headcount must be at least 1" }, { status: 400 });
  }

  if (condition && !Object.values(AssignmentCondition).includes(condition as AssignmentCondition)) {
    return NextResponse.json({ error: "Invalid condition value" }, { status: 400 });
  }

  // Validate supervisorAdmNo is an active Prefect for this year
  const activePrefect = await db.prefect.findFirst({
    where: { stAdmNo: supervisorAdmNo, yearId: Number(yearId), isActive: true },
  });
  if (!activePrefect) {
    return NextResponse.json(
      { error: "Supervisor must be an active Prefect for the selected academic year." },
      { status: 409 },
    );
  }

  // Duplicate group name under same area+year
  const dup = await db.cleaningGroup.findUnique({
    where: {
      schoolId_areaId_yearId_groupName: {
        schoolId: ctx.schoolId,
        areaId: Number(areaId),
        yearId: Number(yearId),
        groupName: groupName.trim(),
      },
    },
  });
  if (dup) {
    return NextResponse.json(
      { error: "A group with this name already exists under this area for this year." },
      { status: 409 },
    );
  }

  const condVal = (condition && condition !== "open") ? (conditionValue?.trim() || null) : null;

  const record = await db.cleaningGroup.create({
    data: {
      schoolId: ctx.schoolId,
      areaId: Number(areaId),
      yearId: Number(yearId),
      groupName: groupName.trim(),
      headcount: Number(headcount),
      supervisorAdmNo,
      condition: (condition as AssignmentCondition) ?? AssignmentCondition.open,
      conditionValue: condVal,
    },
    include: {
      area: { select: { name: true } },
      supervisor: { select: { stAdmNo: true, stName: true } },
      academicYear: { select: { label: true } },
    },
  });

  logger.info("cleaning_group_created", { id: record.id, groupName: record.groupName, areaId: record.areaId, yearId: record.yearId, headcount: record.headcount });
  return NextResponse.json(record, { status: 201 });
}

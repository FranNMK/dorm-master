/**
 * GET  /api/prefects  — list active Prefects (with student details)
 * POST /api/prefects  — assign a student as a prefect with a custom role name
 */
import { NextRequest, NextResponse } from "next/server";
import { tenantDb } from "@/lib/db";
import { requireTenantContext } from "@/lib/auth";
import { UserRole, PrefectScope } from "@prisma/client";
import { logger } from "@/lib/logger";

export async function GET(request: NextRequest) {
  const { ctx, error } = await requireTenantContext([UserRole.admin, UserRole.dorm_master]);
  if (error) return error;

  const db = tenantDb(ctx.schoolId);

  const sp = request.nextUrl.searchParams;
  const yearId = sp.get("yearId") ? Number(sp.get("yearId")) : undefined;
  const search = sp.get("search") || undefined;
  const showAll = sp.get("showAll") === "true";
  const page = Math.max(1, parseInt(sp.get("page") ?? "1"));
  const limit = Math.min(200, parseInt(sp.get("limit") ?? "50"));
  const skip = (page - 1) * limit;

  const where = {
    ...(showAll ? {} : { isActive: true }),
    ...(yearId && { yearId }),
    ...(search && {
      student: {
        OR: [
          { stName: { contains: search } },
          { stAdmNo: { contains: search } },
        ],
      },
    }),
  };

  const [data, total] = await Promise.all([
    db.prefect.findMany({
      where,
      include: {
        student: { select: { stAdmNo: true, stName: true, cClass: true, stream: true } },
        academicYear: { select: { label: true } },
      },
      orderBy: [{ yearId: "desc" }, { student: { stName: "asc" } }],
      skip,
      take: limit,
    }),
    db.prefect.count({ where }),
  ]);

  return NextResponse.json({ data, total, page, limit });
}

export async function POST(request: NextRequest) {
  const { ctx, error } = await requireTenantContext([UserRole.admin, UserRole.dorm_master]);
  if (error) return error;

  const db = tenantDb(ctx.schoolId);
  const body = await request.json();
  const { stAdmNo, yearId, roleName, scope } = body;

  if (!stAdmNo || !yearId || !roleName?.trim() || !scope) {
    return NextResponse.json(
      { error: "stAdmNo, yearId, roleName, and scope are required" },
      { status: 400 },
    );
  }

  if (!Object.values(PrefectScope).includes(scope as PrefectScope)) {
    return NextResponse.json(
      { error: "Invalid scope. Must be 'dormitory', 'tuition', or 'both'" },
      { status: 400 },
    );
  }

  // Enforce: same student cannot hold the same named role in the same year
  const duplicate = await db.prefect.findUnique({
    where: {
      schoolId_stAdmNo_yearId_roleName: {
        schoolId: ctx.schoolId,
        stAdmNo,
        yearId: Number(yearId),
        roleName: roleName.trim(),
      },
    },
  });
  if (duplicate) {
    return NextResponse.json(
      { error: "This student already holds this role in this academic year." },
      { status: 409 },
    );
  }

  const record = await db.prefect.create({
    data: {
      schoolId: ctx.schoolId,
      stAdmNo,
      yearId: Number(yearId),
      roleName: roleName.trim(),
      scope: scope as PrefectScope,
      isActive: true,
    },
    include: {
      student: { select: { stAdmNo: true, stName: true, cClass: true, stream: true } },
      academicYear: { select: { label: true } },
    },
  });

  logger.info("prefect_created", { id: record.id, stAdmNo: record.stAdmNo, roleName: record.roleName, yearId: record.yearId, scope: record.scope });
  return NextResponse.json(record, { status: 201 });
}

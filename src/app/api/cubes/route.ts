/**
 * GET  /api/cubes  — list cubes, optionally filtered by dormCode (paginated)
 * POST /api/cubes  — create a new cube
 *
 * Query params: dormCode, page (default 1), limit (default 50)
 */
import { NextRequest, NextResponse } from "next/server";
import { tenantDb } from "@/lib/db";
import { requireTenantContext } from "@/lib/auth";
import { UserRole } from "@prisma/client";

export async function GET(request: NextRequest) {
  const { ctx, error } = await requireTenantContext([UserRole.admin, UserRole.dorm_master]);
  if (error) return error;

  const db = tenantDb(ctx.schoolId);
  const sp = request.nextUrl.searchParams;
  const dormCode = sp.get("dormCode") || undefined;
  const page = Math.max(1, parseInt(sp.get("page") ?? "1"));
  const limit = Math.min(100, parseInt(sp.get("limit") ?? "50"));
  const skip = (page - 1) * limit;

  const scope = ctx.dormScope;
  if (scope !== null && dormCode && !scope.includes(dormCode)) {
    return NextResponse.json(
      { error: `Forbidden — dorm "${dormCode}" is outside your assigned dorm scope` },
      { status: 403 }
    );
  }

  const where = dormCode
    ? { dormCode }
    : scope !== null
    ? { dormCode: { in: scope } }
    : undefined;

  const [cubes, total] = await Promise.all([
    db.cube.findMany({
      where,
      orderBy: [{ dormCode: "asc" }, { location: "asc" }],
      include: {
        dorm: { select: { dName: true } },
        _count: { select: { beds: true } },
      },
      skip,
      take: limit,
    }),
    db.cube.count({ where }),
  ]);

  return NextResponse.json({ cubes, total, page, limit });
}

export async function POST(request: NextRequest) {
  const { ctx, error } = await requireTenantContext([UserRole.admin, UserRole.dorm_master]);
  if (error) return error;

  const body = await request.json();
  const { dormCode, location } = body;

  if (!dormCode?.trim() || !location?.trim()) {
    return NextResponse.json(
      { error: "dormCode and location are required" },
      { status: 400 }
    );
  }

  const scope = ctx.dormScope;
  if (scope !== null && !scope.includes(dormCode.trim())) {
    return NextResponse.json(
      { error: `Forbidden — dorm "${dormCode.trim()}" is outside your assigned dorm scope` },
      { status: 403 }
    );
  }

  const db = tenantDb(ctx.schoolId);
  const dorm = await db.dorm.findUnique({
    where: { schoolId_dormCode: { schoolId: ctx.schoolId, dormCode: dormCode.trim() } },
  });
  if (!dorm) {
    return NextResponse.json({ error: `Dorm "${dormCode}" not found` }, { status: 400 });
  }

  const cube = await db.cube.create({
    data: { schoolId: ctx.schoolId, dormCode: dormCode.trim(), location: location.trim() },
    include: { dorm: { select: { dName: true } } },
  });

  return NextResponse.json(cube, { status: 201 });
}

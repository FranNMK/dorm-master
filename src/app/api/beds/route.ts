/**
 * GET  /api/beds  — list beds with optional filters
 * POST /api/beds  — create a new bed
 *
 * Query params: dormCode, cubeId, status (ok|needs_repair), occupied (true|false),
 *               category (lower_odd|upper_even|single)
 *
 * FR-11: cube MUST belong to the same dorm as the bed.
 * This is enforced here in the API; the schema @@index aids the validation query.
 */
import { NextRequest, NextResponse } from "next/server";
import { tenantDb } from "@/lib/db";
import { requireTenantContext } from "@/lib/auth";
import { UserRole, BedStatus, BedCategory } from "@prisma/client";

export async function GET(request: NextRequest) {
  const { ctx, error } = await requireTenantContext([UserRole.admin, UserRole.dorm_master]);
  if (error) return error;

  const db = tenantDb(ctx.schoolId);

  const sp = request.nextUrl.searchParams;
  const dormCode = sp.get("dormCode");
  const cubeId = sp.get("cubeId");
  const statusParam = sp.get("status");
  const occupiedParam = sp.get("occupied");
  const categoryParam = sp.get("category");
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

  const where: Record<string, unknown> = {};
  if (dormCode) {
    where.dormCode = dormCode;
  } else if (scope !== null) {
    where.dormCode = { in: scope };
  }
  if (cubeId) where.cubeId = Number(cubeId);
  if (statusParam === "ok") where.bedStatus = BedStatus.ok;
  if (statusParam === "needs_repair") where.bedStatus = BedStatus.needs_repair;
  if (occupiedParam === "true") where.isOccupied = true;
  if (occupiedParam === "false") where.isOccupied = false;
  if (categoryParam && Object.values(BedCategory).includes(categoryParam as BedCategory)) {
    where.bedCategory = categoryParam as BedCategory;
  }

  const [beds, total] = await Promise.all([
    db.bed.findMany({
      where,
      orderBy: [{ dormCode: "asc" }, { bedNo: "asc" }],
      include: {
        dorm: { select: { dName: true } },
        cube: { select: { location: true } },
      },
      skip,
      take: limit,
    }),
    db.bed.count({ where }),
  ]);

  return NextResponse.json({ beds, total, page, limit });
}

export async function POST(request: NextRequest) {
  const { ctx, error } = await requireTenantContext([UserRole.admin, UserRole.dorm_master]);
  if (error) return error;

  const body = await request.json();
  const { bedNo, dormCode, cubeId, bedStatus, bedCategory } = body;

  if (!bedNo?.trim() || !dormCode?.trim() || !cubeId) {
    return NextResponse.json(
      { error: "bedNo, dormCode, and cubeId are required" },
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

  // Check dorm exists
  const dorm = await db.dorm.findUnique({
    where: { schoolId_dormCode: { schoolId: ctx.schoolId, dormCode: dormCode.trim() } },
  });
  if (!dorm) {
    return NextResponse.json({ error: `Dorm "${dormCode}" not found` }, { status: 400 });
  }

  // FR-11: Verify cube belongs to the same dorm
  const cube = await db.cube.findUnique({ where: { cubeId: Number(cubeId) } });
  if (!cube) {
    return NextResponse.json({ error: `Cube ${cubeId} not found` }, { status: 400 });
  }
  if (cube.dormCode !== dormCode.trim()) {
    return NextResponse.json(
      {
        error: `Cube ${cubeId} belongs to dorm "${cube.dormCode}", not "${dormCode}". A bed's cube must be in the same dorm.`,
      },
      { status: 422 }
    );
  }

  // Check duplicate bed number
  const existing = await db.bed.findUnique({
    where: { schoolId_bedNo: { schoolId: ctx.schoolId, bedNo: bedNo.trim() } },
  });
  if (existing) {
    return NextResponse.json({ error: `Bed "${bedNo}" already exists` }, { status: 409 });
  }

  const validStatus = bedStatus === "needs_repair" ? BedStatus.needs_repair : BedStatus.ok;
  const validCategory = Object.values(BedCategory).includes(bedCategory as BedCategory)
    ? (bedCategory as BedCategory)
    : BedCategory.lower_odd;

  const bed = await db.bed.create({
    data: {
      schoolId: ctx.schoolId,
      bedNo: bedNo.trim(),
      dormCode: dormCode.trim(),
      cubeId: Number(cubeId),
      bedCategory: validCategory,
      bedStatus: validStatus,
      isOccupied: false,
    },
    include: {
      dorm: { select: { dName: true } },
      cube: { select: { location: true } },
    },
  });

  return NextResponse.json(bed, { status: 201 });
}

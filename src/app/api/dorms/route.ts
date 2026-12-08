/**
 * GET  /api/dorms  — list all dorms (paginated)
 * POST /api/dorms  — create a new dorm
 *
 * Query params: page (default 1), limit (default 50)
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
  const page = Math.max(1, parseInt(sp.get("page") ?? "1"));
  const limit = Math.min(100, parseInt(sp.get("limit") ?? "50"));
  const skip = (page - 1) * limit;

  const scope = ctx.dormScope;
  const where = scope !== null ? { dormCode: { in: scope } } : undefined;

  const [dorms, total] = await Promise.all([
    db.dorm.findMany({
      where,
      orderBy: { dName: "asc" },
      include: { _count: { select: { beds: true, cubes: true } } },
      skip,
      take: limit,
    }),
    db.dorm.count({ where }),
  ]);

  return NextResponse.json({ dorms, total, page, limit });
}

export async function POST(request: NextRequest) {
  const { ctx, error } = await requireTenantContext([UserRole.admin]);
  if (error) return error;

  const db = tenantDb(ctx.schoolId);
  const body = await request.json();
  const { dormCode, dName, capacity, patron } = body;

  if (!dormCode?.trim() || !dName?.trim() || !patron?.trim()) {
    return NextResponse.json(
      { error: "dormCode, dName, and patron are required" },
      { status: 400 }
    );
  }

  const normalizedCode = dormCode.trim().toUpperCase();
  const existing = await db.dorm.findUnique({
    where: { schoolId_dormCode: { schoolId: ctx.schoolId, dormCode: normalizedCode } },
  });
  if (existing) {
    return NextResponse.json(
      { error: `Dorm code "${dormCode}" already exists` },
      { status: 409 }
    );
  }

  const dorm = await db.dorm.create({
    data: {
      schoolId: ctx.schoolId,
      dormCode: normalizedCode,
      dName: dName.trim(),
      capacity: capacity ? Number(capacity) : 0,
      patron: patron.trim(),
    },
  });

  return NextResponse.json(dorm, { status: 201 });
}

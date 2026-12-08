/**
 * GET    /api/dorms/[id]  — fetch a single dorm
 * PATCH  /api/dorms/[id]  — update a dorm
 * DELETE /api/dorms/[id]  — permanently delete a dorm (blocked if it has cubes or beds)
 */
import { NextRequest, NextResponse } from "next/server";
import { tenantDb } from "@/lib/db";
import { requireTenantContext } from "@/lib/auth";
import { UserRole } from "@prisma/client";

interface Params { params: { id: string } }

export async function GET(_req: NextRequest, { params }: Params) {
  const { ctx, error } = await requireTenantContext([UserRole.admin, UserRole.dorm_master]);
  if (error) return error;

  const scope = ctx.dormScope;
  if (scope !== null && !scope.includes(params.id)) {
    return NextResponse.json(
      { error: `Forbidden — dorm "${params.id}" is outside your assigned dorm scope` },
      { status: 403 }
    );
  }

  const db = tenantDb(ctx.schoolId);
  const dorm = await db.dorm.findUnique({
    where: { schoolId_dormCode: { schoolId: ctx.schoolId, dormCode: params.id } },
    include: { _count: { select: { beds: true, cubes: true } } },
  });

  if (!dorm) return NextResponse.json({ error: "Dorm not found" }, { status: 404 });
  return NextResponse.json(dorm);
}

export async function PATCH(request: NextRequest, { params }: Params) {
  const { ctx, error } = await requireTenantContext([UserRole.admin]);
  if (error) return error;

  const db = tenantDb(ctx.schoolId);
  const dorm = await db.dorm.findUnique({
    where: { schoolId_dormCode: { schoolId: ctx.schoolId, dormCode: params.id } },
  });
  if (!dorm) return NextResponse.json({ error: "Dorm not found" }, { status: 404 });

  const body = await request.json();
  const { dName, capacity, patron } = body;

  const updated = await db.dorm.update({
    where: { schoolId_dormCode: { schoolId: ctx.schoolId, dormCode: params.id } },
    data: {
      ...(dName?.trim() && { dName: dName.trim() }),
      ...(capacity !== undefined && { capacity: Number(capacity) }),
      ...(patron?.trim() && { patron: patron.trim() }),
    },
  });

  return NextResponse.json(updated);
}

export async function DELETE(_req: NextRequest, { params }: Params) {
  const { ctx, error } = await requireTenantContext([UserRole.admin]);
  if (error) return error;

  const db = tenantDb(ctx.schoolId);
  const dorm = await db.dorm.findUnique({
    where: { schoolId_dormCode: { schoolId: ctx.schoolId, dormCode: params.id } },
  });
  if (!dorm) return NextResponse.json({ error: "Dorm not found" }, { status: 404 });

  const [cubeCount, bedCount] = await Promise.all([
    db.cube.count({ where: { dormCode: params.id } }),
    db.bed.count({ where: { dormCode: params.id } }),
  ]);

  if (cubeCount > 0 || bedCount > 0) {
    return NextResponse.json(
      {
        error: `Cannot delete — this dorm has ${cubeCount} cube${cubeCount !== 1 ? "s" : ""} and ${bedCount} bed${bedCount !== 1 ? "s" : ""}. Delete the beds and cubes first.`,
        cubeCount,
        bedCount,
      },
      { status: 409 }
    );
  }

  await db.dorm.delete({
    where: { schoolId_dormCode: { schoolId: ctx.schoolId, dormCode: params.id } },
  });
  return NextResponse.json({ deleted: true });
}

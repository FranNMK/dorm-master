/**
 * GET    /api/cubes/[id]  — fetch a single cube
 * PATCH  /api/cubes/[id]  — update a cube
 * DELETE /api/cubes/[id]  — permanently delete a cube (blocked if it has beds)
 */
import { NextRequest, NextResponse } from "next/server";
import { tenantDb } from "@/lib/db";
import { requireTenantContext } from "@/lib/auth";
import { UserRole } from "@prisma/client";

interface Params { params: { id: string } }

export async function GET(_req: NextRequest, { params }: Params) {
  const { ctx, error } = await requireTenantContext([UserRole.admin, UserRole.dorm_master]);
  if (error) return error;

  const db = tenantDb(ctx.schoolId);
  const cube = await db.cube.findUnique({
    where: { cubeId: Number(params.id) },
    include: {
      dorm: { select: { dName: true, dormCode: true } },
      _count: { select: { beds: true } },
    },
  });

  if (!cube) return NextResponse.json({ error: "Cube not found" }, { status: 404 });

  const scope = ctx.dormScope;
  if (scope !== null && !scope.includes(cube.dormCode)) {
    return NextResponse.json(
      { error: `Forbidden — dorm "${cube.dormCode}" is outside your assigned dorm scope` },
      { status: 403 }
    );
  }

  return NextResponse.json(cube);
}

export async function PATCH(request: NextRequest, { params }: Params) {
  const { ctx, error } = await requireTenantContext([UserRole.admin, UserRole.dorm_master]);
  if (error) return error;

  const db = tenantDb(ctx.schoolId);
  const cube = await db.cube.findUnique({ where: { cubeId: Number(params.id) } });
  if (!cube) return NextResponse.json({ error: "Cube not found" }, { status: 404 });

  const scope = ctx.dormScope;
  if (scope !== null && !scope.includes(cube.dormCode)) {
    return NextResponse.json(
      { error: `Forbidden — dorm "${cube.dormCode}" is outside your assigned dorm scope` },
      { status: 403 }
    );
  }

  const body = await request.json();
  const { location } = body;

  if (location !== undefined && !location?.trim()) {
    return NextResponse.json({ error: "location cannot be empty" }, { status: 400 });
  }

  const updated = await db.cube.update({
    where: { cubeId: Number(params.id) },
    data: { ...(location?.trim() && { location: location.trim() }) },
    include: { dorm: { select: { dName: true } } },
  });

  return NextResponse.json(updated);
}

export async function DELETE(_req: NextRequest, { params }: Params) {
  const { ctx, error } = await requireTenantContext([UserRole.admin]);
  if (error) return error;

  const db = tenantDb(ctx.schoolId);
  const cubeId = Number(params.id);
  const cube = await db.cube.findUnique({ where: { cubeId } });
  if (!cube) return NextResponse.json({ error: "Cube not found" }, { status: 404 });

  const bedCount = await db.bed.count({ where: { cubeId } });
  if (bedCount > 0) {
    return NextResponse.json(
      { error: `Cannot delete — this cube has ${bedCount} bed${bedCount !== 1 ? "s" : ""}. Delete the beds first.`, bedCount },
      { status: 409 }
    );
  }

  await db.cube.delete({ where: { cubeId } });
  return NextResponse.json({ deleted: true });
}

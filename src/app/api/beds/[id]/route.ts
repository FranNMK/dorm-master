/**
 * GET    /api/beds/[id]  — fetch a single bed
 * PATCH  /api/beds/[id]  — update bed (status only; isOccupied is read-only)
 * DELETE /api/beds/[id]  — permanently delete a bed (blocked if currently occupied)
 *
 * FR-11: cube-dorm consistency re-checked on any dormCode/cubeId change.
 * isOccupied is NOT patchable here — it is managed by the allocation module.
 */
import { NextRequest, NextResponse } from "next/server";
import { tenantDb } from "@/lib/db";
import { requireTenantContext } from "@/lib/auth";
import { UserRole, BedStatus } from "@prisma/client";

interface Params { params: { id: string } }

export async function GET(_req: NextRequest, { params }: Params) {
  const { ctx, error } = await requireTenantContext([UserRole.admin, UserRole.dorm_master]);
  if (error) return error;

  const db = tenantDb(ctx.schoolId);
  const bed = await db.bed.findUnique({
    where: { schoolId_bedNo: { schoolId: ctx.schoolId, bedNo: params.id } },
    include: {
      dorm: { select: { dName: true, dormCode: true } },
      cube: { select: { location: true, cubeId: true } },
    },
  });

  if (!bed) return NextResponse.json({ error: "Bed not found" }, { status: 404 });

  const scope = ctx.dormScope;
  if (scope !== null && !scope.includes(bed.dormCode)) {
    return NextResponse.json(
      { error: `Forbidden — dorm "${bed.dormCode}" is outside your assigned dorm scope` },
      { status: 403 }
    );
  }

  return NextResponse.json(bed);
}

export async function PATCH(request: NextRequest, { params }: Params) {
  const { ctx, error } = await requireTenantContext([UserRole.admin, UserRole.dorm_master]);
  if (error) return error;

  const db = tenantDb(ctx.schoolId);
  const bed = await db.bed.findUnique({
    where: { schoolId_bedNo: { schoolId: ctx.schoolId, bedNo: params.id } },
  });
  if (!bed) return NextResponse.json({ error: "Bed not found" }, { status: 404 });

  const scope = ctx.dormScope;
  if (scope !== null && !scope.includes(bed.dormCode)) {
    return NextResponse.json(
      { error: `Forbidden — dorm "${bed.dormCode}" is outside your assigned dorm scope` },
      { status: 403 }
    );
  }

  const body = await request.json();
  const { dormCode, cubeId, bedStatus } = body;

  // isOccupied cannot be patched directly
  if ("isOccupied" in body) {
    return NextResponse.json(
      { error: "isOccupied is managed by the allocation module and cannot be set directly" },
      { status: 400 }
    );
  }

  const newDormCode = dormCode?.trim() ?? bed.dormCode;
  const newCubeId = cubeId !== undefined ? Number(cubeId) : bed.cubeId;

  if (scope !== null && !scope.includes(newDormCode)) {
    return NextResponse.json(
      { error: `Forbidden — dorm "${newDormCode}" is outside your assigned dorm scope` },
      { status: 403 }
    );
  }

  // FR-11: Re-check cube-dorm consistency if either field is changing
  if (dormCode || cubeId !== undefined) {
    const cube = await db.cube.findUnique({ where: { cubeId: newCubeId } });
    if (!cube) {
      return NextResponse.json({ error: `Cube ${newCubeId} not found` }, { status: 400 });
    }
    if (cube.dormCode !== newDormCode) {
      return NextResponse.json(
        {
          error: `Cube ${newCubeId} belongs to dorm "${cube.dormCode}", not "${newDormCode}". A bed's cube must be in the same dorm.`,
        },
        { status: 422 }
      );
    }
  }

  let validStatus: BedStatus | undefined;
  if (bedStatus !== undefined) {
    validStatus = bedStatus === "needs_repair" ? BedStatus.needs_repair : BedStatus.ok;
  }

  const updated = await db.bed.update({
    where: { schoolId_bedNo: { schoolId: ctx.schoolId, bedNo: params.id } },
    data: {
      ...(dormCode?.trim() && { dormCode: dormCode.trim() }),
      ...(cubeId !== undefined && { cubeId: newCubeId }),
      ...(validStatus !== undefined && { bedStatus: validStatus }),
    },
    include: {
      dorm: { select: { dName: true } },
      cube: { select: { location: true } },
    },
  });

  return NextResponse.json(updated);
}

export async function DELETE(_req: NextRequest, { params }: Params) {
  const { ctx, error } = await requireTenantContext([UserRole.admin]);
  if (error) return error;

  const db = tenantDb(ctx.schoolId);
  const bed = await db.bed.findUnique({
    where: { schoolId_bedNo: { schoolId: ctx.schoolId, bedNo: params.id } },
  });
  if (!bed) return NextResponse.json({ error: "Bed not found" }, { status: 404 });

  if (bed.isOccupied) {
    return NextResponse.json(
      { error: "Cannot delete an occupied bed. Unassign the student first via Bed Allocation." },
      { status: 409 }
    );
  }

  // Delete historical assignment records then the bed itself
  await db.$transaction([
    db.bedsAssignment.deleteMany({ where: { bedNo: params.id } }),
    db.bed.delete({ where: { schoolId_bedNo: { schoolId: ctx.schoolId, bedNo: params.id } } }),
  ]);

  return NextResponse.json({ deleted: true });
}

/**
 * PATCH /api/allocation/[id]/unassign
 *
 * Closes an active allocation (FR-13):
 * - Sets endDate = today on the BedsAssignment row
 * - Sets Beds.isOccupied = false
 * - Does NOT delete the record — history is preserved
 */
import { NextRequest, NextResponse } from "next/server";
import { tenantDb } from "@/lib/db";
import { requireTenantContext } from "@/lib/auth";
import { UserRole } from "@prisma/client";

interface Params { params: { id: string } }

export async function PATCH(_req: NextRequest, { params }: Params) {
  const { ctx, error } = await requireTenantContext([UserRole.admin, UserRole.dorm_master]);
  if (error) return error;

  const db = tenantDb(ctx.schoolId);
  const assignId = Number(params.id);
  if (isNaN(assignId)) {
    return NextResponse.json({ error: "Invalid allocation ID" }, { status: 400 });
  }

  const assignment = await db.bedsAssignment.findUnique({
    where: { assignId },
    include: { bed: { select: { dormCode: true } } },
  });

  if (!assignment) {
    return NextResponse.json({ error: "Allocation not found" }, { status: 404 });
  }

  const scope = ctx.dormScope;
  if (scope !== null && !scope.includes(assignment.bed.dormCode)) {
    return NextResponse.json(
      { error: `Forbidden — dorm "${assignment.bed.dormCode}" is outside your assigned dorm scope` },
      { status: 403 }
    );
  }

  if (assignment.endDate !== null) {
    return NextResponse.json(
      { error: "This allocation is already closed" },
      { status: 409 }
    );
  }

  // Transaction: close allocation + free the bed
  const [updated] = await db.$transaction([
    db.bedsAssignment.update({
      where: { assignId },
      data: { endDate: new Date() },
      include: {
        student: { select: { stName: true, stAdmNo: true } },
        bed: { select: { bedNo: true, dormCode: true } },
      },
    }),
    db.bed.update({
      where: { schoolId_bedNo: { schoolId: ctx.schoolId, bedNo: assignment.bedNo } },
      data: { isOccupied: false },
    }),
  ]);

  return NextResponse.json(updated);
}

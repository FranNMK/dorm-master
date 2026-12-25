/**
 * POST /api/allocation/bulk-reassign/preview
 *
 * Proposes a vacant bed in ONE target dorm for each selected open allocation.
 * No writes. See proposeReassignments() in src/lib/reassign.ts for the rules
 * (keep lower/upper type by default, per-student overrides, special students
 * only single/lower, never the same bed twice).
 *
 * Body: { assignIds: number[], targetDormCode: string, overrides?: { [assignId]: BedCategory } }
 * Success: 200 { targetDormCode, proposals: ReassignProposal[], skipped: { assignId, reason }[] }
 *   skipped reasons: "not_found" | "already_closed" | "out_of_scope"
 * Errors: 400 validation / unknown target dorm, 403 target dorm outside the caller's scope.
 *
 * Role: admin or dorm_master (dorm_master limited to dormScope).
 */
import { NextRequest, NextResponse } from "next/server";
import { tenantDb } from "@/lib/db";
import { requireTenantContext } from "@/lib/auth";
import { UserRole } from "@prisma/client";
import { withErrorHandler, parseJsonBody } from "@/lib/api-handler";
import { bulkReassignPreviewSchema } from "@/lib/validators";
import { proposeReassignments, type ReassignSelected } from "@/lib/reassign";

type SkipReason = "not_found" | "already_closed" | "out_of_scope";

export const POST = withErrorHandler(async (request: NextRequest) => {
  const { ctx, error } = await requireTenantContext([UserRole.admin, UserRole.dorm_master]);
  if (error) return error;

  const db = tenantDb(ctx.schoolId);
  const body = await parseJsonBody(request, bulkReassignPreviewSchema);
  const scope = ctx.dormScope;
  const targetDormCode = body.targetDormCode;

  if (scope !== null && !scope.includes(targetDormCode)) {
    return NextResponse.json(
      { error: `Forbidden — dorm "${targetDormCode}" is outside your assigned dorm scope` },
      { status: 403 }
    );
  }

  const dorm = await db.dorm.findUnique({
    where: { schoolId_dormCode: { schoolId: ctx.schoolId, dormCode: targetDormCode } },
    select: { dormCode: true },
  });
  if (!dorm) {
    return NextResponse.json({ error: `Dorm "${targetDormCode}" not found` }, { status: 400 });
  }

  const found = await db.bedsAssignment.findMany({
    where: { assignId: { in: body.assignIds } },
    select: {
      assignId: true,
      stAdmNo: true,
      endDate: true,
      student: { select: { stName: true, requiresSingleBed: true } },
      bed: { select: { dormCode: true, bedCategory: true } },
    },
  });
  const byId = new Map(found.map((a) => [a.assignId, a]));

  const skipped: { assignId: number; reason: SkipReason }[] = [];
  const selected: ReassignSelected[] = [];
  for (const assignId of body.assignIds) {
    const a = byId.get(assignId);
    if (!a) skipped.push({ assignId, reason: "not_found" });
    else if (scope !== null && !scope.includes(a.bed.dormCode)) skipped.push({ assignId, reason: "out_of_scope" });
    else if (a.endDate !== null) skipped.push({ assignId, reason: "already_closed" });
    else {
      selected.push({
        assignId,
        stAdmNo: a.stAdmNo,
        stName: a.student.stName,
        requiresSingleBed: a.student.requiresSingleBed,
        currentCategory: a.bed.bedCategory,
        currentDormCode: a.bed.dormCode,
      });
    }
  }

  const targetBeds = await db.bed.findMany({
    where: { dormCode: targetDormCode, isOccupied: false, bedStatus: "ok" },
    select: { bedNo: true, bedCategory: true },
  });

  const overrides: Record<number, "lower_odd" | "upper_even" | "single"> = {};
  for (const [k, v] of Object.entries(body.overrides)) overrides[Number(k)] = v;

  const proposals = proposeReassignments(selected, targetBeds, targetDormCode, overrides);

  return NextResponse.json({ targetDormCode, proposals, skipped });
});

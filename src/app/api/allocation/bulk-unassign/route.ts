/**
 * POST /api/allocation/bulk-unassign
 *
 * Closes many active allocations at once (FR-13, bulk variant of
 * PATCH /api/allocation/[id]/unassign). History is preserved — nothing is deleted:
 * - sets endDate = now on each open BedsAssignment row
 * - sets Bed.isOccupied = false for each freed bed
 * - writes ONE AuditLog row (action "bulk_unassign")
 * All three writes happen in a single transaction.
 *
 * Body (exactly one of):
 *   { assignIds: number[] }                                   — selected allocations
 *   { all: true, filters?: { dormCode?, class?, yearId? } }   — every active allocation matching the filters
 *
 * Success: 200 { unassigned: number, skipped: { assignId, reason }[] }
 *   skipped reasons: "not_found" | "already_closed" | "out_of_scope"
 *   (a dorm_master's out-of-scope ids are skipped, never unassigned)
 * Errors:  400 validation, 403 filters.dormCode outside the caller's dorm scope.
 *
 * Role: admin or dorm_master (dorm_master limited to dormScope).
 */
import { NextRequest, NextResponse } from "next/server";
import { tenantDb } from "@/lib/db";
import { requireTenantContext } from "@/lib/auth";
import { UserRole } from "@prisma/client";
import { withErrorHandler, parseJsonBody } from "@/lib/api-handler";
import { bulkUnassignSchema } from "@/lib/validators";

type SkipReason = "not_found" | "already_closed" | "out_of_scope";

export const POST = withErrorHandler(async (request: NextRequest) => {
  const { ctx, error } = await requireTenantContext([UserRole.admin, UserRole.dorm_master]);
  if (error) return error;

  const db = tenantDb(ctx.schoolId);
  const body = await parseJsonBody(request, bulkUnassignSchema);
  const scope = ctx.dormScope;

  const skipped: { assignId: number; reason: SkipReason }[] = [];
  let targets: { assignId: number; bedNo: string; stAdmNo: string }[] = [];

  if (body.assignIds) {
    const found = await db.bedsAssignment.findMany({
      where: { assignId: { in: body.assignIds } },
      select: {
        assignId: true,
        bedNo: true,
        stAdmNo: true,
        endDate: true,
        bed: { select: { dormCode: true } },
      },
    });
    const byId = new Map(found.map((a) => [a.assignId, a]));

    for (const assignId of body.assignIds) {
      const a = byId.get(assignId);
      if (!a) skipped.push({ assignId, reason: "not_found" });
      else if (scope !== null && !scope.includes(a.bed.dormCode)) skipped.push({ assignId, reason: "out_of_scope" });
      else if (a.endDate !== null) skipped.push({ assignId, reason: "already_closed" });
      else targets.push({ assignId: a.assignId, bedNo: a.bedNo, stAdmNo: a.stAdmNo });
    }
  } else {
    const filters = body.filters ?? {};
    if (scope !== null && filters.dormCode && !scope.includes(filters.dormCode)) {
      return NextResponse.json(
        { error: `Forbidden — dorm "${filters.dormCode}" is outside your assigned dorm scope` },
        { status: 403 }
      );
    }

    // Same filter semantics as GET /api/allocation
    const where: Record<string, unknown> = { endDate: null };
    if (filters.dormCode) where.bed = { is: { dormCode: filters.dormCode } };
    else if (scope !== null) where.bed = { is: { dormCode: { in: scope } } };
    if (filters.class) where.student = { is: { cClass: filters.class } };
    if (filters.yearId) where.yearId = filters.yearId;

    targets = await db.bedsAssignment.findMany({
      where,
      select: { assignId: true, bedNo: true, stAdmNo: true },
    });
  }

  if (targets.length === 0) {
    return NextResponse.json({ unassigned: 0, skipped });
  }

  const assignIds = targets.map((t) => t.assignId);
  const endDate = new Date();

  await db.$transaction([
    db.bedsAssignment.updateMany({
      where: { assignId: { in: assignIds }, endDate: null },
      data: { endDate },
    }),
    db.bed.updateMany({
      where: { bedNo: { in: targets.map((t) => t.bedNo) } },
      data: { isOccupied: false },
    }),
    db.auditLog.create({
      data: {
        schoolId: ctx.schoolId,
        userId: ctx.email,
        action: "bulk_unassign",
        targetTable: "BedsAssignment",
        rowCount: targets.length,
        details: {
          mode: body.assignIds ? "selected" : "all",
          filters: body.assignIds ? null : body.filters ?? {},
          assignIds,
          stAdmNos: targets.map((t) => t.stAdmNo),
          bedNos: targets.map((t) => t.bedNo),
          skipped,
        },
      },
    }),
  ]);

  return NextResponse.json({ unassigned: targets.length, skipped });
});

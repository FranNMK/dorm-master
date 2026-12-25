/**
 * POST /api/allocation/bulk-reassign/commit
 *
 * Moves students to new beds in ONE target dorm. Re-validates every move at
 * commit time (like /api/allocation/bulk/commit): beds taken or put out of
 * service between preview and commit, category rule violations, and stale
 * allocations are reported as conflicts, not silently skipped.
 *
 * All valid moves are written in a SINGLE transaction:
 *   end the old assignment (endDate), free the old bed, create the new assignment
 *   (same yearId), occupy the new bed, and ONE AuditLog row (action "bulk_reassign").
 * History is preserved; nothing is deleted.
 *
 * Body: { targetDormCode: string, moves: { assignId: number, bedNo: string }[] }
 * Success: 200 { reassigned: number, conflicts: string[] }
 * Errors: 400 validation / unknown target dorm, 403 target dorm outside the caller's scope,
 *         409 { reassigned: 0, conflicts } when no move is valid.
 *
 * Role: admin or dorm_master (dorm_master limited to dormScope for source and target).
 */
import { NextRequest, NextResponse } from "next/server";
import { tenantDb } from "@/lib/db";
import { requireTenantContext } from "@/lib/auth";
import { UserRole } from "@prisma/client";
import { withErrorHandler, parseJsonBody } from "@/lib/api-handler";
import { bulkReassignCommitSchema } from "@/lib/validators";
import { isBedCategoryAllowed } from "@/lib/allocator";

export const POST = withErrorHandler(async (request: NextRequest) => {
  const { ctx, error } = await requireTenantContext([UserRole.admin, UserRole.dorm_master]);
  if (error) return error;

  const db = tenantDb(ctx.schoolId);
  const { targetDormCode, moves } = await parseJsonBody(request, bulkReassignCommitSchema);
  const scope = ctx.dormScope;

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

  const [assignments, newBeds] = await Promise.all([
    db.bedsAssignment.findMany({
      where: { assignId: { in: moves.map((m) => m.assignId) } },
      select: {
        assignId: true,
        stAdmNo: true,
        bedNo: true,
        yearId: true,
        endDate: true,
        student: { select: { stName: true, requiresSingleBed: true } },
        bed: { select: { dormCode: true } },
      },
    }),
    db.bed.findMany({
      where: { bedNo: { in: moves.map((m) => m.bedNo) } },
      select: { bedNo: true, dormCode: true, isOccupied: true, bedStatus: true, bedCategory: true },
    }),
  ]);
  const assignById = new Map(assignments.map((a) => [a.assignId, a]));
  const bedByNo = new Map(newBeds.map((b) => [b.bedNo, b]));

  const conflicts: string[] = [];
  const valid: {
    assignId: number;
    stAdmNo: string;
    yearId: number;
    oldBedNo: string;
    newBedNo: string;
    newCategory: string;
  }[] = [];
  const usedBeds = new Set<string>();
  const seenAssign = new Set<number>();

  for (const m of moves) {
    const a = assignById.get(m.assignId);
    if (!a) {
      conflicts.push(`Allocation ${m.assignId} no longer exists`);
      continue;
    }
    const who = `${a.student.stName} (${a.stAdmNo})`;
    if (seenAssign.has(m.assignId)) {
      conflicts.push(`${who} appears more than once`);
      continue;
    }
    seenAssign.add(m.assignId);
    if (a.endDate !== null) {
      conflicts.push(`${who} is no longer assigned to a bed`);
      continue;
    }
    if (scope !== null && !scope.includes(a.bed.dormCode)) {
      conflicts.push(`${who} is in a dorm outside your assigned dorm scope`);
      continue;
    }
    if (a.bed.dormCode === targetDormCode) {
      conflicts.push(`${who} is already in dorm ${targetDormCode}`);
      continue;
    }
    const bed = bedByNo.get(m.bedNo);
    if (!bed) {
      conflicts.push(`Bed ${m.bedNo} no longer exists`);
      continue;
    }
    if (bed.dormCode !== targetDormCode) {
      conflicts.push(`Bed ${m.bedNo} is not in dorm ${targetDormCode}`);
      continue;
    }
    if (bed.isOccupied || usedBeds.has(m.bedNo)) {
      conflicts.push(`Bed ${m.bedNo} was taken between preview and commit`);
      continue;
    }
    if (bed.bedStatus !== "ok") {
      conflicts.push(`Bed ${m.bedNo} is no longer in OK status`);
      continue;
    }
    if (!isBedCategoryAllowed(a.student.requiresSingleBed, bed.bedCategory)) {
      conflicts.push(`Bed ${m.bedNo} (${bed.bedCategory}) is not allowed for ${who}`);
      continue;
    }
    usedBeds.add(m.bedNo);
    valid.push({
      assignId: a.assignId,
      stAdmNo: a.stAdmNo,
      yearId: a.yearId,
      oldBedNo: a.bedNo,
      newBedNo: m.bedNo,
      newCategory: bed.bedCategory,
    });
  }

  if (valid.length === 0) {
    return NextResponse.json(
      { reassigned: 0, conflicts, error: "No valid moves to commit" },
      { status: 409 }
    );
  }

  const now = new Date();

  await db.$transaction([
    db.bedsAssignment.updateMany({
      where: { assignId: { in: valid.map((v) => v.assignId) }, endDate: null },
      data: { endDate: now },
    }),
    db.bed.updateMany({
      where: { bedNo: { in: valid.map((v) => v.oldBedNo) } },
      data: { isOccupied: false },
    }),
    ...valid.map((v) =>
      db.bedsAssignment.create({
        data: {
          schoolId: ctx.schoolId,
          stAdmNo: v.stAdmNo,
          bedNo: v.newBedNo,
          yearId: v.yearId,
          startDate: now,
          endDate: null,
        },
      })
    ),
    db.bed.updateMany({
      where: { bedNo: { in: valid.map((v) => v.newBedNo) } },
      data: { isOccupied: true },
    }),
    db.auditLog.create({
      data: {
        schoolId: ctx.schoolId,
        userId: ctx.email,
        action: "bulk_reassign",
        targetTable: "BedsAssignment",
        rowCount: valid.length,
        details: {
          targetDormCode,
          moves: valid.map((v) => ({
            assignId: v.assignId,
            stAdmNo: v.stAdmNo,
            from: v.oldBedNo,
            to: v.newBedNo,
            category: v.newCategory,
          })),
          countConflicts: conflicts.length,
        },
      },
    }),
  ]);

  return NextResponse.json({ reassigned: valid.length, conflicts });
});

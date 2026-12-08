/**
 * POST /api/allocation/bulk/commit
 *
 * Writes the confirmed bulk allocation to the database.
 * Re-validates each pairing before writing — beds stolen between preview and
 * commit are reported as conflicts, not silently skipped.
 *
 * Body:
 *   allocated — AllocatedPair[] — the confirmed array from the preview
 *   yearId    — number
 *   seed      — number (for audit log)
 *   classCode — string (for audit log)
 *   primaryCategory — string (for audit log)
 *
 * On success returns { committed: number, conflicts: string[] }
 * Writes one AuditLog row.
 *
 * FR-14, FR-18
 */
import { NextRequest, NextResponse } from "next/server";
import { tenantDb } from "@/lib/db";
import { requireTenantContext } from "@/lib/auth";
import { UserRole } from "@prisma/client";
import type { AllocatedPair } from "@/lib/allocator";
import { withErrorHandler, parseJsonBody } from "@/lib/api-handler";
import { bulkCommitSchema } from "@/lib/validators";

export const POST = withErrorHandler(async (request: NextRequest) => {
  const { ctx, error } = await requireTenantContext([UserRole.admin, UserRole.dorm_master]);
  if (error) return error;

  const db = tenantDb(ctx.schoolId);
  const { allocated, yearId, seed, classCode, primaryCategory } = await parseJsonBody(
    request,
    bulkCommitSchema
  );

  const scope = ctx.dormScope;

  // Re-validate each pairing before writing
  const conflicts: string[] = [];
  const validPairs: AllocatedPair[] = [];

  const bedNos = allocated.map((p) => p.bedNo);
  const stAdmNos = allocated.map((p) => p.stAdmNo);

  // Fetch current state of all beds and students in one round-trip
  const [currentBeds, existingAllocations] = await Promise.all([
    db.bed.findMany({
      where: { bedNo: { in: bedNos } },
      select: { bedNo: true, dormCode: true, isOccupied: true, bedStatus: true },
    }),
    db.bedsAssignment.findMany({
      where: {
        stAdmNo: { in: stAdmNos },
        yearId: Number(yearId),
        endDate: null,
      },
      select: { stAdmNo: true, bedNo: true },
    }),
  ]);

  const bedMap = new Map(currentBeds.map((b) => [b.bedNo, b]));

  if (scope !== null) {
    for (const pair of allocated) {
      const dbBed = bedMap.get(pair.bedNo);
      const dormToCheck = dbBed?.dormCode ?? pair.dormCode;
      if (!dormToCheck || !scope.includes(dormToCheck)) {
        return NextResponse.json(
          { error: `Forbidden — bed "${pair.bedNo}" is outside your assigned dorm scope` },
          { status: 403 }
        );
      }
    }
  }
  const assignedStudents = new Set(existingAllocations.map((a) => a.stAdmNo));

  for (const pair of allocated) {
    const bed = bedMap.get(pair.bedNo);
    if (!bed) {
      conflicts.push(`Bed ${pair.bedNo} no longer exists`);
      continue;
    }
    if (bed.isOccupied) {
      conflicts.push(`Bed ${pair.bedNo} was assigned to another student between preview and commit`);
      continue;
    }
    if (bed.bedStatus !== "ok") {
      conflicts.push(`Bed ${pair.bedNo} is no longer in OK status`);
      continue;
    }
    if (assignedStudents.has(pair.stAdmNo)) {
      conflicts.push(`Student ${pair.stAdmNo} was assigned to a bed between preview and commit`);
      continue;
    }
    validPairs.push(pair);
  }

  if (validPairs.length === 0) {
    return NextResponse.json(
      { committed: 0, conflicts, error: "No valid pairings to commit" },
      { status: 409 }
    );
  }

  const countFallback = validPairs.filter((p) => p.isFallback).length;

  // Write all valid pairs in a single transaction
  await db.$transaction([
    ...validPairs.map((pair) =>
      db.bedsAssignment.create({
        data: {
          schoolId: ctx.schoolId,
          stAdmNo: pair.stAdmNo,
          bedNo: pair.bedNo,
          yearId: Number(yearId),
          startDate: new Date(),
          endDate: null,
        },
      })
    ),
    ...validPairs.map((pair) =>
      db.bed.update({
        where: { schoolId_bedNo: { schoolId: ctx.schoolId, bedNo: pair.bedNo } },
        data: { isOccupied: true },
      })
    ),
    db.auditLog.create({
      data: {
        schoolId: ctx.schoolId,
        userId: ctx.email,
        action: "bulk_allocate",
        targetTable: "BedsAssignment",
        rowCount: validPairs.length,
        details: {
          classCode,
          primaryCategory,
          seed,
          yearId,
          countAllocated: validPairs.length,
          countFallback,
          countConflicts: conflicts.length,
        },
      },
    }),
  ]);

  return NextResponse.json({ committed: validPairs.length, conflicts });
});

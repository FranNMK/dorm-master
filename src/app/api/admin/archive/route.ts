/**
 * POST /api/admin/archive
 *
 * Soft-archives a filtered cohort of active students.
 *   - Sets status = archived, archivedAt = now()
 *   - Closes any open BedsAssignment (endDate = today) for affected students
 *   - Frees the occupied beds
 *   - Does NOT delete any records
 *   - Writes AuditLog in the same transaction
 *
 * Body: { class?, stream?, yearId?, stAdmNo?: string[] }
 * At least one filter is required (to avoid accidental mass archive).
 *
 * Implementation note: uses Prisma batch $transaction([...]) to avoid the
 * 5-second interactive transaction timeout on TiDB Serverless (P2028).
 */
import { NextRequest, NextResponse } from "next/server";
import { tenantDb } from "@/lib/db";
import { requireTenantContext } from "@/lib/auth";
import { Prisma, UserRole } from "@prisma/client";
import { withErrorHandler, parseJsonBody } from "@/lib/api-handler";
import { archiveSchema } from "@/lib/validators";

export const POST = withErrorHandler(async (request: NextRequest) => {
  const { ctx, error } = await requireTenantContext([UserRole.admin]);
  if (error) return error;

  const db = tenantDb(ctx.schoolId);

  const { class: cClass, stream, yearId, stAdmNo } = await parseJsonBody(
    request,
    archiveSchema
  );

  const where = {
    status: "active" as const,
    ...(cClass && { cClass }),
    ...(stream && { stream }),
    ...(yearId && { yearId: Number(yearId) }),
    ...(stAdmNo?.length && { stAdmNo: { in: stAdmNo as string[] } }),
  };

  const now = new Date();

  // 1. Find affected students and their open bed assignments OUTSIDE the transaction
  //    (read-only — no timeout risk, and we need this data to build the batch).
  const affected = await db.student.findMany({
    where,
    select: { stAdmNo: true },
  });
  const admNos = affected.map((s) => s.stAdmNo);

  if (admNos.length === 0) {
    return NextResponse.json({ archived: 0 });
  }

  const openAssignments = await db.bedsAssignment.findMany({
    where: { stAdmNo: { in: admNos }, endDate: null },
    select: { bedNo: true },
  });
  const occupiedBedNos = openAssignments.map((a) => a.bedNo);

  // 2. Build the batch — no interactive callback, no timeout risk.
  const ops: Prisma.PrismaPromise<unknown>[] = [
    // Close open bed assignments
    db.bedsAssignment.updateMany({
      where: { stAdmNo: { in: admNos }, endDate: null },
      data: { endDate: now },
    }),
    // Archive the students
    db.student.updateMany({
      where,
      data: { status: "archived", archivedAt: now },
    }),
    // Write audit log
    db.auditLog.create({
      data: {
        schoolId: ctx.schoolId,
        userId: ctx.email,
        action: "archive",
        targetTable: "Students",
        rowCount: admNos.length,
        details: { class: cClass, stream, yearId, stAdmNo, freedBeds: occupiedBedNos },
      },
    }),
  ];

  // Free beds only if any were open
  if (occupiedBedNos.length > 0) {
    ops.splice(
      1, // after the bedsAssignment close
      0,
      db.bed.updateMany({
        where: { bedNo: { in: occupiedBedNos } },
        data: { isOccupied: false },
      })
    );
  }

  const results = await db.$transaction(ops);

  // Student updateMany is at index 1 (or 2 if beds were freed)
  const studentResult = results[occupiedBedNos.length > 0 ? 2 : 1] as { count: number };

  return NextResponse.json({ archived: studentResult.count });
});

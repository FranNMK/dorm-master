/**
 * DELETE /api/students/bulk-delete
 *
 * Permanently deletes one or more students and ALL their related records:
 *   - BedsAssignment rows (and frees occupied beds)
 *   - DormSecretary rows
 *   - DormCleaner rows
 *   - Student rows
 *
 * AuditLog entries for these students are preserved (immutable audit trail).
 *
 * Body:  { stAdmNos: string[] }
 * Returns: { deleted: number }
 *
 * Role: admin only.
 *
 * Implementation note: uses the Prisma batch transaction form ($transaction([...]))
 * instead of the interactive callback form to avoid the 5-second interactive
 * transaction timeout on TiDB Serverless (Prisma error P2028).
 */

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRole, getSessionUser } from "@/lib/auth";
import { Prisma, UserRole } from "@prisma/client";

export async function DELETE(request: NextRequest) {
  const denied = await requireRole([UserRole.admin]);
  if (denied) return denied;

  let body: { stAdmNos: string[] };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const { stAdmNos } = body;

  if (!Array.isArray(stAdmNos) || stAdmNos.length === 0) {
    return NextResponse.json(
      { error: "stAdmNos must be a non-empty array" },
      { status: 400 }
    );
  }

  if (stAdmNos.length > 500) {
    return NextResponse.json(
      { error: "Maximum 500 students can be deleted at once" },
      { status: 400 }
    );
  }

  const user = await getSessionUser();

  // 1. Find which beds are currently occupied by these students (to free them).
  //    Done outside the transaction — read-only, no timeout risk.
  const occupiedAssignments = await prisma.bedsAssignment.findMany({
    where: { stAdmNo: { in: stAdmNos }, endDate: null },
    select: { bedNo: true },
  });
  const occupiedBedNos = occupiedAssignments.map((a) => a.bedNo);

  // 2. Build the batch of writes and execute atomically.
  //    Batch form has no interactive-transaction timeout — safe over TiDB Serverless.
  const ops: Prisma.PrismaPromise<unknown>[] = [
    // Delete all bed assignment records (history + open)
    prisma.bedsAssignment.deleteMany({ where: { stAdmNo: { in: stAdmNos } } }),
    // Delete dorm secretary roles
    prisma.dormSecretary.deleteMany({ where: { stAdmNo: { in: stAdmNos } } }),
    // Delete cleaner assignments
    prisma.cleanerAssignment.deleteMany({ where: { stAdmNo: { in: stAdmNos } } }),
    // Delete the students themselves
    prisma.student.deleteMany({ where: { stAdmNo: { in: stAdmNos } } }),
    // Write audit log entry
    prisma.auditLog.create({
      data: {
        userId: user?.email ?? "unknown",
        action: "bulk_delete",
        targetTable: "Students",
        rowCount: stAdmNos.length,
        details: {
          stAdmNos,
          freedBeds: occupiedBedNos,
        },
      },
    }),
  ];

  // Free occupied beds only if any were open
  if (occupiedBedNos.length > 0) {
    ops.splice(
      1, // insert after the bedsAssignment delete
      0,
      prisma.bed.updateMany({
        where: { bedNo: { in: occupiedBedNos } },
        data: { isOccupied: false },
      })
    );
  }

  const results = await prisma.$transaction(ops);

  // The student deleteMany result is at index 3 (or 4 if beds were freed)
  const studentResult = results[occupiedBedNos.length > 0 ? 4 : 3] as { count: number };

  return NextResponse.json({ deleted: studentResult.count }, { status: 200 });
}

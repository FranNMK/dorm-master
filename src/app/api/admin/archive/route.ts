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
import { prisma } from "@/lib/db";
import { requireRole, getSessionUser } from "@/lib/auth";
import { UserRole } from "@prisma/client";

export async function POST(request: NextRequest) {
  const denied = await requireRole([UserRole.admin]);
  if (denied) return denied;

  const body = await request.json();
  const { class: cClass, stream, yearId, stAdmNo } = body;

  // Require at least one filter
  if (!cClass && !stAdmNo?.length && !yearId) {
    return NextResponse.json(
      { error: "At least one filter (class, yearId, or stAdmNo) is required" },
      { status: 400 },
    );
  }

  const where = {
    status: "active" as const,
    ...(cClass && { cClass }),
    ...(stream && { stream }),
    ...(yearId && { yearId: Number(yearId) }),
    ...(stAdmNo?.length && { stAdmNo: { in: stAdmNo as string[] } }),
  };

  const user = await getSessionUser();
  const now = new Date();

  // 1. Find affected students and their open bed assignments OUTSIDE the transaction
  //    (read-only — no timeout risk, and we need this data to build the batch).
  const affected = await prisma.student.findMany({
    where,
    select: { stAdmNo: true },
  });
  const admNos = affected.map((s) => s.stAdmNo);

  if (admNos.length === 0) {
    return NextResponse.json({ archived: 0 });
  }

  const openAssignments = await prisma.bedsAssignment.findMany({
    where: { stAdmNo: { in: admNos }, endDate: null },
    select: { bedNo: true },
  });
  const occupiedBedNos = openAssignments.map((a) => a.bedNo);

  // 2. Build the batch — no interactive callback, no timeout risk.
  const ops: Parameters<typeof prisma.$transaction>[0] = [
    // Close open bed assignments
    prisma.bedsAssignment.updateMany({
      where: { stAdmNo: { in: admNos }, endDate: null },
      data: { endDate: now },
    }),
    // Archive the students
    prisma.student.updateMany({
      where,
      data: { status: "archived", archivedAt: now },
    }),
    // Write audit log
    prisma.auditLog.create({
      data: {
        userId: user?.email ?? "unknown",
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
      prisma.bed.updateMany({
        where: { bedNo: { in: occupiedBedNos } },
        data: { isOccupied: false },
      })
    );
  }

  const results = await prisma.$transaction(ops);

  // Student updateMany is at index 1 (or 2 if beds were freed)
  const studentResult = results[occupiedBedNos.length > 0 ? 2 : 1] as { count: number };

  return NextResponse.json({ archived: studentResult.count });
}

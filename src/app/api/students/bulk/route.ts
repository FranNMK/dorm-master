/**
 * POST /api/students/bulk
 *
 * Mass-creates students from a parsed file upload.
 * Body:
 *   {
 *     rows: Array<{
 *       stAdmNo: string;
 *       stName: string;
 *       stream: string;
 *       indexNo?: string;      // 8-4-4 only (F3/F4), optional
 *       assessmentNo?: string; // CBC only (G10/G11/G12), required for CBC
 *     }>;
 *     classCode: string;  // F3 | F4 | G10 | G11 | G12
 *     yearId: number;
 *   }
 *
 * Returns:
 *   { inserted: number; skipped: number; errors: RowError[] }
 *
 * Duplicates (by stAdmNo already in DB) are silently skipped and counted.
 * Rows with missing mandatory fields are rejected and included in errors[].
 */

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRole, getSessionUser } from "@/lib/auth";
import { UserRole } from "@prisma/client";
import { withErrorHandler, parseJsonBody } from "@/lib/api-handler";
import { bulkStudentsSchema } from "@/lib/validators";

const CBC_CLASSES = new Set(["G10", "G11", "G12"]);
// G10 assessment number is optional — G11 and G12 require it
const ASSESSMENT_REQUIRED_CLASSES = new Set(["G11", "G12"]);

interface UploadRow {
  stAdmNo: string;
  stName: string;
  stream: string;
  indexNo?: string;
  assessmentNo?: string;
}

interface RowError {
  row: number;
  stAdmNo: string;
  reason: string;
}

export const POST = withErrorHandler(async (request: NextRequest) => {
  const denied = await requireRole([UserRole.admin, UserRole.dorm_master]);
  if (denied) return denied;

  const { rows, classCode, yearId } = await parseJsonBody(request, bulkStudentsSchema);

  // ── Verify academic year exists ─────────────────────────────────────────
  const year = await prisma.academicYear.findUnique({ where: { yearId } });
  if (!year) {
    return NextResponse.json({ error: `Academic year ${yearId} not found` }, { status: 400 });
  }

  const isCBC = CBC_CLASSES.has(classCode);

  // ── Per-row validation ──────────────────────────────────────────────────
  const errors: RowError[] = [];
  const validRows: UploadRow[] = [];

  rows.forEach((row, idx) => {
    const rowNum = idx + 1;
    const admNo = (row.stAdmNo ?? "").trim();
    const name = (row.stName ?? "").trim();
    const stream = (row.stream ?? "").trim();
    const assessmentNo = (row.assessmentNo ?? "").trim();

    if (!admNo) {
      errors.push({ row: rowNum, stAdmNo: admNo, reason: "ADMNO is missing" });
      return;
    }
    if (!name) {
      errors.push({ row: rowNum, stAdmNo: admNo, reason: "NAME is missing" });
      return;
    }
    if (!stream) {
      errors.push({ row: rowNum, stAdmNo: admNo, reason: "STREAM is missing" });
      return;
    }
    if (ASSESSMENT_REQUIRED_CLASSES.has(classCode) && !assessmentNo) {
      errors.push({ row: rowNum, stAdmNo: admNo, reason: "ASSESSMENT NO is required for G11 and G12" });
      return;
    }

    validRows.push({ stAdmNo: admNo, stName: name, stream, assessmentNo: assessmentNo || undefined });
  });

  if (validRows.length === 0) {
    return NextResponse.json({ inserted: 0, skipped: 0, errors }, { status: 200 });
  }

  // ── Duplicate detection (single bulk query) ─────────────────────────────
  const allAdmNos = validRows.map((r) => r.stAdmNo);
  const existing = await prisma.student.findMany({
    where: { stAdmNo: { in: allAdmNos } },
    select: { stAdmNo: true },
  });
  const existingSet = new Set(existing.map((e) => e.stAdmNo));

  const toInsert = validRows.filter((r) => !existingSet.has(r.stAdmNo));
  const skippedCount = validRows.length - toInsert.length;

  let insertedCount = 0;

  if (toInsert.length > 0) {
    // ── Bulk insert — batch $transaction to avoid P2028 on TiDB Serverless ──
    const user = await getSessionUser();

    // createMany doesn't return rows, so we need a placeholder count.
    // Run createMany first (outside tx or in batch), then audit log.
    const [created] = await prisma.$transaction([
      prisma.student.createMany({
        data: toInsert.map((r) => ({
          stAdmNo: r.stAdmNo,
          stName: r.stName,
          cClass: classCode,
          stream: r.stream,
          assessmentNo: isCBC ? (r.assessmentNo ?? null) : null,
          yearId,
        })),
        skipDuplicates: true,
      }),
      prisma.auditLog.create({
        data: {
          userId: user?.email ?? "unknown",
          action: "bulk_upload",
          targetTable: "Students",
          rowCount: toInsert.length,
          details: {
            classCode,
            yearId,
            attempted: rows.length,
            inserted: toInsert.length,
            skipped: skippedCount,
            validationErrors: errors.length,
          },
        },
      }),
    ]);

    insertedCount = created.count;
  }

  return NextResponse.json(
    { inserted: insertedCount, skipped: skippedCount, errors },
    { status: 200 }
  );
});

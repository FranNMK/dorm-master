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
import { tenantDb } from "@/lib/db";
import { requireTenantContext } from "@/lib/auth";
import { UserRole } from "@prisma/client";
import { withErrorHandler, parseJsonBody } from "@/lib/api-handler";
import { bulkStudentsSchema } from "@/lib/validators";
import { validateBulkRows, findDuplicateRows, CBC_CLASSES } from "@/lib/students/bulk-validation";

export const POST = withErrorHandler(async (request: NextRequest) => {
  const { ctx, error } = await requireTenantContext([UserRole.admin, UserRole.dorm_master]);
  if (error) return error;

  const db = tenantDb(ctx.schoolId);
  const { rows, classCode, yearId } = await parseJsonBody(request, bulkStudentsSchema);

  // ── Verify academic year exists ─────────────────────────────────────────
  const year = await db.academicYear.findUnique({ where: { yearId } });
  if (!year) {
    return NextResponse.json({ error: `Academic year ${yearId} not found` }, { status: 400 });
  }

  const isCBC = CBC_CLASSES.has(classCode);

  // ── Per-row validation ──────────────────────────────────────────────────
  const { validRows, errors } = validateBulkRows(rows, classCode);

  if (validRows.length === 0) {
    return NextResponse.json({ inserted: 0, skipped: 0, errors }, { status: 200 });
  }

  // ── Duplicate detection (single bulk query, school-scoped via tenantDb) ──
  const allAdmNos = validRows.map((r) => r.stAdmNo);
  const existing = await db.student.findMany({
    where: { stAdmNo: { in: allAdmNos } },
    select: { stAdmNo: true },
  });
  const { toInsert, skippedCount } = findDuplicateRows(
    validRows,
    existing.map((e) => e.stAdmNo)
  );

  let insertedCount = 0;

  if (toInsert.length > 0) {
    // ── Bulk insert — batch $transaction to avoid P2028 on TiDB Serverless ──
    const [created] = await db.$transaction([
      db.student.createMany({
        data: toInsert.map((r) => ({
          schoolId: ctx.schoolId,
          stAdmNo: r.stAdmNo,
          stName: r.stName,
          cClass: classCode,
          stream: r.stream,
          assessmentNo: isCBC ? (r.assessmentNo ?? null) : null,
          yearId,
        })),
        skipDuplicates: true,
      }),
      db.auditLog.create({
        data: {
          schoolId: ctx.schoolId,
          userId: ctx.email,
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

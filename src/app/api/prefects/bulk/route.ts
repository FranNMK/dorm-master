/**
 * POST /api/prefects/bulk
 *
 * Assigns 1–10 prefect roles for ONE academic year with PARTIAL-SUCCESS semantics:
 * valid rows are saved in a single transaction (one AuditLog row), invalid rows are
 * reported per row and are not saved. Per-row rules mirror POST /api/prefects
 * (student exists and is active, roleName, scope) plus duplicate detection.
 * Roles: admin + dorm_master (same as the single route).
 *
 * Body:    { yearId, rows: { stAdmNo, roleName, scope }[] }
 * Success: 200 { saved: number, results: ({ index, ok: true } | { index, ok: false, message })[] }
 *          (always 200 once the payload is well-formed, even if saved is 0)
 * Errors:  400 — payload shape (message + `issues` with paths like "rows.1.roleName")
 *               or an unknown academic year (`issues: [{ path: "yearId", ... }]`)
 */
import { NextRequest, NextResponse } from "next/server";
import { tenantDb } from "@/lib/db";
import { requireTenantContext } from "@/lib/auth";
import { UserRole, PrefectScope } from "@prisma/client";
import { withErrorHandler, parseJsonBody } from "@/lib/api-handler";
import { bulkPrefectsSchema } from "@/lib/validators";
import { logger } from "@/lib/logger";

type RowResult = { index: number; ok: true } | { index: number; ok: false; message: string };

const dupKey = (stAdmNo: string, roleName: string) =>
  `${stAdmNo.toLowerCase()}\u0000${roleName.toLowerCase()}`;

export const POST = withErrorHandler(async (request: NextRequest) => {
  const { ctx, error } = await requireTenantContext([UserRole.admin, UserRole.dorm_master]);
  if (error) return error;

  const db = tenantDb(ctx.schoolId);
  const { yearId, rows } = await parseJsonBody(request, bulkPrefectsSchema);

  const year = await db.academicYear.findFirst({ where: { yearId }, select: { yearId: true } });
  if (!year) {
    return NextResponse.json(
      { error: "Invalid academic year", issues: [{ path: "yearId", message: "Academic year not found" }] },
      { status: 400 },
    );
  }

  const [students, existing] = await Promise.all([
    db.student.findMany({
      where: { stAdmNo: { in: rows.map((r) => r.stAdmNo) }, status: "active" },
      select: { stAdmNo: true },
    }),
    db.prefect.findMany({
      where: {
        yearId,
        stAdmNo: { in: rows.map((r) => r.stAdmNo) },
        roleName: { in: rows.map((r) => r.roleName) },
      },
      select: { stAdmNo: true, roleName: true },
    }),
  ]);

  const activeStudents = new Set(students.map((s) => s.stAdmNo.toLowerCase()));
  const existingKeys = new Set(existing.map((p) => dupKey(p.stAdmNo, p.roleName)));
  const seenInPayload = new Set<string>();

  const results: RowResult[] = [];
  const valid: { index: number; row: (typeof rows)[number] }[] = [];

  rows.forEach((row, index) => {
    const key = dupKey(row.stAdmNo, row.roleName);
    if (!activeStudents.has(row.stAdmNo.toLowerCase())) {
      results.push({ index, ok: false, message: "Student not found or not active" });
    } else if (seenInPayload.has(key)) {
      results.push({ index, ok: false, message: "Duplicate of an earlier row (same student and role)" });
    } else if (existingKeys.has(key)) {
      results.push({ index, ok: false, message: "This student already holds this role in this academic year." });
    } else {
      seenInPayload.add(key);
      valid.push({ index, row });
      results.push({ index, ok: true });
    }
  });

  if (valid.length > 0) {
    await db.$transaction([
      ...valid.map(({ row }) =>
        db.prefect.create({
          data: {
            schoolId: ctx.schoolId,
            stAdmNo: row.stAdmNo,
            yearId,
            roleName: row.roleName,
            scope: row.scope as PrefectScope,
            isActive: true,
          },
        }),
      ),
      db.auditLog.create({
        data: {
          schoolId: ctx.schoolId,
          userId: ctx.email,
          action: "bulk_create_prefects",
          targetTable: "Prefects",
          rowCount: valid.length,
          details: {
            yearId,
            prefects: valid.map(({ row }) => ({
              stAdmNo: row.stAdmNo,
              roleName: row.roleName,
              scope: row.scope,
            })),
            rejected: rows.length - valid.length,
          },
        },
      }),
    ]);
    logger.info("prefects_bulk_created", { yearId, saved: valid.length, rejected: rows.length - valid.length });
  }

  return NextResponse.json({ saved: valid.length, results });
});

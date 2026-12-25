/**
 * POST /api/dorms/bulk
 *
 * Creates 1–8 dorms in a single all-or-nothing transaction.
 * Per-row rules mirror POST /api/dorms (dormCode uppercased, dName/patron required,
 * capacity defaults to 0). Admin only. Writes one AuditLog row.
 *
 * Body:    { dorms: { dormCode, dName, patron, capacity? }[] }
 * Success: 201 { created: number, dorms: Dorm[] }
 * Errors:  400 — validation (message + `issues` with paths like "dorms.1.dormCode")
 *          409 — `rowErrors: { index, field, message }[]` for dormCodes that already exist
 */
import { NextRequest, NextResponse } from "next/server";
import { tenantDb } from "@/lib/db";
import { requireTenantContext } from "@/lib/auth";
import { UserRole } from "@prisma/client";
import { withErrorHandler, parseJsonBody } from "@/lib/api-handler";
import { bulkDormsSchema } from "@/lib/validators";

export const POST = withErrorHandler(async (request: NextRequest) => {
  const { ctx, error } = await requireTenantContext([UserRole.admin]);
  if (error) return error;

  const db = tenantDb(ctx.schoolId);
  const { dorms } = await parseJsonBody(request, bulkDormsSchema);

  const existing = await db.dorm.findMany({
    where: { dormCode: { in: dorms.map((d) => d.dormCode) } },
    select: { dormCode: true },
  });

  if (existing.length > 0) {
    const taken = new Set(existing.map((d) => d.dormCode));
    const rowErrors = dorms
      .map((d, index) => ({
        index,
        field: "dormCode",
        message: `Dorm code "${d.dormCode}" already exists`,
        taken: taken.has(d.dormCode),
      }))
      .filter((e) => e.taken)
      .map(({ index, field, message }) => ({ index, field, message }));

    return NextResponse.json(
      { error: "Some dorm codes already exist; nothing was saved", rowErrors },
      { status: 409 }
    );
  }

  const results = await db.$transaction([
    ...dorms.map((d) =>
      db.dorm.create({
        data: {
          schoolId: ctx.schoolId,
          dormCode: d.dormCode,
          dName: d.dName,
          capacity: d.capacity,
          patron: d.patron,
        },
      })
    ),
    db.auditLog.create({
      data: {
        schoolId: ctx.schoolId,
        userId: ctx.email,
        action: "bulk_create_dorms",
        targetTable: "Dorms",
        rowCount: dorms.length,
        details: { dormCodes: dorms.map((d) => d.dormCode) },
      },
    }),
  ]);

  const created = results.slice(0, dorms.length);
  return NextResponse.json({ created: created.length, dorms: created }, { status: 201 });
});

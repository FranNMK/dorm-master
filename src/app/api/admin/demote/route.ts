/**
 * POST /api/admin/demote
 *
 * Bulk-reverses C_Class for a filtered cohort of active students.
 * Demotion map:
 *   F4 → F3
 *   F3 → (already minimum — rejects)
 *   G12 → G11
 *   G11 → G10
 *   G10 → (already minimum — rejects)
 *
 * Body: { class, stream?, yearId?, stAdmNo?: string[] }
 * Writes an AuditLog row in the same transaction.
 */
import { NextRequest, NextResponse } from "next/server";
import { tenantDb } from "@/lib/db";
import { requireTenantContext } from "@/lib/auth";
import { UserRole } from "@prisma/client";
import { withErrorHandler, parseJsonBody } from "@/lib/api-handler";
import { demoteSchema } from "@/lib/validators";

const PREV_CLASS: Record<string, string | null> = {
  F4: "F3",
  F3: null, // cannot demote further
  G12: "G11",
  G11: "G10",
  G10: null, // cannot demote further
};

export const POST = withErrorHandler(async (request: NextRequest) => {
  const { ctx, error } = await requireTenantContext([UserRole.admin]);
  if (error) return error;

  const db = tenantDb(ctx.schoolId);

  const { class: cClass, stream, yearId, stAdmNo } = await parseJsonBody(
    request,
    demoteSchema
  );

  const prevClass = PREV_CLASS[cClass];
  if (prevClass === null) {
    return NextResponse.json(
      { error: `${cClass} is already the minimum class. Cannot demote further.` },
      { status: 400 },
    );
  }

  const where = {
    status: "active" as const,
    cClass,
    ...(stream && { stream }),
    ...(yearId && { yearId: Number(yearId) }),
    ...(stAdmNo?.length && { stAdmNo: { in: stAdmNo as string[] } }),
  };

  // Batch form to avoid P2028 on TiDB Serverless
  const [updated] = await db.$transaction([
    db.student.updateMany({ where, data: { cClass: prevClass } }),
    db.auditLog.create({
      data: {
        schoolId: ctx.schoolId,
        userId: ctx.email,
        action: "demote",
        targetTable: "Students",
        rowCount: 0, // actual count in updated; can't reference across batch ops
        details: { from: cClass, to: prevClass, stream, yearId },
      },
    }),
  ]);

  return NextResponse.json({ demoted: updated.count, from: cClass, to: prevClass });
});

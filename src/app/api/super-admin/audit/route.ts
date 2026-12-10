/**
 * GET /api/super-admin/audit — paginated cross-school audit log
 */
import { NextRequest, NextResponse } from "next/server";
import { requireSuperAdmin } from "@/lib/auth";
import { unsafeDb } from "@/lib/db";
import { withErrorHandler } from "@/lib/api-handler";

export const GET = withErrorHandler(async (request: NextRequest) => {
  const { error } = await requireSuperAdmin(request);
  if (error) return error;

  const sp = request.nextUrl.searchParams;
  const page = Math.max(1, parseInt(sp.get("page") ?? "1"));
  const limit = Math.min(100, Math.max(1, parseInt(sp.get("limit") ?? "50")));
  const schoolIdParam = sp.get("schoolId");
  const schoolId = schoolIdParam ? parseInt(schoolIdParam, 10) : undefined;

  const where = schoolId && !isNaN(schoolId) ? { schoolId } : {};

  const [data, total] = await Promise.all([
    unsafeDb.auditLog.findMany({
      where,
      include: { school: { select: { name: true } } },
      orderBy: { timestamp: "desc" },
      skip: (page - 1) * limit,
      take: limit,
    }),
    unsafeDb.auditLog.count({ where }),
  ]);

  return NextResponse.json({ data, total, page, limit });
});

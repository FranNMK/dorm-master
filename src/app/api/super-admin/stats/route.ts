/**
 * GET /api/super-admin/stats — platform-wide KPIs
 */
import { NextRequest, NextResponse } from "next/server";
import { requireSuperAdmin } from "@/lib/auth";
import { unsafeDb } from "@/lib/db";
import { withErrorHandler } from "@/lib/api-handler";

export const GET = withErrorHandler(async (request: NextRequest) => {
  const { error } = await requireSuperAdmin(request);
  if (error) return error;

  const [
    totalSchools,
    activeSchools,
    suspendedSchools,
    totalStudents,
    totalUsers,
    totalSubscriptions,
    recentActivity,
  ] = await Promise.all([
    unsafeDb.school.count(),
    unsafeDb.school.count({ where: { status: "active" } }),
    unsafeDb.school.count({ where: { status: "suspended" } }),
    unsafeDb.student.count({ where: { status: "active" } }),
    unsafeDb.user.count(),
    unsafeDb.subscription.count({ where: { status: { in: ["active", "trial"] } } }),
    unsafeDb.auditLog.findMany({
      take: 10,
      orderBy: { timestamp: "desc" },
      include: { school: { select: { name: true } } },
    }),
  ]);

  return NextResponse.json({
    totalSchools,
    activeSchools,
    suspendedSchools,
    totalStudents,
    totalUsers,
    totalSubscriptions,
    recentActivity,
  });
});

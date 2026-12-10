/**
 * GET /api/super-admin/activity — latest 20 audit log entries across all schools
 */
import { NextRequest, NextResponse } from "next/server";
import { requireSuperAdmin } from "@/lib/auth";
import { unsafeDb } from "@/lib/db";
import { withErrorHandler } from "@/lib/api-handler";

export const GET = withErrorHandler(async (request: NextRequest) => {
  const { error } = await requireSuperAdmin(request);
  if (error) return error;

  const activity = await unsafeDb.auditLog.findMany({
    take: 20,
    orderBy: { timestamp: "desc" },
    include: { school: { select: { name: true } } },
  });

  return NextResponse.json(activity);
});

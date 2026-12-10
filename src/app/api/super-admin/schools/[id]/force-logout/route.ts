/**
 * POST /api/super-admin/schools/[id]/force-logout — set forceLogoutAt to now
 */
import { NextRequest, NextResponse } from "next/server";
import { requireSuperAdmin, clearForceLogoutCache } from "@/lib/auth";
import { unsafeDb } from "@/lib/db";
import { withErrorHandler } from "@/lib/api-handler";

type RouteContext = { params: Promise<{ id: string }> };

export const POST = withErrorHandler(async (request: NextRequest, context: RouteContext) => {
  const { error } = await requireSuperAdmin(request);
  if (error) return error;

  const { id: idParam } = await context.params;
  const id = parseInt(idParam, 10);
  if (isNaN(id)) {
    return NextResponse.json({ error: "Invalid school id" }, { status: 400 });
  }

  const existing = await unsafeDb.school.findUnique({ where: { id }, select: { id: true } });
  if (!existing) {
    return NextResponse.json({ error: "School not found" }, { status: 404 });
  }

  const forceLogoutAt = new Date();
  await unsafeDb.school.update({ where: { id }, data: { forceLogoutAt } });
  clearForceLogoutCache(id);

  return NextResponse.json({ ok: true, forceLogoutAt });
});

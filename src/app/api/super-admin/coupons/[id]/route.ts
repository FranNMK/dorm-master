/**
 * PATCH /api/super-admin/coupons/[id] — update a coupon
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireSuperAdmin } from "@/lib/auth";
import { unsafeDb } from "@/lib/db";
import { withErrorHandler, parseJsonBody } from "@/lib/api-handler";

const patchCouponSchema = z.object({
  description: z.string().trim().optional(),
  expiresAt: z.string().datetime().nullable().optional(),
  maxRedemptions: z.number().int().nullable().optional(),
  isActive: z.boolean().optional(),
});

type RouteContext = { params: Promise<{ id: string }> };

export const PATCH = withErrorHandler(async (request: NextRequest, context: RouteContext) => {
  const { error } = await requireSuperAdmin(request);
  if (error) return error;

  const { id: idParam } = await context.params;
  const id = parseInt(idParam, 10);
  if (isNaN(id)) {
    return NextResponse.json({ error: "Invalid coupon id" }, { status: 400 });
  }

  const existing = await unsafeDb.coupon.findUnique({ where: { id }, select: { id: true } });
  if (!existing) {
    return NextResponse.json({ error: "Coupon not found" }, { status: 404 });
  }

  const body = await parseJsonBody(request, patchCouponSchema);

  const updateData: Record<string, unknown> = {};
  if (body.description !== undefined) updateData.description = body.description;
  if (body.expiresAt !== undefined) updateData.expiresAt = body.expiresAt ? new Date(body.expiresAt) : null;
  if (body.maxRedemptions !== undefined) updateData.maxRedemptions = body.maxRedemptions;
  if (body.isActive !== undefined) updateData.isActive = body.isActive;

  const coupon = await unsafeDb.coupon.update({
    where: { id },
    data: updateData,
  });

  return NextResponse.json(coupon);
});

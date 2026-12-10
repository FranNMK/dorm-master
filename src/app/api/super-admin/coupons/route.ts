/**
 * GET  /api/super-admin/coupons — list all coupons
 * POST /api/super-admin/coupons — create a coupon
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireSuperAdmin } from "@/lib/auth";
import { unsafeDb } from "@/lib/db";
import { withErrorHandler, parseJsonBody } from "@/lib/api-handler";

const createCouponSchema = z.object({
  code: z
    .string()
    .trim()
    .min(3)
    .max(50)
    .transform((v) => v.toUpperCase()),
  type: z.enum(["percent_off", "fixed_off", "free_trial"]),
  value: z.number().positive(),
  description: z.string().trim().optional(),
  expiresAt: z.string().datetime().nullable().optional(),
  maxRedemptions: z.number().int().nullable().optional(),
  moduleKey: z.enum(["dorm_management", "duty_roster"]).nullable().optional(),
});

export const GET = withErrorHandler(async (request: NextRequest) => {
  const { error } = await requireSuperAdmin(request);
  if (error) return error;

  const coupons = await unsafeDb.coupon.findMany({
    orderBy: { createdAt: "desc" },
    include: { _count: { select: { redemptions: true } } },
  });

  return NextResponse.json(coupons);
});

export const POST = withErrorHandler(async (request: NextRequest) => {
  const { session, error } = await requireSuperAdmin(request);
  if (error) return error;

  const body = await parseJsonBody(request, createCouponSchema);

  const existing = await unsafeDb.coupon.findUnique({ where: { code: body.code } });
  if (existing) {
    return NextResponse.json({ error: "A coupon with this code already exists" }, { status: 409 });
  }

  const coupon = await unsafeDb.coupon.create({
    data: {
      code: body.code,
      type: body.type,
      value: body.value,
      description: body.description ?? null,
      expiresAt: body.expiresAt ? new Date(body.expiresAt) : null,
      maxRedemptions: body.maxRedemptions ?? null,
      moduleKey: body.moduleKey ?? null,
      createdBy: session.userId,
    },
  });

  return NextResponse.json(coupon, { status: 201 });
});

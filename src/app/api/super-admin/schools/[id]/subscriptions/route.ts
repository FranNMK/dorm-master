/**
 * GET  /api/super-admin/schools/[id]/subscriptions — list subscriptions for school
 * POST /api/super-admin/schools/[id]/subscriptions — manually grant/extend a subscription
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireSuperAdmin } from "@/lib/auth";
import { unsafeDb } from "@/lib/db";
import { withErrorHandler, parseJsonBody } from "@/lib/api-handler";

const createSubscriptionSchema = z.object({
  moduleKey: z.enum(["dorm_management", "duty_roster"]),
  tierKey: z.enum(["sprout", "growth", "academy", "campus", "enterprise"]),
  status: z.enum(["active", "trial"]),
  startsAt: z.string().datetime().optional(),
  expiresAt: z.string().datetime().nullable().optional(),
});

type RouteContext = { params: Promise<{ id: string }> };

export const GET = withErrorHandler(async (request: NextRequest, context: RouteContext) => {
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

  const subscriptions = await unsafeDb.subscription.findMany({
    where: { schoolId: id },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json(subscriptions);
});

export const POST = withErrorHandler(async (request: NextRequest, context: RouteContext) => {
  const { error } = await requireSuperAdmin(request);
  if (error) return error;

  const { id: idParam } = await context.params;
  const id = parseInt(idParam, 10);
  if (isNaN(id)) {
    return NextResponse.json({ error: "Invalid school id" }, { status: 400 });
  }

  const existing = await unsafeDb.school.findUnique({
    where: { id },
    select: { id: true, enabledModules: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "School not found" }, { status: 404 });
  }

  const body = await parseJsonBody(request, createSubscriptionSchema);

  const subscription = await unsafeDb.$transaction(async (tx) => {
    const sub = await tx.subscription.create({
      data: {
        schoolId: id,
        moduleKey: body.moduleKey,
        tierKey: body.tierKey,
        status: body.status,
        startsAt: body.startsAt ? new Date(body.startsAt) : new Date(),
        expiresAt: body.expiresAt ? new Date(body.expiresAt) : null,
      },
    });

    // Add moduleKey to enabledModules if not already present
    const currentModules = Array.isArray(existing.enabledModules)
      ? (existing.enabledModules as string[])
      : [];
    if (!currentModules.includes(body.moduleKey)) {
      await tx.school.update({
        where: { id },
        data: { enabledModules: [...currentModules, body.moduleKey] },
      });
    }

    return sub;
  });

  return NextResponse.json(subscription, { status: 201 });
});

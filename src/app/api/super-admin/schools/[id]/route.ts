/**
 * GET   /api/super-admin/schools/[id] — school detail with onboarding checklist
 * PATCH /api/super-admin/schools/[id] — update school fields
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireSuperAdmin } from "@/lib/auth";
import { unsafeDb } from "@/lib/db";
import { withErrorHandler, parseJsonBody } from "@/lib/api-handler";

const patchSchoolSchema = z.object({
  status: z.enum(["active", "suspended"]).optional(),
  studentQuota: z.number().int().min(1).optional(),
  enabledModules: z.array(z.string()).optional(),
  name: z.string().trim().min(2).max(150).optional(),
  motto: z.string().trim().max(255).nullable().optional(),
  address: z.string().trim().max(255).nullable().optional(),
  phone: z.string().trim().max(50).nullable().optional(),
  email: z
    .union([z.string().trim().email().max(255), z.literal(""), z.null()])
    .optional(),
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

  const school = await unsafeDb.school.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      slug: true,
      code: true,
      motto: true,
      address: true,
      phone: true,
      email: true,
      status: true,
      studentQuota: true,
      enabledModules: true,
      forceLogoutAt: true,
      createdAt: true,
      updatedAt: true,
      _count: {
        select: { students: true, users: true, dorms: true, beds: true, subscriptions: true },
      },
      subscriptions: {
        select: { id: true, moduleKey: true, tierKey: true, status: true, startsAt: true, expiresAt: true },
      },
    },
  });

  if (!school) {
    return NextResponse.json({ error: "School not found" }, { status: 404 });
  }

  const [hasAcademicYear, hasDorms, hasBeds, hasStudents, hasUsers] = await Promise.all([
    unsafeDb.academicYear.count({ where: { schoolId: id } }).then((n) => n > 0),
    unsafeDb.dorm.count({ where: { schoolId: id } }).then((n) => n > 0),
    unsafeDb.bed.count({ where: { schoolId: id } }).then((n) => n > 0),
    unsafeDb.student.count({ where: { schoolId: id } }).then((n) => n > 0),
    unsafeDb.user.count({ where: { schoolId: id } }).then((n) => n > 0),
  ]);

  return NextResponse.json({
    ...school,
    onboarding: { hasAcademicYear, hasDorms, hasBeds, hasStudents, hasUsers },
  });
});

export const PATCH = withErrorHandler(async (request: NextRequest, context: RouteContext) => {
  const { session, error } = await requireSuperAdmin(request);
  if (error) return error;

  const { id: idParam } = await context.params;
  const id = parseInt(idParam, 10);
  if (isNaN(id)) {
    return NextResponse.json({ error: "Invalid school id" }, { status: 400 });
  }

  const existing = await unsafeDb.school.findUnique({ where: { id }, select: { id: true, status: true } });
  if (!existing) {
    return NextResponse.json({ error: "School not found" }, { status: 404 });
  }

  const body = await parseJsonBody(request, patchSchoolSchema);

  const updateData: Record<string, unknown> = {};
  if (body.name !== undefined) updateData.name = body.name;
  if (body.motto !== undefined) updateData.motto = body.motto;
  if (body.address !== undefined) updateData.address = body.address;
  if (body.phone !== undefined) updateData.phone = body.phone;
  if (body.email !== undefined) updateData.email = body.email || null;
  if (body.studentQuota !== undefined) updateData.studentQuota = body.studentQuota;
  if (body.enabledModules !== undefined) updateData.enabledModules = body.enabledModules;
  if (body.status !== undefined) {
    updateData.status = body.status;
    if (body.status === "suspended") {
      updateData.forceLogoutAt = new Date();
    } else if (body.status === "active") {
      updateData.forceLogoutAt = null;
    }
  }

  const updated = await unsafeDb.$transaction(async (tx) => {
    const school = await tx.school.update({
      where: { id },
      data: updateData,
    });

    await tx.auditLog.create({
      data: {
        schoolId: id,
        userId: session.email,
        action: "school_update",
        targetTable: "Schools",
        rowCount: 1,
        details: updateData as object,
      },
    });

    return school;
  });

  return NextResponse.json(updated);
});

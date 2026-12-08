/**
 * GET   /api/admin/school  — fetch the current school's profile
 * PATCH /api/admin/school  — update name, address, phone, email, motto (admin only)
 *
 * `slug`, `code`, and `status` are never editable via this endpoint.
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { UserRole } from "@prisma/client";
import { tenantDb } from "@/lib/db";
import { requireTenantContext } from "@/lib/auth";
import { withErrorHandler, parseJsonBody } from "@/lib/api-handler";

const updateSchoolSchema = z.object({
  name: z.string().trim().min(2, "School name must be at least 2 characters").max(150),
  motto: z.string().trim().max(255).nullable().optional(),
  address: z.string().trim().max(255).nullable().optional(),
  phone: z.string().trim().max(50).nullable().optional(),
  email: z
    .union([z.string().trim().email("Invalid email address").max(255), z.literal(""), z.null()])
    .optional(),
});

const SCHOOL_SELECT = {
  id: true,
  name: true,
  slug: true,
  code: true,
  motto: true,
  address: true,
  phone: true,
  email: true,
  status: true,
} as const;

export const GET = withErrorHandler(async () => {
  const { ctx, error } = await requireTenantContext([
    UserRole.admin,
    UserRole.dorm_master,
  ]);
  if (error) return error;

  const db = tenantDb(ctx.schoolId);
  const school = await db.school.findUnique({
    where: { id: ctx.schoolId },
    select: SCHOOL_SELECT,
  });

  if (!school) {
    return NextResponse.json({ error: "School not found" }, { status: 404 });
  }

  return NextResponse.json(school);
});

export const PATCH = withErrorHandler(async (request: NextRequest) => {
  const { ctx, error } = await requireTenantContext([UserRole.admin]);
  if (error) return error;

  const data = await parseJsonBody(request, updateSchoolSchema);
  const db = tenantDb(ctx.schoolId);

  const updated = await db.$transaction(async (tx) => {
    const school = await tx.school.update({
      where: { id: ctx.schoolId },
      data: {
        name: data.name,
        ...(data.motto !== undefined && { motto: data.motto || null }),
        ...(data.address !== undefined && { address: data.address || null }),
        ...(data.phone !== undefined && { phone: data.phone || null }),
        ...(data.email !== undefined && { email: data.email || null }),
      },
      select: SCHOOL_SELECT,
    });

    await tx.auditLog.create({
      data: {
        schoolId: ctx.schoolId,
        userId: ctx.email,
        action: "school_profile_update",
        targetTable: "Schools",
        rowCount: 1,
        details: {
          name: school.name,
          motto: school.motto,
          address: school.address,
          phone: school.phone,
          email: school.email,
        },
      },
    });

    return school;
  });

  return NextResponse.json(updated);
});

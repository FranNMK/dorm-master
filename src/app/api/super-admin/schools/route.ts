/**
 * GET  /api/super-admin/schools — list all schools with counts
 * POST /api/super-admin/schools — create a new school + first admin user
 */
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import bcrypt from "bcryptjs";
import { requireSuperAdmin } from "@/lib/auth";
import { unsafeDb } from "@/lib/db";
import { withErrorHandler, parseJsonBody } from "@/lib/api-handler";

const createSchoolSchema = z.object({
  name: z.string().trim().min(2).max(150),
  slug: z
    .string()
    .trim()
    .min(2)
    .max(100)
    .regex(/^[a-z0-9-]+$/, "Slug must contain only lowercase letters, numbers, and hyphens"),
  code: z
    .string()
    .trim()
    .min(2)
    .max(20)
    .transform((v) => v.toUpperCase()),
  motto: z.string().trim().max(255).optional(),
  adminEmail: z.string().email(),
  adminName: z.string().trim().min(2).max(100),
  adminPassword: z.string().min(8),
  studentQuota: z.number().int().optional().default(150),
  enabledModules: z.array(z.string()).optional().default(["dorm_management"]),
});

export const GET = withErrorHandler(async (request: NextRequest) => {
  const { error } = await requireSuperAdmin(request);
  if (error) return error;

  const schools = await unsafeDb.school.findMany({
    select: {
      id: true,
      name: true,
      slug: true,
      code: true,
      status: true,
      studentQuota: true,
      enabledModules: true,
      createdAt: true,
      _count: {
        select: { students: true, users: true, subscriptions: true },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json(schools);
});

export const POST = withErrorHandler(async (request: NextRequest) => {
  const { session, error } = await requireSuperAdmin(request);
  if (error) return error;

  const body = await parseJsonBody(request, createSchoolSchema);

  // Check slug uniqueness
  const existingSlug = await unsafeDb.school.findUnique({ where: { slug: body.slug } });
  if (existingSlug) {
    return NextResponse.json({ error: "A school with this slug already exists" }, { status: 409 });
  }

  // Check code uniqueness
  const existingCode = await unsafeDb.school.findUnique({ where: { code: body.code } });
  if (existingCode) {
    return NextResponse.json({ error: "A school with this code already exists" }, { status: 409 });
  }

  // Check adminEmail uniqueness
  const normalizedEmail = body.adminEmail.toLowerCase();
  const existingUser = await unsafeDb.user.findUnique({ where: { email: normalizedEmail } });
  if (existingUser) {
    return NextResponse.json({ error: "A user with this email already exists" }, { status: 409 });
  }

  const passwordHash = await bcrypt.hash(body.adminPassword, 12);

  const result = await unsafeDb.$transaction(async (tx) => {
    const school = await tx.school.create({
      data: {
        name: body.name,
        slug: body.slug,
        code: body.code,
        motto: body.motto ?? null,
        studentQuota: body.studentQuota,
        enabledModules: body.enabledModules,
      },
    });

    const admin = await tx.user.create({
      data: {
        schoolId: school.id,
        email: normalizedEmail,
        name: body.adminName,
        passwordHash,
        role: "admin",
        dormScope: Prisma.JsonNull,
      },
      select: { id: true, email: true, name: true, role: true },
    });

    await tx.auditLog.create({
      data: {
        schoolId: school.id,
        userId: session.email,
        action: "school_create",
        targetTable: "Schools",
        rowCount: 1,
      },
    });

    return { school, admin };
  });

  return NextResponse.json(result, { status: 201 });
});

/**
 * GET  /api/admin/users  — list all users (admin only)
 * POST /api/admin/users  — create a new user account (admin only)
 */
import { NextRequest, NextResponse } from "next/server";
import { tenantDb } from "@/lib/db";
import { requireTenantContext } from "@/lib/auth";
import { Prisma, UserRole } from "@prisma/client";
import bcrypt from "bcryptjs";
import { withErrorHandler, parseJsonBody } from "@/lib/api-handler";
import { createUserSchema } from "@/lib/validators";

export const GET = withErrorHandler(async (request: NextRequest) => {
  const { ctx, error } = await requireTenantContext([UserRole.admin]);
  if (error) return error;

  const db = tenantDb(ctx.schoolId);
  const sp = request.nextUrl.searchParams;
  const page = Math.max(1, parseInt(sp.get("page") ?? "1"));
  const limit = Math.min(100, parseInt(sp.get("limit") ?? "50"));
  const skip = (page - 1) * limit;

  const [users, total] = await Promise.all([
    db.user.findMany({
      select: { id: true, email: true, name: true, role: true, dormScope: true, createdAt: true },
      orderBy: [{ role: "asc" }, { name: "asc" }],
      skip,
      take: limit,
    }),
    db.user.count(),
  ]);

  return NextResponse.json({ users, total, page, limit });
});

export const POST = withErrorHandler(async (request: NextRequest) => {
  const { ctx, error } = await requireTenantContext([UserRole.admin]);
  if (error) return error;

  const db = tenantDb(ctx.schoolId);
  const { email, name, password, role, dormScope } = await parseJsonBody(
    request,
    createUserSchema
  );
  const normalizedEmail = email.toLowerCase();

  const existing = await db.user.findUnique({ where: { email: normalizedEmail } });
  if (existing) {
    return NextResponse.json({ error: "A user with this email already exists" }, { status: 409 });
  }

  const passwordHash = await bcrypt.hash(password, 12);

  const user = await db.$transaction(async (tx) => {
    const newUser = await tx.user.create({
      data: {
        schoolId: ctx.schoolId,
        email: normalizedEmail,
        name,
        passwordHash,
        role,
        dormScope: dormScope ?? Prisma.JsonNull,
      },
      select: { id: true, email: true, name: true, role: true, dormScope: true, createdAt: true },
    });

    await tx.auditLog.create({
      data: {
        schoolId: ctx.schoolId,
        userId: ctx.email,
        action: "user_create",
        targetTable: "Users",
        rowCount: 1,
        details: { targetEmail: newUser.email, role },
      },
    });

    return newUser;
  });

  return NextResponse.json(user, { status: 201 });
});

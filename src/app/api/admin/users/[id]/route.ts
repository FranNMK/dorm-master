/**
 * GET   /api/admin/users/[id]  — get a single user
 * PATCH /api/admin/users/[id]  — update role, dormScope, or name (admin only)
 */
import { NextRequest, NextResponse } from "next/server";
import { tenantDb } from "@/lib/db";
import { requireTenantContext } from "@/lib/auth";
import { Prisma, UserRole } from "@prisma/client";
import { withErrorHandler, parseJsonBody } from "@/lib/api-handler";
import { updateUserSchema } from "@/lib/validators";

interface Params { params: { id: string } }

export const GET = withErrorHandler(async (_req: NextRequest, { params }: Params) => {
  const { ctx, error } = await requireTenantContext([UserRole.admin]);
  if (error) return error;

  const db = tenantDb(ctx.schoolId);
  const user = await db.user.findUnique({
    where: { id: Number(params.id) },
    select: { id: true, email: true, name: true, role: true, dormScope: true, createdAt: true },
  });

  if (!user) return NextResponse.json({ error: "User not found" }, { status: 404 });
  return NextResponse.json(user);
});

export const PATCH = withErrorHandler(async (request: NextRequest, { params }: Params) => {
  const { ctx, error } = await requireTenantContext([UserRole.admin]);
  if (error) return error;

  const db = tenantDb(ctx.schoolId);
  const user = await db.user.findUnique({ where: { id: Number(params.id) } });
  if (!user) return NextResponse.json({ error: "User not found" }, { status: 404 });

  const { role, dormScope, name } = await parseJsonBody(request, updateUserSchema);

  const updated = await db.$transaction(async (tx) => {
    const u = await tx.user.update({
      where: { id: Number(params.id) },
      data: {
        ...(role !== undefined && { role }),
        ...(dormScope !== undefined && { dormScope: dormScope ?? Prisma.JsonNull }),
        ...(name !== undefined && { name }),
      },
      select: { id: true, email: true, name: true, role: true, dormScope: true },
    });

    await tx.auditLog.create({
      data: {
        schoolId: ctx.schoolId,
        userId: ctx.email,
        action: "role_change",
        targetTable: "Users",
        rowCount: 1,
        details: {
          targetEmail: user.email,
          oldRole: user.role,
          newRole: role ?? user.role,
          dormScope,
        },
      },
    });

    return u;
  });

  return NextResponse.json(updated);
});

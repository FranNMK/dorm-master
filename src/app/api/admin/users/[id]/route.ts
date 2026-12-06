/**
 * GET   /api/admin/users/[id]  — get a single user
 * PATCH /api/admin/users/[id]  — update role, dormScope, or name (admin only)
 */
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRole, getSessionUser } from "@/lib/auth";
import { Prisma, UserRole } from "@prisma/client";
import { withErrorHandler, parseJsonBody } from "@/lib/api-handler";
import { updateUserSchema } from "@/lib/validators";

interface Params { params: { id: string } }

export const GET = withErrorHandler(async (_req: NextRequest, { params }: Params) => {
  const denied = await requireRole([UserRole.admin]);
  if (denied) return denied;

  const user = await prisma.user.findUnique({
    where: { id: Number(params.id) },
    select: { id: true, email: true, name: true, role: true, dormScope: true, createdAt: true },
  });

  if (!user) return NextResponse.json({ error: "User not found" }, { status: 404 });
  return NextResponse.json(user);
});

export const PATCH = withErrorHandler(async (request: NextRequest, { params }: Params) => {
  const denied = await requireRole([UserRole.admin]);
  if (denied) return denied;

  const user = await prisma.user.findUnique({ where: { id: Number(params.id) } });
  if (!user) return NextResponse.json({ error: "User not found" }, { status: 404 });

  const { role, dormScope, name } = await parseJsonBody(request, updateUserSchema);

  const actor = await getSessionUser();

  const updated = await prisma.$transaction(async (tx) => {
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
        userId: actor?.email ?? "unknown",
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

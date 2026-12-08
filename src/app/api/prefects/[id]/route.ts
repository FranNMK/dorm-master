/**
 * GET   /api/prefects/[id]  — fetch a single prefect record
 * PATCH /api/prefects/[id]  — deactivate (remove) a prefect assignment
 */
import { NextRequest, NextResponse } from "next/server";
import { tenantDb } from "@/lib/db";
import { requireTenantContext } from "@/lib/auth";
import { UserRole } from "@prisma/client";
import { logger } from "@/lib/logger";

interface Params { params: { id: string } }

export async function GET(_req: NextRequest, { params }: Params) {
  const { ctx, error } = await requireTenantContext([UserRole.admin, UserRole.dorm_master]);
  if (error) return error;

  const db = tenantDb(ctx.schoolId);
  const record = await db.prefect.findUnique({
    where: { id: Number(params.id) },
    include: {
      student: { select: { stAdmNo: true, stName: true, cClass: true, stream: true } },
      academicYear: { select: { label: true } },
    },
  });

  if (!record) {
    return NextResponse.json({ error: "Record not found" }, { status: 404 });
  }

  return NextResponse.json(record);
}

export async function PATCH(_req: NextRequest, { params }: Params) {
  const { ctx, error } = await requireTenantContext([UserRole.admin, UserRole.dorm_master]);
  if (error) return error;

  const db = tenantDb(ctx.schoolId);
  const record = await db.prefect.findUnique({
    where: { id: Number(params.id) },
  });

  if (!record) {
    return NextResponse.json({ error: "Record not found" }, { status: 404 });
  }

  const updated = await db.prefect.update({
    where: { id: Number(params.id) },
    data: { isActive: false },
    include: {
      student: { select: { stAdmNo: true, stName: true } },
      academicYear: { select: { label: true } },
    },
  });

  logger.info("prefect_deactivated", { id: updated.id, stAdmNo: updated.stAdmNo, roleName: updated.roleName });
  return NextResponse.json(updated);
}

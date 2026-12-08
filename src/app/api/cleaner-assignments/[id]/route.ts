/**
 * GET   /api/cleaner-assignments/[id]  — fetch a single assignment
 * PATCH /api/cleaner-assignments/[id]  — deactivate (remove) an assignment
 */
import { NextRequest, NextResponse } from "next/server";
import { tenantDb } from "@/lib/db";
import { requireTenantContext } from "@/lib/auth";
import { UserRole } from "@prisma/client";

interface Params { params: { id: string } }

export async function GET(_req: NextRequest, { params }: Params) {
  const { ctx, error } = await requireTenantContext([UserRole.admin, UserRole.dorm_master]);
  if (error) return error;

  const db = tenantDb(ctx.schoolId);
  const record = await db.cleanerAssignment.findUnique({
    where: { id: Number(params.id) },
    include: {
      student: { select: { stAdmNo: true, stName: true, cClass: true, stream: true } },
      group: {
        include: {
          area: { select: { name: true } },
          supervisor: { select: { stAdmNo: true, stName: true } },
        },
      },
      academicYear: { select: { label: true } },
    },
  });

  if (!record) return NextResponse.json({ error: "Record not found" }, { status: 404 });

  return NextResponse.json(record);
}

export async function PATCH(_req: NextRequest, { params }: Params) {
  const { ctx, error } = await requireTenantContext([UserRole.admin, UserRole.dorm_master]);
  if (error) return error;

  const db = tenantDb(ctx.schoolId);
  const record = await db.cleanerAssignment.findUnique({
    where: { id: Number(params.id) },
  });

  if (!record) return NextResponse.json({ error: "Record not found" }, { status: 404 });

  const updated = await db.cleanerAssignment.update({
    where: { id: Number(params.id) },
    data: { isActive: false },
    include: {
      student: { select: { stAdmNo: true, stName: true } },
      group: { include: { area: { select: { name: true } } } },
    },
  });

  return NextResponse.json(updated);
}

/**
 * PATCH /api/secretaries/[id]  — deactivate (remove) a secretary assignment
 * GET   /api/secretaries/[id]  — fetch a single record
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
  const record = await db.dormSecretary.findUnique({
    where: { id: Number(params.id) },
    include: {
      student: { select: { stAdmNo: true, stName: true, cClass: true, stream: true } },
      dorm: { select: { dName: true } },
      academicYear: { select: { label: true } },
    },
  });

  if (!record) {
    return NextResponse.json({ error: "Record not found" }, { status: 404 });
  }

  const scope = ctx.dormScope;
  if (scope !== null && !scope.includes(record.dormCode)) {
    return NextResponse.json(
      { error: `Forbidden — dorm "${record.dormCode}" is outside your assigned dorm scope` },
      { status: 403 }
    );
  }

  return NextResponse.json(record);
}

export async function PATCH(request: NextRequest, { params }: Params) {
  const { ctx, error } = await requireTenantContext([UserRole.admin, UserRole.dorm_master]);
  if (error) return error;

  const db = tenantDb(ctx.schoolId);
  const record = await db.dormSecretary.findUnique({
    where: { id: Number(params.id) },
  });

  if (!record) {
    return NextResponse.json({ error: "Record not found" }, { status: 404 });
  }

  const scope = ctx.dormScope;
  if (scope !== null && !scope.includes(record.dormCode)) {
    return NextResponse.json(
      { error: `Forbidden — dorm "${record.dormCode}" is outside your assigned dorm scope` },
      { status: 403 }
    );
  }

  const updated = await db.dormSecretary.update({
    where: { id: Number(params.id) },
    data: { isActive: false },
    include: {
      student: { select: { stAdmNo: true, stName: true } },
      dorm: { select: { dName: true } },
    },
  });

  return NextResponse.json(updated);
}

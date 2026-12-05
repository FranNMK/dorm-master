/**
 * GET   /api/cleaner-assignments/[id]  — fetch a single assignment
 * PATCH /api/cleaner-assignments/[id]  — deactivate (remove) an assignment
 */
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { UserRole } from "@prisma/client";

interface Params { params: { id: string } }

export async function GET(_req: NextRequest, { params }: Params) {
  const denied = await requireRole([UserRole.admin, UserRole.dorm_master]);
  if (denied) return denied;

  const record = await prisma.cleanerAssignment.findUnique({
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
  const denied = await requireRole([UserRole.admin, UserRole.dorm_master]);
  if (denied) return denied;

  const record = await prisma.cleanerAssignment.findUnique({
    where: { id: Number(params.id) },
  });

  if (!record) return NextResponse.json({ error: "Record not found" }, { status: 404 });

  const updated = await prisma.cleanerAssignment.update({
    where: { id: Number(params.id) },
    data: { isActive: false },
    include: {
      student: { select: { stAdmNo: true, stName: true } },
      group: { include: { area: { select: { name: true } } } },
    },
  });

  return NextResponse.json(updated);
}

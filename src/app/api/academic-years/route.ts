/**
 * GET  /api/academic-years  — list all academic years (includes _count.students)
 * POST /api/academic-years  — create a new academic year (admin only)
 */
import { NextRequest, NextResponse } from "next/server";
import { tenantDb } from "@/lib/db";
import { requireTenantContext } from "@/lib/auth";
import { UserRole } from "@prisma/client";

export async function GET() {
  const { ctx, error } = await requireTenantContext([UserRole.admin, UserRole.dorm_master]);
  if (error) return error;

  const db = tenantDb(ctx.schoolId);
  const years = await db.academicYear.findMany({
    orderBy: { yearId: "desc" },
    include: {
      _count: {
        select: {
          students: true,
          bedsAssignments: true,
          dormSecretaries: true,
          cleanerAssignments: true,
        },
      },
    },
  });

  return NextResponse.json(years);
}

export async function POST(request: NextRequest) {
  const { ctx, error } = await requireTenantContext([UserRole.admin]);
  if (error) return error;

  const db = tenantDb(ctx.schoolId);
  const body = await request.json();
  const { label, isCurrent } = body;

  if (!label?.trim()) {
    return NextResponse.json({ error: "label is required (e.g. 2024/2025)" }, { status: 400 });
  }

  // If marking as current, un-mark any existing current year first
  if (isCurrent) {
    await db.academicYear.updateMany({
      where: { isCurrent: true },
      data: { isCurrent: false },
    });
  }

  const year = await db.academicYear.create({
    data: { label: label.trim(), isCurrent: !!isCurrent, schoolId: ctx.schoolId },
  });

  return NextResponse.json(year, { status: 201 });
}

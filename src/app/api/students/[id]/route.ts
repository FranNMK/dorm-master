/**
 * GET   /api/students/[id]  — fetch a single student by stAdmNo
 * PATCH /api/students/[id]  — update a student record
 *
 * Note: "id" here is the stAdmNo (admission number string PK).
 * Archiving is handled by /api/admin/archive — not here.
 */
import { NextRequest, NextResponse } from "next/server";
import { tenantDb } from "@/lib/db";
import { requireTenantContext } from "@/lib/auth";
import { UserRole } from "@prisma/client";

interface Params {
  params: { id: string };
}

export async function GET(_req: NextRequest, { params }: Params) {
  const { ctx, error } = await requireTenantContext([UserRole.admin, UserRole.dorm_master]);
  if (error) return error;

  const db = tenantDb(ctx.schoolId);
  const isAdmin = ctx.role === UserRole.admin;
  const scope = ctx.dormScope;

  const student = await db.student.findUnique({
    where: { schoolId_stAdmNo: { schoolId: ctx.schoolId, stAdmNo: params.id } },
    select: {
      stAdmNo: true,
      stName: true,
      cClass: true,
      stream: true,
      assessmentNo: true,
      yearId: true,
      status: true,
      archivedAt: true,
      requiresSingleBed: true,
      specialNeedNote: isAdmin, // only admin sees the note
      year: { select: { yearId: true, label: true } },
      bedsAssignments: {
        where: { endDate: null },
        select: {
          assignId: true,
          startDate: true,
          bed: {
            select: {
              bedNo: true,
              dormCode: true,
              dorm: { select: { dName: true } },
            },
          },
        },
        take: 1,
      },
    },
  });

  if (!student) {
    return NextResponse.json({ error: "Student not found" }, { status: 404 });
  }

  const currentDorm = student.bedsAssignments[0]?.bed.dormCode;
  if (scope !== null && currentDorm && !scope.includes(currentDorm)) {
    return NextResponse.json(
      { error: "Forbidden — student belongs to a dorm outside your scope" },
      { status: 403 }
    );
  }

  return NextResponse.json(student);
}

export async function PATCH(request: NextRequest, { params }: Params) {
  const { ctx, error } = await requireTenantContext([UserRole.admin, UserRole.dorm_master]);
  if (error) return error;

  const db = tenantDb(ctx.schoolId);
  const student = await db.student.findUnique({
    where: { schoolId_stAdmNo: { schoolId: ctx.schoolId, stAdmNo: params.id } },
    include: {
      bedsAssignments: {
        where: { endDate: null },
        select: { bed: { select: { dormCode: true } } },
        take: 1,
      },
    },
  });
  if (!student) {
    return NextResponse.json({ error: "Student not found" }, { status: 404 });
  }

  const isAdmin = ctx.role === UserRole.admin;
  const scope = ctx.dormScope;

  const currentDorm = student.bedsAssignments[0]?.bed.dormCode;
  if (scope !== null && currentDorm && !scope.includes(currentDorm)) {
    return NextResponse.json(
      { error: "Forbidden — student belongs to a dorm outside your scope" },
      { status: 403 }
    );
  }

  const body = await request.json();
  const { stName, cClass, stream, yearId, assessmentNo, requiresSingleBed, specialNeedNote } = body;

  // Validate any provided fields are non-empty strings
  if (stName !== undefined && !stName?.trim()) {
    return NextResponse.json({ error: "stName cannot be empty" }, { status: 400 });
  }
  if (cClass !== undefined && !cClass?.trim()) {
    return NextResponse.json({ error: "cClass cannot be empty" }, { status: 400 });
  }
  if (stream !== undefined && !stream?.trim()) {
    return NextResponse.json({ error: "stream cannot be empty" }, { status: 400 });
  }

  if (yearId !== undefined) {
    const year = await db.academicYear.findUnique({ where: { yearId } });
    if (!year) {
      return NextResponse.json({ error: `Academic year ${yearId} not found` }, { status: 400 });
    }
  }

  // assessmentNo: explicit null clears it; a string sets it; undefined = no change
  const cbcClasses = new Set(["G10", "G11", "G12"]);
  const effectiveClass = cClass ?? student.cClass;
  const isCBC = cbcClasses.has(effectiveClass);

  const updated = await db.student.update({
    where: { schoolId_stAdmNo: { schoolId: ctx.schoolId, stAdmNo: params.id } },
    data: {
      ...(stName !== undefined && { stName: stName.trim() }),
      ...(cClass !== undefined && { cClass: cClass.trim() }),
      ...(stream !== undefined && { stream: stream.trim() }),
      ...(yearId !== undefined && { yearId }),
      // If assessmentNo was sent in body: store it for CBC, null it out for 8-4-4
      ...(assessmentNo !== undefined && {
        assessmentNo: isCBC ? (assessmentNo?.trim() || null) : null,
      }),
      // If class changed from CBC to 8-4-4, clear assessmentNo
      ...(cClass !== undefined && !isCBC && { assessmentNo: null }),
      // requiresSingleBed: anyone can toggle the flag; only admin can set the note
      ...(requiresSingleBed !== undefined && { requiresSingleBed: requiresSingleBed === true }),
      ...(isAdmin && specialNeedNote !== undefined && {
        specialNeedNote: specialNeedNote?.trim() || null,
      }),
    },
    select: {
      stAdmNo: true,
      stName: true,
      cClass: true,
      stream: true,
      assessmentNo: true,
      yearId: true,
      status: true,
      archivedAt: true,
      requiresSingleBed: true,
      specialNeedNote: isAdmin,
      year: { select: { label: true } },
    },
  });

  return NextResponse.json(updated);
}

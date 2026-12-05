/**
 * PATCH /api/cleaning-groups/[id]  — edit a CleaningGroup (name, headcount, supervisor, condition, isActive)
 */
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { UserRole, AssignmentCondition } from "@prisma/client";
import { logger } from "@/lib/logger";

interface Params { params: { id: string } }

export async function PATCH(request: NextRequest, { params }: Params) {
  const denied = await requireRole([UserRole.admin, UserRole.dorm_master]);
  if (denied) return denied;

  const record = await prisma.cleaningGroup.findUnique({ where: { id: Number(params.id) } });
  if (!record) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const body = await request.json();
  const { groupName, headcount, supervisorAdmNo, condition, conditionValue, isActive } = body;

  // Validate new supervisor is an active Prefect
  if (supervisorAdmNo && supervisorAdmNo !== record.supervisorAdmNo) {
    const activePrefect = await prisma.prefect.findFirst({
      where: { stAdmNo: supervisorAdmNo, yearId: record.yearId, isActive: true },
    });
    if (!activePrefect) {
      return NextResponse.json(
        { error: "Supervisor must be an active Prefect for this academic year." },
        { status: 409 },
      );
    }
  }

  if (condition && !Object.values(AssignmentCondition).includes(condition as AssignmentCondition)) {
    return NextResponse.json({ error: "Invalid condition value" }, { status: 400 });
  }

  const newCondition = (condition as AssignmentCondition) ?? record.condition;
  const condVal =
    newCondition !== "open"
      ? (conditionValue !== undefined ? conditionValue?.trim() || null : record.conditionValue)
      : null;

  const updated = await prisma.cleaningGroup.update({
    where: { id: Number(params.id) },
    data: {
      ...(groupName?.trim() && { groupName: groupName.trim() }),
      ...(headcount !== undefined && { headcount: Number(headcount) }),
      ...(supervisorAdmNo && { supervisorAdmNo }),
      condition: newCondition,
      conditionValue: condVal,
      ...(isActive !== undefined && { isActive }),
    },
    include: {
      area: { select: { name: true } },
      supervisor: { select: { stAdmNo: true, stName: true } },
      academicYear: { select: { label: true } },
    },
  });

  logger.info("cleaning_group_updated", { id: updated.id, groupName: updated.groupName, isActive: updated.isActive });
  return NextResponse.json(updated);
}

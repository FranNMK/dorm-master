/**
 * POST /api/cleaner-assignments/mass-unassign
 *
 * Bulk-deactivates CleanerAssignments for a given year.
 * Filters: optional areaId (groups under that area only), optional classes array.
 *
 * Body: {
 *   yearId: number         — required
 *   areaId?: number        — optional, restrict to one area
 *   classes?: string[]     — optional, restrict to students in these classes
 *   mode?: "all"           — if "all", ignores classes filter, removes everyone in year/area
 * }
 *
 * Returns: { unassigned: number }
 */
import { NextRequest, NextResponse } from "next/server";
import { tenantDb } from "@/lib/db";
import { requireTenantContext } from "@/lib/auth";
import { UserRole } from "@prisma/client";
import { logger } from "@/lib/logger";

export async function POST(request: NextRequest) {
  const { ctx, error } = await requireTenantContext([UserRole.admin, UserRole.dorm_master]);
  if (error) return error;

  const db = tenantDb(ctx.schoolId);

  const body = await request.json();
  const { yearId, areaId, classes, mode } = body as {
    yearId?: number;
    areaId?: number;
    classes?: string[];
    mode?: string;
  };

  if (!yearId) {
    return NextResponse.json({ error: "yearId is required" }, { status: 400 });
  }

  const numYearId = Number(yearId);
  const removeAll = mode === "all";

  if (!removeAll && (!Array.isArray(classes) || classes.length === 0)) {
    return NextResponse.json(
      { error: "classes array is required when mode is not 'all'" },
      { status: 400 },
    );
  }

  // Build the where clause for the assignments to deactivate
  // If areaId is set, only touch assignments whose group belongs to that area
  const where: Record<string, unknown> = {
    yearId: numYearId,
    isActive: true,
    ...(areaId ? { group: { areaId: Number(areaId) } } : {}),
  };

  // If class filter is set, only touch students who are in those classes (for this year)
  if (!removeAll && classes && classes.length > 0) {
    // Fetch the stAdmNos of students in the requested classes for this year
    const students = await db.student.findMany({
      where: { yearId: numYearId, status: "active", cClass: { in: classes } },
      select: { stAdmNo: true },
    });
    const admNos = students.map((s) => s.stAdmNo);

    if (admNos.length === 0) {
      return NextResponse.json({ unassigned: 0 });
    }

    where.stAdmNo = { in: admNos };
  }

  const result = await db.cleanerAssignment.updateMany({
    where,
    data: { isActive: false },
  });

  logger.info("mass_unassign_complete", {
    yearId: numYearId,
    areaId: areaId ?? null,
    mode: removeAll ? "all" : "classes",
    classes: removeAll ? null : classes,
    unassigned: result.count,
  });

  return NextResponse.json({ unassigned: result.count });
}

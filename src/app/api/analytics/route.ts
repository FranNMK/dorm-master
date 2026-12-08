/**
 * GET /api/analytics
 *
 * Returns the full dataset needed for the analytics dashboard.
 * All filtering is done client-side — this endpoint always returns
 * the complete unfiltered data so the client can derive KPIs per filter.
 *
 * Response:
 *   perDorm   — per-dorm bed stats (totalBeds, occupiedBeds, unoccupiedBeds, bedsForRepair)
 *   perClass  — per-class student + assignment counts
 *   dorms     — list of dorms for filter dropdowns
 *   years     — list of academic years for filter dropdowns
 */
import { NextResponse } from "next/server";
import { tenantDb } from "@/lib/db";
import { requireTenantContext } from "@/lib/auth";
import { UserRole } from "@prisma/client";

export async function GET() {
  const { ctx, error } = await requireTenantContext([UserRole.admin, UserRole.dorm_master]);
  if (error) return error;

  const db = tenantDb(ctx.schoolId);
  const scope = ctx.dormScope;
  const dormWhere = scope !== null ? { dormCode: { in: scope } } : undefined;

  const [dorms, beds, students, years, activeAssignments] = await Promise.all([
    // Scoped dorms (name + code)
    db.dorm.findMany({
      where: dormWhere,
      select: { dormCode: true, dName: true },
      orderBy: { dName: "asc" },
    }),
    // Scoped beds with their dorm and status
    db.bed.findMany({
      where: dormWhere,
      select: { dormCode: true, isOccupied: true, bedStatus: true },
    }),
    // All active students with their class
    db.student.findMany({
      where: { status: "active" },
      select: { stAdmNo: true, cClass: true },
    }),
    // All academic years
    db.academicYear.findMany({
      select: { yearId: true, label: true, isCurrent: true },
      orderBy: { yearId: "desc" },
    }),
    // Active assignments to count assigned-per-class
    db.bedsAssignment.findMany({
      where: { endDate: null },
      select: { stAdmNo: true },
    }),
  ]);

  // ── Per-dorm stats ────────────────────────────────────────────────────────
  const dormMap = new Map<string, { dormCode: string; dName: string; totalBeds: number; occupiedBeds: number; unoccupiedBeds: number; bedsForRepair: number }>();
  for (const d of dorms) {
    dormMap.set(d.dormCode, { dormCode: d.dormCode, dName: d.dName, totalBeds: 0, occupiedBeds: 0, unoccupiedBeds: 0, bedsForRepair: 0 });
  }
  for (const b of beds) {
    const entry = dormMap.get(b.dormCode);
    if (!entry) continue;
    entry.totalBeds++;
    if (b.isOccupied) {
      entry.occupiedBeds++;
    } else {
      entry.unoccupiedBeds++;
    }
    if (b.bedStatus === "needs_repair") {
      entry.bedsForRepair++;
    }
  }
  const perDorm = Array.from(dormMap.values()).sort((a, b) => a.dName.localeCompare(b.dName));

  // ── Per-class stats ───────────────────────────────────────────────────────
  const assignedSet = new Set(activeAssignments.map((a) => a.stAdmNo));

  const classMap = new Map<string, { cClass: string; studentCount: number; assignedCount: number }>();
  for (const s of students) {
    const entry = classMap.get(s.cClass) ?? { cClass: s.cClass, studentCount: 0, assignedCount: 0 };
    entry.studentCount++;
    if (assignedSet.has(s.stAdmNo)) entry.assignedCount++;
    classMap.set(s.cClass, entry);
  }
  const CLASS_ORDER = ["F3", "F4", "G10", "G11", "G12"];
  const perClass = Array.from(classMap.values()).sort(
    (a, b) => CLASS_ORDER.indexOf(a.cClass) - CLASS_ORDER.indexOf(b.cClass)
  );

  return NextResponse.json({ perDorm, perClass, dorms, years });
}

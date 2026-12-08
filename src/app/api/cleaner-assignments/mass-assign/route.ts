/**
 * POST /api/cleaner-assignments/mass-assign
 *
 * Idempotent random assignment: fills remaining open spots in active CleaningGroups
 * for the given academic year using a Fisher-Yates shuffle.
 *
 * Safe to call multiple times — each run only fills spots that are still open:
 * - Already-assigned students are always excluded (re-run never double-assigns)
 * - Active Prefects and DormSecretaries are always excluded
 * - stream_only groups only receive students whose stream matches conditionValue
 * - class_only groups only receive students whose cClass matches conditionValue
 * - open groups receive any eligible student from the pool
 * - Groups already at headcount are skipped automatically
 * - All inserts are wrapped in a single Prisma $transaction (all-or-nothing)
 */
import { NextRequest, NextResponse } from "next/server";
import { tenantDb } from "@/lib/db";
import { requireTenantContext } from "@/lib/auth";
import { UserRole } from "@prisma/client";
import { logger } from "@/lib/logger";

/** Fisher-Yates (Knuth) shuffle — O(n), uniform distribution */
function fisherYates<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export async function POST(request: NextRequest) {
  const { ctx, error } = await requireTenantContext([UserRole.admin, UserRole.dorm_master]);
  if (error) return error;

  const db = tenantDb(ctx.schoolId);

  const body = await request.json();
  const {
    yearId,
    classes,
    areaId,     // optional — restrict assignment to groups under this area only
    mode,       // "classes" (default) | "all_unassigned" (assign every eligible student in the year)
  } = body as { yearId?: number; classes?: string[]; areaId?: number; mode?: string };

  if (!yearId) {
    return NextResponse.json({ error: "yearId is required" }, { status: 400 });
  }

  const allUnassigned = mode === "all_unassigned";

  if (!allUnassigned && (!Array.isArray(classes) || classes.length === 0)) {
    return NextResponse.json(
      { error: "classes array is required when mode is not 'all_unassigned'" },
      { status: 400 },
    );
  }

  const numYearId = Number(yearId);

  // ── 1. Fetch eligible student pool ────────────────────────────────────────
  const [rawStudents, prefectAdmNos, secretaryAdmNos, alreadyAssignedAdmNos] = await Promise.all([
    db.student.findMany({
      where: {
        status: "active",
        yearId: numYearId,
        // In all_unassigned mode fetch every active student; otherwise filter by selected classes
        ...(!allUnassigned && classes ? { cClass: { in: classes } } : {}),
      },
      select: { stAdmNo: true, cClass: true, stream: true },
    }),
    db.prefect.findMany({
      where: { yearId: numYearId, isActive: true },
      select: { stAdmNo: true },
    }),
    db.dormSecretary.findMany({
      where: { yearId: numYearId, isActive: true },
      select: { stAdmNo: true },
    }),
    db.cleanerAssignment.findMany({
      where: { yearId: numYearId, isActive: true },
      select: { stAdmNo: true },
    }),
  ]);

  const excludedSet = new Set([
    ...prefectAdmNos.map((p) => p.stAdmNo),
    ...secretaryAdmNos.map((s) => s.stAdmNo),
    ...alreadyAssignedAdmNos.map((a) => a.stAdmNo),
  ]);

  const eligiblePool = rawStudents.filter((s) => !excludedSet.has(s.stAdmNo));

  // ── 2. Fetch active groups for this year (optionally filtered by area) ───
  const groups = await db.cleaningGroup.findMany({
    where: {
      yearId: numYearId,
      isActive: true,
      ...(areaId ? { areaId: Number(areaId) } : {}),
    },
    include: {
      _count: { select: { cleanerAssignments: { where: { isActive: true } } } },
    },
    orderBy: [{ areaId: "asc" }, { id: "asc" }],
  });

  // ── 3. Build assignment rows group by group ────────────────────────────────
  // Track which stAdmNos have been assigned during this run to prevent double-assign

  // Fetch area names for the summary (grouped by areaId)
  const areaIds = Array.from(new Set(groups.map((g) => g.areaId)));
  const areaRecords = await db.cleaningArea.findMany({
    where: { id: { in: areaIds } },
    select: { id: true, name: true },
  });
  const areaNameMap = new Map(areaRecords.map((a) => [a.id, a.name]));

  const assignedThisRun = new Set<string>();
  // Each item is either an upsert (reactivate an existing soft-deleted row) or a fresh create.
  // Using upsert avoids the unique-constraint crash when mass-unassign left inactive rows behind.
  const upsertData: { stAdmNo: string; groupId: number; yearId: number }[] = [];
  const groupSummary: { groupId: number; groupName: string; areaName: string; filled: number; headcount: number }[] = [];

  for (const group of groups) {
    const remaining = group.headcount - group._count.cleanerAssignments;
    if (remaining <= 0) {
      groupSummary.push({ groupId: group.id, groupName: group.groupName, areaName: areaNameMap.get(group.areaId) ?? "", filled: 0, headcount: group.headcount });
      continue;
    }

    // Filter eligible pool by group condition
    const candidates = eligiblePool.filter((s) => {
      if (assignedThisRun.has(s.stAdmNo)) return false;
      if (group.condition === "stream_only") return s.stream === group.conditionValue;
      if (group.condition === "class_only") return s.cClass === group.conditionValue;
      return true; // open
    });

    // Shuffle and take up to `remaining`
    const shuffled = fisherYates(candidates);
    const picked = shuffled.slice(0, remaining);

    for (const student of picked) {
      assignedThisRun.add(student.stAdmNo);
      upsertData.push({ stAdmNo: student.stAdmNo, groupId: group.id, yearId: numYearId });
    }

    groupSummary.push({ groupId: group.id, groupName: group.groupName, areaName: areaNameMap.get(group.areaId) ?? "", filled: picked.length, headcount: group.headcount });
  }

  // ── 4. Persist in a single transaction ────────────────────────────────────
  // Use upsert so that soft-deleted rows from a previous mass-unassign are
  // reactivated (and re-pointed to the new group) instead of re-inserted,
  // which would violate the unique constraint on (stAdmNo, yearId).
  if (upsertData.length > 0) {
    await db.$transaction(
      upsertData.map((row) =>
        db.cleanerAssignment.upsert({
          where: { schoolId_stAdmNo_yearId: { schoolId: ctx.schoolId, stAdmNo: row.stAdmNo, yearId: row.yearId } },
          create: { schoolId: ctx.schoolId, stAdmNo: row.stAdmNo, groupId: row.groupId, yearId: row.yearId, isActive: true },
          update: { groupId: row.groupId, isActive: true },
        }),
      ),
    );
  }

  const skipped = eligiblePool.length - assignedThisRun.size;

  logger.info("mass_assign_complete", {
    yearId: numYearId,
    mode: allUnassigned ? "all_unassigned" : "classes",
    classes: allUnassigned ? null : classes,
    areaId: areaId ?? null,
    assigned: assignedThisRun.size,
    skipped,
    totalEligible: eligiblePool.length,
  });

  return NextResponse.json({
    assigned: assignedThisRun.size,
    skipped,
    totalEligible: eligiblePool.length,
    groups: groupSummary,
  });
}

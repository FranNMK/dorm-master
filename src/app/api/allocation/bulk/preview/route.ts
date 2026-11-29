/**
 * POST /api/allocation/bulk/preview
 *
 * Runs the bulk bed allocator in-memory and returns a preview result.
 * Nothing is written to the database.
 *
 * Body:
 *   classCode      — e.g. "F4"
 *   yearId         — academic year ID (number)
 *   primaryCategory — "lower_odd" | "upper_even"
 *   dormCodes?     — string[] — if omitted, all dorms are included
 *   seed?          — number — deterministic re-roll seed
 *
 * FR-14, FR-16, FR-17, FR-18
 */
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRole, getSessionUser } from "@/lib/auth";
import { UserRole, BedCategory } from "@prisma/client";
import { runAllocator } from "@/lib/allocator";

export async function POST(request: NextRequest) {
  const denied = await requireRole([UserRole.admin, UserRole.dorm_master]);
  if (denied) return denied;

  const body = await request.json();
  const { classCode, yearId, primaryCategory, dormCodes, seed } = body as {
    classCode: string;
    yearId: number;
    primaryCategory: string;
    dormCodes?: string[];
    seed?: number;
  };

  if (!classCode?.trim() || !yearId || !primaryCategory) {
    return NextResponse.json(
      { error: "classCode, yearId, and primaryCategory are required" },
      { status: 400 }
    );
  }

  if (primaryCategory === BedCategory.single) {
    return NextResponse.json(
      { error: "primaryCategory cannot be 'single'. Use the Special Bed Assignment screen for single beds." },
      { status: 400 }
    );
  }

  if (!Object.values(BedCategory).includes(primaryCategory as BedCategory)) {
    return NextResponse.json(
      { error: `Invalid primaryCategory. Must be one of: ${Object.values(BedCategory).join(", ")}` },
      { status: 400 }
    );
  }

  // Dorm Master scope enforcement — constrain dormCodes to their dormScope
  const user = await getSessionUser();
  let allowedDormCodes = dormCodes;
  if (user && user.role === UserRole.dorm_master) {
    const dbUser = await prisma.user.findUnique({
      where: { id: user.userId },
      select: { dormScope: true },
    });
    const scope = dbUser?.dormScope as string[] | null;
    if (scope && scope.length > 0) {
      allowedDormCodes = dormCodes
        ? dormCodes.filter((d) => scope.includes(d))
        : scope;
    }
  }

  // Fetch unassigned, active, non-special-needs students for this class+year
  const students = await prisma.student.findMany({
    where: {
      cClass: classCode.trim(),
      yearId: Number(yearId),
      status: "active",
      requiresSingleBed: false,
      bedsAssignments: { none: { endDate: null } },
    },
    select: { stAdmNo: true, stName: true, stream: true },
  });

  if (students.length === 0) {
    return NextResponse.json({
      seed: seed ?? 0,
      allocated: [],
      flaggedStreamViolations: [],
      unplaced: [],
      message: "No unassigned, non-special-needs active students found for this class and year.",
    });
  }

  // Fetch vacant, OK beds in the selected dorms (exclude single category)
  const bedWhere: Record<string, unknown> = {
    isOccupied: false,
    bedStatus: "ok",
    bedCategory: { in: [BedCategory.lower_odd, BedCategory.upper_even] },
  };
  if (allowedDormCodes && allowedDormCodes.length > 0) {
    bedWhere.dormCode = { in: allowedDormCodes };
  }

  const beds = await prisma.bed.findMany({
    where: bedWhere,
    select: { bedNo: true, dormCode: true, bedCategory: true },
  });

  const result = runAllocator(students, beds, primaryCategory as BedCategory, seed);

  return NextResponse.json(result);
}

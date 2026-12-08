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
import { tenantDb } from "@/lib/db";
import { requireTenantContext } from "@/lib/auth";
import { UserRole, BedCategory } from "@prisma/client";
import { runAllocator } from "@/lib/allocator";
import { withErrorHandler, parseJsonBody } from "@/lib/api-handler";
import { bulkPreviewSchema } from "@/lib/validators";

export const POST = withErrorHandler(async (request: NextRequest) => {
  const { ctx, error } = await requireTenantContext([UserRole.admin, UserRole.dorm_master]);
  if (error) return error;

  const db = tenantDb(ctx.schoolId);

  const { classCode, yearId, primaryCategory, dormCodes, seed } = await parseJsonBody(
    request,
    bulkPreviewSchema
  );

  if (primaryCategory === BedCategory.single) {
    return NextResponse.json(
      { error: "primaryCategory cannot be 'single'. Use the Special Bed Assignment screen for single beds." },
      { status: 400 }
    );
  }

  // Dorm Master scope enforcement — constrain dormCodes to their dormScope
  const scope = ctx.dormScope;
  let allowedDormCodes = dormCodes;
  if (scope !== null) {
    if (dormCodes && dormCodes.some((d) => !scope.includes(d))) {
      return NextResponse.json(
        { error: "Forbidden — one or more selected dorms are outside your assigned dorm scope" },
        { status: 403 }
      );
    }
    allowedDormCodes = dormCodes && dormCodes.length > 0 ? dormCodes : scope;
  }

  // Fetch unassigned, active, non-special-needs students for this class+year
  const students = await db.student.findMany({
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
  if (scope !== null) {
    bedWhere.dormCode = { in: allowedDormCodes ?? [] };
  } else if (allowedDormCodes && allowedDormCodes.length > 0) {
    bedWhere.dormCode = { in: allowedDormCodes };
  }

  const beds = await db.bed.findMany({
    where: bedWhere,
    select: { bedNo: true, dormCode: true, bedCategory: true },
  });

  const result = runAllocator(students, beds, primaryCategory as BedCategory, seed);

  return NextResponse.json(result);
});

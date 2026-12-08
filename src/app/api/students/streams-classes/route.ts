/**
 * GET /api/students/streams-classes
 *
 * Returns distinct {cClass, stream} combinations for active students in a year.
 * Used to populate class/stream dropdowns in the group condition picker.
 *
 * Query params:
 *   yearId — required — filter by academic year
 */
import { NextRequest, NextResponse } from "next/server";
import { tenantDb } from "@/lib/db";
import { requireTenantContext } from "@/lib/auth";
import { UserRole } from "@prisma/client";

export async function GET(request: NextRequest) {
  const { ctx, error } = await requireTenantContext([UserRole.admin, UserRole.dorm_master]);
  if (error) return error;

  const db = tenantDb(ctx.schoolId);

  const yearId = request.nextUrl.searchParams.get("yearId");

  if (!yearId) {
    return NextResponse.json({ error: "yearId is required" }, { status: 400 });
  }

  // Fetch all distinct (cClass, stream) pairs for active students in this year
  const rows = await db.student.findMany({
    where: { yearId: Number(yearId), status: "active" },
    select: { cClass: true, stream: true },
    distinct: ["cClass", "stream"],
    orderBy: [{ cClass: "asc" }, { stream: "asc" }],
  });

  // Build a map: { cClass → stream[] } and a flat sorted list of classes
  const classMap: Record<string, string[]> = {};
  for (const { cClass, stream } of rows) {
    if (!classMap[cClass]) classMap[cClass] = [];
    if (!classMap[cClass].includes(stream)) classMap[cClass].push(stream);
  }

  const classes = Object.keys(classMap).sort();

  return NextResponse.json({ classes, classMap });
}

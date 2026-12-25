/**
 * POST /api/beds/bulk-multi
 *
 * Creates beds for 1–10 rows (dorm, cube, count, prefix, singleOnly) in a single
 * all-or-nothing transaction. The single-row POST /api/beds/bulk is unchanged.
 *
 * Numbering: PREFIX-001 style, continuing after the highest existing number for that
 * prefix; rows that share a prefix continue sequentially in row order.
 * Categories (see planBulkBeds): position within the cube (existing + new) odd ->
 * lower_odd, even -> upper_even; if the cube's final total is odd the last bed is
 * `single`; existing beds are never re-categorised; `singleOnly` rows are all `single`.
 *
 * Body:    { rows: { dormCode, cubeId, count, prefix, singleOnly? }[] }
 * Success: 201 { created: number, beds: Bed[] }
 * Errors:  400 — validation (`issues` with paths like "rows.1.count")
 *          403 — a row's dorm is outside the caller's dorm scope (`rowErrors`)
 *          409 — `rowErrors: { index, field, message }[]` (unknown dorm/cube, cube not in dorm)
 *
 * Role: admin or dorm_master (dorm_master limited to dormScope).
 */
import { NextRequest, NextResponse } from "next/server";
import { tenantDb } from "@/lib/db";
import { requireTenantContext } from "@/lib/auth";
import { UserRole } from "@prisma/client";
import { withErrorHandler, parseJsonBody } from "@/lib/api-handler";
import { bulkBedsSchema } from "@/lib/validators";
import { planBulkBeds } from "@/lib/bed-plan";

interface RowError {
  index: number;
  field: string;
  message: string;
}

export const POST = withErrorHandler(async (request: NextRequest) => {
  const { ctx, error } = await requireTenantContext([UserRole.admin, UserRole.dorm_master]);
  if (error) return error;

  const db = tenantDb(ctx.schoolId);
  const { rows } = await parseJsonBody(request, bulkBedsSchema);

  // Dorm scope (dorm_master)
  const scope = ctx.dormScope;
  if (scope !== null) {
    const rowErrors: RowError[] = [];
    rows.forEach((r, index) => {
      if (!scope.includes(r.dormCode)) {
        rowErrors.push({
          index,
          field: "dormCode",
          message: `Dorm "${r.dormCode}" is outside your assigned dorm scope`,
        });
      }
    });
    if (rowErrors.length > 0) {
      return NextResponse.json(
        { error: "Forbidden — some dorms are outside your scope; nothing was saved", rowErrors },
        { status: 403 }
      );
    }
  }

  // Dorm / cube existence and cube-belongs-to-dorm (FR-11)
  const dormCodes = Array.from(new Set(rows.map((r) => r.dormCode)));
  const cubeIds = Array.from(new Set(rows.map((r) => r.cubeId)));
  const [dorms, cubes] = await Promise.all([
    db.dorm.findMany({ where: { dormCode: { in: dormCodes } }, select: { dormCode: true } }),
    db.cube.findMany({ where: { cubeId: { in: cubeIds } }, select: { cubeId: true, dormCode: true } }),
  ]);
  const knownDorms = new Set(dorms.map((d) => d.dormCode));
  const cubeDorm = new Map(cubes.map((c) => [c.cubeId, c.dormCode]));

  const rowErrors: RowError[] = [];
  rows.forEach((r, index) => {
    if (!knownDorms.has(r.dormCode)) {
      rowErrors.push({ index, field: "dormCode", message: `Dorm "${r.dormCode}" not found` });
    }
    const owner = cubeDorm.get(r.cubeId);
    if (owner === undefined) {
      rowErrors.push({ index, field: "cubeId", message: `Cube #${r.cubeId} not found` });
    } else if (owner !== r.dormCode) {
      rowErrors.push({
        index,
        field: "cubeId",
        message: `Cube #${r.cubeId} does not belong to dorm "${r.dormCode}"`,
      });
    }
  });
  if (rowErrors.length > 0) {
    return NextResponse.json(
      { error: "Some rows are invalid; nothing was saved", rowErrors },
      { status: 409 }
    );
  }

  // Existing bed counts per cube (for parity)
  const cubeBeds = await db.bed.findMany({
    where: { cubeId: { in: cubeIds } },
    select: { cubeId: true },
  });
  const existingCountByCube: Record<number, number> = {};
  for (const b of cubeBeds) {
    existingCountByCube[b.cubeId] = (existingCountByCube[b.cubeId] ?? 0) + 1;
  }

  // Highest existing number per prefix (school-wide, same as /api/beds/bulk)
  const prefixes = Array.from(new Set(rows.map((r) => r.prefix)));
  const prefixBeds = await db.bed.findMany({
    where: { OR: prefixes.map((p) => ({ bedNo: { startsWith: `${p}-` } })) },
    select: { bedNo: true },
  });
  const maxNumberByPrefix: Record<string, number> = {};
  for (const b of prefixBeds) {
    const prefix = prefixes.find((p) => b.bedNo.startsWith(`${p}-`));
    if (!prefix) continue;
    const num = parseInt(b.bedNo.split("-").pop() ?? "");
    if (!isNaN(num)) maxNumberByPrefix[prefix] = Math.max(maxNumberByPrefix[prefix] ?? 0, num);
  }

  const plan = planBulkBeds(rows, existingCountByCube, maxNumberByPrefix);
  const data = rows.flatMap((r, i) =>
    plan[i].map((p) => ({
      schoolId: ctx.schoolId,
      bedNo: p.bedNo,
      dormCode: r.dormCode,
      cubeId: r.cubeId,
      bedCategory: p.bedCategory,
      bedStatus: "ok" as const,
      isOccupied: false,
    }))
  );

  await db.$transaction([
    db.bed.createMany({ data }),
    db.auditLog.create({
      data: {
        schoolId: ctx.schoolId,
        userId: ctx.email,
        action: "bulk_create_beds",
        targetTable: "Beds",
        rowCount: data.length,
        details: {
          rows: rows.map((r, i) => ({
            dormCode: r.dormCode,
            cubeId: r.cubeId,
            prefix: r.prefix,
            count: r.count,
            singleOnly: r.singleOnly,
            bedNos: plan[i].map((p) => p.bedNo),
          })),
        },
      },
    }),
  ]);

  const beds = await db.bed.findMany({
    where: { bedNo: { in: data.map((d) => d.bedNo) } },
    include: {
      dorm: { select: { dName: true } },
      cube: { select: { location: true } },
    },
    orderBy: { bedNo: "asc" },
  });

  return NextResponse.json({ created: data.length, beds }, { status: 201 });
});

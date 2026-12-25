/**
 * Pure planning logic for mass bed creation (shared by POST /api/beds/bulk-multi
 * and the live preview in the Beds page). No DB or React imports, and no
 * `@prisma/client` import, so it is safe to bundle in client components.
 */

export type PlannedBedCategory = "lower_odd" | "upper_even" | "single";

/**
 * Categories for `newCount` beds appended to a cube that already holds
 * `existingCount` beds. Position within the cube (1-based, counting existing
 * beds): odd -> lower_odd, even -> upper_even. If the cube's final total is
 * odd, the very last bed is `single`. Existing beds are never re-categorised.
 *
 * `finalTotal` defaults to existing + new; pass a larger value when more rows
 * will add beds to the same cube afterwards, so only the true last bed can be
 * `single`.
 */
export function planBedCategories(
  existingCount: number,
  newCount: number,
  finalTotal: number = existingCount + newCount,
): PlannedBedCategory[] {
  const result: PlannedBedCategory[] = [];
  for (let i = 0; i < newCount; i++) {
    const position = existingCount + i + 1;
    if (position === finalTotal && position % 2 === 1) result.push("single");
    else result.push(position % 2 === 1 ? "lower_odd" : "upper_even");
  }
  return result;
}

export interface BedPlanRow {
  cubeId: number;
  prefix: string;
  count: number;
  singleOnly: boolean;
}

export interface PlannedBed {
  bedNo: string;
  bedCategory: PlannedBedCategory;
}

export function formatBedNo(prefix: string, n: number): string {
  return `${prefix}-${String(n).padStart(3, "0")}`;
}

/**
 * Plans every bed of a multi-row submission.
 * - Rows are processed in order. Rows sharing a prefix number sequentially,
 *   continuing after `maxNumberByPrefix[prefix]` (0 / missing = start at 001).
 * - Rows sharing a cube continue the cube's position count in row order
 *   (single-only beds occupy positions too); only the last bed of the cube's
 *   final total can become the trailing `single`.
 * - `singleOnly` rows make every bed `single`.
 * Returns one array of planned beds per input row.
 */
export function planBulkBeds(
  rows: BedPlanRow[],
  existingCountByCube: Record<number, number>,
  maxNumberByPrefix: Record<string, number>,
): PlannedBed[][] {
  const finalTotals: Record<number, number> = {};
  for (const r of rows) {
    finalTotals[r.cubeId] = (finalTotals[r.cubeId] ?? existingCountByCube[r.cubeId] ?? 0) + r.count;
  }

  const running: Record<number, number> = {};
  const lastNumber: Record<string, number> = {};

  return rows.map((r) => {
    const prefix = r.prefix.trim().toUpperCase();
    const before = running[r.cubeId] ?? existingCountByCube[r.cubeId] ?? 0;
    const categories: PlannedBedCategory[] = r.singleOnly
      ? Array.from({ length: r.count }, () => "single" as const)
      : planBedCategories(before, r.count, finalTotals[r.cubeId]);
    running[r.cubeId] = before + r.count;

    const start = (lastNumber[prefix] ?? maxNumberByPrefix[prefix] ?? 0) + 1;
    lastNumber[prefix] = start + r.count - 1;

    return categories.map((bedCategory, i) => ({
      bedNo: formatBedNo(prefix, start + i),
      bedCategory,
    }));
  });
}

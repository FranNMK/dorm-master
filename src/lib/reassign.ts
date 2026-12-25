/**
 * Bulk re-assign proposal logic (pure — no I/O, no React).
 *
 * Given students who currently hold a bed and the vacant beds of ONE target dorm,
 * propose a new bed per student:
 *  - Default: keep the student's current bed category (lower stays lower, upper stays upper).
 *  - Override: the caller may pick another category per student.
 *  - Special students (requiresSingleBed): only `single` then `lower_odd`; never `upper_even`.
 *    Non-special students never get `single` (see allowedBedCategories in allocator.ts).
 *  - A bed is never proposed twice.
 *  - No vacant bed for the category -> `reason: "no_vacant_bed"` (blocks the commit).
 */
import type { BedCategory } from "@prisma/client";
import { allowedBedCategories, bedSuffix } from "@/lib/allocator";

export interface ReassignSelected {
  assignId: number;
  stAdmNo: string;
  stName: string;
  requiresSingleBed: boolean;
  /** Category of the bed the student holds now. */
  currentCategory: BedCategory;
  /** Dorm of the bed the student holds now. */
  currentDormCode: string;
}

export interface ReassignBed {
  bedNo: string;
  bedCategory: BedCategory;
}

export type ReassignBlockReason = "no_vacant_bed" | "same_dorm";

export interface ReassignProposal {
  assignId: number;
  stAdmNo: string;
  stName: string;
  requiresSingleBed: boolean;
  currentCategory: BedCategory;
  /** Category the proposed bed belongs to (the effective choice after defaults/overrides). */
  category: BedCategory;
  /** Categories the dropdown may offer for this student. */
  allowedCategories: BedCategory[];
  bedNo: string | null;
  reason?: ReassignBlockReason;
}

/** Category kept by default: the current one if the student may use it, else their top preference. */
export function defaultReassignCategory(
  requiresSingleBed: boolean,
  currentCategory: BedCategory
): BedCategory {
  const allowed = allowedBedCategories(requiresSingleBed);
  return allowed.includes(currentCategory) ? currentCategory : allowed[0];
}

function byBedOrder(a: ReassignBed, b: ReassignBed): number {
  return bedSuffix(a.bedNo) - bedSuffix(b.bedNo) || a.bedNo.localeCompare(b.bedNo);
}

export function proposeReassignments(
  selected: ReassignSelected[],
  targetBeds: ReassignBed[],
  targetDormCode: string,
  overrides: Record<number, BedCategory> = {}
): ReassignProposal[] {
  // Vacant beds grouped per category, lowest bed number first.
  const pools = new Map<BedCategory, string[]>();
  for (const bed of [...targetBeds].sort(byBedOrder)) {
    const list = pools.get(bed.bedCategory) ?? [];
    list.push(bed.bedNo);
    pools.set(bed.bedCategory, list);
  }

  return selected.map((s) => {
    const allowed = allowedBedCategories(s.requiresSingleBed);
    const base = {
      assignId: s.assignId,
      stAdmNo: s.stAdmNo,
      stName: s.stName,
      requiresSingleBed: s.requiresSingleBed,
      currentCategory: s.currentCategory,
      allowedCategories: allowed,
    };

    const overridden = overrides[s.assignId];
    const hasValidOverride = overridden !== undefined && allowed.includes(overridden);
    const wanted = hasValidOverride
      ? overridden
      : defaultReassignCategory(s.requiresSingleBed, s.currentCategory);

    if (s.currentDormCode === targetDormCode) {
      return { ...base, category: wanted, bedNo: null, reason: "same_dorm" as const };
    }

    // Special students that were NOT explicitly overridden may fall back along their
    // preference list (single -> lower_odd). Everyone else keeps the exact category.
    const candidates =
      s.requiresSingleBed && !hasValidOverride
        ? [wanted, ...allowed.filter((c) => c !== wanted)]
        : [wanted];

    for (const category of candidates) {
      const bedNo = pools.get(category)?.shift();
      if (bedNo) return { ...base, category, bedNo };
    }
    return { ...base, category: wanted, bedNo: null, reason: "no_vacant_bed" as const };
  });
}

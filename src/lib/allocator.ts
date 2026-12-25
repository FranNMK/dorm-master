/**
 * Bulk bed allocator — pure in-memory algorithm for FR-14 through FR-17.
 * No DB writes happen here; the caller is responsible for persisting results.
 *
 * Algorithm steps:
 * 1. Interleave students by stream (round-robin, then shuffle within each stream).
 * 2. Assign students sequentially to vacant beds in the primary category.
 * 3. FR-16: if primary category beds are exhausted, fall back to the next category
 *    within the selected dorms only. "single" beds are never part of the fallback chain.
 * 4. FR-17: after initial placement, run a repair pass for same-stream students whose
 *    bed numbers (trailing numeric suffix) are fewer than 3 apart within the same dorm.
 *    Attempt to fix violations by swapping with another placed student.
 *    Unresolvable violations are flagged for manual review.
 */

import { BedCategory } from "@prisma/client";

// ─── Public types ────────────────────────────────────────────────────────────

export interface AllocatorStudent {
  stAdmNo: string;
  stName: string;
  stream: string;
  requiresSingleBed?: boolean;
}

export interface AllocatorBed {
  bedNo: string;
  dormCode: string;
  bedCategory: BedCategory;
}

export interface AllocatedPair {
  stAdmNo: string;
  stName: string;
  stream: string;
  bedNo: string;
  dormCode: string;
  category: BedCategory;
  isFallback: boolean;
}

export interface StreamViolation {
  stAdmNo: string;
  conflictWithAdmNo: string;
  bedNo: string;
  conflictBedNo: string;
  dormCode: string;
  reason: string;
}

export interface AllocatorResult {
  seed: number;
  allocated: AllocatedPair[];
  flaggedStreamViolations: StreamViolation[];
  unplaced: Array<{ stAdmNo: string; stName: string; reason: string }>;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

/** Extract the trailing integer from a bedNo string, e.g. "DORM_A-014" → 14 */
export function bedSuffix(bedNo: string): number {
  const m = bedNo.match(/(\d+)$/);
  return m ? parseInt(m[1], 10) : 0;
}

/** Seeded pseudo-random number generator (Mulberry32) */
function mulberry32(seed: number) {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Fisher-Yates shuffle using a provided rng */
function shuffle<T>(arr: T[], rng: () => number): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Interleave students by stream (round-robin).
 * Within each stream, shuffle using the rng.
 */
function interleaveByStream(
  students: AllocatorStudent[],
  rng: () => number
): AllocatorStudent[] {
  const byStream = new Map<string, AllocatorStudent[]>();
  for (const s of students) {
    if (!byStream.has(s.stream)) byStream.set(s.stream, []);
    byStream.get(s.stream)!.push(s);
  }
  for (const k of Array.from(byStream.keys())) byStream.set(k, shuffle(byStream.get(k)!, rng));
  const streams = shuffle(Array.from(byStream.keys()), rng);
  const result: AllocatorStudent[] = [];
  let added = true;
  while (added) {
    added = false;
    for (const stream of streams) {
      const arr = byStream.get(stream)!;
      if (arr.length > 0) {
        result.push(arr.shift()!);
        added = true;
      }
    }
  }
  return result;
}

/** Fallback category: lower_odd ↔ upper_even; single is never a fallback */
function fallbackCategory(primary: BedCategory): BedCategory | null {
  if (primary === BedCategory.lower_odd) return BedCategory.upper_even;
  if (primary === BedCategory.upper_even) return BedCategory.lower_odd;
  return null; // single has no fallback
}

// ─── Special-student bed rule (FR-15) ────────────────────────────────────────

/**
 * Bed categories a student may take, in order of preference.
 * - requiresSingleBed students: `single` first, then `lower_odd`; never `upper_even`.
 * - Everyone else: `lower_odd` / `upper_even`; never `single`.
 */
export function allowedBedCategories(requiresSingleBed: boolean): BedCategory[] {
  return requiresSingleBed
    ? [BedCategory.single, BedCategory.lower_odd]
    : [BedCategory.lower_odd, BedCategory.upper_even];
}

/** True if a student with the given flag may be placed on a bed of this category. */
export function isBedCategoryAllowed(
  requiresSingleBed: boolean,
  bedCategory: BedCategory
): boolean {
  return allowedBedCategories(requiresSingleBed).includes(bedCategory);
}

/** Sort rank for a category in a student's preference order (lower = preferred). */
export function bedCategoryPreference(
  requiresSingleBed: boolean,
  bedCategory: BedCategory
): number {
  const idx = allowedBedCategories(requiresSingleBed).indexOf(bedCategory);
  return idx === -1 ? Number.MAX_SAFE_INTEGER : idx;
}

// ─── Stream-separation repair pass (FR-17) ───────────────────────────────────

function repairStreamViolations(
  placed: AllocatedPair[]
): { repaired: AllocatedPair[]; violations: StreamViolation[] } {
  const result = placed.map((p) => ({ ...p }));
  const violations: StreamViolation[] = [];

  // Build index: dormCode → list of placed indexes
  const byDorm = new Map<string, number[]>();
  for (let i = 0; i < result.length; i++) {
    const d = result[i].dormCode;
    if (!byDorm.has(d)) byDorm.set(d, []);
    byDorm.get(d)!.push(i);
  }

  const swapped = new Set<number>();

  for (const indices of Array.from(byDorm.values())) {
    for (let a = 0; a < indices.length; a++) {
      for (let b = a + 1; b < indices.length; b++) {
        const ia = indices[a];
        const ib = indices[b];
        const pa = result[ia];
        const pb = result[ib];
        if (pa.stream !== pb.stream) continue;
        if (Math.abs(bedSuffix(pa.bedNo) - bedSuffix(pb.bedNo)) >= 3) continue;

        // Violation found — try to find a swap partner for pa (not already swapped)
        let resolved = false;
        for (let c = 0; c < indices.length; c++) {
          if (c === a || c === b) continue;
          const ic = indices[c];
          if (swapped.has(ic) || swapped.has(ia)) continue;
          const pc = result[ic];
          if (pc.stream === pa.stream) continue; // swap partner must be different stream

          // Check: if we swap pa ↔ pc, does it resolve the pa-pb violation?
          const newDistAB = Math.abs(bedSuffix(pc.bedNo) - bedSuffix(pb.bedNo));
          if (newDistAB < 3) continue;

          // Also check pc's new neighbours don't gain a new violation
          let introduceViolation = false;
          for (let d2 = 0; d2 < indices.length; d2++) {
            if (d2 === a || d2 === b || d2 === c) continue;
            const id2 = indices[d2];
            const pd2 = result[id2];
            if (pd2.stream === pa.stream) {
              if (Math.abs(bedSuffix(pa.bedNo) - bedSuffix(pd2.bedNo)) < 3) {
                introduceViolation = true;
                break;
              }
            }
          }
          if (introduceViolation) continue;

          // Perform swap (bed assignments only)
          [result[ia].bedNo, result[ic].bedNo] = [result[ic].bedNo, result[ia].bedNo];
          [result[ia].dormCode, result[ic].dormCode] = [result[ic].dormCode, result[ia].dormCode];
          [result[ia].category, result[ic].category] = [result[ic].category, result[ia].category];
          swapped.add(ia);
          swapped.add(ic);
          resolved = true;
          break;
        }

        if (!resolved) {
          violations.push({
            stAdmNo: pa.stAdmNo,
            conflictWithAdmNo: pb.stAdmNo,
            bedNo: pa.bedNo,
            conflictBedNo: pb.bedNo,
            dormCode: pa.dormCode,
            reason: `Same stream (${pa.stream}), bed numbers ${bedSuffix(pa.bedNo)} and ${bedSuffix(pb.bedNo)} are fewer than 3 apart`,
          });
        }
      }
    }
  }

  return { repaired: result, violations };
}

// ─── Main entry point ─────────────────────────────────────────────────────────

export function runAllocator(
  students: AllocatorStudent[],
  allBeds: AllocatorBed[],
  primaryCategory: BedCategory,
  seed?: number,
  rng: () => number = Math.random
): AllocatorResult {
  const usedSeed = seed ?? Math.floor(rng() * 2 ** 31);
  const seededRng = mulberry32(usedSeed);

  // FR-15: Single beds and requiresSingleBed students are never auto-allocated
  const bulkBeds = allBeds.filter((b) => b.bedCategory !== BedCategory.single);
  const eligibleStudents = students.filter((s) => !s.requiresSingleBed);
  const excludedSingleBed: AllocatorResult["unplaced"] = students
    .filter((s) => s.requiresSingleBed)
    .map((s) => ({
      stAdmNo: s.stAdmNo,
      stName: s.stName,
      reason: "requires_single_bed",
    }));

  // Build bed pools (mutable queues)
  const primaryBeds =
    primaryCategory === BedCategory.single
      ? []
      : shuffle(
          bulkBeds.filter((b) => b.bedCategory === primaryCategory),
          seededRng
        );
  const fallback = fallbackCategory(primaryCategory);
  const fallbackBeds = fallback
    ? shuffle(
        bulkBeds.filter((b) => b.bedCategory === fallback),
        seededRng
      )
    : [];

  const orderedStudents = interleaveByStream(eligibleStudents, seededRng);
  const placed: AllocatedPair[] = [];
  const unplaced: AllocatorResult["unplaced"] = [...excludedSingleBed];

  for (const student of orderedStudents) {
    const bed = primaryBeds.shift() ?? fallbackBeds.shift();
    if (!bed) {
      unplaced.push({ stAdmNo: student.stAdmNo, stName: student.stName, reason: "no_vacant_beds" });
      continue;
    }
    placed.push({
      stAdmNo: student.stAdmNo,
      stName: student.stName,
      stream: student.stream,
      bedNo: bed.bedNo,
      dormCode: bed.dormCode,
      category: bed.bedCategory,
      isFallback: bed.bedCategory !== primaryCategory,
    });
  }

  const { repaired, violations } = repairStreamViolations(placed);

  return {
    seed: usedSeed,
    allocated: repaired,
    flaggedStreamViolations: violations,
    unplaced,
  };
}

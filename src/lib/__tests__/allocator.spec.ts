import { BedCategory } from "@prisma/client";
import {
  runAllocator,
  bedSuffix,
  allowedBedCategories,
  isBedCategoryAllowed,
  bedCategoryPreference,
  type AllocatorStudent,
  type AllocatorBed,
} from "@/lib/allocator";

function makeBeds(
  dormCode: string,
  prefix: string,
  count: number,
  category: BedCategory,
  startNum = 1
): AllocatorBed[] {
  return Array.from({ length: count }, (_, i) => ({
    bedNo: `${prefix}-${String(startNum + i).padStart(3, "0")}`,
    dormCode,
    bedCategory: category,
  }));
}

describe("runAllocator()", () => {
  it("interleaves students round-robin across streams", () => {
    const students: AllocatorStudent[] = [
      { stAdmNo: "DEMO-001", stName: "Student S1", stream: "S" },
      { stAdmNo: "DEMO-002", stName: "Student S2", stream: "S" },
      { stAdmNo: "DEMO-003", stName: "Student N1", stream: "N" },
      { stAdmNo: "DEMO-004", stName: "Student N2", stream: "N" },
      { stAdmNo: "DEMO-005", stName: "Student L1", stream: "L" },
      { stAdmNo: "DEMO-006", stName: "Student L2", stream: "L" },
    ];
    const beds = makeBeds("DEMO_NORTH", "DN", 12, BedCategory.lower_odd);

    const result = runAllocator(students, beds, BedCategory.lower_odd, 42);

    expect(result.allocated).toHaveLength(6);
    expect(result.unplaced).toHaveLength(0);

    // Round-robin: first 3 entries contain one from each stream; next 3 contain one from each
    const firstRoundStreams = new Set(result.allocated.slice(0, 3).map((a) => a.stream));
    const secondRoundStreams = new Set(result.allocated.slice(3, 6).map((a) => a.stream));
    expect(firstRoundStreams).toEqual(new Set(["S", "N", "L"]));
    expect(secondRoundStreams).toEqual(new Set(["S", "N", "L"]));
  });

  it("falls back from lower_odd to upper_even when lower_odd beds are exhausted, never using single beds", () => {
    const students: AllocatorStudent[] = [
      { stAdmNo: "DEMO-001", stName: "Student 1", stream: "S" },
      { stAdmNo: "DEMO-002", stName: "Student 2", stream: "N" },
      { stAdmNo: "DEMO-003", stName: "Student 3", stream: "L" },
      { stAdmNo: "DEMO-004", stName: "Student 4", stream: "B" },
    ];
    const beds: AllocatorBed[] = [
      { bedNo: "DN-001", dormCode: "DEMO_NORTH", bedCategory: BedCategory.lower_odd },
      { bedNo: "DN-002", dormCode: "DEMO_NORTH", bedCategory: BedCategory.upper_even },
      { bedNo: "DN-004", dormCode: "DEMO_NORTH", bedCategory: BedCategory.upper_even },
      { bedNo: "DN-099", dormCode: "DEMO_NORTH", bedCategory: BedCategory.single },
    ];

    const result = runAllocator(students, beds, BedCategory.lower_odd, 7);

    // 1 primary + 2 fallback = 3 allocated; 1 unplaced because single bed is never used as fallback
    expect(result.allocated).toHaveLength(3);
    expect(result.allocated.filter((a) => a.category === BedCategory.lower_odd)).toHaveLength(1);
    expect(result.allocated.filter((a) => a.category === BedCategory.upper_even)).toHaveLength(2);
    expect(result.allocated.filter((a) => a.isFallback)).toHaveLength(2);
    expect(result.allocated.some((a) => a.category === BedCategory.single)).toBe(false);
    expect(result.unplaced).toHaveLength(1);
    expect(result.unplaced[0].reason).toBe("no_vacant_beds");
  });

  it("keeps same-stream students at least 3 bed numbers apart within a dorm when valid swaps exist", () => {
    const students: AllocatorStudent[] = [
      { stAdmNo: "DEMO-001", stName: "S1", stream: "S" },
      { stAdmNo: "DEMO-002", stName: "S2", stream: "S" },
      { stAdmNo: "DEMO-003", stName: "N1", stream: "N" },
      { stAdmNo: "DEMO-004", stName: "N2", stream: "N" },
      { stAdmNo: "DEMO-005", stName: "L1", stream: "L" },
      { stAdmNo: "DEMO-006", stName: "L2", stream: "L" },
    ];
    // 10 beds in a single dorm so valid non-adjacent placements exist
    const beds = makeBeds("DEMO_NORTH", "DN", 10, BedCategory.lower_odd);

    const result = runAllocator(students, beds, BedCategory.lower_odd, 12345);

    expect(result.allocated).toHaveLength(6);
    expect(result.flaggedStreamViolations).toHaveLength(0);

    // Verify invariant directly across all same-stream pairs in the dorm
    for (let i = 0; i < result.allocated.length; i++) {
      for (let j = i + 1; j < result.allocated.length; j++) {
        const a = result.allocated[i];
        const b = result.allocated[j];
        if (a.dormCode === b.dormCode && a.stream === b.stream) {
          expect(Math.abs(bedSuffix(a.bedNo) - bedSuffix(b.bedNo))).toBeGreaterThanOrEqual(3);
        }
      }
    }
  });

  it("never auto-allocates students flagged requiresSingleBed", () => {
    const students: AllocatorStudent[] = [
      { stAdmNo: "DEMO-001", stName: "Regular Student", stream: "S", requiresSingleBed: false },
      { stAdmNo: "DEMO-002", stName: "Special Student", stream: "N", requiresSingleBed: true },
    ];
    const beds: AllocatorBed[] = [
      { bedNo: "DN-001", dormCode: "DEMO_NORTH", bedCategory: BedCategory.lower_odd },
      { bedNo: "DN-002", dormCode: "DEMO_NORTH", bedCategory: BedCategory.single },
    ];

    const result = runAllocator(students, beds, BedCategory.lower_odd, 99);

    expect(result.allocated).toHaveLength(1);
    expect(result.allocated[0].stAdmNo).toBe("DEMO-001");
    expect(result.unplaced).toEqual([
      { stAdmNo: "DEMO-002", stName: "Special Student", reason: "requires_single_bed" },
    ]);
  });

  it("returns an unplaced-students report when beds are insufficient", () => {
    const students: AllocatorStudent[] = Array.from({ length: 5 }, (_, i) => ({
      stAdmNo: `DEMO-${i + 1}`,
      stName: `Student ${i + 1}`,
      stream: ["S", "N", "L"][i % 3],
    }));
    const beds = makeBeds("DEMO_NORTH", "DN", 3, BedCategory.lower_odd);

    const result = runAllocator(students, beds, BedCategory.lower_odd, 11);

    expect(result.allocated).toHaveLength(3);
    expect(result.unplaced).toHaveLength(2);
    for (const u of result.unplaced) {
      expect(u.reason).toBe("no_vacant_beds");
    }
  });

  it("produces identical output twice for a fixed seed and injectable rng", () => {
    const students: AllocatorStudent[] = Array.from({ length: 12 }, (_, i) => ({
      stAdmNo: `DEMO-${String(i + 1).padStart(3, "0")}`,
      stName: `Demo ${i + 1}`,
      stream: ["S", "N", "L", "B"][i % 4],
    }));
    const beds = [
      ...makeBeds("DEMO_NORTH", "DN", 8, BedCategory.lower_odd),
      ...makeBeds("DEMO_EAST", "DE", 6, BedCategory.upper_even),
    ];

    const run1 = runAllocator(students, beds, BedCategory.lower_odd, 202604);
    const run2 = runAllocator(students, beds, BedCategory.lower_odd, 202604);
    expect(run1).toEqual(run2);

    // Injectable rng deterministically picks the same seed when seed arg is omitted
    const fixedRng = () => 0.25;
    const rngRun1 = runAllocator(students, beds, BedCategory.lower_odd, undefined, fixedRng);
    const rngRun2 = runAllocator(students, beds, BedCategory.lower_odd, undefined, fixedRng);
    expect(rngRun1).toEqual(rngRun2);
    expect(rngRun1.seed).toBe(Math.floor(0.25 * 2 ** 31));
  });

  it("applies no cross-dorm constraint for same-stream students in different dorms", () => {
    const students: AllocatorStudent[] = [
      { stAdmNo: "DEMO-001", stName: "S1", stream: "S" },
      { stAdmNo: "DEMO-002", stName: "S2", stream: "S" },
    ];
    // Identical trailing bed number (001) across two different dorms
    const beds: AllocatorBed[] = [
      { bedNo: "DN-001", dormCode: "DEMO_NORTH", bedCategory: BedCategory.lower_odd },
      { bedNo: "DE-001", dormCode: "DEMO_EAST", bedCategory: BedCategory.lower_odd },
    ];

    const result = runAllocator(students, beds, BedCategory.lower_odd, 55);

    expect(result.allocated).toHaveLength(2);
    expect(result.flaggedStreamViolations).toHaveLength(0);
  });
});

describe("special-student bed rule helpers", () => {
  it("allowedBedCategories: special students get single then lower_odd, never upper_even", () => {
    expect(allowedBedCategories(true)).toEqual([BedCategory.single, BedCategory.lower_odd]);
  });

  it("allowedBedCategories: regular students get lower_odd/upper_even, never single", () => {
    expect(allowedBedCategories(false)).toEqual([BedCategory.lower_odd, BedCategory.upper_even]);
  });

  it("isBedCategoryAllowed enforces the rule for both student kinds", () => {
    expect(isBedCategoryAllowed(true, BedCategory.single)).toBe(true);
    expect(isBedCategoryAllowed(true, BedCategory.lower_odd)).toBe(true);
    expect(isBedCategoryAllowed(true, BedCategory.upper_even)).toBe(false);
    expect(isBedCategoryAllowed(false, BedCategory.single)).toBe(false);
    expect(isBedCategoryAllowed(false, BedCategory.lower_odd)).toBe(true);
    expect(isBedCategoryAllowed(false, BedCategory.upper_even)).toBe(true);
  });

  it("bedCategoryPreference ranks single before lower_odd for special students", () => {
    expect(bedCategoryPreference(true, BedCategory.single)).toBeLessThan(
      bedCategoryPreference(true, BedCategory.lower_odd)
    );
    expect(bedCategoryPreference(true, BedCategory.lower_odd)).toBeLessThan(
      bedCategoryPreference(true, BedCategory.upper_even)
    );
  });
});

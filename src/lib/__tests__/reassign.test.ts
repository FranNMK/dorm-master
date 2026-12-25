import { proposeReassignments, defaultReassignCategory, type ReassignSelected, type ReassignBed } from "../reassign";

const student = (
  assignId: number,
  currentCategory: ReassignSelected["currentCategory"],
  requiresSingleBed = false,
  currentDormCode = "D1"
): ReassignSelected => ({
  assignId,
  stAdmNo: `S${assignId}`,
  stName: `Student ${assignId}`,
  requiresSingleBed,
  currentCategory,
  currentDormCode,
});

const bed = (bedNo: string, bedCategory: ReassignBed["bedCategory"]): ReassignBed => ({ bedNo, bedCategory });

const TARGET_BEDS: ReassignBed[] = [
  bed("T-001", "lower_odd"),
  bed("T-002", "upper_even"),
  bed("T-003", "lower_odd"),
  bed("T-004", "upper_even"),
  bed("T-005", "single"),
];

describe("proposeReassignments", () => {
  it("keeps lower as lower and upper as upper by default", () => {
    const [a, b] = proposeReassignments(
      [student(1, "lower_odd"), student(2, "upper_even")],
      TARGET_BEDS,
      "D2"
    );
    expect(a).toMatchObject({ bedNo: "T-001", category: "lower_odd" });
    expect(b).toMatchObject({ bedNo: "T-002", category: "upper_even" });
  });

  it("never proposes the same bed twice", () => {
    const res = proposeReassignments(
      [student(1, "lower_odd"), student(2, "lower_odd"), student(3, "lower_odd")],
      TARGET_BEDS,
      "D2"
    );
    expect(res[0].bedNo).toBe("T-001");
    expect(res[1].bedNo).toBe("T-003");
    expect(res[2].bedNo).toBeNull();
    expect(res[2].reason).toBe("no_vacant_bed");
    const beds = res.map((r) => r.bedNo).filter(Boolean);
    expect(new Set(beds).size).toBe(beds.length);
  });

  it("flags a shortage instead of switching category for a regular student", () => {
    const [r] = proposeReassignments([student(1, "upper_even")], [bed("T-001", "lower_odd")], "D2");
    expect(r.bedNo).toBeNull();
    expect(r.reason).toBe("no_vacant_bed");
    expect(r.category).toBe("upper_even");
  });

  it("applies a per-student override and re-proposes from that category", () => {
    const [r] = proposeReassignments([student(1, "lower_odd")], TARGET_BEDS, "D2", { 1: "upper_even" });
    expect(r).toMatchObject({ bedNo: "T-002", category: "upper_even" });
  });

  it("ignores an override the student is not allowed to use", () => {
    const [normal] = proposeReassignments([student(1, "lower_odd")], TARGET_BEDS, "D2", { 1: "single" });
    expect(normal).toMatchObject({ category: "lower_odd", bedNo: "T-001" });
    const [special] = proposeReassignments([student(2, "lower_odd", true)], TARGET_BEDS, "D2", { 2: "upper_even" });
    expect(special.category).not.toBe("upper_even");
  });

  describe("special students", () => {
    it("never offers upper_even in allowedCategories", () => {
      const [r] = proposeReassignments([student(1, "upper_even", true)], TARGET_BEDS, "D2");
      expect(r.allowedCategories).toEqual(["single", "lower_odd"]);
    });

    it("prefers a single bed, even when coming from upper", () => {
      const [r] = proposeReassignments([student(1, "upper_even", true)], TARGET_BEDS, "D2");
      expect(r).toMatchObject({ bedNo: "T-005", category: "single" });
    });

    it("keeps lower when currently lower and a lower bed is free", () => {
      const [r] = proposeReassignments([student(1, "lower_odd", true)], TARGET_BEDS, "D2");
      expect(r).toMatchObject({ bedNo: "T-001", category: "lower_odd" });
    });

    it("falls back from single to lower_odd when no single bed is vacant", () => {
      const beds = [bed("T-001", "lower_odd"), bed("T-002", "upper_even")];
      const [r] = proposeReassignments([student(1, "single", true)], beds, "D2");
      expect(r).toMatchObject({ bedNo: "T-001", category: "lower_odd" });
    });

    it("is blocked (never upper) when only upper beds are vacant", () => {
      const [r] = proposeReassignments([student(1, "lower_odd", true)], [bed("T-002", "upper_even")], "D2");
      expect(r.bedNo).toBeNull();
      expect(r.reason).toBe("no_vacant_bed");
    });

    it("an explicit override is honoured exactly (no silent fallback)", () => {
      const beds = [bed("T-001", "lower_odd")];
      const [r] = proposeReassignments([student(1, "lower_odd", true)], beds, "D2", { 1: "single" });
      expect(r.category).toBe("single");
      expect(r.bedNo).toBeNull();
    });
  });

  it("non-special students are never given single beds", () => {
    const [r] = proposeReassignments([student(1, "single")], [bed("T-005", "single")], "D2");
    expect(r.bedNo).toBeNull();
    expect(r.allowedCategories).not.toContain("single");
  });

  it("blocks students who are already in the target dorm", () => {
    const [r] = proposeReassignments([student(1, "lower_odd", false, "D2")], TARGET_BEDS, "D2");
    expect(r.bedNo).toBeNull();
    expect(r.reason).toBe("same_dorm");
  });

  it("does not consume beds for same-dorm students", () => {
    const res = proposeReassignments(
      [student(1, "lower_odd", false, "D2"), student(2, "lower_odd")],
      TARGET_BEDS,
      "D2"
    );
    expect(res[1].bedNo).toBe("T-001");
  });

  it("hands out the lowest bed numbers first regardless of input order", () => {
    const beds = [bed("T-010", "lower_odd"), bed("T-002", "lower_odd"), bed("T-005", "lower_odd")];
    const res = proposeReassignments([student(1, "lower_odd"), student(2, "lower_odd")], beds, "D2");
    expect(res.map((r) => r.bedNo)).toEqual(["T-002", "T-005"]);
  });
});

describe("defaultReassignCategory", () => {
  it("keeps an allowed current category", () => {
    expect(defaultReassignCategory(false, "upper_even")).toBe("upper_even");
    expect(defaultReassignCategory(true, "single")).toBe("single");
    expect(defaultReassignCategory(true, "lower_odd")).toBe("lower_odd");
  });

  it("moves a special student off upper_even to their top preference", () => {
    expect(defaultReassignCategory(true, "upper_even")).toBe("single");
  });

  it("moves a regular student off single to their top preference", () => {
    expect(defaultReassignCategory(false, "single")).toBe("lower_odd");
  });
});

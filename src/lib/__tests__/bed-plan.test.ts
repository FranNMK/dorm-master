import { planBedCategories, planBulkBeds } from "@/lib/bed-plan";

describe("planBedCategories()", () => {
  it("0 existing + 11 new: alternates and the 11th (odd total) is single", () => {
    const r = planBedCategories(0, 11);
    expect(r).toHaveLength(11);
    expect(r.slice(0, 10)).toEqual(
      Array.from({ length: 10 }, (_, i) => (i % 2 === 0 ? "lower_odd" : "upper_even")),
    );
    expect(r[10]).toBe("single");
  });

  it("10 existing + 1 new: position 11 is the odd last bed -> single", () => {
    expect(planBedCategories(10, 1)).toEqual(["single"]);
  });

  it("11 existing + 1 new: position 12 is even -> upper_even (old single untouched)", () => {
    expect(planBedCategories(11, 1)).toEqual(["upper_even"]);
  });

  it("4 existing + 3 new: positions 5,6,7 -> lower, upper, single", () => {
    expect(planBedCategories(4, 3)).toEqual(["lower_odd", "upper_even", "single"]);
  });

  it("even final total has no single", () => {
    expect(planBedCategories(0, 4)).toEqual(["lower_odd", "upper_even", "lower_odd", "upper_even"]);
    expect(planBedCategories(3, 3)).toEqual(["upper_even", "lower_odd", "upper_even"]);
  });

  it("0 existing + 1 new is a single bed", () => {
    expect(planBedCategories(0, 1)).toEqual(["single"]);
  });

  it("a larger finalTotal suppresses single on a non-final row", () => {
    expect(planBedCategories(0, 3, 4)).toEqual(["lower_odd", "upper_even", "lower_odd"]);
  });
});

describe("planBulkBeds()", () => {
  const row = (over: Partial<{ cubeId: number; prefix: string; count: number; singleOnly: boolean }> = {}) => ({
    cubeId: 1,
    prefix: "abc",
    count: 2,
    singleOnly: false,
    ...over,
  });

  it("uppercases the prefix and continues after the highest existing number", () => {
    const [beds] = planBulkBeds([row()], { 1: 0 }, { ABC: 7 });
    expect(beds.map((b) => b.bedNo)).toEqual(["ABC-008", "ABC-009"]);
  });

  it("numbers sequentially across rows that share a prefix", () => {
    const [a, b] = planBulkBeds([row({ cubeId: 1 }), row({ cubeId: 2, count: 3 })], {}, {});
    expect(a.map((x) => x.bedNo)).toEqual(["ABC-001", "ABC-002"]);
    expect(b.map((x) => x.bedNo)).toEqual(["ABC-003", "ABC-004", "ABC-005"]);
  });

  it("continues cube parity across rows sharing a cube, in row order", () => {
    const [a, b] = planBulkBeds(
      [row({ count: 3, prefix: "A" }), row({ count: 2, prefix: "B" })],
      { 1: 0 },
      {},
    );
    expect(a.map((x) => x.bedCategory)).toEqual(["lower_odd", "upper_even", "lower_odd"]);
    // total 5 (odd): positions 4,5 -> upper_even, single
    expect(b.map((x) => x.bedCategory)).toEqual(["upper_even", "single"]);
  });

  it("single-only rows make every bed single", () => {
    const [beds] = planBulkBeds([row({ singleOnly: true, count: 3 })], { 1: 5 }, {});
    expect(beds.map((x) => x.bedCategory)).toEqual(["single", "single", "single"]);
  });

  it("uses existing cube counts for parity", () => {
    const [beds] = planBulkBeds([row({ count: 3 })], { 1: 4 }, {});
    expect(beds.map((x) => x.bedCategory)).toEqual(["lower_odd", "upper_even", "single"]);
  });
});

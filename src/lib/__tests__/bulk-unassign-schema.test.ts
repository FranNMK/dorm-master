import { bulkUnassignSchema, MAX_BULK_UNASSIGN_IDS } from "@/lib/validators";

describe("bulkUnassignSchema", () => {
  it("accepts assignIds and de-duplicates them", () => {
    const r = bulkUnassignSchema.safeParse({ assignIds: [1, 2, 2, "3"] });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.assignIds).toEqual([1, 2, 3]);
  });

  it("accepts all:true with optional filters", () => {
    const r = bulkUnassignSchema.safeParse({ all: true, filters: { dormCode: "D1", class: "F3", yearId: "2" } });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.filters).toEqual({ dormCode: "D1", class: "F3", yearId: 2 });
  });

  it("accepts all:true with no filters", () => {
    expect(bulkUnassignSchema.safeParse({ all: true }).success).toBe(true);
  });

  it("rejects neither / both modes", () => {
    expect(bulkUnassignSchema.safeParse({}).success).toBe(false);
    expect(bulkUnassignSchema.safeParse({ assignIds: [1], all: true }).success).toBe(false);
  });

  it("rejects all:false", () => {
    expect(bulkUnassignSchema.safeParse({ all: false }).success).toBe(false);
  });

  it("rejects an empty or oversized assignIds array", () => {
    expect(bulkUnassignSchema.safeParse({ assignIds: [] }).success).toBe(false);
    const big = Array.from({ length: MAX_BULK_UNASSIGN_IDS + 1 }, (_, i) => i + 1);
    expect(bulkUnassignSchema.safeParse({ assignIds: big }).success).toBe(false);
  });

  it("rejects non-positive or non-integer ids", () => {
    expect(bulkUnassignSchema.safeParse({ assignIds: [0] }).success).toBe(false);
    expect(bulkUnassignSchema.safeParse({ assignIds: [1.5] }).success).toBe(false);
  });

  it("rejects filters combined with assignIds", () => {
    expect(bulkUnassignSchema.safeParse({ assignIds: [1], filters: { dormCode: "D1" } }).success).toBe(false);
  });
});

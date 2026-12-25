import { bulkDormsSchema, MAX_BULK_DORMS } from "@/lib/validators";

const row = (n: number, extra: Record<string, unknown> = {}) => ({
  dormCode: `D${n}`,
  dName: `Dorm ${n}`,
  patron: "Mr. Kamau",
  capacity: 10,
  ...extra,
});

describe("bulkDormsSchema", () => {
  it("accepts a single valid row", () => {
    expect(bulkDormsSchema.safeParse({ dorms: [row(1)] }).success).toBe(true);
  });

  it("accepts the maximum number of rows", () => {
    const dorms = Array.from({ length: MAX_BULK_DORMS }, (_, i) => row(i + 1));
    expect(bulkDormsSchema.safeParse({ dorms }).success).toBe(true);
  });

  it("rejects an empty array", () => {
    expect(bulkDormsSchema.safeParse({ dorms: [] }).success).toBe(false);
  });

  it("rejects more than the maximum number of rows", () => {
    const dorms = Array.from({ length: MAX_BULK_DORMS + 1 }, (_, i) => row(i + 1));
    expect(bulkDormsSchema.safeParse({ dorms }).success).toBe(false);
  });

  it("trims and uppercases dormCode, trims names, defaults capacity to 0", () => {
    const parsed = bulkDormsSchema.parse({
      dorms: [{ dormCode: "  dorm_a ", dName: " Simba ", patron: " Mr. K " }],
    });
    expect(parsed.dorms[0]).toEqual({
      dormCode: "DORM_A",
      dName: "Simba",
      patron: "Mr. K",
      capacity: 0,
    });
  });

  it.each(["dormCode", "dName", "patron"])("rejects a blank %s", (field) => {
    const result = bulkDormsSchema.safeParse({ dorms: [row(1, { [field]: "   " })] });
    expect(result.success).toBe(false);
  });

  it("rejects negative or fractional capacity", () => {
    expect(bulkDormsSchema.safeParse({ dorms: [row(1, { capacity: -1 })] }).success).toBe(false);
    expect(bulkDormsSchema.safeParse({ dorms: [row(1, { capacity: 1.5 })] }).success).toBe(false);
  });

  it("rejects duplicate dormCode in the payload (case-insensitive) and points at the second row", () => {
    const result = bulkDormsSchema.safeParse({
      dorms: [row(1, { dormCode: "dorm_a" }), row(2), row(3, { dormCode: "DORM_A" })],
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      const issue = result.error.issues.find((i) => i.message.includes("Duplicate"));
      expect(issue?.path).toEqual(["dorms", 2, "dormCode"]);
    }
  });
});

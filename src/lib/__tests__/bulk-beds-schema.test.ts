import { bulkBedsSchema, MAX_BULK_BED_ROWS } from "@/lib/validators";

const row = (extra: Record<string, unknown> = {}) => ({
  dormCode: "D1",
  cubeId: 1,
  count: 10,
  prefix: "abc",
  ...extra,
});

describe("bulkBedsSchema", () => {
  it("accepts a valid row, uppercases the prefix and defaults singleOnly to false", () => {
    const r = bulkBedsSchema.safeParse({ rows: [row()] });
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.rows[0].prefix).toBe("ABC");
      expect(r.data.rows[0].singleOnly).toBe(false);
    }
  });

  it("accepts the maximum number of rows and rejects one more", () => {
    const ok = Array.from({ length: MAX_BULK_BED_ROWS }, () => row());
    expect(bulkBedsSchema.safeParse({ rows: ok }).success).toBe(true);
    expect(bulkBedsSchema.safeParse({ rows: [...ok, row()] }).success).toBe(false);
  });

  it("rejects an empty rows array", () => {
    expect(bulkBedsSchema.safeParse({ rows: [] }).success).toBe(false);
  });

  it("enforces count 1–200", () => {
    expect(bulkBedsSchema.safeParse({ rows: [row({ count: 0 })] }).success).toBe(false);
    expect(bulkBedsSchema.safeParse({ rows: [row({ count: 201 })] }).success).toBe(false);
    expect(bulkBedsSchema.safeParse({ rows: [row({ count: 1 })] }).success).toBe(true);
    expect(bulkBedsSchema.safeParse({ rows: [row({ count: 200 })] }).success).toBe(true);
    expect(bulkBedsSchema.safeParse({ rows: [row({ count: 1.5 })] }).success).toBe(false);
  });

  it("rejects a blank prefix with a row-pathed issue", () => {
    const r = bulkBedsSchema.safeParse({ rows: [row(), row({ prefix: "  " })] });
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues[0].path).toEqual(["rows", 1, "prefix"]);
  });

  it("rejects missing dorm or cube", () => {
    expect(bulkBedsSchema.safeParse({ rows: [row({ dormCode: "" })] }).success).toBe(false);
    expect(bulkBedsSchema.safeParse({ rows: [row({ cubeId: 0 })] }).success).toBe(false);
  });
});

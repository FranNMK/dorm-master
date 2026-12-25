import { bulkPrefectsSchema, MAX_BULK_PREFECTS } from "@/lib/validators";

const row = (n: number, extra: Record<string, unknown> = {}) => ({
  stAdmNo: `ADM${n}`,
  roleName: `Role ${n}`,
  scope: "dormitory",
  ...extra,
});

const payload = (rows: unknown[], extra: Record<string, unknown> = {}) => ({ yearId: 1, rows, ...extra });

describe("bulkPrefectsSchema", () => {
  it("accepts a single valid row", () => {
    expect(bulkPrefectsSchema.safeParse(payload([row(1)])).success).toBe(true);
  });

  it("accepts the maximum number of rows", () => {
    const rows = Array.from({ length: MAX_BULK_PREFECTS }, (_, i) => row(i + 1));
    expect(bulkPrefectsSchema.safeParse(payload(rows)).success).toBe(true);
  });

  it("rejects an empty array", () => {
    expect(bulkPrefectsSchema.safeParse(payload([])).success).toBe(false);
  });

  it("rejects more than the maximum number of rows", () => {
    const rows = Array.from({ length: MAX_BULK_PREFECTS + 1 }, (_, i) => row(i + 1));
    expect(bulkPrefectsSchema.safeParse(payload(rows)).success).toBe(false);
  });

  it("trims stAdmNo and roleName and coerces yearId", () => {
    const parsed = bulkPrefectsSchema.parse({
      yearId: "3",
      rows: [{ stAdmNo: " A1 ", roleName: "  Head Boy ", scope: "both" }],
    });
    expect(parsed).toEqual({ yearId: 3, rows: [{ stAdmNo: "A1", roleName: "Head Boy", scope: "both" }] });
  });

  it.each(["stAdmNo", "roleName"])("rejects a blank %s", (field) => {
    expect(bulkPrefectsSchema.safeParse(payload([row(1, { [field]: "   " })])).success).toBe(false);
  });

  it("rejects an invalid scope and points at the row", () => {
    const result = bulkPrefectsSchema.safeParse(payload([row(1), row(2, { scope: "everything" })]));
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0].path).toEqual(["rows", 1, "scope"]);
  });

  it.each([undefined, 0, -1, 1.5, "abc"])("rejects an invalid yearId (%p)", (yearId) => {
    expect(bulkPrefectsSchema.safeParse({ yearId, rows: [row(1)] }).success).toBe(false);
  });

  it("does not reject duplicate (stAdmNo, roleName) rows; the route reports them per row", () => {
    expect(bulkPrefectsSchema.safeParse(payload([row(1), row(1)])).success).toBe(true);
  });
});

/**
 * Unit tests for src/lib/students/bulk-validation.ts
 *
 * These tests cover pure functions only — no I/O, no mocks needed.
 *
 * KNOWN GAP (documented, not fixed):
 *   validateBulkRows() does not detect within-file duplicate admission numbers.
 *   Two rows with the same stAdmNo both pass validation and appear in validRows.
 *   The route then passes both to createMany({ skipDuplicates: true }) which
 *   silently inserts the first and drops the second without counting it in
 *   skipped or errors. This is current behaviour; tests below prove it.
 *   See: docs/TEST_REPORT.md § Known gaps.
 *
 *   Proposed minimal fix (not applied here, awaiting approval):
 *     Inside validateBulkRows, track a seenInFile Set<string>. If admNo is
 *     already in that set, push an error (reason: "ADMNO already in this
 *     upload — only the first occurrence is kept") and skip the row.
 *     The first occurrence is kept; later ones are errors. This is a
 *     behaviour change and must be confirmed before applying.
 */

import {
  validateBulkRows,
  findDuplicateRows,
  CBC_CLASSES,
  ASSESSMENT_REQUIRED_CLASSES,
  type ValidatedRow,
} from "../students/bulk-validation";

// ─── validateBulkRows ────────────────────────────────────────────────────────

describe("validateBulkRows", () => {
  describe("empty rows", () => {
    it("returns empty validRows and empty errors for an empty array", () => {
      const result = validateBulkRows([], "F3");
      expect(result.validRows).toHaveLength(0);
      expect(result.errors).toHaveLength(0);
    });
  });

  describe("required field checks", () => {
    it("rejects a row with missing stAdmNo", () => {
      const result = validateBulkRows(
        [{ stAdmNo: "", stName: "Alice", stream: "East" }],
        "F3"
      );
      expect(result.validRows).toHaveLength(0);
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0].reason).toBe("ADMNO is missing");
      expect(result.errors[0].row).toBe(1);
    });

    it("rejects a row with whitespace-only stAdmNo", () => {
      const result = validateBulkRows(
        [{ stAdmNo: "   ", stName: "Alice", stream: "East" }],
        "F3"
      );
      expect(result.validRows).toHaveLength(0);
      expect(result.errors[0].reason).toBe("ADMNO is missing");
    });

    it("rejects a row with missing stName", () => {
      const result = validateBulkRows(
        [{ stAdmNo: "ADM001", stName: "", stream: "East" }],
        "F3"
      );
      expect(result.validRows).toHaveLength(0);
      expect(result.errors[0].reason).toBe("NAME is missing");
    });

    it("rejects a row with missing stream", () => {
      const result = validateBulkRows(
        [{ stAdmNo: "ADM001", stName: "Alice", stream: "" }],
        "F3"
      );
      expect(result.validRows).toHaveLength(0);
      expect(result.errors[0].reason).toBe("STREAM is missing");
    });

    it("trims whitespace from stAdmNo, stName, stream before validation", () => {
      const result = validateBulkRows(
        [{ stAdmNo: "  ADM001  ", stName: "  Alice  ", stream: "  East  " }],
        "F3"
      );
      expect(result.validRows).toHaveLength(1);
      expect(result.validRows[0].stAdmNo).toBe("ADM001");
      expect(result.validRows[0].stName).toBe("Alice");
      expect(result.validRows[0].stream).toBe("East");
    });

    it("assigns correct row numbers starting at 1", () => {
      const result = validateBulkRows(
        [
          { stAdmNo: "ADM001", stName: "Alice", stream: "East" },
          { stAdmNo: "", stName: "Bob", stream: "West" },
          { stAdmNo: "ADM003", stName: "Carol", stream: "North" },
        ],
        "F3"
      );
      expect(result.errors[0].row).toBe(2);
    });

    it("collects multiple errors across rows", () => {
      const result = validateBulkRows(
        [
          { stAdmNo: "", stName: "Alice", stream: "East" },
          { stAdmNo: "ADM002", stName: "", stream: "West" },
          { stAdmNo: "ADM003", stName: "Carol", stream: "" },
        ],
        "F3"
      );
      expect(result.errors).toHaveLength(3);
      expect(result.validRows).toHaveLength(0);
    });
  });

  describe("8-4-4 class rules (F3, F4)", () => {
    it("accepts a valid F3 row without assessmentNo", () => {
      const result = validateBulkRows(
        [{ stAdmNo: "ADM001", stName: "Alice", stream: "East" }],
        "F3"
      );
      expect(result.validRows).toHaveLength(1);
      expect(result.errors).toHaveLength(0);
    });

    it("accepts a valid F4 row without assessmentNo", () => {
      const result = validateBulkRows(
        [{ stAdmNo: "ADM001", stName: "Alice", stream: "West" }],
        "F4"
      );
      expect(result.validRows).toHaveLength(1);
    });

    it("does NOT require INDEX NUMBER (indexNo) for F3 — it is optional", () => {
      const result = validateBulkRows(
        [{ stAdmNo: "ADM001", stName: "Alice", stream: "East", indexNo: undefined }],
        "F3"
      );
      expect(result.validRows).toHaveLength(1);
    });

    it("passes indexNo through to validRows when provided", () => {
      const result = validateBulkRows(
        [{ stAdmNo: "ADM001", stName: "Alice", stream: "East", indexNo: "12345/2024" }],
        "F3"
      );
      expect(result.validRows[0].indexNo).toBe("12345/2024");
    });
  });

  describe("CBC class rules (G10, G11, G12)", () => {
    it("does NOT require assessmentNo for G10", () => {
      const result = validateBulkRows(
        [{ stAdmNo: "ADM001", stName: "Alice", stream: "East" }],
        "G10"
      );
      expect(result.validRows).toHaveLength(1);
      expect(result.errors).toHaveLength(0);
    });

    it("requires assessmentNo for G11 and rejects when missing", () => {
      const result = validateBulkRows(
        [{ stAdmNo: "ADM001", stName: "Alice", stream: "East" }],
        "G11"
      );
      expect(result.validRows).toHaveLength(0);
      expect(result.errors[0].reason).toBe("ASSESSMENT NO is required for G11 and G12");
    });

    it("requires assessmentNo for G12 and rejects when missing", () => {
      const result = validateBulkRows(
        [{ stAdmNo: "ADM001", stName: "Alice", stream: "East" }],
        "G12"
      );
      expect(result.validRows).toHaveLength(0);
      expect(result.errors[0].reason).toBe("ASSESSMENT NO is required for G11 and G12");
    });

    it("accepts a valid G11 row with assessmentNo", () => {
      const result = validateBulkRows(
        [{ stAdmNo: "ADM001", stName: "Alice", stream: "East", assessmentNo: "ASMT-001" }],
        "G11"
      );
      expect(result.validRows).toHaveLength(1);
    });

    it("accepts a valid G12 row with assessmentNo", () => {
      const result = validateBulkRows(
        [{ stAdmNo: "ADM001", stName: "Alice", stream: "East", assessmentNo: "ASMT-001" }],
        "G12"
      );
      expect(result.validRows).toHaveLength(1);
    });

    it("rejects whitespace-only assessmentNo for G11", () => {
      const result = validateBulkRows(
        [{ stAdmNo: "ADM001", stName: "Alice", stream: "East", assessmentNo: "   " }],
        "G11"
      );
      expect(result.validRows).toHaveLength(0);
      expect(result.errors[0].reason).toBe("ASSESSMENT NO is required for G11 and G12");
    });
  });

  describe("CBC_CLASSES and ASSESSMENT_REQUIRED_CLASSES exports", () => {
    it("CBC_CLASSES contains G10, G11, G12 but not F3 or F4", () => {
      expect(CBC_CLASSES.has("G10")).toBe(true);
      expect(CBC_CLASSES.has("G11")).toBe(true);
      expect(CBC_CLASSES.has("G12")).toBe(true);
      expect(CBC_CLASSES.has("F3")).toBe(false);
      expect(CBC_CLASSES.has("F4")).toBe(false);
    });

    it("ASSESSMENT_REQUIRED_CLASSES contains G11, G12 but not G10", () => {
      expect(ASSESSMENT_REQUIRED_CLASSES.has("G11")).toBe(true);
      expect(ASSESSMENT_REQUIRED_CLASSES.has("G12")).toBe(true);
      expect(ASSESSMENT_REQUIRED_CLASSES.has("G10")).toBe(false);
    });
  });

  // ─── KNOWN GAP: within-file duplicate detection ──────────────────────────
  describe("within-file duplicate admission numbers (KNOWN GAP — not detected)", () => {
    /**
     * CURRENT BEHAVIOUR (not a desired behaviour):
     *   validateBulkRows does NOT detect duplicates within the uploaded file.
     *   Both rows with the same stAdmNo pass validation and appear in validRows.
     *   The route then calls createMany({ skipDuplicates: true }) which silently
     *   inserts the first and drops the second — the second row is lost without
     *   being counted in skipped or added to errors.
     *
     * These tests document the current behaviour. When the fix is applied, they
     * will need to be updated.
     *
     * Proposed fix (awaiting approval):
     *   Track a seenInFile Set<string> inside validateBulkRows. If a row's
     *   stAdmNo is already in the set, push an error with reason
     *   "ADMNO already in this upload — only the first occurrence is kept"
     *   and skip the row (first occurrence kept, later ones become errors).
     */
    it("DOCUMENTS GAP: both rows with the same stAdmNo pass validateBulkRows (neither is flagged)", () => {
      const result = validateBulkRows(
        [
          { stAdmNo: "ADM001", stName: "Alice", stream: "East" },
          { stAdmNo: "ADM001", stName: "Alice Duplicate", stream: "West" },
        ],
        "F3"
      );
      // Both rows pass — this is the current (unfixed) behaviour
      expect(result.validRows).toHaveLength(2);
      expect(result.errors).toHaveLength(0);
      // Both have the same stAdmNo
      expect(result.validRows[0].stAdmNo).toBe("ADM001");
      expect(result.validRows[1].stAdmNo).toBe("ADM001");
    });

    it("DOCUMENTS GAP: findDuplicateRows does not filter within-file duplicates either (both appear in toInsert)", () => {
      // Simulate: DB has no existing students for this school
      const rows: ValidatedRow[] = [
        { stAdmNo: "ADM001", stName: "Alice", stream: "East" },
        { stAdmNo: "ADM001", stName: "Alice Duplicate", stream: "West" },
      ];
      const { toInsert, skippedCount } = findDuplicateRows(rows, []);
      // Both are passed through — createMany would silently drop the second
      expect(toInsert).toHaveLength(2);
      expect(skippedCount).toBe(0);
    });
  });

  describe("case sensitivity — current behaviour (no normalisation)", () => {
    it("treats 'ADM001' and 'adm001' as different admission numbers (no case normalisation)", () => {
      const result = validateBulkRows(
        [
          { stAdmNo: "ADM001", stName: "Alice", stream: "East" },
          { stAdmNo: "adm001", stName: "Alice Lower", stream: "East" },
        ],
        "F3"
      );
      // Both pass — the route and DB treat these as distinct
      expect(result.validRows).toHaveLength(2);
      expect(result.validRows[0].stAdmNo).toBe("ADM001");
      expect(result.validRows[1].stAdmNo).toBe("adm001");
    });
  });
});

// ─── findDuplicateRows ───────────────────────────────────────────────────────

describe("findDuplicateRows", () => {
  const makeRow = (stAdmNo: string): ValidatedRow => ({
    stAdmNo,
    stName: `Student ${stAdmNo}`,
    stream: "East",
  });

  it("returns all rows when existingAdmNos is empty", () => {
    const rows = [makeRow("ADM001"), makeRow("ADM002")];
    const { toInsert, skippedCount } = findDuplicateRows(rows, []);
    expect(toInsert).toHaveLength(2);
    expect(skippedCount).toBe(0);
  });

  it("filters out rows whose stAdmNo exists in the same school's DB", () => {
    const rows = [makeRow("ADM001"), makeRow("ADM002"), makeRow("ADM003")];
    const { toInsert, skippedCount } = findDuplicateRows(rows, ["ADM002"]);
    expect(toInsert.map((r) => r.stAdmNo)).toEqual(["ADM001", "ADM003"]);
    expect(skippedCount).toBe(1);
  });

  it("returns empty toInsert when all rows already exist", () => {
    const rows = [makeRow("ADM001"), makeRow("ADM002")];
    const { toInsert, skippedCount } = findDuplicateRows(rows, ["ADM001", "ADM002"]);
    expect(toInsert).toHaveLength(0);
    expect(skippedCount).toBe(2);
  });

  it(
    "TENANT SCOPING: same stAdmNo in a DIFFERENT school is not a duplicate " +
      "(existingAdmNos comes from tenantDb which is school-scoped)",
    () => {
      // School A has ADM001. School B uploads ADM001.
      // tenantDb(schoolB.id) would return an empty list for ADM001.
      // We simulate that by passing an empty existingAdmNos.
      const rows = [makeRow("ADM001")];
      const existingAdmNosForSchoolB: string[] = []; // ADM001 belongs to school A, not school B
      const { toInsert, skippedCount } = findDuplicateRows(rows, existingAdmNosForSchoolB);
      expect(toInsert).toHaveLength(1);
      expect(skippedCount).toBe(0);
      // Comment: tenantDb(schoolId) wraps every query with WHERE schoolId = ?
      // so a stAdmNo from another school never appears in existingAdmNos.
    }
  );

  it("skippedCount equals rows.length - toInsert.length", () => {
    const rows = [makeRow("A"), makeRow("B"), makeRow("C"), makeRow("D")];
    const { toInsert, skippedCount } = findDuplicateRows(rows, ["B", "D"]);
    expect(skippedCount).toBe(rows.length - toInsert.length);
    expect(skippedCount).toBe(2);
  });

  it("is case-sensitive (matches current DB behaviour — no normalisation)", () => {
    const rows = [makeRow("ADM001"), makeRow("adm001")];
    const { toInsert, skippedCount } = findDuplicateRows(rows, ["ADM001"]);
    // "adm001" is NOT considered a duplicate of "ADM001"
    expect(toInsert.map((r) => r.stAdmNo)).toEqual(["adm001"]);
    expect(skippedCount).toBe(1);
  });
});

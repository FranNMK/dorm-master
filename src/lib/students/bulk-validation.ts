/**
 * Pure row-validation helpers for the student bulk upload feature.
 *
 * These functions contain NO I/O and NO side-effects.
 * The route and any future UI can call them without a database handle.
 *
 * Design note — numeric admission numbers from Excel:
 *   The Zod schema (bulkStudentsSchema) uses z.string() for stAdmNo, so
 *   a numeric cell value arriving as a JS number is rejected by Zod with a
 *   400 before this code is reached. trim() is therefore always called on a
 *   string; it cannot throw on a non-string here.
 *
 * Design note — within-file duplicates:
 *   The current route does NOT detect duplicates within the uploaded file.
 *   Two rows with the same stAdmNo will both pass validateRow(); only the
 *   first will be inserted by createMany({ skipDuplicates: true }), and the
 *   second is silently lost (not counted in skipped, not in errors).
 *   findDuplicateRows() exposes this behaviour so callers can choose to flag
 *   it. The route behaviour is intentionally left unchanged by this extraction.
 *   See: docs/TEST_REPORT.md § Known gaps.
 *
 * Design note — case handling:
 *   The route trims stAdmNo but does NOT normalise case. Two rows whose
 *   stAdmNo values differ only by case are treated as distinct admission
 *   numbers. This module preserves that behaviour.
 */

export const CBC_CLASSES = new Set(["G10", "G11", "G12"]);
// G10 assessment number is optional — G11 and G12 require it
export const ASSESSMENT_REQUIRED_CLASSES = new Set(["G11", "G12"]);

export interface ValidatedRow {
  stAdmNo: string;
  stName: string;
  stream: string;
  indexNo?: string;
  assessmentNo?: string;
}

export interface RowError {
  row: number;
  stAdmNo: string;
  reason: string;
}

export interface ValidationResult {
  validRows: ValidatedRow[];
  errors: RowError[];
}

/**
 * Validate a single batch of raw rows against the class-specific rules.
 * Returns all valid rows and all validation errors.
 *
 * Rules checked:
 *   - stAdmNo must be non-empty after trim
 *   - stName must be non-empty after trim
 *   - stream must be non-empty after trim
 *   - assessmentNo required for G11 and G12; optional for G10; ignored for 8-4-4
 *
 * Does NOT check for duplicates — see findDuplicateRows().
 */
export function validateBulkRows(
  rows: Array<{
    stAdmNo?: string;
    stName?: string;
    stream?: string;
    indexNo?: string;
    assessmentNo?: string;
  }>,
  classCode: string
): ValidationResult {
  const errors: RowError[] = [];
  const validRows: ValidatedRow[] = [];

  rows.forEach((row, idx) => {
    const rowNum = idx + 1;
    const admNo = (row.stAdmNo ?? "").trim();
    const name = (row.stName ?? "").trim();
    const stream = (row.stream ?? "").trim();
    const assessmentNo = (row.assessmentNo ?? "").trim();

    if (!admNo) {
      errors.push({ row: rowNum, stAdmNo: admNo, reason: "ADMNO is missing" });
      return;
    }
    if (!name) {
      errors.push({ row: rowNum, stAdmNo: admNo, reason: "NAME is missing" });
      return;
    }
    if (!stream) {
      errors.push({ row: rowNum, stAdmNo: admNo, reason: "STREAM is missing" });
      return;
    }
    if (ASSESSMENT_REQUIRED_CLASSES.has(classCode) && !assessmentNo) {
      errors.push({
        row: rowNum,
        stAdmNo: admNo,
        reason: "ASSESSMENT NO is required for G11 and G12",
      });
      return;
    }

    validRows.push({
      stAdmNo: admNo,
      stName: name,
      stream,
      indexNo: row.indexNo,
      assessmentNo: assessmentNo || undefined,
    });
  });

  return { validRows, errors };
}

/**
 * Given an array of already-validated rows and a set of admission numbers
 * that already exist in the school's database, return the rows that are NOT
 * duplicates (i.e. the rows to insert).
 *
 * "Duplicates" here means: the stAdmNo already exists for this school in the
 * database. The route's tenantDb proxy ensures this is always school-scoped:
 * the same stAdmNo in a different school is a different record and will NOT
 * appear in existingAdmNos.
 *
 * Within-file duplicates (the same stAdmNo appearing twice in the upload) are
 * NOT filtered by this function — they would both survive and createMany with
 * skipDuplicates:true would silently drop the second one. Document and test
 * this known gap rather than silently changing behaviour.
 *
 * @param rows           - already-validated rows (output of validateBulkRows)
 * @param existingAdmNos - admission numbers fetched from DB for this school
 * @returns rows not in existingAdmNos, and the count of rows that were skipped
 */
export function findDuplicateRows(
  rows: ValidatedRow[],
  existingAdmNos: string[]
): { toInsert: ValidatedRow[]; skippedCount: number } {
  const existingSet = new Set(existingAdmNos);
  const toInsert = rows.filter((r) => !existingSet.has(r.stAdmNo));
  return { toInsert, skippedCount: rows.length - toInsert.length };
}

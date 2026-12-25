import { z } from "zod";
import { BedCategory, UserRole } from "@prisma/client";

const nonEmptyTrimmed = z.string().trim().min(1);

export const VALID_CLASSES = ["F3", "F4", "G10", "G11", "G12"] as const;

export const bulkPreviewSchema = z.object({
  classCode: nonEmptyTrimmed,
  yearId: z.coerce.number().int().positive(),
  primaryCategory: z.enum([BedCategory.lower_odd, BedCategory.upper_even, BedCategory.single]),
  dormCodes: z.array(nonEmptyTrimmed).optional(),
  seed: z.coerce.number().int().optional(),
});

export const allocatedPairSchema = z.object({
  stAdmNo: nonEmptyTrimmed,
  stName: nonEmptyTrimmed,
  stream: nonEmptyTrimmed,
  bedNo: nonEmptyTrimmed,
  dormCode: nonEmptyTrimmed,
  category: z.enum([BedCategory.lower_odd, BedCategory.upper_even, BedCategory.single]),
  isFallback: z.boolean(),
});

export const bulkCommitSchema = z.object({
  allocated: z.array(allocatedPairSchema).min(1, "allocated array and yearId are required"),
  yearId: z.coerce.number().int().positive(),
  seed: z.coerce.number().int().optional(),
  classCode: z.string().trim().optional(),
  primaryCategory: z.string().trim().optional(),
});

export const assignBedSchema = z.object({
  stAdmNo: nonEmptyTrimmed,
  bedNo: nonEmptyTrimmed,
  yearId: z.coerce.number().int().positive(),
});

export const promoteSchema = z.object({
  class: z.enum(VALID_CLASSES),
  stream: z.string().trim().min(1).optional(),
  yearId: z.coerce.number().int().positive().optional(),
  stAdmNo: z.array(nonEmptyTrimmed).optional(),
  confirmGraduated: z.boolean().optional().default(false),
});

export const demoteSchema = z.object({
  class: z.enum(VALID_CLASSES),
  stream: z.string().trim().min(1).optional(),
  yearId: z.coerce.number().int().positive().optional(),
  stAdmNo: z.array(nonEmptyTrimmed).optional(),
});

export const archiveSchema = z
  .object({
    class: z.enum(VALID_CLASSES).optional(),
    stream: z.string().trim().min(1).optional(),
    yearId: z.coerce.number().int().positive().optional(),
    stAdmNo: z.array(nonEmptyTrimmed).optional(),
  })
  .refine(
    (data) => Boolean(data.class || data.yearId || (data.stAdmNo && data.stAdmNo.length > 0)),
    { message: "At least one filter (class, yearId, or stAdmNo) is required" }
  );

export const bulkStudentsSchema = z.object({
  classCode: z.enum(VALID_CLASSES),
  yearId: z.number().int().positive(),
  rows: z
    .array(
      z.object({
        stAdmNo: z.string().optional().default(""),
        stName: z.string().optional().default(""),
        stream: z.string().optional().default(""),
        indexNo: z.string().optional(),
        assessmentNo: z.string().optional(),
      })
    )
    .min(1, "rows must be a non-empty array")
    .max(1000, "Maximum 1000 rows per upload"),
});

export const createUserSchema = z.object({
  email: z.string().trim().email("Valid email is required"),
  name: nonEmptyTrimmed,
  password: z.string().min(8, "Password must be at least 8 characters"),
  role: z.enum([UserRole.admin, UserRole.dorm_master, UserRole.unassigned]),
  dormScope: z.array(nonEmptyTrimmed).nullable().optional(),
});

export const updateUserSchema = z.object({
  role: z.enum([UserRole.admin, UserRole.dorm_master, UserRole.unassigned]).optional(),
  dormScope: z.array(nonEmptyTrimmed).nullable().optional(),
  name: nonEmptyTrimmed.optional(),
});

export const MAX_BULK_DORMS = 8;

const bulkDormRowSchema = z.object({
  dormCode: z
    .string()
    .trim()
    .min(1, "dormCode is required")
    .max(20, "dormCode must be at most 20 characters")
    .transform((s) => s.toUpperCase()),
  dName: z.string().trim().min(1, "dName is required").max(100, "dName must be at most 100 characters"),
  patron: z.string().trim().min(1, "patron is required").max(100, "patron must be at most 100 characters"),
  capacity: z.coerce.number().int("capacity must be a whole number").min(0, "capacity cannot be negative").optional().default(0),
});

/** 1–8 dorms; per-row rules mirror single dorm create; dormCode must be unique within the payload. */
export const bulkDormsSchema = z
  .object({
    dorms: z
      .array(bulkDormRowSchema)
      .min(1, "At least 1 dorm is required")
      .max(MAX_BULK_DORMS, `At most ${MAX_BULK_DORMS} dorms can be added at once`),
  })
  .superRefine((data, ctx) => {
    const seen = new Set<string>();
    data.dorms.forEach((row, i) => {
      if (seen.has(row.dormCode)) {
        ctx.addIssue({
          code: "custom",
          path: ["dorms", i, "dormCode"],
          message: `Duplicate dormCode "${row.dormCode}" in this form`,
        });
      }
      seen.add(row.dormCode);
    });
  });

export const MAX_BULK_BED_ROWS = 10;

const bulkBedRowSchema = z.object({
  dormCode: z.string().trim().min(1, "dormCode is required"),
  cubeId: z.coerce.number().int("cubeId must be a whole number").min(1, "cubeId is required"),
  count: z.coerce
    .number()
    .int("count must be a whole number")
    .min(1, "count must be at least 1")
    .max(200, "count must be at most 200"),
  prefix: z
    .string()
    .trim()
    .min(1, "prefix is required")
    .max(10, "prefix must be at most 10 characters")
    .transform((s) => s.toUpperCase()),
  singleOnly: z.boolean().optional().default(false),
});

/** 1–10 bed rows for POST /api/beds/bulk-multi (count 1–200 per row, non-empty prefix). */
export const bulkBedsSchema = z.object({
  rows: z
    .array(bulkBedRowSchema)
    .min(1, "At least 1 row is required")
    .max(MAX_BULK_BED_ROWS, `At most ${MAX_BULK_BED_ROWS} rows can be added at once`),
});

export const MAX_BULK_PREFECTS = 10;

const bulkPrefectRowSchema = z.object({
  stAdmNo: z.string().trim().min(1, "stAdmNo is required").max(20, "stAdmNo must be at most 20 characters"),
  roleName: z.string().trim().min(1, "roleName is required").max(100, "roleName must be at most 100 characters"),
  scope: z.enum(["dormitory", "tuition", "both"], {
    error: "scope must be 'dormitory', 'tuition', or 'both'",
  }),
});

/**
 * Body for POST /api/prefects/bulk: one academic year for the whole form plus 1–10 rows.
 * Duplicate (stAdmNo, roleName) pairs are NOT rejected here: the route reports them per row
 * (partial success) instead of failing the whole payload.
 */
export const bulkPrefectsSchema = z.object({
  yearId: z.coerce.number().int("yearId must be a whole number").positive("yearId is required"),
  rows: z
    .array(bulkPrefectRowSchema)
    .min(1, "At least 1 row is required")
    .max(MAX_BULK_PREFECTS, `At most ${MAX_BULK_PREFECTS} rows can be added at once`),
});

export const MAX_BULK_UNASSIGN_IDS = 500;

/**
 * Body for POST /api/allocation/bulk-unassign. Exactly one of:
 *  - `assignIds`: 1–500 specific allocation ids, or
 *  - `all: true` (+ optional `filters`): every active allocation matching the filters.
 */
export const bulkUnassignSchema = z
  .object({
    assignIds: z
      .array(z.coerce.number().int("assignId must be a whole number").positive("assignId must be positive"))
      .min(1, "Select at least 1 allocation")
      .max(MAX_BULK_UNASSIGN_IDS, `At most ${MAX_BULK_UNASSIGN_IDS} allocations can be selected at once`)
      .optional(),
    all: z.literal(true).optional(),
    filters: z
      .object({
        dormCode: z.string().trim().min(1).optional(),
        class: z.string().trim().min(1).optional(),
        yearId: z.coerce.number().int().positive().optional(),
      })
      .optional(),
  })
  .superRefine((val, ctx) => {
    const hasIds = val.assignIds !== undefined;
    const hasAll = val.all === true;
    if (hasIds === hasAll) {
      ctx.addIssue({
        code: "custom",
        path: ["assignIds"],
        message: "Provide either assignIds or { all: true }, not both or neither",
      });
    }
    if (hasIds && val.filters !== undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["filters"],
        message: "filters can only be used with { all: true }",
      });
    }
  })
  .transform((val) => ({
    ...val,
    assignIds: val.assignIds ? Array.from(new Set(val.assignIds)) : undefined,
  }));

export const MAX_BULK_REASSIGN = 500;

const bedCategoryEnum = z.enum([BedCategory.lower_odd, BedCategory.upper_even, BedCategory.single]);

/** Body for POST /api/allocation/bulk-reassign/preview (no writes). */
export const bulkReassignPreviewSchema = z.object({
  assignIds: z
    .array(z.coerce.number().int().positive())
    .min(1, "Select at least 1 allocation")
    .max(MAX_BULK_REASSIGN, `At most ${MAX_BULK_REASSIGN} allocations can be re-assigned at once`)
    .transform((ids) => Array.from(new Set(ids))),
  targetDormCode: z.string().trim().min(1, "Choose a target dorm"),
  /** assignId (as string key) -> category chosen in the dropdown. */
  overrides: z.record(z.string(), bedCategoryEnum).optional().default({}),
});

/** Body for POST /api/allocation/bulk-reassign/commit. */
export const bulkReassignCommitSchema = z.object({
  targetDormCode: z.string().trim().min(1, "Choose a target dorm"),
  moves: z
    .array(
      z.object({
        assignId: z.coerce.number().int().positive(),
        bedNo: z.string().trim().min(1),
      })
    )
    .min(1, "Nothing to re-assign")
    .max(MAX_BULK_REASSIGN, `At most ${MAX_BULK_REASSIGN} allocations can be re-assigned at once`),
});



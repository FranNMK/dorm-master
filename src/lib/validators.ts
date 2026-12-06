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

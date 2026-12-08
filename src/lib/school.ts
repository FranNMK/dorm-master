import { SchoolStatus } from "@prisma/client";
import { getTenantContext } from "./auth";
import { tenantDb } from "./db";

export interface CurrentSchool {
  id: number;
  name: string;
  slug: string;
  code: string;
  motto: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  status: SchoolStatus;
}

const SCHOOL_SELECT = {
  id: true,
  name: true,
  slug: true,
  code: true,
  motto: true,
  address: true,
  phone: true,
  email: true,
  status: true,
} as const;

/**
 * Fetches the authenticated user's School record from the database.
 * Accepts an optional `schoolId` when the caller already has `TenantContext`.
 * Returns null if unauthenticated or if the school does not exist.
 */
export async function getCurrentSchool(
  schoolId?: number
): Promise<CurrentSchool | null> {
  let resolvedId = schoolId;
  if (resolvedId === undefined) {
    const ctx = await getTenantContext();
    if (!ctx) return null;
    resolvedId = ctx.schoolId;
  }

  const db = tenantDb(resolvedId);
  return db.school.findUnique({
    where: { id: resolvedId },
    select: SCHOOL_SELECT,
  });
}

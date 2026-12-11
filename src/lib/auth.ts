/**
 * Server-side auth and tenant context helpers — custom session-based auth.
 */
// React.cache() is only available in React server environments (not Jest/jsdom).
// We fall back to a plain identity wrapper in non-server contexts.
import { cache as _reactCache } from "react";
const cache: typeof _reactCache =
  typeof _reactCache === "function" ? _reactCache : (fn: unknown) => fn as typeof fn;
import { NextRequest, NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import { getSession, SessionPayload } from "./session";
import { checkDormScope } from "./utils";
import { tenantDb, unsafeDb } from "./db";

export { checkDormScope };
export type { UserRole };

export interface TenantContext {
  userId: number;
  email: string;
  name: string;
  role: UserRole;
  schoolId: number;
  dormScope: string[] | null;
}

/**
 * Extract the role from the current session.
 * Returns "unassigned" if there is no valid session.
 */
export async function getSessionRole(): Promise<UserRole> {
  const session = await getSession();
  if (!session) return UserRole.unassigned;
  return session.role;
}

/**
 * Get the full session user object.
 * Returns null if not authenticated.
 */
export async function getSessionUser(): Promise<{
  userId: number;
  email: string;
  name: string;
  role: UserRole;
  schoolId: number | null;
} | null> {
  const session = await getSession();
  if (!session) return null;
  return {
    userId: session.userId,
    email: session.email,
    name: session.name,
    role: session.role,
    schoolId: typeof session.schoolId === "number" ? session.schoolId : null,
  };
}

/**
 * Require the caller to have one of the specified roles.
 * Returns a 401/403 NextResponse if unauthorized, or null if OK.
 */
export async function requireRole(
  allowedRoles: UserRole[]
): Promise<NextResponse | null> {
  const session = await getSession();

  if (!session) {
    return NextResponse.json(
      { error: "Unauthorized — please log in" },
      { status: 401 }
    );
  }

  if (
    (session.role === UserRole.admin || session.role === UserRole.dorm_master) &&
    (typeof session.schoolId !== "number" || session.schoolId <= 0)
  ) {
    return NextResponse.json(
      { error: "Unauthorized — session missing school context, please log in again" },
      { status: 401 }
    );
  }

  if (!allowedRoles.includes(session.role)) {
    return NextResponse.json(
      { error: "Forbidden — insufficient role" },
      { status: 403 }
    );
  }

  return null;
}

/**
 * Resolve the current caller's dorm scope from the database.
 * - Admin: returns null (unrestricted access to all dorms)
 * - Dorm Master: returns string[] of allowed dormCodes (empty array if none configured)
 * - Unauthenticated / unassigned: returns []
 */
export async function getSessionDormScope(
  req?: NextRequest
): Promise<string[] | null> {
  const session = await getSession(req);
  if (!session) return [];
  if (session.role === UserRole.admin) return null;
  if (session.role !== UserRole.dorm_master) return [];
  if (typeof session.schoolId !== "number" || session.schoolId <= 0) return [];

  const db = tenantDb(session.schoolId);
  const dbUser = await db.user.findUnique({
    where: { id: session.userId },
    select: { dormScope: true },
  });

  if (!Array.isArray(dbUser?.dormScope)) return [];
  return dbUser.dormScope.filter((d): d is string => typeof d === "string");
}

/**
 * Resolve the authenticated tenant context `{ userId, email, name, role, schoolId, dormScope }`.
 * Rejects sessions without a valid `schoolId` for `admin` and `dorm_master` (returns null,
 * forcing a re-login for legacy cookies).
 */
export async function getTenantContext(
  req?: NextRequest
): Promise<TenantContext | null> {
  const session = await getSession(req);
  if (!session) return null;

  if (
    session.role !== UserRole.admin &&
    session.role !== UserRole.dorm_master
  ) {
    return null;
  }

  if (typeof session.schoolId !== "number" || !Number.isInteger(session.schoolId) || session.schoolId <= 0) {
    return null;
  }

  // Check forceLogoutAt — if the school was force-logged-out after this session
  // was issued, treat the session as invalid (runs in Node.js, not Edge Runtime).
  const forceLogoutAt = await getSchoolForceLogoutAt(session.schoolId);
  if (forceLogoutAt != null) {
    const issuedAt = session.iat ? session.iat * 1000 : 0;
    if (issuedAt < forceLogoutAt.getTime()) {
      return null; // caller (requireTenantContext / layout) will redirect to /login
    }
  }

  let dormScope: string[] | null = null;
  if (session.role === UserRole.dorm_master) {
    const db = tenantDb(session.schoolId);
    const dbUser = await db.user.findUnique({
      where: { id: session.userId },
      select: { dormScope: true },
    });
    dormScope = Array.isArray(dbUser?.dormScope)
      ? dbUser.dormScope.filter((d): d is string => typeof d === "string")
      : [];
  }

  return {
    userId: session.userId,
    email: session.email,
    name: session.name,
    role: session.role,
    schoolId: session.schoolId,
    dormScope,
  };
}

/**
 * Convenience guard for API route handlers: validates session, schoolId, and role.
 * Returns `{ ctx }` on success or `{ error: NextResponse }` on failure.
 */
export async function requireTenantContext(
  allowedRoles: UserRole[] = [UserRole.admin, UserRole.dorm_master],
  req?: NextRequest
): Promise<{ ctx: TenantContext; error?: never } | { ctx?: never; error: NextResponse }> {
  const session = await getSession(req);
  if (!session) {
    return {
      error: NextResponse.json(
        { error: "Unauthorized — please log in" },
        { status: 401 }
      ),
    };
  }

  if (!allowedRoles.includes(session.role)) {
    return {
      error: NextResponse.json(
        { error: "Forbidden — insufficient role" },
        { status: 403 }
      ),
    };
  }

  const ctx = await getTenantContext(req);
  if (!ctx) {
    return {
      error: NextResponse.json(
        { error: "Unauthorized — please log in again" },
        { status: 401 }
      ),
    };
  }

  return { ctx };
}

/**
 * Guard for super-admin API route handlers.
 * Returns `{ session }` on success or `{ error: NextResponse }` on failure.
 */
export async function requireSuperAdmin(
  req?: NextRequest
): Promise<{ session: SessionPayload; error?: never } | { session?: never; error: NextResponse }> {
  const session = await getSession(req);
  if (!session) {
    return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }
  if (session.role !== UserRole.super_admin) {
    return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }
  return { session };
}

export { checkDormScope as checkDormScopeHelper };

// ── forceLogoutAt — per-request cache via React cache() ──────────────────
//
// React's cache() deduplicates calls within a single server request so we
// never fire more than one School.findUnique per request, regardless of how
// many route handlers call requireTenantContext in parallel.
//
// For the module-level invalidation used by the force-logout API route we
// also keep a lightweight in-memory TTL map so subsequent requests within
// 60 s skip the DB hit on a school that has never been force-logged-out.

const forceLogoutTtlCache = new Map<number, { value: Date | null; cachedAt: number }>();
const FORCE_LOGOUT_TTL_MS = 60 * 1_000; // 60 seconds

const _fetchForceLogoutAt = cache(async (schoolId: number): Promise<Date | null> => {
  // Check the TTL map first (survives across requests for 60 s)
  const now = Date.now();
  const entry = forceLogoutTtlCache.get(schoolId);
  if (entry && now - entry.cachedAt < FORCE_LOGOUT_TTL_MS) {
    return entry.value;
  }
  const school = await unsafeDb.school.findUnique({
    where: { id: schoolId },
    select: { forceLogoutAt: true },
  });
  const value = school?.forceLogoutAt ?? null;
  forceLogoutTtlCache.set(schoolId, { value, cachedAt: now });
  return value;
});

/**
 * Returns the `forceLogoutAt` timestamp for a school.
 * Deduped per-request (React cache) + 60-second TTL across requests.
 */
export async function getSchoolForceLogoutAt(schoolId: number): Promise<Date | null> {
  return _fetchForceLogoutAt(schoolId);
}

/**
 * Evicts the TTL cache entry for a school so force-logout takes effect
 * on the very next request rather than waiting for the 60 s TTL.
 */
export function clearForceLogoutCache(schoolId: number): void {
  forceLogoutTtlCache.delete(schoolId);
}


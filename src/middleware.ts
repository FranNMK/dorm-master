import { NextRequest, NextResponse } from "next/server";
import { getSession, clearSessionCookie } from "./lib/session";
import { getSchoolForceLogoutAt } from "./lib/auth";

/**
 * Route protection middleware — no Auth0.
 *
 * Protected paths: /dashboard/*, /api/* (except /api/auth/*)
 * Public paths: /, /about, /contact, /login, /api/auth/*
 *
 * Unauthenticated requests to protected paths → redirect to /login (HTML)
 *   or return 401 JSON (API routes).
 */
export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  const isApiRoute = pathname.startsWith("/api/");
  const isAuthApiRoute = pathname.startsWith("/api/auth/");
  const isDashboard = pathname.startsWith("/dashboard");
  const isSuperAdminPage = pathname.startsWith("/super-admin");
  const isSuperAdminApi = pathname.startsWith("/api/super-admin");

  // Let public API auth routes (login, logout, reset) pass through
  if (isAuthApiRoute) return NextResponse.next();

  // Protect /api/super-admin routes — must be checked before the generic API guard
  if (isSuperAdminApi) {
    const session = await getSession(request);
    if (!session || session.role !== "super_admin") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.next();
  }

  // Protected: dashboard pages and all other API routes
  if (isDashboard || (isApiRoute && !isAuthApiRoute)) {
    const session = await getSession(request);

    if (!session) {
      if (isApiRoute) {
        return NextResponse.json(
          { error: "Unauthorized — please log in" },
          { status: 401 }
        );
      }
      const loginUrl = new URL("/login", request.url);
      loginUrl.searchParams.set("from", pathname);
      return NextResponse.redirect(loginUrl);
    }

    // Block super_admin from /dashboard — they have no schoolId
    if (isDashboard && session.role === "super_admin") {
      return NextResponse.redirect(new URL("/super-admin", request.url));
    }

    // Check forceLogoutAt for school-scoped sessions
    if (session.schoolId != null) {
      const forceLogoutAt = await getSchoolForceLogoutAt(session.schoolId);
      if (forceLogoutAt != null) {
        // JWT iat is in seconds, forceLogoutAt is a Date
        const issuedAt = session.iat ? session.iat * 1000 : 0;
        if (issuedAt < forceLogoutAt.getTime()) {
          if (isApiRoute) {
            const res = NextResponse.json(
              { error: "Session invalidated. Please log in again." },
              { status: 401 }
            );
            clearSessionCookie(res);
            return res;
          } else {
            const res = NextResponse.redirect(
              new URL("/login?reason=session_invalidated", request.url)
            );
            clearSessionCookie(res);
            return res;
          }
        }
      }
    }
  }

  // Protect /super-admin pages — requires super_admin role
  if (isSuperAdminPage) {
    const session = await getSession(request);
    if (!session || session.role !== "super_admin") {
      return NextResponse.redirect(new URL("/login", request.url));
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt|api/auth/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};

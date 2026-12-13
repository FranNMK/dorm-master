import { NextRequest, NextResponse } from "next/server";
import { getSession } from "./lib/session";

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
  const isHealthRoute = pathname === "/api/health";
  const isDashboard = pathname.startsWith("/dashboard");
  const isSuperAdminPage = pathname.startsWith("/super-admin");
  const isSuperAdminApi = pathname.startsWith("/api/super-admin");

  // Let public API auth routes (login, logout, reset) pass through
  if (isAuthApiRoute) return NextResponse.next();

  // Let the public health check pass through without a session
  if (isHealthRoute) return NextResponse.next();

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
    // forceLogoutAt enforcement runs inside requireTenantContext (Node.js runtime)
    // and cannot be checked here (Edge Runtime has no PrismaClient access).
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

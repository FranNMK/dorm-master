/**
 * POST /api/auth/logout
 *
 * Clears the session cookie and redirects to /login.
 */
import { NextRequest, NextResponse } from "next/server";
import { clearSessionCookie, getSession } from "@/lib/session";
import { logger } from "@/lib/logger";

export async function POST(request: NextRequest) {
  const session = await getSession(request);
  if (session?.email) {
    logger.info("logout", { email: session.email });
  }
  const res = NextResponse.json({ ok: true });
  return clearSessionCookie(res);
}

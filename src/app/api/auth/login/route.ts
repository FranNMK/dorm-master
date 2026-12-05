/**
 * POST /api/auth/login
 *
 * Body: { email, password }
 * - Looks up the user in TiDB
 * - Verifies bcrypt password
 * - Creates a signed session JWT cookie
 * - Returns { ok: true, role, name }
 */
import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db";
import { createSessionCookie, setSessionCookie } from "@/lib/session";
import { UserRole } from "@prisma/client";
import { logger } from "@/lib/logger";

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => ({}));
  const { email, password } = body as { email?: string; password?: string };
  const ip = request.headers.get("x-forwarded-for") ?? request.headers.get("x-real-ip") ?? "unknown";

  if (!email?.trim() || !password) {
    return NextResponse.json(
      { error: "Email and password are required" },
      { status: 400 }
    );
  }

  const normalizedEmail = email.trim().toLowerCase();

  const user = await prisma.user.findUnique({
    where: { email: normalizedEmail },
  });

  // Always run bcrypt compare to prevent timing attacks
  const hashToCheck = user?.passwordHash ?? "$2a$12$invaliddummyhash.invaliddummy";
  const valid = await bcrypt.compare(password, hashToCheck);

  if (!user || !valid) {
    logger.warn("login_failed", { email: normalizedEmail, ip });
    return NextResponse.json(
      { error: "Invalid email or password" },
      { status: 401 }
    );
  }

  if (user.role === UserRole.unassigned) {
    logger.warn("login_unassigned_role", { email: normalizedEmail, ip });
    return NextResponse.json(
      { error: "Your account has not been assigned a role yet. Contact the administrator." },
      { status: 403 }
    );
  }

  const token = await createSessionCookie({
    userId: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
  });

  logger.info("login_success", { email: normalizedEmail, role: user.role, ip });

  const res = NextResponse.json({
    ok: true,
    role: user.role,
    name: user.name,
  });

  return setSessionCookie(res, token);
}

/**
 * Bootstrap script: create the platform super-admin account.
 *
 * This is the ONLY way to create a super_admin account.
 * It cannot be done through the web UI.
 *
 * Usage:
 *   ALLOW_WRITE=true \
 *   SUPER_ADMIN_EMAIL="frankmwash8121@gmail.com" \
 *   SUPER_ADMIN_PASSWORD="Admin@Sp2026." \
 *   npm run bootstrap:super-admin
 *
 * Guards:
 *   1. Refuses unless ALLOW_WRITE=true
 *   2. Requires SUPER_ADMIN_EMAIL and SUPER_ADMIN_PASSWORD env vars
 *   3. Password must be at least 12 characters
 *   4. Refuses if the email already exists in the database
 *   5. Prints only database host/name — never credentials
 */

import { loadEnvConfig } from "@next/env";
import { Prisma, PrismaClient, UserRole } from "@prisma/client";
import bcrypt from "bcryptjs";

function getDatabaseTarget(rawUrl: string): { host: string; database: string } {
  const parsed = new URL(rawUrl);
  return {
    host: parsed.host,
    database: parsed.pathname.replace(/^\//, "") || "(default)",
  };
}

async function main() {
  if (process.env.ALLOW_WRITE !== "true") {
    throw new Error(
      "Refusing to write: set ALLOW_WRITE=true to run this script."
    );
  }

  loadEnvConfig(process.cwd());

  const email = process.env.SUPER_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.SUPER_ADMIN_PASSWORD;

  if (!email) {
    throw new Error("SUPER_ADMIN_EMAIL must be set.");
  }
  if (!password) {
    throw new Error("SUPER_ADMIN_PASSWORD must be set.");
  }
  if (password.length < 12) {
    throw new Error("Password must be at least 12 characters.");
  }

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is not set.");
  }

  const target = getDatabaseTarget(databaseUrl);
  console.log(`Target database: host=${target.host} name=${target.database}`);

  const prisma = new PrismaClient();
  try {
    const existing = await prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });

    if (existing) {
      throw new Error(
        `A user with email ${email} already exists. No changes were made.`
      );
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const name = email.split("@")[0];
    await prisma.user.create({
      data: {
        email,
        name,
        passwordHash,
        role: UserRole.super_admin,
        schoolId: null,
        dormScope: Prisma.JsonNull,
      },
    });

    console.log(
      `Super-admin account created for ${email}. Keep these credentials safe.`
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(
    "Bootstrap failed:",
    error instanceof Error ? error.message : "Unexpected error."
  );
  process.exitCode = 1;
});

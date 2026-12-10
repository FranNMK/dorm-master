import { loadEnvConfig } from "@next/env";
import { PrismaClient, UserRole } from "@prisma/client";
import bcrypt from "bcryptjs";

function getDatabaseTarget(rawUrl: string): { host: string; database: string } {
  const parsed = new URL(rawUrl);
  return {
    host: parsed.host,
    database: parsed.pathname.replace(/^\//, "") || "(default)",
  };
}

async function main() {
  if (process.env.ALLOW_PASSWORD_RESET !== "true") {
    throw new Error(
      "Refusing to write: set ALLOW_PASSWORD_RESET=true to run this script."
    );
  }

  loadEnvConfig(process.cwd());

  const email = process.env.RESET_EMAIL?.trim().toLowerCase();
  const password = process.env.RESET_PASSWORD;
  if (!email || !password) {
    throw new Error("RESET_EMAIL and RESET_PASSWORD must be set.");
  }
  if (password.length < 8) {
    throw new Error("Password must be at least 8 characters.");
  }

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is not set.");
  }

  const target = getDatabaseTarget(databaseUrl);
  console.log(
    `Target database: host=${target.host} name=${target.database}`
  );

  const prisma = new PrismaClient();
  try {
    const user = await prisma.user.findUnique({
      where: { email },
      select: { id: true, email: true, role: true },
    });

    if (!user) {
      throw new Error(`No user found for ${email}. No changes were made.`);
    }
    if (user.role !== UserRole.admin) {
      throw new Error(
        `Refusing to reset ${email}: the account is not an admin. No changes were made.`
      );
    }

    const passwordHash = await bcrypt.hash(password, 12);
    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash, resetToken: null, resetExpiry: null },
    });

    console.log(`Password reset successfully for admin account ${user.email}.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(
    "Password reset failed:",
    error instanceof Error ? error.message : "Unexpected error."
  );
  process.exitCode = 1;
});

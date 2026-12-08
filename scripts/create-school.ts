/**
 * CLI script to onboard a new school and its initial admin user.
 *
 * Usage:
 *   ALLOW_WRITE=true npx ts-node scripts/create-school.ts \
 *     --name "Example High School" \
 *     --slug "example-high" \
 *     --admin-email "admin@example.ac.ke" \
 *     --admin-name "Jane Doe"
 *
 * Safety guards:
 *   - Requires ALLOW_WRITE=true
 *   - Prints only the database host and database name (never credentials)
 *   - Refuses duplicate slug, code, or admin email
 *   - Generates a random temporary password printed once to stdout (never logged)
 */
import { randomBytes } from "crypto";
import bcrypt from "bcryptjs";
import { UserRole } from "@prisma/client";
import { unsafeDb } from "../src/lib/db";

function parseArgs(argv: string[]): Record<string, string> {
  const result: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith("--")) {
      const key = arg.slice(2);
      const val = argv[i + 1];
      if (val && !val.startsWith("--")) {
        result[key] = val;
        i++;
      }
    }
  }
  return result;
}

function deriveSchoolCode(slug: string): string {
  const cleaned = slug.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
  return (cleaned || "SCHOOL").slice(0, 20);
}

async function main() {
  if (process.env.ALLOW_WRITE !== "true") {
    console.error("Refusing to write: set ALLOW_WRITE=true to run this script.");
    process.exit(1);
  }

  const args = parseArgs(process.argv.slice(2));
  const name = args["name"]?.trim();
  const slug = args["slug"]?.trim().toLowerCase();
  const adminEmail = args["admin-email"]?.trim().toLowerCase();
  const adminName = args["admin-name"]?.trim();
  const code = (args["code"]?.trim() || (slug ? deriveSchoolCode(slug) : "")).toUpperCase();

  if (!name || !slug || !adminEmail || !adminName) {
    console.error(
      "Missing required arguments. Usage: --name <name> --slug <slug> --admin-email <email> --admin-name <name>"
    );
    process.exit(1);
  }

  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) {
    console.error("DATABASE_URL is not set.");
    process.exit(1);
  }

  const parsed = new URL(dbUrl);
  const dbHost = parsed.host;
  const dbName = parsed.pathname.replace(/^\//, "");
  console.log(`Target database: host=${dbHost} name=${dbName}`);

  const [existingSlug, existingCode, existingEmail] = await Promise.all([
    unsafeDb.school.findUnique({ where: { slug } }),
    unsafeDb.school.findUnique({ where: { code } }),
    unsafeDb.user.findUnique({ where: { email: adminEmail } }),
  ]);

  if (existingSlug) {
    console.error(`Refusing: a school with slug "${slug}" already exists.`);
    process.exit(1);
  }
  if (existingCode) {
    console.error(`Refusing: a school with code "${code}" already exists.`);
    process.exit(1);
  }
  if (existingEmail) {
    console.error(`Refusing: a user with email "${adminEmail}" already exists.`);
    process.exit(1);
  }

  const temporaryPassword = randomBytes(12).toString("base64url");
  const passwordHash = await bcrypt.hash(temporaryPassword, 12);

  const { school, admin } = await unsafeDb.$transaction(async (tx) => {
    const createdSchool = await tx.school.create({
      data: {
        name,
        slug,
        code,
        status: "active",
      },
    });

    const createdAdmin = await tx.user.create({
      data: {
        schoolId: createdSchool.id,
        email: adminEmail,
        name: adminName,
        passwordHash,
        role: UserRole.admin,
      },
    });

    return { school: createdSchool, admin: createdAdmin };
  });

  console.log(`Created school "${school.name}" (id=${school.id}, slug=${school.slug}, code=${school.code}).`);
  console.log(`Created admin user "${admin.name}" (${admin.email}).`);
  console.log(`Temporary password (shown once): ${temporaryPassword}`);
  console.log("IMPORTANT: Instruct the operator to change this password at first login.");
}

main()
  .catch((err) => {
    console.error("Failed to create school:", err instanceof Error ? err.message : err);
    process.exit(1);
  })
  .finally(async () => {
    await unsafeDb.$disconnect();
  });

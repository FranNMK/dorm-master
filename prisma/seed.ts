/**
 * Idempotent demo database seed script.
 *
 * Safety guards:
 *   1. Refuses to run unless ALLOW_SEED=true
 *   2. Prints ONLY the database host and name (never credentials) before writing
 *   3. Uses upserts / find-or-create so re-running is safe and idempotent
 *   4. Uses DEMO_ADMIN_PASSWORD and DEMO_DORMMASTER_PASSWORD env vars
 *
 * Usage (disposable demo DB only):
 *   ALLOW_SEED=true DEMO_ADMIN_PASSWORD="..." DEMO_DORMMASTER_PASSWORD="..." npm run db:seed
 */
import { PrismaClient, BedCategory, BedStatus, UserRole, Prisma } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

const DEMO_YEAR_LABEL = "2025/2026";

const DEMO_SCHOOL = {
  name: "Demo School (Fictional)",
  slug: "demo",
  code: "DEMO",
  motto: "Fictional Demo School",
  adminEmail: "demo-admin@example.invalid",
  dmEmail: "demo-dm@example.invalid",
  studentPrefix: "Demo",
} as const;

const DEMO_DORMS = [
  { dormCode: "DEMO_NORTH", dName: "Demo North Hall", capacity: 30, patron: "Demo Patron North", prefix: "DN" },
  { dormCode: "DEMO_EAST", dName: "Demo East Hall", capacity: 30, patron: "Demo Patron East", prefix: "DE" },
] as const;

const CLASS_STREAMS: Array<{ cClass: string; streams: string[]; isCBC: boolean; asmRequired: boolean }> = [
  { cClass: "F3", streams: ["S", "N", "L"], isCBC: false, asmRequired: false },
  { cClass: "F4", streams: ["S", "N", "L"], isCBC: false, asmRequired: false },
  { cClass: "G10", streams: ["M", "B", "N"], isCBC: true, asmRequired: false },
  { cClass: "G11", streams: ["M", "B", "N"], isCBC: true, asmRequired: true },
  { cClass: "G12", streams: ["M", "B", "N"], isCBC: true, asmRequired: true },
];

function parseSafeDbTarget(rawUrl: string | undefined): { host: string; database: string } {
  if (!rawUrl) {
    throw new Error("DATABASE_URL is not set.");
  }
  const parsed = new URL(rawUrl);
  const host = parsed.hostname + (parsed.port ? `:${parsed.port}` : "");
  const database = parsed.pathname.replace(/^\//, "") || "(default)";
  return { host, database };
}

async function main() {
  if (process.env.ALLOW_SEED !== "true") {
    console.error("Refusing to seed: ALLOW_SEED must be set to 'true'.");
    process.exit(1);
  }

  const adminPassword = process.env.DEMO_ADMIN_PASSWORD;
  const dmPassword = process.env.DEMO_DORMMASTER_PASSWORD;
  if (!adminPassword || !dmPassword) {
    console.error("Refusing to seed: DEMO_ADMIN_PASSWORD and DEMO_DORMMASTER_PASSWORD must be set.");
    process.exit(1);
  }

  const { host, database } = parseSafeDbTarget(process.env.DATABASE_URL);
  console.log(`Seeding multi-tenant demo data into host=${host} database=${database}`);

  const [adminHash, dmHash] = await Promise.all([
    bcrypt.hash(adminPassword, 12),
    bcrypt.hash(dmPassword, 12),
  ]);

  const schoolCfg = DEMO_SCHOOL;

  const school = await prisma.school.upsert({
    where: { slug: schoolCfg.slug },
    update: { name: schoolCfg.name, motto: schoolCfg.motto, status: "active", enabledModules: ["dorm_management", "duty_roster"], studentQuota: 150 },
    create: {
      name: schoolCfg.name,
      slug: schoolCfg.slug,
      code: schoolCfg.code,
      motto: schoolCfg.motto,
      status: "active",
      enabledModules: ["dorm_management", "duty_roster"],
      studentQuota: 150,
    },
  });

  // 1. Academic Year (scoped per school)
  await prisma.academicYear.updateMany({
    where: { schoolId: school.id, isCurrent: true, NOT: { label: DEMO_YEAR_LABEL } },
    data: { isCurrent: false },
  });

  const academicYear = await prisma.academicYear.upsert({
    where: { schoolId_label: { schoolId: school.id, label: DEMO_YEAR_LABEL } },
    update: { isCurrent: true },
    create: { schoolId: school.id, label: DEMO_YEAR_LABEL, isCurrent: true },
  });

  // 2. Dorms, Cubes, and Beds
  for (const dorm of DEMO_DORMS) {
    await prisma.dorm.upsert({
      where: { schoolId_dormCode: { schoolId: school.id, dormCode: dorm.dormCode } },
      update: { dName: dorm.dName, capacity: dorm.capacity, patron: dorm.patron },
      create: {
        schoolId: school.id,
        dormCode: dorm.dormCode,
        dName: dorm.dName,
        capacity: dorm.capacity,
        patron: dorm.patron,
      },
    });

    const wingNames = ["Demo Wing A", "Demo Wing B"];
    const cubeIds: number[] = [];

    for (const location of wingNames) {
      let cube = await prisma.cube.findFirst({
        where: { schoolId: school.id, dormCode: dorm.dormCode, location },
      });
      if (!cube) {
        cube = await prisma.cube.create({
          data: { schoolId: school.id, dormCode: dorm.dormCode, location },
        });
      }
      cubeIds.push(cube.cubeId);
    }

    const bedRows: Array<{
      schoolId: number;
      bedNo: string;
      dormCode: string;
      cubeId: number;
      bedCategory: BedCategory;
      bedStatus: BedStatus;
      isOccupied: boolean;
    }> = [];

    for (let i = 1; i <= 20; i++) {
      const bedNo = `${dorm.prefix}-${String(i).padStart(3, "0")}`;
      const cubeId = i <= 10 ? cubeIds[0] : cubeIds[1];
      const bedCategory: BedCategory =
        i > 18
          ? BedCategory.single
          : i % 2 === 1
          ? BedCategory.lower_odd
          : BedCategory.upper_even;

      bedRows.push({
        schoolId: school.id,
        bedNo,
        dormCode: dorm.dormCode,
        cubeId,
        bedCategory,
        bedStatus: BedStatus.ok,
        isOccupied: false,
      });
    }

    await prisma.bed.createMany({
      data: bedRows,
      skipDuplicates: true,
    });
  }

  // 3. 20 fictional students (DEMO-0001..DEMO-0020)
  const studentRows = Array.from({ length: 20 }, (_, idx) => {
    const i = idx + 1;
    const classCfg = CLASS_STREAMS[(i - 1) % CLASS_STREAMS.length];
    const stream = classCfg.streams[Math.floor((i - 1) / CLASS_STREAMS.length) % classCfg.streams.length];
    const stAdmNo = `DEMO-${String(i).padStart(4, "0")}`;
    const stName = `Demo Student ${String(i).padStart(4, "0")}`;
    const assessmentNo = classCfg.isCBC
      ? classCfg.asmRequired || i % 2 === 0
        ? `DEMO-ASM-${String(i).padStart(4, "0")}`
        : null
      : null;
    const requiresSingleBed = i === 5 || i === 15;

    return {
      schoolId: school.id,
      stAdmNo,
      stName,
      cClass: classCfg.cClass,
      stream,
      assessmentNo,
      yearId: academicYear.yearId,
      requiresSingleBed,
      specialNeedNote: requiresSingleBed ? "Demo note: single bed required" : null,
    };
  });

  await prisma.student.createMany({
    data: studentRows,
    skipDuplicates: true,
  });

  // 4. Demo staff accounts
  await prisma.user.upsert({
    where: { email: schoolCfg.adminEmail },
    update: {
      schoolId: school.id,
      name: "Demo Admin",
      passwordHash: adminHash,
      role: UserRole.admin,
      dormScope: Prisma.JsonNull,
    },
    create: {
      schoolId: school.id,
      email: schoolCfg.adminEmail,
      name: "Demo Admin",
      passwordHash: adminHash,
      role: UserRole.admin,
      dormScope: Prisma.JsonNull,
    },
  });

  await prisma.user.upsert({
    where: { email: schoolCfg.dmEmail },
    update: {
      schoolId: school.id,
      name: "Demo Dorm Master",
      passwordHash: dmHash,
      role: UserRole.dorm_master,
      dormScope: ["DEMO_NORTH"],
    },
    create: {
      schoolId: school.id,
      email: schoolCfg.dmEmail,
      name: "Demo Dorm Master",
      passwordHash: dmHash,
      role: UserRole.dorm_master,
      dormScope: ["DEMO_NORTH"],
    },
  });

  // 5. Trial subscriptions for both modules
  const trialExpiry = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000);

  for (const moduleKey of ["dorm_management", "duty_roster"]) {
    const existing = await prisma.subscription.findFirst({
      where: { schoolId: school.id, moduleKey },
    });
    if (!existing) {
      await prisma.subscription.create({
        data: {
          schoolId: school.id,
          moduleKey,
          tierKey: "sprout",
          status: "trial",
          startsAt: new Date(),
          expiresAt: trialExpiry,
        },
      });
    }
  }

  console.log("Demo seed complete: 1 fictional school, 2 dorms, 40 beds, 20 students, 2 staff, 2 trial subscriptions.");
}

main()
  .catch((err) => {
    console.error("Seed failed:", err instanceof Error ? err.message : "Unknown error");
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

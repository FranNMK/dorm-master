/**
 * Idempotent demo database seed script (Phase 2).
 *
 * Safety guards:
 *   1. Refuses to run unless ALLOW_SEED=true
 *   2. Prints ONLY the database host and name (never credentials) before writing
 *   3. Uses upserts / find-or-create so re-running is safe and idempotent
 *   4. Uses DEMO_ADMIN_PASSWORD and DEMO_DORMMASTER_PASSWORD env vars
 *   5. Seeds obviously fictional demo data only — never real student records
 *
 * Usage (disposable demo DB only):
 *   ALLOW_SEED=true DEMO_ADMIN_PASSWORD="..." DEMO_DORMMASTER_PASSWORD="..." npm run db:seed
 */
import { PrismaClient, BedCategory, BedStatus, UserRole, Prisma } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

const DEMO_YEAR_LABEL = "2025/2026";

const DEMO_DORMS = [
  { dormCode: "DEMO_NORTH", dName: "Demo North Hall", capacity: 50, patron: "Demo Patron North", prefix: "DN" },
  { dormCode: "DEMO_EAST", dName: "Demo East Hall", capacity: 50, patron: "Demo Patron East", prefix: "DE" },
  { dormCode: "DEMO_WEST", dName: "Demo West Hall", capacity: 50, patron: "Demo Patron West", prefix: "DW" },
] as const;

const CLASS_STREAMS: Array<{ cClass: string; streams: string[]; isCBC: boolean; asmRequired: boolean }> = [
  { cClass: "F3", streams: ["S", "N", "L", "B", "V"], isCBC: false, asmRequired: false },
  { cClass: "F4", streams: ["S", "N", "L", "B", "V"], isCBC: false, asmRequired: false },
  { cClass: "G10", streams: ["M", "B", "N", "S", "L"], isCBC: true, asmRequired: false },
  { cClass: "G11", streams: ["M", "B", "N", "S", "L"], isCBC: true, asmRequired: true },
  { cClass: "G12", streams: ["M", "B", "N", "S", "L"], isCBC: true, asmRequired: true },
];

const SPECIAL_NEED_INDICES = new Set([5, 25, 45, 65, 85, 105]);
const SPECIAL_NEED_NOTES = [
  "Demo note: ground-floor single bed accommodation",
  "Demo note: single bed required for medical support",
  "Demo note: mobility accessibility — single bed",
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
  console.log(`Seeding demo data into host=${host} database=${database}`);

  // 1. Academic Year (exactly one current)
  await prisma.academicYear.updateMany({
    where: { isCurrent: true, NOT: { label: DEMO_YEAR_LABEL } },
    data: { isCurrent: false },
  });

  const academicYear = await prisma.academicYear.upsert({
    where: { label: DEMO_YEAR_LABEL },
    update: { isCurrent: true },
    create: { label: DEMO_YEAR_LABEL, isCurrent: true },
  });

  // 2. Dorms, Cubes, and Beds
  for (const dorm of DEMO_DORMS) {
    await prisma.dorm.upsert({
      where: { dormCode: dorm.dormCode },
      update: { dName: dorm.dName, capacity: dorm.capacity, patron: dorm.patron },
      create: {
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
        where: { dormCode: dorm.dormCode, location },
      });
      if (!cube) {
        cube = await prisma.cube.create({
          data: { dormCode: dorm.dormCode, location },
        });
      }
      cubeIds.push(cube.cubeId);
    }

    // 50 beds per dorm: 46 bunk beds (odd=lower_odd, even=upper_even) + 4 single beds
    for (let i = 1; i <= 50; i++) {
      const bedNo = `${dorm.prefix}-${String(i).padStart(3, "0")}`;
      const cubeId = i <= 25 ? cubeIds[0] : cubeIds[1];
      const bedCategory: BedCategory =
        i > 46
          ? BedCategory.single
          : i % 2 === 1
          ? BedCategory.lower_odd
          : BedCategory.upper_even;

      await prisma.bed.upsert({
        where: { bedNo },
        update: {
          dormCode: dorm.dormCode,
          cubeId,
          bedCategory,
        },
        create: {
          bedNo,
          dormCode: dorm.dormCode,
          cubeId,
          bedCategory,
          bedStatus: BedStatus.ok,
          isOccupied: false,
        },
      });
    }
  }

  // 3. 120 fictional students (24 per class across all 5 classes & streams)
  for (let i = 1; i <= 120; i++) {
    const classCfg = CLASS_STREAMS[(i - 1) % CLASS_STREAMS.length];
    const stream = classCfg.streams[Math.floor((i - 1) / CLASS_STREAMS.length) % classCfg.streams.length];
    const stAdmNo = `DEMO-${String(i).padStart(4, "0")}`;
    const stName = `Demo Student ${String(i).padStart(4, "0")}`;
    const assessmentNo = classCfg.isCBC
      ? classCfg.asmRequired || i % 2 === 0
        ? `DEMO-ASM-${String(i).padStart(4, "0")}`
        : null
      : null;

    const requiresSingleBed = SPECIAL_NEED_INDICES.has(i);
    const specialNeedNote = requiresSingleBed
      ? SPECIAL_NEED_NOTES[i % SPECIAL_NEED_NOTES.length]
      : null;

    await prisma.student.upsert({
      where: { stAdmNo },
      update: {
        stName,
        cClass: classCfg.cClass,
        stream,
        assessmentNo,
        yearId: academicYear.yearId,
        requiresSingleBed,
        specialNeedNote,
      },
      create: {
        stAdmNo,
        stName,
        cClass: classCfg.cClass,
        stream,
        assessmentNo,
        yearId: academicYear.yearId,
        requiresSingleBed,
        specialNeedNote,
      },
    });
  }

  // 4. Demo staff accounts (1 admin, 1 dorm_master scoped to DEMO_NORTH + DEMO_EAST)
  const [adminHash, dmHash] = await Promise.all([
    bcrypt.hash(adminPassword, 12),
    bcrypt.hash(dmPassword, 12),
  ]);

  await prisma.user.upsert({
    where: { email: "demo-admin@dorm-master-demo.local" },
    update: {
      name: "Demo Admin",
      passwordHash: adminHash,
      role: UserRole.admin,
      dormScope: Prisma.JsonNull,
    },
    create: {
      email: "demo-admin@dorm-master-demo.local",
      name: "Demo Admin",
      passwordHash: adminHash,
      role: UserRole.admin,
      dormScope: Prisma.JsonNull,
    },
  });

  await prisma.user.upsert({
    where: { email: "demo-dormmaster@dorm-master-demo.local" },
    update: {
      name: "Demo Dorm Master",
      passwordHash: dmHash,
      role: UserRole.dorm_master,
      dormScope: ["DEMO_NORTH", "DEMO_EAST"],
    },
    create: {
      email: "demo-dormmaster@dorm-master-demo.local",
      name: "Demo Dorm Master",
      passwordHash: dmHash,
      role: UserRole.dorm_master,
      dormScope: ["DEMO_NORTH", "DEMO_EAST"],
    },
  });

  console.log("Demo seed complete: 1 academic year, 3 dorms, 6 cubes, 150 beds, 120 students, 2 demo staff users.");
}

main()
  .catch((err) => {
    console.error("Seed failed:", err instanceof Error ? err.message : "Unknown error");
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

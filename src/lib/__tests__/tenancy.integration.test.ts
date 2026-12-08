import { PrismaClient } from "@prisma/client";
import { tenantDb } from "../db";

const describeIfDb = process.env.TEST_DATABASE_URL ? describe : describe.skip;

describeIfDb("Multi-tenancy DB integration (TEST_DATABASE_URL)", () => {
  let client: PrismaClient;

  beforeAll(async () => {
    client = new PrismaClient({
      datasources: { db: { url: process.env.TEST_DATABASE_URL } },
    });
    await client.$connect();
  });

  afterAll(async () => {
    await client.$disconnect();
  });

  it("isolates two schools with overlapping admission numbers", async () => {
    const suffix = Date.now();
    const schoolA = await client.school.create({
      data: { name: `Test School A ${suffix}`, slug: `test-a-${suffix}`, code: `TA${suffix}`.slice(0, 20) },
    });
    const schoolB = await client.school.create({
      data: { name: `Test School B ${suffix}`, slug: `test-b-${suffix}`, code: `TB${suffix}`.slice(0, 20) },
    });

    const dbA = tenantDb(schoolA.id, client);
    const dbB = tenantDb(schoolB.id, client);

    const yearA = await dbA.academicYear.create({
      data: { label: "2026", isCurrent: true } as never,
    });
    const yearB = await dbB.academicYear.create({
      data: { label: "2026", isCurrent: true } as never,
    });

    await dbA.student.create({
      data: {
        stAdmNo: "ADM-001",
        stName: "Alice School A",
        cClass: "F3",
        stream: "S",
        yearId: yearA.yearId,
      } as never,
    });
    await dbB.student.create({
      data: {
        stAdmNo: "ADM-001",
        stName: "Bob School B",
        cClass: "F3",
        stream: "S",
        yearId: yearB.yearId,
      } as never,
    });

    const studentsA = await dbA.student.findMany();
    const studentsB = await dbB.student.findMany();

    expect(studentsA).toHaveLength(1);
    expect(studentsA[0].stName).toBe("Alice School A");
    expect(studentsB).toHaveLength(1);
    expect(studentsB[0].stName).toBe("Bob School B");

    // Cleanup
    await dbA.student.deleteMany({});
    await dbB.student.deleteMany({});
    await dbA.academicYear.deleteMany({});
    await dbB.academicYear.deleteMany({});
    await client.school.deleteMany({ where: { id: { in: [schoolA.id, schoolB.id] } } });
  });
});

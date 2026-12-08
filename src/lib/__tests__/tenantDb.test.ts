import { PrismaClient } from "@prisma/client";
import { tenantDb } from "../db";

function createFakeClient() {
  const calls: Array<{ model: string; op: string; args: Record<string, unknown> }> = [];

  const makeModel = (model: string) => {
    const record = (op: string) => (args: Record<string, unknown> = {}) => {
      calls.push({ model, op, args });
      return { ok: true, model, op, args };
    };
    return {
      findMany: record("findMany"),
      findFirst: record("findFirst"),
      findFirstOrThrow: record("findFirstOrThrow"),
      findUnique: record("findUnique"),
      findUniqueOrThrow: record("findUniqueOrThrow"),
      count: record("count"),
      aggregate: record("aggregate"),
      groupBy: record("groupBy"),
      create: record("create"),
      createMany: record("createMany"),
      update: record("update"),
      updateMany: record("updateMany"),
      delete: record("delete"),
      deleteMany: record("deleteMany"),
      upsert: record("upsert"),
    };
  };

  const client: Record<string, unknown> = {
    student: makeModel("Student"),
    academicYear: makeModel("AcademicYear"),
    dorm: makeModel("Dorm"),
    bed: makeModel("Bed"),
    auditLog: makeModel("AuditLog"),
    school: makeModel("School"),
    $queryRaw: jest.fn(),
    $executeRaw: jest.fn(),
    $queryRawUnsafe: jest.fn(),
    $executeRawUnsafe: jest.fn(),
    $transaction: jest.fn((arg: unknown): unknown => {
      if (typeof arg === "function") {
        return (arg as (tx: unknown) => unknown)(client);
      }
      return Promise.all(arg as unknown[]);
    }),
  };

  return { client: client as unknown as PrismaClient, calls };
}

describe("tenantDb(schoolId)", () => {
  it("rejects invalid schoolId values", () => {
    const { client } = createFakeClient();
    expect(() => tenantDb(0, client)).toThrow(/Invalid schoolId/);
    expect(() => tenantDb(-5, client)).toThrow(/Invalid schoolId/);
    expect(() => tenantDb(1.5, client)).toThrow(/Invalid schoolId/);
  });

  it("adds where.schoolId to findMany, findFirst, findFirstOrThrow, count, aggregate, groupBy", () => {
    const { client, calls } = createFakeClient();
    const db = tenantDb(42, client);

    db.student.findMany({ where: { cClass: "F3" } });
    db.student.findFirst({ where: { stream: "S" } });
    db.student.findFirstOrThrow({ where: { stream: "N" } });
    db.student.count({ where: { status: "active" } });
    db.student.aggregate({ where: { yearId: 1 }, _count: true });
    db.student.groupBy({ by: ["cClass"], where: { status: "active" } });

    expect(calls).toHaveLength(6);
    for (const call of calls) {
      expect(call.args.where).toEqual(expect.objectContaining({ schoolId: 42 }));
    }
  });

  it("includes schoolId in composite key on findUnique/findUniqueOrThrow or converts to scoped findFirst", () => {
    const { client, calls } = createFakeClient();
    const db = tenantDb(7, client);

    db.student.findUnique({ where: { schoolId_stAdmNo: { schoolId: 7, stAdmNo: "A001" } } });
    db.academicYear.findUnique({ where: { yearId: 5 } });
    db.academicYear.findUniqueOrThrow({ where: { yearId: 6 } });

    expect(calls[0]).toMatchObject({
      model: "Student",
      op: "findUnique",
      args: { where: { schoolId_stAdmNo: { schoolId: 7, stAdmNo: "A001" } } },
    });
    expect(calls[1]).toMatchObject({
      model: "AcademicYear",
      op: "findFirst",
      args: { where: { yearId: 5, schoolId: 7 } },
    });
    expect(calls[2]).toMatchObject({
      model: "AcademicYear",
      op: "findFirstOrThrow",
      args: { where: { yearId: 6, schoolId: 7 } },
    });

    expect(() =>
      db.student.findUnique({ where: { schoolId_stAdmNo: { schoolId: 99, stAdmNo: "A001" } } })
    ).toThrow(/Tenant isolation violation/);
  });

  it("sets data.schoolId on create and createMany and rejects mismatching schoolId", () => {
    const { client, calls } = createFakeClient();
    const db = tenantDb(11, client);

    db.dorm.create({
      data: { dormCode: "D1", dName: "Dorm 1", capacity: 50, patron: "P" } as never,
    });
    db.dorm.createMany({
      data: [
        { dormCode: "D2", dName: "Dorm 2", capacity: 50, patron: "P" } as never,
        { schoolId: 11, dormCode: "D3", dName: "Dorm 3", capacity: 50, patron: "P" } as never,
      ],
    });

    expect(calls[0].args.data).toMatchObject({ schoolId: 11, dormCode: "D1" });
    expect(calls[1].args.data).toEqual([
      expect.objectContaining({ schoolId: 11, dormCode: "D2" }),
      expect.objectContaining({ schoolId: 11, dormCode: "D3" }),
    ]);

    expect(() =>
      db.dorm.create({
        data: { schoolId: 99, dormCode: "D4", dName: "Dorm 4", capacity: 50, patron: "P" } as never,
      })
    ).toThrow(/Tenant isolation violation/);

    expect(() =>
      db.dorm.createMany({
        data: [{ schoolId: 99, dormCode: "D5", dName: "Dorm 5", capacity: 50, patron: "P" } as never],
      })
    ).toThrow(/Tenant isolation violation/);
  });

  it("scopes where on update, updateMany, delete, deleteMany, upsert and strips data.schoolId", () => {
    const { client, calls } = createFakeClient();
    const db = tenantDb(15, client);

    db.academicYear.update({
      where: { yearId: 1 },
      data: { label: "2026", schoolId: 999 } as never,
    });
    db.academicYear.updateMany({
      where: { isCurrent: true },
      data: { isCurrent: false, schoolId: 999 } as never,
    });
    db.academicYear.delete({ where: { yearId: 2 } });
    db.academicYear.deleteMany({ where: { label: "old" } });
    db.academicYear.upsert({
      where: { schoolId_label: { schoolId: 15, label: "2027" } },
      update: { isCurrent: true, schoolId: 999 } as never,
      create: { label: "2027", isCurrent: true } as never,
    });

    for (const c of calls) {
      expect(c.args.where).toEqual(expect.objectContaining({ schoolId: 15 }));
    }
    expect((calls[0].args.data as Record<string, unknown>).schoolId).toBeUndefined();
    expect((calls[1].args.data as Record<string, unknown>).schoolId).toBeUndefined();
    expect((calls[4].args.update as Record<string, unknown>).schoolId).toBeUndefined();
    expect((calls[4].args.create as Record<string, unknown>).schoolId).toBe(15);
  });

  it("does not expose raw query methods", () => {
    const { client } = createFakeClient();
    const db = tenantDb(1, client) as unknown as Record<string, unknown>;

    expect(() => db.$queryRaw).toThrow(/disabled/);
    expect(() => db.$executeRaw).toThrow(/disabled/);
    expect(() => db.$queryRawUnsafe).toThrow(/disabled/);
    expect(() => db.$executeRawUnsafe).toThrow(/disabled/);
  });

  it("scopes operations inside both batch and interactive $transaction", async () => {
    const { client, calls } = createFakeClient();
    const db = tenantDb(33, client);

    await db.$transaction([
      db.student.updateMany({ where: { cClass: "F3" }, data: { cClass: "F4" } }),
      db.auditLog.create({
        data: { userId: "a@b.com", action: "promote", targetTable: "Students", rowCount: 1 } as never,
      }),
    ]);

    await db.$transaction(async (tx) => {
      tx.student.findMany({ where: { status: "active" } });
    });

    expect(calls[0].args.where).toEqual(expect.objectContaining({ schoolId: 33 }));
    expect(calls[1].args.data).toEqual(expect.objectContaining({ schoolId: 33 }));
    expect(calls[2].args.where).toEqual(expect.objectContaining({ schoolId: 33 }));
  });
});

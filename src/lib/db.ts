import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

/**
 * Raw, unscoped Prisma client.
 * NEVER import this in application routes, dashboard pages, or components
 * (enforced by ESLint `no-restricted-imports`). Use `tenantDb(schoolId)` instead.
 */
export const unsafeDb =
  globalForPrisma.prisma ??
  new PrismaClient({
    log:
      process.env.NODE_ENV === "development"
        ? ["query", "error", "warn"]
        : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = unsafeDb;
}

export const TENANT_MODELS = new Set<string>([
  "AcademicYear",
  "Student",
  "Dorm",
  "Cube",
  "Bed",
  "BedsAssignment",
  "DormSecretary",
  "Prefect",
  "CleaningArea",
  "CleaningGroup",
  "CleanerAssignment",
  "AuditLog",
  "User",
  "Subscription",
]);

const RAW_QUERY_METHODS = new Set<string | symbol>([
  "$queryRaw",
  "$executeRaw",
  "$queryRawUnsafe",
  "$executeRawUnsafe",
]);

function stripSchoolId<T extends Record<string, unknown>>(data: T): T {
  if (!data || typeof data !== "object") return data;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { schoolId: _ignored, ...rest } = data;
  return rest as T;
}

function enforceCreateSchoolId<T extends Record<string, unknown>>(
  data: T,
  schoolId: number,
  op: string
): T & { schoolId: number } {
  if (
    data &&
    typeof data === "object" &&
    "schoolId" in data &&
    data.schoolId !== undefined &&
    data.schoolId !== schoolId
  ) {
    throw new Error(
      `Tenant isolation violation: mismatching schoolId on ${op}`
    );
  }
  return { ...data, schoolId };
}

function scopeWhere(
  where: Record<string, unknown> | undefined,
  schoolId: number,
  flattenCompound = false
): Record<string, unknown> {
  const base: Record<string, unknown> = where ? { ...where } : {};

  for (const key of Object.keys(base)) {
    if (key.startsWith("schoolId_") && base[key] && typeof base[key] === "object") {
      const compound = { ...(base[key] as Record<string, unknown>) };
      if (compound.schoolId !== undefined && compound.schoolId !== schoolId) {
        throw new Error(
          `Tenant isolation violation: mismatching schoolId in ${key}`
        );
      }
      if (flattenCompound) {
        delete base[key];
        for (const [ck, cv] of Object.entries(compound)) {
          if (ck !== "schoolId") {
            base[ck] = cv;
          }
        }
      } else {
        compound.schoolId = schoolId;
        base[key] = compound;
      }
    }
  }

  if (base.schoolId !== undefined && base.schoolId !== schoolId) {
    throw new Error(
      "Tenant isolation violation: mismatching schoolId in where clause"
    );
  }

  base.schoolId = schoolId;
  return base;
}

export interface TenantQueryContext {
  model?: string;
  operation: string;
  args: Record<string, unknown>;
  query: (args: Record<string, unknown>) => unknown;
  delegate?: Record<string, (args: Record<string, unknown>) => unknown>;
}

/**
 * Pure scoping handler used by both Prisma `$extends` and fake-client unit tests.
 */
export function executeTenantQuery(
  schoolId: number,
  { model, operation, args, query, delegate }: TenantQueryContext
): unknown {
  if (!model) {
    return query(args);
  }

  // School is the tenant root itself: scope by id === schoolId and block create/delete
  if (model === "School") {
    if (
      operation === "findUnique" ||
      operation === "findUniqueOrThrow" ||
      operation === "findFirst" ||
      operation === "findFirstOrThrow" ||
      operation === "findMany"
    ) {
      return query({ ...args, where: { ...(args.where as object), id: schoolId } });
    }
    if (operation === "update") {
      const data = stripSchoolId((args.data ?? {}) as Record<string, unknown>);
      return query({ ...args, where: { ...(args.where as object), id: schoolId }, data });
    }
    throw new Error(`Operation ${operation} is not permitted on School via tenantDb`);
  }

  if (!TENANT_MODELS.has(model)) {
    return query(args);
  }

  const nextArgs: Record<string, unknown> = { ...(args ?? {}) };

  switch (operation) {
    case "findMany":
    case "findFirst":
    case "findFirstOrThrow":
    case "count":
    case "aggregate":
    case "groupBy": {
      nextArgs.where = scopeWhere(
        nextArgs.where as Record<string, unknown> | undefined,
        schoolId
      );
      return query(nextArgs);
    }

    case "findUnique": {
      const rawWhere = (nextArgs.where ?? {}) as Record<string, unknown>;
      const hasCompoundSchoolKey = Object.keys(rawWhere).some((k) =>
        k.startsWith("schoolId_")
      );
      if (hasCompoundSchoolKey) {
        nextArgs.where = scopeWhere(rawWhere, schoolId, false);
        delete (nextArgs.where as Record<string, unknown>).schoolId;
        return query(nextArgs);
      }
      nextArgs.where = scopeWhere(rawWhere, schoolId, true);
      if (delegate && typeof delegate.findFirst === "function") {
        return delegate.findFirst(nextArgs);
      }
      return query(nextArgs);
    }

    case "findUniqueOrThrow": {
      const rawWhere = (nextArgs.where ?? {}) as Record<string, unknown>;
      const hasCompoundSchoolKey = Object.keys(rawWhere).some((k) =>
        k.startsWith("schoolId_")
      );
      if (hasCompoundSchoolKey) {
        nextArgs.where = scopeWhere(rawWhere, schoolId, false);
        delete (nextArgs.where as Record<string, unknown>).schoolId;
        return query(nextArgs);
      }
      nextArgs.where = scopeWhere(rawWhere, schoolId, true);
      if (delegate && typeof delegate.findFirstOrThrow === "function") {
        return delegate.findFirstOrThrow(nextArgs);
      }
      return query(nextArgs);
    }

    case "create": {
      nextArgs.data = enforceCreateSchoolId(
        (nextArgs.data ?? {}) as Record<string, unknown>,
        schoolId,
        "create"
      );
      return query(nextArgs);
    }

    case "createMany": {
      const rawData = nextArgs.data;
      if (Array.isArray(rawData)) {
        nextArgs.data = rawData.map((item) =>
          enforceCreateSchoolId(item as Record<string, unknown>, schoolId, "createMany")
        );
      } else if (rawData && typeof rawData === "object") {
        nextArgs.data = enforceCreateSchoolId(
          rawData as Record<string, unknown>,
          schoolId,
          "createMany"
        );
      }
      return query(nextArgs);
    }

    case "update":
    case "updateMany": {
      nextArgs.where = scopeWhere(
        nextArgs.where as Record<string, unknown> | undefined,
        schoolId
      );
      nextArgs.data = stripSchoolId(
        (nextArgs.data ?? {}) as Record<string, unknown>
      );
      return query(nextArgs);
    }

    case "delete":
    case "deleteMany": {
      nextArgs.where = scopeWhere(
        nextArgs.where as Record<string, unknown> | undefined,
        schoolId
      );
      return query(nextArgs);
    }

    case "upsert": {
      nextArgs.where = scopeWhere(
        nextArgs.where as Record<string, unknown> | undefined,
        schoolId
      );
      nextArgs.update = stripSchoolId(
        (nextArgs.update ?? {}) as Record<string, unknown>
      );
      nextArgs.create = enforceCreateSchoolId(
        (nextArgs.create ?? {}) as Record<string, unknown>,
        schoolId,
        "upsert"
      );
      return query(nextArgs);
    }

    default:
      return query(nextArgs);
  }
}

function modelDelegateName(model: string): string {
  return model.charAt(0).toLowerCase() + model.slice(1);
}

function createScopedPrisma(schoolId: number, baseClient: PrismaClient) {
  const extended = baseClient.$extends({
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          const delegate = (
            baseClient as unknown as Record<
              string,
              Record<string, (a: Record<string, unknown>) => unknown>
            >
          )[modelDelegateName(model)];

          return executeTenantQuery(schoolId, {
            model,
            operation,
            args: (args ?? {}) as Record<string, unknown>,
            query: query as (a: Record<string, unknown>) => unknown,
            delegate,
          });
        },
      },
    },
  });

  return new Proxy(extended, {
    get(target, prop, receiver) {
      if (RAW_QUERY_METHODS.has(prop)) {
        throw new Error(
          `Raw query method ${String(prop)} is disabled on tenantDb`
        );
      }
      if (prop === "$transaction") {
        return (arg: unknown, options?: unknown) => {
          if (typeof arg === "function") {
            return (
              target.$transaction as (
                fn: (tx: unknown) => Promise<unknown>,
                opts?: unknown
              ) => Promise<unknown>
            )(async (tx) => {
              const scopedTx = createScopedPrisma(schoolId, tx as PrismaClient);
              return (arg as (t: unknown) => Promise<unknown>)(scopedTx);
            }, options);
          }
          return (
            target.$transaction as (
              queries: unknown[],
              opts?: unknown
            ) => Promise<unknown[]>
          )(arg as unknown[], options);
        };
      }
      return Reflect.get(target, prop, receiver);
    },
  });
}

export type TenantDbClient = Omit<
  ReturnType<typeof createScopedPrisma>,
  "$queryRaw" | "$executeRaw" | "$queryRawUnsafe" | "$executeRawUnsafe"
>;

/**
 * Returns a tenant-scoped Prisma client for the given `schoolId`.
 * Raw SQL methods are not exposed.
 */
export function tenantDb(
  schoolId: number,
  baseClient: PrismaClient = unsafeDb
): TenantDbClient {
  if (!Number.isInteger(schoolId) || schoolId <= 0) {
    throw new Error(`Invalid schoolId for tenantDb: ${schoolId}`);
  }

  // Support fake base clients in unit tests that do not implement `$extends`
  if (typeof (baseClient as unknown as { $extends?: unknown }).$extends !== "function") {
    return createFakeScopedClient(schoolId, baseClient as unknown as Record<string, unknown>) as unknown as TenantDbClient;
  }

  return createScopedPrisma(schoolId, baseClient) as unknown as TenantDbClient;
}

function createFakeScopedClient(
  schoolId: number,
  fakeClient: Record<string, unknown>
): Record<string, unknown> {
  const modelMap = new Map<string, string>();
  for (const m of Array.from(TENANT_MODELS)) {
    modelMap.set(modelDelegateName(m), m);
  }
  modelMap.set("school", "School");

  return new Proxy(fakeClient, {
    get(target, prop) {
      if (RAW_QUERY_METHODS.has(prop)) {
        throw new Error(
          `Raw query method ${String(prop)} is disabled on tenantDb`
        );
      }
      if (prop === "$transaction") {
        return (arg: unknown, options?: unknown) => {
          const txFn = target.$transaction as (
            a: unknown,
            opts?: unknown
          ) => unknown;
          if (typeof arg === "function") {
            return txFn(
              (tx: Record<string, unknown>) =>
                (arg as (t: unknown) => unknown)(
                  createFakeScopedClient(schoolId, tx)
                ),
              options
            );
          }
          return txFn(arg, options);
        };
      }
      const key = String(prop);
      const modelName = modelMap.get(key);
      const delegate = target[key] as
        | Record<string, (args: Record<string, unknown>) => unknown>
        | undefined;
      if (modelName && delegate && typeof delegate === "object") {
        return new Proxy(delegate, {
          get(delTarget, opProp) {
            const opName = String(opProp);
            const origFn = delTarget[opName];
            if (typeof origFn !== "function") return origFn;
            return (args: Record<string, unknown> = {}) =>
              executeTenantQuery(schoolId, {
                model: modelName,
                operation: opName,
                args,
                query: (a) => origFn.call(delTarget, a),
                delegate: delTarget,
              });
          },
        });
      }
      return Reflect.get(target, prop);
    },
  });
}

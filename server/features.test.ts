import { beforeEach, describe, expect, it, vi } from "vitest";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";

// Synthetic DB only: no real URL, Pool, wallet activation, or provider calls.
// The monolithic db.ts helpers close over getDb, so merely spying on its export
// cannot inject a DB. Execute their exact current function declarations with a
// synthetic getDb binding; do not replace their query/permission/quote logic.
const offline = vi.hoisted(() => ({
  reads: [] as string[],
  writes: [] as { table: string; value: any }[],
  reset: () => {},
}));

vi.mock("./db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./db")>();
  const { readFileSync } = await import("node:fs");
  const ts = await import("typescript");
  const orm = await import("drizzle-orm");
  const { PgDialect } = await import("drizzle-orm/pg-core");
  const schema = await import("../drizzle/schema");
  const { normalizePackageStatus } = await import("../shared/packageStatus");
  const { ENV } = await import("./_core/env");
  const dialect = new PgDialect();
  const stamp = new Date("2026-11-26T10:00:00.000Z");
  const names = ["getSettingByKey", "upsertSetting", "getAdminDashboardStats",
    "createQuoteWithDate", "getUserById", "getUserAdminRoles", "getUserPermissions"];
  const source = readFileSync(new URL("./db.ts", import.meta.url), "utf8");
  const tree = ts.createSourceFile("db.ts", source, ts.ScriptTarget.Latest, true);
  const declarations = names.map(name => {
    const node = tree.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === name);
    if (!node) throw new Error(`Missing real DB helper: ${name}`);
    return node.getText(tree).replace(/^export /, "");
  }).join("\n");

  let settings = new Map<string, unknown>();
  offline.reset = () => {
    offline.reads.length = 0; offline.writes.length = 0;
    settings = new Map([
      // All fixture values are synthetic, not approved production values.
      ["remote_area_zipcodes", { version: 2, coveragePolicy: "legacy", zones: [] }],
      ["remote_areas", {}], ["rates_config", null], ["total_usage", "0"],
      ["warehouse_info", { recipient: "TEST ONLY", phone: "0000000000", zip: "000000", address: "synthetic warehouse" }],
      ["bank_info", { bankName: "TEST ONLY", account: "0000000000", holder: "SYNTHETIC", branch: "TEST", swiftCode: "" }],
      ["announcement", null], ["furniture_config", null], ["company_info", { lineOfficialUrl: "" }],
      ["feature_config", { walletEnabled: false, pointsEnabled: false }],
    ]);
  };
  offline.reset();

  // Each table is explicitly bounded. No general all-table/always-empty adapter.
  const data = new Map<any, any[]>([
    [schema.users, [{ id: 99999, email: "test@example.com", permissions: [], createdAt: stamp }]],
    [schema.adminRoleAssignments, []],
    [schema.packages, [{ status: "RECEIVED", createdAt: stamp }]],
    [schema.shipments, [{ status: "AWAITING_REVIEW", totalCost: 0, paymentProof: "", createdAt: stamp }]],
    [schema.transactions, []], [schema.activityLogs, []], [schema.linePushLogs, []],
  ]);

  function filtered(table: any, condition: any) {
    const rows = data.get(table);
    if (!rows) throw new Error(`Unexpected synthetic table: ${orm.getTableName(table)}`);
    if (!condition) return rows;
    const query = dialect.sqlToQuery(condition);
    const tableName = orm.getTableName(table);
    // Only the exact read-only predicates used by the pinned real helpers.
    const tokens = query.sql.replace(/[()]/g, "").split(" and ");
    const checks = tokens.map(token => {
      const match = /^"([^"]+)"\."([^"]+)" (=|>=|<=|<>) \$(\d+)$/.exec(token);
      if (match && match[1] === tableName) {
        const column = match[2], op = match[3], value = query.params[Number(match[4]) - 1];
        if (!["id", "userId", "createdAt", "status", "type", "paymentProof"].includes(column)) throw new Error(`Unexpected predicate ${token}`);
        return (row: any) => {
          const left = row[column] instanceof Date ? row[column].getTime() : row[column];
          const right = column === "createdAt" ? new Date(value as string).getTime() : value;
          return op === "=" ? left === right : op === "<>" ? left !== right : op === ">=" ? left >= (right as any) : left <= (right as any);
        };
      }
      if (token === `"${tableName}"."paymentProof" is not null`) return (row: any) => row.paymentProof !== null && row.paymentProof !== undefined;
      throw new Error(`Unexpected synthetic predicate: ${query.sql}`);
    });
    return rows.filter(row => checks.every(check => check(row)));
  }

  const db = {
    select(fields?: any) {
      let table: any, condition: any, group: any;
      const result = () => {
        const name = orm.getTableName(table); offline.reads.push(name);
        if (table === schema.systemSettings) {
          if (!condition) throw new Error("Unbounded system_settings read forbidden");
          const query = dialect.sqlToQuery(condition);
          if (![`"system_settings"."settingKey" = $1`, `"system_settings"."settingKey" in ($1, $2)`].includes(query.sql)) throw new Error(`Unexpected settings read ${query.sql}`);
          return query.params.flatMap(key => {
            if (typeof key !== "string" || !settings.has(key)) throw new Error(`Unexpected settings key ${key}`);
            const value = settings.get(key);
            return value === null ? [] : [{ key, value }];
          });
        }
        const rows = filtered(table, condition);
        if (fields?.status && fields?.count && group === table.status) {
          const counts = new Map<string, number>();
          for (const row of rows) counts.set(row.status, (counts.get(row.status) ?? 0) + 1);
          return Array.from(counts, ([status, count]) => ({ status, count }));
        }
        if (fields && Object.keys(fields).join() === "count") return [{ count: rows.length }];
        if (fields && Object.keys(fields).join() === "total" && table === schema.shipments) {
          if (dialect.sqlToQuery(fields.total).sql !== 'COALESCE(SUM("shipments"."totalCost"), 0)') throw new Error("Unexpected revenue expression");
          return [{ total: rows.reduce((sum, row) => sum + row.totalCost, 0) }];
        }
        if (!fields && [schema.users, schema.adminRoleAssignments].includes(table)) return rows;
        throw new Error(`Unexpected select projection on ${name}`);
      };
      const chain: any = {
        from(value: any) { table = value; return chain; },
        where(value: any) { condition = value; return chain; },
        groupBy(value: any) { group = value; return chain; },
        limit(value: number) { if (value !== 1) throw new Error("Unexpected limit"); return Promise.resolve(result().slice(0, 1)); },
        then(resolve: any, reject: any) { return Promise.resolve().then(result).then(resolve, reject); },
      };
      return chain;
    },
    execute(statement: any) {
      const query = dialect.sqlToQuery(statement);
      if (!/^SELECT TO_CHAR\("createdAt", 'YYYY-MM-DD'\) as date, COUNT\(\*\) as count FROM (shipments|users) WHERE "createdAt" >= \$1 GROUP BY TO_CHAR\("createdAt", 'YYYY-MM-DD'\) ORDER BY date$/.test(query.sql)) throw new Error(`Unexpected raw SQL: ${query.sql}`);
      const table = query.sql.includes("FROM shipments") ? schema.shipments : schema.users;
      offline.reads.push(orm.getTableName(table));
      const rows = data.get(table)!.filter(row => row.createdAt >= new Date(query.params[0] as string));
      return Promise.resolve({ rows: rows.map(row => ({ date: row.createdAt.toISOString().slice(0, 10), count: "1" })) });
    },
    insert(table: any) {
      if (![schema.systemSettings, schema.calculationQuotes].includes(table)) throw new Error("Unexpected synthetic write");
      return { values(value: any) {
        if (table === schema.systemSettings) {
          if (value.key !== "total_usage" || !Number.isInteger(value.value) || value.value < 1 || value.value > 3 || value.category !== "system") throw new Error("Unexpected settings write");
          return { onConflictDoUpdate(opts: any) {
            if (opts.target !== schema.systemSettings.key || opts.set.value !== value.value) throw new Error("Unexpected settings conflict target");
            offline.writes.push({ table: "system_settings", value }); settings.set(value.key, value.value);
            return Promise.resolve();
          } };
        }
        if (Object.keys(value).join() !== "calculationResult" || value.calculationResult?.calculationResult?.allItemsData?.length !== 1) throw new Error("Unexpected quote fixture write");
        return { returning(fields: any) {
          if (fields.id !== schema.calculationQuotes.id || fields.createdAt !== schema.calculationQuotes.createdAt) throw new Error("Unexpected quote receipt projection");
          offline.writes.push({ table: "calculation_quotes", value });
          return Promise.resolve([{ id: 182402, createdAt: stamp }]);
        } };
      } };
    },
  };
  const getDb = vi.fn(async () => db);
  const bindings = { ...orm, ...schema, ENV, getDb, normalizePackageStatus };
  const js = ts.transpileModule(declarations, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } }).outputText;
  const helpers = new Function(...Object.keys(bindings), `${js}\nreturn {${names.join(",")}};`)(...Object.values(bindings));
  return { ...actual, ...helpers, getDb };
});

beforeEach(() => offline.reset());

type AuthenticatedUser = NonNullable<TrpcContext["user"]>;

function createAuthContext(role: "user" | "admin" = "user"): { ctx: TrpcContext } {
  const user: AuthenticatedUser = {
    id: 99999,
    openId: "test-user-open-id",
    email: "test@example.com",
    name: "Test User",
    loginMethod: "manus",
    role,
    createdAt: new Date(),
    updatedAt: new Date(),
    lastSignedIn: new Date(),
  };

  const ctx: TrpcContext = {
    user,
    req: {
      protocol: "https",
      headers: {},
    } as TrpcContext["req"],
    res: {
      clearCookie: vi.fn(),
    } as unknown as TrpcContext["res"],
  };

  return { ctx };
}

function createPublicContext(): { ctx: TrpcContext } {
  const ctx: TrpcContext = {
    user: null,
    req: {
      protocol: "https",
      headers: {},
    } as TrpcContext["req"],
    res: {
      clearCookie: vi.fn(),
    } as unknown as TrpcContext["res"],
  };
  return { ctx };
}

describe("packages.batchCreate", () => {
  it("requires authentication", async () => {
    const { ctx } = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    await expect(
      caller.packages.batchCreate({
        operationKey: "features_auth_1824",
        packages: [{ productName: "Test Item", quantity: 1, productImages: ["https://example.invalid/synthetic-product.png"] }],
      })
    ).rejects.toThrow("Please login (10001)");
    expect(offline.reads).toEqual([]);
    expect(offline.writes).toEqual([]);
  });

  it("validates input - at least 1 package required", async () => {
    const { ctx } = createAuthContext();
    const caller = appRouter.createCaller(ctx);

    const request = caller.packages.batchCreate({ operationKey: "features_empty_1824", packages: [] });
    await expect(request).rejects.toThrow();
    await expect(request).rejects.toMatchObject({ code: "BAD_REQUEST", cause: { issues: expect.arrayContaining([
      expect.objectContaining({ code: "too_small", path: ["packages"], minimum: 1 }),
    ]) } });
    expect(offline.reads).toEqual([]);
    expect(offline.writes).toEqual([]);
  });

  it("validates input - max 20 packages", async () => {
    const { ctx } = createAuthContext();
    const caller = appRouter.createCaller(ctx);

    const tooMany = Array.from({ length: 21 }, (_, i) => ({
      productName: `Item ${i}`,
      quantity: 1,
      productImages: ["https://example.invalid/synthetic-product.png"],
    }));

    const request = caller.packages.batchCreate({ operationKey: "features_many_1824", packages: tooMany });
    await expect(request).rejects.toThrow();
    await expect(request).rejects.toMatchObject({ code: "BAD_REQUEST", cause: { issues: expect.arrayContaining([
      expect.objectContaining({ code: "too_big", path: ["packages"], maximum: 20 }),
    ]) } });
    expect(offline.reads).toEqual([]);
    expect(offline.writes).toEqual([]);
  });
});

describe("admin.dashboard", () => {
  it("requires admin role", async () => {
    const { ctx } = createAuthContext("user");
    const caller = appRouter.createCaller(ctx);

    const request = caller.admin.dashboard();
    await expect(request).rejects.toThrow();
    await expect(request).rejects.toMatchObject({ code: "FORBIDDEN" });
    // Real getUserPermissions queried this exact user and no role assignments;
    // no dashboard aggregation or write is allowed for this negative case.
    expect(offline.reads).toEqual(["users", "admin_role_assignments"]);
    expect(offline.writes).toEqual([]);
  });

  it("allows admin access and returns stats object", async () => {
    const { ctx } = createAuthContext("admin");
    const caller = appRouter.createCaller(ctx);

    const result = await caller.admin.dashboard();

    // Should return an object with expected keys
    expect(result).toBeDefined();
    if (result) {
      expect(typeof result.totalUsers).toBe("number");
      expect(typeof result.totalPackages).toBe("number");
      expect(typeof result.totalShipments).toBe("number");
      expect(typeof result.pendingShipments).toBe("number");
      expect(typeof result.monthNewUsers).toBe("number");
      expect(typeof result.monthRevenue).toBe("number");
      expect(Array.isArray(result.shipmentStatusDist)).toBe(true);
      expect(Array.isArray(result.packageStatusDist)).toBe(true);
      expect(Array.isArray(result.dailyShipments)).toBe(true);
      expect(Array.isArray(result.dailyUsers)).toBe(true);
    }
    expect(result).toMatchObject({ totalUsers: 1, totalPackages: 1, totalShipments: 1, pendingShipments: 1, monthRevenue: 0 });
    expect(result?.shipmentStatusDist).toEqual([{ status: "AWAITING_REVIEW", count: 1 }]);
    expect(result?.packageStatusDist).toEqual([{ status: "RECEIVED", count: 1 }]);
    expect(offline.writes).toEqual([]);
  }, 15_000);
});

describe("calculator.config", () => {
  it("returns config as public procedure", async () => {
    const { ctx } = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    const config = await caller.calculator.config();

    expect(config).toBeDefined();
    expect(typeof config.usageCount).toBe("number");
    expect(config.rates).toBeDefined();
    expect(config.remoteAreas).toBeDefined();
    expect(config.warehouseInfo).toBeDefined();
    expect(config.warehouseInfo.recipient).toBe("TEST ONLY");
    expect(config.remoteDeliveryConfig.revision).toMatch(/^[a-f0-9]{64}$/);
    expect(offline.writes).toEqual([]);
  });
});

describe("calculator.calculateSea", () => {
  it("calculates sea freight for a single item", async () => {
    const { ctx } = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    const result = await caller.calculator.calculateSea({
      items: [
        {
          name: "沙發",
          type: "general",
          calcMethod: "dimensions",
          length: 200,
          width: 80,
          height: 90,
          cbm: 0,
          weight: 50,
          quantity: 1,
        },
      ],
      deliveryLocationRate: 0,
    });

    expect(result.success).toBe(true);
    expect(result.calculationResult).toBeDefined();
    expect(result.calculationResult.finalTotal).toBeGreaterThan(0);
    expect(result.calculationResult.allItemsData).toHaveLength(1);
    expect(result.quoteId).toBeDefined();
    expect(result.quoteId).toBe(182402);
    expect(result.calculationResult.allItemsData[0]).toMatchObject({ id: 1, name: "沙發", singleWeight: 50, quantity: 1, type: "general" });
    expect(result.calculationResult).toMatchObject({ remoteAreaRate: 0, remoteFee: 0, userLevel: "NORMAL", discountRate: 1 });
    expect(offline.writes.map(row => row.table)).toEqual(["system_settings", "calculation_quotes"]);
    expect(offline.writes[1].value.calculationResult.calculationResult).toEqual(result.calculationResult);
  });

  it("rejects items with zero weight", async () => {
    const { ctx } = createPublicContext();
    const caller = appRouter.createCaller(ctx);

    await expect(
      caller.calculator.calculateSea({
        items: [
          {
            name: "Invalid",
            type: "general",
            calcMethod: "dimensions",
            length: 100,
            width: 50,
            height: 50,
            cbm: 0,
            weight: 0,
            quantity: 1,
          },
        ],
        deliveryLocationRate: 0,
      })
    ).rejects.toThrow('項目 "Invalid" 的重量必須是大於 0 的數字。');
    // Prove the original zero-weight guard was reached after valid settings,
    // rather than accepting the earlier delivery/DB failure seen in old runs.
    expect(offline.reads).toEqual(["system_settings", "system_settings"]);
    expect(offline.writes).toEqual([]);
  });
});

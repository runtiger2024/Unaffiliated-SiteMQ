import { beforeEach, describe, expect, it, vi } from "vitest";
import { getTableName, type SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import type { Warehouse } from "../drizzle/schema";
import type { TrpcContext } from "./_core/context";

const mocks = vi.hoisted(() => ({ getDb: vi.fn(), withTransaction: vi.fn(), getUserPermissions: vi.fn() }));
vi.mock("/home/ubuntu/piggy-code-review/server/db.ts", () => mocks);
import {
  assignLegacyPackageWarehouse, createPackagesWithWarehouse, getSelectableWarehouses,
  getWarehouseById, listAdminWarehouses, lockShipmentWarehousePackages,
  resolveExistingWarehouseSelection, resolveNewWarehouseSelection, sameShipmentWarehouse,
  saveWarehouse, setDefaultWarehouse, setWarehouseActive, updatePackageAtWarehouse,
  updatePackagesAtWarehouse, assertShipmentWarehouseBinding,
} from "./services/warehouses";
import { warehousesRouter } from "./routers/warehouses";

const dialect = new PgDialect();
const now = new Date("2026-01-01T00:00:00.000Z");
function warehouse(id: number, extra: Partial<Warehouse> = {}): Warehouse {
  return { id, code: `TEST_${id}`, name: `測試倉 ${id}`, recipient: "測試收件人", phone: "TEST_PHONE", postalCode: "", address: "測試專用地址", isActive: true, isDefault: false, revision: 1, createdAt: now, updatedAt: now, ...extra };
}
function pkg(id: number, warehouseId: number | null, extra = {}) {
  return { id, warehouseId, status: "PENDING", shipmentId: null, sourceOrderItemId: null, userId: 10, trackingNumber: `TEST_${id}`, productName: "測試包裹", quantity: 1, updatedAt: now, ...extra };
}
type Row = Record<string, unknown>;
/** State-backed transaction mock: updates/insert/audit are committed together and restored on failure. No PostgreSQL connection is created. */
class MemoryDb {
  rows: Record<string, Row[]> = { warehouses: [], packages: [], shipments: [], activity_logs: [], mall_products: [], mall_skus: [], mall_fulfillment_groups: [] };
  calls: string[] = [];
  scriptedCounts: number[] = [];
  failAudit = false;
  rollbacks = 0;
  commits = 0;
  matches(row: Row, condition?: SQL): boolean {
    if (!condition) return true;
    const query = dialect.sqlToQuery(condition);
    if (query.sql.includes('"isDefault" =')) return row.isDefault === query.params[0];
    if (query.sql.includes('"isActive" =')) return row.isActive === query.params[0];
    if (query.sql.includes('"shipmentId" =')) return row.shipmentId === query.params[0];
    if (query.sql.includes('"id" in')) return query.params.includes(row.id);
    if (query.sql.includes('"id" =')) return row.id === query.params[0];
    throw new Error(`Unimplemented mock predicate: ${query.sql}`);
  }
  select(projection?: Record<string, unknown>) {
    const state: { table: string; condition?: SQL; limit?: number } = { table: "" };
    const chain = {
      from: (table: Parameters<typeof getTableName>[0]) => { state.table = getTableName(table); return chain; },
      where: (condition: SQL) => { state.condition = condition; return chain; },
      orderBy: (..._args: unknown[]) => chain,
      limit: (limit: number) => { state.limit = limit; return chain; },
      for: (mode: string) => { this.calls.push(`lock:${state.table}:${mode}`); return chain; },
      innerJoin: (..._args: unknown[]) => chain,
      then: (resolve: (rows: Row[]) => unknown, reject: (error: unknown) => unknown) => {
        try {
          this.calls.push(`select:${state.table}`);
          if (projection && "count" in projection) return Promise.resolve([{ count: this.scriptedCounts.shift() ?? 0 }]).then(resolve, reject);
          let rows = this.rows[state.table].filter(row => this.matches(row, state.condition));
          if (state.limit) rows = rows.slice(0, state.limit);
          if (projection) rows = rows.map(row => Object.fromEntries(Object.entries(projection).map(([key]) => [key, row[key]])));
          return Promise.resolve(rows.map(row => ({ ...row }))).then(resolve, reject);
        } catch (error) { return Promise.reject(error).then(resolve, reject); }
      },
    };
    return chain;
  }
  update(table: Parameters<typeof getTableName>[0]) {
    const name = getTableName(table);
    let fields: Row = {};
    let condition: SQL | undefined;
    let result: Row[] | undefined;
    const apply = () => {
      if (result) return result;
      this.calls.push(`update:${name}`);
      result = this.rows[name].filter(row => this.matches(row, condition)).map(row => {
        for (const [key, value] of Object.entries(fields)) row[key] = typeof value === "object" && value && "queryChunks" in value ? Number(row[key]) + 1 : value;
        return { ...row };
      });
      return result;
    };
    const chain = {
      set: (data: Row) => { fields = data; return chain; },
      where: (where: SQL) => { condition = where; return chain; },
      returning: (_projection?: unknown) => Promise.resolve(apply()),
      then: (resolve: (rows: Row[]) => unknown, reject: (error: unknown) => unknown) => Promise.resolve().then(apply).then(resolve, reject),
    };
    return chain;
  }
  insert(table: Parameters<typeof getTableName>[0]) {
    const name = getTableName(table);
    let fields: Row[] = [];
    let result: Row[] | undefined;
    const apply = () => {
      if (result) return result;
      this.calls.push(`insert:${name}`);
      if (name === "activity_logs" && this.failAudit) throw new Error("AUDIT_FAILED");
      result = fields.map(data => ({ id: this.rows[name].length + 1, isDefault: false, isActive: true, revision: 1, createdAt: now, updatedAt: now, ...data }));
      this.rows[name].push(...result);
      return result.map(row => ({ ...row }));
    };
    const chain = {
      values: (data: Row | Row[]) => { fields = Array.isArray(data) ? data : [data]; return chain; },
      returning: (_projection?: unknown) => Promise.resolve().then(apply),
      then: (resolve: (rows: Row[]) => unknown, reject: (error: unknown) => unknown) => Promise.resolve().then(apply).then(resolve, reject),
    };
    return chain;
  }
  async execute(query: SQL) {
    expect(dialect.sqlToQuery(query).sql).toContain("pg_advisory_xact_lock");
    this.calls.push("advisory-lock");
    return [];
  }
  async transaction<T>(fn: (tx: MemoryDb) => Promise<T>): Promise<T> {
    const before = Object.fromEntries(Object.entries(this.rows).map(([key, rows]) => [key, rows.map(row => ({ ...row }))]));
    try { const result = await fn(this); this.commits++; return result; }
    catch (error) { this.rows = before; this.rollbacks++; throw error; }
  }
}
let db: MemoryDb;
const actor = { id: 99, email: "test@example.invalid" };
const saveFields = { code: "test_new", name: "測試倉", recipient: "測試收件人", phone: "TEST_PHONE", address: "測試專用地址" };
beforeEach(() => {
  vi.clearAllMocks();
  db = new MemoryDb();
  mocks.getDb.mockResolvedValue(db);
  mocks.withTransaction.mockImplementation((fn) => db.transaction(fn));
  mocks.getUserPermissions.mockResolvedValue([]);
});

describe("warehouse selection semantics", () => {
  it("uses explicit active warehouse, never a multi-warehouse default fallback", () => {
    const rows = [warehouse(1, { isDefault: true }), warehouse(2)];
    expect(resolveNewWarehouseSelection(rows, 2)).toBe(2);
    expect(() => resolveNewWarehouseSelection(rows)).toThrow("選擇實際作業倉庫");
    expect(() => resolveNewWarehouseSelection(rows, 3)).toThrow("不存在或已停用");
  });
  it("keeps zero-config legacy and only auto-selects one active warehouse for new operations", () => {
    expect(resolveNewWarehouseSelection([])).toBeNull();
    expect(resolveNewWarehouseSelection([warehouse(2)])).toBe(2);
    expect(() => resolveNewWarehouseSelection([warehouse(1, { isActive: false })])).toThrow("沒有可用倉庫");
  });
  it("does not assign historical null after a default switch or single warehouse addition", () => {
    expect(resolveExistingWarehouseSelection({ warehouseId: null }, [warehouse(2, { isDefault: true })])).toBeNull();
    expect(() => resolveExistingWarehouseSelection({ warehouseId: null }, [warehouse(2)], 2)).toThrow("管理員先確認");
    expect(() => resolveExistingWarehouseSelection({ warehouseId: null }, [warehouse(1), warehouse(2)])).toThrow("管理員先確認");
  });
  it("requires actual selected warehouse on multi-warehouse receive", () => {
    expect(() => resolveExistingWarehouseSelection({ warehouseId: 1 }, [warehouse(1), warehouse(2)])).toThrow("選擇實際作業倉庫");
    expect(() => resolveExistingWarehouseSelection({ warehouseId: 1 }, [warehouse(1), warehouse(2)], 2)).toThrow("不同");
    expect(resolveExistingWarehouseSelection({ warehouseId: 1 }, [warehouse(1), warehouse(2)], 1)).toBe(1);
  });
  it.each([[null, null], [1, 1]])("allows exact same warehouse %j", (...ids) => {
    expect(sameShipmentWarehouse(ids.map(warehouseId => ({ warehouseId })))).toBe(ids[0]);
  });
  it.each([[null, 1], [1, 2]])("blocks legacy/new or cross-warehouse %j", (...ids) => {
    expect(() => sameShipmentWarehouse(ids.map(warehouseId => ({ warehouseId })))).toThrow("不同或尚未確認");
  });
  it("rejects client-selected warehouse pretending all-null belongs to a default", () => {
    expect(() => sameShipmentWarehouse([{ warehouseId: null }], 1)).toThrow("不一致");
  });
});

describe("DB-backed warehouse administration", () => {
  it("public read sanitizes rows, never writes/imports warehouse_info", async () => {
    db.rows.warehouses = [warehouse(1), warehouse(2, { isActive: false })];
    const rows = await getSelectableWarehouses();
    expect(rows).toHaveLength(1);
    expect(rows[0]).not.toHaveProperty("revision");
    expect(rows[0]).not.toHaveProperty("createdAt");
    expect(db.calls.every(call => call.startsWith("select:"))).toBe(true);
    expect(await getWarehouseById(2)).toMatchObject({ isActive: false });
    expect((await listAdminWarehouses())[0].createdAt).toBe(now.toISOString());
  });
  it("read returns empty array when no configured warehouses and does not seed", async () => {
    expect(await getSelectableWarehouses()).toEqual([]);
    expect(db.rows.warehouses).toEqual([]);
  });
  it("DB unavailable is an actionable error, not fabricated warehouse data", async () => {
    mocks.getDb.mockResolvedValue(null);
    await expect(getSelectableWarehouses()).rejects.toThrow("暫時無法讀取");
  });
  it("creates validated normalized code, audit and revision atomically", async () => {
    const row = await saveWarehouse(saveFields, actor);
    expect(row).toMatchObject({ code: "TEST_NEW", revision: 1, isDefault: false, isActive: true });
    expect(db.rows.activity_logs[0]).toMatchObject({ action: "CREATE_WAREHOUSE", userId: actor.id });
    expect(db.calls[0]).toBe("advisory-lock");
    expect(db.commits).toBe(1);
  });
  it("stale revision rejects before updates", async () => {
    db.rows.warehouses = [warehouse(1, { revision: 3 })];
    await expect(saveWarehouse({ ...saveFields, id: 1, expectedRevision: 2 }, actor)).rejects.toMatchObject({ code: "CONFLICT" });
    expect(db.rows.warehouses[0].revision).toBe(3);
    expect(db.calls).not.toContain("update:warehouses");
  });
  it("switches a single default in order, does not update packages or snapshot history", async () => {
    db.rows.warehouses = [warehouse(1, { isDefault: true }), warehouse(2)];
    db.rows.packages = [pkg(1, 1), pkg(2, null)];
    const originalPackages = JSON.stringify(db.rows.packages);
    await setDefaultWarehouse({ id: 2, expectedRevision: 1 }, actor);
    expect(db.rows.warehouses.map(row => row.isDefault)).toEqual([false, true]);
    expect(db.rows.warehouses.map(row => row.revision)).toEqual([2, 2]);
    expect(JSON.stringify(db.rows.packages)).toBe(originalPackages);
    expect(db.calls[0]).toBe("advisory-lock");
    expect(db.rows.activity_logs).toHaveLength(1);
  });
  it("default switch rollback leaves old default if audit fails", async () => {
    db.rows.warehouses = [warehouse(1, { isDefault: true }), warehouse(2)];
    db.failAudit = true;
    await expect(setDefaultWarehouse({ id: 2, expectedRevision: 1 }, actor)).rejects.toThrow("AUDIT_FAILED");
    expect(db.rows.warehouses.map(row => row.isDefault)).toEqual([true, false]);
    expect(db.rollbacks).toBe(1);
  });
  it("inactive warehouse cannot become default", async () => {
    db.rows.warehouses = [warehouse(1, { isActive: false })];
    await expect(setDefaultWarehouse({ id: 1, expectedRevision: 1 }, actor)).rejects.toThrow("已停用");
    expect(db.calls).not.toContain("update:warehouses");
  });
  it.each([
    [true, [0, 0, 0, 0, 0], "預設倉庫"],
    [false, [1, 0, 0, 0, 0], "未完成作業"],
    [false, [0, 1, 0, 0, 0], "未完成作業"],
    [false, [0, 0, 1, 0, 0], "未完成作業"],
    [false, [0, 0, 0, 1, 0], "未完成作業"],
    [false, [0, 0, 0, 0, 1], "庫存或預留"],
  ] as const)("blocks deactivation dependency case %#", async (isDefault, counts, message) => {
    db.rows.warehouses = [warehouse(1, { isDefault })];
    db.scriptedCounts = Array.from(counts);
    await expect(setWarehouseActive({ id: 1, isActive: false, expectedRevision: 1 }, actor)).rejects.toThrow(message);
    expect(db.rows.warehouses[0].isActive).toBe(true);
    expect(db.calls).not.toContain("update:warehouses");
  });
  it("save cannot bypass deactivation guards", async () => {
    db.rows.warehouses = [warehouse(1)];
    db.scriptedCounts = [0, 0, 0, 0, 1];
    await expect(saveWarehouse({ ...saveFields, id: 1, expectedRevision: 1, isActive: false }, actor)).rejects.toThrow("庫存或預留");
  });
  it("activates and deactivates free warehouse with incremented revision and audit", async () => {
    db.rows.warehouses = [warehouse(1)];
    expect(await setWarehouseActive({ id: 1, isActive: false, expectedRevision: 1 }, actor)).toMatchObject({ isActive: false, revision: 2 });
    expect(await setWarehouseActive({ id: 1, isActive: true, expectedRevision: 2 }, actor)).toMatchObject({ isActive: true, revision: 3 });
    expect(db.rows.activity_logs).toHaveLength(2);
  });
  it("controlled assignment locks target and package, audits reason without rewriting other legacy", async () => {
    db.rows.warehouses = [warehouse(1)];
    db.rows.packages = [pkg(1, null), pkg(2, null)];
    expect(await assignLegacyPackageWarehouse({ packageId: 1, warehouseId: 1, expectedRevision: 1, reason: "人工確認到倉證據" }, actor)).toEqual({ success: true, packageId: 1, warehouseId: 1 });
    expect(db.rows.packages.map(row => row.warehouseId)).toEqual([1, null]);
    expect(db.calls.indexOf("lock:warehouses:update")).toBeLessThan(db.calls.indexOf("lock:packages:update"));
    expect(JSON.parse(String(db.rows.activity_logs[0].details)).reason).toBe("人工確認到倉證據");
    await expect(assignLegacyPackageWarehouse({ packageId: 1, warehouseId: 1, expectedRevision: 1, reason: "重試" }, actor)).rejects.toMatchObject({ code: "CONFLICT" });
  });
  it.each([{ shipmentId: 1 }, { status: "SHIPPED" }, { status: "DELIVERED" }, { status: "CANCELLED" }, { sourceOrderItemId: 1 }])("does not assign legacy package with completed/fulfillment dependency %j", async extra => {
    db.rows.warehouses = [warehouse(1)];
    db.rows.packages = [pkg(1, null, extra)];
    await expect(assignLegacyPackageWarehouse({ packageId: 1, warehouseId: 1, expectedRevision: 1, reason: "測試" }, actor)).rejects.toThrow("不可指派倉庫");
    expect(db.rows.packages[0].warehouseId).toBeNull();
  });
});

describe("warehouse package/shipment transaction workflows", () => {
  it("batch prealert validates every warehouse before any insert", async () => {
    db.rows.warehouses = [warehouse(1), warehouse(2, { isActive: false })];
    await expect(createPackagesWithWarehouse([{ trackingNumber: "TEST_A", productName: "測試", userId: 10, warehouseId: 1 }, { trackingNumber: "TEST_B", productName: "測試", userId: 10, warehouseId: 2 }])).rejects.toThrow("已停用");
    expect(db.rows.packages).toEqual([]);
    expect(db.rollbacks).toBe(1);
  });
  it("prealerts persist explicit selected IDs and PENDING status", async () => {
    db.rows.warehouses = [warehouse(1), warehouse(2)];
    expect(await createPackagesWithWarehouse([{ trackingNumber: "TEST_A", productName: "測試", userId: 10, warehouseId: 2, status: "PENDING" }])).toEqual([1]);
    expect(db.rows.packages[0]).toMatchObject({ warehouseId: 2, userId: 10, status: "PENDING" });
  });
  it("receive atomically validates exact selected warehouse and never binds null", async () => {
    db.rows.warehouses = [warehouse(1), warehouse(2)];
    db.rows.packages = [pkg(1, 1), pkg(2, null)];
    await expect(updatePackageAtWarehouse(1, 2, { status: "RECEIVED" }, actor)).rejects.toThrow("不同");
    await expect(updatePackageAtWarehouse(2, 1, { status: "RECEIVED" }, actor)).rejects.toThrow("管理員先確認");
    await updatePackageAtWarehouse(1, 1, { status: "RECEIVED", warehouseId: 2 }, actor);
    expect(db.rows.packages[0]).toMatchObject({ warehouseId: 1, status: "RECEIVED" });
    expect(db.rows.packages[1]).toMatchObject({ warehouseId: null, status: "PENDING" });
  });
  it("batch receive rollback avoids partially updating valid packages when one is legacy", async () => {
    db.rows.warehouses = [warehouse(1), warehouse(2)];
    db.rows.packages = [pkg(1, 1), pkg(2, null)];
    await expect(updatePackagesAtWarehouse([1, 2], 1, { status: "RECEIVED" }, actor)).rejects.toThrow("管理員先確認");
    expect(db.rows.packages.map(row => row.status)).toEqual(["PENDING", "PENDING"]);
  });
  it("legacy single warehouse receive stays null", async () => {
    db.rows.warehouses = [warehouse(1)];
    db.rows.packages = [pkg(1, null)];
    await updatePackageAtWarehouse(1, undefined, { status: "RECEIVED" }, actor);
    expect(db.rows.packages[0]).toMatchObject({ warehouseId: null, status: "RECEIVED" });
  });
  it("transaction-time shipment lock verifies ownership/status/warehouse", async () => {
    db.rows.warehouses = [warehouse(1), warehouse(2)];
    db.rows.packages = [pkg(1, 1, { status: "RECEIVED" }), pkg(2, 1, { status: "RETURNED" })];
    const rows = await lockShipmentWarehousePackages(db as never, [1, 2], 10, 1, 1);
    expect(rows).toHaveLength(2);
    db.rows.packages[1].warehouseId = 2;
    await expect(lockShipmentWarehousePackages(db as never, [1, 2], 10, 1)).rejects.toThrow("不同或尚未確認");
    db.rows.packages[1].warehouseId = 1;
    db.rows.packages[1].userId = 11;
    await expect(lockShipmentWarehousePackages(db as never, [1, 2], 10, 1)).rejects.toMatchObject({ code: "CONFLICT" });
  });
  it("shipment locking rejects missing, duplicate or already attached packages", async () => {
    db.rows.warehouses = [warehouse(1)];
    db.rows.packages = [pkg(1, 1, { status: "RECEIVED", shipmentId: 5 })];
    await expect(lockShipmentWarehousePackages(db as never, [1], 10, 1)).rejects.toThrow("無法集運");
    await expect(lockShipmentWarehousePackages(db as never, [1, 1], 10, 1)).rejects.toThrow("重複選擇");
    await expect(lockShipmentWarehousePackages(db as never, [9], 10, 1)).rejects.toThrow("無法集運");
  });
  it("dispatch retains all-null legacy compatibility, refuses snapshot/record mismatch", async () => {
    db.rows.packages = [pkg(1, null, { shipmentId: 5 })];
    await expect(assertShipmentWarehouseBinding({ id: 5, warehouseId: null })).resolves.toBeUndefined();
    await expect(assertShipmentWarehouseBinding({ id: 5, warehouseId: 1 })).rejects.toThrow("不一致");
  });
});

describe("real tRPC authentication and DTO validation", () => {
  function context(role: "admin" | "user" | null): TrpcContext {
    return { user: role ? { ...actor, role } : null, req: {}, res: {} } as TrpcContext;
  }
  it("public list works without authentication, admin actions reject anonymous and regular users", async () => {
    await expect(warehousesRouter.createCaller(context(null)).list()).resolves.toEqual([]);
    await expect(warehousesRouter.createCaller(context(null)).adminList()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(warehousesRouter.createCaller(context("user")).save(saveFields)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(db.rows.warehouses).toEqual([]);
  });
  it("admin create is real service-backed; editing without revision is rejected by DTO", async () => {
    const caller = warehousesRouter.createCaller(context("admin"));
    const row = await caller.save(saveFields);
    expect(row.code).toBe("TEST_NEW");
    await expect(caller.save({ ...saveFields, id: row.id })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(db.rows.warehouses).toHaveLength(1);
  });
  it("does not expose permanent delete/importLegacy mutations", () => {
    expect(Object.keys(warehousesRouter._def.procedures)).toEqual(["list", "adminList", "save", "setActive", "setDefault", "assignLegacyPackage"]);
  });
});

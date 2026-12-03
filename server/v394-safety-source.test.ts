import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Column, getTableName, SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import type { TrpcContext } from "./_core/context.ts";
import { selectTrackingCandidate } from "../shared/trackingMatch.ts";
const m = vi.hoisted(() => {
  const blocked: (...args: any[]) => any = () => { throw new Error("UNSCRIPTED_DB_OR_PROVIDER_CALL"); };
  return {
    getDb: vi.fn(blocked), withTransaction: vi.fn(blocked), getPackageById: vi.fn(blocked),
    listPackagesByUser: vi.fn(blocked), getPackagesByIds: vi.fn(blocked), getUserById: vi.fn(blocked),
    listAllPackages: vi.fn(blocked), listPackageBoxes: vi.fn(blocked), createActivityLog: vi.fn(blocked),
    getSettingByKey: vi.fn(blocked), getAdminUsersWithLine: vi.fn(blocked), getUserPermissions: vi.fn(blocked),
    updatePackage: vi.fn(blocked), deletePackage: vi.fn(blocked), createPackage: vi.fn(blocked),
    searchUnclaimedPackages: vi.fn(blocked), claimPackage: vi.fn(blocked), createPackageBox: vi.fn(blocked),
    updatePackageBox: vi.fn(blocked), deletePackageBox: vi.fn(blocked), listPendingReviewPackages: vi.fn(blocked),
    listPackagesWithUrl: vi.fn(blocked), listUsers: vi.fn(blocked),
    findForecastedByTrackingNumber: vi.fn(blocked), sendLinePush: vi.fn(blocked), getSiteUrl: vi.fn(blocked),
  };
});
// Absolute .ts paths are mandatory. Missing exports / unconfigured methods THROW, never importActual / fallback to DB.
vi.mock("./db.ts", () => m);
vi.mock("./db/packages.ts", () => ({ findForecastedByTrackingNumber: m.findForecastedByTrackingNumber }));
vi.mock("./linePush.ts", () => ({ sendLinePush: m.sendLinePush, getSiteUrl: m.getSiteUrl }));
import { packagesRouter as memberRouter } from "./routers/packages.ts";
import { packagesRouter as adminRouter } from "./routers/admin/packages.ts";
import { lockShipmentWarehousePackages, updatePackageAtWarehouse, updatePackagesAtWarehouse, sameShipmentWarehouse } from "./services/warehouses.ts";
import { packages, shipments } from "../drizzle/schema.ts";

type Row = Record<string, any>;
const dialect = new PgDialect();
const now = new Date("2026-01-01T00:00:00Z");
const image = "https://example.invalid/source.jpg";
const warehouse = { id: 1, code: "QA_ONLY", name: "測試倉", isActive: true, isDefault: true, revision: 1, createdAt: now, updatedAt: now };
function sourcePackage(extra: Row = {}): Row {
  return { id: 1, userId: 10, warehouseId: 1, sourceOrderId: 20, sourceOrderItemId: 30, trackingNumber: "QA_SOURCE_TRACK", productName: "測試商品", quantity: 2, modelNumber: "QA_SKU", spec: "藍／大", note: "商城送倉預報", productImages: [image], status: "PENDING", claimInfoRevision: 0, shipmentId: null, createdAt: now, updatedAt: now, ...extra };
}
function legacyPackage(extra: Row = {}): Row { return sourcePackage({ sourceOrderId: null, sourceOrderItemId: null, ...extra }); }
/** Bounded state-backed transaction mock. Unknown tables / SQL / methods fail closed. State commits once or fully restores on any exception. */
class MemoryDb {
  rows: Record<string, Row[]> = {
    operation_receipts: [], package_claim_submission_receipts: [], admin_role_assignments: [], admin_roles: [], users: [{ id: 99, role: "admin", isActive: true, permissions: [] }, { id: 10, role: "user", isActive: true, permissions: [] }], packages: [sourcePackage()], warehouses: [{ ...warehouse }], shipments: [], activity_logs: [],
    package_boxes: [], mall_skus: [],
    mall_orders: [{ id: 20, userId: 10, status: "OPEN", paymentStatus: "APPROVED" }],
    mall_fulfillment_groups: [{ id: 40, orderId: 20, deliveryMode: "WAREHOUSE", warehouseId: 1, warehouseSnapshot: { id: 1 }, status: "FULFILLED" }],
    mall_order_items: [{ id: 30, orderId: 20, groupId: 40, packageId: 1, warehouseId: 1, deliveryMode: "WAREHOUSE", quantity: 2, fulfilledAt: now, receivedBackAt: null, restockedAt: null, reservationReleasedAt: null, trackingNumber: "QA_SOURCE_TRACK", snapshot: { productName: "測試商品", skuCode: "QA_SKU", color: "藍", size: "大", style: "", warehouse: { id: 1 } } }],
  };
  calls: string[] = [];
  commits = 0;
  rollbacks = 0;
  failAudit = false;
  beforePackageLock?: () => void;
  table(name: string) { if (!Object.prototype.hasOwnProperty.call(this.rows, name)) throw new Error(`UNSCRIPTED_TABLE:${name}`); return this.rows[name]; }
  matches(row: Row, condition?: SQL): boolean {
    if (!condition) return true;
    const q = dialect.sqlToQuery(condition);
    const expression = q.sql.replace(/"[^"]+"\."([^"]+)"/g, (_,field)=>`r[${JSON.stringify(field)}]`).replace(/\$(\d+)/g,(_,n)=>`p[${Number(n)-1}]`).replace(/\band\b/gi,"&&").replace(/<>/g,"!==").replace(/(?<![<>!=])=(?!=)/g,"===").replace(/(r\["[^"]+"\])\s+in\s*\(([^)]+)\)/gi,"[$2].includes($1)");
    try { return !!Function("r","p",`return (${expression})`)(row,q.params); } catch { throw new Error(`UNSCRIPTED_SQL:${q.sql}`); }
  }
  select(projection?: Row) {
    let table = ""; let condition: SQL | undefined; let cap: number | undefined; let lock: string | undefined;
    const chain = {
      from: (t: Parameters<typeof getTableName>[0]) => { table = getTableName(t); this.table(table); return chain; },
      where: (q: SQL) => { condition = q; return chain; },
      innerJoin: (t: Parameters<typeof getTableName>[0], _on: SQL) => { if (table !== "admin_role_assignments" || getTableName(t) !== "admin_roles" || this.rows.admin_role_assignments.length) throw new Error("UNSCRIPTED_ROLE_JOIN"); return chain; },
      orderBy: (..._args: unknown[]) => chain,
      limit: (n: number) => { cap = n; return chain; },
      for: (mode: string) => { if (mode !== "update") throw new Error("UNSCRIPTED_LOCK"); lock = mode; return chain; },
      then: (resolve: (rows: Row[]) => unknown, reject: (e: unknown) => unknown) => {
        try {
          if (lock) { this.calls.push(`lock:${table}`); if (table === "packages") { const callback = this.beforePackageLock; this.beforePackageLock = undefined; callback?.(); } }
          this.calls.push(`select:${table}`);
          let rows = this.table(table).filter(r => this.matches(r, condition));
          if (cap) rows = rows.slice(0, cap);
          if (projection) this.calls.push(`project:${table}:${Object.keys(projection).join(",")}`);
          return Promise.resolve(rows.map(r => projection ? Object.fromEntries(Object.entries(projection).map(([key, column]) => {
            if (!(column instanceof Column) || getTableName(column.table) !== table) throw new Error(`UNSCRIPTED_PROJECTION:${table}:${key}`);
            return [key, r[column.name]];
          })) : { ...r })).then(resolve, reject);
        } catch (e) { return Promise.reject(e).then(resolve, reject); }
      },
    };
    return chain;
  }
  update(t: Parameters<typeof getTableName>[0]) {
    const table = getTableName(t); this.table(table);
    return { set: (data: Row) => ({ where: (condition: SQL) => {
      const apply=()=>{this.calls.push(`update:${table}`); const found=this.table(table).filter(r=>this.matches(r,condition)); for(const row of found)for(const [key,value]of Object.entries(data)){
        if(value instanceof SQL){const text=dialect.sqlToQuery(value).sql;if(key==="claimInfoRevision"&&text==='"packages"."claimInfoRevision"+1')row[key]=Number(row[key])+1;else if(key==="updatedAt"&&text.startsWith("GREATEST(clock_timestamp()"))row[key]=new Date(Math.max(Date.now(),new Date(row[key]).getTime()+1));else throw new Error(`UNSCRIPTED_UPDATE:${text}`);}else row[key]=value;
      }return found;};return {returning:async()=>apply().map(row=>({id:row.id})),then:(resolve:any,reject:any)=>Promise.resolve().then(apply).then(resolve,reject)};
    } }) };
  }
  delete(t: Parameters<typeof getTableName>[0]) {
    const table = getTableName(t); this.table(table);
    return { where: async (condition: SQL) => { this.calls.push(`delete:${table}`); this.rows[table] = this.table(table).filter(r => !this.matches(r, condition)); } };
  }
  insert(t: Parameters<typeof getTableName>[0]) {
    const table = getTableName(t); this.table(table);
    return { values: (data: Row | Row[]) => {
      const apply = () => {
        if (table === "activity_logs" && this.failAudit) throw new Error("QA_AUDIT_FAILURE");
        this.calls.push(`insert:${table}`);
        return (Array.isArray(data) ? data : [data]).map(fields => {
          const row = { id: this.table(table).length + 80, ...fields }; this.table(table).push(row); return row;
        });
      };
      return { then: (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) => Promise.resolve().then(apply).then(resolve, reject), returning: async () => apply() };
    } };
  }
  async execute(query: SQL) {
    if (!dialect.sqlToQuery(query).sql.includes("pg_advisory_xact_lock")) throw new Error("UNSCRIPTED_EXECUTE");
    this.calls.push("warehouse-config-lock");
  }
  async transaction<T>(fn: (tx: any) => Promise<T>): Promise<T> {
    const snapshot = structuredClone(this.rows);
    try { const result = await fn(this); this.commits++; return result; }
    catch (e) { this.rows = snapshot; this.rollbacks++; throw e; }
  }
}
let db: MemoryDb;
const member = { user: { id: 10, role: "user", name: "測試會員" }, req: {}, res: {} } as TrpcContext;
const admin = { user: { id: 99, role: "admin", name: "測試管理員" }, req: {}, res: {} } as TrpcContext;
const actor = { id: 99 };
beforeEach(() => {
  vi.clearAllMocks(); db = new MemoryDb();
  m.getDb.mockResolvedValue(db);
  m.withTransaction.mockImplementation((fn) => db.transaction(fn));
  m.getPackageById.mockImplementation(async (id) => { const row = db.rows.packages.find(p => p.id === id); return row ? { ...row } : null; });
  m.getPackagesByIds.mockImplementation(async (ids) => db.rows.packages.filter(p => ids.includes(p.id)).map(p => ({ ...p })));
  m.getUserById.mockImplementation(async (id) => ({ id, isActive: true, lineUserId: null }));
  m.createActivityLog.mockImplementation(async () => undefined);
  m.listPackageBoxes.mockResolvedValue([]);
  // DB lookup seam only: the actual router, intake service and source guards remain unmocked.
  m.findForecastedByTrackingNumber.mockImplementation(async (trackingNumber, transaction) => {
    if (transaction !== db) throw new Error("UNSCRIPTED_FORECAST_TRANSACTION");
    return selectTrackingCandidate(db.rows.packages.filter(p => p.status === "PENDING").map(p => ({ ...p, trackingNumber: p.trackingNumber })), trackingNumber);
  });
});
afterEach(() => {
  expect(m.getDb.mock.results.every(result => result.type === "return")).toBe(true);
  expect(m.updatePackage).not.toHaveBeenCalled();
  expect(m.deletePackage).not.toHaveBeenCalled();
  expect(m.sendLinePush).not.toHaveBeenCalled();
  expect(m.getSiteUrl).not.toHaveBeenCalled();
});

describe("V394 source member router actual transaction", () => {
  it.each([
    ["trackingNumber", "QA_REWRITTEN"], ["quantity", 100], ["productName", "非訂單品名"], ["modelNumber", "OTHER"], ["spec", "錯誤規格"], ["note", "改寫備註"],
  ])("PENDING source rejects %s without mutating snapshot", async (key, value) => {
    const before = structuredClone(db.rows.packages);
    await expect(memberRouter.createCaller(member).update({ id: 1, operationKey: `RBB_UPDATE_${db.commits}_${db.rollbacks}`, expectedUpdatedAt: db.rows.packages[0].updatedAt.toISOString(), [key]: value })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(db.rows.packages).toEqual(before); expect(db.rollbacks).toBe(1); expect(m.updatePackage).not.toHaveBeenCalled();
  });
  it.each(["userId", "warehouseId", "sourceOrderId", "sourceOrderItemId"])("strict member input rejects undeclared %s", async key => {
    await expect(memberRouter.createCaller(member).update({ id: 1, operationKey: `RBB_UPDATE_${db.commits}_${db.rollbacks}`, expectedUpdatedAt: db.rows.packages[0].updatedAt.toISOString(), [key]: 200 } as any)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(m.withTransaction).not.toHaveBeenCalled();
  });
  it.each(["PENDING", "RECEIVED"])("valid %s source allows only URL/image supplement and retains purchase fields", async status => {
    db.rows.packages[0].status = status;
    const before = { ...db.rows.packages[0] };
    await expect(memberRouter.createCaller(member).update({ id: 1, operationKey: `RBB_UPDATE_${db.commits}_${db.rollbacks}`, expectedUpdatedAt: db.rows.packages[0].updatedAt.toISOString(), productUrl: "example.invalid/product", productImages: [image] })).resolves.toEqual({ success: true, replayed: false });
    expect(db.rows.packages[0]).toMatchObject({ ...before, productUrl: "https://example.invalid/product", claimInfoRevision: 1, updatedAt: expect.any(Date) });
    expect(db.commits).toBe(1); expect(m.updatePackage).not.toHaveBeenCalled();
    expect(db.calls.indexOf("lock:mall_orders")).toBeLessThan(db.calls.indexOf("lock:packages"));
  });
  it("RECEIVED source URL-only keeps existing photo instead of requiring replacement", async () => {
    db.rows.packages[0].status = "RECEIVED";
    await memberRouter.createCaller(member).update({ id: 1, operationKey: `RBB_UPDATE_${db.commits}_${db.rollbacks}`, expectedUpdatedAt: db.rows.packages[0].updatedAt.toISOString(), productUrl: "https://example.invalid/product" });
    expect(db.rows.packages[0].productImages).toEqual([image]);
  });
  it("legacy PENDING still fully editable; old received photo guard remains", async () => {
    db.rows.packages = [legacyPackage()];
    await memberRouter.createCaller(member).update({ id: 1, operationKey: `RBB_UPDATE_${db.commits}_${db.rollbacks}`, expectedUpdatedAt: db.rows.packages[0].updatedAt.toISOString(), trackingNumber: "QA_NEW", quantity: 8, productName: "新名稱", modelNumber: "NEW", spec: "新規格", note: "備註" });
    expect(db.rows.packages[0]).toMatchObject({ trackingNumber: "QA_NEW", quantity: 8, productName: "新名稱", warehouseId: 1 });
    expect(db.calls).not.toContain("select:mall_orders");
    db.rows.packages[0].status = "RECEIVED"; db.rows.packages[0].productImages = [];
    await expect(memberRouter.createCaller(member).update({ id: 1, operationKey: `RBB_UPDATE_${db.commits}_${db.rollbacks}`, expectedUpdatedAt: db.rows.packages[0].updatedAt.toISOString(), productUrl: "https://example.invalid/p" })).rejects.toThrow("至少需要保留");
  });
  it("membership or shipment attachment changing before row lock rejects stale update", async () => {
    db.beforePackageLock = () => { db.rows.packages[0].shipmentId = 77; };
    await expect(memberRouter.createCaller(member).update({ id: 1, operationKey: `RBB_UPDATE_${db.commits}_${db.rollbacks}`, expectedUpdatedAt: db.rows.packages[0].updatedAt.toISOString(), productImages: [image] })).rejects.toThrow("集運單");
    expect(db.calls).not.toContain("update:packages");
  });
  it("source prealert deletion is forbidden; legacy deletion still works", async () => {
    await expect(memberRouter.createCaller(member).delete({ id: 1 })).rejects.toThrow("不可刪除");
    expect(db.rows.packages).toHaveLength(1);
    db.rows.packages = [legacyPackage()];
    await memberRouter.createCaller(member).delete({ id: 1 });
    expect(db.rows.packages).toEqual([]);
  });
  it("another member receives NOT_FOUND before any mall order lock", async () => {
    db.rows.packages[0].userId = 11;
    await expect(memberRouter.createCaller(member).update({ id: 1, operationKey: `RBB_UPDATE_${db.commits}_${db.rollbacks}`, expectedUpdatedAt: db.rows.packages[0].updatedAt.toISOString(), productImages: [image] })).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(db.calls).not.toContain("select:mall_orders");
  });
  it("multiwarehouse member batch prealert still inserts independent PENDING legacy parcels", async () => {
    db.rows.warehouses.push({ ...warehouse, id: 2, code: "QA_TWO", isDefault: false });
    const result = await memberRouter.createCaller(member).batchCreate({ operationKey: "RBB_BATCH_CREATE", packages: [
      { trackingNumber: "QA_PRE_ONE", warehouseId: 1, productName: "測試一", productImages: [image] },
      { trackingNumber: "QA_PRE_TWO", warehouseId: 2, productName: "測試二", productImages: [image] },
    ] });
    expect(result.count).toBe(2);
    expect(db.rows.packages.slice(1).map(p => [p.warehouseId, p.status, p.userId])).toEqual([[1, "PENDING", 10], [2, "PENDING", 10]]);
    expect(db.commits).toBe(1);
  });
});

const corruptions: Array<[string, (db: MemoryDb) => void]> = [
  ["only order source", d => { d.rows.packages[0].sourceOrderItemId = null; }],
  ["only item source", d => { d.rows.packages[0].sourceOrderId = null; }],
  ["missing source order", d => { d.rows.mall_orders = []; }],
  ["missing source item", d => { d.rows.mall_order_items = []; }],
  ["source owner mismatch", d => { d.rows.mall_orders[0].userId = 11; }],
  ["refunded payment while OPEN", d => { d.rows.mall_orders[0].paymentStatus = "REFUNDED"; }],
  ["unapproved payment", d => { d.rows.mall_orders[0].paymentStatus = "PENDING"; }],
  ["unknown order status", d => { d.rows.mall_orders[0].status = "UNKNOWN"; }],
  ["deleted source member", d => { d.rows.mall_orders[0].userId = null; }],
  ["wrong item order", d => { d.rows.mall_order_items[0].orderId = 21; }],
  ["wrong group order", d => { d.rows.mall_fulfillment_groups[0].orderId = 21; }],
  ["wrong reverse package", d => { d.rows.mall_order_items[0].packageId = 2; }],
  ["wrong item warehouse", d => { d.rows.mall_order_items[0].warehouseId = 2; }],
  ["wrong group warehouse", d => { d.rows.mall_fulfillment_groups[0].warehouseId = 2; }],
  ["wrong warehouse snapshot", d => { d.rows.mall_order_items[0].snapshot.warehouse.id = 2; }],
  ["source parcel null warehouse", d => { d.rows.packages[0].warehouseId = null; }],
  ["cancelled source group", d => { d.rows.mall_fulfillment_groups[0].status = "CANCELLED"; }],
  ["unknown source group state", d => { d.rows.mall_fulfillment_groups[0].status = "UNKNOWN"; }],
  ["direct-TW item", d => { d.rows.mall_order_items[0].deliveryMode = "DIRECT_TW"; }],
  ["item not fulfilled", d => { d.rows.mall_order_items[0].fulfilledAt = null; }],
  ["item returned in part", d => { d.rows.mall_order_items[0].receivedBackAt = now; }],
  ["item restocked", d => { d.rows.mall_order_items[0].restockedAt = now; }],
  ["reservation released", d => { d.rows.mall_order_items[0].reservationReleasedAt = now; }],
  ["changed existing tracking snapshot", d => { d.rows.packages[0].trackingNumber = "QA_TAMPERED"; }],
  ["changed existing quantity snapshot", d => { d.rows.packages[0].quantity = 5; }],
  ["changed existing product snapshot", d => { d.rows.packages[0].productName = "其他"; }],
  ["changed existing SKU snapshot", d => { d.rows.packages[0].modelNumber = "OTHER"; }],
  ["changed existing spec snapshot", d => { d.rows.packages[0].spec = "OTHER"; }],
];
describe("V394 source failclosed on actual source transaction", () => {
  it.each(corruptions)("%s cannot be supplemented or admitted to new shipment", async (_name, corrupt) => {
    corrupt(db);
    await expect(memberRouter.createCaller(member).update({ id: 1, operationKey: `RBB_UPDATE_${db.commits}_${db.rollbacks}`, expectedUpdatedAt: db.rows.packages[0].updatedAt.toISOString(), productImages: [image] })).rejects.toMatchObject({ code: "CONFLICT" });
    db.rows.packages[0].status = "RECEIVED";
    await expect(db.transaction(async tx => {
      await lockShipmentWarehousePackages(tx, [1], 10, 1, 1);
      await tx.insert(shipments).values({ userId: 10 }).returning();
    })).rejects.toMatchObject({ code: "CONFLICT" });
    expect(db.rows.shipments).toEqual([]); expect(db.calls).not.toContain("update:packages");
  });
  it.each(["RETURNED", "CANCELLED", "EXPIRED", "RETURN_REQUESTED"])("terminal/return order %s blocks even leftover RECEIVED package", async status => {
    db.rows.mall_orders[0].status = status;
    db.rows.packages[0].status = "RECEIVED";
    await expect(db.transaction(tx => lockShipmentWarehousePackages(tx, [1], 10, 1, 1))).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(memberRouter.createCaller(member).update({ id: 1, operationKey: `RBB_UPDATE_${db.commits}_${db.rollbacks}`, expectedUpdatedAt: db.rows.packages[0].updatedAt.toISOString(), productImages: [image] })).rejects.toMatchObject({ code: "CONFLICT" });
    expect(db.rows.packages[0].status).toBe("RECEIVED"); expect(db.rows.shipments).toEqual([]);
  });
  it("refund completed between preflight and transaction cannot create shipment", async () => {
    db.rows.packages[0].status = "RECEIVED";
    const preflight = await m.getPackagesByIds([1]);
    expect(sameShipmentWarehouse(preflight, 1)).toBe(1);
    // Existing refund flow can leave non-restocked source package RECEIVED. Guard trusts locked ledger, not status alone.
    db.rows.mall_orders[0].status = "RETURNED";
    db.rows.mall_orders[0].paymentStatus = "REFUNDED";
    await expect(db.transaction(async tx => {
      const locked = await lockShipmentWarehousePackages(tx, [1], 10, 1, 1);
      const [shipment] = await tx.insert(shipments).values({ userId: 10, warehouseId: 1 }).returning();
      await tx.update(packages).set({ shipmentId: shipment.id }).where(eqId(locked[0].id));
    })).rejects.toMatchObject({ code: "CONFLICT" });
    expect(db.rows.shipments).toEqual([]); expect(db.rows.packages[0].shipmentId).toBeNull();
  });
  it("unlocked discovery cannot hide a newly added source association", async () => {
    db.rows.packages = [legacyPackage({ status: "RECEIVED" })];
    db.beforePackageLock = () => { Object.assign(db.rows.packages[0], { sourceOrderId: 20, sourceOrderItemId: 30 }); };
    await expect(db.transaction(tx => lockShipmentWarehousePackages(tx, [1], 10, 1, 1))).rejects.toMatchObject({ code: "CONFLICT" });
  });
  it.each(["OPEN", "COMPLETED"])("valid %s paid source can join shipment, after parent before package locks", async status => {
    db.rows.mall_orders[0].status = status; db.rows.packages[0].status = "RECEIVED"; db.rows.packages[0].billingCategory = "general";
    await db.transaction(async tx => {
      await lockShipmentWarehousePackages(tx, [1], 10, 1, 1);
      const [shipment] = await tx.insert(shipments).values({ userId: 10, warehouseId: 1 }).returning();
      await tx.update(packages).set({ shipmentId: shipment.id, status: "SHIPPED" }).where(eqId(1));
    });
    expect(db.rows.shipments).toHaveLength(1); expect(db.rows.packages[0].status).toBe("SHIPPED");
    expect(db.calls.indexOf("lock:mall_orders")).toBeLessThan(db.calls.indexOf("lock:warehouses"));
    expect(db.calls.indexOf("lock:mall_order_items")).toBeLessThan(db.calls.indexOf("lock:packages"));
  });
  it("all-null non-mall legacy RETURNED packages remain eligible; mixed warehouse rejects", async () => {
    db.rows.packages = [legacyPackage({ warehouseId: null, status: "RETURNED", billingCategory: "general" })];
    await expect(db.transaction(tx => lockShipmentWarehousePackages(tx, [1], 10, null))).resolves.toHaveLength(1);
    expect(db.calls).not.toContain("select:mall_orders");
    db.rows.packages.push(legacyPackage({ id: 2, status: "RECEIVED", warehouseId: 1, billingCategory: "general" }));
    await expect(db.transaction(tx => lockShipmentWarehousePackages(tx, [1, 2], 10, null))).rejects.toThrow("不同或尚未確認");
  });
});
// Build SQL with the real Drizzle operator; the mock never accepts arbitrary predicates.
import { eq } from "drizzle-orm";
const eqId = (id: number) => eq(packages.id, id);

describe("V394 source admin actual router and warehouse transaction", () => {
  it.each([
    { userId: 11, ownerChangeReason: "QA更正" }, { trackingNumber: "OTHER" }, { productName: "OTHER" }, { quantity: 8 }, { spec: "OTHER" }, { modelNumber: "OTHER" }, { warehouseId: 2 },
  ])("source update rejects snapshot/owner change %j", async patch => {
    const before = structuredClone(db.rows.packages);
    await expect(adminRouter.createCaller(admin).update({ id: 1, ...patch })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(db.rows.packages).toEqual(before); expect(m.updatePackage).not.toHaveBeenCalled(); expect(m.createActivityLog).not.toHaveBeenCalled();
  });
  it("assignUser cannot change source ownership", async () => {
    // @ts-expect-error Intentionally incomplete legacy DTO must still be rejected by the actual router.
    await expect(adminRouter.createCaller(admin).assignUser({ packageId: 1, userId: 11, warehouseId: 1 })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(db.rows.packages[0].userId).toBe(10); expect(m.getUserById).not.toHaveBeenCalled();
  });
  it("admin stale legacy pre-read cannot bypass locked source owner validation", async () => {
    m.getPackageById.mockResolvedValue(legacyPackage());
    await expect(adminRouter.createCaller(admin).update({ id: 1, userId: 11, ownerChangeReason: "QA" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(db.rows.packages[0].userId).toBe(10); expect(db.rollbacks).toBe(1);
  });
  it("valid source permits admin actual receive photo and box dimensions, not snapshot overwrite", async () => {
    await adminRouter.createCaller(admin).update({ id: 1, userId: 10, warehouseId: 1, productName: "測試商品", status: "RECEIVED", warehouseImages: [image], arrivedBoxesJson: [{ length: 10, width: 11, height: 12, weight: 2 }] });
    expect(db.rows.packages[0]).toMatchObject({ userId: 10, quantity: 2, spec: "藍／大", status: "RECEIVED", warehouseImages: [image], arrivedBoxesJson: [{ length: 10, width: 11, height: 12, weight: 2 }] });
    expect(db.rows.activity_logs).toHaveLength(1);
  });
  it("source operational update still validates ledger and fails closed after refund", async () => {
    db.rows.mall_orders[0].status = "RETURNED";
    await expect(adminRouter.createCaller(admin).update({ id: 1, warehouseImages: [image] })).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(updatePackageAtWarehouse(1, 1, { status: "RECEIVED", warehouseImages: [image] }, actor)).rejects.toMatchObject({ code: "CONFLICT" });
    expect(db.rows.packages[0].status).toBe("PENDING");
  });
  it("admin operational photo/status-only update works without needless warehouse re-selection", async () => {
    await adminRouter.createCaller(admin).update({ id: 1, status: "ARRIVED", warehouseRemark: "測試實收" });
    expect(db.rows.packages[0].status).toBe("RECEIVED");
  });
  it("real warehouse helper rejects source user override, even if router was bypassed", async () => {
    await expect(updatePackageAtWarehouse(1, 1, { status: "RECEIVED", userId: 11 }, actor)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(db.rows.packages[0].userId).toBe(10);
  });
  it("receive + audit failure restores package atomically", async () => {
    db.failAudit = true;
    await expect(updatePackageAtWarehouse(1, 1, { status: "RECEIVED", warehouseImages: [image] }, actor)).rejects.toThrow("QA_AUDIT_FAILURE");
    expect(db.rows.packages[0].status).toBe("PENDING"); expect(db.rows.activity_logs).toEqual([]); expect(db.rollbacks).toBe(1);
  });
  it("batch receive validates all sources before any update, preserves valid old parcel", async () => {
    db.rows.packages.push(legacyPackage({ id: 2 }));
    db.rows.mall_orders[0].status = "RETURNED";
    await expect(updatePackagesAtWarehouse([1, 2], 1, { status: "RECEIVED" }, actor)).rejects.toMatchObject({ code: "CONFLICT" });
    expect(db.rows.packages.map(p => p.status)).toEqual(["PENDING", "PENDING"]); expect(db.calls).not.toContain("update:packages");
  });
  it("legacy owner correction remains possible with reason, source snapshot never adopted", async () => {
    db.rows.packages = [legacyPackage()];
    await adminRouter.createCaller(admin).update({ id: 1, userId: 11, ownerChangeReason: "QA實際確認會員" });
    expect(db.rows.packages[0].userId).toBe(11); expect(m.createActivityLog).toHaveBeenCalled();
  });
  it("valid source matched forecast receive keeps purchased product even if admin form has different name", async () => {
    const before = structuredClone(db.rows);
    await expect(adminRouter.createCaller(admin).create({ matchForecastedId: 1, matchForecastedUpdatedAt: before.packages[0].updatedAt.toISOString(), userId: 10, warehouseId: 1, trackingNumber: "QA_SOURCE_TRACK", productName: "現場另一名稱", status: "PENDING" })).resolves.toEqual({ success: true, id: 1 });
    expect(db.rows.packages).toEqual([{ ...before.packages[0], status: "RECEIVED", updatedAt: expect.any(Date) }]);
    expect(db.rows.packages[0].updatedAt.getTime()).toBeGreaterThan(before.packages[0].updatedAt.getTime());
    expect(db.rows.mall_orders).toEqual(before.mall_orders);
    expect(db.rows.mall_fulfillment_groups).toEqual(before.mall_fulfillment_groups);
    expect(db.rows.mall_order_items).toEqual(before.mall_order_items);
    expect(db.rows.package_boxes).toEqual([]); expect(db.rows.activity_logs).toHaveLength(1);
    expect(db.commits).toBe(1); expect(db.rollbacks).toBe(0);
    expect(m.findForecastedByTrackingNumber).toHaveBeenCalledTimes(2);
    expect(m.findForecastedByTrackingNumber.mock.calls).toEqual([["QA_SOURCE_TRACK", db], ["QA_SOURCE_TRACK", db]]);
    expect(db.calls).toContain("project:packages:trackingNumber");
    expect(db.calls).toContain("project:package_boxes:id");
    const locks = ["mall_orders", "mall_fulfillment_groups", "mall_order_items", "warehouses", "packages"].map(table => db.calls.indexOf(`lock:${table}`));
    expect(locks.every(index => index >= 0)).toBe(true);
    expect(locks).toEqual([...locks].sort((a, b) => a - b));
  });
  it("matched source forecast rejects mismatch owner atomically", async () => {
    const before = structuredClone(db.rows);
    await expect(adminRouter.createCaller(admin).create({ matchForecastedId: 1, matchForecastedUpdatedAt: before.packages[0].updatedAt.toISOString(), userId: 11, warehouseId: 1, trackingNumber: "QA_SOURCE_TRACK", productName: "測試商品", status: "PENDING" })).rejects.toMatchObject({ code: "CONFLICT", message: "選擇的會員與預報包裹歸戶不同，請重新確認會員與配對資料" });
    expect(db.rows.packages[0].status).toBe("PENDING");
    expect(db.rows).toEqual(before); expect(db.commits).toBe(0); expect(db.rollbacks).toBe(1);
    expect(db.calls).toContain("lock:mall_orders"); expect(db.calls).toContain("lock:packages");
    expect(db.calls.some(call => /^(update|insert|delete):/.test(call))).toBe(false);
  });
  it("matched source forecast rejects a stale version without changing any row", async () => {
    const before = structuredClone(db.rows);
    await expect(adminRouter.createCaller(admin).create({ matchForecastedId: 1, matchForecastedUpdatedAt: "2025-12-31T23:59:59.999Z", userId: 10, warehouseId: 1, trackingNumber: "QA_SOURCE_TRACK", productName: "測試商品", status: "PENDING" })).rejects.toMatchObject({ code: "CONFLICT", message: "預報資料已更新，請重新查找配對後再入庫" });
    expect(db.rows).toEqual(before); expect(db.commits).toBe(0); expect(db.rollbacks).toBe(1);
    expect(db.calls).toContain("lock:mall_orders"); expect(db.calls).toContain("lock:packages");
    expect(db.calls.some(call => /^(update|insert|delete):/.test(call))).toBe(false);
  });
  it("matched forecast receive still rejects a corrupt source ledger through the actual intake guard", async () => {
    db.rows.mall_order_items[0].packageId = 999;
    const before = structuredClone(db.rows);
    await expect(adminRouter.createCaller(admin).create({ matchForecastedId: 1, userId: 10, warehouseId: 1, trackingNumber: "QA_SOURCE_TRACK", productName: "測試商品", status: "PENDING" })).rejects.toMatchObject({ code: "CONFLICT", message: "包裹與採購訂單資料不一致或已無法作業，請聯絡客服確認" });
    expect(db.rows).toEqual(before); expect(db.commits).toBe(0); expect(db.rollbacks).toBe(1);
    expect(db.calls).toContain("lock:mall_orders"); expect(db.calls).toContain("lock:packages");
    expect(db.calls.some(call => /^(update|insert|delete):/.test(call))).toBe(false);
  });
  it("matched source receive cannot bypass supplier progress before warehouse arrival", async () => {
    Object.assign(db.rows.mall_order_items[0], { skuId: 50, progressStatus: "CHINA_IN_TRANSIT", orderedAt: now, makingAt: now, chinaInTransitAt: now, warehouseArrivedAt: null, warehouseScannedAt: null });
    db.rows.mall_skus = [{ id: 50 }];
    db.rows.users[0].permissions = ["super_admin"];
    const before = structuredClone(db.rows);
    await expect(adminRouter.createCaller(admin).create({ matchForecastedId: 1, userId: 10, warehouseId: 1, trackingNumber: "QA_SOURCE_TRACK", productName: "測試商品", status: "PENDING" })).rejects.toMatchObject({ code: "BAD_REQUEST", message: "商品尚未登記中國到倉，不可跳掃碼入庫" });
    expect(db.rows).toEqual(before); expect(db.commits).toBe(0); expect(db.rollbacks).toBe(1);
    expect(db.calls.indexOf("lock:mall_skus")).toBeGreaterThan(db.calls.indexOf("lock:mall_order_items"));
    expect(db.calls.indexOf("lock:warehouses")).toBeGreaterThan(db.calls.indexOf("lock:mall_skus"));
    expect(db.calls).toContain("lock:packages");
    expect(db.calls.some(call => /^(update|insert|delete):/.test(call))).toBe(false);
  });
  it("admin source delete rejects; batch delete preserves sources while deleting legacy", async () => {
    await expect(adminRouter.createCaller(admin).delete({ id: 1 })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    db.rows.packages.push(legacyPackage({ id: 2 }));
    await expect(adminRouter.createCaller(admin).batchDelete({ ids: [1, 2] })).resolves.toEqual({ success: true, deleted: 1, skipped: 1 });
    expect(db.rows.packages.map(p => p.id)).toEqual([1]);
  });
  it("batch status-only operation revalidates source before writing", async () => {
    db.rows.mall_orders[0].status = "RETURNED";
    await expect(adminRouter.createCaller(admin).batchUpdateStatus({ ids: [1], status: "LOST" })).rejects.toMatchObject({ code: "CONFLICT" });
    expect(db.rows.packages[0].status).toBe("PENDING");
  });
  it("member claim-info cannot bypass source snapshot restriction", async () => {
    db.rows.packages[0].status = "PENDING_INFO";
    m.getPackageById.mockResolvedValue(legacyPackage({ status: "PENDING_INFO" }));
    await expect(memberRouter.createCaller(member).submitClaimInfo({ requestId: "RBB_CLAIM_REQUEST_1", expectedRevision: 0, packageId: 1, productName: "改寫", quantity: 100, productImages: [image], billingCategory: "general" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(db.rows.packages[0].quantity).toBe(2);
  });
});

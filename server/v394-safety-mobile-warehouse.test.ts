import { beforeEach, describe, expect, it, vi } from "vitest";
import { getTableName, SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
const m = vi.hoisted(() => {
  const names = ["getDb", "withTransaction", "getUserPermissions", "getPackagesByIds", "getUserById", "getOrCreateWallet", "getSettingByKey", "getMemberLevelByCode", "createNotification", "createPayment", "listServiceItems", "getAdminUsersWithLine", "reserveNextShipmentNumber", "createShipment", "getShipmentById", "listShipmentsByUser", "updateShipment", "getShipmentPackages", "updatePackage", "listRecipientsByUser", "atomicDeductBalance", "atomicDeductPoints", "atomicAddBalance", "atomicAddPoints", "createTransaction", "getPaymentByShipmentId", "createShipmentBoxes", "listShipmentBoxes", "createShipmentStatusEvent", "listShipmentStatusEvents", "createPackage", "deleteUserById", "getShipmentByAppRequestKey", "getUserByEmail", "getUserByOpenId", "listInvoices", "listPackagesByUser", "listPayments", "listTransactions", "updateUserProfile", "listNotifications", "markAllNotificationsRead", "markNotificationRead"];
  return Object.fromEntries(names.map(name => [name, vi.fn(() => { throw new Error(`UNCONFIGURED_DB_MOCK:${name}`); })]));
});
// Exact absolute .ts matching, no importOriginal / fallback to the real db.
vi.mock("/home/ubuntu/piggy-code-review/server/db.ts", () => m);
vi.mock("/home/ubuntu/piggy-code-review/server/_core/sdk.ts", () => ({ sdk: { authenticateRequest: () => { throw new Error("AUTH_PROVIDER_FORBIDDEN"); } } }));
vi.mock("/home/ubuntu/piggy-code-review/server/_core/appJwt.ts", () => ({ verifyAppAccessToken: () => { throw new Error("AUTH_PROVIDER_FORBIDDEN"); } }));
// Execute real packages.list caller/schema; the exact db.ts mock above remains fail-closed.
vi.mock("/home/ubuntu/piggy-code-review/server/routers/recipients.ts", () => ({ recipientsRouter: {} }));
vi.mock("/home/ubuntu/piggy-code-review/server/routers/wallet.ts", () => ({ walletRouter: {} }));
vi.mock("/home/ubuntu/piggy-code-review/server/linePush.ts", () => ({ sendLinePush: () => { throw new Error("LINE_FORBIDDEN"); }, writePushLog: () => { throw new Error("LINE_FORBIDDEN"); }, getSiteUrl: () => { throw new Error("LINE_FORBIDDEN"); } }));
vi.mock("/home/ubuntu/piggy-code-review/server/storage.ts", () => ({ storagePut: () => { throw new Error("STORAGE_FORBIDDEN"); } }));
vi.mock("/home/ubuntu/piggy-code-review/server/services/ecpay.ts", () => ({ createPaymentOrder: () => { throw new Error("PAYMENT_PROVIDER_FORBIDDEN"); } }));
vi.mock("/home/ubuntu/piggy-code-review/server/services/newebpay.ts", () => ({ createNewebpayOrder: () => { throw new Error("PAYMENT_PROVIDER_FORBIDDEN"); } }));
vi.mock("/home/ubuntu/piggy-code-review/server/services/clientFeatureFlags.ts", () => ({ getClientFeatureFlags: () => { throw new Error("UNEXPECTED_FEATURE_READ"); }, getClientPaymentFeatureFlags: async () => ({ walletEnabled: false, ecpayEnabled: false, newebpayEnabled: false, sinopacEnabled: false }) }));
import { appApiRouter } from "./appApiRoute";
import { shipmentsRouter } from "./routers/shipments";
import { DEFAULT_RATE_CONFIG } from "./services/pricing";
const dialect = new PgDialect();
type Row = Record<string, any>;
const now = new Date("2026-01-01T00:00:00Z");
const warehouse = (id: number) => ({ id, code: `QA_${id}`, name: `測試倉${id}`, recipient: "TEST", phone: "TEST", address: "測試專用地址", postalCode: "", isActive: true, isDefault: id === 22, revision: 1, createdAt: now, updatedAt: now });
const pkg = (id: number, warehouseId: number | null): Row => ({ id, warehouseId, userId: 10, trackingNumber: `QA_${id}`, productName: "測試品", status: "RECEIVED", shipmentId: null, sourceOrderId: null, sourceOrderItemId: null, productImages: ["https://example.invalid/fixture.jpg"], arrivedBoxesJson: [{ length: 10, width: 10, height: 10, weight: 1, type: "general" }], totalCalculatedFee: 0 });
class MemoryDb {
  rows: Record<string, Row[]> = { system_settings: [], packages: [pkg(1, 11), pkg(2, 11), pkg(3, 22), pkg(4, null)], warehouses: [warehouse(11), warehouse(22)], shipments: [], shipment_boxes: [], shipment_status_events: [] };
  commits = 0; rollbacks = 0; locks: string[] = [];
  beforeTransaction: (() => void) | null = null;
  async execute(q: SQL) { if (!dialect.sqlToQuery(q).sql.includes("pg_advisory_xact_lock")) throw new Error("UNSCRIPTED_EXECUTE"); this.locks.push("remote-config-lock"); }
  select() { return { from: (table: Parameters<typeof getTableName>[0]) => {
    const name = getTableName(table); if (!(name in this.rows)) throw new Error(`UNEXPECTED_TABLE:${name}`);
    let predicate: any = null;
    const result = () => {
      let rows = this.rows[name];
      if (predicate) {
        const q = dialect.sqlToQuery(predicate);
        if (name === "shipments" && /"userId" =/.test(q.sql) && /"appRequestKey" =/.test(q.sql)) {
          if (q.params.length !== 2) throw new Error(`UNSUPPORTED_RECEIPT_PREDICATE:${q.sql}`);
          rows = rows.filter(row => row.userId === q.params[0] && row.appRequestKey === q.params[1]);
        } else if (name === "shipment_status_events" && /"shipmentId" =/.test(q.sql) && /"userId" =/.test(q.sql)) {
          if (q.params.length !== 2) throw new Error(`UNSUPPORTED_RECEIPT_EVENT_PREDICATE:${q.sql}`);
          rows = rows.filter(row => row.shipmentId === q.params[0] && row.userId === q.params[1]);
        } else {
          if (!/"id" (?:=|in)/.test(q.sql) && !(name === "system_settings" && /"settingKey" in/.test(q.sql))) throw new Error(`UNSUPPORTED_PREDICATE:${q.sql}`);
          rows = rows.filter(row => q.params.includes(name === "system_settings" ? row.key : row.id));
        }
      }
      return rows.map(row => ({ ...row }));
    };
    const chain = { where: (p: unknown) => { predicate = p; return chain; }, orderBy: () => chain, limit: () => Promise.resolve(result()), for: (lock: string) => { this.locks.push(`${name}:${lock}`); return Promise.resolve(result()); }, then: (resolve: any, reject: any) => Promise.resolve(result()).then(resolve, reject) };
    return chain;
  } }; }
  insert(table: Parameters<typeof getTableName>[0]) { const name = getTableName(table); if (!(name in this.rows)) throw new Error(`UNEXPECTED_INSERT:${name}`); return { values: (data: Row | Row[]) => {
    const rows = (Array.isArray(data) ? data : [data]).map(row => ({ ...row, id: name === "shipments" ? 77 : this.rows[name].length + 1 }));
    const write = () => { this.rows[name].push(...rows); return rows; };
    return { returning: async () => write(), then: (resolve: any, reject: any) => Promise.resolve().then(write).then(resolve, reject) };
  } }; }
  update(table: Parameters<typeof getTableName>[0]) { const name = getTableName(table); if (name !== "packages") throw new Error(`UNEXPECTED_UPDATE:${name}`); return { set: (data: Row) => ({ where: async (p: any) => {
    const q = dialect.sqlToQuery(p); const row = this.rows[name].find(row => row.id === q.params[0]); if (!row) throw new Error("MOCK_UPDATE_MISSING"); Object.assign(row, data);
  } }) }; }
  async transaction(fn: (tx: MemoryDb) => Promise<unknown>) {
    this.beforeTransaction?.(); const snapshot = structuredClone(this.rows);
    try { const result = await fn(this); this.commits++; return result; }
    catch (error) { this.rows = snapshot; this.rollbacks++; throw error; }
  }
}
let db: MemoryDb;
const user = { id: 10, role: "user", loginMethod: "email", email: "fixture@example.invalid" };
const create = { recipientName: "TEST", phone: "TEST", shippingAddress: "台北市中正區重慶南路1號", idNumber: "TEST", packageIds: [1, 2], paymentMethod: "TRANSFER", disclaimerAgreed: true, warehouseId: 11 };
const context = { user, req: {}, res: {} } as Parameters<typeof shipmentsRouter.createCaller>[0];
async function rest(path: string, body: Row, method = "post") {
  // Execute actual Express route handler in memory; no listener, socket, HTTP or browser.
  const route = (appApiRouter as any).stack.find((layer: any) => layer.route?.path === path && layer.route.methods[method]);
  if (!route) throw new Error("REAL_REST_ROUTE_MISSING");
  let status = 200; let json: any;
  const res = { status: (n: number) => { status = n; return res; }, json: (v: any) => { json = v; return res; } };
  await route.route.stack[0].handle({ appUser: user, body, query: {}, headers: { "idempotency-key": "QA_ONLY_WAREHOUSE_KEY" }, protocol: "https", get: () => "example.invalid" }, res);
  return { status, json };
}
beforeEach(() => {
  db = new MemoryDb();
  for (const [name, fn] of Object.entries(m)) fn.mockReset().mockImplementation(() => { throw new Error(`UNCONFIGURED_DB_MOCK:${name}`); });
  m.getDb.mockImplementation(async () => db);
  m.withTransaction.mockImplementation(fn => db.transaction(fn));
  m.getPackagesByIds.mockImplementation(async ids => db.rows.packages.filter(row => ids.includes(row.id)).map(row => ({ ...row })));
  m.getUserById.mockResolvedValue({ id: 10, level: "NORMAL" });
  m.getMemberLevelByCode.mockResolvedValue(null); m.getOrCreateWallet.mockResolvedValue({ id: 1, points: "0" });
  m.getSettingByKey.mockImplementation(async key => key === "rates_config" ? { value: DEFAULT_RATE_CONFIG } : null);
  m.getShipmentByAppRequestKey.mockResolvedValue(null); m.listServiceItems.mockResolvedValue([]); m.getAdminUsersWithLine.mockResolvedValue([]);
  m.createNotification.mockResolvedValue(undefined); m.createPayment.mockResolvedValue(undefined);
  m.reserveNextShipmentNumber.mockResolvedValue({ shipmentNo: "QA_SHIPMENT_ONLY", numberScheme: "TEST", businessDate: "2026-01-01", dailySequence: 1 });
});
describe("actual REST warehouse forwarding, router and transaction safety", () => {
  it("matching non-default warehouse survives preview and transaction create", async () => {
    const preview = await rest("/api/v1/shipments/preview", { packageIds: [1, 2], warehouseId: 11 });
    expect(preview.status).toBe(200); expect(preview.json.data).toMatchObject({ warehouseId: 11, warehouse: { code: "QA_11" } });
    const result = await rest("/api/v1/shipments", create);
    expect(result.status).toBe(200); expect(result.json.data.id).toBe(77);
    expect(db.commits).toBe(1); expect(db.rows.shipments[0]).toMatchObject({ warehouseId: 11, userId: 10, breakdownJson: { warehouseSnapshot: { id: 11 } } });
    expect(db.locks).toContain("packages:update"); expect(db.locks).toContain("warehouses:update");
    expect(db.rows.packages.filter(row => [1, 2].includes(row.id)).every(row => row.shipmentId === 77)).toBe(true);
  });
  it("second active warehouse independently previews and creates its own snapshot", async () => {
    const preview = await rest("/api/v1/shipments/preview", { packageIds: [3], warehouseId: 22 });
    expect(preview.status).toBe(200); expect(preview.json.data.warehouseId).toBe(22);
    const result = await rest("/api/v1/shipments", { ...create, packageIds: [3], warehouseId: 22 });
    expect(result.status).toBe(200); expect(db.rows.shipments[0]).toMatchObject({ warehouseId: 22, breakdownJson: { warehouseSnapshot: { id: 22 } } });
    expect(db.rows.packages[2].shipmentId).toBe(77); expect(db.rows.packages[0].shipmentId).toBeNull();
  });
  it.each([[1, 3], [1, 4]])("different warehouse/legacy %j rejects both preview and submit before transaction", async ids => {
    expect((await rest("/api/v1/shipments/preview", { packageIds: ids })).status).toBe(400);
    expect((await rest("/api/v1/shipments", { ...create, packageIds: ids, warehouseId: undefined })).status).toBe(400);
    expect(m.withTransaction).not.toHaveBeenCalled(); expect(db.rows.shipments).toEqual([]);
  });
  it("REST mismatch is not dropped; wrong warehouse fails preview and submit", async () => {
    expect((await rest("/api/v1/shipments/preview", { packageIds: [1, 2], warehouseId: 22 })).status).toBe(400);
    expect((await rest("/api/v1/shipments", { ...create, warehouseId: 22 })).status).toBe(400);
    expect(db.rows.shipments).toEqual([]);
  });
  it.each([0, "11", null])("REST malformed warehouse %j is rejected by real typed router", async warehouseId => {
    expect((await rest("/api/v1/shipments/preview", { packageIds: [1], warehouseId })).status).toBe(400);
    expect((await rest("/api/v1/shipments", { ...create, warehouseId })).status).toBe(400);
    expect(db.commits).toBe(0);
  });
  it("single legacy previews and creates null binding despite two active new warehouses", async () => {
    const preview = await rest("/api/v1/shipments/preview", { packageIds: [4] });
    expect(preview.json.data.warehouseId).toBeNull();
    const result = await rest("/api/v1/shipments", { ...create, packageIds: [4], warehouseId: undefined });
    expect(result.status).toBe(200); expect(db.rows.shipments[0].warehouseId).toBeNull();
    expect(db.rows.shipments[0].breakdownJson.warehouseSnapshot).toBeNull();
  });
  it("changed binding between preview and submit is rejected", async () => {
    expect((await rest("/api/v1/shipments/preview", { packageIds: [1, 2], warehouseId: 11 })).status).toBe(200);
    db.rows.packages[1].warehouseId = 22;
    expect((await rest("/api/v1/shipments", create)).status).toBe(400); expect(db.rows.shipments).toEqual([]);
  });
  it("real transaction lock rechecks a race and rolls back with no package attachment/notification", async () => {
    db.beforeTransaction = () => { db.rows.packages[1].warehouseId = 22; };
    const result = await rest("/api/v1/shipments", create);
    expect(result.status).toBe(400); expect(db.rollbacks).toBe(1); expect(db.commits).toBe(0);
    expect(db.rows.shipments).toEqual([]); expect(db.rows.packages.every(row => !row.shipmentId)).toBe(true);
    expect(m.createNotification).not.toHaveBeenCalled(); expect(m.createPayment).not.toHaveBeenCalled();
  });
  it("stale owner is rejected through actual protected shipment caller", async () => {
    db.rows.packages[1].userId = 20;
    await expect(shipmentsRouter.createCaller(context).preview({ packageIds: [1, 2], warehouseId: 11 })).rejects.toThrow("部分包裹無法集運");
    expect((await rest("/api/v1/shipments", create)).status).toBe(400); expect(db.rows.shipments).toEqual([]);
  });
  it("REST list keeps original readonly source fields without projection or fabricated values", async () => {
    m.listPackagesByUser.mockResolvedValue({ data: [{ ...pkg(1, 11), sourceOrderId: 100, sourceOrderItemId: 200 }], total: 1 });
    const result = await rest("/api/v1/packages", {}, "get");
    expect(result.json.data.data[0]).toMatchObject({ warehouseId: 11, sourceOrderId: 100, sourceOrderItemId: 200 });
  });
  it("unconfigured DB access throws instead of falling back", () => {
    expect(() => m.createPackage()).toThrow("UNCONFIGURED_DB_MOCK:createPackage");
  });
});

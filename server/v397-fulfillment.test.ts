import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getTableName, type SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { Socket } from "node:net";
import type { Tx } from "./services/mallCore";
import type { MallOrder, MallOrderItem, MallFulfillmentGroup, MallPayment, MallSku, Warehouse, Package } from "../drizzle/schema";
import type { MallAdminInputs } from "../shared/mall";
import { normalizeMallInvoice } from "../shared/mall";
const io = vi.hoisted(() => ({
  getDb: vi.fn<() => never>(() => { throw new Error("UNMOCKED_DB_FORBIDDEN"); }),
  withTransaction: vi.fn<(<T>(fn: (tx: Tx) => Promise<T>) => Promise<T>)>(() => { throw new Error("UNSCRIPTED_TRANSACTION"); }),
}));
vi.mock("/home/ubuntu/piggy-code-review/server/db.ts", () => io);
import { fulfill, completeGroup } from "./services/mallFulfillment";
import { updateItemProgress, mallItemProgressDTO, mallGroupProgressDTO } from "./services/mallProcurementProgress";
import { updatePackageAtWarehouse, updatePackagesAtWarehouse } from "./services/warehouses";
import { updateAdminPackageSourceSafe, lockPackageSourceParents, assertLockedPackageSource } from "./services/packageSourceSafety";

const dialect = new PgDialect();
type Row = Record<string, unknown>;
type Table = Parameters<typeof getTableName>[0];
const origin = new Date("2026-11-01T00:00:00Z");
const warehouseSnapshot = { id: 7, code: "TEST_W7", name: "隔離測試倉", recipient: "測試倉員", phone: "0200000000", postalCode: "000", address: "隔離測試地址", isDefault: true };
function order(): MallOrder {
  return { id: 1, orderNo: "FS202611010800-0001", userId: 10, idempotencyKey: "test_checkout_01", requestHash: "a".repeat(64), status: "OPEN", paymentStatus: "APPROVED", amount: "200.00", currency: "TWD", recipientSnapshot: null, invoiceSnapshot: normalizeMallInvoice({ email: "test@example.invalid" }), customerNote: null, memberSnapshot: null, pricingConfirmedAt: null, pricingTokenHash: null, paymentWindowHours: null, expiresAt: null, invoiceStatus: "NONE", invoiceId: null, invoiceNumber: null, invoiceRequestKey: null, revision: 1, cancelledAt: null, completedAt: null, createdAt: origin, updatedAt: origin };
}
function group(): MallFulfillmentGroup {
  return { id: 20, orderId: 1, deliveryMode: "WAREHOUSE", warehouseId: 7, saleMode: "IN_STOCK", batchKey: "", leadTimeDays: null, warehouseSnapshot, recipientSnapshot: null, status: "PENDING", extraChargeStatus: "NOT_REQUIRED", revision: 1, quoteRevision: 0, trackingNumber: null, carrier: null, fulfilledAt: null, completedAt: null, createdAt: origin, updatedAt: origin };
}
function item(id = 30): MallOrderItem {
  return { id, orderId: 1, groupId: 20, productId: 40, skuId: 50, quantity: 2, deliveryMode: "WAREHOUSE", saleMode: "IN_STOCK", warehouseId: 7, leadTimeDays: null, batchKey: "", unitPrice: "100.00", lineTotal: "200.00", snapshot: { productName: "測試商品", skuCode: "TEST_SKU50", color: "藍", size: "大", style: "", imageUrl: null, warehousePrice: "100.00", directPrice: "150.00", unitPrice: "100.00", currency: "TWD", invoice: normalizeMallInvoice({ email: "test@example.invalid" }), warehouse: warehouseSnapshot, recipient: null }, reservationReleasedAt: null, fulfilledAt: null, receivedBackAt: null, restockedAt: null, revision: 1, progressStatus: "ORDERED", orderedAt: origin, makingAt: null, chinaInTransitAt: null, warehouseArrivedAt: null, directTwInTransitAt: null, deliveredTwAt: null, warehouseScannedAt: null, packageId: null, trackingNumber: null, carrier: null, createdAt: origin, updatedAt: origin };
}
function base(): MallPayment {
  return { id: 60, orderId: 1, userId: 10, groupId: null, quoteId: null, purpose: "BASE", amount: "200.00", currency: "TWD", status: "APPROVED", proofUrl: "https://example.invalid/test-proof", bankLastFive: "12345", note: null, submittedAt: origin, reviewedBy: 99, reviewedAt: origin, reviewReason: null, createdAt: origin, updatedAt: origin };
}
function sku(): MallSku {
  return { id: 50, productId: 40, skuCode: "TEST_SKU50", combinationKey: '["藍","大",""]', color: "藍", size: "大", style: "", imageUrl: null, warehousePrice: "100.00", directPrice: "150.00", saleMode: "IN_STOCK", stockOnHand: 20, stockReserved: 2, preorderLimit: null, preorderReserved: 0, leadTimeDays: null, batchKey: "", isActive: true, revision: 1, createdAt: origin, updatedAt: origin };
}
function warehouse(): Warehouse {
  return { ...warehouseSnapshot, isActive: true, isDefault: true, revision: 1, createdAt: origin, updatedAt: origin };
}
function parcel(fields: Partial<Package> = {}): Package {
  return { id: 80, userId: 10, trackingNumber: "TEST_TRACK_CN", productName: "測試商品", quantity: 2, note: "商城送倉預報", productUrl: null, modelNumber: "TEST_SKU50", spec: "藍／大", productImages: [], warehouseImages: null, warehouseThumbnails: null, status: "PENDING", arrivedBoxesJson: null, totalCalculatedFee: null, warehouseRemark: null, claimProof: null, exceptionStatus: null, exceptionNote: null, billingCategory: null, claimReviewStatus: null, shipmentId: null, warehouseId: 7, sourceOrderId: 1, sourceOrderItemId: 30, createdAt: origin, updatedAt: origin, ...fields };
}
/** Strict SQL-aware in-memory adapter for actual Drizzle service calls; no DB/provider fallback. */
class MemoryTx {
  rows: Record<string, Row[]> = {
    mall_orders: [order()], mall_fulfillment_groups: [group()], mall_order_items: [item()],
    mall_payments: [base()], mall_extra_charge_quotes: [], mall_skus: [sku()], warehouses: [warehouse()],
    packages: [], mall_order_events: [], notifications: [], notification_outbox: [], activity_logs: [],
    users: [{ id: 99, role: "user", isActive: true, permissions: ["mall_orders", "warehouse_scan", "shipments", "warehouse_scope:7"] }, { id: 10, lineUserId: "TEST_LINE_NO_DELIVERY" }],
    admin_role_assignments: [], admin_roles: [],
  };
  locks: string[] = []; writes: string[] = []; commits = 0; rollbacks = 0;
  failTable: string | null = null; failCas: string | null = null;
  private queue: Promise<void> = Promise.resolve();
  table(name: string) { const rows = this.rows[name]; if (!rows) throw new Error(`UNSCRIPTED_TABLE:${name}`); return rows; }
  matches(row: Row, query?: SQL) {
    if (!query) return true;
    const compiled = dialect.sqlToQuery(query);
    let parsed = compiled.sql.trim();
    while (parsed.startsWith("(") && parsed.endsWith(")")) parsed = parsed.slice(1, -1);
    return parsed.split(/ and /i).every(part => {
      const text = part.replace(/^\(+|\)+$/g, "");
      const compare = text.match(/^"[^"]+"\."([^"]+)" (=|<>) \$(\d+)$/);
      if (compare) return compare[2] === "=" ? row[compare[1]] === compiled.params[Number(compare[3]) - 1] : row[compare[1]] !== compiled.params[Number(compare[3]) - 1];
      const members = text.match(/^"[^"]+"\."([^"]+)" in \((.*)$/i);
      if (members) { const positions = Array.from(members[2].matchAll(/\$(\d+)/g)); return positions.some(m => row[members[1]] === compiled.params[Number(m[1]) - 1]); }
      throw new Error(`UNSCRIPTED_SQL:${compiled.sql}`);
    });
  }
  select(projection?: Row) {
    let table = ""; let condition: SQL | undefined; let limit: number | undefined; let locked = false;
    const chain = {
      from: (t: Table) => { table = getTableName(t); this.table(table); return chain; },
      where: (q: SQL) => { condition = q; return chain; },
      orderBy: (..._args: unknown[]) => chain,
      limit: (n: number) => { limit = n; return chain; },
      for: (mode: string) => { if (mode !== "update") throw new Error("UNSCRIPTED_LOCK"); locked = true; return chain; },
      then: (resolve: (v: Row[]) => unknown, reject: (e: unknown) => unknown) => Promise.resolve().then(() => {
        if (locked) this.locks.push(table);
        let rows = this.table(table).filter(r => this.matches(r, condition));
        if (limit) rows = rows.slice(0, limit);
        return rows.map(r => projection ? Object.fromEntries(Object.keys(projection).map(k => [k, r[k]])) : { ...r });
      }).then(resolve, reject),
    };
    return chain;
  }
  update(t: Table) {
    const table = getTableName(t); this.table(table);
    return { set: (fields: Row) => ({ where: (condition: SQL) => {
      let applied: Row[] | undefined;
      const apply = () => {
        if (applied) return applied;
        if (this.failCas === table) { this.failCas = null; return applied = []; }
        this.writes.push(table);
        applied = this.table(table).filter(r => this.matches(r, condition)).map(row => {
          for (const [key, value] of Object.entries(fields)) {
            if (value && typeof value === "object" && "queryChunks" in value) {
              const q = dialect.sqlToQuery(value as SQL);
              if (!/^"[^"]+"\."revision" \+ 1$/.test(q.sql)) throw new Error(`UNSCRIPTED_UPDATE_SQL:${q.sql}`);
              if (typeof row.revision !== "number") throw new Error("INVALID_REVISION");
              row.revision += 1;
            } else row[key] = value;
          }
          return { ...row };
        });
        return applied;
      };
      return { returning: async () => apply(), then: (resolve: (v: Row[]) => unknown, reject: (e: unknown) => unknown) => Promise.resolve().then(apply).then(resolve, reject) };
    } }) };
  }
  insert(t: Table) {
    const table = getTableName(t); this.table(table);
    return { values: (fields: Row | Row[]) => {
      let ignoreConflict = false; let applied: Row[] | undefined;
      const apply = () => {
        if (applied) return applied;
        if (this.failTable === table) throw new Error(`TEST_WRITE_FAILURE:${table}`);
        this.writes.push(table);
        const input = Array.isArray(fields) ? fields : [fields];
        applied = input.flatMap(f => {
          if (table === "mall_order_events" && this.table(table).some(r => r.orderId === f.orderId && r.dedupeKey === f.dedupeKey)) {
            if (ignoreConflict) return [];
            throw new Error("DUPLICATE_EVENT");
          }
          const row: Row = { id: 80 + this.table(table).length, createdAt: origin, updatedAt: origin, ...f };
          if (table === "packages") Object.assign(row, parcel({ id: Number(row.id) }), f);
          this.table(table).push(row); return [row];
        });
        return applied;
      };
      const chain = { onConflictDoNothing: () => { ignoreConflict = true; return chain; }, returning: async () => apply(), then: (resolve: (v: Row[]) => unknown, reject: (e: unknown) => unknown) => Promise.resolve().then(apply).then(resolve, reject) };
      return chain;
    } };
  }
  async execute(query: SQL) {
    if (dialect.sqlToQuery(query).sql !== "SELECT pg_advisory_xact_lock(hashtext('v394:warehouses'))") throw new Error("UNSCRIPTED_EXECUTE");
  }
  async transaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
    const previous = this.queue; let release: (() => void) | undefined;
    this.queue = new Promise<void>(resolve => { release = resolve; });
    await previous; const snapshot = structuredClone(this.rows);
    try { const result = await fn(this as unknown as Tx); this.commits++; return result; }
    catch (error) { this.rows = snapshot; this.rollbacks++; throw error; }
    finally { release?.(); }
  }
  item(id = 30) { const row = this.table("mall_order_items").find(i => i.id === id); if (!row) throw new Error("TEST_ITEM_MISSING"); return row; }
  input(target: MallAdminInputs["updateItemProgress"]["target"], key = `test_${target.toLowerCase()}`): MallAdminInputs["updateItemProgress"] {
    return { orderId: 1, groupId: 20, requestKey: key, expectedOrderRevision: Number(this.rows.mall_orders[0].revision), expectedGroupRevision: Number(this.rows.mall_fulfillment_groups[0].revision), items: [{ itemId: 30, expectedRevision: Number(this.item().revision) }], target, reason: "隔離測試實際商品進度", ...(target === "MAKING" ? {} : { evidence: { reference: "TEST_TRACK_CN", note: "測試證據" } }) };
  }
  direct() { this.rows.mall_fulfillment_groups[0].deliveryMode = "DIRECT_TW"; this.rows.mall_fulfillment_groups[0].extraChargeStatus = "NOT_REQUIRED"; this.rows.mall_fulfillment_groups[0].quoteRevision = 1; this.item().deliveryMode = "DIRECT_TW"; this.rows.mall_extra_charge_quotes = [{ id: 70, orderId: 1, groupId: 20, revision: 1, amount: "0.00", description: "測試零額報價", status: "ACCEPTED", acceptedAt: origin, acceptedBy: 10, createdBy: 99, createdAt: origin }]; }
}
let db: MemoryTx;
beforeEach(() => {
  db = new MemoryTx(); vi.clearAllMocks();
  io.withTransaction.mockImplementation(fn => db.transaction(fn));
  vi.spyOn(Socket.prototype, "connect").mockImplementation(() => { throw new Error("TEST_SOCKET_FORBIDDEN"); });
  vi.stubGlobal("fetch", () => { throw new Error("TEST_HTTP_FORBIDDEN"); });
});
afterEach(() => { expect(io.getDb).not.toHaveBeenCalled(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
async function arrive() { await updateItemProgress(99, db.input("MAKING")); await updateItemProgress(99, db.input("CHINA_IN_TRANSIT")); await updateItemProgress(99, db.input("WAREHOUSE_ARRIVED")); }
async function scan() { return updatePackageAtWarehouse(80, 7, { status: "RECEIVED", warehouseImages: ["https://example.invalid/test-scan.jpg"] }, { id: 99 }, locked => { if (locked.trackingNumber !== "TEST_TRACK_CN") throw new Error("SCAN_MISMATCH"); }); }

describe("V397 actual item progress service", () => {
  it("BASE approval → making → China dispatch PENDING source → arrival does not scan or Taiwan-complete", async () => {
    await arrive();
    expect(db.item()).toMatchObject({ progressStatus: "WAREHOUSE_ARRIVED", revision: 4, warehouseScannedAt: null, deliveredTwAt: null, packageId: 80 });
    expect(db.item().makingAt).toBeInstanceOf(Date); expect(db.item().chinaInTransitAt).toBeInstanceOf(Date); expect(db.item().warehouseArrivedAt).toBeInstanceOf(Date);
    expect(db.rows.packages[0]).toMatchObject({ status: "PENDING", sourceOrderId: 1, sourceOrderItemId: 30, warehouseId: 7, quantity: 2 });
    expect(db.rows.mall_skus[0]).toMatchObject({ stockOnHand: 18, stockReserved: 0, revision: 2 });
    expect(db.rows.mall_orders[0]).toMatchObject({ status: "OPEN", revision: 4 });
    expect(db.rows.mall_order_events).toHaveLength(3); expect(db.rows.notifications).toHaveLength(3); expect(db.rows.notification_outbox).toHaveLength(3);
    const dispatchLocks = db.locks;
    expect(dispatchLocks.indexOf("mall_orders")).toBeLessThan(dispatchLocks.indexOf("mall_fulfillment_groups"));
    expect(dispatchLocks.indexOf("mall_order_items")).toBeLessThan(dispatchLocks.indexOf("mall_skus"));
    expect(dispatchLocks.indexOf("mall_skus")).toBeLessThan(dispatchLocks.indexOf("warehouses"));
    await expect(completeGroup(99, { groupId: 20 })).rejects.toThrow("入庫");
  });
  it("same request replay and concurrent duplicate retain one transition/event/notification/inventory action", async () => {
    const input = db.input("MAKING");
    const [first, replay] = await Promise.all([updateItemProgress(99, input), updateItemProgress(99, input)]);
    expect(first.replayed).toBe(false); expect(replay.replayed).toBe(true); expect(db.item().revision).toBe(2);
    expect(db.rows.mall_order_events).toHaveLength(1); expect(db.rows.notifications).toHaveLength(1); expect(db.rows.notification_outbox).toHaveLength(1);
    await expect(updateItemProgress(99, { ...input, reason: "不同請求內容" })).rejects.toThrow("IDEMPOTENCY_KEY_REUSED");
    expect(db.rows.mall_skus[0].stockOnHand).toBe(20);
  });
  it("durable replay after later progress returns the original action result, not fabricated current state", async () => {
    const input = db.input("MAKING"); const first = await updateItemProgress(99, input);
    await updateItemProgress(99, db.input("CHINA_IN_TRANSIT"));
    const replay = await updateItemProgress(99, input);
    expect(replay).toEqual({ ...first, replayed: true }); expect(db.item().progressStatus).toBe("CHINA_IN_TRANSIT");
    expect(db.rows.mall_order_events).toHaveLength(2);
    db.rows.mall_order_events[0].metadata = { requestHash: (db.rows.mall_order_events[0].metadata as Row).requestHash };
    await expect(updateItemProgress(99, input)).rejects.toThrow("IDEMPOTENCY_RESULT_INVALID");
  });
  it("multi-item making is atomic and preserves separate item revisions", async () => {
    db.rows.mall_order_items.push(item(31));
    const input = db.input("MAKING"); input.items = [{ itemId: 31, expectedRevision: 1 }, { itemId: 30, expectedRevision: 1 }];
    const result = await updateItemProgress(99, input);
    expect(result.items.map(i => i.itemId)).toEqual([30, 31]); expect(db.item(30).revision).toBe(2); expect(db.item(31).revision).toBe(2);
    expect(db.rows.mall_order_events).toHaveLength(1); expect(db.rows.mall_skus[0].stockReserved).toBe(2);
  });
  it("one stale item rejects the complete batch", async () => {
    db.rows.mall_order_items.push(item(31)); const input = db.input("MAKING"); input.items.push({ itemId: 31, expectedRevision: 2 });
    const before = structuredClone(db.rows);
    await expect(updateItemProgress(99, input)).rejects.toThrow("REVISION_CONFLICT"); expect(db.rows).toEqual(before);
  });
  it.each(["status", "reviewedAt", "reviewedBy", "proofUrl", "submittedAt", "amount"])("rejects incomplete/mismatched BASE %s atomically", async field => {
    db.rows.mall_payments[0][field] = field === "status" ? "REVIEWING" : field === "amount" ? "199.99" : null;
    const before = structuredClone(db.rows);
    await expect(updateItemProgress(99, db.input("MAKING"))).rejects.toThrow("BASE_PAYMENT_REQUIRED");
    expect(db.rows).toEqual(before); expect(db.rollbacks).toBe(1);
  });
  it.each(["permissions", "scope", "inactive", "admin-only"])("backend grant %s cannot be bypassed by role or request", async scenario => {
    const user = db.rows.users[0];
    if (scenario === "permissions") user.permissions = ["warehouse_scope:7"];
    if (scenario === "scope") user.permissions = ["mall_orders", "warehouse_scan", "warehouse_scope:8"];
    if (scenario === "inactive") user.isActive = false;
    if (scenario === "admin-only") { user.role = "admin"; user.permissions = []; }
    await expect(updateItemProgress(99, db.input("MAKING"))).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(db.writes).toEqual([]);
  });
  it("active persisted role grants are honored; inactive grants fail closed", async () => {
    db.rows.users[0].permissions = []; db.rows.admin_role_assignments = [{ id: 1, userId: 99, roleId: 2 }]; db.rows.admin_roles = [{ id: 2, isActive: true, permissions: ["mall_orders", "warehouse_scope:7"] }];
    await updateItemProgress(99, db.input("MAKING"));
    db.rows.admin_roles[0].isActive = false;
    await expect(updateItemProgress(99, db.input("CHINA_IN_TRANSIT"))).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
  it.each(["order", "group", "item"])("stale %s revision rejects without side effects", async field => {
    const input = db.input("MAKING");
    if (field === "order") input.expectedOrderRevision = 2;
    if (field === "group") input.expectedGroupRevision = 2;
    if (field === "item") input.items[0].expectedRevision = 2;
    await expect(updateItemProgress(99, input)).rejects.toThrow("REVISION_CONFLICT");
    expect(db.writes).toEqual([]);
  });
  it.each(["CHINA_IN_TRANSIT", "WAREHOUSE_ARRIVED", "DELIVERED_TW"] as const)("no skip/branch crossing to %s", async target => {
    await expect(updateItemProgress(99, db.input(target))).rejects.toThrow("ITEM_PROGRESS_TRANSITION_INVALID");
    expect(db.writes).toEqual([]);
  });
  it("legacy null progress never guessed; mixed/unknown pure projection remains explicit", async () => {
    db.item().progressStatus = null; db.item().orderedAt = null;
    await expect(updateItemProgress(99, db.input("MAKING"))).rejects.toThrow("ITEM_PROGRESS_TRANSITION_INVALID");
    const legacy = { ...item(), progressStatus: null, orderedAt: null };
    expect(mallItemProgressDTO(legacy)).toMatchObject({ status: null, orderedAt: null, warehouseScannedAt: null });
    expect(mallGroupProgressDTO([legacy, item()])).toBeNull();
    expect(mallGroupProgressDTO([item(), { ...item(), progressStatus: "MAKING" }])).toBe("MIXED");
  });
  it.each(["itemWarehouse", "snapshotWarehouse", "skuProduct", "cancelled", "warehouseInactive"])("same-source %s rejects all writes", async scenario => {
    if (scenario === "itemWarehouse") db.item().warehouseId = 8;
    if (scenario === "snapshotWarehouse") db.item().snapshot = { ...item().snapshot, warehouse: { ...warehouseSnapshot, id: 8 } };
    if (scenario === "skuProduct") db.rows.mall_skus[0].productId = 41;
    if (scenario === "cancelled") db.rows.mall_orders[0].status = "CANCELLED";
    if (scenario === "warehouseInactive") db.rows.warehouses[0].isActive = false;
    const before = structuredClone(db.rows);
    await expect(updateItemProgress(99, db.input("MAKING"))).rejects.toThrow(); expect(db.rows).toEqual(before);
  });
  it("missing evidence and two warehouse lines cannot silently share a tracking parcel", async () => {
    await updateItemProgress(99, db.input("MAKING"));
    const input = db.input("CHINA_IN_TRANSIT"); delete input.evidence;
    await expect(updateItemProgress(99, input)).rejects.toThrow("FULFILLMENT_EVIDENCE_REQUIRED");
    db.rows.mall_order_items.push({ ...item(31), progressStatus: "MAKING", makingAt: origin, revision: 2 });
    db.rows.mall_skus[0].stockReserved = 4;
    const batch = db.input("CHINA_IN_TRANSIT"); batch.items.push({ itemId: 31, expectedRevision: 2 });
    const before = structuredClone(db.rows);
    await expect(updateItemProgress(99, batch)).rejects.toThrow("逐品項"); expect(db.rows).toEqual(before);
  });
  it.each(["mall_order_items", "mall_fulfillment_groups"])("CAS failure at %s rolls back dispatch stock and PENDING package", async table => {
    await updateItemProgress(99, db.input("MAKING")); db.failCas = table; const before = structuredClone(db.rows);
    await expect(updateItemProgress(99, db.input("CHINA_IN_TRANSIT"))).rejects.toThrow("REVISION_CONFLICT"); expect(db.rows).toEqual(before);
  });
  it.each(["mall_order_events", "notifications", "notification_outbox"])("%s insert failure rolls back all state", async table => {
    await updateItemProgress(99, db.input("MAKING")); db.failTable = table; const before = structuredClone(db.rows);
    await expect(updateItemProgress(99, db.input("CHINA_IN_TRANSIT"))).rejects.toThrow("TEST_WRITE_FAILURE"); expect(db.rows).toEqual(before);
  });
  it("tracking collision cannot bypass source/owner/warehouse identity", async () => {
    await updateItemProgress(99, db.input("MAKING")); db.rows.packages = [parcel({ sourceOrderItemId: 999 })]; const before = structuredClone(db.rows);
    await expect(updateItemProgress(99, db.input("CHINA_IN_TRANSIT"))).rejects.toMatchObject({ code: "CONFLICT" }); expect(db.rows).toEqual(before);
  });
  it("legacy fulfill entry cannot bypass new progress revisions", async () => {
    await expect(fulfill(99, { groupId: 20, trackingNumber: "TEST_TRACK_CN" })).rejects.toThrow("新版逐品項"); expect(db.writes).toEqual([]);
  });
});
describe("V397 actual DIRECT_TW service", () => {
  it("making → Taiwan dispatch → delivered retains dedicated facts, no warehouse package/scan", async () => {
    db.direct(); await updateItemProgress(99, db.input("MAKING")); await updateItemProgress(99, db.input("DIRECT_TW_IN_TRANSIT"));
    await expect(completeGroup(99, { groupId: 20 })).rejects.toThrow("實際送達");
    await updateItemProgress(99, db.input("DELIVERED_TW"));
    expect(db.rows.packages).toEqual([]); expect(db.item()).toMatchObject({ progressStatus: "DELIVERED_TW", packageId: null, chinaInTransitAt: null, warehouseArrivedAt: null, warehouseScannedAt: null });
    expect(db.item().deliveredTwAt).toBeInstanceOf(Date);
    await completeGroup(99, { groupId: 20 }); expect(db.rows.mall_fulfillment_groups[0].status).toBe("COMPLETED");
    const count = db.rows.mall_order_events.length; await completeGroup(99, { groupId: 20 }); expect(db.rows.mall_order_events).toHaveLength(count);
  });
  it.each(["unaccepted", "wrongRevision", "wrongBuyer", "unpaidExtra", "amountMismatch"])("dispatch fails closed for %s", async scenario => {
    db.direct(); await updateItemProgress(99, db.input("MAKING"));
    if (scenario === "unaccepted") db.rows.mall_extra_charge_quotes[0].acceptedAt = null;
    if (scenario === "wrongRevision") db.rows.mall_extra_charge_quotes[0].revision = 2;
    if (scenario === "wrongBuyer") db.rows.mall_extra_charge_quotes[0].acceptedBy = 11;
    if (scenario === "unpaidExtra" || scenario === "amountMismatch") {
      db.rows.mall_extra_charge_quotes[0].amount = "20.00"; db.rows.mall_fulfillment_groups[0].extraChargeStatus = "PAID";
      db.rows.mall_payments.push({ ...base(), id: 61, groupId: 20, quoteId: 70, purpose: "EXTRA", amount: scenario === "amountMismatch" ? "19.99" : "20.00", status: scenario === "unpaidExtra" ? "REVIEWING" : "APPROVED" });
    }
    const before = structuredClone(db.rows);
    await expect(updateItemProgress(99, db.input("DIRECT_TW_IN_TRANSIT"))).rejects.toThrow(); expect(db.rows).toEqual(before);
  });
  it("historical DIRECT_TW fulfilledAt alone never implies delivered", async () => {
    db.direct(); db.item().progressStatus = null; db.item().fulfilledAt = origin; db.rows.mall_fulfillment_groups[0].status = "FULFILLED";
    await expect(completeGroup(99, { groupId: 20 })).rejects.toThrow("歷史資料不足");
  });
});
describe("V397 actual warehouse scan and group completion", () => {
  it("actual verified scan sets independent first timestamp, revisions and deduped tx notifications", async () => {
    await arrive(); const arrival = db.item().warehouseArrivedAt;
    await scan(); const first = db.item().warehouseScannedAt;
    expect(first).toBeInstanceOf(Date); expect(db.item().warehouseArrivedAt).toEqual(arrival); expect(db.item().progressStatus).toBe("WAREHOUSE_ARRIVED"); expect(db.item().revision).toBe(5);
    expect(db.rows.packages[0].status).toBe("RECEIVED"); expect(db.rows.mall_order_events.filter(e => e.type === "WAREHOUSE_SCANNED")).toHaveLength(1);
    await scan(); expect(db.item().warehouseScannedAt).toEqual(first); expect(db.rows.mall_order_events.filter(e => e.type === "WAREHOUSE_SCANNED")).toHaveLength(1);
    await completeGroup(99, { groupId: 20 }); expect(db.rows.mall_fulfillment_groups[0].status).toBe("COMPLETED"); expect(db.rows.packages[0].status).toBe("RECEIVED");
  });
  it("generic receive and batch receive cannot manufacture scan fact", async () => {
    await arrive(); const before = structuredClone(db.rows);
    await expect(updatePackageAtWarehouse(80, 7, { status: "RECEIVED" }, { id: 99 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(updatePackagesAtWarehouse([80], 7, { status: "RECEIVED" }, { id: 99 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(db.rows).toEqual(before);
  });
  it("scan before registered arrival cannot skip the item flow", async () => {
    await updateItemProgress(99, db.input("MAKING")); await updateItemProgress(99, db.input("CHINA_IN_TRANSIT"));
    await expect(scan()).rejects.toThrow("尚未登記中國到倉"); expect(db.item().warehouseScannedAt).toBeNull(); expect(db.rows.packages[0].status).toBe("PENDING");
  });
  it.each(["owner", "warehouse", "quantity", "tracking"])("source %s corruption rejects completion even when parcel status is RECEIVED", async field => {
    await arrive(); await scan();
    db.rows.packages[0][field === "owner" ? "userId" : field === "warehouse" ? "warehouseId" : field === "tracking" ? "trackingNumber" : "quantity"] = field === "tracking" ? "OTHER_TRACK" : 999;
    await expect(completeGroup(99, { groupId: 20 })).rejects.toMatchObject({ code: "CONFLICT" }); expect(db.rows.mall_fulfillment_groups[0].status).toBe("FULFILLED");
  });
  it("scan audit failure rolls back item/package/revisions/events/notifications together", async () => {
    await arrive(); db.failTable = "activity_logs"; const before = structuredClone(db.rows);
    await expect(scan()).rejects.toThrow("TEST_WRITE_FAILURE"); expect(db.rows).toEqual(before);
  });
  it("legacy null receipt remains historical, no invented scan/arrival timestamps, source guard retained", async () => {
    db.item().progressStatus = null; db.item().orderedAt = null; db.item().fulfilledAt = origin; db.item().packageId = 80; db.item().trackingNumber = "TEST_TRACK_CN"; db.rows.mall_fulfillment_groups[0].status = "FULFILLED"; db.rows.packages = [parcel()];
    await updatePackageAtWarehouse(80, 7, { status: "RECEIVED" }, { id: 99 });
    expect(db.item().warehouseScannedAt).toBeNull(); expect(db.item().warehouseArrivedAt).toBeNull();
    await completeGroup(99, { groupId: 20 }); expect(db.rows.mall_fulfillment_groups[0].status).toBe("COMPLETED");
  });
  it("new scan timestamp cannot be replaced by RECEIVED status alone", async () => {
    await arrive(); db.rows.packages[0].status = "RECEIVED";
    await expect(completeGroup(99, { groupId: 20 })).rejects.toMatchObject({ code: "CONFLICT" });
  });
  it("actual source helper rejects generic status rewriting", async () => {
    await arrive(); const before = structuredClone(db.rows);
    await expect(updateAdminPackageSourceSafe(80, { status: "SHIPPED" })).rejects.toThrow("實際掃碼"); expect(db.rows).toEqual(before);
  });
  it("shipment source guard rejects an unscanned new item despite RECEIVED parcel status", async () => {
    await arrive(); db.rows.packages[0].status = "RECEIVED";
    await expect(db.transaction(async tx => {
      const found = await tx.select().from((await import("../drizzle/schema")).packages);
      const context = await lockPackageSourceParents(tx, found);
      assertLockedPackageSource(context, found[0]);
    })).rejects.toMatchObject({ code: "CONFLICT" });
  });
  it("warehouse receive adapter cannot register ARRIVED or arbitrary shipment status", async () => {
    await arrive(); const before = structuredClone(db.rows);
    await expect(updatePackageAtWarehouse(80, 7, { status: "ARRIVED" }, { id: 99 })).rejects.toThrow("任意跳轉");
    await expect(updatePackagesAtWarehouse([80], 7, { status: "SHIPPED" }, { id: 99 })).rejects.toThrow("任意跳轉");
    expect(db.rows).toEqual(before);
  });
  it("scan backend refuses operator outside the warehouse scope", async () => {
    await arrive(); db.rows.users[0].permissions = ["warehouse_scan", "warehouse_scope:8"];
    await expect(scan()).rejects.toMatchObject({ code: "FORBIDDEN" }); expect(db.item().warehouseScannedAt).toBeNull();
  });
  it("arrival refuses missing/changed source package, not merely tracking evidence", async () => {
    await updateItemProgress(99, db.input("MAKING")); await updateItemProgress(99, db.input("CHINA_IN_TRANSIT"));
    db.rows.packages = []; const before = structuredClone(db.rows);
    await expect(updateItemProgress(99, db.input("WAREHOUSE_ARRIVED"))).rejects.toMatchObject({ code: "CONFLICT" }); expect(db.rows).toEqual(before);
  });
});

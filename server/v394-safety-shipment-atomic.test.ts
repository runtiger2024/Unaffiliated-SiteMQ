import { beforeEach, describe, expect, it, vi } from "vitest";
import { getTableName, SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import type { TrpcContext } from "./_core/context";
import { runInNewContext } from "node:vm";
import { DEFAULT_RATE_CONFIG } from "./services/pricing";

const m = vi.hoisted(() => {
  delete process.env.DATABASE_URL;
  delete process.env.V394_TEST_DATABASE_URL;
  for (const key of Object.keys(process.env)) {
    if (/^PG/i.test(key) || /(?:DATABASE_URL|POSTGRES|POSTGRESQL)/i.test(key)) delete process.env[key];
  }
  const fail = (..._: any[]): any => { throw new Error("UNMOCKED_DB_OR_PROVIDER_FORBIDDEN"); };
  const names = [
    "getDb", "withTransaction", "getPackagesByIds", "getUserById", "getOrCreateWallet",
    "atomicDeductBalance", "atomicDeductPoints", "createTransaction", "getSettingByKey",
    "getMemberLevelByCode", "createNotification", "createPayment", "getAdminUsersWithLine",
    "createShipment", "getShipmentById", "listShipmentsByUser", "updateShipment",
    "getShipmentPackages", "updatePackage", "listRecipientsByUser", "atomicAddBalance",
    "atomicAddPoints", "getPaymentByShipmentId", "listServiceItems", "reserveNextShipmentNumber",
    "createShipmentBoxes", "listShipmentBoxes", "createShipmentStatusEvent", "listShipmentStatusEvents",
    "getUserPermissions", "getPaymentByMerchantTradeNo", "updatePayment",
  ];
  return { db: Object.fromEntries(names.map(name => [name, vi.fn(fail)])), fail, pool: vi.fn(fail), delegates: {} as Record<string, (...args: any[]) => any> };
});

// Every public DB helper used by this router is replaced. Unknown exports throw;
// no import path omits .ts, and there is NEVER a fallback to the application pool.
vi.mock("/home/ubuntu/piggy-code-review/server/db.ts", async original => {
  // Importing pure helper implementations is safe behind throwing PG/drizzle constructors.
  // Four delegates below MUST receive the in-memory tx before calling their real SQL code.
  const real = await original<typeof import("./db")>();
  m.delegates = {
    getDb: real.getDb,
    getOrCreateWallet: real.getOrCreateWallet,
    atomicDeductBalance: real.atomicDeductBalance,
    atomicDeductPoints: real.atomicDeductPoints,
    createTransaction: real.createTransaction,
  };
  return m.db;
});
vi.mock("pg", () => ({ Pool: m.pool, default: { Pool: m.pool } }));
vi.mock("drizzle-orm/node-postgres", () => ({ drizzle: m.fail }));
vi.mock("/home/ubuntu/piggy-code-review/server/_core/env.ts", () => ({ ENV: {} }));
vi.mock("/home/ubuntu/piggy-code-review/server/linePush.ts", () => ({ sendLinePush: m.fail, writePushLog: m.fail, getSiteUrl: m.fail }));
vi.mock("/home/ubuntu/piggy-code-review/server/services/ecpay.ts", () => ({ createPaymentOrder: m.fail }));
vi.mock("/home/ubuntu/piggy-code-review/server/services/newebpay.ts", () => ({ createNewebpayOrder: m.fail }));
vi.mock("/home/ubuntu/piggy-code-review/server/services/sinopac.ts", () => ({ createSinopacOrder: m.fail }));
vi.mock("/home/ubuntu/piggy-code-review/server/services/clientFeatureFlags.ts", () => ({ getClientPaymentFeatureFlags: async () => ({ walletEnabled: true, ecpayEnabled: false, newebpayEnabled: false, sinopacEnabled: false }) }));
import { shipmentsRouter } from "/home/ubuntu/piggy-code-review/server/routers/shipments.ts";

const dialect = new PgDialect();
type Row = Record<string, any>;
type Table = Parameters<typeof getTableName>[0];
const now = new Date("2026-01-01T00:00:00Z");
const numeric = (v: any) => typeof v === "string" && /^-?\d+(?:\.\d+)?$/.test(v) ? Number(v) : v;

/** Finite, strict Drizzle SQL state simulator; serialized transaction callbacks model
 * row-lock exclusion and copy-on-rollback. This is not PostgreSQL integration. */
class MemoryTx {
  rows: Record<string, Row[]> = { system_settings: [],
    wallets: [{ id: 1, userId: 10, balance: "1500", points: "500" }],
    warehouses: [{ id: 1, code: "TEST_W1", name: "測試倉", recipient: "測試", phone: "TEST", postalCode: "", address: "測試地址", isActive: true, isDefault: true }],
    packages: [1, 2].map(id => ({ id, userId: 10, warehouseId: 1, status: "RECEIVED", shipmentId: null, sourceOrderId: 100 + id, sourceOrderItemId: 200 + id, trackingNumber: `TEST_${id}`, productName: "測試商品", modelNumber: "TEST_SKU", quantity: 1, spec: "", productUrl: "https://example.invalid/item", arrivedBoxesJson: [], totalCalculatedFee: 500, weight: "1", cbm: "0" })),
    shipments: [], shipment_boxes: [], shipment_status_events: [], transactions: [],
    // Shipment creation must not change the originating commerce ownership/bindings.
    mall_orders: [{ id: 101, userId: 10, paymentStatus: "APPROVED", status: "OPEN" }, { id: 102, userId: 10, paymentStatus: "APPROVED", status: "OPEN" }],
    mall_order_items: [1, 2].map(id => ({ id: 200 + id, orderId: 100 + id, packageId: id, groupId: 300 + id, deliveryMode: "WAREHOUSE", warehouseId: 1, fulfilledAt: now, trackingNumber: `TEST_${id}`, quantity: 1, snapshot: { warehouse: { id: 1 }, productName: "測試商品", skuCode: "TEST_SKU" } })),
    mall_fulfillment_groups: [1, 2].map(id => ({ id: 300 + id, orderId: 100 + id, deliveryMode: "WAREHOUSE", warehouseId: 1, status: "FULFILLED", warehouseSnapshot: { id: 1 } })),
  };
  calls: string[] = [];
  failAt: string | null = null;
  commits = 0;
  rollbacks = 0;
  debitAttempts = 0;
  private tail = Promise.resolve();
  private active = false;
  private packageUpdates = 0;
  private ledgerWrites = 0;
  beforeCallback?: () => void;

  async execute(q: SQL) { const text = dialect.sqlToQuery(q).sql; if (!this.active || !text.includes("pg_advisory_xact_lock")) throw new Error("UNSCRIPTED_EXECUTE"); this.calls.push("remote-config-lock"); }
  table(t: Table) {
    const name = getTableName(t);
    if (!Object.hasOwn(this.rows, name)) throw new Error(`UNSUPPORTED_MOCK_TABLE:${name}`);
    return name;
  }
  matches(row: Row, condition?: SQL): boolean {
    if (!condition) return true;
    const query = dialect.sqlToQuery(condition);
    // Only these real helper/warehouse predicates are accepted; never synthesize success.
    if (!/^[\s\w".$(),>=]+$/.test(query.sql)) throw new Error(`UNSUPPORTED_MOCK_SQL:${query.sql}`);
    const expression = query.sql
      .replace(/"[^\"]+"\."([^\"]+)"/g, (_, field) => `r[${JSON.stringify(field)}]`)
      .replace(/\$(\d+)/g, (_, n) => `p[${Number(n) - 1}]`)
      .replace(/\band\b/gi, "&&")
      .replace(/(?<![<>!=])=(?!=)/g, "===")
      .replace(/(r\["[^\"]+"\])\s+in\s*\(([^)]+)\)/gi, "[$2].includes($1)");
    const r = Object.fromEntries(Object.entries(row).map(([k, v]) => [k, numeric(v)]));
    try { return !!Function("r", "p", `return (${expression})`)(r, query.params.map(numeric)); }
    catch { throw new Error(`UNSUPPORTED_MOCK_SQL:${query.sql}`); }
  }
  select(projection?: Row) {
    let name = "", condition: SQL | undefined, limit: number | undefined;
    const chain = {
      from: (t: Table) => { name = this.table(t); return chain; },
      where: (s: SQL) => { condition = s; return chain; },
      limit: (n: number) => { limit = n; return chain; },
      orderBy: (..._: unknown[]) => chain,
      for: (mode: string) => {
        if (!this.active || mode !== "update") throw new Error("MOCK_LOCK_OUTSIDE_TRANSACTION");
        this.calls.push(`lock:${name}`); return chain;
      },
      then: (resolve: (x: Row[]) => unknown, reject: (e: unknown) => unknown) => Promise.resolve().then(() => {
        this.calls.push(`select:${name}`);
        let result = this.rows[name].filter(r => this.matches(r, condition));
        if (limit !== undefined) result = result.slice(0, limit);
        return structuredClone(projection ? result.map(r => Object.fromEntries(Object.keys(projection).map(k => [k, r[k]]))) : result);
      }).then(resolve, reject),
    };
    return chain;
  }
  mutation(name: string, apply: () => Row[]) {
    let done: Row[] | undefined;
    const run = () => {
      if (!this.active) throw new Error("MOCK_WRITE_OUTSIDE_TRANSACTION");
      if (done !== undefined) return structuredClone(done);
      this.calls.push(`write:${name}`);
      if (this.failAt === name) throw new Error(`MOCK_WRITE_FAILED:${name}`);
      if (name === "transactions" && ++this.ledgerWrites === 2 && this.failAt === "second_ledger") throw new Error("MOCK_WRITE_FAILED:second_ledger");
      if (name === "packages" && ++this.packageUpdates === 2 && this.failAt === "second_package") throw new Error("MOCK_WRITE_FAILED:second_package");
      done = apply();
      return structuredClone(done);
    };
    const chain = {
      returning: (_?: Row) => Promise.resolve().then(run),
      onConflictDoNothing: (_: unknown) => chain,
      then: (resolve: (x: Row[]) => unknown, reject: (e: unknown) => unknown) => Promise.resolve().then(run).then(resolve, reject),
    };
    return chain;
  }
  insert(t: Table) {
    const name = this.table(t);
    return { values: (fields: Row | Row[]) => this.mutation(name, () => {
      let nextId = Math.max(0, ...this.rows[name].map(r => r.id)) + 1;
      const created = (Array.isArray(fields) ? fields : [fields]).map(row => ({ id: nextId++, createdAt: now, ...structuredClone(row) }));
      if (name === "wallets" && created.some(row => this.rows.wallets.some(w => w.userId === row.userId))) return [];
      this.rows[name].push(...created);
      return created;
    }) };
  }
  update(t: Table) {
    const name = this.table(t);
    return { set: (fields: Row) => ({ where: (condition: SQL) => this.mutation(name, () => {
      if (name === "wallets") this.debitAttempts++;
      return this.rows[name].filter(r => this.matches(r, condition)).map(row => {
        for (const [key, value] of Object.entries(fields)) {
          if (value instanceof SQL) {
            const query = dialect.sqlToQuery(value);
            const match = /^"wallets"\."(balance|points)" - \$1$/.exec(query.sql);
            if (!match || query.params.length !== 1 || match[1] !== key) throw new Error(`UNSUPPORTED_MOCK_UPDATE:${query.sql}`);
            row[key] = String(Number(row[key]) - Number(query.params[0]));
          } else row[key] = structuredClone(value);
        }
        return row;
      });
    }) }) };
  }
  async transaction<T>(fn: (tx: MemoryTx) => Promise<T>): Promise<T> {
    let release!: () => void;
    const previous = this.tail;
    this.tail = new Promise<void>(r => { release = r; });
    await previous;
    this.beforeCallback?.();
    const before = structuredClone(this.rows);
    this.active = true;
    this.packageUpdates = 0;
    this.ledgerWrites = 0;
    try { const result = await fn(this); this.commits++; return result; }
    catch (error) { this.rows = before; this.rollbacks++; throw error; }
    finally { this.active = false; release(); }
  }
}

let db: MemoryTx;
const ctx = { user: { id: 10, role: "user", name: "測試會員" }, req: {}, res: {} } as TrpcContext;
const input = { recipientName: "測試收件人", phone: "TEST", shippingAddress: "台北市中正區重慶南路1號", idNumber: "TEST", packageIds: [1, 2], warehouseId: 1, paymentMethod: "WALLET" as const, disclaimerAgreed: true, usePoints: 100 };
const create = (overrides: Partial<typeof input> = {}) => shipmentsRouter.createCaller(ctx).create({ ...input, ...overrides });
beforeEach(() => {
  for (const fn of Object.values(m.db)) fn.mockReset().mockImplementation(m.fail);
  m.pool.mockClear();
  db = new MemoryTx();
  m.db.getPackagesByIds.mockImplementation(async (ids: number[]) => structuredClone(db.rows.packages.filter(row => ids.includes(row.id))));
  m.db.getUserById.mockResolvedValue({ id: 10, level: "NORMAL" });
  m.db.getMemberLevelByCode.mockResolvedValue(null);
  m.db.getSettingByKey.mockImplementation(async (key: string) => {
    if (key === "rates_config") return { value: { ...DEFAULT_RATE_CONFIG, constants: { ...DEFAULT_RATE_CONFIG.constants, MINIMUM_CHARGE: 0 } } };
    if (key === "feature_config") return null;
    if (key === "reward_config") return { value: { points_to_cash_rate: 1, max_redeem_percent: 0.5 } };
    throw new Error(`UNMOCKED_SETTING:${key}`);
  });
  m.db.getOrCreateWallet.mockImplementation(async (userId: number, tx?: MemoryTx) => {
    if (tx === undefined) return structuredClone(db.rows.wallets.find(w => w.userId === userId) ?? { id: 1, userId, points: "0", balance: "0" }); // Read-only preflight fixture only.
    if (tx !== db) throw new Error("INCORRECT_TX_WALLET");
    return m.delegates.getOrCreateWallet(userId, tx);
  });
  for (const name of ["atomicDeductBalance", "atomicDeductPoints", "createTransaction"]) {
    m.db[name].mockImplementation((...args: any[]) => {
      if (args.at(-1) !== db) throw new Error(`TX_REQUIRED:${name}`);
      return m.delegates[name](...args);
    });
  }
  m.db.getDb.mockResolvedValue(db);
  m.db.withTransaction.mockImplementation((fn: (tx: MemoryTx) => Promise<unknown>) => db.transaction(fn));
  m.db.createNotification.mockResolvedValue(1);
  m.db.getAdminUsersWithLine.mockResolvedValue([]);
  let sequence = 0;
  m.db.reserveNextShipmentNumber.mockImplementation(async () => ({ shipmentNo: `TEST_SHIPMENT_${++sequence}`, numberScheme: "TEST", businessDate: "2026-01-01", dailySequence: sequence }));
});
function assertIsolated() {
  expect(m.db.getDb.mock.results.every(result => result.type === "return")).toBe(true);
  expect(m.pool).not.toHaveBeenCalled();
  expect(m.db.createShipment).not.toHaveBeenCalled();
  expect(m.db.updatePackage).not.toHaveBeenCalled();
  expect(m.db.createPayment).not.toHaveBeenCalled();
}

describe("shipment-atomic: actual create callback and tx-only SQL helpers", () => {
  it.each(["shipments", "shipment_boxes", "shipment_status_events", "second_package", "second_ledger"])("rolls back points, cash, ledger and all source/package bindings on %s failure", async failAt => {
    const before = structuredClone(db.rows);
    db.failAt = failAt;
    await expect(create()).rejects.toThrow(`MOCK_WRITE_FAILED:${failAt}`);
    expect(db.rows).toEqual(before);
    expect(db.debitAttempts).toBe(2);
    expect(db.calls).toContain("write:transactions");
    expect(db.commits).toBe(0);
    expect(db.rollbacks).toBe(1);
    expect(m.db.createNotification).not.toHaveBeenCalled();
    assertIsolated();
  });
  it("commits one shipment, both debits and ledger exactly once with locked warehouse snapshot and source bindings preserved", async () => {
    const sources = structuredClone({ orders: db.rows.mall_orders, items: db.rows.mall_order_items });
    const result = await create();
    expect(result).toMatchObject({ id: 1, totalCost: 900, pointsDiscount: 100 });
    expect(db.rows.wallets[0]).toMatchObject({ balance: "600", points: "400" });
    expect(db.rows.transactions.map(r => [r.type, r.amount, r.pointsChange])).toEqual([["POINTS_REDEEM", "0", -100], ["PAYMENT", "-900", undefined]]);
    expect(db.rows.shipments).toHaveLength(1);
    expect(db.rows.shipments[0]).toMatchObject({ transactionId: 2, warehouseId: 1, pointsUsed: "100", totalCost: 900, breakdownJson: { warehouseSnapshot: { id: 1, address: "測試地址" } } });
    expect(db.rows.shipment_boxes).toHaveLength(2);
    expect(db.rows.shipment_status_events).toHaveLength(1);
    expect(db.rows.shipment_status_events[0].metadata.warehouseSnapshot).toEqual(db.rows.shipments[0].breakdownJson.warehouseSnapshot);
    expect(db.rows.packages.map(p => [p.shipmentId, p.status, p.sourceOrderItemId])).toEqual([[1, "SHIPPED", 201], [1, "SHIPPED", 202]]);
    expect({ orders: db.rows.mall_orders, items: db.rows.mall_order_items }).toEqual(sources);
    expect(db.calls.filter(c => c === "lock:wallets")).toHaveLength(2);
    expect(db.calls.indexOf("lock:warehouses")).toBeLessThan(db.calls.indexOf("lock:packages"));
    expect(db.calls.indexOf("lock:packages")).toBeLessThan(db.calls.indexOf("write:wallets"));
    expect(db.commits).toBe(1);
    expect(db.rollbacks).toBe(0);
    expect(m.db.createNotification).toHaveBeenCalledTimes(1);
    expect(m.db.atomicDeductBalance).toHaveBeenCalledTimes(1);
    expect(m.db.atomicDeductPoints).toHaveBeenCalledTimes(1);
    assertIsolated();
  });
  it("PostgreSQL empty RETURNING rejects cash shortfall and rolls back already deducted points/ledger", async () => {
    db.rows.wallets[0].balance = "899";
    const before = structuredClone(db.rows);
    await expect(create()).rejects.toThrow("錢包餘額不足");
    expect(db.rows).toEqual(before);
    expect(db.debitAttempts).toBe(2);
    expect(db.rows.transactions).toEqual([]);
    expect(db.calls).not.toContain("write:shipments");
    assertIsolated();
  });
  it("rechecks points after a stale preflight and leaves no cash/ledger/shipment write", async () => {
    db.beforeCallback = () => { db.rows.wallets[0].points = "99"; };
    await expect(create()).rejects.toThrow("積分餘額不足");
    expect(db.rows.wallets[0]).toMatchObject({ balance: "1500", points: "99" });
    expect(db.rows.transactions).toEqual([]);
    expect(db.rows.shipments).toEqual([]);
    expect(m.db.atomicDeductBalance).not.toHaveBeenCalled();
    assertIsolated();
  });
  it("concurrent distinct packages sharing one wallet allow only the affordable shipment and roll back loser's points", async () => {
    db.rows.wallets[0].balance = "400";
    const results = await Promise.allSettled([create({ packageIds: [1] }), create({ packageIds: [2] })]);
    expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1);
    expect(results.filter(r => r.status === "rejected")).toHaveLength(1);
    const rejected = results.find(r => r.status === "rejected") as PromiseRejectedResult;
    expect(rejected.reason.message).toContain("錢包餘額不足");
    expect(db.rows.wallets[0]).toMatchObject({ balance: "0", points: "400" });
    expect(db.rows.transactions).toHaveLength(2);
    expect(db.rows.shipments).toHaveLength(1);
    expect(db.rows.shipment_boxes).toHaveLength(1);
    expect(db.rows.packages.filter(p => p.shipmentId)).toHaveLength(1);
    expect(db.rows.packages.find(p => !p.shipmentId)).toMatchObject({ status: "RECEIVED" });
    expect(db.commits).toBe(1);
    expect(db.rollbacks).toBe(1);
    expect(m.db.createNotification).toHaveBeenCalledTimes(1);
    assertIsolated();
  });
  it("concurrent duplicate package selection commits once and rejects stale selection before a second debit", async () => {
    db.rows.wallets[0].balance = "3000";
    const results = await Promise.allSettled([create(), create()]);
    expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find(r => r.status === "rejected") as PromiseRejectedResult;
    expect(rejected.reason.message).toContain("部分包裹已更新");
    expect(db.rows.wallets[0]).toMatchObject({ balance: "2100", points: "400" });
    expect(db.rows.transactions).toHaveLength(2);
    expect(db.rows.shipments).toHaveLength(1);
    expect(db.rows.shipment_boxes).toHaveLength(2);
    expect(m.db.atomicDeductBalance).toHaveBeenCalledTimes(1);
    expect(m.db.atomicDeductPoints).toHaveBeenCalledTimes(1);
    expect(db.commits).toBe(1);
    expect(db.rollbacks).toBe(1);
    assertIsolated();
  });
  it("all-null non-mall legacy parcels keep null warehouse and the same debit transaction", async () => {
    for (const pkg of db.rows.packages) {
      pkg.warehouseId = null;
      pkg.sourceOrderId = null;
      pkg.sourceOrderItemId = null;
    }
    const result = await shipmentsRouter.createCaller(ctx).create({ ...input, warehouseId: undefined });
    expect(result).toMatchObject({ id: 1, totalCost: 900, pointsDiscount: 100 });
    expect(db.rows.shipments[0]).toMatchObject({ warehouseId: null, breakdownJson: { warehouseSnapshot: null } });
    expect(db.rows.wallets[0]).toMatchObject({ balance: "600", points: "400" });
    expect(db.calls).not.toContain("lock:warehouses");
    expect(db.calls).not.toContain("lock:mall_orders");
    expect(db.commits).toBe(1);
    assertIsolated();
  });
  it("tx-created missing wallet is rolled back on insufficient cash, with no accidental global wallet insert", async () => {
    db.rows.wallets = [];
    const before = structuredClone(db.rows);
    await expect(create({ usePoints: 0 })).rejects.toThrow("錢包餘額不足");
    expect(db.calls).toContain("write:wallets");
    expect(db.rows).toEqual(before);
    assertIsolated();
  });
  it.each(["atomicDeductBalance", "atomicDeductPoints", "createTransaction"])("fails closed when %s misses explicit tx", async name => {
    expect(() => m.db[name](1, "1")).toThrow(`TX_REQUIRED:${name}`);
    expect(await m.db.getDb()).toBe(db);
    expect(m.pool).not.toHaveBeenCalled();
  });
  it("real getDb rejects in test mode before accessing any generic URL or cached pool", async () => {
    const readKeys: string[] = [];
    const env = new Proxy({ NODE_ENV: "test" }, {
      get(target, key) {
        readKeys.push(String(key));
        if (key === "DATABASE_URL") throw new Error("URL_VALUE_MUST_NOT_BE_READ");
        return target[key as keyof typeof target];
      },
    });
    // Execute the actual helper with a hermetic process env, not a textual guard assertion.
    const result = runInNewContext(`(${m.delegates.getDb.toString()})()`, { process: { env } });
    await expect(result).rejects.toThrow("TEST_DATABASE_CONNECTION_FORBIDDEN");
    expect(readKeys).toEqual(["NODE_ENV"]);
    await expect(m.delegates.getDb()).rejects.toThrow("TEST_DATABASE_CONNECTION_FORBIDDEN");
    await expect(m.delegates.atomicDeductBalance(1, "1")).rejects.toThrow("TEST_DATABASE_CONNECTION_FORBIDDEN");
    await expect(m.delegates.getOrCreateWallet(10)).rejects.toThrow("TEST_DATABASE_CONNECTION_FORBIDDEN");
    await expect(m.delegates.createTransaction({})).rejects.toThrow("TEST_DATABASE_CONNECTION_FORBIDDEN");
    expect(m.pool).not.toHaveBeenCalled();
  });
});

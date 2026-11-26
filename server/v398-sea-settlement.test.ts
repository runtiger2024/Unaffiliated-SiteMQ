import { rbfAdvisoryLock, rbfRemoteSelection, rbfProofConditions, rbfShipmentCaller } from "./RBF-recovery-helper";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getTableName, SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import type { TrpcContext } from "./_core/context";
import type { ShipmentTx } from "./services/shipmentCompletion";
import { DEFAULT_RATE_CONFIG } from "./services/pricing";
import type { FinalShipmentPackedUnit } from "./services/seaExpressSettlement";
import { defaultWarehouseConfig } from "../shared/warehouseOperations";

const mocks = vi.hoisted(() => {
  const fail = (..._args: unknown[]): never => { throw new Error("UNMOCKED_DB_OR_PROVIDER_FORBIDDEN"); };
  const names = ["getDb", "withTransaction", "getPackagesByIds", "getUserById", "getOrCreateWallet", "atomicDeductBalance", "atomicDeductPoints", "createTransaction", "getSettingByKey", "getMemberLevelByCode", "createNotification", "createPayment", "getAdminUsersWithLine", "createShipment", "getShipmentById", "getShipmentsByIds", "getUsersByIds", "listShipmentsByUser", "listAllShipments", "exportAllShipments", "deleteShipment", "updateShipment", "getShipmentPackages", "updatePackage", "listRecipientsByUser", "atomicAddBalance", "atomicAddPoints", "getPaymentByShipmentId", "listServiceItems", "reserveNextShipmentNumber", "createShipmentBoxes", "listShipmentBoxes", "listShipmentBoxesByShipmentIds", "listShipmentStatusEvents", "getUserPermissions", "createActivityLog", "createReferralReward", "getReferralShipmentRewardPointsTotal"];
  return { fail, db: Object.fromEntries(names.map(name => [name, vi.fn(fail)])), pool: vi.fn(fail), provider: vi.fn(fail) };
});
vi.mock("./db", () => mocks.db);
vi.mock("./db.ts", () => mocks.db);
vi.mock("./db/shipments", () => ({ getShipmentPackagesByShipmentIds: mocks.fail }));
vi.mock("./db/shipments.ts", () => ({ getShipmentPackagesByShipmentIds: mocks.fail }));
vi.mock("pg", () => ({ Pool: mocks.pool, default: { Pool: mocks.pool } }));
vi.mock("drizzle-orm/node-postgres", () => ({ drizzle: mocks.fail }));
vi.mock("./_core/env", () => ({ ENV: {} }));
vi.mock("./_core/env.ts", () => ({ ENV: {} }));
vi.mock("./_core/sdk", () => ({ sdk: {} }));
vi.mock("./linePush", () => ({ sendLinePush: mocks.provider, writePushLog: mocks.provider, getSiteUrl: mocks.provider }));
vi.mock("./linePush.ts", () => ({ sendLinePush: mocks.provider, writePushLog: mocks.provider, getSiteUrl: mocks.provider }));
vi.mock("./services/ecpay", () => ({ createPaymentOrder: mocks.provider }));
vi.mock("./services/ecpay.ts", () => ({ createPaymentOrder: mocks.provider }));
vi.mock("./services/newebpay", () => ({ createNewebpayOrder: mocks.provider }));
vi.mock("./services/newebpay.ts", () => ({ createNewebpayOrder: mocks.provider }));
vi.mock("./services/sinopac", () => ({ createSinopacOrder: mocks.provider }));
vi.mock("./services/sinopac.ts", () => ({ createSinopacOrder: mocks.provider }));
vi.mock("./services/autoInvoice", () => ({ autoIssueShipmentInvoice: mocks.provider }));
vi.mock("./services/autoInvoice.ts", () => ({ autoIssueShipmentInvoice: mocks.provider }));
vi.mock("./services/clientFeatureFlags", () => ({ getClientPaymentFeatureFlags: async () => ({ walletEnabled: true, ecpayEnabled: true, newebpayEnabled: true, sinopacEnabled: true }) }));
import { shipmentsRouter } from "./routers/shipments";
import { shipmentsRouter as adminShipmentsRouter } from "./routers/admin/shipments";
import { router } from "./_core/trpc";

const dialect = new PgDialect();
type Row = Record<string, unknown>;
type Table = Parameters<typeof getTableName>[0];
const at = new Date("2026-11-17T00:00:00Z");
function asRecord(value: unknown): Row {
  if (value === null || typeof value !== "object" || Array.isArray(value)) throw new Error("MOCK_RECORD_REQUIRED");
  return value as Row;
}
function normalize(value: unknown): unknown { return typeof value === "string" && /^-?\d+(?:\.\d+)?$/.test(value) ? Number(value) : value; }
/** Bounded SQL fake for these actual helpers only, rollback-copy and serialized row locks.
 * A fluent adapter is cast only at the mock boundary; unsupported SQL/tables fail closed. */
class MemoryTx {
  // 0.2.1 preview now SELECTs a wallet; absent row stays unknown, never a
  // getOrCreateWallet success stub. Only this actual table is newly modeled.
  rows: Record<string, Row[]> = { packages: [], shipments: [], warehouses: [{ id: 1, code: "TEST", name: "測試倉", recipient: "TEST", phone: "TEST", postalCode: "", address: "測試", isActive: true }], shipment_boxes: [], shipment_status_events: [], payments: [], invoices: [], activity_logs: [], payment_proof_events: [], system_settings: [], bank_transfers: [], wallets: [] };
  calls: string[] = [];
  active = false;
  failAt: string | null = null;
  casFail = false;
  beforeCallback?: () => void;
  quoteConfig: ReturnType<typeof defaultWarehouseConfig> | null = defaultWarehouseConfig();
  commits = 0; rollbacks = 0;
  private tail = Promise.resolve();
  table(table: Table) { const name = getTableName(table); if (!Object.hasOwn(this.rows, name)) throw new Error(`UNSUPPORTED_TABLE:${name}`); return name; }
  matches(row: Row, condition?: SQL): boolean {
    if (!condition) return true;
    const query = dialect.sqlToQuery(condition);
    const expression = query.sql.startsWith("(") && query.sql.endsWith(")") ? query.sql.slice(1, -1) : query.sql;
    const clauses = expression.split(/\s+and\s+/i);
    return clauses.every(raw => {
      const clause = raw.trim();
      const equal = /^"[^"]+"\."([^"]+)" = \$(\d+)$/.exec(clause);
      if (equal) return normalize(row[equal[1]]) === normalize(query.params[Number(equal[2]) - 1]);
      const isNull = /^"[^"]+"\."([^"]+)" is null$/i.exec(clause);
      if (isNull) return row[isNull[1]] === null;
      const includes = /^"[^"]+"\."([^"]+)" in \(([^)]+)\)$/i.exec(clause);
      if (includes) return includes[2].split(",").some(part => { const parameter = /^\s*\$(\d+)\s*$/.exec(part); if (!parameter) throw new Error("UNSUPPORTED_IN_SQL"); return normalize(row[includes[1] === "settingKey" ? "key" : includes[1]]) === normalize(query.params[Number(parameter[1]) - 1]); });
      throw new Error(`UNSUPPORTED_SQL:${clause}`);
    });
  }
  execute(statement: SQL) {
    const query = dialect.sqlToQuery(statement);
    if (query.sql === "SELECT to_regclass('warehouse_operations_config') AS config" && query.params.length === 0) {
      if (!this.active) throw new Error("MOCK_LOCK_OUTSIDE_TRANSACTION");
      this.calls.push("read:warehouse_operations_config:marker");
      return Promise.resolve({ rows: [{ config: this.quoteConfig ? "warehouse_operations_config" : null }] });
    }
    if (query.sql === "SELECT dto FROM warehouse_operations_config WHERE id=1 FOR SHARE" && query.params.length === 0) {
      if (!this.active) throw new Error("MOCK_LOCK_OUTSIDE_TRANSACTION");
      this.calls.push("read:warehouse_operations_config:dto");
      return Promise.resolve({ rows: this.quoteConfig ? [{ dto: structuredClone(this.quoteConfig) }] : [] });
    }
    return Promise.resolve(rbfAdvisoryLock(query, this.active, this.calls));
  }
  select(projection?: Row) {
    let name = "", condition: SQL | undefined, limit: number | undefined;
    const chain = {
      from: (table: Table) => { name = this.table(table); return chain; },
      where: (sql: SQL) => { condition = sql; return chain; },
      orderBy: (..._args: unknown[]) => chain,
      limit: (n: number) => { limit = n; return chain; },
      for: (mode: string) => { if (!this.active || !["share", "update"].includes(mode)) throw new Error("MOCK_LOCK_OUTSIDE_TRANSACTION"); this.calls.push(`lock:${name}:${mode}`); return chain; },
      then: (resolve: (rows: Row[]) => unknown, reject: (error: unknown) => unknown) => Promise.resolve().then(() => {
        this.calls.push(`read:${name}`);
        const rows = this.rows[name].filter(row => this.matches(row, condition)).slice(0, limit);
        return structuredClone(projection ? rows.map(row => Object.fromEntries(Object.keys(projection).map(key => [key, row[key]]))) : rows);
      }).then(resolve, reject),
    };
    return chain;
  }
  mutation(name: string, apply: () => Row[]) {
    let result: Row[] | undefined;
    const run = () => {
      if (!this.active) throw new Error("MOCK_WRITE_OUTSIDE_TRANSACTION");
      if (result) return structuredClone(result);
      if (this.failAt === name) throw new Error(`MOCK_WRITE_FAILED:${name}`);
      this.calls.push(`write:${name}`); result = apply(); return structuredClone(result);
    };
    return { returning: (_projection?: Row) => Promise.resolve().then(run), then: (resolve: (rows: Row[]) => unknown, reject: (error: unknown) => unknown) => Promise.resolve().then(run).then(resolve, reject) };
  }
  insert(table: Table) {
    const name = this.table(table);
    return { values: (values: Row | Row[]) => this.mutation(name, () => {
      let id = Math.max(0, ...this.rows[name].map(row => Number(row.id))) + 1;
      const created = (Array.isArray(values) ? values : [values]).map(row => ({ id: id++, revision: 1, createdAt: at, updatedAt: at, deliveredAt: null, completedAt: null, invoiceNumber: null, invoiceDate: null, invoiceStatus: null, paymentProofUploadedAt: null, transactionId: null, ...structuredClone(row) }));
      this.rows[name].push(...created); return created;
    }) };
  }
  update(table: Table) {
    const name = this.table(table);
    return { set: (data: Row) => ({ where: (condition: SQL) => this.mutation(name, () => {
      if (name === "shipments" && this.casFail) return [];
      const rows = this.rows[name].filter(row => this.matches(row, condition));
      for (const row of rows) Object.assign(row, structuredClone(data));
      return rows;
    }) }) };
  }
  async transaction<T>(fn: (tx: ShipmentTx) => Promise<T>): Promise<T> {
    let release = () => {};
    const prior = this.tail; this.tail = new Promise<void>(resolve => { release = resolve; }); await prior;
    this.beforeCallback?.(); const before = structuredClone(this.rows); this.active = true;
    try { const result = await fn(this as unknown as ShipmentTx); this.commits++; return result; }
    catch (error) { this.rows = before; this.rollbacks++; throw error; }
    finally { this.active = false; release(); }
  }
}
let memory: MemoryTx;
let settings: Record<string, unknown>;
const root = router({ shipments: shipmentsRouter, admin: router({ shipments: adminShipmentsRouter }) });
function caller(admin = false) {
  const ctx = { user: { id: admin ? 90 : 10, role: admin ? "admin" : "user", email: null } as TrpcContext["user"], req: { headers: {} } as TrpcContext["req"], res: {} as TrpcContext["res"] } satisfies TrpcContext;
  return rbfShipmentCaller(root.createCaller(ctx), () => memory.rows);
}
const input = { recipientName: "TEST", phone: "TEST", shippingAddress: "臺北市中正區忠孝西路一段1號", idNumber: "TEST", packageIds: [1, 2], warehouseId: 1, paymentMethod: "TRANSFER" as const, disclaimerAgreed: true, remoteSelection: rbfRemoteSelection(0) };
function unit(weight = 8, references = [{ packageId: 1, sourceBoxNumber: 1 }, { packageId: 2, sourceBoxNumber: 1 }], extra: Partial<FinalShipmentPackedUnit> = {}): FinalShipmentPackedUnit {
  return { id: "A", packingUnit: "final_packed_unit", measurementStatus: "measured", length: 30, width: 30, height: 30, weight, sources: references, ...extra };
}
async function draft() { return caller().shipments.create(input); }
async function confirm(packedUnits = [unit()], expectedRevision = 1) {
  return caller(true).admin.shipments.confirmSeaExpressPacking({ shipmentId: 1, expectedRevision, warehouseId: 1, packedUnits, note: "倉庫實測終箱" });
}
function sourceWeights(value: number) { for (const pkg of memory.rows.packages) asRecord((pkg.arrivedBoxesJson as unknown[])[0]).weight = value; }
beforeEach(() => {
  for (const mock of Object.values(mocks.db)) mock.mockReset().mockImplementation(mocks.fail);
  mocks.provider.mockClear(); mocks.pool.mockClear(); memory = new MemoryTx();
  memory.rows.packages = [1, 2].map(id => ({ id, userId: 10, warehouseId: 1, shipmentId: null, status: "RECEIVED", trackingNumber: `TEST_${id}`, productName: "TEST", quantity: 1, modelNumber: null, spec: null, sourceOrderId: null, sourceOrderItemId: null, productUrl: "https://example.invalid/product", productImages: [], billingCategory: "express", arrivedBoxesJson: [{ boxNumber: 1, type: "express", weight: 4, length: 200, width: 200, height: 200 }] }));
  settings = { ...DEFAULT_RATE_CONFIG, categories: { ...DEFAULT_RATE_CONFIG.categories, express: { name: "明確海快", description: "", pricingMode: "sea_express", weightRate: 52, volumeRate: 52 } }, seaExpress: { ...DEFAULT_RATE_CONFIG.seaExpress, ratePerKg: 55, minimumCharge: 0 } };
  mocks.db.getDb.mockImplementation(() => Promise.resolve(memory));
  mocks.db.withTransaction.mockImplementation((...args: unknown[]) => memory.transaction(args[0] as (tx: ShipmentTx) => Promise<unknown>));
  mocks.db.getPackagesByIds.mockImplementation((...args: unknown[]) => Promise.resolve(structuredClone(memory.rows.packages.filter(pkg => (args[0] as number[]).includes(Number(pkg.id))))));
  mocks.db.getShipmentById.mockImplementation((...args: unknown[]) => Promise.resolve(structuredClone(memory.rows.shipments.find(row => row.id === args[0]) ?? null)));
  mocks.db.getShipmentsByIds.mockImplementation((...args: unknown[]) => Promise.resolve(structuredClone(memory.rows.shipments.filter(row => (args[0] as number[]).includes(Number(row.id))))));
  mocks.db.getUserById.mockResolvedValue({ id: 10, level: "NORMAL" });
  mocks.db.getMemberLevelByCode.mockResolvedValue(null);
  mocks.db.getOrCreateWallet.mockResolvedValue({ id: 1, points: "500", balance: "5000" });
  mocks.db.getSettingByKey.mockImplementation((...args: unknown[]) => {
    if (args[0] === "rates_config") return Promise.resolve({ value: settings });
    if (args[0] === "reward_config") return Promise.resolve({ value: { points_to_cash_rate: 1, max_redeem_percent: 0.5 } });
    if (args[0] === "feature_config") return Promise.resolve(null);
    if (args[0] === "transport_protection_service_config") return Promise.resolve(null);
    throw new Error(`UNMOCKED_SETTING:${String(args[0])}`);
  });
  mocks.db.createNotification.mockResolvedValue(1); mocks.db.getAdminUsersWithLine.mockResolvedValue([]); mocks.db.getUserPermissions.mockResolvedValue([]);
  mocks.db.reserveNextShipmentNumber.mockResolvedValue({ shipmentNo: "TEST_SHIPMENT", numberScheme: "TEST", businessDate: "2026-11-17", dailySequence: 11 });
  mocks.db.getPaymentByShipmentId.mockImplementation(() => Promise.resolve(memory.rows.payments[0] ?? null));
});
function assertNoProviderOrDebit() {
  expect(mocks.provider).not.toHaveBeenCalled(); expect(mocks.pool).not.toHaveBeenCalled();
  expect(mocks.db.atomicDeductBalance).not.toHaveBeenCalled(); expect(mocks.db.atomicDeductPoints).not.toHaveBeenCalled();
  expect(mocks.db.createPayment).not.toHaveBeenCalled();
}

describe("V398 actual shipment preview/create and trusted warehouse final packing", () => {
  it("source-only preview stays pending with no fabricated final volume or zero price", async () => {
    const result = await caller().shipments.preview({ packageIds: [1, 2], warehouseId: 1, deliveryLocationRate: 1800, remoteSelection: rbfRemoteSelection(1800) });
    expect(result).toMatchObject({ totalCost: null, totalCbm: null, totalActualWeight: null, totalVolumetricCai: null, requiresFinalPackingMeasurement: true, measurementStatus: "packing_required" });
    expect(result.breakdown.packages).toHaveLength(2); expect(memory.rows.shipments).toHaveLength(0); assertNoProviderOrDebit();
  });
  it("preview missing wallet/config remains unknown and does not create wallet", async () => {
    const result = await caller().shipments.preview({ packageIds:[1,2] });
    expect(result).toMatchObject({availablePoints:null,pointsEnabled:false});
    expect(mocks.db.getOrCreateWallet).not.toHaveBeenCalled();
    expect(memory.rows.wallets).toEqual([]); expect(memory.calls).toContain("read:wallets"); assertNoProviderOrDebit();
  });
  it("preview uses only own persisted points, never cash balance or old wallet stub", async () => {
    memory.rows.wallets.push({id:1,userId:99,points:"999.00",balance:"88888"},{id:2,userId:10,points:"123.00",balance:"77777"});
    const before=structuredClone(memory.rows);
    const result=await caller().shipments.preview({packageIds:[1,2]});
    expect(result.availablePoints).toBe("123.00");expect(result.pointsEnabled).toBe(false);
    expect(memory.rows).toEqual(before);expect(mocks.db.getOrCreateWallet).not.toHaveBeenCalled();assertNoProviderOrDebit();
  });
  it("preview invalid own points fails closed rather than fabricating zero", async () => {
    memory.rows.wallets.push({id:1,userId:10,points:"invalid",balance:"77777"});
    const before=structuredClone(memory.rows);
    await expect(caller().shipments.preview({packageIds:[1,2]})).rejects.toMatchObject({code:"PRECONDITION_FAILED",message:"POINTS_DECIMAL_INVALID"});
    expect(memory.rows).toEqual(before);expect(mocks.db.getOrCreateWallet).not.toHaveBeenCalled();assertNoProviderOrDebit();
  });
  it("create commits pending draft and source-only manifest without payment/debit/invoice", async () => {
    expect(await draft()).toMatchObject({ id: 1, totalCost: null, requiresFinalPackingMeasurement: true });
    expect(memory.rows.shipments[0]).toMatchObject({ status: "PENDING_PAYMENT", totalCost: null, paymentProof: null, pointsUsed: "0", breakdownJson: { measurementStatus: "packing_required" } });
    expect(memory.rows.shipment_boxes).toHaveLength(2); expect(memory.rows.payments).toHaveLength(0); expect(memory.rows.packages.map(pkg => pkg.shipmentId)).toEqual([1, 1]); assertNoProviderOrDebit();
  });
  it.each(["WALLET", "ECPAY_CREDIT", "NEWEBPAY_CREDIT", "SINOPAC_CREDIT"] as const)("missing trusted packing blocks %s before debit or provider", async paymentMethod => {
    await expect(caller().shipments.create({ ...input, paymentMethod })).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    expect(memory.rows.shipments).toHaveLength(0); assertNoProviderOrDebit();
  });
  it("missing trusted packing blocks points and ignores public fake measured DTO", async () => {
    await expect(caller().shipments.create({ ...input, usePoints: 1 })).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    const publicAttempt = { ...input, packedUnits: [unit()] };
    expect(await caller().shipments.create(publicAttempt)).toMatchObject({ totalCost: null }); assertNoProviderOrDebit();
  });
  it.each([{ source: 4, weight: 8, delivery: 100 }, { source: 6, weight: 12, delivery: 0 }])("$source+$source in one real final package pays delivery only $delivery", async ({ source, weight, delivery }) => {
    sourceWeights(source); await draft(); const result = await confirm([unit(weight)]);
    expect(result.breakdown.packages).toHaveLength(1); expect(result.breakdown).toMatchObject({ subtotal: weight * 52, totalDeliveryFee: delivery, finalTotal: weight * 52 + delivery, totalVolumeCbm: 0.027 });
    expect(result.breakdown.packages[0]).toMatchObject({ ratePerKg: 52, weight, deliveryFee: delivery, volumeCm3: 27000 });
    expect(memory.rows.payments[0]).toMatchObject({ amount: String(weight * 52 + delivery), status: "pending" });
    expect(memory.rows.shipments[0]).toMatchObject({ revision: 2, totalCost: weight * 52 + delivery, breakdownJson: { packingVerification: { source: "warehouse_admin", actorUserId: 90, warehouseId: 1 } } });
    assertNoProviderOrDebit();
  });
  it.each([10, 30])("inclusive boundary %skg has no delivery fee or furniture surcharge", async weight => {
    await draft(); const result = await confirm([unit(weight)]); expect(result.breakdown.totalDeliveryFee).toBe(0); expect(result.totalCost).toBe(weight * 52); expect(result.breakdown.surcharges).toEqual([]);
  });
  it("true separate real final packages cannot aggregate weight to waive delivery", async () => {
    await draft(); const result = await confirm([unit(4, [{ packageId: 1, sourceBoxNumber: 1 }]), unit(4, [{ packageId: 2, sourceBoxNumber: 1 }], { id: "B" })]);
    expect(result.breakdown.totalDeliveryFee).toBe(200); expect(result.totalCost).toBe(616); expect(result.breakdown.packages).toHaveLength(2);
  });
  it("31kg rejects and rollback leaves no payment, audit or measured snapshot", async () => {
    await draft(); const before = structuredClone(memory.rows); await expect(confirm([unit(31)])).rejects.toMatchObject({ code: "BAD_REQUEST", message: expect.stringContaining("30kg") }); expect(memory.rows).toEqual(before); assertNoProviderOrDebit();
  });
  it.each(["duplicate", "missing", "foreign", "lower_weight", "duplicate_id"])("invalid source packing allocation %s rejects without writes", async scenario => {
    await draft(); const before = structuredClone(memory.rows);
    const units = scenario === "duplicate" ? [unit(4, [{ packageId: 1, sourceBoxNumber: 1 }, { packageId: 1, sourceBoxNumber: 1 }])] : scenario === "missing" ? [unit(4, [{ packageId: 1, sourceBoxNumber: 1 }])] : scenario === "foreign" ? [unit(8, [{ packageId: 99, sourceBoxNumber: 1 }])] : scenario === "lower_weight" ? [unit(7)] : [unit(4, [{ packageId: 1, sourceBoxNumber: 1 }]), unit(4, [{ packageId: 2, sourceBoxNumber: 1 }])];
    await expect(confirm(units)).rejects.toMatchObject({ code: "BAD_REQUEST" }); expect(memory.rows).toEqual(before);
  });
  it("volumetric max and remote fee use actual final outer box, not source volume", async () => {
    await caller().shipments.create({ ...input, deliveryLocationRate: 1800, remoteSelection: rbfRemoteSelection(1800) });
    const result = await confirm([unit(8, undefined, { length: 60, width: 60, height: 60 })]);
    expect(result.breakdown.packages[0]).toMatchObject({ chargeableWeight: 24, freight: 1248, deliveryFee: 100, chargeableBasis: "volumetric_weight" });
    expect(result.breakdown).toMatchObject({ totalVolumeCbm: 0.216, remoteFee: 389 }); expect(result.totalCost).toBe(1737);
  });
  it("all numeric rules dynamic, zero preserved, transfer-board warning is conditional not fee", async () => {
    settings.seaExpress = { ...DEFAULT_RATE_CONFIG.seaExpress, minimumCharge: 0, volumeDivisor: 27000, minWeightForFreeDelivery: 0, underweightDeliveryFee: 0, maxPackedWeight: 40, transferBoardThresholdCai: 0, caiVolumeDivisor: 27000 };
    await draft(); const result = await confirm([unit(35)]); expect(result.totalCost).toBe(1820); expect(result.breakdown).toMatchObject({ totalDeliveryFee: 0, minChargeDiff: 0, remoteFee: 0, transferBoardWarning: true, transferBoardFee: null }); expect(result.breakdown.packages[0]).toMatchObject({ volumetricWeight: 1, volumeCai: 1, transferBoardNotice: expect.stringContaining("如收取轉板費") });
  });
  it("uses snapshotted rates/discount/services, sea minimum once not furniture minimum", async () => {
    settings.seaExpress = { ...DEFAULT_RATE_CONFIG.seaExpress, minimumCharge: 375 };
    asRecord(asRecord(settings.categories).express).weightRate = 1;
    mocks.db.getMemberLevelByCode.mockResolvedValue({ discountRate: "0.1" });
    mocks.db.listServiceItems.mockResolvedValue([{ id: 1, name: "TEST SERVICE", price: 50, isActive: true }]);
    await caller().shipments.create({ ...input, additionalServices: { "1": true } });
    settings.seaExpress = { ...DEFAULT_RATE_CONFIG.seaExpress, minimumCharge: 9999 }; asRecord(asRecord(settings.categories).express).weightRate = 99;
    const result = await confirm([unit(4, [{ packageId: 1, sourceBoxNumber: 1 }]), unit(4, [{ packageId: 2, sourceBoxNumber: 1 }], { id: "B" })]);
    expect(result.breakdown).toMatchObject({ subtotal: 8, minChargeDiff: 367, minimumCharge: 375, totalDeliveryFee: 200, levelInfo: { discountRate: 0.9 } }); expect(result.totalCost).toBe(568);
  });
  it("mixed furniture/express preview and create reject instead of furniture minimum", async () => {
    asRecord((memory.rows.packages[1].arrivedBoxesJson as unknown[])[0]).type = "general";
    await expect(caller().shipments.preview({ packageIds: [1, 2] })).rejects.toMatchObject({ code: "BAD_REQUEST" }); await expect(draft()).rejects.toMatchObject({ code: "BAD_REQUEST" }); expect(memory.rows.shipments).toHaveLength(0); assertNoProviderOrDebit();
  });
  it("non-explicit Chinese-name category retains original furniture preview and legacy fee fallback", async () => {
    delete asRecord(asRecord(settings.categories).express).pricingMode; asRecord(asRecord(settings.categories).express).name = "海快";
    sourceWeights(8); for (const pkg of memory.rows.packages) asRecord((pkg.arrivedBoxesJson as unknown[])[0]).length = 30;
    const result = await caller().shipments.preview({ packageIds: [1, 2] }); expect(result.totalCost).not.toBeNull(); expect(result.breakdown.subtotal).toBe(2 * Math.max(Math.ceil(30 * 200 * 200 / DEFAULT_RATE_CONFIG.constants.VOLUME_DIVISOR) * 52, 8 * 52));
    for (const pkg of memory.rows.packages) { pkg.arrivedBoxesJson = []; pkg.totalCalculatedFee = 500; }
    const fallback = await caller().shipments.preview({ packageIds: [1, 2] }); expect(fallback.totalCost).toBe(2000); expect(fallback.breakdown.subtotal).toBe(1000);
  });
  it("draft payment proof, retries and direct admin fee/state override are blocked", async () => {
    await draft();
    await expect(caller().shipments.submitProof({ id: 1, proofUrl: "https://example.invalid/proof" })).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    await expect(caller().shipments.retryEcpayPayment({ shipmentId: 1, origin: "https://example.invalid" })).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    await expect(caller().shipments.retryNewebpayPayment({ shipmentId: 1, origin: "https://example.invalid" })).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    await expect(caller(true).admin.shipments.updateStatus({ id: 1, totalCost: 100 })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(caller(true).admin.shipments.updateStatus({ id: 1, status: "AWAITING_REVIEW" })).rejects.toMatchObject({ code: "PRECONDITION_FAILED" }); assertNoProviderOrDebit();
  });
  it("unauthorized customer cannot confirm warehouse packing", async () => { await draft(); await expect(caller().admin.shipments.confirmSeaExpressPacking({ shipmentId: 1, expectedRevision: 1, packedUnits: [unit()], note: "TEST" })).rejects.toMatchObject({ code: "FORBIDDEN" }); });
  it.each(["payment", "invoice", "proof", "status", "points", "warehouse", "owner", "source_change", "stale", "cas"])("trusted verification guard %s fails closed", async scenario => {
    await draft(); const shipment = memory.rows.shipments[0];
    if (scenario === "payment") memory.rows.payments.push({ id: 1, relatedType: "shipment", relatedId: 1, status: "pending" });
    if (scenario === "invoice") memory.rows.invoices.push({ id: 1, shipmentId: 1 });
    if (scenario === "proof") shipment.paymentProof = "PAID";
    if (scenario === "status") shipment.status = "AWAITING_REVIEW";
    if (scenario === "points") shipment.pointsUsed = "1";
    if (scenario === "warehouse") shipment.warehouseId = null;
    if (scenario === "owner") memory.rows.packages[0].userId = 99;
    if (scenario === "source_change") sourceWeights(5);
    if (scenario === "stale") shipment.revision = 2;
    if (scenario === "cas") memory.casFail = true;
    const before = structuredClone(memory.rows); await expect(confirm()).rejects.toBeInstanceOf(Error); expect(memory.rows).toEqual(before); assertNoProviderOrDebit();
  });
  it.each(["payments", "shipment_status_events", "activity_logs"])("failure at %s rolls back verified amount and full transaction", async table => {
    await draft(); const before = structuredClone(memory.rows); memory.failAt = table; await expect(confirm()).rejects.toThrow(`MOCK_WRITE_FAILED:${table}`); expect(memory.rows).toEqual(before); assertNoProviderOrDebit();
  });
  it("historical paid unmarked shipment cannot be recalculated through new API", async () => {
    await draft(); memory.rows.shipments[0].breakdownJson = { packages: [{ historicalFee: 99 }], finalTotal: 99 }; memory.rows.shipments[0].totalCost = 99; memory.rows.shipments[0].status = "PENDING";
    const before = structuredClone(memory.rows); await expect(confirm()).rejects.toMatchObject({ code: "BAD_REQUEST" }); expect(memory.rows).toEqual(before);
  });
  it("concurrent warehouse confirmations commit once, stale second has no duplicate payment", async () => {
    await draft(); const results = await Promise.allSettled([confirm(), confirm()]); expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1); expect(results.filter(result => result.status === "rejected")).toHaveLength(1); expect(memory.rows.payments).toHaveLength(1); expect(memory.rows.activity_logs).toHaveLength(1); expect(memory.rows.shipments[0].revision).toBe(2); assertNoProviderOrDebit();
  });
  it("source change during draft transaction rejects before binding or charging", async () => {
    memory.beforeCallback = () => sourceWeights(5); await expect(draft()).rejects.toMatchObject({ code: "CONFLICT" }); expect(memory.rows.shipments).toHaveLength(0); expect(memory.rows.packages.map(pkg => pkg.shipmentId)).toEqual([null, null]); assertNoProviderOrDebit();
  });
  it("9.999kg real final package pays once before display rounding", async () => {
    await draft(); const result = await confirm([unit(9.999)]);
    expect(result.breakdown.packages[0]).toMatchObject({ weight: 9.999, deliveryFee: 100, freight: Math.round(9.999 * 52) });
    expect(result.breakdown.totalDeliveryFee).toBe(100);
  });
  it("per-category dynamic rule overrides are preserved in confirmed snapshot", async () => {
    asRecord(asRecord(settings.categories).express).seaExpress = { volumeDivisor: 5400, minWeightForFreeDelivery: 8, underweightDeliveryFee: 77, maxPackedWeight: 8, transferBoardThresholdCai: 0.5, caiVolumeDivisor: 27000 };
    await draft(); const result = await confirm();
    expect(result.breakdown.packages[0]).toMatchObject({ volumetricWeight: 5, ratePerKg: 52, freight: 416, deliveryFee: 0, volumeCai: 1, transferBoardWarning: true, rulesApplied: { maxPackedWeight: 8, volumeDivisor: 5400 } });
  });
  it("different explicit express categories in one final package reject", async () => {
    asRecord(settings.categories).second = { name: "第二海快", description: "", pricingMode: "sea_express", weightRate: 55, volumeRate: 55 };
    asRecord((memory.rows.packages[1].arrivedBoxesJson as unknown[])[0]).type = "second";
    await draft(); const before = structuredClone(memory.rows); await expect(confirm()).rejects.toMatchObject({ code: "BAD_REQUEST" }); expect(memory.rows).toEqual(before);
  });
  it("missing source measurements are not fabricated; warehouse measured final box can resolve", async () => {
    for (const pkg of memory.rows.packages) pkg.arrivedBoxesJson = [];
    await draft(); expect(memory.rows.shipment_boxes.every(box => box.length === null && box.weight === null)).toBe(true);
    expect((await confirm()).totalCost).toBe(516);
  });
  it("admin API rejects estimated DTO and zero dimension before transaction", async () => {
    await draft();
    const estimated = { ...unit(), measurementStatus: "estimated" };
    await expect(caller(true).admin.shipments.confirmSeaExpressPacking({ shipmentId: 1, expectedRevision: 1, packedUnits: [estimated as unknown as FinalShipmentPackedUnit], note: "TEST" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(confirm([unit(8, undefined, { length: 0 })])).rejects.toMatchObject({ code: "BAD_REQUEST" }); expect(memory.rows.payments).toHaveLength(0); assertNoProviderOrDebit();
  });
  it("explicit new quote stage rejects legacy direct payment confirmation without writes", async () => {
    await draft();
    memory.quoteConfig = { ...defaultWarehouseConfig(), quoteEnabled: true, quoteTtlMs: 60000 };
    const before = structuredClone(memory.rows);
    await expect(confirm()).rejects.toMatchObject({ code: "PRECONDITION_FAILED", message: expect.stringContaining("本人明示接受") });
    expect(memory.rows).toEqual(before); assertNoProviderOrDebit();
  });
  it("missing quote schema leaves legacy measured settlement available without enabling new stage", async () => {
    memory.quoteConfig = null; await draft();
    expect((await confirm()).totalCost).toBe(516); assertNoProviderOrDebit();
  });
  it.each(["shipments", "shipment_boxes", "shipment_status_events", "packages"])("draft failure at %s rolls back all source bindings and never charges", async table => {
    memory.failAt = table; const before = structuredClone(memory.rows); await expect(draft()).rejects.toThrow(`MOCK_WRITE_FAILED:${table}`); expect(memory.rows).toEqual(before); assertNoProviderOrDebit();
  });
});

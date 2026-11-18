import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TrpcContext } from "./_core/context";
const m = vi.hoisted(() => ({
  getDb: vi.fn(), getPackagesByIds: vi.fn(), getPackageById: vi.fn(), getSettingByKey: vi.fn(),
  getUserById: vi.fn(), getMemberLevelByCode: vi.fn(), getOrCreateWallet: vi.fn(),
  createPackagesWithWarehouse: vi.fn(), getWarehouseById: vi.fn(),
  lockShipmentWarehousePackages: vi.fn(), withTransaction: vi.fn(),
  updatePackage: vi.fn(), createNotification: vi.fn(), createPayment: vi.fn(),
  reserveNextShipmentNumber: vi.fn(), createShipmentStatusEvent: vi.fn(),
  getAdminUsersWithLine: vi.fn(), listServiceItems: vi.fn(),
  getUserPermissions: vi.fn(), updatePackageAtWarehouse: vi.fn(), createActivityLog: vi.fn(),
}));
vi.mock("/home/ubuntu/piggy-code-review/server/db.ts", () => m);
vi.mock("/home/ubuntu/piggy-code-review/server/services/warehouses.ts", async (original) => ({
  ...(await original<typeof import("./services/warehouses")>()),
  createPackagesWithWarehouse: m.createPackagesWithWarehouse,
  getWarehouseById: m.getWarehouseById,
  lockShipmentWarehousePackages: m.lockShipmentWarehousePackages,
  updatePackageAtWarehouse: m.updatePackageAtWarehouse,
}));
vi.mock("/home/ubuntu/piggy-code-review/server/linePush.ts", () => ({ sendLinePush: vi.fn(), writePushLog: vi.fn(), getSiteUrl: vi.fn() }));
vi.mock("/home/ubuntu/piggy-code-review/server/services/clientFeatureFlags.ts", () => ({ getClientPaymentFeatureFlags: vi.fn().mockResolvedValue({ walletEnabled: false, ecpayEnabled: false, newebpayEnabled: false, sinopacEnabled: false }) }));
import { packagesRouter } from "./routers/packages";
import { shipmentsRouter } from "./routers/shipments";
import { warehouseRouter } from "./routers/warehouse";
import { getTableName } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { DEFAULT_RATE_CONFIG } from "./services/pricing";
const now = new Date("2026-01-01T00:00:00.000Z");
const warehouse = { id: 1, code: "TEST_ONE", name: "測試倉", recipient: "測試", phone: "TEST", postalCode: "", address: "測試專用地址", isActive: true, isDefault: true, revision: 1, createdAt: now, updatedAt: now };
const packageRow = { updatedAt: now, claimInfoRevision: 0, id: 1, userId: 10, warehouseId: 1, trackingNumber: "TEST_1", productName: "測試品", status: "RECEIVED", shipmentId: null, sourceOrderId: null, sourceOrderItemId: null, productImages: ["https://example.invalid/test.jpg"], arrivedBoxesJson: [{ length: 10, width: 10, height: 10, weight: 1, type: "general" }], totalCalculatedFee: 0 };
const context = { user: { id: 10, role: "user", name: "測試會員" }, req: {}, res: {} } as TrpcContext;
const createInput = { recipientName: "測試收件人", phone: "TEST", shippingAddress: "台北市中正區重慶南路1號", idNumber: "TEST", packageIds: [1], paymentMethod: "TRANSFER" as const, disclaimerAgreed: true };
let txCalls: Array<{ table: string; data: Record<string, unknown> | Record<string, unknown>[] }>;
beforeEach(() => {
  vi.clearAllMocks();
  txCalls = [];
  m.getPackagesByIds.mockResolvedValue([{ ...packageRow }]);
  m.getPackageById.mockResolvedValue({ ...packageRow });
  m.getWarehouseById.mockResolvedValue({ ...warehouse });
  m.lockShipmentWarehousePackages.mockResolvedValue([{ ...packageRow }]);
  m.getSettingByKey.mockImplementation(async (key: string) => key === "rates_config" ? { value: DEFAULT_RATE_CONFIG } : null);
  m.getUserById.mockResolvedValue({ id: 10, level: "NORMAL" });
  m.getMemberLevelByCode.mockResolvedValue(null);
  m.getOrCreateWallet.mockResolvedValue({ id: 1, points: "0" });
  m.getAdminUsersWithLine.mockResolvedValue([]);
  m.listServiceItems.mockResolvedValue([]);
  m.getUserPermissions.mockResolvedValue(["warehouse_scan"]);
  m.createNotification.mockResolvedValue(undefined);
  m.createPayment.mockResolvedValue(undefined);
  m.updatePackageAtWarehouse.mockResolvedValue({ pkg: packageRow, warehouseId: 1 });
  m.createPackagesWithWarehouse.mockResolvedValue([100, 101]);
  m.reserveNextShipmentNumber.mockResolvedValue({ shipmentNo: "TEST_SHIPMENT", numberScheme: "TEST", businessDate: "2026-01-01", dailySequence: 1 });
  const tx = {
    execute: async (q: import("drizzle-orm").SQL) => { if (!new PgDialect().sqlToQuery(q).sql.includes("pg_advisory_xact_lock")) throw new Error("UNSCRIPTED_EXECUTE"); },
    select: () => {
      let tableName = "";
      const chain = { from: (table: Parameters<typeof getTableName>[0]) => { tableName = getTableName(table); if (!["packages", "system_settings", "operation_receipts"].includes(tableName)) throw new Error("UNCONFIGURED_SOURCE_TABLE:" + tableName); return chain; }, where: () => chain, limit: () => chain, for: () => chain, then: (resolve: (rows: unknown[]) => unknown, reject: (error: unknown) => unknown) => tableName === "packages" ? m.getPackageById(1).then((row: unknown) => resolve([row]), reject) : Promise.resolve([]).then(resolve,reject) };
      return chain;
    },
    insert: (table: Parameters<typeof getTableName>[0]) => ({ values: (data: Record<string, unknown>) => {
      txCalls.push({ table: getTableName(table), data });
      return { returning: async () => [{ id: 77 }], then: (resolve: (value: unknown) => unknown) => Promise.resolve(undefined).then(resolve) };
    } }),
    update: (table: Parameters<typeof getTableName>[0]) => ({ set: (data: Record<string, unknown>) => ({ where: () => { const apply=()=>{txCalls.push({table:getTableName(table),data});return [{id:1}];}; return { returning: async()=>apply(),then:(resolve:any,reject:any)=>Promise.resolve().then(apply).then(resolve,reject) }; } }) }),
  };
  m.getDb.mockResolvedValue(tx);
  m.withTransaction.mockImplementation((fn) => fn(tx));
});

describe("member package router warehouse request fields", () => {
  it("passes explicit warehouseId to DB-backed prealert service while retaining PENDING", async () => {
    const result = await packagesRouter.createCaller(context).create({ operationKey: "RBB_CREATE_1", trackingNumber: "TEST", warehouseId: 2, productImages: ["https://example.invalid/test.jpg"] });
    expect(result.id).toBe(100);
    expect(m.createPackagesWithWarehouse.mock.calls[0][0][0]).toMatchObject({ warehouseId: 2, userId: 10, status: "PENDING" });
  });
  it("passes batch per-package warehouse selection, not an inferred common default", async () => {
    await packagesRouter.createCaller(context).batchCreate({ operationKey: "RBB_BATCH_1", packages: [{ warehouseId: 1, productImages: ["https://example.invalid/one.jpg"] }, { warehouseId: 2, productImages: ["https://example.invalid/two.jpg"] }] });
    expect(m.createPackagesWithWarehouse.mock.calls[0][0].map((row: { warehouseId: number }) => row.warehouseId)).toEqual([1, 2]);
  });
  it("does not swallow actionable warehouse selection errors", async () => {
    m.createPackagesWithWarehouse.mockRejectedValue(new Error("請先選擇實際作業倉庫"));
    await expect(packagesRouter.createCaller(context).create({ operationKey: "RBB_CREATE_1", productImages: ["https://example.invalid/test.jpg"] })).rejects.toThrow("選擇實際作業倉庫");
  });
  it("validation rejects non-positive warehouse IDs before service", async () => {
    await expect(packagesRouter.createCaller(context).create({ warehouseId: 0, productImages: ["https://example.invalid/test.jpg"] })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(m.createPackagesWithWarehouse).not.toHaveBeenCalled();
  });
  it("existing member package modifications do not silently rebind warehouse", async () => {
    m.getPackageById.mockResolvedValue({ ...packageRow, status: "PENDING" });
    await packagesRouter.createCaller(context).update({ operationKey: "RBB_UPDATE_1", expectedUpdatedAt: now.toISOString(), id: 1, productName: "修改商品" });
    const update = txCalls.find(call => call.table === "packages")!.data;
    expect(update).toMatchObject({ productName: "修改商品" });
    expect(update).not.toHaveProperty("warehouseId");
    expect(m.updatePackage).not.toHaveBeenCalled();
  });
});

describe("member shipment router exact warehouse and atomic snapshot", () => {
  it("preview returns sanitized warehouse and accepts actual matching selected ID", async () => {
    const result = await shipmentsRouter.createCaller(context).preview({ packageIds: [1], warehouseId: 1 });
    expect(result).toMatchObject({ warehouseId: 1, warehouse: { id: 1, address: warehouse.address } });
    expect(result.warehouse).not.toHaveProperty("revision");
    expect(Number.isFinite(result.totalCost)).toBe(true);
  });
  it("preview accepts all-null legacy without resolving it to a new default", async () => {
    m.getPackagesByIds.mockResolvedValue([{ ...packageRow, warehouseId: null }]);
    const result = await shipmentsRouter.createCaller(context).preview({ packageIds: [1] });
    expect(result.warehouseId).toBeNull();
    expect(result.warehouse).toBeNull();
    expect(m.getWarehouseById).not.toHaveBeenCalled();
  });
  it.each([[null, 1], [1, 2]])("preview rejects mixed warehouse %j before price/wallet side effects", async (...ids) => {
    m.getPackagesByIds.mockResolvedValue(ids.map((warehouseId, index) => ({ ...packageRow, id: index + 1, warehouseId })));
    await expect(shipmentsRouter.createCaller(context).preview({ packageIds: [1, 2] })).rejects.toThrow("不同或尚未確認");
    expect(m.getSettingByKey).not.toHaveBeenCalled();
    expect(m.getOrCreateWallet).not.toHaveBeenCalled();
  });
  it("rejects partial unauthorized selection rather than silently ignoring it", async () => {
    m.getPackagesByIds.mockResolvedValue([{ ...packageRow }, { ...packageRow, id: 2, userId: 11 }]);
    await expect(shipmentsRouter.createCaller(context).preview({ packageIds: [1, 2] })).rejects.toThrow("部分包裹無法集運");
  });
  it("create rejects mixed legacy and new warehouse before number/transaction", async () => {
    m.getPackagesByIds.mockResolvedValue([{ ...packageRow }, { ...packageRow, id: 2, warehouseId: null }]);
    await expect(shipmentsRouter.createCaller(context).create({ ...createInput, packageIds: [1, 2] })).rejects.toThrow("不同或尚未確認");
    expect(m.reserveNextShipmentNumber).not.toHaveBeenCalled();
    expect(m.withTransaction).not.toHaveBeenCalled();
  });
  it("create locks packages then persists exact warehouse snapshot, boxes/event/package attachment through tx", async () => {
    const result = await shipmentsRouter.createCaller(context).create({ ...createInput, warehouseId: 1 });
    expect(result.id).toBe(77);
    expect(m.lockShipmentWarehousePackages).toHaveBeenCalledWith(expect.any(Object), [1], 10, 1, 1);
    const shipment = txCalls.find(call => call.table === "shipments")!.data as Record<string, unknown>;
    expect(shipment.warehouseId).toBe(1);
    expect(shipment.breakdownJson).toMatchObject({ warehouseSnapshot: { id: 1, address: warehouse.address } });
    const event = txCalls.find(call => call.table === "shipment_status_events")!.data as Record<string, unknown>;
    expect(event.metadata).toMatchObject({ warehouseId: 1, warehouseSnapshot: { id: 1, address: warehouse.address } });
    expect(txCalls.some(call => call.table === "shipment_boxes")).toBe(true);
    expect(txCalls.find(call => call.table === "packages")?.data).toMatchObject({ shipmentId: 77, status: "SHIPPED" });
    expect(m.updatePackage).not.toHaveBeenCalled();
  });
  it("transaction-time warehouse failure prevents shipment and package persistence", async () => {
    m.lockShipmentWarehousePackages.mockRejectedValue(new Error("包裹倉庫已更新"));
    await expect(shipmentsRouter.createCaller(context).create({ ...createInput, warehouseId: 1 })).rejects.toThrow("倉庫已更新");
    expect(txCalls).toEqual([]);
    expect(m.createNotification).not.toHaveBeenCalled();
    expect(m.createPayment).not.toHaveBeenCalled();
  });
  it("create retains null legacy snapshot even if the new default is different", async () => {
    m.getPackagesByIds.mockResolvedValue([{ ...packageRow, warehouseId: null }]);
    m.lockShipmentWarehousePackages.mockResolvedValue([{ ...packageRow, warehouseId: null }]);
    await shipmentsRouter.createCaller(context).create(createInput);
    const shipment = txCalls.find(call => call.table === "shipments")!.data as Record<string, unknown>;
    expect(shipment.warehouseId).toBeNull();
    expect(shipment.breakdownJson).toMatchObject({ warehouseSnapshot: null });
    expect(m.getWarehouseById).not.toHaveBeenCalled();
  });
});

describe("warehouse scan router request and permissions", () => {
  it("passes actual selected warehouse to atomic binding update and returns the binding", async () => {
    m.getPackageById.mockResolvedValue({ ...packageRow, status: "PENDING", updatedAt: now });
    const result = await warehouseRouter.createCaller(context).scanIn({ packageId: 1, warehouseId: 1 });
    expect(result).toMatchObject({ success: true, packageId: 1, warehouseId: 1 });
    expect(m.updatePackageAtWarehouse).toHaveBeenCalledWith(1, 1, expect.objectContaining({ status: "RECEIVED" }), context.user, expect.any(Function));
    expect(m.updatePackage).not.toHaveBeenCalled();
  });
  it("read-only warehouse_find staff cannot perform scan mutation", async () => {
    m.getUserPermissions.mockResolvedValue(["warehouse_find"]);
    await expect(warehouseRouter.createCaller(context).scanIn({ packageId: 1, warehouseId: 1 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(m.updatePackageAtWarehouse).not.toHaveBeenCalled();
  });
  it("ordinary scanner cannot force in or change owner", async () => {
    await expect(warehouseRouter.createCaller(context).scanIn({ packageId: 1, warehouseId: 1, forceIn: true })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(warehouseRouter.createCaller(context).scanIn({ packageId: 1, warehouseId: 1, userId: 22 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(m.updatePackageAtWarehouse).not.toHaveBeenCalled();
  });
  it("wrong/unknown warehouse error prevents notifications and nontransaction update", async () => {
    m.getPackageById.mockResolvedValue({ ...packageRow, status: "PENDING", updatedAt: now });
    m.updatePackageAtWarehouse.mockRejectedValue(new Error("包裹尚未確認倉庫，請由管理員確認"));
    await expect(warehouseRouter.createCaller(context).scanIn({ packageId: 1, warehouseId: 2 })).rejects.toThrow("尚未確認倉庫");
    expect(m.createActivityLog).not.toHaveBeenCalled();
    expect(m.getAdminUsersWithLine).not.toHaveBeenCalled();
    expect(m.updatePackage).not.toHaveBeenCalled();
  });
});

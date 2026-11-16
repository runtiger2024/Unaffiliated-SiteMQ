import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { Socket } from "node:net";
import http from "node:http";
import https from "node:https";
import { getTableName, type SQL } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import type { Request, Response } from "express";
import type { TrpcContext } from "./_core/context";
import type { User, Shipment, MallSku, MallProduct, Warehouse, MallSkuCost, MallOrderItem } from "../drizzle/schema";
import type { MallProductAdminRuntime, MallProductAdminStore } from "./services/mallProductAdmin";
import type { MallPromotionDTO } from "../shared/mallV397Pricing";
const io = vi.hoisted(() => {
  const forbidden = (): never => { throw new Error("INTEGRATION_UNMATCHED_DB_PROVIDER_NETWORK_FORBIDDEN"); };
  return { forbidden, runtime: null as MallProductAdminRuntime | null, permissions: vi.fn<(id: number) => Promise<string[]>>(forbidden), tx: vi.fn<(fn: (tx: import("./services/shipmentCompletion").ShipmentTx) => Promise<unknown>) => Promise<unknown>>(forbidden), user: vi.fn<(openId: string) => Promise<User | undefined>>(forbidden), jwt: vi.fn<(token: string) => Promise<{ userId: number; openId: string } | null>>(forbidden) };
});
vi.mock("/home/ubuntu/piggy-code-review/server/db.ts", () => new Proxy({ getDb: io.forbidden, withTransaction: io.tx, getUserPermissions: io.permissions, getUserByOpenId: io.user }, { get(target, key) { return key === "then" ? undefined : key in target ? Reflect.get(target, key) : io.forbidden; } }));
vi.mock("/home/ubuntu/piggy-code-review/server/db/core.ts", () => ({ getDb: io.forbidden, withTransaction: io.tx }));
vi.mock("pg", () => { throw new Error("INTEGRATION_REAL_PG_IMPORT_FORBIDDEN"); });
vi.mock("drizzle-orm/node-postgres", () => { throw new Error("INTEGRATION_REAL_DB_DRIVER_IMPORT_FORBIDDEN"); });
vi.mock("/home/ubuntu/piggy-code-review/server/_core/env.ts", () => ({ ENV: { adminEmail: "", isProduction: false } }));
vi.mock("/home/ubuntu/piggy-code-review/server/_core/appJwt.ts", () => ({ verifyAppAccessToken: io.jwt }));
vi.mock("/home/ubuntu/piggy-code-review/server/services/amego.ts", () => new Proxy(Object.fromEntries(["issueMallInvoiceExact", "queryMallInvoiceExact", "voidMallInvoiceExact", "allowanceMallInvoiceExact", "issueInvoice", "queryInvoice", "voidInvoice", "issueAllowance", "isAmegoSuccess", "isAmegoAllowanceSuccess", "getAllowanceNumber", "testAmegoConnection", "getAmegoServerTime", "listAmegoInvoices", "voidAllowance", "queryBarcode", "getInvoiceStatus"].map(key => [key, io.forbidden])), { get: (_target, key) => key === "then" ? undefined : io.forbidden }));
vi.mock("/home/ubuntu/piggy-code-review/server/linePush.ts", () => new Proxy({ sendLinePush: io.forbidden, writePushLog: io.forbidden }, { get: (_target, key) => key === "then" ? undefined : io.forbidden }));
vi.mock("/home/ubuntu/piggy-code-review/server/services/mallProductAdminStore.ts", async original => ({ ...await original<typeof import("./services/mallProductAdminStore")>(), mallProductAdminRuntime: { actor: (id: number) => { if (!io.runtime) return io.forbidden(); return io.runtime.actor(id); }, transaction: <T>(fn: (store: MallProductAdminStore) => Promise<T>) => { if (!io.runtime) return io.forbidden(); return io.runtime.transaction(fn); }, now: () => { if (!io.runtime) return io.forbidden(); return io.runtime.now(); } } }));
import { appRouter } from "./routers";
import { appApiRouter } from "./appApiRoute";
import { itemDTO } from "./services/mallQueries";
import { mallProductAdminStore } from "./services/mallProductAdminStore";
import { skuCombinationKey } from "../shared/mall";
import { assertSkuPromotionPrices } from "./services/mallPricing";
import type { Tx } from "./services/mallCore";
const at = new Date("2026-11-16T12:00:00Z");
const user: User = { id: 9, openId: "integration-member", piggyId: null, email: "member@example.test", passwordHash: null, name: "測試會員", avatar: null, phone: null, defaultAddress: null, defaultTaxId: null, defaultInvoiceTitle: null, permissions: null, isActive: true, loginMethod: null, role: "user", level: "NORMAL", memberNo: "RP000009", referralCode: null, referrerId: null, lineUserId: null, lineDisplayName: null, linePictureUrl: null, lineLinkedAt: null, emailVerified: false, emailVerifyToken: null, emailVerifyExpiry: null, passwordResetToken: null, passwordResetExpiry: null, notificationPrefs: null, createdAt: at, updatedAt: at, lastSignedIn: at };
const ctx = (member: User | null = user): TrpcContext => ({ user: member, req: { headers: {} } as TrpcContext["req"], res: {} as TrpcContext["res"] });
const sku: MallSku = { id: 3, productId: 2, skuCode: "SKU003", combinationKey: skuCombinationKey({ color: "白", size: "", style: "" }), color: "白", size: "", style: "", imageUrl: null, warehousePrice: "100.00", directPrice: "120.00", saleMode: "IN_STOCK", stockOnHand: 10, stockReserved: 2, preorderLimit: null, preorderReserved: 0, leadTimeDays: null, batchKey: "", isActive: true, revision: 4, createdAt: at, updatedAt: at };
const product: MallProduct = { id: 2, name: "成立商品", description: "真規格", youtubeUrl: null, imageUrls: ["https://example.test/image.jpg"], warehouseId: 6, isActive: true, sortOrder: 1, revision: 5, createdAt: at, updatedAt: at };
const warehouse: Warehouse = { id: 6, code: "WH6", name: "指定倉", recipient: "物流倉", phone: "00000000", postalCode: "", address: "測試倉地址", isDefault: false, isActive: true, revision: 1, createdAt: at, updatedAt: at };
const promotion: MallPromotionDTO = { id: 1, skuId: 3, deliveryMode: "WAREHOUSE", type: "DIRECT_PRICE", value: "95.00", startsAt: "2027-01-01T00:00:00Z", endsAt: "2027-01-02T00:00:00Z", revision: 1, isEnabled: true };
const completed: Shipment = { id: 71, shipmentNo: "LH20261116001", numberScheme: null, taipeiBusinessDate: null, dailySequence: null, recipientName: "測試會員", phone: "0900000000", shippingAddress: "台灣測試地址", idNumber: "TEST_ONLY", taxId: null, invoiceTitle: null, note: null, adminNote: null, additionalServices: null, deliveryLocationRate: null, deliveryLocationName: null, status: "DELIVERED", revision: 9, deliveredAt: new Date("2026-11-16T10:00:00Z"), completedAt: at, completedBy: 9, completedByRole: "MEMBER", completionRequestKey: "original-completion-001", totalCost: 100, totalWeight: 1, totalCbm: 1, totalCai: 1, packageCount: 1, trackingNumberTW: null, paymentProof: null, paymentProofUploadedAt: null, carrierType: "專車派送", carrierId: null, loadingDate: null, containerDate: null, feeAdjustNote: null, originalFee: null, returnReason: null, invoiceNumber: null, invoiceDate: null, invoiceRandomCode: null, invoiceStatus: null, productUrl: null, shipmentProductImages: null, paymentMethod: "TRANSFER", pointsUsed: "0", pointsDiscount: "0", paymentSurcharge: "0", breakdownJson: null, transactionId: null, appRequestKey: null, userId: 9, disclaimerAgreedAt: null, warehouseId: 6, sourceOrderId: null, sourceOrderItemId: null, createdAt: at, updatedAt: at };
let promotions: MallPromotionDTO[], storedCost: MallSkuCost | null, writes: string[], stock: MallSku;
function replayTx(row = completed) {
  const select = () => {
    const query = { from: (table: PgTable) => { if (getTableName(table) !== "shipments") return io.forbidden(); return query; }, where: (_sql: SQL) => query, for: (mode: string) => { if (mode !== "update") return io.forbidden(); return query; }, then: <T = Shipment[], R = never>(resolve?: ((rows: Shipment[]) => T | PromiseLike<T>) | null, reject?: ((error: unknown) => R | PromiseLike<R>) | null) => Promise.resolve([row]).then(resolve, reject) };
    return query;
  };
  return { select, insert: io.forbidden, update: io.forbidden } as unknown as import("./services/shipmentCompletion").ShipmentTx;
}
beforeEach(() => {
  vi.clearAllMocks(); promotions = []; storedCost = null; writes = []; stock = { ...sku };
  vi.spyOn(Socket.prototype, "connect").mockImplementation(io.forbidden); vi.spyOn(http, "request").mockImplementation(io.forbidden); vi.spyOn(https, "request").mockImplementation(io.forbidden); vi.stubGlobal("fetch", io.forbidden);
  io.permissions.mockResolvedValue(["mall_costs", "mall_products", "shipments", "invoices"]);
  io.user.mockImplementation(async openId => openId === user.openId ? user : undefined);
  io.jwt.mockImplementation(async token => token === "isolated-native-token" ? { userId: 9, openId: user.openId } : null);
  io.tx.mockImplementation(fn => fn(replayTx()));
  const store: MallProductAdminStore = { lockBulkRequest: async () => {}, bulkReceipt: async () => null, lockBulkRows: async () => ({ products: [product], skus: [stock], warehouses: [warehouse], warehouseDriftProductIds: [] }), assertPromotionPrices: async skus => { for (const s of skus) assertSkuPromotionPrices(s, promotions); }, lockCostSku: async id => id === stock.id ? stock : null, readCost: async () => storedCost, saveCost: async (row, expected) => { if ((storedCost?.revision ?? 0) !== expected || row.revision === undefined) return null; storedCost = { ...row, revision: row.revision, productCostCny: row.productCostCny ?? null, chinaFreightCny: row.chinaFreightCny ?? null, reinforcementCny: row.reinforcementCny ?? null, taiwanFreightTwd: row.taiwanFreightTwd ?? null, exchangeRate: row.exchangeRate ?? null, rateSource: row.rateSource ?? null, rateAsOf: row.rateAsOf ?? null, createdBy: row.createdBy ?? null, updatedBy: row.updatedBy ?? null, reason: row.reason, createdAt: row.createdAt ?? at, updatedAt: row.updatedAt ?? at }; writes.push("cost"); return storedCost; }, updateProduct: async (_before, after) => { writes.push("product"); return after; }, updateSku: async (_before, after) => { writes.push("sku"); stock = after; return after; }, audit: async () => { writes.push("audit"); } };
  io.runtime = { actor: async id => id === user.id ? { id, isActive: true, role: "user", permissions: await io.permissions(id) } : null, now: () => at, transaction: async run => run(store) };
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
async function rest(method: "GET" | "POST", path: string, body: unknown = undefined, token = "isolated-native-token") {
  return new Promise<{ status: number; body: unknown }>((resolve, reject) => {
    let status = 200;
    const req = { method, url: path, originalUrl: path, headers: { authorization: `Bearer ${token}` }, body, get: (name: string) => name === "host" ? "offline.test" : undefined } as unknown as Request;
    const res = { status: (code: number) => { status = code; return res; }, json: (value: unknown) => { resolve({ status, body: value }); return res; }, end: () => { resolve({ status, body: null }); return res; } } as unknown as Response;
    appApiRouter(req, res, error => reject(error ?? new Error("UNMATCHED_REST_ROUTE")));
  });
}
describe("V397 actual root routers and protected REST integration", () => {
  it("root keeps public/member/admin namespaces and mounts actual new procedures", () => {
    const procedures = appRouter._def.procedures;
    for (const path of ["mall.checkout", "mall.cart", "mallAdmin.cost", "mallAdmin.saveCost", "mallAdmin.promotions", "mallAdmin.savePromotion", "mallAdmin.previewBulk", "mallAdmin.bulkUpdate", "mallAdmin.updateItemProgress", "shipments.completionInfo", "shipments.confirmComplete", "admin.shipments.confirmComplete", "admin.invoices.retryMallSameKey", "admin.invoices.markMallNotSent"]) expect(procedures[path]).toBeDefined();
    expect(procedures["mall.cost"]).toBeUndefined(); expect(procedures["mall.saveCost"]).toBeUndefined();
  });
  it("private cost uses actual service and preserves nullable estimate", async () => {
    const result = await appRouter.createCaller(ctx()).mallAdmin.cost({ skuId: 3 });
    expect(result).toMatchObject({ revision: 0, productCostCny: null, estimate: { complete: false, total: null } });
    expect(writes).toEqual([]);
  });
  it("generic admin cannot bypass persisted cost grant", async () => {
    io.permissions.mockResolvedValue(["mall_products"]);
    await expect(appRouter.createCaller(ctx({ ...user, role: "admin" })).mallAdmin.cost({ skuId: 3 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(writes).toEqual([]);
  });
  it("anonymous cannot use actual cost/bulk/progress/confirm endpoints", async () => {
    const caller = appRouter.createCaller(ctx(null));
    await expect(caller.mallAdmin.cost({ skuId: 3 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller.shipments.confirmComplete({ shipmentId: 71, expectedRevision: 8, requestKey: "replay-request-001" })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
  it("actual bulk rejects future activity above proposed base BEFORE any write", async () => {
    promotions = [promotion];
    await expect(appRouter.createCaller(ctx()).mallAdmin.bulkUpdate({ requestKey: "bulk-request-001", reason: "調整原價", products: [{ productId: 2, expectedRevision: 5, sortOrder: 8 }], skus: [{ skuId: 3, productId: 2, expectedRevision: 4, expectedProductRevision: 5, warehousePrice: "90" }] })).rejects.toThrow();
    expect(writes).toEqual([]); expect(stock.warehousePrice).toBe("100.00");
  });
  it("actual bulk preview and write respect exact sale guard and return public-safe product", async () => {
    promotions = [promotion]; const input = { requestKey: "bulk-request-002", reason: "庫存增加", products: [], skus: [{ skuId: 3, productId: 2, expectedRevision: 4, expectedProductRevision: 5, warehousePrice: "95.00", stockDelta: 1 }] };
    expect(await appRouter.createCaller(ctx()).mallAdmin.previewBulk(input)).toMatchObject({ canApply: true });
    const result = await appRouter.createCaller(ctx()).mallAdmin.bulkUpdate(input); expect(result).toMatchObject({ success: true, atomic: true });
    expect(JSON.stringify(result)).not.toMatch(/productCostCny|exchangeRate|rateSource/);
  });
  it("real Drizzle bulk adapter locks promotions then validates future original-price proposal", async () => {
    let locked = false;
    const query = { from: (table: PgTable) => { expect(getTableName(table)).toBe("mall_promotions"); return query; }, where: (_condition: SQL) => query, orderBy: (..._order: SQL[]) => query, for: (mode: string) => { expect(mode).toBe("update"); locked = true; return query; }, then: <T = unknown, R = never>(resolve?: ((value: unknown) => T | PromiseLike<T>) | null, reject?: ((error: unknown) => R | PromiseLike<R>) | null) => Promise.resolve([{ ...promotion, startsAt: new Date(promotion.startsAt), endsAt: new Date(promotion.endsAt) }]).then(resolve, reject) };
    const tx = { select: () => query, insert: io.forbidden, update: io.forbidden, execute: io.forbidden } as unknown as Tx;
    await expect(mallProductAdminStore(tx).assertPromotionPrices([{ ...stock, warehousePrice: "90" }])).rejects.toThrow(); expect(locked).toBe(true);
  });
  it("true member/admin root confirmation replays first result without new writes", async () => {
    for (const caller of [appRouter.createCaller(ctx()).shipments, appRouter.createCaller(ctx()).admin.shipments]) {
      const result = await caller.confirmComplete({ shipmentId: 71, expectedRevision: 1, requestKey: "competing-request-001" });
      expect(result).toMatchObject({ replayed: true, status: "DELIVERED", completion: { completedBy: 9, completedByRole: "MEMBER", completedAt: at.toISOString(), deliveredAt: completed.deliveredAt!.toISOString(), revision: 9 } });
    }
  });
  it("real Express REST resolves Bearer and calls actual member service first-result replay", async () => {
    const response = await rest("POST", "/api/v1/shipments/71/confirm-complete", { expectedRevision: 1, requestKey: "rest-replay-001" });
    expect(response).toMatchObject({ status: 200, body: { error: null, data: { shipmentId: 71, replayed: true, completion: { completedByRole: "MEMBER", revision: 9 } } } });
    expect(await rest("GET", "/api/v1/shipments/71/completion")).toMatchObject({ status: 200, body: { data: { canComplete: false, ineligibleReason: "SHIPMENT_ALREADY_COMPLETED" } } });
  });
  it("REST rejects unknown token and client-supplied actor/time without touching transaction", async () => {
    io.tx.mockClear();
    expect(await rest("POST", "/api/v1/shipments/71/confirm-complete", { expectedRevision: 1, requestKey: "rest-replay-001" }, "bad-token")).toMatchObject({ status: 401 });
    expect(await rest("POST", "/api/v1/shipments/71/confirm-complete", { expectedRevision: 1, requestKey: "rest-replay-001", actor: 100 })).toMatchObject({ status: 400 });
    expect(io.tx).not.toHaveBeenCalled();
  });
  it("REST cross-member cannot see or complete another shipment", async () => {
    io.tx.mockImplementation(fn => fn(replayTx({ ...completed, userId: 20 })));
    expect(await rest("POST", "/api/v1/shipments/71/confirm-complete", { expectedRevision: 1, requestKey: "rest-replay-001" })).toMatchObject({ status: 404 });
  });
  it("REST revision conflicts preserve identifiable rejection instead of fake success", async () => {
    io.tx.mockImplementation(fn => fn(replayTx({ ...completed, completedAt: null, completedBy: null, completedByRole: null, completionRequestKey: null })));
    expect(await rest("POST", "/api/v1/shipments/71/confirm-complete", { expectedRevision: 1, requestKey: "rest-replay-001" })).toMatchObject({ status: 409, body: { data: null, error: { code: "REVISION_CONFLICT" } } });
  });
  it("missing transaction mock fails closed as unavailable, no DB/provider fallback", async () => {
    io.tx.mockImplementation(io.forbidden);
    expect(await rest("GET", "/api/v1/shipments/71/completion")).toMatchObject({ status: 500, body: { data: null, error: { code: "COMPLETION_UNAVAILABLE" } } });
  });
  it("actual item DTO uses server progress and keeps historical recipient null", () => {
    const item = { id: 1, orderId: 1, groupId: 1, productId: 2, skuId: 3, quantity: 1, deliveryMode: "WAREHOUSE", saleMode: "IN_STOCK", warehouseId: 6, leadTimeDays: null, batchKey: "", unitPrice: "100.00", lineTotal: "100.00", snapshot: { productName: "成交品項", skuCode: "SKU003", color: "白", size: "", style: "", imageUrl: null, warehousePrice: "100.00", directPrice: "120.00", unitPrice: "100.00", currency: "TWD", warehouse, recipient: null, invoice: { type: "PERSONAL", taxId: "", invoiceTitle: "", email: "member@example.test" } }, reservationReleasedAt: null, fulfilledAt: null, receivedBackAt: null, restockedAt: null, revision: 3, progressStatus: "WAREHOUSE_ARRIVED", orderedAt: at, makingAt: at, chinaInTransitAt: at, warehouseArrivedAt: at, directTwInTransitAt: null, deliveredTwAt: null, warehouseScannedAt: null, packageId: 10, trackingNumber: "SOURCE10", carrier: null, createdAt: at, updatedAt: at } satisfies MallOrderItem;
    expect(itemDTO(item)).toMatchObject({ revision: 3, snapshot: { recipient: null }, progress: { status: "WAREHOUSE_ARRIVED", warehouseScannedAt: null } });
    expect(itemDTO({ ...item, progressStatus: null }).progress).toBeNull();
  });
});

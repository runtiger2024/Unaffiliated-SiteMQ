import { beforeEach, describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import { getTableName, type SQL } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import type { Shipment, Payment, Package, ShipmentBox, ActivityLog, BankTransfer, User } from "../drizzle/schema";
import type { ShipmentTx } from "./services/shipmentCompletion";
import { pgTable } from "drizzle-orm/pg-core";
import { shipmentStatusEvents } from "../drizzle/schema";
import { cashWalletOperations } from "../drizzle/cashWalletSchema";
import { readShipmentCashFundingTx } from "./services/cashWalletFunding";
const io = vi.hoisted(() => ({
  getDb: vi.fn<() => Promise<never>>(() => Promise.reject(new Error("UNCONFIGURED_DB_MOCK"))),
  getUserPermissions: vi.fn<(id: number) => Promise<string[]>>(() => Promise.reject(new Error("UNCONFIGURED_PERMISSION_MOCK"))),
  withTransaction: vi.fn<(fn: (tx: ShipmentTx) => Promise<unknown>) => Promise<unknown>>(() => Promise.reject(new Error("UNCONFIGURED_TX_MOCK"))),
}));
vi.mock("./db", () => new Proxy(io, { get(target, key) { if (key in target) return Reflect.get(target, key); if (key === "then") return undefined; return () => { throw new Error(`UNCONFIGURED_DB_HELPER_${String(key)}`); }; } }));
vi.mock("./linePush", () => ({ sendLinePush: () => { throw new Error("UNCONFIGURED_LINE_MOCK"); }, writePushLog: () => { throw new Error("UNCONFIGURED_LINE_LOG_MOCK"); }, getSiteUrl: () => { throw new Error("UNCONFIGURED_SITE_MOCK"); } }));
vi.mock("./services/ecpay", () => ({ createPaymentOrder: () => { throw new Error("UNCONFIGURED_ECPAY_MOCK"); } }));
vi.mock("./services/newebpay", () => ({ createNewebpayOrder: () => { throw new Error("UNCONFIGURED_NEWEBPAY_MOCK"); } }));
vi.mock("./services/autoInvoice", () => ({ autoIssueShipmentInvoice: () => { throw new Error("UNCONFIGURED_INVOICE_MOCK"); } }));
vi.mock("./db/shipments", () => ({ getShipmentPackagesByShipmentIds: () => { throw new Error("UNCONFIGURED_PACKAGE_LIST_MOCK"); } }));
vi.mock("./_core/env", () => ({ ENV: {} }));
vi.mock("./_core/rateLimiter", () => ({ checkRateLimit: () => { throw new Error("UNCONFIGURED_RATE_MOCK"); }, getClientIp: () => { throw new Error("UNCONFIGURED_IP_MOCK"); } }));
import { confirmShipmentComplete, getShipmentCompletion, hasFullManualShipmentPayment, hasShipmentWarehouseEvidence } from "./services/shipmentCompletion";
import { assertShipmentPatchAllowed, updateShipmentLocked, buildShipmentTimeline } from "./services/shipmentLifecycle";
import { shipmentCompletionInputSchema } from "../shared/shipmentCompletion";
import { shipmentsRouter as memberRouter } from "./routers/shipments";
import { shipmentsRouter as staffRouter } from "./routers/admin/shipments";
import { router } from "./_core/trpc";
import type { TrpcContext } from "./_core/context";
const delivered = new Date("2026-11-16T10:00:00Z");
const at = new Date("2026-11-16T12:00:00Z");
const row: Shipment = { id: 71, shipmentNo: "LH20261116001", numberScheme: null, taipeiBusinessDate: null, dailySequence: null, recipientName: "測試會員", phone: "0900000000", shippingAddress: "台灣測試地址", idNumber: "TEST_ONLY", taxId: null, invoiceTitle: null, note: null, adminNote: null, additionalServices: null, deliveryLocationRate: null, deliveryLocationName: null, status: "DELIVERED", revision: 8, deliveredAt: delivered, completedAt: null, completedBy: null, completedByRole: null, completionRequestKey: null, totalCost: 100, totalWeight: 1, totalCbm: 1, totalCai: 1, packageCount: 1, trackingNumberTW: null, paymentProof: null, paymentProofUploadedAt: null, carrierType: "專車派送", carrierId: null, loadingDate: null, containerDate: null, feeAdjustNote: null, originalFee: null, returnReason: null, invoiceNumber: null, invoiceDate: null, invoiceRandomCode: null, invoiceStatus: null, productUrl: null, shipmentProductImages: null, paymentMethod: "TRANSFER", pointsUsed: "0", pointsDiscount: "0", paymentSurcharge: "0", breakdownJson: null, transactionId: null, appRequestKey: null, userId: 9, disclaimerAgreedAt: null, warehouseId: 2, sourceOrderId: null, sourceOrderItemId: null, createdAt: at, updatedAt: at };
const payment: Payment = { id: 31, merchantTradeNo: "TRANSFER-LH20261116001", userId: 9, relatedType: "shipment", relatedId: 71, amount: "100.00", paymentMethod: "transfer", status: "paid", ecpayTradeNo: null, paymentDate: at, expireDate: null, bankCode: null, vAccount: null, paymentNo: null, barcode1: null, barcode2: null, barcode3: null, refundAmount: null, ecpayResponse: null, newebpayTradeNo: null, newebpayResponse: null, sinopacPayToken: null, sinopacResponse: null, paymentGateway: null, frontendOrigin: null, errorMessage: null, createdAt: at, updatedAt: at };
const audit: ActivityLog = { id: 4, action: "UPDATE_PAYMENT_STATUS", targetId: "31", details: "status:paid", userId: 12, userEmail: "staff@example.test", createdAt: at };
const parcel: Package = { id: 17, trackingNumber: "UNIT-PARCEL-17", productName: "測試商品", quantity: 1, note: null, productUrl: null, modelNumber: null, spec: null, productImages: null, warehouseImages: null, warehouseThumbnails: null, status: "SHIPPED", arrivedBoxesJson: null, totalCalculatedFee: null, warehouseRemark: null, shelfLocation: null, claimProof: null, exceptionStatus: null, exceptionNote: null, billingCategory: null, claimReviewStatus: null, userId: 9, shipmentId: 71, warehouseId: 2, sourceOrderId: null, sourceOrderItemId: null, createdAt: at, updatedAt: at };
const box: ShipmentBox = { id: 1, shipmentId: 71, packageId: 17, sourceBoxNumber: 1, displaySequence: 1, shipmentBoxNo: "LH20261116001-01", length: 10, width: 10, height: 10, weight: 1, cbm: 1, type: "general", remark: null, createdAt: at };
const input = { shipmentId: 71, expectedRevision: 8, requestKey: "complete-request-001" };
const actor = { id: 9, role: "MEMBER" as const };
type Write = { table: string; data: Record<string, unknown> };
class Memory {
  current = { ...row };
  paid = [payment]; proofs: import("./services/paymentProofHistory").ProofEvent[] = []; audits = [audit]; parcels = [parcel]; boxes = [box]; transfers: BankTransfer[] = [];
  writes: Write[] = []; locks: string[] = []; queries: Array<{ sql: string; params: unknown[] }> = [];
  failTable: string | null = null; casFail = false; lineUserId: string | null = "unit-line-recipient";
  tail: Promise<void> = Promise.resolve();
  select = (_fields?: unknown) => {
    let table = "";
    let sourceTable: PgTable | undefined;
    const result = () => {
      switch (table) {
        case "shipments": return [this.current];
        case "payments": return this.paid;
        case "payment_proof_events": return this.proofs;
        case "bank_transfers": return this.transfers;
        case "activity_logs": return this.audits;
        case "packages": return this.parcels;
        case "shipment_boxes": return this.boxes;
        case "warehouses": return [{ id: 2, isActive: true }];
        case "system_settings": return [];
        case "users": return [{ lineUserId: this.lineUserId }];
        // The legacy fixture has no cash operations; this is a real empty table,
        // not a fallback for unknown tables or a stubbed funding callback.
        case "cash_wallet_operations":
          if (sourceTable !== cashWalletOperations) throw new Error(`UNCONFIGURED_SELECT_${table}`);
          return [];
        case "shipment_status_events":
          if (sourceTable !== shipmentStatusEvents) throw new Error(`UNCONFIGURED_SELECT_${table}`);
          // Project the original same-tx write journal, including rollback state.
          return this.writes.filter(w => w.table === table).map(w => ({ id: 501, reason: null, ...w.data }));
        default: throw new Error(`UNCONFIGURED_SELECT_${table}`);
      }
    };
    const query = { from: (t: PgTable) => { table = getTableName(t); sourceTable = t; return query; }, where: (_s: SQL) => { this.queries.push(new PgDialect().sqlToQuery(_s)); return query; }, orderBy: (..._s: unknown[]) => query, limit: (_n: number) => query, for: (mode: string) => { this.locks.push(`${table}:${mode}`); return query; }, then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) => Promise.resolve().then(result).then(resolve, reject) };
    return query;
  };
  update = (t: PgTable) => {
    if (getTableName(t) !== "shipments") throw new Error("UNCONFIGURED_UPDATE_TABLE");
    return { set: (data: Partial<Shipment>) => ({ where: (_s: SQL) => ({ returning: async () => {
      if (this.casFail) return [];
      this.current = { ...this.current, ...data }; this.writes.push({ table: "shipments", data }); return [this.current];
    } }) }) };
  };
  insert = (t: PgTable) => ({ values: (data: Record<string, unknown>) => {
    const table = getTableName(t);
    if (!["shipment_status_events", "notifications", "notification_outbox"].includes(table)) throw new Error(`UNCONFIGURED_INSERT_${table}`);
    const run = () => { if (this.failTable === table) throw new Error(`MOCK_WRITE_FAILED_${table}`); this.writes.push({ table, data }); };
    return { returning: async (_fields: unknown) => { run(); return [{ id: 501 }]; }, then: (resolve: (value: void) => unknown, reject?: (reason: unknown) => unknown) => Promise.resolve().then(run).then(resolve, reject) };
  } });
  execute = async (raw: SQL) => {
    const q = new PgDialect().sqlToQuery(raw);
    if (q.sql.includes("pg_advisory_xact_lock")) return { rows: [] };
    if (q.sql.includes("FROM shipment_status_events") && q.params[0] === 71 && q.params[1] === "referral_reward_origin_v1") return { rows: [] };
    throw Error(`UNCONFIGURED_SQL_${q.sql}`);
  };
  tx(): ShipmentTx { return { select: this.select, update: this.update, insert: this.insert, execute: this.execute } as unknown as ShipmentTx; }
  async transact(fn: (tx: ShipmentTx) => Promise<unknown>): Promise<unknown> {
    const prev = this.tail; let release: () => void = () => { throw new Error("MISSING_LOCK_RELEASE"); };
    this.tail = new Promise<void>(r => { release = r; }); await prev;
    const before = { ...this.current }; const writes = this.writes.length;
    try { return await fn(this.tx()); } catch (e) { this.current = before; this.writes.splice(writes); throw e; } finally { release(); }
  }
}
let mem: Memory;
beforeEach(() => { vi.clearAllMocks(); mem = new Memory(); io.withTransaction.mockImplementation(fn => mem.transact(fn)); io.getUserPermissions.mockReset(); io.getUserPermissions.mockRejectedValue(new Error("UNCONFIGURED_PERMISSION_MOCK")); });
describe("10 closure OFF, original V397 actual shipment completion service", () => {
  it("first actor/time and DELIVERED time persist; event notification outbox are same transaction", async () => {
    const result = await confirmShipmentComplete(input, actor);
    expect(result).toMatchObject({ shipmentId: 71, status: "DELIVERED", replayed: false, completion: { completedBy: 9, completedByRole: "MEMBER", revision: 9, deliveredAt: delivered.toISOString(), canComplete: false } });
    expect(mem.current.deliveredAt).toEqual(delivered);
    expect(mem.writes.map(w => w.table)).toEqual(["shipments", "shipment_status_events", "notifications", "notification_outbox"]);
    expect(mem.writes[1].data).toMatchObject({ action: "CONFIRM_COMPLETE", status: "DELIVERED", shipmentRevision: 9 });
    expect(mem.locks).toContain("shipments:update"); expect(io.getDb).not.toHaveBeenCalled();
  });
  it("same request with stale revision and another actor/key returns first result only", async () => {
    const first = await confirmShipmentComplete(input, actor);
    io.getUserPermissions.mockResolvedValue(["shipments"]);
    const replay = await confirmShipmentComplete({ ...input, requestKey: "another-request-001" }, { id: 12, role: "STAFF" });
    expect(replay.completion).toEqual(first.completion); expect(replay.replayed).toBe(true); expect(mem.writes).toHaveLength(4);
    expect((await confirmShipmentComplete(input, actor)).replayed).toBe(true);
  });
  it("serialized competing member/staff confirmations commit one result (mock concurrency, not PG)", async () => {
    io.getUserPermissions.mockResolvedValue(["shipments"]);
    const results = await Promise.all([confirmShipmentComplete(input, actor), confirmShipmentComplete({ ...input, requestKey: "staff-request-001" }, { id: 12, role: "STAFF" })]);
    expect(results.map(r => r.replayed).sort()).toEqual([false, true]); expect(mem.writes).toHaveLength(4);
    expect(results[0].completion).toEqual(results[1].completion);
  });
  it("CAS conflict and stale revision write nothing", async () => { mem.casFail = true; await expect(confirmShipmentComplete(input, actor)).rejects.toMatchObject({ code: "CONFLICT" }); expect(mem.writes).toHaveLength(0); mem.casFail = false; await expect(confirmShipmentComplete({ ...input, expectedRevision: 7 }, actor)).rejects.toThrow("REVISION_CONFLICT"); });
  it.each(["shipment_status_events", "notifications", "notification_outbox"])("%s failure rolls back completion", async table => { mem.failTable = table; await expect(confirmShipmentComplete(input, actor)).rejects.toThrow("MOCK_WRITE_FAILED"); expect(mem.current.completedAt).toBeNull(); expect(mem.current.revision).toBe(8); expect(mem.writes).toHaveLength(0); });
  it("no bound LINE creates only one in-app notification", async () => { mem.lineUserId = null; await confirmShipmentComplete(input, actor); expect(mem.writes).toHaveLength(3); });
  it("non-owner even after completion cannot observe replay", async () => { await confirmShipmentComplete(input, actor); await expect(confirmShipmentComplete(input, { id: 88, role: "MEMBER" })).rejects.toMatchObject({ code: "NOT_FOUND" }); });
  it("staff missing grant or mock fails closed; explicit super_admin allowed", async () => { await expect(confirmShipmentComplete(input, { id: 12, role: "STAFF" })).rejects.toThrow("UNCONFIGURED_PERMISSION_MOCK"); io.getUserPermissions.mockResolvedValue(["packages"]); await expect(confirmShipmentComplete(input, { id: 12, role: "STAFF" })).rejects.toMatchObject({ code: "FORBIDDEN" }); io.getUserPermissions.mockResolvedValue(["super_admin"]); expect((await confirmShipmentComplete(input, { id: 12, role: "STAFF" })).completion.completedByRole).toBe("STAFF"); });
  it("transaction absent never falls back to DB", async () => { io.withTransaction.mockRejectedValueOnce(new Error("UNCONFIGURED_TX_MOCK")); await expect(confirmShipmentComplete(input, actor)).rejects.toThrow("UNCONFIGURED_TX_MOCK"); expect(io.getDb).not.toHaveBeenCalled(); });
  it.each(["PENDING_PAYMENT", "AWAITING_REVIEW", "PROCESSING", "SHIPPED"])("%s not eligible", async status => { mem.current.status = status; await expect(confirmShipmentComplete(input, actor)).rejects.toThrow("DELIVERY_EVIDENCE_REQUIRED"); expect(mem.writes).toHaveLength(0); });
  it("historical DELIVERED without deliveredAt remains unknown", async () => { mem.current.deliveredAt = null; const view = await getShipmentCompletion({ shipmentId: 71 }, actor); expect(view).toMatchObject({ deliveredAt: null, canComplete: false, ineligibleReason: "DELIVERY_EVIDENCE_REQUIRED" }); expect(mem.writes).toHaveLength(0); });
  it("self pickup or unknown carrier cannot confirm", async () => { mem.current.carrierType = "自提"; await expect(confirmShipmentComplete(input, actor)).rejects.toThrow("TAIWAN_LAST_MILE_REQUIRED"); });
  it("paid/proof without manual evidence explicitly ineligible", async () => { mem.audits = []; mem.current.paymentProof = "https://example.test/proof.jpg"; await expect(confirmShipmentComplete(input, actor)).rejects.toThrow("PAYMENT_EVIDENCE_REQUIRED"); expect((await getShipmentCompletion({ shipmentId: 71 }, actor)).canComplete).toBe(false); });
  it("new original APPROVED manual proof allows true completion without historical audit fallback, queries remain shipment-scoped", async () => {
    mem.audits = [];
    mem.proofs = [{id:61,shipmentId:71,mallPaymentId:null,bankTransferId:null,eventType:"APPROVED",proofUrl:null,originalSubmittedAt:null,actorUserId:12,operationKey:"manual-approval-001",requestHash:"a".repeat(64),reasonCode:null,customerReason:null,createdAt:at}];
    const result = await confirmShipmentComplete(input, actor);
    expect(result.replayed).toBe(false);expect(mem.writes.map(w=>w.table)).toEqual(["shipments","shipment_status_events","notifications","notification_outbox"]);
    expect(mem.queries.find(q=>q.sql.includes('"payment_proof_events"'))).toMatchObject({params:[71]});
    expect(io.withTransaction).toHaveBeenCalledTimes(1);expect(io.getDb).not.toHaveBeenCalled();
  });
  it.each(["missing","bad-hash","wrong-shipment","null-actor","unpaid","refund","late","duplicate-payment"])("original proof %s cannot bypass manual evidence or award completion", async kind => {
    mem.audits=[];
    mem.proofs=[{id:61,shipmentId:71,mallPaymentId:null,bankTransferId:null,eventType:"APPROVED",proofUrl:null,originalSubmittedAt:null,actorUserId:12,operationKey:"manual-approval-001",requestHash:"a".repeat(64),reasonCode:null,customerReason:null,createdAt:at}];
    if(kind==="missing")mem.proofs=[];if(kind==="bad-hash")mem.proofs[0].requestHash="bad";if(kind==="wrong-shipment")mem.proofs[0].shipmentId=72;if(kind==="null-actor")mem.proofs[0].actorUserId=null;
    if(kind==="unpaid")mem.paid=[{...payment,status:"pending"}];if(kind==="refund")mem.paid=[{...payment,refundAmount:"1.00"}];if(kind==="late")mem.proofs[0].createdAt=new Date(at.getTime()+1000);if(kind==="duplicate-payment")mem.paid=[payment,{...payment,id:32}];
    await expect(confirmShipmentComplete(input,actor)).rejects.toThrow("PAYMENT_EVIDENCE_REQUIRED");expect(mem.writes).toEqual([]);expect(mem.current.completedAt).toBeNull();expect(io.getDb).not.toHaveBeenCalled();
  });
  it("source/warehouse/box measurement mismatch ineligible", async () => { mem.parcels = [{ ...parcel, warehouseId: 3 }]; await expect(confirmShipmentComplete(input, actor)).rejects.toThrow("SOURCE_EVIDENCE_REQUIRED"); mem.parcels = [parcel]; mem.boxes = [{ ...box, weight: null }]; await expect(confirmShipmentComplete(input, actor)).rejects.toThrow("SOURCE_EVIDENCE_REQUIRED"); });
  it("missing mall source parent fail closed, no fake tracking bypass", async () => { mem.parcels = [{ ...parcel, sourceOrderId: 101, sourceOrderItemId: 102 }]; await expect(confirmShipmentComplete(input, actor)).rejects.toThrow("UNCONFIGURED_SELECT_mall_orders"); expect(mem.writes).toHaveLength(0); });
  it("strict input rejects actor/date/status overrides", () => { expect(shipmentCompletionInputSchema.safeParse({ ...input, completedAt: at.toISOString(), actor: 12 }).success).toBe(false); expect(shipmentCompletionInputSchema.safeParse({ ...input, requestKey: "bad/key" }).success).toBe(false); });
});
describe("manual payment evidence exact cents", () => {
  it("full evidence sums exact cents without floating addition", () => { expect(hasFullManualShipmentPayment(row, [payment], [], [audit])).toBe(true); expect(hasFullManualShipmentPayment({ ...row, totalCost: 0.3 }, [{ ...payment, amount: "0.10" }, { ...payment, id: 32, amount: "0.20" }], [], [audit, { ...audit, targetId: "32" }])).toBe(true); });
  it("reviewed bank transfer requires first reviewer/time/exact amount and paid payment", () => {
    const transfer: BankTransfer = { id: 1, userId: 9, paymentId: 31, amount: "100.00", bankName: null, accountLast5: null, transferDate: null, receiptImageUrl: null, status: "approved", reviewedBy: 12, reviewedAt: at, rejectReason: null, note: null, createdAt: at, updatedAt: at };
    expect(hasFullManualShipmentPayment(row, [payment], [transfer], [])).toBe(true);
    for (const t of [{ ...transfer, reviewedBy: null }, { ...transfer, reviewedAt: null }, { ...transfer, amount: "99.99" }]) expect(hasFullManualShipmentPayment(row, [payment], [t], [])).toBe(false);
  });
  it.each(["99.99", "100.01", "0.00", "1e2"])("amount %s cannot replace exact full approval", amount => { expect(hasFullManualShipmentPayment(row, [{ ...payment, amount }], [], [audit])).toBe(false); });
  it("provider paid/rejected/refunded or foreign owner no approval", () => { for (const p of [{ ...payment, paymentMethod: "atm" as const }, { ...payment, status: "refunded" as const }, { ...payment, refundAmount: "1.00" }, { ...payment, userId: 88 }]) expect(hasFullManualShipmentPayment(row, [p], [], [audit])).toBe(false); });
  it("source binding and frozen boxes required", () => { expect(hasShipmentWarehouseEvidence(row, [parcel], [box])).toBe(true); expect(hasShipmentWarehouseEvidence(row, [parcel], [])).toBe(false); expect(hasShipmentWarehouseEvidence({ ...row, warehouseId: null }, [parcel], [box])).toBe(false); });
});
describe("actual legacy writer lock/CAS/completion protection", () => {
  it("status notification failure rolls back status/revision/delivered time and event", async () => { mem.current = { ...row, status: "SHIPPED", deliveredAt: null }; mem.failTable = "notifications"; await expect(mem.transact(tx => updateShipmentLocked(tx, 71, { status: "DELIVERED" }))).rejects.toThrow("MOCK_WRITE_FAILED"); expect(mem.current.status).toBe("SHIPPED"); expect(mem.current.revision).toBe(8); expect(mem.current.deliveredAt).toBeNull(); expect(mem.writes).toHaveLength(0); });
  it("SHIPPED→DELIVERED records real time once, increments revision, and writes same-tx event/notification", async () => { mem.current = { ...row, status: "SHIPPED", deliveredAt: null }; const result = await updateShipmentLocked(mem.tx(), 71, { status: "DELIVERED" }, { expectedRevision: 8, actorUserId: 12 }); expect(result.statusChanged).toBe(true); expect(mem.current.deliveredAt).toBeInstanceOf(Date); expect(mem.current.revision).toBe(9); const time = mem.current.deliveredAt; await updateShipmentLocked(mem.tx(), 71, { status: "DELIVERED" }); expect(mem.current.deliveredAt).toEqual(time); expect(mem.writes).toHaveLength(4); });
  it("existing deliveredAt never overwritten by later legitimate status write", async () => { mem.current.status = "SHIPPED"; await updateShipmentLocked(mem.tx(), 71, { status: "DELIVERED" }); expect(mem.current.deliveredAt).toEqual(delivered); });
  it("completed status/fee/payment/source cannot be changed, first fields cannot be patched", async () => { await confirmShipmentComplete(input, actor); for (const patch of [{ status: "DELIVERED" }, { status: "RETURNED" }, { totalCost: 1 }, { warehouseId: 3 }, { paymentProof: "other" }]) await expect(updateShipmentLocked(mem.tx(), 71, patch)).rejects.toThrow("SHIPMENT_ALREADY_COMPLETED"); expect(() => assertShipmentPatchAllowed(row, { revision: 99 })).toThrow("IMMUTABLE"); expect(() => assertShipmentPatchAllowed(row, { completedAt: at })).toThrow("IMMUTABLE"); expect(mem.writes).toHaveLength(4); });
  it("stale status snapshot and CAS race fail with no side effects", async () => { await expect(updateShipmentLocked(mem.tx(), 71, { adminNote: "test" }, { expectedRevision: 7 })).rejects.toThrow("REVISION_CONFLICT"); mem.casFail = true; await expect(updateShipmentLocked(mem.tx(), 71, { adminNote: "test" })).rejects.toThrow("REVISION_CONFLICT"); expect(mem.writes).toHaveLength(0); });
  it("invalid lifecycle skip is rejected and established verified payment flow remains compatible", () => { expect(() => assertShipmentPatchAllowed({ ...row, status: "PENDING_PAYMENT" }, { status: "DELIVERED" })).toThrow("TRANSITION_INVALID"); expect(() => assertShipmentPatchAllowed({ ...row, status: "PENDING_PAYMENT" }, { status: "PENDING", paymentProof: "MANUAL:staff@example.test" })).not.toThrow(); });
});

const user: User = { id: 9, openId: "unit-member", piggyId: null, email: "member@example.test", passwordHash: null, name: "測試會員", avatar: null, phone: null, defaultAddress: null, defaultTaxId: null, defaultInvoiceTitle: null, permissions: null, isActive: true, loginMethod: null, role: "user", level: "NORMAL", memberNo: "RP009", referralCode: null, referrerId: null, lineUserId: null, lineDisplayName: null, linePictureUrl: null, lineLinkedAt: null, emailVerified: false, emailVerifyToken: null, emailVerifyExpiry: null, passwordResetToken: null, passwordResetExpiry: null, notificationPrefs: null, createdAt: at, updatedAt: at, lastSignedIn: at };
const ctx = (u: User | null): TrpcContext => ({ user: u, req: { headers: {} } as TrpcContext["req"], res: {} as TrpcContext["res"] });
const routes = router({ shipments: memberRouter, admin: router({ shipments: staffRouter }) });
describe("actual dedicated tRPC member/admin completion procedures", () => {
  it("login required and actor supplied by authenticated member only", async () => {
    await expect(routes.createCaller(ctx(null)).shipments.confirmComplete(input)).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    const r = await routes.createCaller(ctx(user)).shipments.confirmComplete(input); expect(r.completion.completedBy).toBe(9);
  });
  it("staff procedure grants shipments but not packages; role admin does not bypass service grant", async () => {
    const staff = { ...user, id: 12 }; io.getUserPermissions.mockResolvedValue(["packages"]);
    await expect(routes.createCaller(ctx(staff)).admin.shipments.confirmComplete(input)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(routes.createCaller(ctx({ ...staff, role: "admin" })).admin.shipments.confirmComplete(input)).rejects.toMatchObject({ code: "FORBIDDEN" });
    io.getUserPermissions.mockResolvedValue(["shipments"]);
    const r = await routes.createCaller(ctx(staff)).admin.shipments.confirmComplete(input); expect(r.completion.completedBy).toBe(12);
  });
  it("actual completionInfo reports payment evidence missing to UI", async () => { mem.paid = []; const v = await routes.createCaller(ctx(user)).shipments.completionInfo({ shipmentId: 71 }); expect(v).toMatchObject({ revision: 8, canComplete: false, ineligibleReason: "PAYMENT_EVIDENCE_REQUIRED" }); });
  it("completion event does not overwrite true delivery timestamp in timeline", () => { const t = buildShipmentTimeline("DELIVERED", null, [{ status: "DELIVERED", createdAt: delivered, action: "STATUS_CHANGE" }, { status: "DELIVERED", createdAt: at, action: "CONFIRM_COMPLETE" }]); expect(t.find(x => x.key === "DELIVERED")?.occurredAt).toEqual(delivered); });
});

describe("legacy NONE cash fixture reads real tables only, never cash writes", () => {
  it("actual funding reader sees empty cash table and original persisted completion event", async () => {
    expect(await readShipmentCashFundingTx(mem.tx(), mem.current, mem.paid)).toEqual({ kind: "NONE", feeCents: "10000", transferCents: "10000" });
    expect(mem.queries.find(q => q.sql.includes('"cash_wallet_operations"'))).toMatchObject({ params: [71, "SHIPMENT_APPLY", "SHIPMENT_RELEASE"] });
    expect(mem.queries.find(q => q.sql.includes('"shipment_status_events"'))).toMatchObject({ params: [71] });
    expect(mem.writes).toEqual([]);
    await confirmShipmentComplete(input, actor);
    const writes = structuredClone(mem.writes);
    expect(await mem.select().from(shipmentStatusEvents)).toEqual([{ id: 501, reason: null, ...mem.writes[1].data }]);
    expect(await readShipmentCashFundingTx(mem.tx(), mem.current, mem.paid)).toMatchObject({ kind: "NONE" });
    expect(mem.writes).toEqual(writes);
    expect(mem.writes.some(w => w.table === "cash_wallet_operations")).toBe(false);
  });
  it("unknown and same-name substitute tables still throw; insert/update cash remain refused", async () => {
    for (const name of ["legacy_unconfigured_table", "cash_wallet_operations", "shipment_status_events"]) {
      await expect(Promise.resolve(mem.select().from(pgTable(name, {})))).rejects.toThrow(`UNCONFIGURED_SELECT_${name}`);
    }
    expect(() => mem.insert(cashWalletOperations).values({})).toThrow("UNCONFIGURED_INSERT_cash_wallet_operations");
    expect(() => mem.update(cashWalletOperations)).toThrow("UNCONFIGURED_UPDATE_TABLE");
    expect(mem.writes).toEqual([]);
  });
  it("status events are not discarded: malformed cash event cannot degrade to NONE", async () => {
    mem.writes.push({ table: "shipment_status_events", data: { shipmentId: 71, userId: 9, status: "DELIVERED", source: "cash_wallet", action: "CASH_APPLIED", createdAt: at, metadata: {} } });
    const writes = structuredClone(mem.writes);
    await expect(readShipmentCashFundingTx(mem.tx(), mem.current, mem.paid)).rejects.toThrow("CASH_FUNDING_EVIDENCE_INVALID");
    expect(mem.writes).toEqual(writes);
  });
});

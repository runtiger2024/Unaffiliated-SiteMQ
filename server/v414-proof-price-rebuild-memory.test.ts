import { beforeEach, describe, expect, it, vi } from "vitest";
import { getTableName } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import type { ShipmentTx } from "./services/shipmentCompletion";
import type { Shipment, Payment } from "../drizzle/schema";
const active = vi.hoisted(() => ({ db: null as any, upload: vi.fn() }));
vi.mock("./db", () => ({ getDb: async () => active.db, withTransaction: async (fn: any) => active.db.transaction(fn), getUserPermissions: async () => ["shipments"] }));
vi.mock("./services/mallCore", async importOriginal => ({ ...await importOriginal<any>(), assertUploadUrls: active.upload }));
import { adjustShipmentPriceLocked, assertPriceSurvivesReal } from "./services/v414ShipmentPriceAdjustment";
import { shipmentProofEligibility, exactShipmentAmount } from "./services/v414ProofEligibility";
import { writeShipmentProof, shipmentProofReview } from "./services/shipmentPaymentProof";
const at = new Date("2026-11-20T00:00:00Z");
const shipment = (): any => ({ id: 5001, shipmentNo: "SYNTHETIC-V414", userId: 5002, revision: 1, status: "PENDING_PAYMENT", totalCost: 400, paymentMethod: "TRANSFER", originalFee: null, feeAdjustNote: null, breakdownJson: { quoteNo: "FROZEN-SYNTHETIC", finalTotal: 400 }, paymentProof: null, paymentProofUploadedAt: null, invoiceNumber: null, invoiceStatus: null, invoiceDate: null, completedAt: null, deliveredAt: null, loadingDate: null, containerDate: null, transactionId: null, createdAt: at, updatedAt: at });
const payment = (): any => ({ id: 5003, relatedType: "shipment", relatedId: 5001, userId: 5002, merchantTradeNo: "TRANSFER-SYNTHETIC-V414", amount: "400.00", paymentMethod: "transfer", paymentGateway: "ecpay", status: "pending", paymentDate: null, refundAmount: null, createdAt: at, updatedAt: at });
/** Synthetic table adapter. It executes actual helper + lifecycle + proof writers,
 * models transaction rollback, but does NOT claim PostgreSQL isolation/driver QA. */
class Memory {
  rows: Record<string, any[]> = { shipments: [shipment()], payments: [payment()], invoices: [], bank_transfers: [], shipment_status_events: [], payment_proof_events: [], activity_logs: [], notifications: [], notification_outbox: [], users: [{ id: 5002, lineUserId: "SYNTHETIC-LINE" }] };
  locks: string[] = []; writes: string[] = []; fail = ""; commits = 0; rollbacks = 0; casFail = false;
  select(_projection?: unknown) {
    const self = this; let name = "", where: any;
    const run = () => {
      let rows = self.rows[name] ?? [];
      if (name === "shipment_status_events" && where) {
        const query = new PgDialect().sqlToQuery(where);
        if (query.params.includes("SEA_FINANCIAL_INTENT")) rows = rows.filter(r => r.action === "SEA_FINANCIAL_INTENT" || r.dedupeKey?.startsWith("sea_fin_"));
      }
      return structuredClone(rows);
    };
    const q: any = { from(table: any) { name = getTableName(table); return q; }, where(condition: any) { where = condition; return q; }, orderBy() { return q; }, limit() { return q; }, for() { self.locks.push(name); return q; }, then(resolve: any, reject: any) { return Promise.resolve().then(run).then(resolve, reject); } };
    return q;
  }
  mutation(name: string, run: () => any[]) {
    let result: any[] | undefined;
    const execute = () => {
      if (result) return structuredClone(result);
      if (this.fail === name) throw new Error(`LATE_FAILURE:${name}`);
      this.writes.push(name); result = run(); return structuredClone(result);
    };
    return { returning: () => Promise.resolve().then(execute), then: (resolve: any, reject: any) => Promise.resolve().then(execute).then(resolve, reject) };
  }
  update(table: any) { const name = getTableName(table); return { set: (patch: any) => ({ where: (_condition: any) => this.mutation(name, () => { if (this.casFail && name === "shipments") return []; const rows = this.rows[name]; rows.forEach(row => Object.assign(row, structuredClone(patch))); return rows; }) }) }; }
  insert(table: any) { const name = getTableName(table); return { values: (values: any) => this.mutation(name, () => { const row = { id: this.rows[name].length + 1, createdAt: at, ...structuredClone(values) }; this.rows[name].push(row); return [row]; }) }; }
  async transaction<T>(fn: (tx: ShipmentTx) => Promise<T>): Promise<T> { const snapshot = structuredClone(this.rows); try { const result = await fn(this as unknown as ShipmentTx); this.commits++; return result; } catch (e) { this.rows = snapshot; this.rollbacks++; throw e; } }
}
let memory: Memory;
const options = { actorUserId: 5090, expectedRevision: 1, expectedStatus: "PENDING_PAYMENT", source: "admin_update" };
const change = (patch: any = {}, opts: any = {}) => memory.transaction(tx => adjustShipmentPriceLocked(tx, 5001, { totalCost: 320, feeAdjustNote: "客服人工調價合成原因", ...patch }, { ...options, ...opts }));
const submit = (patch: any = {}) => writeShipmentProof({ id: 5001, proofUrl: "https://res.cloudinary.com/synthetic/image/upload/proof.jpg", submissionKey: "synthetic_submit_v414", expectedRevision: memory.rows.shipments[0].revision, expectedProofEventId: null, ...patch }, { role: "MEMBER", id: 5002 }, "SUBMITTED");
beforeEach(() => { memory = new Memory(); active.db = memory; active.upload.mockReset().mockResolvedValue(undefined); });
describe("V414 actual price helper and lifecycle memory boundary", () => {
  it("synchronizes exact existing payment, freezes quote, persists audit/history/site+LINE outbox", async () => {
    const frozen = structuredClone(memory.rows.shipments[0].breakdownJson); const originalPayment = structuredClone(memory.rows.payments[0]);
    const result = await change();
    expect(result.after).toMatchObject({ totalCost: 320, originalFee: 400, revision: 2, status: "PENDING_PAYMENT", feeAdjustNote: "客服人工調價合成原因" });
    expect(memory.rows.shipments[0].breakdownJson).toEqual(frozen);
    expect(memory.rows.payments[0]).toMatchObject({ ...originalPayment, amount: "320.00", updatedAt: expect.any(Date) });
    expect(memory.rows.activity_logs).toHaveLength(1); expect(memory.rows.activity_logs[0].action).toBe("ADJUST_SHIPMENT_FEE");
    expect(memory.rows.shipment_status_events[0]).toMatchObject({ action: "FEE_ADJUSTED", shipmentRevision: 2, actorUserId: 5090 });
    expect(memory.rows.notifications).toHaveLength(1); expect(memory.rows.notification_outbox[0]).toMatchObject({ event: "fee_adjusted", lineUserId: "SYNTHETIC-LINE" });
    expect(memory.rows.payment_proof_events).toEqual([]); expect(memory.locks.slice(0, 5)).toEqual(["shipments", "payments", "invoices", "bank_transfers", "shipment_status_events"]);
  });
  it("subsequent price keeps frozen originalFee including legitimate zero", async () => { memory.rows.shipments[0].originalFee = 0; await change(); await change({ totalCost: 300 }, { expectedRevision: 2 }); expect(memory.rows.shipments[0].originalFee).toBe(0); expect(memory.rows.activity_logs).toHaveLength(2); expect(memory.rows.payments[0].id).toBe(5003); });
  it("legitimate price adjustment preserves prior submitted/rejected history and never rewrites screenshot", async () => { memory.rows.payment_proof_events = [{ id: 20, eventType: "SUBMITTED", proofUrl: "https://synthetic.invalid/original-proof.jpg" }, { id: 21, eventType: "REJECTED", customerReason: "合成退回原因" }]; const history = structuredClone(memory.rows.payment_proof_events); await change(); expect(memory.rows.payment_proof_events).toEqual(history); expect(memory.rows.shipments[0].paymentProof).toBeNull(); expect(memory.rows.activity_logs).toHaveLength(1); });
  it("no payment manufactures no row; exact existing mismatch never silently repaired", async () => { memory.rows.payments = []; await change(); expect(memory.rows.payments).toEqual([]); memory = new Memory(); active.db = memory; memory.rows.payments[0].amount = "401.00"; await expect(change()).rejects.toThrow(); expect(memory.writes).toEqual([]); });
  it.each(["shipments", "payments", "shipment_status_events", "activity_logs", "notifications", "notification_outbox"])("late %s failure rolls every monetary/audit/outbox change back", async table => { const before = structuredClone(memory.rows); memory.fail = table; await expect(change()).rejects.toThrow("LATE_FAILURE"); expect(memory.rows).toEqual(before); expect(memory.rollbacks).toBe(1); expect(memory.commits).toBe(0); });
  it("CAS failure rolls back", async () => { memory.casFail = true; const before = structuredClone(memory.rows); await expect(change()).rejects.toThrow(); expect(memory.rows).toEqual(before); });
  it.each(["PENDING", "AWAITING_REVIEW", "PROCESSING", "SHIPPED", "DELIVERED", "CANCELLED", "RETURNED"])("financial/logistics state %s rejects zero writes", async status => { memory.rows.shipments[0].status = status; await expect(change({}, { expectedStatus: status })).rejects.toThrow(); expect(memory.writes).toEqual([]); });
  it.each(["completedAt", "deliveredAt", "invoiceDate", "loadingDate", "containerDate", "paymentProofUploadedAt"])("%s evidence rejects", async key => { memory.rows.shipments[0][key] = at; await expect(change()).rejects.toThrow(); expect(memory.writes).toEqual([]); });
  it.each(["paymentSurcharge", "pointsUsed", "pointsDiscount"])("%s nonzero financial adjustment rejects rather than recalculates", async key => { memory.rows.shipments[0][key] = "1.00"; await expect(change()).rejects.toThrow(); expect(memory.writes).toEqual([]); });
  it.each([{ status: "paid", paymentDate: at }, { status: "refunded", refundAmount: "1.00" }, { paymentDate: at }, { refundAmount: "0.00" }, { userId: 5004 }, { paymentMethod: "credit_card" }, { ecpayTradeNo: "SYNTHETIC" }, { sinopacResponse: {} }, { paymentNo: "SYNTHETIC" }])("payment contradiction %j rejects", async patch => { Object.assign(memory.rows.payments[0], patch); await expect(change()).rejects.toThrow(); expect(memory.writes).toEqual([]); });
  it.each(["UNKNOWN", "DISPATCHING", "RESERVED", "PAID", "ISSUED", "malformed"])("external intent %s rejects untouched", async state => { memory.rows.shipment_status_events = [{ id: 1, action: "SEA_FINANCIAL_INTENT", metadata: { state }, dedupeKey: "sea_fin_payment_5003" }]; const before = structuredClone(memory.rows); await expect(change()).rejects.toThrow(); expect(memory.rows).toEqual(before); });
  it.each(["", "   "])("required reason %j rejects", async feeAdjustNote => { await expect(change({ feeAdjustNote })).rejects.toThrow(); expect(memory.writes).toEqual([]); });
  it("stale revision, unauthorized actor, financial duplicate, transfer/invoice and APPROVED history reject", async () => {
    await expect(change({}, { expectedRevision: 0 })).rejects.toThrow(); await expect(change({}, { actorUserId: 0 })).rejects.toThrow();
    for (const table of ["payments", "invoices", "bank_transfers", "payment_proof_events"]) {
      memory = new Memory(); active.db = memory;
      memory.rows[table].push(table === "payments" ? payment() : table === "payment_proof_events" ? { eventType: "APPROVED" } : { id: 1, paymentId: 5003, userId: 5002, amount: "400.00", status: "pending" });
      await expect(change()).rejects.toThrow(); expect(memory.writes).toEqual([]);
    }
  });
  it("mixed approval/status or quote rewrite and frozen sea overwrite rejected", async () => { await expect(change({ status: "PENDING" })).rejects.toThrow(); await expect(change({ breakdownJson: { finalTotal: 320 } })).rejects.toThrow(); memory.rows.shipments[0].breakdownJson = { mode: "sea_express", settlementVersion: 398 }; await expect(change()).rejects.toThrow(); expect(memory.writes).toEqual([]); });
  it("new transport protection cannot be made inconsistent by overwriting the total", async () => { memory.rows.shipments[0].breakdownJson.transportProtectionService = { kind: "TRANSPORT_PROTECTION_V1", name: "合成保障" }; const before = structuredClone(memory.rows); await expect(change()).rejects.toThrow("本單含運輸保障"); expect(memory.rows).toEqual(before); expect(memory.writes).toEqual([]); expect(memory.rollbacks).toBe(1); });
  it.each([NaN, Infinity, -1, 0, null, undefined, "", "1e3", 1.001, 99999999999, 400.01])("invalid/non-real-exact money %s rejects", value => expect(() => assertPriceSurvivesReal(value)).toThrow());
  it.each([1, 400, 320.25, 320.5, 320.75])("finite exact cents %s accepted without tolerance", value => expect(assertPriceSurvivesReal(value)).toBe(value.toFixed(2)));
});
describe("V414 actual GET and canonical proof memory", () => {
  it("manual price then GET remains eligible and screenshot creates SUBMITTED not APPROVED", async () => { await change(); const progress = await shipmentProofReview(5001, 5002); expect(progress.canSubmitProof).toBe(true); const result = await submit(); expect(result.operation.outcome).toBe("APPLIED"); expect(memory.rows.payment_proof_events.map(e => e.eventType)).toEqual(["SUBMITTED"]); expect(memory.rows.shipments[0].status).toBe("AWAITING_REVIEW"); expect(memory.rows.payments[0].status).toBe("pending"); expect((await shipmentProofReview(5001, 5002)).displayState).toBe("WAITING_REVIEW"); });
  it.each([{ amount: "401.00" }, { userId: 5004 }, { paymentMethod: "credit_card" }, { refundAmount: "1.00" }, { paymentDate: at }, { ecpayResponse: {} }])("same %j financial condition GET false and writer zero upload/write", async patch => { Object.assign(memory.rows.payments[0], patch); expect((await shipmentProofReview(5001, 5002)).canSubmitProof).toBe(false); await expect(submit()).rejects.toThrow(); expect(active.upload).not.toHaveBeenCalled(); expect(memory.writes).toEqual([]); });
  it("missing screenshot is rejected before upload or proof event", async () => { await expect(submit({ proofUrl: undefined })).rejects.toThrow("請提供憑證圖片"); expect(active.upload).not.toHaveBeenCalled(); expect(memory.rows.payment_proof_events).toEqual([]); });
  it("GET read failure propagates, not empty/true", async () => { vi.spyOn(memory, "select").mockImplementation(() => { throw new Error("SYNTHETIC_READ_FAILURE"); }); await expect(shipmentProofReview(5001, 5002)).rejects.toThrow("SYNTHETIC_READ_FAILURE"); });
  it("proof-event late failure rolls shipment back", async () => { memory.fail = "payment_proof_events"; const before = structuredClone(memory.rows); await expect(submit()).rejects.toThrow(); expect(memory.rows).toEqual(before); });
  it("exact cents preserve strict original inequality", () => { expect(exactShipmentAmount("400.01")).toBe("400.01"); expect(shipmentProofEligibility(shipment() as Shipment, { payments: [{ ...payment(), amount: "400.01" } as Payment], invoices: [], transfers: [], intents: [] }, []).allowed).toBe(false); });
});

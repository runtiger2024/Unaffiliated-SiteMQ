import { describe, expect, it } from "vitest";
import { memory, mocks, caller, loadApp, addressFixture, createBody, proofBody, detailFixture, config, normalZone, remoteZone } from "./v402-pc-central.test";
import { publicShipmentRow } from "./services/publicShipmentProjection";
import { readShipmentFreshness } from "./services/shipmentFreshness";
import { updateShipmentLocked } from "./services/shipmentLifecycle";
import { readShipmentCreateReplay, shipmentCreateRequestHash } from "./services/v402ShipmentCreateReceipt";
import { readProofHistory, checkProofAttempt, currentProofEvent, proofConflict } from "./services/paymentProofHistory";
import { assertSeaSettlementReady } from "./services/seaExpressSettlement";
import { proofKeySchema, proofConditions } from "../shared/paymentProof";
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import type { ShipmentTx } from "./services/shipmentCompletion";
import type { Shipment } from "../drizzle/schema";
import type { ShipmentProofInput } from "./services/shipmentPaymentProof";
import { getOperationResult } from "./services/operationReceipts";

function freshProofProcess() {
  const module = { exports: {} as typeof import("./services/v402CentralProof") };
  const imports: Record<string, unknown> = {
    "node:crypto": { createHash }, "@trpc/server": { TRPCError }, zod: { z },
    "../../shared/paymentProof": { proofKeySchema, proofConditions }, "../db": { getShipmentById: mocks.db.getShipmentById },
    "../storage": { storagePut: mocks.storage, toCloudinaryPublicId: (key: string) => key.replace(/\.[^/.]+$/, "") },
    "./mallCore": { database: () => mocks.db.getDb() }, "./paymentProofHistory": { readProofHistory, checkProofAttempt, currentProofEvent, proofConflict },
    "./seaExpressSettlement": { assertSeaSettlementReady },
  };
  const code = ts.transpileModule(readFileSync("/home/ubuntu/piggy-code-review/server/services/v402CentralProof.ts", "utf8"), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
  runInNewContext(code, { module, exports: module.exports, Buffer, URL, Map, Date, Error, require: (name: string) => {
    if (!Object.hasOwn(imports, name)) throw Error("CS_RESTART_UNMOCKED_IMPORT:" + name); return imports[name];
  }});
  return module.exports.submitV402CentralProof;
}
function actualRow() { return memory.rows.shipments[0] as unknown as Shipment; }
function submitFromTransport(input: ShipmentProofInput) {
  if (!input.proofUrl) throw Error("CS_PROOF_URL_REQUIRED");
  return caller().shipments.submitProof({...input, proofUrl: input.proofUrl});
}
function bindCancellation() {
  mocks.db.getPaymentByShipmentId.mockResolvedValue(null);
  mocks.db.getShipmentPackages.mockResolvedValue([]);
  mocks.db.updateShipment.mockImplementation((id: number, patch: Record<string, unknown>, options: Record<string, unknown>) => memory.transaction(tx => updateShipmentLocked(tx, id, patch, options)));
}

describe("CS durable exact create receipt and original locked transaction", () => {
  it("exact REST replay uses persisted event hash and current status without repricing, reserving, paying or notifying", async () => {
    const rev = addressFixture(), body = createBody(rev), request = loadApp(), key = "cs_exact_create";
    const first = await request("POST", "/api/v1/shipments", body, {}, { "idempotency-key": key });
    expect(first.status).toBe(200);
    const row = memory.rows.shipments.find(r => r.id === first.body.data.id)!;
    const receipt = memory.rows.shipment_status_events.find(e => e.shipmentId === row.id)!;
    expect((receipt.metadata as Record<string, unknown>).createRequestHash).toMatch(/^[a-f0-9]{64}$/);
    expect(row.appRequestKey).toBe(key);
    row.status = "CANCELLED"; config([normalZone, { ...remoteZone, fee: 9999 }]);
    mocks.db.getPackagesByIds.mockClear(); mocks.db.reserveNextShipmentNumber.mockClear(); mocks.db.createPayment.mockClear(); mocks.db.createNotification.mockClear(); memory.calls = [];
    const replay = await request("POST", "/api/v1/shipments", body, {}, { "idempotency-key": key });
    expect(replay.body.data).toMatchObject({ id: row.id, status: "CANCELLED", totalCost: first.body.data.totalCost, replayed: true });
    expect(mocks.db.getPackagesByIds).not.toHaveBeenCalled(); expect(mocks.db.reserveNextShipmentNumber).not.toHaveBeenCalled();
    expect(mocks.db.createPayment).not.toHaveBeenCalled(); expect(mocks.db.createNotification).not.toHaveBeenCalled();
    expect(memory.calls.some(c => c.startsWith("write:"))).toBe(false);
    expect(JSON.stringify(replay.body)).not.toMatch(/createRequestHash|actorUserId|requestHash/);
  });
  it("same key different address, note, packages or original revision is CONFLICT, not catch-path replay", async () => {
    const rev = addressFixture(), body = createBody(rev), request = loadApp(), key = "cs_changed_create";
    expect((await request("POST", "/api/v1/shipments", body, {}, { "idempotency-key": key })).status).toBe(200);
    const before = structuredClone(memory.rows);
    for (const patch of [{ shippingAddress: "台北市中正區重慶南路1號" }, { note: "異內容" }, { packageIds: [2] }, { expectedRemoteRevision: "0".repeat(64) }]) {
      const r = await request("POST", "/api/v1/shipments", { ...body, ...patch }, {}, { "idempotency-key": key });
      expect(r.status).toBe(409); expect(r.body.data).toBeNull();
    }
    expect(memory.rows).toEqual(before);
  });
  it("historical row lacks verified hash or actor never invents replay/APPLIED", async () => {
    const rev = addressFixture(), request = loadApp(), key = "cs_historical_no_hash";
    Object.assign(memory.rows.shipments[0], { appRequestKey: key });
    const r = await request("POST", "/api/v1/shipments", createBody(rev), {}, { "idempotency-key": key });
    expect(r.status).toBe(409); expect(r.body.data).toBeNull(); expect(mocks.db.reserveNextShipmentNumber).not.toHaveBeenCalled();
    memory.rows.shipment_status_events = [{ id: 1, shipmentId: 1, userId: 10, previousStatus: null, source: "shipment_create", actorUserId: 90, metadata: { createRequestHash: "0".repeat(64) } }];
    await expect(readShipmentCreateReplay(memory as unknown as ShipmentTx, 10, key, "0".repeat(64))).rejects.toMatchObject({ code: "CONFLICT" });
  });
  it("two same-key creates both preflight then second locked transaction replays; one row/event/payment/notification", async () => {
    const rev = addressFixture(), body = createBody(rev), request = loadApp(), key = "cs_concurrent_exact";
    let count = 0, release!: () => void; const ready = new Promise<void>(r => { release = r; });
    mocks.db.getPackagesByIds.mockImplementation(async () => { const rows = structuredClone(memory.rows.packages); if (++count === 2) release(); await ready; return rows; });
    const [a, b] = await Promise.all([request("POST", "/api/v1/shipments", body, {}, { "idempotency-key": key }), request("POST", "/api/v1/shipments", body, {}, { "idempotency-key": key })]);
    expect([a.status, b.status]).toEqual([200, 200]); expect(a.body.data.id).toBe(b.body.data.id);
    expect([a.body.data.replayed, b.body.data.replayed].sort()).toEqual([false, true]);
    expect(memory.rows.shipments.filter(r => r.appRequestKey === key)).toHaveLength(1);
    expect(memory.rows.shipment_status_events).toHaveLength(1); expect(mocks.db.createPayment).toHaveBeenCalledTimes(1); expect(mocks.db.createNotification).toHaveBeenCalledTimes(1);
    expect(memory.calls.filter(c => c === `create_lock:v402:shipment-create:10:${key}`)).toHaveLength(2);
  });
  it("same-key concurrent changed intent conflicts under original transaction and never creates a second row", async () => {
    const rev = addressFixture(), body = createBody(rev), request = loadApp(), key = "cs_concurrent_changed";
    let count = 0, release!: () => void; const ready = new Promise<void>(r => { release = r; });
    mocks.db.getPackagesByIds.mockImplementation(async () => { const rows = structuredClone(memory.rows.packages); if (++count === 2) release(); await ready; return rows; });
    const results = await Promise.all([request("POST", "/api/v1/shipments", body, {}, { "idempotency-key": key }), request("POST", "/api/v1/shipments", { ...body, note: "不同意圖" }, {}, { "idempotency-key": key })]);
    expect(results.map(r => r.status).sort()).toEqual([200, 409]); expect(memory.rows.shipment_status_events).toHaveLength(1);
    expect(memory.rows.shipments.filter(r => r.appRequestKey === key)).toHaveLength(1); expect(memory.rollbacks).toBe(1);
  });
  it("failed event insertion rolls back shipment/package and no durable receipt or payment is invented", async () => {
    const rev = addressFixture(), before = structuredClone(memory.rows); memory.failAt = "shipment_status_events";
    const r = await loadApp()("POST", "/api/v1/shipments", createBody(rev), {}, { "idempotency-key": "cs_create_rollback" });
    expect(r.status).toBe(500); expect(r.body.data).toBeNull(); expect(memory.rows).toEqual(before); expect(memory.rollbacks).toBe(1);
    expect(mocks.db.createPayment).not.toHaveBeenCalled(); expect(mocks.db.createNotification).not.toHaveBeenCalled();
  });
  it("hash canonicalizes keys only and excludes transport origin/key, never business fields", () => {
    expect(shipmentCreateRequestHash({ a: 1, b: [1], origin: "https://one.invalid", appRequestKey: "one" })).toBe(shipmentCreateRequestHash({ b: [1], a: 1, origin: "https://two.invalid", appRequestKey: "two" }));
    expect(shipmentCreateRequestHash({ a: 1, note: "one" })).not.toBe(shipmentCreateRequestHash({ a: 1, note: "two" }));
  });
  it("existing shipment_create operation GET is actual persisted row only, foreign/missing stays unconfirmed", async () => {
    const rev = addressFixture(), key = "cs_operation_get";
    const created = await loadApp()("POST", "/api/v1/shipments", createBody(rev), {}, {"idempotency-key":key});
    expect(created.status).toBe(200);
    expect(await getOperationResult(10,{kind:"shipment_create",key})).toMatchObject({state:"confirmed",resourceType:"shipment",resourceIds:[created.body.data.id],confirmedAt:"2026-11-17T00:00:00.000Z"});
    expect(await getOperationResult(11,{kind:"shipment_create",key})).toEqual({state:"unconfirmed"});
    expect(await getOperationResult(10,{kind:"shipment_create",key:"cs_missing_original_key"})).toEqual({state:"unconfirmed"});
  });
});

describe("CS true public saved fees, freshness and selected reasons", () => {
  it("historical cost excluding handling produces payable total once, original row remains unchanged", () => {
    Object.assign(memory.rows.shipments[0], { totalCost: "100.00", paymentSurcharge: "3.00", pointsDiscount: "0", breakdownJson: { subtotal: 100, finalTotal: 100 } });
    const before = structuredClone(actualRow()), r = publicShipmentRow(actualRow());
    expect(r.totalCost).toBe("100.00"); expect(r.customerFeeSummary).toMatchObject({ total: 103, reconciliation: "matched" });
    expect(r.customerFeeSummary.rows.filter(r => r.kind === "handling")).toHaveLength(1); expect(actualRow()).toEqual(before);
  });
  it("explicit saved duplicate handling row is not repeated; distinct unknown charge stays visible", () => {
    Object.assign(memory.rows.shipments[0], { totalCost: 100, paymentSurcharge: "3", pointsDiscount: "0", breakdownJson: { subtotal: 100, surcharges: [{ name: "線上支付手續費", amount: 3 }, { name: "其他費用", amount: null }] } });
    const r = publicShipmentRow(actualRow()).customerFeeSummary;
    expect(r.total).toBe(103); expect(r.rows.filter(r => r.amount === 3)).toHaveLength(1); expect(r.reconciliation).toBe("incomplete");
  });
  it("missing/null money and pending packing cannot become zero or checked money", () => {
    Object.assign(memory.rows.shipments[0], { totalCost: 100, paymentSurcharge: null, breakdownJson: { subtotal: 100 } });
    expect(publicShipmentRow(actualRow()).customerFeeSummary.total).toBeNull();
    Object.assign(memory.rows.shipments[0], { paymentSurcharge: "3", breakdownJson: { mode: "sea_express", settlementVersion: 398, measurementStatus: "packing_required" } });
    expect(publicShipmentRow(actualRow()).customerFeeSummary).toMatchObject({ total: null, phase: "packing_required" });
  });
  it("freshness uses actual scoped event time, not updatedAt or GET, and read clock is separate", async () => {
    Object.assign(memory.rows.shipments[0], { status: "PROCESSING", updatedAt: new Date("2026-11-17T12:00:00Z") });
    memory.rows.shipment_status_events = [{ id: 1, shipmentId: 1, userId: 10, status: "PROCESSING", action: "STATUS_CHANGE", shipmentRevision: 1, createdAt: new Date("2026-11-15T00:00:00Z") }, { id: 2, shipmentId: 1, userId: 11, status: "PROCESSING", action: "STATUS_CHANGE", createdAt: new Date("2026-11-17T00:00:00Z") }];
    const a = await readShipmentFreshness(memory, [actualRow()], () => new Date("2026-11-18T00:00:00Z"));
    expect(a.data[0]).toMatchObject({ logisticsLastChangedAt: "2026-11-15T00:00:00.000Z", dataReadAt: "2026-11-18T00:00:00.000Z" });
    memory.rows.shipment_status_events = [];
    expect((await readShipmentFreshness(memory, [actualRow()], () => new Date("2026-11-18T00:00:00Z"))).data[0].logisticsLastChangedAt).toBeNull();
    expect(memory.calls.some(c => c.startsWith("write:"))).toBe(false);
  });
  it("REST member explicitly selected cancel reason reaches actual locked event and public detail", async () => {
    bindCancellation(); detailFixture(); const request = loadApp();
    expect((await request("DELETE", "/api/v1/shipments/1", { publicReasonCode: "CUSTOMER_REQUEST_CANCEL" })).status).toBe(200);
    const event = memory.rows.shipment_status_events[0]; expect(event.metadata).toEqual({ publicReasonCode: "CUSTOMER_REQUEST_CANCEL" });
    mocks.db.listShipmentStatusEvents.mockResolvedValue(memory.rows.shipment_status_events);
    const r = await caller().shipments.getById({ id: 1 });
    expect(r.shipmentTimeline.find(t => t.key === "CANCELLED")).toMatchObject({ reason: null, publicReasonCode: "CUSTOMER_REQUEST_CANCEL", publicReason: "已依取消申請停止本次集運流程。" });
    expect(mocks.db.atomicAddBalance).not.toHaveBeenCalled();
  });
  it("unselected cancellation stays reason-null; nonapplicable code blocked before writes", async () => {
    bindCancellation(); const request = loadApp();
    expect((await request("DELETE", "/api/v1/shipments/1", { publicReasonCode: "REVIEW_RETURNED" })).status).toBe(400);
    expect(memory.calls.some(c => c.startsWith("write:"))).toBe(false);
    expect((await request("DELETE", "/api/v1/shipments/1")).status).toBe(200); expect(memory.rows.shipment_status_events[0].metadata).toBeNull();
  });
});

describe("CS proof restart honesty", () => {
  it("new process replays actual committed DB event and never uploads again", async () => {
    const body = proofBody("cs_restart_committed");
    await freshProofProcess()(1, 10, body, submitFromTransport);
    const replay: any = await freshProofProcess()(1, 10, body, submitFromTransport);
    expect(replay.operation.outcome).toBe("REPLAYED"); expect(mocks.storage).toHaveBeenCalledTimes(1); expect(memory.rows.payment_proof_events).toHaveLength(1);
  });
  it("upload-unknown without DB event is unconfirmed across restart, process reservation cannot promise exactly-once", async () => {
    const body = proofBody("cs_restart_unknown");
    mocks.storage.mockRejectedValue(Error("CS_OFFLINE_UPLOAD_UNKNOWN"));
    await expect(freshProofProcess()(1, 10, body, submitFromTransport)).rejects.toThrow("UNKNOWN");
    expect((await caller().shipments.proofReceipt({ id: 1, key: body.submissionKey })).state).toBe("unconfirmed");
    await expect(freshProofProcess()(1, 10, body, submitFromTransport)).rejects.toThrow("UNKNOWN");
    expect(mocks.storage).toHaveBeenCalledTimes(2); expect(memory.rows.payment_proof_events).toHaveLength(0);
  });
});

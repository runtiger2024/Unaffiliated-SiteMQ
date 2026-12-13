import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import type { Server } from "node:http";
const api = vi.hoisted(() => ({ get: vi.fn(), submit: vi.fn() }));
// This suite tests the actual HTTP boundary. Actual cancellation transactions are
// exercised separately by the cancellation service and isolated PG suites.
vi.mock("./services/shipmentCancellationReview", () => ({ getShipmentCancellation: api.get, submitShipmentCancellation: api.submit }));
import { registerShipmentCancellationAppRoutes } from "./routers/shipmentCancellationApp";
let server: Server, origin: string;
const key = "synthetic_cancel_original_001";
const view = { shipmentId: 7, revision: 3, state: "PENDING_REVIEW", requestKey: "original-request", canCancelDirect: false, canRequestReview: false, blockReason: "審核中", reason: "變更收件安排", paid: true, invoiceStatus: "ISSUED", refundStatus: "MANUAL_REVIEW" };
beforeAll(async () => {
  const app = express(); app.use(express.json());
  app.use("/api/v1", (req, res, next) => { if (req.headers.authorization !== "Bearer SYNTHETIC") return res.status(401).json({ error: { code: "UNAUTHORIZED" } }); (req as any).appUser = { id: 19 }; next(); });
  registerShipmentCancellationAppRoutes(app, { ok: (res, data) => res.json({ data, error: null, meta: {} }), callerError: (res, e) => res.status((e as any).code === "NOT_FOUND" ? 404 : 409).json({ data: null, error: { code: (e as any).code ?? "CONFLICT" }, meta: {} }) });
  server = app.listen(0, "127.0.0.1"); await new Promise<void>(r => server.once("listening", r)); origin = `http://127.0.0.1:${(server.address() as any).port}`;
});
afterAll(async () => { server?.closeAllConnections(); if (server) await new Promise<void>(r => server.close(() => r())); });
beforeEach(() => { vi.clearAllMocks(); api.get.mockResolvedValue(view); api.submit.mockResolvedValue(view); });
const headers = { Authorization: "Bearer SYNTHETIC", "Content-Type": "application/json", "Idempotency-Key": key };
describe("authenticated cancellation actual HTTP contract", () => {
  it.each(["GET", "POST"])("%s is behind existing auth and never invokes service anonymously", async method => { const r = await fetch(origin + "/api/v1/shipments/7/cancellation", { method }); expect(r.status).toBe(401); expect(api.get).not.toHaveBeenCalled(); expect(api.submit).not.toHaveBeenCalled(); });
  it("GET uses authenticated owner only and is private/no-store", async () => { const r = await fetch(origin + "/api/v1/shipments/7/cancellation", { headers }); expect(r.status).toBe(200); expect(r.headers.get("cache-control")).toBe("no-store, private"); expect(await r.json()).toMatchObject({ data: view }); expect(api.get).toHaveBeenCalledTimes(1); expect(api.get).toHaveBeenCalledWith(7, { role: "MEMBER", id: 19 }); });
  it("POST passes the original key/revision/reason and ignores no identity fields", async () => { const r = await fetch(origin + "/api/v1/shipments/7/cancellation", { method: "POST", headers, body: JSON.stringify({ expectedRevision: 3, reason: " 變更收件安排 " }) }); expect(r.status).toBe(200); expect(r.headers.get("cache-control")).toBe("no-store, private"); expect(api.submit).toHaveBeenCalledTimes(1); expect(api.submit).toHaveBeenCalledWith({ shipmentId: 7, expectedRevision: 3, reason: "變更收件安排", operationKey: key }, { role: "MEMBER", id: 19 }); });
  it.each(["0", "-1", "1.5", "no-id", "9007199254740992"])("invalid id %s is zero service calls", async id => { const r = await fetch(origin + `/api/v1/shipments/${id}/cancellation`, { headers }); expect(r.status).toBe(400); expect(api.get).not.toHaveBeenCalled(); });
  it.each([{ expectedRevision: 0, reason: "取消" }, { expectedRevision: 1.5, reason: "取消" }, { expectedRevision: 3, reason: " " }, { expectedRevision: 3, reason: "字".repeat(501) }, { expectedRevision: 3, reason: "取消", userId: 20 }, { expectedRevision: 3, reason: "取消", decision: "APPROVE" }])("strict body rejects %j without a mutation", async body => { const r = await fetch(origin + "/api/v1/shipments/7/cancellation", { method: "POST", headers, body: JSON.stringify(body) }); expect(r.status).toBe(400); expect(api.submit).not.toHaveBeenCalled(); });
  it.each(["", "short", "bad key with spaces", "x".repeat(129)])("invalid original key is never dispatched %s", async invalid => { const r = await fetch(origin + "/api/v1/shipments/7/cancellation", { method: "POST", headers: { ...headers, "Idempotency-Key": invalid }, body: JSON.stringify({ expectedRevision: 3, reason: "取消" }) }); expect(r.status).toBe(400); expect(api.submit).not.toHaveBeenCalled(); });
  it("owner-denied GET stays private and does not leak service state", async () => { api.get.mockRejectedValue({ code: "NOT_FOUND" }); const r = await fetch(origin + "/api/v1/shipments/7/cancellation", { headers }); expect(r.status).toBe(404); expect(r.headers.get("cache-control")).toBe("no-store, private"); expect(await r.json()).toMatchObject({ data: null, error: { code: "NOT_FOUND" } }); });
});

import { describe, expect, it, vi } from "vitest";
import { loadHomeMemberMetrics, type HomePackagesQuery } from "../shared/homeMemberMetrics";

const record = (id: number, status = "PENDING_INFO", extra = {}) => ({ id, status, shipmentId: null, ...extra });
const filtered = (_query: HomePackagesQuery) => ({ data: [record(500, "RECEIVED", { userId: 10, claimReviewStatus: null, billingCategory: "general" })], total: 9 });

describe("V399 truthful home package metrics", () => {
  it("uses one guarded ready total and excludes either populated source binding", async () => {
    const load = vi.fn(async (q: HomePackagesQuery) => q.status === "PENDING_INFO" ? { data: [record(1), record(2, undefined, { sourceOrderId: 9 }), record(3, undefined, { sourceOrderItemId: 0 })], total: 3 } : filtered(q));
    expect(await loadHomeMemberMetrics(load)).toEqual({ pendingInfo: { value: 1, status: "ready" }, readyToShip: { value: 9, status: "ready" } });
    expect(load.mock.calls.filter(([q]) => q.quickFilter === "ready_to_ship").map(([q]) => q.noShipment)).toEqual([true]);
    expect(load.mock.calls.filter(([q]) => q.status === "RECEIVED" || q.status === "ARRIVED")).toHaveLength(0);
  });
  it("reports known empty data as zero only with an explicit valid total", async () => {
    expect(await loadHomeMemberMetrics(async () => ({ data: [], total: 0 }))).toEqual({ pendingInfo: { value: 0, status: "ready" }, readyToShip: { value: 0, status: "ready" } });
  });
  it("does not fake totals from legacy arrays or a partial first page", async () => {
    const result = await loadHomeMemberMetrics(async (q) => q.status === "PENDING_INFO" ? [record(1)] : filtered(q));
    expect(result.pendingInfo).toEqual({ value: null, status: "stale" });
    expect(result.readyToShip.value).toBe(9);
  });
  it("finishes all pending-info pages before counting", async () => {
    const first = Array.from({ length: 100 }, (_, n) => record(n + 1));
    const result = await loadHomeMemberMetrics(async (q) => q.status === "PENDING_INFO" ? { data: q.page === 1 ? first : [record(101)], total: 101 } : filtered(q));
    expect(result.pendingInfo).toEqual({ value: 101, status: "ready" });
  });
  it("rejects a total changing between pages", async () => {
    const result = await loadHomeMemberMetrics(async (q) => q.status === "PENDING_INFO" ? { data: q.page === 1 ? Array.from({ length: 100 }, (_, n) => record(n + 1)) : [record(101)], total: q.page === 1 ? 101 : 102 } : filtered(q));
    expect(result.pendingInfo.status).toBe("stale");
  });
  it("rejects repeated records across pages", async () => {
    const result = await loadHomeMemberMetrics(async (q) => q.status === "PENDING_INFO" ? { data: q.page === 1 ? Array.from({ length: 100 }, (_, n) => record(n + 1)) : [record(100)], total: 101 } : filtered(q));
    expect(result.pendingInfo.status).toBe("stale");
  });
  it("keeps independent counts usable if one API fails", async () => {
    const result = await loadHomeMemberMetrics(async (q) => { if (q.status === "PENDING_INFO") throw new Error("fixture failure"); return filtered(q); });
    expect(result.pendingInfo.value).toBeNull();
    expect(result.readyToShip.value).toBe(9);
  });
  it("does not label a shipment-bound package ready to ship", async () => {
    const result = await loadHomeMemberMetrics(async (q) => q.status === "PENDING_INFO" ? { data: [], total: 0 } : { data: [record(1, q.status, { shipmentId: 5 })], total: 1 });
    expect(result.readyToShip.status).toBe("stale");
  });
  it("does not trust an incorrect returned status", async () => {
    const result = await loadHomeMemberMetrics(async (q) => q.status === "PENDING_INFO" ? { data: [record(1, "PENDING")], total: 1 } : filtered(q));
    expect(result.pendingInfo.status).toBe("stale");
  });
  it("bounds expensive pagination and leaves the unverified count unknown", async () => {
    let pages = 0;
    const result = await loadHomeMemberMetrics(async (q) => { if (q.status !== "PENDING_INFO") return filtered(q); pages += 1; return { data: Array.from({ length: 100 }, (_, n) => record((q.page - 1) * 100 + n + 1)), total: 3000 }; });
    expect(pages).toBe(25);
    expect(result.pendingInfo.value).toBeNull();
  });
  it("rejects missing rows despite a positive total", async () => {
    const result = await loadHomeMemberMetrics(async (q) => q.status === "PENDING_INFO" ? { data: [], total: 2 } : filtered(q));
    expect(result.pendingInfo.status).toBe("stale");
  });
});

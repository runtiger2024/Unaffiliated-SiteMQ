import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import net from "node:net";
import http from "node:http";
import https from "node:https";
import { calculatorRouter } from "./routers/calculator";
import type { TrpcContext } from "./_core/context";
import { normalizeRateConfig } from "./services/pricing";
import { calculateConfirmedSeaSettlement, type SeaSettlementContext } from "./services/seaExpressSettlement";
import { customerFeeSummary, estimateFeeSummary, savedMoney } from "../shared/customerFeeSummary";
import { customerFeeDocumentHtml, estimateFeeDocument, shipmentFeeDocument } from "../shared/customerFeeDocument";
import { remoteConfigFromRows } from "./services/remoteDeliverySettings";
const seams = vi.hoisted(() => ({ getSettingByKey: vi.fn(), upsertSetting: vi.fn(), createQuoteWithDate: vi.fn(), getQuoteById: vi.fn(), getDb: vi.fn(), withTransaction: vi.fn() }));
vi.mock("/home/ubuntu/piggy-code-review/server/db.ts", () => seams);
const createdAt = new Date("2026-11-15T01:02:03.000Z");
const exportAt = "2026-11-18T02:03:04.000Z";
const caller = () => calculatorRouter.createCaller({ user: null, req: { headers: {}, socket: { remoteAddress: "127.0.0.1" } }, res: {} } as unknown as TrpcContext);
beforeEach(() => {
  const forbidden = () => { throw new Error("BC_FEE_DOCUMENT_NETWORK_PROVIDER_DB_FORBIDDEN"); };
  vi.spyOn(net.Socket.prototype, "connect").mockImplementation(forbidden);
  vi.spyOn(http, "request").mockImplementation(forbidden); vi.spyOn(https, "request").mockImplementation(forbidden); vi.stubGlobal("fetch", forbidden);
  seams.getSettingByKey.mockReset(); seams.getSettingByKey.mockResolvedValue(null);
  seams.upsertSetting.mockReset(); seams.upsertSetting.mockResolvedValue(undefined);
  seams.getDb.mockReset(); seams.getDb.mockResolvedValue(null);
  seams.createQuoteWithDate.mockReset(); seams.createQuoteWithDate.mockResolvedValue({ id: 41, createdAt });
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
describe("BC actual calculator caller: persisted date, unchanged numeric quoteId and pricing", () => {
  it("furniture successful quote document takes same saved Date, not client/export time", async () => {
    const quote = await caller().calculateSea({ items: [{ name: "fixture", length: 30, width: 30, height: 30, weight: 8 }] });
    expect(quote.quoteId).toBe(41); expect(quote.feeDocument).toMatchObject({ quoteNo: "41", quotedAt: createdAt.toISOString(), checkedAt: null, checkStatus: "estimated" });
    expect(seams.createQuoteWithDate).toHaveBeenCalledTimes(1);
    const payload = seams.createQuoteWithDate.mock.calls[0][0];
    expect(payload.calculationResult).toEqual(quote.calculationResult);
    const html = customerFeeDocumentHtml(quote.customerFeeSummary, quote.feeDocument, exportAt);
    expect(html).toContain(`報價日期：${createdAt.toISOString()}`); expect(html).toContain(`文件產生日期：${exportAt}`);
  });
  it("sea-express success uses the same persisted date even when packing is still required", async () => {
    const quote = await caller().calculateSeaExpress({ items: [{ name: "source", weight: 8 }] });
    expect(quote.quoteId).toBe(41); expect(quote.feeDocument.quotedAt).toBe(createdAt.toISOString());
    expect(quote.customerFeeSummary).toMatchObject({ phase: "packing_required", total: null, rows: [] });
  });
  it("packing quote's returned numeric amounts project without recomputing current rules", async () => {
    const quote = await caller().calculateSeaExpress({ packedUnit: { packingUnit: "final_packed_unit", measurementStatus: "estimated", weight: 8, length: 30, width: 30, height: 30 } });
    expect(quote.feeDocument).toMatchObject({ quotedAt: createdAt.toISOString(), checkStatus: "estimated" });
    expect(quote.customerFeeSummary).toMatchObject({ phase: "estimate", total: quote.calculationResult.finalTotal, reconciliation: "matched" });
  });
  it("quote save failure cannot return a fabricated success/document timestamp", async () => {
    seams.createQuoteWithDate.mockRejectedValue(new Error("ISOLATED_QUOTE_WRITE_FAILURE"));
    await expect(caller().calculateSeaExpress({ items: [{ weight: 8 }] })).rejects.toThrow("ISOLATED_QUOTE_WRITE_FAILURE");
  });
});
describe("BC real saved breakdown schemas and pure document", () => {
  it("actual confirmed-sea generator fixture includes minimum/delivery/remote/service/member rows exactly once", () => {
    const rates = normalizeRateConfig({ seaExpress: { minimumCharge: 500, minWeightForFreeDelivery: 10, underweightDeliveryFee: 100 }, categories: { actualSea: { name: "海快", weightRate: 45, volumeRate: 0, pricingMode: "sea_express" } } });
    const context: SeaSettlementContext = { version: 398, mode: "sea_express", ratesSnapshot: rates, discountRate: 0.9, deliveryRate: 1800,
      deliveryLocationName: "內部不可公開區名", additionalServiceItems: [{ id: "svc", name: "內部服務名稱", price: 50 }],
      sources: [{ packageId: 1, sourceBoxNumber: 1, category: "actualSea", weight: 8, trackingNumber: "000123", productName: "真fixture" }] };
    const calc = calculateConfirmedSeaSettlement(context, [{ id: "final1", packingUnit: "final_packed_unit", measurementStatus: "measured", weight: 8, length: 30, width: 30, height: 30, sources: [{ packageId: 1, sourceBoxNumber: 1 }] }]);
    const serialized = JSON.parse(JSON.stringify(calc.breakdown));
    const summary = customerFeeSummary({ phase: "confirmed", total: calc.totalCost, breakdown: serialized });
    expect(summary.reconciliation).toBe("matched");
    expect(summary.rows.filter(row => row.kind === "service")).toHaveLength(1);
    expect(summary.rows.find(row => row.kind === "service")?.amount).toBe(50);
    for (const kind of ["minimum_difference", "delivery", "remote", "discount"]) expect(summary.rows.filter(row => row.kind === kind)).toHaveLength(1);
    expect(JSON.stringify(summary)).not.toMatch(/內部|seaSettlementContext|ratesSnapshot|reason/);
    const before = JSON.stringify(serialized); customerFeeSummary({ phase: "confirmed", total: calc.totalCost, breakdown: serialized }); expect(JSON.stringify(serialized)).toBe(before);
  });
  it("saved legacy base/delivery/services schema and actual surcharge schema never re-charge service or discount", () => {
    // Historical fields consumed by the existing Shipments print/detail code.
    const legacy = { baseFreight: "100.00", deliveryFee: "20.00", additionalServicesFee: "30.00" };
    expect(customerFeeSummary({ phase: "recorded", total: "150.00", breakdown: legacy })).toMatchObject({ reconciliation: "matched", total: 150 });
    // Current saved structure emitted by calculateShipmentCost in shipments.ts.
    const current = { subtotal: 100, minChargeDiff: 20, surcharges: [{ name: "低消補足", amount: 20 }, { name: "附加服務：保留原服務", amount: 30 }, { name: "會員等級優惠", amount: -10 }], levelInfo: { savedAmount: 10 }, additionalServicesFee: 30, finalTotal: 140 };
    const summary = customerFeeSummary({ phase: "recorded", total: 142, breakdown: current, paymentSurcharge: "5.00", pointsDiscount: "3.00" });
    expect(summary.rows.map(row => row.amount)).toEqual([100, 20, 30, 5, -10, -3]);
    expect(summary).toMatchObject({ total: 142, reconciliation: "matched" });
    expect(summary.rows.filter(row => row.kind === "service")).toHaveLength(1);
  });
  it.each([undefined, null, "", "NaN", "Infinity", "1e3", NaN, Infinity])("unknown historical money %s never becomes zero", unknown => {
    expect(savedMoney(unknown)).toBeNull();
    const summary = customerFeeSummary({ phase: "recorded", total: unknown, breakdown: { subtotal: unknown, additionalServicesFee: unknown } });
    expect(summary.total).toBeNull(); expect(summary.rows[0].amount).toBeNull(); expect(summary.reconciliation).toBe("incomplete");
    const html = customerFeeDocumentHtml(summary, shipmentFeeDocument("FS001"), exportAt);
    expect(html).toContain("待確認"); expect(html).not.toContain("NT$ 0.00"); expect(html).not.toContain("NaN"); expect(html).not.toContain("Infinity");
  });
  it("explicit unknown minimum/delivery/surcharges do not infer numeric replacements or manufacture missing difference", () => {
    const summary = customerFeeSummary({ phase: "recorded", total: 123, breakdown: { subtotal: null, minChargeDiff: null, totalDeliveryFee: null, surcharges: [{ name: "低消補足", amount: 20 }, { name: "海快小包派送費", amount: 100 }] } });
    expect(summary.rows.map(row => row.amount)).toEqual([null, null, null]); expect(summary.total).toBe(123); expect(summary.reconciliation).toBe("incomplete");
    const mismatch = customerFeeSummary({ phase: "recorded", total: 123, breakdown: { subtotal: 100 } });
    expect(mismatch.rows).toHaveLength(1); expect(mismatch.total).toBe(123); expect(mismatch.reconciliation).toBe("mismatch");
    const zero = customerFeeSummary({ phase: "recorded", total: 0, breakdown: { subtotal: 0 } });
    expect(zero).toMatchObject({ total: 0, reconciliation: "matched" });
  });
  it("document escapes all dynamic fields and keeps quote/checked/export dates separate", () => {
    const attack = `"><script>alert('x')</script>&`;
    const summary = customerFeeSummary({ phase: "recorded", total: null });
    summary.notice = attack; summary.rows[0].label = attack;
    const checked = shipmentFeeDocument("FS001", createdAt);
    const html = customerFeeDocumentHtml(summary, { ...checked, shipmentNo: attack, quoteNo: attack, quotedAt: attack, checkedAt: attack }, exportAt);
    expect(html).not.toContain("<script>"); expect(html).toContain("&lt;script&gt;"); expect(html).toContain("&quot;&gt;"); expect(html).toContain("&amp;"); expect(html).toContain("&#39;x&#39;");
    const reliable = customerFeeDocumentHtml(summary, checked, exportAt);
    expect(reliable).toContain(`核對日期：${createdAt.toISOString()}`); expect(reliable).toContain(`文件產生日期：${exportAt}`); expect(reliable).toContain("不代表款項已核准");
    expect(estimateFeeDocument(41, null).quotedAt).toBeNull(); expect(shipmentFeeDocument("FS001", "2026-11-15 01:02:03").checkStatus).toBe("unknown");
    expect(() => customerFeeDocumentHtml(summary, checked, "2026-11-15 01:02:03")).toThrow("文件產生日期無效");
  });
});

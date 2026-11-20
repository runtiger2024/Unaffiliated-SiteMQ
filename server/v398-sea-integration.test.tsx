import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { buildConfirmPackingInput, emptyPackingDraft, packingLineText, packingSnapshotHtml, readPackingSnapshot, seaPackingReplayFields, type PackingSource } from "../shared/seaExpressPacking";
import { calculateSeaExpressPackedUnit, DEFAULT_SEA_EXPRESS_RULES } from "../shared/seaExpress";
const noDb = vi.hoisted(() => ({ getDb: () => { throw new Error("INTEGRATION_DB_FORBIDDEN"); } }));
vi.mock("./db", () => noDb); vi.mock("./db.ts", () => noDb);
vi.mock("@/lib/trpc", () => ({ trpc: { admin: { shipments: { confirmSeaExpressPacking: { useMutation: () => ({ isPending: false, mutate: () => { throw new Error("NO_PROVIDER_OR_MUTATION_FROM_SSR"); } }) } } } } }));
import { SeaExpressPackingEditor, SeaExpressPendingCreate, SeaExpressShipmentSummary } from "../client/src/components/SeaExpressShipmentPacking";
import { shipmentCreateReplayResult } from "./services/v402ShipmentCreateReceipt";
import { feeSummaryForShipment, FeeSummary } from "../client/src/lib/v402WS/components";
import { usableProofConditions, createProofAttempt } from "../client/src/lib/v402WS/state";
import { quoteDocumentLines } from "../client/src/lib/v402WH/quoteDocument";
const sources: PackingSource[] = [1, 2].map(packageId => ({ packageId, sourceBoxNumber: 1, category: "sea", weight: 4, productName: "來源", trackingNumber: `SOURCE-${packageId}` }));
const pending = { mode: "sea_express", settlementVersion: 398, measurementStatus: "packing_required", requiresFinalPackingMeasurement: true, finalTotal: null, seaSettlementContext: { sources }, packages: sources };
const draft = () => ({ ...emptyPackingDraft("final-1"), length: "30", width: "30", height: "30", weight: "8", sourceKeys: ["1:1", "2:1"] });
const measured = (weight = 8) => { const line = calculateSeaExpressPackedUnit({ id: "final-1", packingUnit: "final_packed_unit", measurementStatus: "measured", length: 30, width: 30, height: 30, weight }, DEFAULT_SEA_EXPRESS_RULES, 52); return { ...pending, measurementStatus: "measured", requiresFinalPackingMeasurement: false, finalTotal: line.total, packages: [line] }; };
const web = (path: string) => readFileSync(`/home/ubuntu/piggy-code-review/${path}`, "utf8");
describe("V398 independent integration final packed shipment", () => {
  it("null packing is pending, never a numeric zero quote", () => { expect(readPackingSnapshot(pending)).toMatchObject({ pending: true, finalTotal: null, lines: [] }); const html = renderToStaticMarkup(createElement(SeaExpressShipmentSummary, { breakdown: pending })); expect(html).toContain("尚無報價"); expect(html).not.toContain("NT$ 0"); });
  it.each([{}, { mode: "sea_express", settlementVersion: 397 }, { mode: "sea_furniture", settlementVersion: 398 }])("historical/non-express %# not reinterpreted", value => { expect(readPackingSnapshot(value)).toBeNull(); expect(seaPackingReplayFields(value)).toEqual({}); });
  it("true final measurement reads price snapshot without recalculation", () => { const value = measured(); value.finalTotal = 999; expect(readPackingSnapshot(value)).toMatchObject({ pending: false, finalTotal: 999 }); expect(readPackingSnapshot(value)?.lines[0].ratePerKg).toBe(52); });
  it("measured marker with null total remains fail-closed", () => { expect(readPackingSnapshot({ ...measured(), finalTotal: null })?.pending).toBe(true); });
  it("4+4 whole packed8 payload uses one measurement not source measurements", () => { const input = buildConfirmPackingInput(398, 7, 3, sources, [draft()], "倉庫實測"); expect(input).toMatchObject({ shipmentId: 398, expectedRevision: 7, warehouseId: 3, packedUnits: [{ weight: 8, length: 30, sources: [{ packageId: 1, sourceBoxNumber: 1 }, { packageId: 2, sourceBoxNumber: 1 }] }] }); expect(input.packedUnits).toHaveLength(1); });
  it("blank final external dimensions never source-auto-filled", () => { expect(emptyPackingDraft("final")).toMatchObject({ length: "", width: "", height: "", weight: "", sourceKeys: [] }); expect(() => buildConfirmPackingInput(1, 1, 1, sources, [emptyPackingDraft("final")], "note")).toThrow(); });
  it.each(["length", "width", "height", "weight"] as const)("empty %s not fabricated zero", key => { expect(() => buildConfirmPackingInput(1, 1, 1, sources, [{ ...draft(), [key]: "" }], "note")).toThrow(); });
  it("duplicate source rejected", () => { expect(() => buildConfirmPackingInput(1, 1, 1, sources, [{ ...draft(), sourceKeys: ["1:1", "1:1", "2:1"] }], "note")).toThrow(); });
  it("missing source rejected", () => { expect(() => buildConfirmPackingInput(1, 1, 1, sources, [{ ...draft(), sourceKeys: ["1:1"] }], "note")).toThrow(); });
  it("mixed categories rejected", () => { expect(() => buildConfirmPackingInput(1, 1, 1, [{ ...sources[0], category: "other" }, sources[1]], [draft()], "note")).toThrow(); });
  it("below source whole weight rejected", () => { expect(() => buildConfirmPackingInput(1, 1, 1, sources, [{ ...draft(), weight: "7" }], "note")).toThrow(); });
  it.each([0, NaN, undefined, null])("missing warehouse %s rejected", warehouse => { expect(() => buildConfirmPackingInput(1, 1, warehouse, sources, [draft()], "note")).toThrow(); });
  it("late stale/missing revision rejected before mutation", () => { expect(() => buildConfirmPackingInput(1, 0, 1, sources, [draft()], "note")).toThrow(); });
  it("dynamic snapshot textual formula one fee and conditional transfer, no factor", () => { const line = readPackingSnapshot(measured())?.lines[0]; expect(line).toBeDefined(); if (!line) throw new Error("NO_LINE"); const text = packingLineText(line).join("\n"); expect(text).toContain("÷9000"); expect(text).toContain("NT$ 52/kg"); expect(text).toContain("本終包派送費 NT$ 100"); expect(text).toContain("等於門檻不加"); expect(text).toContain("非固定費、非必收"); expect(text).not.toContain("0.5"); });
  it("admin SSR leaves external measurement blank and no automatic mutation", () => { const html = renderToStaticMarkup(createElement(SeaExpressPackingEditor, { shipmentId: 398, revision: 7, warehouseId: 3, breakdown: pending, onConfirmed: () => undefined })); expect(html).toContain("最後出貨包"); expect(html).toContain('value=""'); expect(html).toContain("確認倉庫海快終包量測"); expect(html).toContain("disabled"); });
  it("pending create SSR has no wallet/points/bank controls or 0 amount", () => { const html = renderToStaticMarkup(createElement(SeaExpressPendingCreate, { busy: false, onBack: () => undefined, onCreate: () => undefined })); expect(html).toContain("送出海快待核對申請"); expect(html).toContain("不需匯款"); expect(html).toContain("也不會收取費用"); expect(html).not.toContain("NT$ 0"); expect(html).not.toContain('type="range"'); expect(html).not.toMatch(/錢包|積分|銀行帳號/); });
  it("REST both replay branches preserve explicit stored sea marker", () => {
    const route = web("server/appApiRoute.ts"), router = web("server/routers/shipments.ts");
    expect(route).toContain("const created = await caller.create({"); expect(route).toContain("ok(res, { ...created, appPaymentHandoff");
    expect(router).toContain("readShipmentCreateReplay"); expect(router).toContain("lockShipmentCreateReplay");
    expect(router.match(/return shipmentCreateReplayResult\(/g)?.length).toBeGreaterThanOrEqual(2);
    for (const breakdown of [pending, measured()]) {
      const result = shipmentCreateReplayResult({ id: 398, shipmentNo: "LH398", status: "PENDING_PAYMENT", totalCost: null, breakdownJson: breakdown } as any);
      expect(result).toMatchObject({ id: 398, replayed: true, ...seaPackingReplayFields(breakdown) });
      expect(result).toMatchObject({ mode: "sea_express", measurementStatus: breakdown.measurementStatus, requiresFinalPackingMeasurement: breakdown.requiresFinalPackingMeasurement });
    }
  });
  it("web create/detail/list have explicit pending guard; no null assertions", () => {
    const text = web("client/src/pages/dashboard/Shipments.tsx");
    expect(text).toContain('paymentMethod: "TRANSFER", usePoints: 0');
    expect(text).toMatch(/\bpackingPending\s*&&\s*\(?\s*<SeaExpressPendingCreate\b/); expect(text).toContain('preview && !packingPending && (');
    expect(text).toContain('packingPending={pending}'); expect(text).toMatch(/readPackingSnapshot\(s\.breakdownJson\)\?\.pending\s*&&\s*\(?\s*<SeaExpressShipmentSummary\b/); expect(text).not.toContain("preview.totalCost!");
    const conditions = { id: 398, expectedRevision: 7, expectedProofEventId: null, canSubmitProof: true, paymentMethod: "TRANSFER", packingPending: true };
    expect(usableProofConditions(conditions)).toBe(false);
    expect(() => createProofAttempt(conditions, "RBB_PENDING_PROOF", { accountId: 10, epoch: 1 })).toThrow("請重新讀取本單付款資格");
    const summary = feeSummaryForShipment({ breakdownJson: pending, totalCost: 0 }, true);
    expect(summary.total).toBeNull();
    const html = renderToStaticMarkup(createElement(FeeSummary, { summary })); expect(html).toContain("費用待確認"); expect(html).not.toContain("NT$ 0");
  });
  it("public list has no pending payment hint or fake-zero amount", () => { const text = readFileSync("/home/ubuntu/piggy-mobile-full/app/shipments.tsx", "utf8"); expect(text).toContain("readSeaExpressShipmentBreakdown(item.breakdownJson)?.requiresFinalPackingMeasurement ||"); expect(text).toContain('packingPending ? "待打包核對（尚無報價）" : money(total)'); });
  it("admin app actual form and typed permission-guarded API wired", () => { const screen = readFileSync("/home/ubuntu/piggy-admin-mobile/app/admin/shipments.tsx", "utf8"); const api = readFileSync("/home/ubuntu/piggy-admin-mobile/src/admin/adminApi.ts", "utf8"); expect(screen).toContain("<SeaExpressPackingForm"); expect(api).toContain('"shipments", "admin.shipments.confirmSeaExpressPacking", input, "POST"'); });
  it("quote PDF export/share remains wired and original prealert is retained, no imaginary new entry", () => {
    expect(web("client/src/pages/Quote.tsx")).toContain("<SeaExpressQuoteResults"); expect(web("client/src/components/SeaExpressQuoteResults.tsx")).toContain("generateQuotePdf");
    const home = web("client/src/pages/Home.tsx"); expect(home).toMatch(/import\s*\{\s*exportWHQuotePdf,\s*quoteDocumentLines\s*,?\s*\}\s*from\s*"@\/lib\/v402WH\/quoteDocument";/); expect(home).toContain('await exportWHQuotePdf({');
    const document = web("client/src/lib/v402WH/quoteDocument.ts"); expect(document).toContain('doc.save('); expect(document.match(/if \(!input.isCurrent\(\)\) return false/g)?.length).toBeGreaterThanOrEqual(3);
    const lines = quoteDocumentLines({ finalTotal: 100.25 }, { kind: "estimate", quoteNo: "Q398", shipmentNo: null, quotedAt: "2026-11-01T00:00:00Z", checkedAt: null, checkStatus: "estimated" }, undefined, new Date("2026-11-18T00:00:00Z")).join("\n");
    expect(lines).toContain("Q398"); expect(lines).toContain("不是付款保證"); expect(lines).toContain("文件產生日期"); expect(lines).not.toContain("伺服器");
    const calc = readFileSync("/home/ubuntu/piggy-mobile-full/app/calculator.tsx", "utf8"); expect(calc).toContain("Sharing.shareAsync"); expect(calc).toContain("Print.printToFileAsync"); expect(readFileSync("/home/ubuntu/piggy-mobile-full/app/package-prealert.tsx", "utf8")).toContain("export default");
  });
});

describe("V398 shipment printed PDF snapshot", () => {
  it("pending HTML no false zero, escapes untrusted shipment number", () => { const html = packingSnapshotHtml(pending, "<script>alert(1)</script>"); expect(html).toContain("尚無報價"); expect(html).not.toContain("NT$ 0"); expect(html).not.toContain("<script>"); });
  it("measured terminal PDF reads full max formula from snapshot", () => { const html = packingSnapshotHtml(measured(), "S398"); expect(html).toContain("max("); expect(html).toContain("NT$ 52/kg"); expect(html).toContain("實報實銷"); expect(html).toContain("本終包派送費 NT$ 100"); });
});

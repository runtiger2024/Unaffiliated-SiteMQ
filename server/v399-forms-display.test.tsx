import { describe, expect, it, vi, beforeEach } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { MeasurementGuide } from "../client/src/components/MeasurementGuide";
import { PrealertSteps } from "../client/src/components/PrealertSteps";
import { seaRateDisplay, seaFreightComparison, furnitureCostBasis, furnitureVolumeLine } from "../client/src/lib/seaRateDisplay";
import { seaExpressPackedUnitLines, seaExpressResultLines } from "../client/src/lib/seaExpressQuoteUi";
vi.mock("../client/src/components/RemoteDeliveryControls", () => ({ RemoteDeliveryNotice: () => React.createElement("p", null, "本機免責提示") }));
import { SeaExpressQuoteResults } from "../client/src/components/SeaExpressQuoteResults";
const pdf = vi.hoisted(() => ({ text: [] as string[], saved: [] as string[] }));
vi.mock("jspdf", () => ({ default: class {
  addFileToVFS() {} addFont() {} setFont() {} setFontSize() {} setTextColor() {} setFillColor() {} setDrawColor() {} setLineWidth() {} line() {} rect() {} roundedRect() {} addImage() {} addPage() {}
  text(value: string | string[]) { pdf.text.push(...(Array.isArray(value) ? value : [value])); }
  splitTextToSize(value: string) { return [value]; }
  save(value: string) { pdf.saved.push(value); }
} }));
vi.mock("qrcode", () => ({ default: { toDataURL: vi.fn(async () => "data:image/png;base64,LOCAL") } }));
import { generateQuotePdf } from "../client/src/lib/generateQuotePdf";
const rules = { volumeDivisor: 9000, caiVolumeDivisor: 9000, minWeightForFreeDelivery: 10, underweightDeliveryFee: 100, maxPackedWeight: 30, transferBoardThresholdCai: 10 };
// Deliberately mismatched candidate and DTO adopted amount: display must not become a second calculator.
const unit = { name: "真實量測示例", packedUnitId: "fixture-1", length: 90, width: 90, height: 10, weight: 9.99, volumetricWeight: 9, chargeableWeight: 9.99, chargeableBasis: "actual_weight" as const, ratePerKg: 55, freight: 777, deliveryFee: 100, total: 877, volumeCai: 9, rulesApplied: rules, transferBoardNotice: null };
const result: any = { ...rules, mode: "sea_express", packingUnit: "final_packed_unit", allItemsData: [unit], finalTotal: 999, totalFreight: 777, minimumCharge: 375, applyMinimum: false, finalFreight: 777, totalDeliveryFee: 100, remoteAreaRate: 0, totalVolumeCbm: 0.081, remoteFee: 0, ratePerKg: 55 };
beforeEach(() => { pdf.text.length = 0; pdf.saved.length = 0; });

describe("V399 F read-only form display (offline)", () => {
  it("renders real prealert steps with mandatory photo and selected warehouse, no fabricated action", () => {
    const html = renderToStaticMarkup(<PrealertSteps />);
    expect(html).toContain("物流號可先留白"); expect(html).toContain("商品照片必填"); expect(html).toContain("選擇有效倉庫"); expect(html).toContain("資料不足不能完成預報");
    expect(html).not.toMatch(/<button|play|匯入|影片/);
  });
  it.each(["furniture", "sea"] as const)("renders correct L/W/H cm and vertical H for %s", kind => {
    const html = renderToStaticMarkup(<MeasurementGuide kind={kind} />);
    expect(html).toContain("L 長（cm）"); expect(html).toContain("W 寬（cm）"); expect(html).toContain("H 高"); expect(html).toContain("H 是垂直高度");
    expect(html).toContain('d="M243 42 V122'); expect(html).toContain('role="img"');
    expect(html).toContain(kind === "sea" ? "包內商品規格／來源箱尺寸不能當作最後外箱" : "單箱材數先依適用規則無條件進位");
  });
  it("never replaces configured rates or conflates cai with kg", () => {
    const sea = seaRateDisplay({ pricingMode: "sea_express", category: { weightRate: 55 }, rules, minimumCharge: 375 });
    expect(sea.summary).toContain("NT$55/kg"); expect(sea.details.join(" ")).toContain("÷9,000＝材積重 kg"); expect(sea.details.join(" ")).toContain("單位是材，不是 kg"); expect(sea.details.join(" ")).toContain("NT$375");
    const furniture = seaRateDisplay({ pricingMode: "sea_furniture", category: { weightRate: 17, volumeRate: 29 }, furnitureConstants: { VOLUME_DIVISOR: 22222, CBM_TO_CAI_FACTOR: 42, MINIMUM_CHARGE: 456 } });
    expect(furniture.details.join(" ")).toContain("22,222"); expect(furniture.details.join(" ")).toContain("CBM×42"); expect(furniture.details.join(" ")).toContain("NT$456");
    expect(seaRateDisplay({ pricingMode: "sea_express", category: {} }).summary).toContain("待確認");
  });
  it("shows both unrounded reference fees but obeys DTO basis/freight without mutation or cai", () => {
    const original = JSON.stringify(unit);
    const comparison = seaFreightComparison(unit);
    expect(comparison.actualReference).toBeCloseTo(549.45); expect(comparison.volumetricReference).toBe(495); expect(comparison.freight).toBe(777); expect(comparison.basis).toBe("actual_weight");
    expect(comparison.lines.join(" ")).toContain("兩項參考費不是相加"); expect(JSON.stringify(unit)).toBe(original);
    const deliberatelyDifferentBasis = seaFreightComparison({ ...unit, chargeableBasis: "volumetric_weight" });
    expect(deliberatelyDifferentBasis.lines[2]).toContain("採用材積重"); expect(deliberatelyDifferentBasis.freight).toBe(777);
  });
  it("real sea results render both candidate panels, DTO adopted badge, charges and existing PDF/copy/share actions", () => {
    const html = renderToStaticMarkup(<SeaExpressQuoteResults result={result} rules={rules as any} quoteId={99} isQuoteCurrent={() => true} />);
    expect(html).toContain("同公斤單價的兩項參考費"); expect(html).toContain("整包實重參考費：9.99 kg"); expect(html).toContain("材積重參考費：9 kg"); expect(html).toContain("本包運費 NT$777"); expect(html).toContain("採整包實重");
    expect(html).toContain("匯出海快預估 PDF"); expect(html).toContain("LINE 分享"); expect(html).toContain("複製／分享明細"); expect(html).toContain("整筆低消 NT$375");
    expect(html).not.toMatch(/沿用既有|source|快照|本版|工程報告/);
  });
  it("preserves per-unit thresholds, actual dto delivery and transfer fee disclaimer in copied/PDF lines", () => {
    const lines = seaExpressPackedUnitLines(unit as any, 0).join(" ");
    expect(lines).toContain("NT$549.45"); expect(lines).toContain("NT$495"); expect(lines).toContain("本包運費 NT$777"); expect(lines).toContain("< 10kg"); expect(lines).toContain("等於門檻不加"); expect(lines).toContain("30kg"); expect(lines).toContain("非固定費、非必收");
    expect(lines).not.toMatch(/沿用既有|source|快照|本版|工程報告/);
    expect(seaExpressResultLines({ ...result, allItemsData: [], finalTotal: null }).join(" ")).toContain("待最後打包量測");
  });
  it("uses actual attached furniture rules, both ceil paths, no guessed historical divisor and equal fee wording", () => {
    expect(furnitureVolumeLine({ calcMethod: "dimensions", length: 30, width: 40, height: 50, singleVolume: 3 }, { VOLUME_DIVISOR: 22222 })).toContain("22,222＝3 材（無條件進位）");
    expect(furnitureVolumeLine({ calcMethod: "cbm", cbm: 0.1, singleVolume: 5 }, { CBM_TO_CAI_FACTOR: 42 })).toContain("CBM × 42＝5 材（無條件進位）");
    expect(furnitureVolumeLine({ calcMethod: "dimensions", singleVolume: 3 })).not.toMatch(/28,317|35.3/);
    expect(furnitureCostBasis(420, 420)).toBe("重量費／材積費同額");
  });
  it("executes real PDF with all IO mocked and same sea candidate text; stale exports never save", async () => {
    vi.stubGlobal("window", { location: { origin: "https://example.invalid" } });
    vi.stubGlobal("fetch", vi.fn(async () => ({ arrayBuffer: async () => new ArrayBuffer(0), blob: async () => new Blob([]) })));
    vi.stubGlobal("FileReader", class { result = "data:image/png;base64,LOCAL"; onloadend?: () => void; readAsDataURL() { this.onloadend?.(); } });
    await generateQuotePdf({ result, rules, quoteId: 99 });
    expect(pdf.text.join(" ")).toContain("整包實重參考費：9.99 kg × NT$55/kg＝NT$549.45"); expect(pdf.text.join(" ")).toContain("材積重參考費：9 kg × NT$55/kg＝NT$495"); expect(pdf.text.join(" ")).toContain("本包運費 NT$777"); expect(pdf.text.join(" ")).toContain("不是正式付款依據"); expect(pdf.saved).toHaveLength(1);
    await generateQuotePdf({ result, rules, isCurrent: () => false }); expect(pdf.saved).toHaveLength(1);
  });
  it("real furniture PDF reads quote-attached rules only and does not guess missing historical constants", async () => {
    vi.stubGlobal("window", { location: { origin: "https://example.invalid" } });
    vi.stubGlobal("fetch", vi.fn(async () => ({ arrayBuffer: async () => new ArrayBuffer(0), blob: async () => new Blob([]) })));
    vi.stubGlobal("FileReader", class { result = "data:image/png;base64,LOCAL"; onloadend?: () => void; readAsDataURL() { this.onloadend?.(); } });
    const furniture = { finalTotal: 420, remoteFee: 0, allItemsData: [{ name: "家具", quantity: 1, calcMethod: "cbm", cbm: 0.1, singleWeight: 42, singleVolume: 5, totalVolume: 5, totalWeight: 42, rateInfo: { volumeRate: 84, weightRate: 10 }, itemWeightCost: 420, itemVolumeCost: 420, itemFinalCost: 420 }] };
    await generateQuotePdf({ result: furniture, rules: { CBM_TO_CAI_FACTOR: 42 } });
    expect(pdf.text.join(" ")).toContain("CBM × 42＝5 材（無條件進位）"); expect(pdf.text.join(" ")).toContain("重量費／材積費同額"); expect(pdf.text.join(" ")).not.toMatch(/35.3|28,317/);
    pdf.text.length = 0;
    await generateQuotePdf({ result: furniture, rules: {} });
    expect(pdf.text.join(" ")).toContain("單箱材數：5 材"); expect(pdf.text.join(" ")).not.toMatch(/35.3|28,317/);
  });
  it("baseline pricing and guard functions remain unchanged in owned files", () => {
    const quote = readFileSync("client/src/pages/Quote.tsx", "utf8");
    const baseline = readFileSync("/home/ubuntu/reports/v399/forms-baseline/Quote.tsx", "utf8");
    const select = (s: string) => s.slice(s.indexOf("  const handleCalculate"), s.indexOf("\n  return (", s.indexOf("  const handleCalculate")));
    const before = select(baseline);
    const after = select(quote);
    expect(before).toContain('toast.error(err.message || "計算失敗，請檢查輸入")');
    expect(after).toContain('toast.error(safeOperationError(err))');
    expect(after.replace('toast.error(safeOperationError(err))', 'toast.error(err.message || "計算失敗，請檢查輸入")')).toBe(before);
    const sea = readFileSync("client/src/lib/seaExpressQuoteUi.ts", "utf8");
    const seaBaseline = readFileSync("/home/ubuntu/reports/v399/forms-baseline/seaExpressQuoteUi.ts", "utf8");
    expect(sea.slice(sea.indexOf("export function buildEstimatedPackedUnits"), sea.indexOf("export function seaExpressRuleLines"))).toBe(seaBaseline.slice(seaBaseline.indexOf("export function buildEstimatedPackedUnits"), seaBaseline.indexOf("export function seaExpressRuleLines")));
  });
});

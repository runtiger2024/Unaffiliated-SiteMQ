import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { seaExpressCustomerNotice as webNotice, seaExpressRuleLines } from "../client/src/lib/seaExpressQuoteUi";
import { seaExpressCustomerNotice as appNotice, seaExpressRuleCopy } from "../../piggy-mobile-full/src/calculator/seaExpressQuote";
import { DEFAULT_SEA_EXPRESS_RULES } from "../shared/seaExpress";
import { customerFeeDocumentHtml, estimateFeeDocument } from "../../piggy-mobile-full/src/calculator/customerFeeDocument";
import { estimateFeeSummary } from "../../piggy-mobile-full/src/calculator/customerFeeSummary";
import { packedUnitDisplayLines } from "../../piggy-mobile-full/src/calculator/seaFreightDisplay";
import { calculateSeaExpressPackedUnit } from "../../piggy-mobile-full/src/calculator/seaExpress";
import { rwfdFunction, rwfdText } from "./RWFD-test-helper";

const source = (relative: string) => readFileSync(fileURLToPath(new URL(relative, import.meta.url)), "utf8");

describe("V398 sea-express customer copy, without changing pricing", () => {
  it.each([true, false])("web and app notices agree for hasPrice=%s", hasPrice => {
    expect(webNotice(hasPrice)).toBe(appNotice(hasPrice));
    expect(webNotice(hasPrice)).toContain("含包材總重量");
    expect(webNotice(hasPrice)).toContain(hasPrice ? "預估" : "待倉庫量測");
    expect(webNotice(hasPrice)).not.toMatch(/伺服器|版本|快照|原入口設定|保留原有/);
  });
  it("both rule helpers preserve dynamic weight and fee reminders", () => {
    for (const text of [seaExpressRuleLines(DEFAULT_SEA_EXPRESS_RULES, 52).join("\n"), seaExpressRuleCopy(DEFAULT_SEA_EXPRESS_RULES, 52).join("\n")]) {
      expect(text).toContain("9000");
      expect(text).toContain("10kg");
      expect(text).toContain("100");
      expect(text).toContain("30kg");
      expect(text).toContain("轉板");
      expect(text).not.toMatch(/保留原有|原入口設定|沿既有進位規則/);
    }
  });
  it("app result and PDF use customer notice, not raw API notice", () => {
    const line = calculateSeaExpressPackedUnit({ packingUnit: "final_packed_unit", measurementStatus: "measured", weight: 8, length: 30, width: 30, height: 30 }, DEFAULT_SEA_EXPRESS_RULES, 52);
    const result: any = { ...DEFAULT_SEA_EXPRESS_RULES, mode: "sea_express", allItemsData: [{ ...line, name: '<img src=x onerror="raw">', packedUnitId: "terminal-1" }], finalTotal: 999, totalFreight: line.freight, finalFreight: line.freight, minimumCharge: 375, totalDeliveryFee: line.deliveryFee, remoteFee: 0, totalActualWeight: 8, sourceTotalActualWeight: 8, packingNotice: "RAW_API_伺服器_NOTICE" };
    const card = rwfdFunction("/home/ubuntu/piggy-mobile-full/app/calculator.tsx", "SeaExpressResultCard", { PiggyCard: "Card", PiggyNotice: "Notice", PiggyButton: "Button", Text: "Text", View: "View", styles: {}, seaExpressCustomerNotice: appNotice, packedUnitDisplayLines });
    expect(rwfdText(card({ result, onSharePdf: () => undefined, pdfSharing: false }))).toContain(appNotice(true));
    expect(rwfdText(card({ result, onSharePdf: () => undefined, pdfSharing: false }))).not.toContain(result.packingNotice);
    const summary = estimateFeeSummary(result);
    const html = customerFeeDocumentHtml(summary, estimateFeeDocument(398, "2026-11-17T10:00:00Z"), new Date("2026-11-18T10:00:00Z"), { address: "100 台北市完整地址5樓", delivery: { source: "manual", label: "一般地區", rate: 1200 } as any, calculationResult: result });
    expect(html).toContain(appNotice(true));
    expect(html).not.toContain(result.packingNotice); expect(html).not.toMatch(/伺服器|版本|快照|原入口設定|保留原有/);
    expect(html).toContain("&lt;img src=x onerror=&quot;raw&quot;&gt;"); expect(html).not.toContain('<img src=x');
    expect(html).toContain("新竹貨運如收取轉板費"); expect(html).toContain("非固定費、非必收"); expect(html).toContain("手動選擇"); expect(html).toContain("100 台北市完整地址5樓"); expect(html).toContain("每方起價");
    expect(html).toContain("9000"); expect(html).toContain("10kg"); expect(html).toContain("30kg"); expect(html).toContain("不是正式付款依據");

  });
  it("web result and exported lines do not present API engineering notices", () => {
    const text = source("../client/src/lib/seaExpressQuoteUi.ts");
    expect(text).toContain("seaExpressCustomerNotice(typeof result.finalTotal");
    expect(text).not.toContain('const lines = ["海快包裹預估報價（非正式結算）", result.packingNotice]');
    expect(text).not.toContain("保留原有整筆低消");
  });
});

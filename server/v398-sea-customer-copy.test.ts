import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { seaExpressCustomerNotice as webNotice, seaExpressRuleLines } from "../client/src/lib/seaExpressQuoteUi";
import { seaExpressCustomerNotice as appNotice, seaExpressRuleCopy } from "../../piggy-mobile-full/src/calculator/seaExpressQuote";
import { DEFAULT_SEA_EXPRESS_RULES } from "../shared/seaExpress";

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
    const text = source("../../piggy-mobile-full/app/calculator.tsx");
    expect(text).toContain("seaExpressCustomerNotice(hasPrice)");
    expect(text).toContain("escapeQuoteHtml(seaExpressCustomerNotice");
    expect(text).not.toContain("{result.packingNotice}");
    expect(text).not.toContain("${escapeQuoteHtml(result.packingNotice)}");
    expect(text).not.toContain("整筆低消與偏遠規則維持原入口設定");
    expect(text).toContain("新竹貨運收取轉板費");
  });
  it("web result and exported lines do not present API engineering notices", () => {
    const text = source("../client/src/lib/seaExpressQuoteUi.ts");
    expect(text).toContain("seaExpressCustomerNotice(typeof result.finalTotal");
    expect(text).not.toContain('const lines = ["海快包裹預估報價（非正式結算）", result.packingNotice]');
    expect(text).not.toContain("保留原有整筆低消");
  });
});

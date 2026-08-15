import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

const source = readFileSync(resolve(__dirname, "../client/src/pages/admin/AdminShipments.tsx"), "utf-8");

describe("V95：管理端 react-to-print 列印流程", () => {
  it("單筆與批次列印均使用 react-to-print 的內容引用，而非直接呼叫 window.print", () => {
    expect(source).toContain('import { useReactToPrint } from "react-to-print"');
    expect(source.match(/useReactToPrint\(\{/g)?.length).toBeGreaterThanOrEqual(2);
    expect(source.match(/contentRef: printRef/g)?.length).toBeGreaterThanOrEqual(2);
    expect(source).not.toContain("window.print(");
  });

  it("列印樣式避免表格列拆頁，批次每筆集運單實際套用 shipment-block 分頁規則", () => {
    expect(source).toContain("tr { break-inside: avoid; page-break-inside: avoid; }");
    expect(source).toContain(".shipment-block { break-inside: avoid; page-break-inside: avoid; break-after: page; page-break-after: always;");
    expect(source).toContain('className="shipment-block"');
    expect(source).toContain(".shipment-block:last-child { break-after: auto; page-break-after: avoid; }");
  });

  it("批次報關列印使用系統 LOGO，保留專業的標頭與列印日期資訊", () => {
    expect(source).toContain('alt="小跑豬"');
    expect(source).toContain("小跑豬物流 — 批量報關清單");
    expect(source).toContain("列印日期：");
  });
});

import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { describe, expect, it, vi } from "vitest";
import * as display from "../client/src/lib/seaRateDisplay";
import { seaExpressPackedUnitLines } from "../client/src/lib/seaExpressQuoteUi";
import { estimateFeeSummary } from "../shared/customerFeeSummary";
import * as sea from "../shared/seaExpress";
import * as copy from "../shared/remoteDeliveryCustomerCopy";
import { billingCategoryTone } from "../shared/billingCategoryDisplay";
import { quoteExportIsCurrent } from "../client/src/lib/quoteTemplate";

// Compile real presentation declarations, replacing only hooks/hosts. No browser, DB or network.
const element = (type: unknown, props: any): any => typeof type === 'function' ? type(props) : ({ type, props });
const jsx = { jsx: element, jsxs: element };
const nodes = (value: any): any[] => !value ? [] : Array.isArray(value) ? value.flatMap(nodes) : value.props ? [value, ...nodes(value.props.children)] : [];
const text = (value: any): string => value == null || typeof value === "boolean" ? "" : Array.isArray(value) ? value.map(text).join("") : typeof value === "object" ? text(value.props?.children) : String(value);
function compile(name: string, bindings: Record<string, unknown> = {}, file = "../client/src/pages/Home.tsx") {
  const path = process.env.FOLLOWUP_BASELINE_SOURCE && file.endsWith("Home.tsx") ? process.env.FOLLOWUP_BASELINE_SOURCE : new URL(file, import.meta.url);
  const source = ts.createSourceFile("presentation.tsx", readFileSync(path, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const declaration = source.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === name)!;
  const hosts: Record<string, string> = {};
  function visit(node: ts.Node) { if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && ts.isIdentifier(node.tagName)) hosts[node.tagName.text] = node.tagName.text; ts.forEachChild(node, visit); }
  visit(declaration);
  const categoryContent = Object.hasOwn(hosts, 'BillingCategoryContent') ? { BillingCategoryContent: compile('BillingCategoryContent') } : {};
  const code = ts.transpileModule(declaration.getText(source), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const module = { exports: {} as any };
  runInNewContext(`${code}\nmodule.exports.fn = ${name};`, { module, exports: module.exports, require: (id: string) => { if (id === "react/jsx-runtime") return jsx; throw new Error(`FORBIDDEN_IMPORT:${id}`); }, ...hosts,
    useState: () => [false, vi.fn()], useLanguage: () => ({ t: (x: string) => x }), billingCategoryTone, quoteExportIsCurrent, ...display, ...categoryContent, ...bindings });
  return module.exports.fn;
}
const categories = {
  cat_private_a: { name: "後台家具名稱", description: "沙發、收納櫃", weightRate: 17.25, volumeRate: 139 },
  cat_private_b: { name: "後台海快名稱", description: "衣物、小型用品", pricingMode: "sea_express", weightRate: 53, volumeRate: 0 },
};
const item = { id: 1, name: "合成商品", type: "cat_private_a", calcMethod: "dimensions", length: 30, width: 40, height: 50, weight: 2, quantity: 2, cbm: 0 };
const result = () => ({ allItemsData: [{ ...item, rateInfo: categories.cat_private_a, singleWeight: 2, singleVolume: 3, totalVolume: 6, totalWeight: 4, itemWeightCost: 69, itemVolumeCost: 834, itemFinalCost: 834 }], initialSeaFreightCost: 834, finalSeaFreightCost: 1000, minimumCharge: 1000, remoteAreaRate: 137, remoteFee: 23, totalCbm: 0.1667, totalOverweightFee: 71, totalOversizedFee: 89, oversizedTier: { threshold: 250 }, overweightLimit: 80, finalTotal: 1183 });
const results = (value: any, rules: any = { VOLUME_DIVISOR: 27000, CBM_TO_CAI_FACTOR: 36 }) => {
  const navigate = vi.fn(), exportPdf = vi.fn();
  const ResultsDisplay = compile("ResultsDisplay", { useAuth: () => ({ isAuthenticated: true }), useLocation: () => ["/", navigate], useWHSession: () => ({}), isCurrentWebSession: () => true, quoteDocumentLines: () => ["synthetic share"], exportWHQuotePdf: exportPdf, toast: { success: vi.fn(), error: vi.fn() } });
  const tree = ResultsDisplay({ result: value, rules, customerFeeSummary: estimateFeeSummary(value) });
  return { tree, navigate, exportPdf };
};

describe("14:48 true website presentation with synthetic admin rates", () => {
  it("dropdown displays admin names, permitted contents and both rates, never engineering IDs", () => {
    const before = JSON.stringify(categories), onUpdate = vi.fn();
    const Input = compile("ItemInput");
    const tree = Input({ item, index: 0, categories, categoryOrder: ["cat_private_b"], onUpdate, onRemove: vi.fn(), canRemove: false });
    const options = nodes(tree).filter(n => n.type === "SelectItem" && n.props.value in categories);
    expect(options.map(n => n.props.value)).toEqual(["cat_private_b", "cat_private_a"]);
    for (const option of options) { const cat = categories[option.props.value as keyof typeof categories]; expect(text(option)).toContain(cat.name); expect(text(option)).toContain(cat.description); expect(text(option)).toContain(`NT$${cat.weightRate}/kg`); expect(text(option)).toContain(`NT$${cat.volumeRate}/材`); }
    expect(text(tree)).not.toContain("cat_private");
    expect(text(nodes(tree).find(n => n.props["aria-label"] === "所選分類說明"))).toContain("沙發、收納櫃");
    nodes(tree).find(n => n.type === "Select").props.onValueChange("cat_private_b");
    expect(onUpdate).toHaveBeenCalledWith(1, { type: "cat_private_b" });
    expect(JSON.stringify(categories)).toBe(before);
  });
  it("unknown selected category does not expose its ID or fabricate a rate", () => {
    const Input = compile("ItemInput"); const tree = Input({ item: { ...item, type: "cat_removed" }, index: 0, categories, categoryOrder: [], onUpdate: vi.fn(), onRemove: vi.fn(), canRemove: false });
    expect(text(tree)).not.toContain("cat_removed"); expect(text(nodes(tree).find(n => n.props['aria-label'] === '所選分類說明'))).toContain('分類名稱待確認');
    expect(nodes(tree).find(n => n.type === 'SelectValue').props.placeholder).toBe('請選擇商品分類');
  });
  it.each([[0, 0, "NT$0/kg", "NT$0/材"], [undefined, NaN, "費率待確認", "費率待確認"]])("category text preserves zero and fails closed on absent/nonfinite display rates", (weightRate, volumeRate, weight, volume) => {
    const line = display.calculatorCategoryText({ name: "合成", weightRate: weightRate as number, volumeRate: volumeRate as number }); expect(line).toContain(weight); expect(line).toContain(volume); expect(line).toContain("可運內容待確認");
  });
  it("rate table restores sea-express permitted-content description as returned", () => {
    const Table = compile("RateTable", { ...sea, useState: () => [true, vi.fn()], getCatColor: () => ({}), seaExpressRuleLines: () => [] });
    const tree = Table({ categories, categoryOrder: ["cat_private_b"], seaRules: { ...sea.DEFAULT_SEA_EXPRESS_RULES, enabled: true }, minimumCharge: 277, constants: {} });
    expect(text(tree)).toContain("可運內容：衣物、小型用品"); expect(text(tree)).toContain("cm³"); expect(text(tree)).not.toContain("cat_private");
  });
  it("furniture results use returned divisor and ceil semantics, not hardcoded 28317/35.3", () => {
    const value = result(), before = JSON.stringify(value); const h = results(value);
    for (const part of ["27,000", "cm³", "无條件進位".replace("无", "無"), "材積費", "重量費", "採用", "834", "超重費", "超長／超材尺寸費", "偏遠地區派送費", "1183".replace("1183", "1,183"), "PDF", "分享", "前往包裹預報"]) expect(text(h.tree)).toContain(part);
    expect(text(h.tree)).not.toContain("28,317"); expect(text(h.tree)).not.toContain("35.3");
    expect(JSON.stringify(value)).toBe(before);
    nodes(h.tree).find(n => n.type === "Button" && text(n) === "前往包裹預報").props.onClick(); expect(h.navigate).toHaveBeenCalledWith("/dashboard/packages?prealert=1"); expect(h.exportPdf).not.toHaveBeenCalled();
  });
  it("CBM formula uses snapshot factor and the standard snapshot shows cm3/28317 only when supplied", () => {
    const value = result(); value.allItemsData[0].calcMethod = "cbm"; value.allItemsData[0].cbm = 0.08;
    expect(text(results(value).tree)).toContain("0.08 CBM × 36");
    const line = display.furnitureVolumeLine(item, { VOLUME_DIVISOR: 28317 }); expect(line).toContain("28,317"); expect(line).toContain("cm³");
    expect(display.furnitureVolumeLine(item, {})).not.toContain("28,317");
  });
  it("zero surcharge rows remain explicit; unknown remote fee is not zero", () => {
    const value: any = result(); value.totalOverweightFee = 0; value.totalOversizedFee = 0; value.remoteFee = null;
    const line = text(results(value).tree); expect(line).toContain("超重費$0（未觸發）"); expect(line).toContain("超長／超材尺寸費$0（未觸發）"); expect(line).toContain("待確認（不是零元）");
  });
  it("result category missing name never falls back to engineering ID", () => {
    const value: any = result(); delete value.allItemsData[0].rateInfo; value.allItemsData[0].type = "cat_secret"; const line = text(results(value).tree); expect(line).toContain("分類名稱待確認"); expect(line).not.toContain("cat_secret"); expect(line).toContain("待確認");
  });
  it("saved customer summary stays authoritative and surcharge rows do not rebuild the quote", () => {
    const value = result(); const summary = estimateFeeSummary(value); expect(summary.total).toBe(value.finalTotal); expect(summary.reconciliation).toBe("matched"); expect(summary.rows.filter(r => r.kind === "surcharge").map(r => r.amount)).toEqual([71, 89]);
    expect(display.furnitureCostBasis(10, 10)).toContain("同額"); expect(display.furnitureCostBasis(11, 10)).toContain("重量費");
  });
  it.each([9000, 8100])("sea express uses dynamic cm3/%d chargeable kg and both same-kg rate references", volumeDivisor => {
    const unit: any = { packedUnitId: "synthetic", name: "合成終包", length: 30, width: 30, height: 30, weight: 2, volumetricWeight: 27000 / volumeDivisor, chargeableWeight: 27000 / volumeDivisor, chargeableBasis: "volumetric_weight", ratePerKg: 53, freight: 159, deliveryFee: 71, volumeCai: 1, total: 230, rulesApplied: { ...sea.DEFAULT_SEA_EXPRESS_RULES, volumeDivisor } };
    const before = JSON.stringify(unit), lines = seaExpressPackedUnitLines(unit, 0).join("\n");
    for (const part of [`÷ ${volumeDivisor}`, "kg", "整包實重參考費", "材積重參考費", "NT$53/kg", "採用", "不是相加"]) expect(lines).toContain(part);
    expect(JSON.stringify(unit)).toBe(before);
  });
  it("existing manual delivery control is an accessible dropdown preserving selection and auto restore", () => {
    const onManualChange = vi.fn(), restore = vi.fn();
    const Controls = compile("RemoteDeliveryControls", { ...copy }, "../client/src/components/RemoteDeliveryControls.tsx");
    const tree = Controls({ id: "synthetic-delivery", options: [{ id: "normal", areaName: "一般地區", label: "一般地區", level: "normal", fee: 0 }, { id: "paid", areaName: "合成偏遠", label: "合成偏遠", level: "remote_1", fee: 137 }], manualId: "paid", decision: { status: "ready", source: "manual", fee: 137, label: "合成偏遠" }, onManualChange, onRestoreAuto: restore });
    const select = nodes(tree).find(n => n.type === "Select"); expect(select.props.value).toBe("paid"); select.props.onValueChange("normal"); expect(onManualChange).toHaveBeenCalledWith("normal");
    expect(nodes(tree).find(n => n.type === "SelectTrigger").props.id).toBe("synthetic-delivery"); nodes(tree).find(n => n.type === "Button").props.onClick(); expect(restore).toHaveBeenCalledOnce();
  });
});

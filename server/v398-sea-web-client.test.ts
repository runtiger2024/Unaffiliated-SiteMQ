import { createRWFRequire, RWFSourceHooks } from "./RWF-test-helper";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { HomeServiceHub } from "../client/src/components/v399HomeHub";
import { WarehousePicker } from "../client/src/components/WarehousePicker";
import { PrealertSteps } from "../client/src/components/PrealertSteps";
import { MeasurementGuide } from "../client/src/components/MeasurementGuide";
import * as packagePhotos from "../client/src/components/PackagePhoto";
import * as photoDisplay from "../client/src/lib/packagePhotoDisplay";
import * as statusMaps from "../client/src/lib/statusMaps";
import * as format from "../client/src/lib/format";
import * as packageQuickFilter from "../client/src/lib/packageQuickFilter";
import type { TrpcContext } from "./_core/context";
import { DEFAULT_SEA_EXPRESS_RULES, resolveSeaExpressRules } from "../shared/seaExpress";
import { buildEstimatedPackedUnits, emptyPackedUnit, formatQuoteTotal, isFinalPackedSeaExpressResult, seaExpressRuleLines, seaExpressResultLines, type PackedUnitDraft, type QuoteCategory } from "../client/src/lib/seaExpressQuoteUi";
import { SeaExpressPackingFields } from "../client/src/components/SeaExpressPackingFields";
import { SeaExpressQuoteResults } from "../client/src/components/SeaExpressQuoteResults";
import { REMOTE_DELIVERY_DISCLAIMER } from "../shared/remoteDeliveryConfig";
const state = vi.hoisted(() => ({ config: {} as Record<string, unknown>, quotes: [] as unknown[], pdfText: vi.fn(), pdfSave: vi.fn(), qr: vi.fn(), calculate: vi.fn() }));
const dbMocks = vi.hoisted(() => ({
  getDb: vi.fn(async () => undefined),
  getSettingByKey: vi.fn(async (key: string) => key === "rates_config" ? { value: state.config } : null),
  upsertSetting: vi.fn(async () => undefined),
  createQuoteWithDate: vi.fn(async (input: unknown) => { state.quotes.push(structuredClone(input)); return { id: 398, createdAt: new Date("2026-11-17T00:00:00Z") }; }),
  createQuote: vi.fn(async (input: unknown) => { state.quotes.push(structuredClone(input)); return 398; }),
  getQuoteById: vi.fn(async () => null),
  getUserPermissions: vi.fn(async () => [] as string[]),
  withTransaction: vi.fn(() => { throw new Error("UNEXPECTED_DB_TRANSACTION"); }),
}));
vi.mock("./db", () => dbMocks);
vi.mock("./db.ts", () => dbMocks);
vi.mock("./_core/sdk", () => ({ sdk: {} }));
vi.mock("@/lib/trpc", () => ({ trpc: { calculator: {
  config: { useQuery: () => ({ data: state.config, isLoading: false }) },
  calculateSea: { useMutation: () => ({ mutateAsync: state.calculate }) },
} } }));
vi.mock("@/contexts/LanguageContext", () => ({ useLanguage: () => ({ t: (value: string) => value }) }));
vi.mock("wouter", () => ({ useLocation: () => ["/quote", vi.fn()] }));
vi.mock("@/components/SEOHead", () => ({ default: () => null }));
vi.mock("qrcode", () => ({ default: { toDataURL: state.qr } }));
vi.mock("jspdf", () => ({ default: class {
  constructor() {
    return new Proxy({}, { get(_target, property) {
      if (property === "text") return state.pdfText;
      if (property === "save") return state.pdfSave;
      if (property === "splitTextToSize") return (value: string) => [value];
      return () => undefined;
    } });
  }
} }));
import { calculatorRouter } from "./routers/calculator";
import { generateQuotePdf } from "../client/src/lib/generateQuotePdf";
import Quote from "../client/src/pages/Quote";
const categories: Record<string, QuoteCategory> = {
  general: { name: "海快中文類別", description: "", color: "amber", pricingMode: "sea_express", weightRate: 52, volumeRate: 375 },
  furniture: { name: "家具", description: "", weightRate: 20, volumeRate: 130 },
};
const sources = [
  { id: 7, name: "包內衣物", type: "general", weight: 4, quantity: 1, length: 200, width: 200, height: 200 },
  { id: 9, name: "包內書籍", type: "general", weight: 4, quantity: 1, length: 200, width: 200, height: 200 },
];
const measuredDraft = (overrides: Partial<PackedUnitDraft> = {}): PackedUnitDraft => ({ ...emptyPackedUnit(1), length: 30, width: 30, height: 30, weight: 8, ...overrides });
let ip = 0;
const unexpectedAssetUrls: string[] = [];
function caller() {
  return calculatorRouter.createCaller({ user: null, req: { headers: {}, ip: `v398-web-${++ip}` } as TrpcContext["req"], res: {} as TrpcContext["res"] } satisfies TrpcContext);
}
function units(drafts = [measuredDraft()], categoryRoute = true) {
  return buildEstimatedPackedUnits(drafts, sources, categories, DEFAULT_SEA_EXPRESS_RULES, categoryRoute);
}
const texts = () => state.pdfText.mock.calls.flatMap(call => Array.isArray(call[0]) ? call[0] : [call[0]]).join("\n");
const jsxRuntime = { jsx: (type: unknown, props: any) => ({ type, props }), jsxs: (type: unknown, props: any) => ({ type, props }) };
// Keep the real hub and its event closures, but execute its hooks under React's SSR dispatcher.
// Initial render/navigation is this legacy scope; feedback lifecycle has dedicated V401 coverage.
function renderHomeServiceHub(props: Parameters<typeof HomeServiceHub>[0]) {
  let hub: ReturnType<typeof HomeServiceHub> | undefined;
  function Harness() { hub = HomeServiceHub(props); return hub; }
  renderToStaticMarkup(createElement(Harness));
  if (!hub) throw new Error("LEGACY_HOME_HUB_NOT_RENDERED");
  return hub;
}
// Real destination TSX and event closures; only external RPC/upload and host UI are exact mocks.
function prealertDialogHarness() {
  let cursor = 0;
  const values: any[] = [];
  const effects: Array<() => void> = [];
  const hooks = {
    useState(initial: any) { const i = cursor++; if (!(i in values)) values[i] = typeof initial === "function" ? initial() : initial; return [values[i], (next: any) => { values[i] = typeof next === "function" ? next(values[i]) : next; }]; },
    useRef(initial: any) { const i = cursor++; if (!(i in values)) values[i] = { current: initial }; return values[i]; },
    useMemo: (fn: () => unknown) => fn(), useEffect: (fn: () => void) => effects.push(fn),
  };
  const create = vi.fn(async () => ({id:398})); const error = vi.fn();
  const warehouses = [{ id: 3, name: "QA有效倉", recipient: "QA收件人", phone: "QA電話", postalCode: "QA", address: "QA倉庫地址", isDefault: false }];
  const windowHost = { location: { href: "https://example.test/dashboard/packages?prealert=1&keep=fixture#draft" }, history: { state: { fixture: true }, replaceState: vi.fn() } };
  const hostUi = { Card: "section", CardContent: "div", Button: "button", Input: "input", Label: "label", Textarea: "textarea", Checkbox: "checkbox", Select: "select", SelectContent: "div", SelectItem: "option", SelectTrigger: "div", SelectValue: "span", Dialog: "dialog", DialogContent: "div", DialogHeader: "header", DialogTitle: "h2", DialogTrigger: "span", DialogFooter: "footer", DialogClose: "span", DialogDescription: "p" };
  const icons = Object.fromEntries(["Package", "Plus", "Loader2", "Trash2", "Edit", "AlertTriangle", "Weight", "Ruler", "Eye", "ExternalLink", "Boxes", "Search", "CheckCircle2", "PackageSearch", "Image", "Truck", "ShieldAlert"].map(name => [name, "i"]));
  const imports: Record<string, unknown> = {
    react: hooks, "react/jsx-runtime": jsxRuntime, wouter: { useSearch: () => "?prealert=1&keep=fixture" }, "lucide-react": icons,
    "@/contexts/LanguageContext": { useLanguage: () => ({ t: (value: string) => value }) },
    "@/lib/packageQuickFilter": packageQuickFilter,
    "@/lib/packagePhotoDisplay": photoDisplay, "@/components/PackagePhoto": packagePhotos,
    "@/components/UserDashboardLayout": { default: "main" }, "@/components/WarehousePicker": { WarehousePicker },
    "@/components/ui/card": hostUi, "@/components/ui/button": hostUi, "@/components/ui/input": hostUi, "@/components/ui/label": hostUi, "@/components/ui/dialog": hostUi, "@/components/ui/textarea": hostUi, "@/components/ui/checkbox": hostUi, "@/components/ui/select": hostUi,
    "./Shipments": { CreateShipmentWizard: "div" }, sonner: { toast: { error, success: vi.fn() } },
    "@/components/PrealertSteps": { PrealertSteps }, "@/components/MeasurementGuide": { MeasurementGuide },
    "@/components/ImageUpload": { ImageUpload: "offline-image-upload" },
    "@/components/StatusBadge": { StatusBadge: "span", PaginationBar: "nav" }, "@/lib/statusMaps": statusMaps,
    "@/hooks/useBillingCategoryLabel": { useBillingCategoryLabel: () => (value: string) => value }, "@/lib/format": format,
    "@/lib/trpc": { trpc: {
      public: { getDisclaimer: { useQuery: () => ({ data: { clauses: [] }, isLoading: false }) } },
      useUtils: () => ({ packages: { list: { invalidate: vi.fn() } } }),
      packages: { list: { useQuery: () => ({ data: { data: [], total: 0 }, isLoading: false, isError: false, refetch: vi.fn() }) }, create: { useMutation: () => ({ mutateAsync: create, isPending: false }) }, update: { useMutation: () => ({ mutate: vi.fn() }) }, submitClaimInfo: { useMutation: () => ({ mutate: vi.fn() }) }, delete: { useMutation: () => ({ mutate: vi.fn() }) } },
      warehouses: { list: { useQuery: () => ({ data: warehouses, isLoading: false, isError: false }) } }, auth: { me: { useQuery: () => ({ data: { memberNo: "QA001" } }) } },
    } },
  };
  const module = { exports: {} as { Content: () => any } };
  const code = ts.transpileModule(readFileSync(new URL("../client/src/pages/dashboard/Packages.tsx", import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  Object.assign(hooks, RWFSourceHooks(hooks));
  const rwfRequire = createRWFRequire(imports, { window: windowHost });
  const session = rwfRequire("@/lib/v402W0/session"); session.observeWebSessionAccount(1);
  imports["@/_core/hooks/useAuth"] = { useAuth: () => ({ user: { id: 1, memberNo: "QA001" }, sessionScope: session.getWebSession() }) };
  (imports["@/lib/trpc"] as any).trpc.packages.getById = { useQuery: () => ({ data: undefined, isLoading: false }) };
  runInNewContext(code + "\nmodule.exports.Content = PackagesContent;", { module, exports: module.exports, URL, window: windowHost, FormData: class { constructor(private fixture: Record<string, string>) {} get(key: string) { return this.fixture[key] ?? null; } }, require: (id: string) => { if (Object.hasOwn(imports, id)) return imports[id]; return rwfRequire(id); } });
  const nodes = (value: any): any[] => value == null ? [] : Array.isArray(value) ? value.flatMap(nodes) : value.props ? [value, ...nodes(value.props.children)] : [];
  const render = () => { cursor = 0; effects.length = 0; return module.exports.Content(); };
  const find = (type: any) => { const node = nodes(render()).find(node => node.type === type); if (!node) throw new Error(`LEGACY_PREALERT_NODE:${String(type)}`); return node; };
  render(); effects.splice(0).forEach(effect => effect());
  return { create, error, windowHost, render, nodes, find };
}

beforeEach(() => {
  vi.clearAllMocks();
  state.quotes = [];
  unexpectedAssetUrls.length = 0;
  state.config = { categories, seaExpress: { enabled: true, ratePerKg: 55, minimumCharge: 375, ...DEFAULT_SEA_EXPRESS_RULES } };
  state.qr.mockResolvedValue(null);
  vi.stubGlobal("window", { location: { origin: "https://example.test" } });
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    if (url === "https://cdn.jsdelivr.net/fontsource/fonts/noto-sans-tc@latest/chinese-traditional-400-normal.ttf") return { arrayBuffer: async () => new ArrayBuffer(0) };
    if (url === "https://d2xsxph8kpxj0f.cloudfront.net/310519663310428667/guJA2aMrDmZE25QiduQWua/piggy-logo_b4776173.png") throw new Error("MOCK_LOGO_UNAVAILABLE_NO_NETWORK");
    unexpectedAssetUrls.push(String(url));
    throw new Error(`UNEXPECTED_ASSET_IO:${url}`);
  }));
});
afterEach(() => { vi.unstubAllGlobals(); expect(unexpectedAssetUrls).toEqual([]); });

describe("V398 website final packing payload", () => {
  it("never constructs final dimensions from huge source outer boxes", () => {
    expect(units([emptyPackedUnit(1)])).toBeUndefined();
    const packed = units()!;
    expect(packed[0]).toMatchObject({ length: 30, width: 30, height: 30, weight: 8, measurementStatus: "estimated", packingUnit: "final_packed_unit" });
    expect(packed[0].sources).toEqual([{ itemIndex: 0, quantity: 1 }, { itemIndex: 1, quantity: 1 }]);
  });
  it("single final pack containing two source products charges delivery once", async () => {
    state.config.seaExpress = { ...(state.config.seaExpress as Record<string, unknown>), minimumCharge: 2000 };
    const quote = await caller().calculateSea({ items: sources, packedUnits: units() });
    expect(quote.calculationResult).toMatchObject({ mode: "sea_express", totalDeliveryFee: 100, totalFreight: 416, finalTotal: 2100, minimumCharge: 2000, measurementStatus: "estimated" });
    expect(quote.calculationResult.allItemsData).toHaveLength(1);
  });
  it("dedicated existing 55 path stays distinct from category 52 path", async () => {
    const quote = await caller().calculateSeaExpress({ items: sources, packedUnits: units([measuredDraft()], false) });
    expect(quote.calculationResult.totalFreight).toBe(440);
    expect(quote.calculationResult.allItemsData[0].ratePerKg).toBe(55);
  });
  it("two true independent final packs each charge once even if total weight exceeds threshold", async () => {
    const packed = units([measuredDraft({ id: 1, weight: 6, allocations: { 7: 1 } }), measuredDraft({ id: 2, weight: 6, allocations: { 9: 1 } })]);
    const quote = await caller().calculateSea({ items: sources, packedUnits: packed });
    expect(quote.calculationResult).toMatchObject({ totalActualWeight: 12, totalDeliveryFee: 200 });
    expect(quote.calculationResult.allItemsData).toHaveLength(2);
  });
  it.each([10, 30])("at boundary %s uses packed actual weight without source delivery fees", async weight => {
    const quote = await caller().calculateSea({ items: sources, packedUnits: units([measuredDraft({ weight })]) });
    expect(quote.calculationResult).toMatchObject({ totalActualWeight: weight, totalDeliveryFee: 0 });
  });
  it("rejects > configured max rather than applying furniture surcharge", () => {
    expect(() => units([measuredDraft({ weight: 30.001 })])).toThrow("拆包");
    expect(() => buildEstimatedPackedUnits([measuredDraft({ weight: 13 })], sources, categories, { maxPackedWeight: 12 }, true)).toThrow("12kg");
  });
  it("keeps incomplete outer dimensions unpriced, never zero final quotation", async () => {
    const quote = await caller().calculateSea({ items: sources, packedUnits: units([measuredDraft({ height: 0 })]) });
    expect(quote.calculationResult).toMatchObject({ mode: "sea_express", finalTotal: null, totalVolumeCbm: null, measurementStatus: "packing_required" });
    expect(formatQuoteTotal(quote.calculationResult.finalTotal, true)).toBe("待最後打包量測／客服覆核");
  });
  it("requires valid source coverage for multi-pack drafts", () => {
    expect(() => units([measuredDraft({ id: 1, allocations: { 7: 1 } }), measuredDraft({ id: 2, allocations: { 7: 1 } })])).toThrow("不可重複或遺漏");
    expect(() => units([measuredDraft({ id: 1, allocations: { 7: 1 } }), measuredDraft({ id: 2 })])).toThrow("都須分配");
  });
  it("rejects fractional source allocations and packed weight below contained source weight", () => {
    expect(() => units([measuredDraft({ allocations: { 7: 0.5 } }), measuredDraft({ id: 2, allocations: { 9: 1 } })])).toThrow("非負整數");
    expect(() => units([measuredDraft({ weight: 7.9 })])).toThrow("不得低於");
  });
  it("blocks cross-category true final packs", () => {
    expect(() => buildEstimatedPackedUnits([measuredDraft()], [{ ...sources[0], type: "general" }, { ...sources[1], type: "furniture" }], categories, {}, true)).toThrow("一致海快類別");
  });
  it("preserves explicit zero dynamic configuration", async () => {
    state.config = { categories, seaExpress: { enabled: true, ratePerKg: 0, minimumCharge: 0, ...DEFAULT_SEA_EXPRESS_RULES, underweightDeliveryFee: 0, minWeightForFreeDelivery: 0 } };
    const quote = await caller().calculateSeaExpress({ items: sources, packedUnits: units([measuredDraft()], false), deliveryLocationRate: 0 });
    expect(quote.calculationResult).toMatchObject({ totalFreight: 0, totalDeliveryFee: 0, finalTotal: 0 });
    expect(formatQuoteTotal(0, true)).toBe("NT$0");
  });
});

describe("V398 real UI and dynamic Chinese text", () => {
  it("renders final outer box fields separate from source allocation", () => {
    const html = renderToStaticMarkup(createElement(SeaExpressPackingFields, { id: "test", drafts: [measuredDraft(), measuredDraft({ id: 2 })], sources, categories, globalRules: DEFAULT_SEA_EXPRESS_RULES, ratePerKg: 55, categoryRoute: true, onChange: vi.fn() }));
    expect(html).toContain("最後外箱長 (cm)");
    expect(html).toContain("整包總實重 (kg)");
    expect(html).toContain("此箱內的商品件數");
    expect(html).toContain('for="test-1-weight"');
    expect(html).toContain('max="1"');
  });
  it("renders exact category mode in actual Quote entry without guessing names", () => {
    state.config = { rates: { categories, seaExpress: DEFAULT_SEA_EXPRESS_RULES }, remoteAreas: { "0": ["一般地區"] } };
    const html = renderToStaticMarkup(createElement(Quote));
    expect(html).toContain("最後打包出貨包（海快專用）");
    expect(html).toContain("海快中文類別");
    expect(html).toContain(REMOTE_DELIVERY_DISCLAIMER);
    expect(html).toContain("待重新試算");
    expect(state.calculate).not.toHaveBeenCalled();
  });
  it("does not show sea fields for legacy furniture category even when its name says 海快", () => {
    state.config = { rates: { categories: { general: { name: "海快歷史家具", weightRate: 20, volumeRate: 130 } } }, remoteAreas: { "0": ["一般地區"] } };
    const html = renderToStaticMarkup(createElement(Quote));
    expect(html).not.toContain("最後打包出貨包（海快專用）");
  });
  it("all new rule numbers are dynamic and materials are separate from kg", () => {
    const text = seaExpressRuleLines(resolveSeaExpressRules({ volumeDivisor: 8000, minWeightForFreeDelivery: 12, underweightDeliveryFee: 80, maxPackedWeight: 25, transferBoardThresholdCai: 9, caiVolumeDivisor: 25000 }), 52).join("\n");
    for (const token of ["8000", "12kg", "NT$80", "25kg", "9 材", "25000", "NT$52/kg", "等於 12kg 不加收", "非必收"]) expect(text).toContain(token);
    expect(text).not.toContain("9000");
    expect(text).not.toContain("11 kg");
  });
  it("UI includes max selection, raw actual delivery basis, transfer notice and low minimum", async () => {
    state.config.seaExpress = {...state.config.seaExpress as object, minimumCharge:2000};
    const quote = await caller().calculateSea({ items: sources, packedUnits: units([measuredDraft({ length: 90, width: 60, height: 60 })]) });
    expect(isFinalPackedSeaExpressResult(quote.calculationResult)).toBe(true);
    if (!isFinalPackedSeaExpressResult(quote.calculationResult)) throw new Error("expected final packed result");
    const html = renderToStaticMarkup(createElement(SeaExpressQuoteResults, { result: quote.calculationResult, rules: quote.rulesApplied, quoteId: 398, isQuoteCurrent: () => true }));
    expect(html).toContain("採材積重");
    expect(quote.calculationResult.allItemsData[0]).toMatchObject({ weight: 8, volumetricWeight: 36, chargeableWeight: 36, chargeableBasis: "volumetric_weight", ratePerKg: 52, freight: 1872, deliveryFee: 100 });
    expect(html).toContain("整包實重參考費：8 kg × NT$52/kg＝NT$416");
    expect(html).toContain("材積重參考費：36 kg × NT$52/kg＝NT$1,872");
    expect(html).toContain("採用材積重 36 kg；本包運費 NT$1,872。兩項參考費不是相加，也不是新增費用。");
    expect(html).toContain("本包派送門檻看整包未進位實重：&lt; 10kg 加 NT$100 一次，等於門檻不加；每包實重上限 30kg。");
    expect(html).toContain("新竹貨運如收取轉板費");
    expect(html).toContain("低消補差"); expect(quote.calculationResult).toMatchObject({minimumCharge:2000,totalFreight:1872,finalFreight:2000,finalTotal:2100}); expect(html).toContain("128"); expect(html).toContain("2,100");
    expect(html).toContain(REMOTE_DELIVERY_DISCLAIMER);
    expect(html).not.toContain("實重計入");
  });
  it("requires final-unit version guard and leaves old snapshots outside new PDF", () => {
    expect(isFinalPackedSeaExpressResult({ mode: "sea_express", allItemsData: [] })).toBe(false);
    expect(isFinalPackedSeaExpressResult({ mode: "sea_furniture", packingUnit: "final_packed_unit" })).toBe(false);
  });
  it("Home keeps manual remote controls, invalidation, colors and actual final payload", async () => {
    const home = readFileSync(new URL("../client/src/pages/Home.tsx", import.meta.url), "utf8");
    for (const token of ["packedUnits: finalPackedUnits", "SeaExpressPackingFields", "SeaExpressQuoteResults", "isQuoteCurrent={quote.isResultCurrent}", "billingCategoryTone", "tone.background", "tone.border", "tone.text", "RemoteDeliveryControls", "remoteSelectionForQuote", "前往包裹預報"]) expect(home).toContain(token);
    expect(home).toContain("const quoteInputSignature = JSON.stringify([items, packedUnits, calcMode, deliveryAddress, manualSelectionId, deliveryDecision, config, homeScope.accountId, homeScope.epoch]);");
    expect(home).toContain("useQuoteSnapshot<QuoteSnapshot>(quoteInputSignature)");
    expect(home).toContain("inputSignature: latestQuoteInput.current, ...getWebSession()");
    expect(home).not.toContain("海快計費重＝長×寬×高÷9000＋實重×0.5");
    expect(home).not.toContain("未滿 11kg");
    // Real Home hub now opens the existing destination dialog, never source-incomplete writes.
    const navigate = vi.fn();
    const hub = renderHomeServiceHub({ mallEnabled: false, onMemberAction: navigate, onCalculate: vi.fn(), onMall: vi.fn() });
    const reactNodes = (node: any): any[] => node == null ? [] : Array.isArray(node) ? node.flatMap(reactNodes) : node.props ? [node, ...reactNodes(node.props.children)] : [];
    const prealert = reactNodes(hub).find(node => node.type === "button" && node.props["aria-label"] === "包裹預報");
    expect(prealert).toBeTruthy(); prealert.props.onClick();
    expect(navigate).toHaveBeenCalledOnce();
    expect(navigate).toHaveBeenCalledWith("/dashboard/packages?prealert=1");
    expect(home).toContain('setLocation("/dashboard/packages?prealert=1")');
    expect(home).not.toContain("batchCreateMutation");
    const h = prealertDialogHarness();
    expect(h.find("dialog").props.open).toBe(true);
    expect(h.windowHost.history.replaceState).toHaveBeenCalledWith({ fixture: true }, "", "/dashboard/packages?keep=fixture#draft");
    expect(h.find(PrealertSteps)).toBeTruthy();
    expect(renderToStaticMarkup(createElement(PrealertSteps))).toContain("商品照片必填");
    expect(h.find(MeasurementGuide)).toBeTruthy();
    const productName = h.nodes(h.render()).find(node => node.type === "input" && node.props.name === "productName");
    expect(productName.props.required).toBe(true);
    const formValues = { productName: "QA包內衣物 <&>", quantity: "2", trackingNumber: "QA物流", productUrl: "https://example.test/product", remark: "QA草稿" };
    const event = { preventDefault: vi.fn(), currentTarget: formValues };
    await h.find("form").props.onSubmit(event);
    expect(h.error).toHaveBeenLastCalledWith("請選擇可使用的收貨倉庫，或聯絡客服確認");
    expect(h.create).not.toHaveBeenCalled();
    h.find(WarehousePicker).props.onChange(3);
    await h.find("form").props.onSubmit(event);
    expect(h.error).toHaveBeenLastCalledWith("請至少上傳 1 張商品照片，供報關與客服確認計價類別");
    expect(h.create).not.toHaveBeenCalled();
    h.find("offline-image-upload").props.onChange(["https://example.test/actual-product.jpg"]);
    h.find(WarehousePicker).props.onChange(999);
    await h.find("form").props.onSubmit(event);
    expect(h.error).toHaveBeenLastCalledWith("請選擇可使用的收貨倉庫，或聯絡客服確認");
    expect(h.create).not.toHaveBeenCalled();
    h.find(WarehousePicker).props.onChange(3);
    await h.find("form").props.onSubmit(event);
    expect(h.create).toHaveBeenCalledOnce();
    expect(h.create).toHaveBeenCalledWith({ operationKey: expect.stringMatching(/^[A-Za-z0-9_-]{8,128}$/), warehouseId: 3, trackingNumber: "QA物流", productName: "QA包內衣物 <&>", productUrl: "https://example.test/product", quantity: 2, modelNumber: undefined, spec: undefined, productImages: ["https://example.test/actual-product.jpg"], remark: "QA草稿" });
  });
});

describe("V398 actual PDF branch and snapshot guards", () => {
  it("exports accurate terminal box max formula and quoted snapshot rules", async () => {
    const quote = await caller().calculateSea({ items: sources, packedUnits: units([measuredDraft({ length: 90, width: 60, height: 60 })]) });
    await generateQuotePdf({ result: quote.calculationResult, rules: quote.rulesApplied, quoteId: quote.quoteId });
    expect(state.pdfSave).toHaveBeenCalledWith("小跑豬報價單_398.pdf");
    expect(quote.calculationResult.allItemsData[0]).toMatchObject({ weight: 8, volumetricWeight: 36, chargeableWeight: 36, chargeableBasis: "volumetric_weight", ratePerKg: 52, freight: 1872, deliveryFee: 100 });
    expect(texts()).toContain("90 × 60 × 60 ÷ 9000 ＝材積重 36 kg");
    expect(texts()).toContain("重量計費 NT$ 416／材積重計費 NT$ 1,872；每 kg NT$ 52");
    expect(texts()).toContain("計費比較");
    expect(texts()).toContain("採用計費：材積重；採計 36 kg；本箱運費 NT$ 1,872；本箱派送 NT$ 100");
    expect(texts()).toContain("含包材實重低於 10 kg，加 NT$ 100；實重上限 30 kg。");
    expect(texts()).toContain("超過 10 材，如有轉板費依實際帳單實報實銷，非固定必收。");
    expect(texts()).toContain('僅供預估，正式費用依實際核對結果。');
    expect(texts()).not.toContain('附加費核對');
    expect(texts()).not.toContain("實重×0.5");
  });
  it("missing outer box PDF is explicitly unpriced rather than fabricated 0", async () => {
    const quote = await caller().calculateSea({ items: sources });
    await generateQuotePdf({ result: quote.calculationResult, rules: quote.rulesApplied, quoteId: 399 });
    expect(texts()).toContain("請補齊打包後的外箱尺寸與重量");
    expect(texts()).toContain("預估合計：待確認"); expect(texts()).toContain("待打包核對，尚無已確認應付金額。"); expect(quote.calculationResult.finalTotal).toBeNull();
    expect(texts()).not.toContain("預估總運費：NT$0");
    expect(texts()).not.toContain("NT$ 0");
    expect(texts()).toContain("待確認，請連線客服");
  });
  it("does not enter new branch for furniture PDF", async () => {
    await generateQuotePdf({ result: { allItemsData: [], finalTotal: 1234, initialSeaFreightCost: 1234, finalSeaFreightCost: 1234, remoteFee: 0 }, rules: {}, quoteId: 389 });
    expect(state.pdfSave).toHaveBeenCalledWith("小跑豬報價單_389.pdf");
    expect(texts()).toContain("小跑豬・運費試算報價單");
    expect(texts()).not.toContain("BBRO");
    expect(state.pdfText.mock.calls.map(call => call[0])).toContain('運送方式');
    expect(state.pdfText.mock.calls.map(call => call[0])).toContain('海運家具');
    expect(texts()).toContain("預估合計：NT$ 1,234");
    expect(texts()).not.toContain("最後打包外箱");
  });
  it("does not download assets or save for an already stale PDF", async () => {
    await generateQuotePdf({ result: {}, rules: {}, isCurrent: () => false });
    expect(fetch).not.toHaveBeenCalled();
    expect(state.pdfSave).not.toHaveBeenCalled();
  });
  it("abandons sea PDF if edited during async assets, including final packing edits", async () => {
    let resolve!: (value: null) => void;
    state.qr.mockReturnValueOnce(new Promise<null>(res => { resolve = res; }));
    const quote = await caller().calculateSea({ items: sources, packedUnits: units() });
    let current = true;
    const pending = generateQuotePdf({ result: quote.calculationResult, rules: quote.rulesApplied, isCurrent: () => current });
    await vi.waitFor(() => expect(state.qr).toHaveBeenCalled());
    current = false;
    resolve(null);
    await pending;
    expect(state.pdfSave).not.toHaveBeenCalled();
  });
  it("result text preserves actual charged total without recalculating historical rates", async () => {
    const quote = await caller().calculateSeaExpress({ items: sources, packedUnits: units([measuredDraft()], false) });
    state.config = { categories: {}, seaExpress: { ratePerKg: 999 } };
    const text = seaExpressResultLines(quote.calculationResult).join("\n");
    expect(text).toContain("NT$55/kg");
    expect(text).toContain("預估總運費：NT$540");
    expect(text).not.toContain("999");
  });
});

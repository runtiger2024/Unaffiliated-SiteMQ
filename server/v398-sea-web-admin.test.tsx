import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import type { TrpcContext } from "./_core/context";
import { Children, isValidElement, type ChangeEvent, type ReactElement } from "react";
import { DEFAULT_RATE_CONFIG, normalizeRateConfig } from "./services/pricing";
import { DEFAULT_SEA_EXPRESS_RULES, type SeaCategoryRate, type SeaExpressRules } from "../shared/seaExpress";
import {
  applySeaExpressPreset, buildAdminCategoryUpdate, buildAdminSeaExpressUpdate,
  initializeAdminSeaExpressRates, SEA_EXPRESS_RULE_FIELDS,
  type AdminCategoryForm,
} from "../client/src/pages/admin/seaExpressAdmin";
import { SeaExpressAdminSettings, SeaExpressRuleEditor } from "../client/src/pages/admin/SeaExpressAdminSettings";

const state = vi.hoisted(() => ({ config: {} as Record<string, unknown>, writes: [] as Array<{ key: string; value: unknown }> }));
const dbMocks = vi.hoisted(() => ({
  getDb: vi.fn(() => { throw new Error("TEST_UNEXPECTED_DB_ACCESS"); }),
  getSettingByKey: vi.fn(async (key: string) => key === "rates_config" ? { value: state.config } : null),
  upsertSetting: vi.fn(async (key: string, value: unknown) => { state.writes.push({ key, value }); }),
  getUserPermissions: vi.fn(async () => [] as string[]),
  createQuote: vi.fn(() => { throw new Error("TEST_UNEXPECTED_QUOTE_CREATE"); }),
  getQuoteById: vi.fn(() => { throw new Error("TEST_UNEXPECTED_QUOTE_READ"); }),
  withTransaction: vi.fn(() => { throw new Error("TEST_UNEXPECTED_DB_TRANSACTION"); }),
}));
vi.mock("./db", () => dbMocks);
vi.mock("./db.ts", () => dbMocks);
vi.mock("./_core/sdk", () => ({ sdk: {} }));
import { calculatorRouter } from "./routers/calculator";

const loaded = { ...DEFAULT_SEA_EXPRESS_RULES, ratePerKg: 55, minimumCharge: 375, actualWeightFactor: 0.8, enabled: false };
const furniture: SeaCategoryRate = { name: "家具原設定", description: "家具說明", weightRate: 22, volumeRate: 125, color: "blue" };
const express: SeaCategoryRate = { name: "任意名稱", description: "海快說明", weightRate: 52, volumeRate: 66, color: "amber", pricingMode: "sea_express", seaExpress: { maxPackedWeight: 31, caiVolumeDivisor: 27000, underweightDeliveryFee: 0 } };
function form(category: SeaCategoryRate, key = "express"): AdminCategoryForm {
  return { ...category, key, color: category.color ?? "gray" };
}
let callerId = 0;
function caller(admin = true) {
  const context = {
    user: admin ? { id: 1, role: "admin", email: null } as TrpcContext["user"] : null,
    req: { headers: {}, ip: `v398-web-admin-${++callerId}` } as TrpcContext["req"],
    res: {} as TrpcContext["res"],
  } satisfies TrpcContext;
  return calculatorRouter.createCaller(context);
}
beforeEach(() => {
  vi.clearAllMocks(); state.writes = [];
  state.config = { categories: { furniture, express }, constants: DEFAULT_RATE_CONFIG.constants,
    categoryOrder: ["express", "furniture"], seaExpress: loaded,
    procurement: { exchangeRate: 4.8, serviceFeeRate: 0.04, minServiceFee: 650 } };
});

describe("V398 web admin loaded rates and non-destructive preset", () => {
  it("loads actual per-kg and minimum, excludes obsolete factor and enablement from save payload", () => {
    const draft = initializeAdminSeaExpressRates(loaded);
    expect(draft).toEqual({ ratePerKg: 55, minimumCharge: 375, ...DEFAULT_SEA_EXPRESS_RULES });
    expect(buildAdminSeaExpressUpdate(draft)).not.toHaveProperty("actualWeightFactor");
    expect(buildAdminSeaExpressUpdate(draft)).not.toHaveProperty("enabled");
  });
  it("preset changes only five confirmed rules and retains real price, zero minimum and Cai conversion", () => {
    const original = { ...loaded, volumeDivisor: 12000, minWeightForFreeDelivery: 11, underweightDeliveryFee: 70,
      maxPackedWeight: 40, transferBoardThresholdCai: 8, caiVolumeDivisor: 27000, minimumCharge: 0 };
    const next = applySeaExpressPreset(original);
    expect(next).toEqual({ ...original, volumeDivisor: 9000, minWeightForFreeDelivery: 10, underweightDeliveryFee: 100, maxPackedWeight: 30, transferBoardThresholdCai: 10 });
    expect(original.maxPackedWeight).toBe(40);
  });
  it("zero delivery threshold, fee, Cai warning and minimum are preserved", () => {
    const draft = initializeAdminSeaExpressRates({ ...loaded, minWeightForFreeDelivery: 0, underweightDeliveryFee: 0, transferBoardThresholdCai: 0, minimumCharge: 0 });
    expect(buildAdminSeaExpressUpdate(draft)).toMatchObject({ minWeightForFreeDelivery: 0, underweightDeliveryFee: 0, transferBoardThresholdCai: 0, minimumCharge: 0 });
  });
  it.each([null, undefined, {}, { minimumCharge: 0 }, { ratePerKg: 52 }, { ...loaded, ratePerKg: "55" }])("does not invent a price for incomplete setting %j", raw => {
    expect(() => initializeAdminSeaExpressRates(raw)).toThrow();
  });
  it("unloaded save is blocked", () => { expect(() => buildAdminSeaExpressUpdate(null)).toThrow("尚未載入"); });
  it.each(SEA_EXPRESS_RULE_FIELDS)("validates dynamic rule $key and rejects malformed explicit input", ({ key }) => {
    expect(() => initializeAdminSeaExpressRates({ ...loaded, [key]: NaN })).toThrow();
    expect(() => initializeAdminSeaExpressRates({ ...loaded, [key]: -1 })).toThrow();
  });
  it("missing new thresholds use shared defaults without changing loaded old rules or prices", () => {
    const draft = initializeAdminSeaExpressRates({ ratePerKg: 52, minimumCharge: 0, volumeDivisor: 18000, minWeightForFreeDelivery: 12, underweightDeliveryFee: 65 });
    expect(draft).toMatchObject({ ratePerKg: 52, minimumCharge: 0, volumeDivisor: 18000, minWeightForFreeDelivery: 12, underweightDeliveryFee: 65, maxPackedWeight: 30, transferBoardThresholdCai: 10 });
  });
});

describe("V398 web admin explicit category mode and preserving furniture", () => {
  it("editing name and color retains express mode and every category override", () => {
    expect(buildAdminCategoryUpdate({ ...form(express), name: "新名稱", color: "red" }, express))
      .toEqual({ ...express, name: "新名稱", color: "red" });
  });
  it("legacy form omission cannot wipe existing express mode or overrides", () => {
    const legacy = form(furniture);
    expect(buildAdminCategoryUpdate(legacy, express)).toMatchObject({ pricingMode: "sea_express", seaExpress: express.seaExpress });
  });
  it("never derives express mode from name or category ID", () => {
    expect(buildAdminCategoryUpdate({ ...form(furniture, "cat_1774362367040"), name: "海快包裹" })).not.toHaveProperty("pricingMode");
  });
  it("explicit express selection preserves category kilogram price and furniture volume price", () => {
    expect(buildAdminCategoryUpdate({ ...form(furniture), pricingMode: "sea_express" }, furniture))
      .toEqual({ ...furniture, pricingMode: "sea_express" });
  });
  it("explicit furniture selection retains inactive express rules for later audit", () => {
    expect(buildAdminCategoryUpdate({ ...form(express), pricingMode: "sea_furniture" }, express))
      .toEqual({ ...express, pricingMode: "sea_furniture" });
  });
  it("category preset retains all original fields and custom Cai conversion", () => {
    const next = buildAdminCategoryUpdate({ ...form(express), seaExpress: applySeaExpressPreset(express.seaExpress ?? {}) }, express);
    expect(next).toMatchObject({ weightRate: 52, volumeRate: 66, color: "amber", pricingMode: "sea_express", seaExpress: { volumeDivisor: 9000, maxPackedWeight: 30, caiVolumeDivisor: 27000 } });
    expect(express.seaExpress?.maxPackedWeight).toBe(31);
  });
  it("plain furniture edit remains byte-equivalent in all original fields", () => {
    expect(buildAdminCategoryUpdate(form(furniture), furniture)).toEqual(furniture);
  });
});

describe("V398 web admin no-browser static UI", () => {
  const noop = () => {};
  it("renders final-box max formula and packed-unit boundaries using dynamic values", () => {
    const rates = initializeAdminSeaExpressRates({ ...loaded, volumeDivisor: 18000, minWeightForFreeDelivery: 12,
      underweightDeliveryFee: 67, maxPackedWeight: 35, transferBoardThresholdCai: 8, caiVolumeDivisor: 27000 });
    const html = renderToStaticMarkup(<SeaExpressAdminSettings rates={rates} loadError={null} busy={false} onChange={noop} onSave={noop} onReload={noop} />);
    expect(html).toContain("max(最後外箱長(cm)");
    expect(html).toContain("18000"); expect(html).toContain("&lt; 12kg"); expect(html).toContain("NT$67");
    expect(html).toContain("≤ 35kg"); expect(html).toContain("超過 8 材");
    expect(html).toContain("等於門檻不加"); expect(html).toContain("不逐包內原始商品加收");
    expect(html).toContain("如收取轉板費"); expect(html).toContain("非固定費、非必收");
    expect(html).toContain("來源商品外箱體積不能加總冒充最後外箱");
    expect(html).toContain("客戶估填只能作預估");
    expect(html).not.toContain("實重計入係數"); expect(html).not.toContain("actualWeightFactor");
  });
  it("incomplete settings disable saving and never render a guessed per-kg input", () => {
    const html = renderToStaticMarkup(<SeaExpressAdminSettings rates={null} loadError="載入失敗" busy={false} onChange={noop} onSave={noop} onReload={noop} />);
    expect(html).toContain("載入失敗"); expect(html).toContain("disabled"); expect(html).not.toContain('id="sea-express-rate"');
  });
  it("category editor preserves zero overrides and distinguishes inherited values", () => {
    const html = renderToStaticMarkup(<SeaExpressRuleEditor idPrefix="category" values={{ underweightDeliveryFee: 0 }} inherited={loaded} onChange={noop} />);
    expect(html).toContain('id="category-underweightDeliveryFee"'); expect(html).toContain('value="0"');
    expect(html).toContain("此品類明確覆寫"); expect(html).toContain("沿用共用海快規則");
  });
  function nodes(element: unknown): ReactElement<Record<string, unknown>>[] {
    if (!isValidElement<Record<string, unknown>>(element)) return [];
    return [element, ...Children.toArray(element.props.children as React.ReactNode).flatMap(nodes)];
  }
  it.each(SEA_EXPRESS_RULE_FIELDS)("actual controlled handler changes only $key, retaining every other rule", ({ key }) => {
    const changed = vi.fn<(rules: Partial<SeaExpressRules>) => void>();
    const values = { ...DEFAULT_SEA_EXPRESS_RULES };
    const input = nodes(SeaExpressRuleEditor({ idPrefix: "edit", values, onChange: changed }))
      .find(node => node.props.id === `edit-${key}`);
    const handler = input?.props.onChange as ((event: ChangeEvent<HTMLInputElement>) => void) | undefined;
    expect(handler).toBeTypeOf("function");
    handler?.({ target: { value: "123" } } as ChangeEvent<HTMLInputElement>);
    expect(changed).toHaveBeenLastCalledWith({ ...values, [key]: 123 });
    expect(values).toEqual(DEFAULT_SEA_EXPRESS_RULES);
  });
  it("empty numeric field does not silently become zero and cannot save", () => {
    const changed = vi.fn<(rules: Partial<SeaExpressRules>) => void>();
    const input = nodes(SeaExpressRuleEditor({ idPrefix: "edit", values: loaded, onChange: changed }))
      .find(node => node.props.id === "edit-minWeightForFreeDelivery");
    const handler = input?.props.onChange as ((event: ChangeEvent<HTMLInputElement>) => void) | undefined;
    handler?.({ target: { value: "" } } as ChangeEvent<HTMLInputElement>);
    const updated = changed.mock.calls[0]?.[0];
    expect(updated?.minWeightForFreeDelivery).toBeNaN();
    expect(() => initializeAdminSeaExpressRates({ ...loaded, ...updated })).toThrow();
  });
  it("page wires explicit category select and validated save, without legacy weighted control", () => {
    const source = readFileSync(new URL("../client/src/pages/admin/AdminRates.tsx", import.meta.url), "utf8");
    expect(source).toContain('id="sea-category-pricing-mode"'); expect(source).toContain('value="sea_express"');
    expect(source).toContain("buildAdminCategoryUpdate(categoryForm"); expect(source).toContain("buildAdminSeaExpressUpdate(seaExpressRates)");
    expect(source).toContain("if (!hasLoadedRates.current)");
    expect(source.match(/disabled=\{!hasLoadedRates.current \|\| updateSeaFreightMutation.isPending\}/g)).toHaveLength(2);
    expect(source).not.toContain("actualWeightFactor"); expect(source).not.toContain("resetUI");
  });
});

describe("V398 web admin router roundtrip and legacy save compatibility", () => {
  it("global update preserves category rates, furniture constants, procurement and obsolete historical fields", async () => {
    const draft = applySeaExpressPreset(initializeAdminSeaExpressRates(loaded));
    await caller().updateSeaExpressRates(buildAdminSeaExpressUpdate(draft));
    const saved = normalizeRateConfig(state.writes[0]?.value);
    expect(saved.seaExpress).toMatchObject({ ...draft, actualWeightFactor: 0.8, enabled: false });
    expect(saved.categories.express).toEqual(express);
    expect(saved.categories.furniture).toEqual(furniture);
    expect(saved.constants).toEqual(DEFAULT_RATE_CONFIG.constants);
    expect(saved.procurement).toEqual(state.config.procurement);
  });
  it("new explicit category save retains separate 52/55 prices and original minima", async () => {
    const rates = normalizeRateConfig(state.config);
    const edited = buildAdminCategoryUpdate({ ...form(express), name: "新海快名稱", seaExpress: applySeaExpressPreset(express.seaExpress ?? {}) }, express);
    await caller().updateSeaFreightRates({ categories: { ...rates.categories, express: edited }, constants: rates.constants, categoryOrder: rates.categoryOrder });
    const saved = normalizeRateConfig(state.writes[0]?.value);
    expect(saved.categories.express).toEqual(edited);
    expect(saved.categories.furniture).toEqual(furniture);
    expect(saved.seaExpress).toEqual(rates.seaExpress);
    expect(saved.categories.express.weightRate).toBe(52); expect(saved.seaExpress.ratePerKg).toBe(55);
    expect(saved.constants).toEqual(rates.constants); expect(saved.categoryOrder).toEqual(rates.categoryOrder);
  });
  it("old updateSeaFreightRates omission does not drop existing express mode/rules", async () => {
    const rates = normalizeRateConfig(state.config);
    const { pricingMode: _mode, seaExpress: _rules, ...legacy } = express;
    await caller().updateSeaFreightRates({ categories: { ...rates.categories, express: { ...legacy, color: "red" } }, constants: rates.constants, categoryOrder: rates.categoryOrder });
    const saved = normalizeRateConfig(state.writes[0]?.value);
    expect(saved.categories.express).toEqual({ ...express, color: "red" });
    expect(saved.seaExpress).toEqual(rates.seaExpress); expect(saved.constants).toEqual(rates.constants);
  });
  it("unauthorized save fails without DB write", async () => {
    await expect(caller(false).updateSeaExpressRates(initializeAdminSeaExpressRates(loaded))).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(state.writes).toHaveLength(0);
  });
});

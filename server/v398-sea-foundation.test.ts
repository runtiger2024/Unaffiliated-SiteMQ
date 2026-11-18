import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TrpcContext } from "./_core/context";
import type { SeaExpressPackedUnit } from "../shared/seaExpress";
import {
  DEFAULT_SEA_EXPRESS_RULES, calculateSeaExpressPackedUnit, isSeaExpressCategory,
  resolveSeaExpressRules, SeaExpressPackingError,
} from "../shared/seaExpress";
import { DEFAULT_RATE_CONFIG, normalizeRateConfig } from "./services/pricing";

const state = vi.hoisted(() => ({ config: {} as Record<string, unknown>, quotes: [] as unknown[], writes: [] as Array<{ key: string; value: unknown }> }));
const dbMocks = vi.hoisted(() => ({
  getDb: vi.fn(async () => undefined),
  getSettingByKey: vi.fn(async (key: string) => key === "rates_config" ? { value: state.config } : null),
  upsertSetting: vi.fn(async (key: string, value: unknown) => { state.writes.push({ key, value }); }),
  createQuote: vi.fn(() => { throw new Error("LEGACY_QUOTE_WRITER_FORBIDDEN"); }),
  createQuoteWithDate: vi.fn(async (input: unknown) => { state.quotes.push(structuredClone(input)); return { id: 398, createdAt: new Date("2026-11-17T00:00:00Z") }; }),
  getQuoteById: vi.fn(async () => ({ id: 1, calculationResult: { old: "unchanged" } })),
  getUserPermissions: vi.fn(async () => [] as string[]),
  withTransaction: vi.fn(() => { throw new Error("TEST_UNEXPECTED_DB_TRANSACTION"); }),
}));
vi.mock("./db", () => dbMocks);
vi.mock("./db.ts", () => dbMocks);
// Router construction must not import or call external provider clients.
vi.mock("./_core/sdk", () => ({ sdk: {} }));
import { calculatorRouter } from "./routers/calculator";

let callerId = 0;
function caller(admin = false) {
  const context = {
    user: admin ? { id: 1, role: "admin", email: null } as TrpcContext["user"] : null,
    req: { headers: {}, ip: `v398-foundation-${++callerId}` } as TrpcContext["req"],
    res: {} as TrpcContext["res"],
  } satisfies TrpcContext;
  return calculatorRouter.createCaller(context);
}
function packed(weight = 8, overrides: Partial<SeaExpressPackedUnit> = {}): SeaExpressPackedUnit {
  return { packingUnit: "final_packed_unit", measurementStatus: "measured", length: 30, width: 30, height: 30, weight, ...overrides };
}
function source(weight = 4, type = "express") {
  return { name: "來源", weight, quantity: 1, length: 200, width: 200, height: 200, type };
}
function config(overrides: Record<string, unknown> = {}) {
  return {
    categories: { express: { name: "明確海快", description: "", weightRate: 52, volumeRate: 52, pricingMode: "sea_express" } },
    seaExpress: { ratePerKg: 55, minimumCharge: 375, ...DEFAULT_SEA_EXPRESS_RULES },
    ...overrides,
  };
}
beforeEach(() => { vi.clearAllMocks(); state.config = config(); state.quotes = []; state.writes = []; });

describe("V398 final packing unit pure pricing", () => {
  it.each([9.999, 10, 30])("uses max and raw packed weight boundary %s", weight => {
    const result = calculateSeaExpressPackedUnit(packed(weight), DEFAULT_SEA_EXPRESS_RULES, 52);
    expect(result.chargeableWeight).toBe(weight);
    expect(result.freight).toBe(Math.round(weight * 52));
    expect(result.deliveryFee).toBe(weight < 10 ? 100 : 0);
    expect(result.chargeableBasis).toBe("actual_weight");
    expect(result.deliveryFeeBasis).toBe("packed_unit_actual_weight");
  });
  it("rejects above final packed weight limit rather than furniture fee", () => {
    expect(() => calculateSeaExpressPackedUnit(packed(30.001), DEFAULT_SEA_EXPRESS_RULES, 52)).toThrow(SeaExpressPackingError);
  });
  it("uses volumetric max without historical actual-weight additive", () => {
    const result = calculateSeaExpressPackedUnit(packed(8, { length: 60, width: 60, height: 60 }), DEFAULT_SEA_EXPRESS_RULES, 55);
    expect(result.chargeableWeight).toBe(24);
    expect(result.freight).toBe(1320);
    expect(result.deliveryFee).toBe(100);
    expect(result.chargeableBasis).toBe("volumetric_weight");
  });
  it.each([10, 10.0001])("transfer-board warning strictly above configured Cai threshold %s", cai => {
    const result = calculateSeaExpressPackedUnit(packed(20, { length: 28317 * cai, width: 1, height: 1 }), DEFAULT_SEA_EXPRESS_RULES, 52);
    expect(result.volumeCai).toBeCloseTo(cai);
    expect(result.transferBoardWarning).toBe(cai > 10);
    expect(result.transferBoardFee).toBeNull();
    if (cai > 10) expect(result.transferBoardNotice).toContain("如收取轉板費");
  });
  it("every new numeric rule is dynamic and zero fees/threshold remain zero", () => {
    const rules = resolveSeaExpressRules({ volumeDivisor: 27000, minWeightForFreeDelivery: 0, underweightDeliveryFee: 0, maxPackedWeight: 40, transferBoardThresholdCai: 0, caiVolumeDivisor: 27000 });
    const result = calculateSeaExpressPackedUnit(packed(35), rules, 0);
    expect(result).toMatchObject({ freight: 0, deliveryFee: 0, volumetricWeight: 1, volumeCai: 1, transferBoardWarning: true });
  });
  it("category explicit rule overrides global without rewriting per-kg rate", () => {
    const rules = resolveSeaExpressRules(DEFAULT_SEA_EXPRESS_RULES, { seaExpress: { volumeDivisor: 5400, minWeightForFreeDelivery: 8, underweightDeliveryFee: 77, maxPackedWeight: 8, transferBoardThresholdCai: 0.5, caiVolumeDivisor: 27000 } });
    expect(calculateSeaExpressPackedUnit(packed(), rules, 52)).toMatchObject({ volumetricWeight: 5, freight: 416, deliveryFee: 0, volumeCai: 1, transferBoardWarning: true });
  });
  it.each([0, NaN, Infinity, -1])("rejects invalid final measurements %s", weight => {
    expect(() => calculateSeaExpressPackedUnit(packed(weight), DEFAULT_SEA_EXPRESS_RULES, 52)).toThrow();
  });
  it("estimated final dimensions are not a formal measurement", () => {
    expect(calculateSeaExpressPackedUnit(packed(8, { measurementStatus: "estimated" }), DEFAULT_SEA_EXPRESS_RULES, 52).isFinalMeasurement).toBe(false);
  });
  it("missing explicit final-unit marker is rejected even with dimensions", () => {
    const malformed: unknown = { weight: 8, length: 30, width: 30, height: 30 };
    expect(() => calculateSeaExpressPackedUnit(malformed as SeaExpressPackedUnit, DEFAULT_SEA_EXPRESS_RULES, 52)).toThrow();
  });
});

describe("V398 typed dynamic category and legacy config", () => {
  it("does not infer mode from category ID or Chinese name", () => {
    const rates = normalizeRateConfig({ categories: { cat_1774362367040: { name: "海快包裹", weightRate: 52, volumeRate: 52 } } });
    expect(isSeaExpressCategory(rates.categories.cat_1774362367040)).toBe(false);
    expect(isSeaExpressCategory(rates.categories.general)).toBe(false);
  });
  it("normalizes JSON settings and preserves rates, minimum zero and historical factor", () => {
    const rates = normalizeRateConfig(JSON.stringify({ seaExpress: { ratePerKg: 55, minimumCharge: 0, actualWeightFactor: 0.8, underweightDeliveryFee: 0 } }));
    expect(rates.seaExpress).toMatchObject({ ratePerKg: 55, minimumCharge: 0, actualWeightFactor: 0.8, underweightDeliveryFee: 0, maxPackedWeight: 30 });
  });
  it("explicit invalid divisor does not silently fall back", () => {
    expect(() => normalizeRateConfig({ seaExpress: { volumeDivisor: 0 } })).toThrow();
  });
});

describe("V398 source/final-packed router DTO and grouping", () => {
  it.each([{ sourceWeight: 4, packedWeight: 8, deliveryFee: 100 }, { sourceWeight: 6, packedWeight: 12, deliveryFee: 0 }])("two original products become ONE delivery unit: $packedWeight kg", async ({ sourceWeight, packedWeight, deliveryFee }) => {
    const result = await caller().calculateSeaExpress({ items: [source(sourceWeight), source(sourceWeight)], packedUnit: packed(packedWeight) });
    expect(result.calculationResult.allItemsData).toHaveLength(1);
    expect(result.calculationResult).toMatchObject({ totalDeliveryFee: deliveryFee, totalActualWeight: packedWeight, totalVolumeCbm: 0.027, isFinalMeasurement: true });
    expect(result.calculationResult.allItemsData[0].freight).toBe(packedWeight * 55);
    expect(result.calculationResult.allItemsData[0].volumeCm3).toBe(27000);
  });
  it("true separate 8kg packages each pay once; grouping not erased", async () => {
    const result = await caller().calculateSeaExpress({ items: [source(8), source(8)], packedUnits: [packed(8, { id: "A", sources: [{ itemIndex: 0, quantity: 1 }] }), packed(8, { id: "B", sources: [{ itemIndex: 1, quantity: 1 }] })] });
    expect(result.calculationResult.totalDeliveryFee).toBe(200);
  });
  it("multi-unit sources must be allocated explicitly", async () => {
    await expect(caller().calculateSeaExpress({ items: [source(), source()], packedUnits: [packed(4), packed(4)] })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(dbMocks.createQuote).not.toHaveBeenCalled();
  });
  it("rejects duplicated source allocation", async () => {
    await expect(caller().calculateSeaExpress({ items: [source()], packedUnits: [packed(4, { sources: [{ itemIndex: 0, quantity: 1 }] }), packed(4, { sources: [{ itemIndex: 0, quantity: 1 }] })] })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
  it("rejects both singular and plural DTO fields", async () => {
    await expect(caller().calculateSeaExpress({ packedUnit: packed(), packedUnits: [packed()] })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
  it("legacy items remain accepted but no fictional final volume/freight/fees", async () => {
    const result = await caller().calculateSeaExpress({ items: [source(), source()], deliveryLocationRate: 1800 });
    expect(result.calculationResult).toMatchObject({ measurementStatus: "packing_required", totalVolumeCbm: null, totalVolumetricWeight: null, totalDeliveryFee: null, finalTotal: null, transferBoardWarning: null, sourceTotalActualWeight: 8, remoteAreaRate: 1800 });
    expect(result.calculationResult.allItemsData).toHaveLength(0);
  });
  it("category route preserves existing weightRate 52, dedicated route uses 55", async () => {
    const result = await caller().calculateSea({ items: [source(), source()], packedUnit: packed() });
    expect(result.calculationResult).toMatchObject({ mode: "sea_express", totalOverweightFee: 0, totalOversizedFee: 0 });
    expect(result.calculationResult.allItemsData[0]).toMatchObject({ freight: 416, ratePerKg: 52, deliveryFee: 100 });
  });
  it("configured zero minimum/delivery/remote stay zero", async () => {
    state.config = config({ seaExpress: { ratePerKg: 1, minimumCharge: 0, underweightDeliveryFee: 0 } });
    expect((await caller().calculateSeaExpress({ packedUnit: packed(8), deliveryLocationRate: 0 })).calculationResult).toMatchObject({ minimumCharge: 0, finalFreight: 8, totalDeliveryFee: 0, remoteFee: 0, finalTotal: 8 });
  });
  it("minimum applies once over all final packages, remote follows measured final outer volume", async () => {
    state.config = config({ seaExpress: { ratePerKg: 1, minimumCharge: 375 } });
    const result = await caller().calculateSeaExpress({ packedUnits: [packed(8), packed(8)], deliveryLocationRate: 1800 });
    expect(result.calculationResult).toMatchObject({ totalFreight: 16, finalFreight: 375, totalDeliveryFee: 200, remoteFee: Math.round(0.054 * 1800) });
  });
  it("final package above limit rejects before quote/usage writes", async () => {
    await expect(caller().calculateSeaExpress({ packedUnit: packed(31) })).rejects.toMatchObject({ code: "BAD_REQUEST", message: expect.stringContaining("30kg") });
    expect(state.quotes).toHaveLength(0);
    expect(state.writes).toHaveLength(0);
  });
  it("other category still gets original furniture minimum and overweight/oversize", async () => {
    const result = await caller().calculateSea({ items: [source(100, "general")], deliveryLocationRate: 0 });
    expect(result.calculationResult).toMatchObject({ totalOverweightFee: 1000, totalOversizedFee: 0, minimumCharge: DEFAULT_RATE_CONFIG.constants.MINIMUM_CHARGE });
    expect("mode" in result.calculationResult).toBe(false);
  });
  it("mode not inferred from cat prefix/name in calculateSea", async () => {
    state.config = config({ categories: { cat_1774362367040: { name: "海快包裹", description: "", weightRate: 52, volumeRate: 52 } } });
    const result = await caller().calculateSea({ items: [{ ...source(8, "cat_1774362367040"), length: 30, width: 30, height: 30 }] });
    expect("mode" in result.calculationResult).toBe(false);
  });
  it("mixed mode rejects instead of changing other sea charges", async () => {
    await expect(caller().calculateSea({ items: [source(), source(8, "general")], packedUnit: packed(12) })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
  it("historical quote returns untouched without recalculation", async () => {
    expect(await caller(true).getQuote({ id: 1 })).toEqual({ id: 1, calculationResult: { old: "unchanged" } });
    expect(dbMocks.createQuote).not.toHaveBeenCalled();
  });
  it("legacy furniture settings save preserves precise sea-express mode and rules", async () => {
    state.config = config({ categories: { express: { name: "海快", description: "", weightRate: 52, volumeRate: 52, pricingMode: "sea_express", seaExpress: { maxPackedWeight: 29 } } } });
    const result = await caller(true).updateSeaFreightRates({ categories: { express: { name: "海快", description: "新說明", weightRate: 52, volumeRate: 52 } }, constants: DEFAULT_RATE_CONFIG.constants });
    expect(result.rates.categories.express).toMatchObject({ pricingMode: "sea_express", seaExpress: { maxPackedWeight: 29 }, weightRate: 52 });
  });
  it("admin can edit new rule numbers without changing other settings", async () => {
    await caller(true).updateSeaExpressRates({ ratePerKg: 55, volumeDivisor: 8000, minWeightForFreeDelivery: 9, underweightDeliveryFee: 88, minimumCharge: 375, maxPackedWeight: 28, transferBoardThresholdCai: 12, caiVolumeDivisor: 28000 });
    const stored = normalizeRateConfig(state.writes[0].value);
    expect(stored.seaExpress).toMatchObject({ ratePerKg: 55, maxPackedWeight: 28, transferBoardThresholdCai: 12, caiVolumeDivisor: 28000 });
    expect(stored.categories.express.pricingMode).toBe("sea_express");
  });
  it("new writes freeze each category applied unit rules and final-unit marker", async () => {
    const result = await caller().calculateSea({ items: [source()], packedUnit: packed(4) });
    expect(result.rulesApplied).toMatchObject({ packingUnit: "final_packed_unit", categoryRules: [{ type: "express", ratePerKg: 52, maxPackedWeight: 30 }] });
    expect(state.quotes).toHaveLength(1);
  });
  it("new sea category minimum matches dedicated and settlement without changing furniture", async () => {
    state.config = config({ constants: { MINIMUM_CHARGE: 1234 }, seaExpress: { minimumCharge: 375 } });
    const result = await caller().calculateSea({ items: [source()], packedUnit: packed(4) });
    expect(result.calculationResult.minimumCharge).toBe(375);
    expect(result.rulesApplied.minimumCharge).toBe(375);
    const dedicated = await caller().calculateSeaExpress({ packedUnit: packed(4) });
    expect(dedicated.calculationResult.minimumCharge).toBe(375);
    const furniture = await caller().calculateSea({ items: [source(4, "general")] });
    expect(furniture.calculationResult.minimumCharge).toBe(1234);
  });
  it("new sea category honors explicit zero sea minimum instead of furniture minimum", async () => {
    state.config = config({ constants: { MINIMUM_CHARGE: 1234 }, seaExpress: { minimumCharge: 0 } });
    const result = await caller().calculateSea({ items: [source()], packedUnit: packed(4) });
    expect(result.calculationResult).toMatchObject({ minimumCharge: 0, finalFreight: 208, finalTotal: 308 });
    expect(result.rulesApplied.minimumCharge).toBe(0);
  });
  it("category entry rejects zero source actual weight before quote writes", async () => {
    await expect(caller().calculateSea({ items: [source(0)], packedUnit: packed() })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(state.quotes).toHaveLength(0);
  });
  it("unauthed admin rate changes and historical quotes remain forbidden", async () => {
    await expect(caller().getQuote({ id: 1 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller().updateSeaExpressRates({ ratePerKg: 55, volumeDivisor: 9000, minWeightForFreeDelivery: 10, underweightDeliveryFee: 100, minimumCharge: 375 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(state.writes).toHaveLength(0);
  });
  it("duplicate final packing IDs reject", async () => {
    await expect(caller().calculateSeaExpress({ packedUnits: [packed(8, { id: "same" }), packed(8, { id: "same" })] })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
  it("customer-estimated final packing remains clearly pending warehouse confirmation", async () => {
    const result = await caller().calculateSeaExpress({ packedUnit: packed(8, { measurementStatus: "estimated" }) });
    expect(result.calculationResult).toMatchObject({ measurementStatus: "estimated", isFinalMeasurement: false, requiresFinalPackingMeasurement: true, finalTotal: 540 });
  });

});

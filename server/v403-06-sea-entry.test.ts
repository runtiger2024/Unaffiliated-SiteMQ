import { describe, expect, it } from "vitest";
import { seaExpressServiceEntry } from "../shared/seaExpressServiceEntry";
import { DEFAULT_SEA_EXPRESS_RULES, calculateSeaExpressPackedUnit, type SeaExpressRules } from "../shared/seaExpress";
import { normalizeRateConfig } from "./services/pricing";
import { getBillingCategoryOptions, isConfiguredBillingCategory } from "./services/billingCategories";
const global = { enabled: true, ratePerKg: 45, minimumCharge: 200, ...DEFAULT_SEA_EXPRESS_RULES };
const parcel = { name: "海快普貨包裹(不包稅)", pricingMode: "sea_express" as const, weightRate: 45, volumeRate: 999 };
describe("V403-06 only proven global/category service aliases are deduplicated", () => {
  it("same effective pricing retains the actual opaque category ID", () => {
    expect(seaExpressServiceEntry({ cat_opaque: parcel }, global)).toEqual({ aliasKey: "cat_opaque", hasConflict: false });
    expect(seaExpressServiceEntry({ old: { ...parcel, name: " 海快普貨包裹（不包稅） " } }, global).aliasKey).toBe("old");
  });
  it("different kg rates must remain separate, never choose a price", () => {
    expect(seaExpressServiceEntry({ cat_opaque: { ...parcel, weightRate: 52 } }, global)).toEqual({ aliasKey: null, hasConflict: true });
  });
  it.each(Object.keys(DEFAULT_SEA_EXPRESS_RULES) as Array<keyof SeaExpressRules>)("different effective %s is not an alias", key => {
    expect(seaExpressServiceEntry({ old: { ...parcel, seaExpress: { [key]: global[key] + 1 } } }, global)).toEqual({ aliasKey: null, hasConflict: true });
  });
  it("explicit rules equal to inherited rules still match; unused volumeRate is not a kg price", () => {
    expect(seaExpressServiceEntry({ old: { ...parcel, seaExpress: { ...DEFAULT_SEA_EXPRESS_RULES } } }, global).aliasKey).toBe("old");
  });
  it("same price alone does not deduplicate unrelated services or furniture", () => {
    expect(seaExpressServiceEntry({ another: { ...parcel, name: "海快特殊貨物" } }, global)).toEqual({ aliasKey: null, hasConflict: false });
    expect(seaExpressServiceEntry({ furniture: { ...parcel, pricingMode: undefined } }, global)).toEqual({ aliasKey: null, hasConflict: true });
  });
  it.each([undefined, NaN, Infinity, -1])("invalid or unknown rates remain visible: %s", rate => {
    expect(seaExpressServiceEntry({ old: { ...parcel, weightRate: rate } }, { ...global, ratePerKg: rate }).aliasKey).toBeNull();
  });
  it("invalid rules are not silently replaced; disabled global remains disabled", () => {
    expect(seaExpressServiceEntry({ old: { ...parcel, seaExpress: { volumeDivisor: 0 } } }, global)).toEqual({ aliasKey: null, hasConflict: true });
    expect(seaExpressServiceEntry({ old: parcel }, { ...global, enabled: false })).toEqual({ aliasKey: null, hasConflict: false });
  });
  it("zero price/zero fees are valid; no truthy fallback", () => {
    expect(seaExpressServiceEntry({ old: { ...parcel, weightRate: 0 } }, { ...global, ratePerKg: 0, underweightDeliveryFee: 0 }).aliasKey).toBe("old");
  });
  it("normalized pricing and all configured IDs/names remain available for old selected categories", () => {
    const rates = normalizeRateConfig({ categories: { cat_old: parcel, cat_other: { ...parcel, name: "不同服務", weightRate: 52 } }, seaExpress: global });
    const frozen = JSON.stringify(rates);
    expect(seaExpressServiceEntry(rates.categories, rates.seaExpress).aliasKey).toBe("cat_old");
    expect(JSON.stringify(rates)).toBe(frozen);
    expect(getBillingCategoryOptions(rates).filter(x => x.key.startsWith("cat_"))).toMatchObject([{ key: "cat_old", name: parcel.name, weightRate: 45 }, { key: "cat_other", weightRate: 52 }]);
    expect(isConfiguredBillingCategory(rates, "cat_old")).toBe(true);
  });
  it("boundary rules remain 9000 / <10kg +100 / <=30kg / >10材 warning only", () => {
    const unit = { packingUnit: "final_packed_unit" as const, measurementStatus: "measured" as const, length: 30, width: 30, height: 30, weight: 9.999 };
    for (const weight of [9.999, 10, 30]) {
      const result = calculateSeaExpressPackedUnit({ ...unit, weight }, global, parcel.weightRate);
      expect(result.volumeDivisor).toBe(9000); expect(result.deliveryFee).toBe(weight < 10 ? 100 : 0);
    }
    expect(() => calculateSeaExpressPackedUnit({ ...unit, weight: 30.001 }, global, 45)).toThrow();
    for (const cai of [10, 10.0001]) {
      const result = calculateSeaExpressPackedUnit({ ...unit, length: 28317 * cai, width: 1, height: 1 }, global, 45);
      expect(result.transferBoardWarning).toBe(cai > 10); expect(result.transferBoardFee).toBeNull();
    }
  });
});

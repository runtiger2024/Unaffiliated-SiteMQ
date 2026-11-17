import { describe, expect, it } from "vitest";
import {
  DEFAULT_RATE_CONFIG,
  calculateSeaExpressPackedUnit,
  DEFAULT_SEA_EXPRESS_RULES,
  calculateSeaOrderSurcharges,
  normalizeRateConfig,
} from "./services/pricing";

describe("V67 可設定海運附加費規則", () => {
  const constants = DEFAULT_RATE_CONFIG.constants;

  it("最長邊剛好 300cm 時，應以 >= 判定並收取 NT$1,500", () => {
    const result = calculateSeaOrderSurcharges([{ length: 300, width: 20, height: 20, weight: 10 }], constants);
    expect(result.hasOversizedItem).toBe(true);
    expect(result.totalOversizedFee).toBe(1500);
    expect(result.oversizedTier).toEqual({ threshold: 300, fee: 1500 });
  });

  it("最長邊剛好 400cm 時，應採最高命中級距 NT$2,000", () => {
    const result = calculateSeaOrderSurcharges([{ length: 400, width: 20, height: 20, weight: 10 }], constants);
    expect(result.totalOversizedFee).toBe(2000);
    expect(result.oversizedTier).toEqual({ threshold: 400, fee: 2000 });
  });

  it("最長邊剛好 500cm 時，應依 100cm／NT$500 延伸規則收取 NT$2,500", () => {
    const result = calculateSeaOrderSurcharges([{ length: 500, width: 20, height: 20, weight: 10 }], constants);
    expect(result.totalOversizedFee).toBe(2500);
    expect(result.oversizedTier).toEqual({ threshold: 500, fee: 2500 });
  });

  it("同筆訂單內多件超長物品只收一次，並以最長物品的最高級距計算", () => {
    const result = calculateSeaOrderSurcharges([
      { length: 300, width: 20, height: 20, weight: 10 },
      { length: 450, width: 20, height: 20, weight: 10 },
    ], constants);
    expect(result.longestSide).toBe(450);
    expect(result.totalOversizedFee).toBe(2000);
  });

  it("單一包裹剛好 100kg 時，應以 >= 判定並收取超重費 NT$1,000", () => {
    const result = calculateSeaOrderSurcharges([{ length: 100, width: 50, height: 50, weight: 100 }], constants);
    expect(result.hasOverweightItem).toBe(true);
    expect(result.totalOverweightFee).toBe(1000);
  });

  it("同筆訂單多件超重物品只收取一次超重費", () => {
    const result = calculateSeaOrderSurcharges([
      { length: 100, width: 50, height: 50, weight: 100 },
      { length: 100, width: 50, height: 50, weight: 180 },
    ], constants);
    expect(result.totalOverweightFee).toBe(1000);
  });

  it("超長與超重可同時存在，且各自只收取一次", () => {
    const result = calculateSeaOrderSurcharges([{ length: 400, width: 50, height: 50, weight: 100 }], constants);
    expect(result.totalOversizedFee).toBe(2000);
    expect(result.totalOverweightFee).toBe(1000);
  });
});

describe("V67 海快現行終包規則（V398）", () => {
  it("計費重為最後外箱材積重與含包材整包總實重取大值", () => {
    const result = calculateSeaExpressPackedUnit({ packingUnit: "final_packed_unit", measurementStatus: "measured", length: 30, width: 30, height: 30, weight: 8 }, DEFAULT_SEA_EXPRESS_RULES, 45);
    expect(result.volumetricWeight).toBe(3);
    expect(result.chargeableWeight).toBe(8);
    expect(result.freight).toBe(360);
    expect(result.deliveryFee).toBe(100);
    expect(result.total).toBe(460);
  });
  it("海快整包實重剛好10kg時不加收未滿門檻派送費", () => {
    const result = calculateSeaExpressPackedUnit({ packingUnit: "final_packed_unit", measurementStatus: "measured", length: 30, width: 30, height: 30, weight: 10 }, DEFAULT_SEA_EXPRESS_RULES, 45);
    expect(result.deliveryFee).toBe(0);
  });
});
describe("V67 舊 rates_config 相容性", () => {
  it("舊單一超長費設定載入後，應升級為新標準級距而非沿用舊 NT$800", () => {
    const normalized = normalizeRateConfig({
      constants: {
        VOLUME_DIVISOR: 28317,
        CBM_TO_CAI_FACTOR: 35.3,
        MINIMUM_CHARGE: 2000,
        OVERSIZED_LIMIT: 300,
        OVERSIZED_FEE: 800,
        OVERWEIGHT_LIMIT: 100,
        OVERWEIGHT_FEE: 800,
      },
    });
    expect(normalized.constants.OVERSIZED_TIERS).toEqual([
      { threshold: 300, fee: 1500 },
      { threshold: 400, fee: 2000 },
    ]);
    expect(normalized.constants.OVERWEIGHT_FEE).toBe(800);
  });
});

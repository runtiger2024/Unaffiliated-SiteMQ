/**
 * V82 海快包裹計費邏輯測試
 * 測試項目：
 * 1. 拋貨判斷（長×寬×高/9000 > 實重）
 * 2. 未滿 11kg 加收 100 元台灣端派送費
 * 3. 偏遠地區費用計算
 * 4. 計費邏輯正確性
 */

import { describe, it, expect } from "vitest";

// ─── 複製 calculator.ts 的核心計費邏輯進行單元測試 ───

interface SeaExpressRates {
  pricePerKg: number;
  minWeight: number;
  minDeliveryFeeKg: number;
  deliveryFeeForUnder: number;
  remoteFeePerCbm: number;
}

const DEFAULT_RATES: SeaExpressRates = {
  pricePerKg: 120,
  minWeight: 1,
  minDeliveryFeeKg: 11,
  deliveryFeeForUnder: 100,
  remoteFeePerCbm: 2000,
};

interface PackageInput {
  length: number;
  width: number;
  height: number;
  weight: number;
}

function calcVolumetricWeight(pkg: PackageInput): number {
  return (pkg.length * pkg.width * pkg.height) / 9000;
}

function calcBillingWeight(pkg: PackageInput): { billingWeight: number; isVolumetric: boolean } {
  const actualWeight = pkg.weight;
  const volumetricWeight = calcVolumetricWeight(pkg);
  const isVolumetric = volumetricWeight > actualWeight;
  return {
    billingWeight: isVolumetric ? volumetricWeight : actualWeight,
    isVolumetric,
  };
}

function calcSeaExpressPackage(pkg: PackageInput, rates: SeaExpressRates, isRemote: boolean) {
  const { billingWeight, isVolumetric } = calcBillingWeight(pkg);
  const effectiveWeight = Math.max(billingWeight, rates.minWeight);
  const shippingFee = effectiveWeight * rates.pricePerKg;
  const deliveryFee = pkg.weight < rates.minDeliveryFeeKg ? rates.deliveryFeeForUnder : 0;
  const cbm = (pkg.length * pkg.width * pkg.height) / 1_000_000;
  const remoteFee = isRemote ? cbm * rates.remoteFeePerCbm : 0;
  const totalFee = shippingFee + deliveryFee + remoteFee;
  return { billingWeight: effectiveWeight, isVolumetric, shippingFee, deliveryFee, remoteFee, totalFee };
}

// ─── 測試 ───

describe("V82 海快包裹計費邏輯", () => {

  describe("拋貨判斷（長×寬×高/9000 > 實重）", () => {
    it("實重 > 材積重 → 以實重計費", () => {
      // 30×30×30 = 27000 / 9000 = 3kg 材積重，實重 5kg → 以實重計費
      const pkg = { length: 30, width: 30, height: 30, weight: 5 };
      const { isVolumetric, billingWeight } = calcBillingWeight(pkg);
      expect(isVolumetric).toBe(false);
      expect(billingWeight).toBe(5);
    });

    it("材積重 > 實重 → 拋貨，以材積重計費", () => {
      // 60×60×60 = 216000 / 9000 = 24kg 材積重，實重 3kg → 拋貨
      const pkg = { length: 60, width: 60, height: 60, weight: 3 };
      const { isVolumetric, billingWeight } = calcBillingWeight(pkg);
      expect(isVolumetric).toBe(true);
      expect(billingWeight).toBeCloseTo(24, 1);
    });

    it("材積重 = 實重 → 以實重計費（不拋貨）", () => {
      // 30×30×30 = 27000 / 9000 = 3kg，實重 3kg → 不拋貨
      const pkg = { length: 30, width: 30, height: 30, weight: 3 };
      const { isVolumetric } = calcBillingWeight(pkg);
      expect(isVolumetric).toBe(false);
    });

    it("大型輕量包裹 → 拋貨計費", () => {
      // 100×80×50 = 400000 / 9000 ≈ 44.4kg，實重 10kg → 拋貨
      const pkg = { length: 100, width: 80, height: 50, weight: 10 };
      const { isVolumetric, billingWeight } = calcBillingWeight(pkg);
      expect(isVolumetric).toBe(true);
      expect(billingWeight).toBeCloseTo(44.44, 1);
    });
  });

  describe("未滿 11kg 加收 100 元台灣端派送費", () => {
    it("實重 10kg（未滿 11kg）→ 加收 100 元派送費", () => {
      const pkg = { length: 30, width: 30, height: 30, weight: 10 };
      const result = calcSeaExpressPackage(pkg, DEFAULT_RATES, false);
      expect(result.deliveryFee).toBe(100);
    });

    it("實重 11kg（剛好 11kg）→ 不加收派送費", () => {
      const pkg = { length: 30, width: 30, height: 30, weight: 11 };
      const result = calcSeaExpressPackage(pkg, DEFAULT_RATES, false);
      expect(result.deliveryFee).toBe(0);
    });

    it("實重 15kg（超過 11kg）→ 不加收派送費", () => {
      const pkg = { length: 30, width: 30, height: 30, weight: 15 };
      const result = calcSeaExpressPackage(pkg, DEFAULT_RATES, false);
      expect(result.deliveryFee).toBe(0);
    });

    it("實重 5kg 拋貨（材積重 24kg）→ 仍以實重判斷是否加收派送費", () => {
      // 實重 5kg < 11kg → 加收 100 元，但計費重量用材積重 24kg
      const pkg = { length: 60, width: 60, height: 60, weight: 5 };
      const result = calcSeaExpressPackage(pkg, DEFAULT_RATES, false);
      expect(result.deliveryFee).toBe(100);
      expect(result.isVolumetric).toBe(true);
      expect(result.billingWeight).toBeCloseTo(24, 1);
    });
  });

  describe("總費用計算", () => {
    it("非偏遠地區，10kg 實重包裹", () => {
      // 計費重 10kg × 120 = 1200，派送費 100，遠端費 0
      const pkg = { length: 30, width: 30, height: 30, weight: 10 };
      const result = calcSeaExpressPackage(pkg, DEFAULT_RATES, false);
      expect(result.shippingFee).toBe(1200);
      expect(result.deliveryFee).toBe(100);
      expect(result.remoteFee).toBe(0);
      expect(result.totalFee).toBe(1300);
    });

    it("非偏遠地區，15kg 實重包裹", () => {
      // 計費重 15kg × 120 = 1800，派送費 0，遠端費 0
      const pkg = { length: 30, width: 30, height: 30, weight: 15 };
      const result = calcSeaExpressPackage(pkg, DEFAULT_RATES, false);
      expect(result.shippingFee).toBe(1800);
      expect(result.deliveryFee).toBe(0);
      expect(result.totalFee).toBe(1800);
    });

    it("偏遠地區，10kg 實重包裹", () => {
      // 計費重 10kg × 120 = 1200，派送費 100，遠端費 = 0.027 CBM × 2000 = 54
      const pkg = { length: 30, width: 30, height: 30, weight: 10 };
      const result = calcSeaExpressPackage(pkg, DEFAULT_RATES, true);
      expect(result.shippingFee).toBe(1200);
      expect(result.deliveryFee).toBe(100);
      expect(result.remoteFee).toBeCloseTo(54, 0);
      expect(result.totalFee).toBeCloseTo(1354, 0);
    });

    it("拋貨包裹，偏遠地區", () => {
      // 60×60×60 = 216000/9000 = 24kg 材積重，實重 3kg
      // 計費重 24kg × 120 = 2880，派送費 100（實重 3kg < 11kg），遠端費 = 0.216 CBM × 2000 = 432
      const pkg = { length: 60, width: 60, height: 60, weight: 3 };
      const result = calcSeaExpressPackage(pkg, DEFAULT_RATES, true);
      expect(result.isVolumetric).toBe(true);
      expect(result.shippingFee).toBeCloseTo(2880, 0);
      expect(result.deliveryFee).toBe(100);
      expect(result.remoteFee).toBeCloseTo(432, 0);
      expect(result.totalFee).toBeCloseTo(3412, 0);
    });
  });

  describe("材積重計算公式", () => {
    it("30×30×30 → 3kg", () => {
      const pkg = { length: 30, width: 30, height: 30, weight: 1 };
      expect(calcVolumetricWeight(pkg)).toBeCloseTo(3, 2);
    });

    it("45×45×45 → 10.125kg", () => {
      const pkg = { length: 45, width: 45, height: 45, weight: 1 };
      expect(calcVolumetricWeight(pkg)).toBeCloseTo(10.125, 2);
    });

    it("90×90×90 → 81kg", () => {
      const pkg = { length: 90, width: 90, height: 90, weight: 1 };
      expect(calcVolumetricWeight(pkg)).toBeCloseTo(81, 1);
    });
  });
});

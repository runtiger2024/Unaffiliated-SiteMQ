/**
 * 海快包裹計價共用引擎測試。
 * V67 起，計費重為「體積重 + 實重 × 實重係數」，不再採兩者取高。
 */
import { describe, expect, it } from "vitest";
import { calculateSeaExpressItem } from "./services/pricing";

const standardInput = {
  ratePerKg: 45,
  volumeDivisor: 9000,
  actualWeightFactor: 0.5,
  minWeightForFreeDelivery: 11,
  underweightDeliveryFee: 100,
};

describe("海快包裹計費（共用引擎）", () => {
  it("依公式計算：長×寬×高÷9000 + 實重×0.5", () => {
    const result = calculateSeaExpressItem({
      ...standardInput,
      length: 30,
      width: 30,
      height: 30,
      weight: 10,
    });

    // 體積重 3kg + 實重分量 5kg = 計費重 8kg。
    expect(result.volumetricWeight).toBe(3);
    expect(result.actualWeightComponent).toBe(5);
    expect(result.chargeableWeight).toBe(8);
    expect(result.freight).toBe(360);
  });

  it("大型輕量包裹仍須計入實重的一半", () => {
    const result = calculateSeaExpressItem({
      ...standardInput,
      length: 60,
      width: 60,
      height: 60,
      weight: 3,
    });

    // 216000 ÷ 9000 = 24；3 × 0.5 = 1.5；計費重 25.5。
    expect(result.volumetricWeight).toBe(24);
    expect(result.actualWeightComponent).toBe(1.5);
    expect(result.chargeableWeight).toBe(25.5);
  });

  it("應使用管理端可調整的實重係數", () => {
    const result = calculateSeaExpressItem({
      ...standardInput,
      actualWeightFactor: 0.8,
      length: 30,
      width: 30,
      height: 30,
      weight: 10,
    });
    expect(result.actualWeightComponent).toBe(8);
    expect(result.chargeableWeight).toBe(11);
  });

  it("實重剛好達免派送門檻時，不額外收取派送費", () => {
    const result = calculateSeaExpressItem({
      ...standardInput,
      length: 30,
      width: 30,
      height: 30,
      weight: 11,
    });
    expect(result.deliveryFee).toBe(0);
  });

  it("實重低於門檻時，每件加收派送費", () => {
    const result = calculateSeaExpressItem({
      ...standardInput,
      length: 30,
      width: 30,
      height: 30,
      weight: 10,
    });
    expect(result.deliveryFee).toBe(100);
    expect(result.total).toBe(460);
  });
});

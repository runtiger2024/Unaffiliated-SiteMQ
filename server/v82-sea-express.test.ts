/** V82 海快現行引擎回歸：V398 最後打包外箱 max / 整包總實重，非來源逐件。 */
import { describe, expect, it } from "vitest";
import { calculateSeaExpressPackedUnit, DEFAULT_SEA_EXPRESS_RULES } from "../shared/seaExpress";
const standardRules = { ...DEFAULT_SEA_EXPRESS_RULES };
const packed = (weight: number, dimensions = { length: 30, width: 30, height: 30 }) => ({ ...dimensions, weight, packingUnit: "final_packed_unit" as const, measurementStatus: "measured" as const });
describe("海快最後出貨包計費（現行共用引擎）", () => {
  it("依公式 max(最後外箱LWH÷動態除數,整包總實重)", () => {
    const result = calculateSeaExpressPackedUnit(packed(10), standardRules, 45);
    expect(result.volumetricWeight).toBe(3);
    expect(result.chargeableWeight).toBe(10);
    expect(result.freight).toBe(450);
  });
  it("大型輕量終包採材積重，不加實重的一半", () => {
    const result = calculateSeaExpressPackedUnit(packed(3, { length: 60, width: 60, height: 60 }), standardRules, 45);
    expect(result.volumetricWeight).toBe(24);
    expect(result.chargeableWeight).toBe(24);
    expect(result.chargeableBasis).toBe("volumetric_weight");
  });
  it("應使用管理端動態除數與門檻，歷史實重係數不參與現行終包", () => {
    const result = calculateSeaExpressPackedUnit(packed(10), { ...standardRules, volumeDivisor: 2000, minWeightForFreeDelivery: 11 }, 45);
    expect(result.volumetricWeight).toBe(13.5);
    expect(result.chargeableWeight).toBe(13.5);
    expect(result.deliveryFee).toBe(100);
  });
  it("整包實重剛好達免派送門檻時，不額外收取派送費", () => {
    expect(calculateSeaExpressPackedUnit(packed(10), standardRules, 45).deliveryFee).toBe(0);
  });
  it("整包總實重低於門檻時，每終包加收一次，不按包內商品逐件", () => {
    const result = calculateSeaExpressPackedUnit(packed(8), standardRules, 45);
    expect(result.deliveryFee).toBe(100);
    expect(result.total).toBe(460);
  });
  it("整包30kg接受、超過拒絕，不套家具超重費", () => {
    expect(calculateSeaExpressPackedUnit(packed(30), standardRules, 45).weight).toBe(30);
    expect(() => calculateSeaExpressPackedUnit(packed(30.001), standardRules, 45)).toThrow();
  });
  it("轉板只有條件式提醒，沒有固定收費", () => {
    const result = calculateSeaExpressPackedUnit(packed(8, { length: 100, width: 100, height: 100 }), standardRules, 45);
    expect(result.transferBoardWarning).toBe(true);
    expect(result.transferBoardFee).toBeNull();
    expect(result.transferBoardNotice).toContain("實報實銷");
  });
});

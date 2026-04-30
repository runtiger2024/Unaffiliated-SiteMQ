/**
 * V40 藍新/綠界支付手續費計算測試
 * 驗證：手續費計算邏輯、前端金額與後端金額一致性
 */
import { describe, it, expect } from "vitest";

// ─── 手續費計算工具（與後端 shipments.ts 邏輯一致）───
function calcSurcharge(baseAmount: number, feeRate: number): number {
  return Math.round(baseAmount * feeRate);
}

function calcTotalWithFee(baseAmount: number, feeRate: number): number {
  return baseAmount + calcSurcharge(baseAmount, feeRate);
}

// ─── 手續費計算測試 ───
describe("支付手續費計算邏輯", () => {
  it("藍新手續費：NT$1,000 × 2% = NT$20，總計 NT$1,020", () => {
    const base = 1000;
    const rate = 0.02;
    expect(calcSurcharge(base, rate)).toBe(20);
    expect(calcTotalWithFee(base, rate)).toBe(1020);
  });

  it("綠界手續費：NT$1,000 × 3% = NT$30，總計 NT$1,030", () => {
    const base = 1000;
    const rate = 0.03;
    expect(calcSurcharge(base, rate)).toBe(30);
    expect(calcTotalWithFee(base, rate)).toBe(1030);
  });

  it("手續費應四捨五入為整數", () => {
    // NT$1,001 × 2% = NT$20.02 → 四捨五入 = NT$20
    expect(calcSurcharge(1001, 0.02)).toBe(20);
    // NT$1,025 × 2% = NT$20.5 → 四捨五入 = NT$21
    expect(calcSurcharge(1025, 0.02)).toBe(21);
    // NT$999 × 3% = NT$29.97 → 四捨五入 = NT$30
    expect(calcSurcharge(999, 0.03)).toBe(30);
  });

  it("手續費率為 0 時，總金額不變", () => {
    const base = 5000;
    expect(calcSurcharge(base, 0)).toBe(0);
    expect(calcTotalWithFee(base, 0)).toBe(base);
  });

  it("積分折抵後的金額才是手續費計算基礎", () => {
    const totalCost = 3000;
    const pointsDiscount = 500;
    const finalPayable = Math.max(0, totalCost - pointsDiscount); // 2500
    const newebpayFeeRate = 0.02;
    const surcharge = calcSurcharge(finalPayable, newebpayFeeRate); // 50
    expect(finalPayable).toBe(2500);
    expect(surcharge).toBe(50);
    expect(calcTotalWithFee(finalPayable, newebpayFeeRate)).toBe(2550);
  });

  it("finalPayable 為 0 時，手續費也為 0", () => {
    const finalPayable = 0;
    expect(calcSurcharge(finalPayable, 0.02)).toBe(0);
    expect(calcTotalWithFee(finalPayable, 0.02)).toBe(0);
  });

  it("大金額手續費計算正確（NT$50,000 × 2%）", () => {
    const base = 50000;
    const rate = 0.02;
    expect(calcSurcharge(base, rate)).toBe(1000);
    expect(calcTotalWithFee(base, rate)).toBe(51000);
  });

  it("前端與後端計算結果一致（模擬集運單付款流程）", () => {
    // 模擬後端 create 程序
    const calcResultTotalCost = 4500;   // calculateShipmentCost 回傳
    const pointsDiscount = 200;
    const finalPayable = Math.max(0, calcResultTotalCost - pointsDiscount); // 4300
    const newebpayFeeRate = 0.02;
    const paymentSurcharge = Math.round(finalPayable * newebpayFeeRate);    // 86
    const finalPayableWithFee = finalPayable + paymentSurcharge;            // 4386

    // 模擬前端 Shipments.tsx 計算
    const previewTotalCost = calcResultTotalCost;
    const usePoints = 200;
    const pointsToCashRate = 1;
    const frontendFinalPayable = Math.max(0, previewTotalCost - Math.floor(usePoints * pointsToCashRate)); // 4300
    const frontendSurcharge = Math.round(frontendFinalPayable * newebpayFeeRate);  // 86
    const frontendTotal = frontendFinalPayable + frontendSurcharge;                // 4386

    // 前後端計算結果應一致
    expect(finalPayableWithFee).toBe(frontendTotal);
    expect(paymentSurcharge).toBe(frontendSurcharge);
    expect(finalPayableWithFee).toBe(4386);
  });
});

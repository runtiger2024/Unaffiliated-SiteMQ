/**
 * V53 豐收款 Amount 單位轉換測試
 *
 * 根據豐收款 API 規格書 V2.4：
 * - Amount 單位為「分」（1/100 元）
 * - 若金額為 10 元則值請填入 1000
 * - 後兩位必須為 00（即不得有角、分的零頭）
 * - E0401 錯誤：直接傳元值（如 513）後兩位為 13，不符合規定
 * - 金額換算要求：傳元值 × 100（如 513 × 100 = 51300），後兩位為 00
 */
import { describe, it, expect } from "vitest";

// ─── 模擬 sinopac.ts 的 Amount 轉換邏輯 ───
function convertAmountToSinopac(ntAmount: number): number {
  const rawAmount = Math.round(ntAmount);
  if (rawAmount < 1) {
    throw new Error(`豐收款 Amount 必須為正整數，收到：${ntAmount}`);
  }
  // 元 → 分：乘以 100（豐收款規格 Amount 單位為分，後兩位必須為 00）
  return rawAmount * 100;
}

describe("V53 豐收款 Amount 單位轉換（元 → 分）", () => {
  it("NT$10 應轉換為 1000（規格書範例）", () => {
    expect(convertAmountToSinopac(10)).toBe(1000);
  });

  it("NT$500 應轉換為 50000（規格書範例）", () => {
    expect(convertAmountToSinopac(500)).toBe(50000);
  });

  it("NT$513 應轉換為 51300（原本 E0401 的金額）", () => {
    expect(convertAmountToSinopac(513)).toBe(51300);
  });

  it("NT$150 應轉換為 15000（原本 E0401 的金額）", () => {
    expect(convertAmountToSinopac(150)).toBe(15000);
  });

  it("NT$1 應轉換為 100（最小值）", () => {
    expect(convertAmountToSinopac(1)).toBe(100);
  });

  it("NT$1234 應轉換為 123400（任意金額）", () => {
    expect(convertAmountToSinopac(1234)).toBe(123400);
  });

  it("NT$30000 應轉換為 3000000（ATM 最高限額）", () => {
    expect(convertAmountToSinopac(30000)).toBe(3000000);
  });

  it("金額為 0 時應拋出錯誤", () => {
    expect(() => convertAmountToSinopac(0)).toThrow("豐收款 Amount 必須為正整數");
  });

  it("負數金額應拋出錯誤", () => {
    expect(() => convertAmountToSinopac(-100)).toThrow("豐收款 Amount 必須為正整數");
  });

  it("轉換後後兩位必須為 00（E0401 規定）", () => {
    // 任意整數元金額，轉換後後兩位都是 00
    const testAmounts = [1, 50, 99, 100, 150, 199, 200, 513, 1000, 9999, 30000];
    for (const ntAmount of testAmounts) {
      const sinopacAmount = convertAmountToSinopac(ntAmount);
      const lastTwoDigits = sinopacAmount % 100;
      expect(lastTwoDigits, `NT$${ntAmount} → ${sinopacAmount} 後兩位應為 00`).toBe(0);
    }
  });

  it("浮點數金額應四捨五入後轉換", () => {
    // NT$513.4 → round → 513 → 51300
    expect(convertAmountToSinopac(513.4)).toBe(51300);
    // NT$513.6 → round → 514 → 51400
    expect(convertAmountToSinopac(513.6)).toBe(51400);
  });
});

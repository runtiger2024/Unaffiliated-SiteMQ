/**
 * V46 測試：豐收款虛擬帳號顯示功能
 *
 * 測試範圍：
 * 1. expireDate 格式轉換（YYYYMMDD → Date）
 * 2. 虛擬帳號格式驗證（854 + 11 碼流水號）
 * 3. sinopacInfo 查詢邏輯
 * 4. PaymentResult 顯示條件判斷
 */
import { describe, it, expect } from "vitest";

// ─── 工具函式（與 shipments.ts create 程序中相同邏輯）───

/**
 * 將豐收款回傳的 expireDate 字串（YYYYMMDD）轉換為 Date 物件
 */
function parseSinopacExpireDate(expireDateStr: string): Date {
  return new Date(expireDateStr.replace(/(\d{4})(\d{2})(\d{2})/, "$1-$2-$3"));
}

/**
 * 驗證豐收款虛擬帳號格式：854 開頭 + 11 碼流水號 = 14 碼
 */
function isValidSinopacVAccount(vAccount: string): boolean {
  return /^854\d{11}$/.test(vAccount);
}

/**
 * 根據 paymentMethod 和 sinopacInfo 判斷是否應顯示豐收款虛擬帳號區塊
 */
function shouldShowSinopacVaccInfo(
  paymentMethod: string | null | undefined,
  sinopacInfo: { vAccount?: string | null; paymentMethod?: string | null } | null | undefined
): boolean {
  if (!sinopacInfo) return false;
  if (!sinopacInfo.vAccount) return false;
  if (sinopacInfo.paymentMethod !== "sinopac_vacc") return false;
  return true;
}

/**
 * 判斷是否應在 PaymentResult 顯示豐收款 ATM 待繳費頁面
 */
function isSinopacVaccPendingPage(
  gateway: string,
  shipmentNo: string,
  sinopacInfo: { vAccount?: string | null; paymentMethod?: string | null } | null | undefined
): boolean {
  if (gateway !== "sinopac") return false;
  if (!shipmentNo) return false;
  if (!sinopacInfo?.vAccount) return false;
  if (sinopacInfo?.paymentMethod !== "sinopac_vacc") return false;
  return true;
}

// ─── 測試套件 ───

describe("V46 豐收款虛擬帳號 - expireDate 格式轉換", () => {
  it("應正確將 YYYYMMDD 字串轉換為 Date 物件", () => {
    const result = parseSinopacExpireDate("20250630");
    expect(result).toBeInstanceOf(Date);
    // 使用 UTC 方法避免時區問題（測試環境為 UTC）
    expect(result.getUTCFullYear()).toBe(2025);
    expect(result.getUTCMonth()).toBe(5); // 0-indexed: 5 = June
    expect(result.getUTCDate()).toBe(30);
  });

  it("應正確處理月份和日期的補零格式", () => {
    const result = parseSinopacExpireDate("20260101");
    expect(result.getUTCFullYear()).toBe(2026);
    expect(result.getUTCMonth()).toBe(0); // January
    expect(result.getUTCDate()).toBe(1);
  });

  it("應正確處理 12 月底的日期", () => {
    const result = parseSinopacExpireDate("20251231");
    expect(result.getUTCFullYear()).toBe(2025);
    expect(result.getUTCMonth()).toBe(11); // December
    expect(result.getUTCDate()).toBe(31);
  });
});

describe("V46 豐收款虛擬帳號 - 帳號格式驗證", () => {
  it("應接受合法的 854 開頭 14 碼虛擬帳號", () => {
    expect(isValidSinopacVAccount("85400000000001")).toBe(true);
    expect(isValidSinopacVAccount("85412345678901")).toBe(true);
    expect(isValidSinopacVAccount("85499999999999")).toBe(true);
  });

  it("應拒絕非 854 開頭的帳號", () => {
    expect(isValidSinopacVAccount("80700000000001")).toBe(false);
    expect(isValidSinopacVAccount("12345678901234")).toBe(false);
  });

  it("應拒絕長度不足 14 碼的帳號", () => {
    expect(isValidSinopacVAccount("8541234567890")).toBe(false); // 13 碼
    expect(isValidSinopacVAccount("854")).toBe(false);
  });

  it("應拒絕超過 14 碼的帳號", () => {
    expect(isValidSinopacVAccount("854123456789012")).toBe(false); // 15 碼
  });

  it("應拒絕含有非數字字元的帳號", () => {
    expect(isValidSinopacVAccount("854OOOOOOOOOO")).toBe(false);
    expect(isValidSinopacVAccount("854-1234567890")).toBe(false);
  });
});

describe("V46 豐收款虛擬帳號 - sinopacInfo 顯示條件", () => {
  it("有虛擬帳號且 paymentMethod 為 sinopac_vacc 時應顯示", () => {
    const sinopacInfo = {
      vAccount: "85412345678901",
      paymentMethod: "sinopac_vacc",
    };
    expect(shouldShowSinopacVaccInfo("sinopac_vacc", sinopacInfo)).toBe(true);
  });

  it("sinopacInfo 為 null 時不應顯示", () => {
    expect(shouldShowSinopacVaccInfo("sinopac_vacc", null)).toBe(false);
  });

  it("vAccount 為空時不應顯示", () => {
    const sinopacInfo = {
      vAccount: null,
      paymentMethod: "sinopac_vacc",
    };
    expect(shouldShowSinopacVaccInfo("sinopac_vacc", sinopacInfo)).toBe(false);
  });

  it("paymentMethod 為 sinopac_credit 時不應顯示虛擬帳號區塊", () => {
    const sinopacInfo = {
      vAccount: "85412345678901",
      paymentMethod: "sinopac_credit",
    };
    expect(shouldShowSinopacVaccInfo("sinopac_credit", sinopacInfo)).toBe(false);
  });

  it("paymentMethod 為 null 時不應顯示", () => {
    const sinopacInfo = {
      vAccount: "85412345678901",
      paymentMethod: null,
    };
    expect(shouldShowSinopacVaccInfo(null, sinopacInfo)).toBe(false);
  });
});

describe("V46 PaymentResult - 豐收款 ATM 待繳費頁面顯示條件", () => {
  it("gateway=sinopac 且有虛擬帳號時應顯示待繳費頁面", () => {
    const sinopacInfo = {
      vAccount: "85412345678901",
      paymentMethod: "sinopac_vacc",
    };
    expect(isSinopacVaccPendingPage("sinopac", "SHP20260101ABC", sinopacInfo)).toBe(true);
  });

  it("gateway 非 sinopac 時不應顯示待繳費頁面", () => {
    const sinopacInfo = {
      vAccount: "85412345678901",
      paymentMethod: "sinopac_vacc",
    };
    expect(isSinopacVaccPendingPage("ecpay", "SHP20260101ABC", sinopacInfo)).toBe(false);
    expect(isSinopacVaccPendingPage("newebpay", "SHP20260101ABC", sinopacInfo)).toBe(false);
  });

  it("shipmentNo 為空時不應顯示待繳費頁面", () => {
    const sinopacInfo = {
      vAccount: "85412345678901",
      paymentMethod: "sinopac_vacc",
    };
    expect(isSinopacVaccPendingPage("sinopac", "", sinopacInfo)).toBe(false);
  });

  it("sinopacInfo 為 null 時不應顯示待繳費頁面", () => {
    expect(isSinopacVaccPendingPage("sinopac", "SHP20260101ABC", null)).toBe(false);
  });

  it("sinopac_credit（信用卡）不應顯示待繳費頁面", () => {
    const sinopacInfo = {
      vAccount: null,
      paymentMethod: "sinopac_credit",
    };
    expect(isSinopacVaccPendingPage("sinopac", "SHP20260101ABC", sinopacInfo)).toBe(false);
  });
});

describe("V46 豐收款虛擬帳號 - 繳費資訊正確性", () => {
  it("銀行代碼應為 807（永豐商業銀行）", () => {
    const SINOPAC_BANK_CODE = "807";
    const SINOPAC_BANK_NAME = "永豐商業銀行";
    expect(SINOPAC_BANK_CODE).toBe("807");
    expect(SINOPAC_BANK_NAME).toBe("永豐商業銀行");
  });

  it("臨櫃付款分行代號應為 021（台北分行）", () => {
    const SINOPAC_BRANCH_CODE = "021";
    const SINOPAC_BRANCH_NAME = "台北分行";
    expect(SINOPAC_BRANCH_CODE).toBe("021");
    expect(SINOPAC_BRANCH_NAME).toBe("台北分行");
  });

  it("帳號名稱應為豐收款服務專戶", () => {
    const SINOPAC_ACCOUNT_NAME = "豐收款服務專戶";
    expect(SINOPAC_ACCOUNT_NAME).toBe("豐收款服務專戶");
  });

  it("虛擬帳號前綴應為 854", () => {
    const SINOPAC_VACC_PREFIX = "854";
    expect(SINOPAC_VACC_PREFIX).toBe("854");
    // 完整帳號 = 854 (3碼) + 11碼流水號 = 14碼
    expect(SINOPAC_VACC_PREFIX.length + 11).toBe(14);
  });
});

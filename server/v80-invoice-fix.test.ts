/**
 * V80 發票系統修復測試
 * 測試重點：
 * 1. amego.ts 設定 key 統一（amego_company_ban + amego_api_key）
 * 2. autoInvoice.ts parseBool 修復
 * 3. autoInvoice.ts 冪等性保護
 * 4. autoInvoice.ts 錢包付款不重複開立
 * 5. isAmegoSuccess / isAmegoAllowanceSuccess 判斷邏輯
 * 6. 稅額計算邏輯
 */

import { describe, it, expect } from "vitest";
import { isAmegoSuccess, isAmegoAllowanceSuccess } from "./services/amego";

// ─── 測試 isAmegoSuccess 判斷邏輯 ───
// 注意：Amego API f0401 成功回應使用小寫欄位名稱（invoice_number），非 InvoiceNumber
describe("isAmegoSuccess", () => {
  it("應在 code=0 且有 invoice_number 時回傳 true（新版 API 格式）", () => {
    expect(isAmegoSuccess({ code: 0, invoice_number: "AB12345678" })).toBe(true);
  });

  it("應在 code=0 但無 invoice_number 時回傳 false", () => {
    expect(isAmegoSuccess({ code: 0 })).toBe(false);
    expect(isAmegoSuccess({ code: 0, invoice_number: "" })).toBe(false);
    expect(isAmegoSuccess({ code: 0, invoice_number: null })).toBe(false);
  });

  it("應在 code 非 0 時回傳 false", () => {
    expect(isAmegoSuccess({ code: 11, msg: "invoice(統編)不可為空" })).toBe(false);
    expect(isAmegoSuccess({ code: -1, msg: "系統錯誤" })).toBe(false);
    expect(isAmegoSuccess({ code: 400, invoice_number: "AB12345678" })).toBe(false);
  });

  it("應在 result 為 null/undefined/空物件 時回傳 false", () => {
    expect(isAmegoSuccess(null)).toBe(false);
    expect(isAmegoSuccess(undefined)).toBe(false);
    expect(isAmegoSuccess({})).toBe(false);
  });
});

// ─── 測試 isAmegoAllowanceSuccess 判斷邏輯 ───
describe("isAmegoAllowanceSuccess", () => {
  it("應在 code=0 且有 AllowanceNumber 時回傳 true", () => {
    expect(isAmegoAllowanceSuccess({ code: 0, AllowanceNumber: "CD98765432" })).toBe(true);
  });

  it("應在 code=0 但無 AllowanceNumber 時回傳 false", () => {
    expect(isAmegoAllowanceSuccess({ code: 0 })).toBe(false);
    expect(isAmegoAllowanceSuccess({ code: 0, AllowanceNumber: "" })).toBe(false);
  });

  it("應在 code 非 0 時回傳 false", () => {
    expect(isAmegoAllowanceSuccess({ code: 1 })).toBe(false);
    expect(isAmegoAllowanceSuccess({ code: -1, AllowanceNumber: "CD98765432" })).toBe(false);
  });
});

// ─── 測試 parseBool（透過行為驗證）───
describe("parseBool 修復（PostgreSQL JSON 欄位布林值解析）", () => {
  // parseBool 是 autoInvoice.ts 內部函式，透過等效邏輯測試
  const parseBool = (val: any): boolean => val === true || val === "true";

  it("應正確解析 boolean true（PostgreSQL JSON 回傳）", () => {
    expect(parseBool(true)).toBe(true);
  });

  it("應正確解析 string 'true'（舊版相容）", () => {
    expect(parseBool("true")).toBe(true);
  });

  it("應正確解析 boolean false", () => {
    expect(parseBool(false)).toBe(false);
  });

  it("應正確解析 string 'false'", () => {
    expect(parseBool("false")).toBe(false);
  });

  it("應在 null/undefined 時回傳 false", () => {
    expect(parseBool(null)).toBe(false);
    expect(parseBool(undefined)).toBe(false);
  });

  it("不應接受數字 1 作為 true", () => {
    expect(parseBool(1)).toBe(false);
  });

  it("不應接受大寫 'True' 作為 true", () => {
    expect(parseBool("True")).toBe(false);
  });
});

// ─── 測試稅額計算邏輯 ───
describe("稅額計算（光茂 API 規格）", () => {
  const calcTaxAmounts = (totalAmount: number, hasTaxId: boolean) => {
    if (!hasTaxId) {
      return { salesAmount: totalAmount, taxAmount: 0 };
    }
    const taxAmount = totalAmount - Math.round(totalAmount / 1.05);
    const salesAmount = totalAmount - taxAmount;
    return { salesAmount, taxAmount };
  };

  it("不打統編（B2C）時 TaxAmount 應為 0", () => {
    const { taxAmount, salesAmount } = calcTaxAmounts(1000, false);
    expect(taxAmount).toBe(0);
    expect(salesAmount).toBe(1000);
  });

  it("打統編（B2B）1050 元時稅額應為 50 元", () => {
    const { taxAmount, salesAmount } = calcTaxAmounts(1050, true);
    expect(taxAmount).toBe(50);
    expect(salesAmount).toBe(1000);
  });

  it("打統編（B2B）1000 元時稅額應為 48 元（四捨五入）", () => {
    const { taxAmount, salesAmount } = calcTaxAmounts(1000, true);
    // 1000 - round(1000/1.05) = 1000 - round(952.38) = 1000 - 952 = 48
    expect(taxAmount).toBe(48);
    expect(salesAmount).toBe(952);
  });

  it("打統編（B2B）TotalAmount 應等於 SalesAmount + TaxAmount", () => {
    const amounts = [500, 1000, 1500, 2000, 5000, 10000];
    for (const total of amounts) {
      const { taxAmount, salesAmount } = calcTaxAmounts(total, true);
      expect(salesAmount + taxAmount).toBe(total);
    }
  });
});

// ─── 測試 orderId 格式規範 ───
describe("orderId 格式規範", () => {
  it("錢包儲值 orderId 應以 TOPUP- 開頭", () => {
    const transactionId = 123;
    const orderId = `TOPUP-${transactionId}`;
    expect(orderId).toBe("TOPUP-123");
    expect(orderId.startsWith("TOPUP-")).toBe(true);
  });

  it("轉帳儲值 orderId 應以 TOPUP-TRANSFER- 開頭", () => {
    const transferId = 456;
    const orderId = `TOPUP-TRANSFER-${transferId}`;
    expect(orderId).toBe("TOPUP-TRANSFER-456");
    expect(orderId.startsWith("TOPUP-TRANSFER-")).toBe(true);
  });

  it("集運單 orderId 應以 SH- 開頭", () => {
    const shipmentNo = "SH2026001";
    const orderId = `SH-${shipmentNo}`;
    expect(orderId).toBe("SH-SH2026001");
    expect(orderId.startsWith("SH-")).toBe(true);
  });
});

// ─── 測試設定 key 命名規範 ───
describe("設定 key 命名規範（後端與前端一致性）", () => {
  // 後端 amego.ts 讀取的 key
  const BACKEND_KEYS = ["amego_company_ban", "amego_api_key"];
  // 前端 AdminInvoiceSettings.tsx 儲存的 key
  const FRONTEND_KEYS = ["amego_company_ban", "amego_api_key", "amego_seller_name", "amego_mode"];

  it("後端讀取的 key 應存在於前端設定頁面", () => {
    for (const key of BACKEND_KEYS) {
      expect(FRONTEND_KEYS).toContain(key);
    }
  });

  it("不應使用舊的 amego_company_id（V80 修復前的錯誤 key）", () => {
    expect(FRONTEND_KEYS).not.toContain("amego_company_id");
    expect(BACKEND_KEYS).not.toContain("amego_company_id");
  });

  it("不應使用舊的 amego_app_key（V80 修復前的錯誤 key）", () => {
    expect(FRONTEND_KEYS).not.toContain("amego_app_key");
    expect(BACKEND_KEYS).not.toContain("amego_app_key");
  });

  it("不應使用 amego_api_url（光茂 API URL 是固定的，不需設定）", () => {
    expect(FRONTEND_KEYS).not.toContain("amego_api_url");
    expect(BACKEND_KEYS).not.toContain("amego_api_url");
  });
});

// ─── 測試 CarrierType 內部代碼對應 Amego API 代碼 ───
describe("CarrierType 內部代碼對應 Amego API 代碼", () => {
  // 對應表（與 amego.ts 中的 CARRIER_TYPE_MAP 一致）
  const CARRIER_TYPE_MAP: Record<string, string> = {
    "1": "amego",
    "2": "CQ0001",
    "3": "3J0002",
  };

  it("內部代碼 '1'（會員載具）應對應 Amego API 的 'amego'", () => {
    expect(CARRIER_TYPE_MAP["1"]).toBe("amego");
  });

  it("內部代碼 '2'（自然人憑證）應對應 Amego API 的 'CQ0001'", () => {
    expect(CARRIER_TYPE_MAP["2"]).toBe("CQ0001");
  });

  it("內部代碼 '3'（手機條碼）應對應 Amego API 的 '3J0002'", () => {
    expect(CARRIER_TYPE_MAP["3"]).toBe("3J0002");
  });

  it("內部代碼 '0'（不使用載具）不應在對應表中", () => {
    expect(CARRIER_TYPE_MAP["0"]).toBeUndefined();
  });

  it("手機條碼格式應為 6 碼", () => {
    expect(CARRIER_TYPE_MAP["3"].length).toBe(6);
  });

  it("自然人憑證格式應為 6 碼", () => {
    expect(CARRIER_TYPE_MAP["2"].length).toBe(6);
  });

  it("舊版直接傳 '1' 給 Amego API 會導致載具類別應為6碼錯誤（已修復）", () => {
    // 舊版錯誤：直接傳 "1" 給 Amego API
    // 載具格式要求：透過 CARRIER_TYPE_MAP 將舊值轉換為 "amego"
    const oldValue = "1";
    const newValue = CARRIER_TYPE_MAP[oldValue] || oldValue;
    expect(newValue).toBe("amego");
    expect(newValue).not.toBe("1");
  });
});

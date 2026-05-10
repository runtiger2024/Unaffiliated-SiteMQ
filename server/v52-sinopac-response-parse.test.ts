/**
 * V52 豐收款回應解析測試
 *
 * 實測確認（2026-05-10）豐收款真實回應結構：
 * 信用卡：{ Status: "S", CardParam: { CardPayURL: "https://..." }, TSNo: "...", ... }
 * ATM：   { Status: "S", ATMParam: { VirtualAccount: "...", ExpireDate: "..." }, ... }
 * 失敗：  { Status: "F", Description: "Fxxxx – ...", ... }
 * 維護：  { Status: "M", Description: "M0001 – 系統維護中", ... }
 */
import { describe, it, expect } from "vitest";

// ─── 模擬 createSinopacOrder 的回應解析邏輯 ───

interface SinopacOrderResult {
  payToken: string;
  payUrl: string;
  orderNo: string;
  virtualAccount?: string;
  expireDate?: string;
}

function parseOrderCreateResponse(
  result: Record<string, any>,
  payType: "C" | "A",
  orderNo: string
): SinopacOrderResult {
  if (result.Status !== "S") {
    const errMsg = result.Description || result.Status || "未知錯誤";
    throw new Error(`豐收款建立訂單失敗：${errMsg}`);
  }

  let payUrl = "";
  const payToken = result.TSNo || "";
  let virtualAccount: string | undefined;
  let expireDate: string | undefined;

  if (payType === "C") {
    payUrl = result.CardParam?.CardPayURL || "";
    if (!payUrl) {
      throw new Error("豐收款信用卡訂單建立成功，但未收到付款 URL（CardParam.CardPayURL）");
    }
  } else if (payType === "A") {
    virtualAccount = result.ATMParam?.VirtualAccount || result.VirtualAccount || result.Account;
    expireDate = result.ATMParam?.ExpireDate || result.ExpireDate;
    payUrl = "";
  }

  return { payToken, payUrl, orderNo, virtualAccount, expireDate };
}

// ─── 測試套件 ───

describe("V52 豐收款信用卡回應解析", () => {
  // 實測回應範例（2026-05-10）
  const cardSuccessResponse = {
    OrderNo: "C1778430664341",
    ShopNo: "NA0639_001",
    TSNo: "NA063900000004",
    Amount: 50000,
    Status: "S",
    Description: "S0000 – 處理成功",
    PayType: "C",
    CardParam: {
      CardPayURL: "https://sandbox.sinopac.com/QPay.WebPaySite/Bridge/PayCard?TD=NA063900000004&TK=e632e3b4-1deb-470b-9331-5cce5a4595c4"
    }
  };

  it("應正確解析信用卡成功回應，取得 CardPayURL", () => {
    const result = parseOrderCreateResponse(cardSuccessResponse, "C", "C1778430664341");
    expect(result.payUrl).toBe("https://sandbox.sinopac.com/QPay.WebPaySite/Bridge/PayCard?TD=NA063900000004&TK=e632e3b4-1deb-470b-9331-5cce5a4595c4");
    expect(result.payToken).toBe("NA063900000004");
    expect(result.orderNo).toBe("C1778430664341");
    expect(result.virtualAccount).toBeUndefined();
  });

  it("應確認 payUrl 是完整的豐收款付款 URL", () => {
    const result = parseOrderCreateResponse(cardSuccessResponse, "C", "C1778430664341");
    expect(result.payUrl).toContain("sandbox.sinopac.com");
    expect(result.payUrl).toContain("PayCard");
    expect(result.payUrl).not.toBe("");
  });

  it("信用卡回應缺少 CardPayURL 時應拋出錯誤", () => {
    const badResponse = { ...cardSuccessResponse, CardParam: {} };
    expect(() => parseOrderCreateResponse(badResponse, "C", "C123")).toThrow("CardParam.CardPayURL");
  });

  it("信用卡回應 CardParam 為 undefined 時應拋出錯誤", () => {
    const { CardParam: _, ...noCardParam } = cardSuccessResponse;
    expect(() => parseOrderCreateResponse(noCardParam, "C", "C123")).toThrow("CardParam.CardPayURL");
  });
});

describe("V52 豐收款 ATM 虛擬帳號回應解析", () => {
  // ATM 成功回應範例（根據豐收款文件格式）
  const atmSuccessResponse = {
    OrderNo: "A1778430771425",
    ShopNo: "NA0639_001",
    TSNo: "NA063900000008",
    Amount: 50000,
    Status: "S",
    Description: "S0000 – 處理成功",
    PayType: "A",
    ATMParam: {
      VirtualAccount: "85412345678901",
      ExpireDate: "20260517"
    }
  };

  it("應正確解析 ATM 成功回應，取得虛擬帳號", () => {
    const result = parseOrderCreateResponse(atmSuccessResponse, "A", "A1778430771425");
    expect(result.virtualAccount).toBe("85412345678901");
    expect(result.expireDate).toBe("20260517");
    expect(result.payUrl).toBe("");
    expect(result.orderNo).toBe("A1778430771425");
  });

  it("ATM 回應的 payUrl 應為空字串（不需跳轉）", () => {
    const result = parseOrderCreateResponse(atmSuccessResponse, "A", "A123");
    expect(result.payUrl).toBe("");
  });

  it("應支援 ATMParam 不存在時的 fallback（VirtualAccount 在頂層）", () => {
    const legacyResponse = {
      ...atmSuccessResponse,
      ATMParam: undefined,
      VirtualAccount: "85499999999999",
      ExpireDate: "20260601"
    };
    const result = parseOrderCreateResponse(legacyResponse, "A", "A123");
    expect(result.virtualAccount).toBe("85499999999999");
    expect(result.expireDate).toBe("20260601");
  });
});

describe("V52 豐收款失敗回應解析", () => {
  it("Status: F 應拋出含 Description 的錯誤訊息", () => {
    const failResponse = {
      Status: "F",
      Description: "F0001 – 商店編號不存在",
    };
    expect(() => parseOrderCreateResponse(failResponse, "C", "C123"))
      .toThrow("豐收款建立訂單失敗：F0001 – 商店編號不存在");
  });

  it("Status: M（系統維護）應拋出含 Description 的錯誤訊息", () => {
    // 實測 ATM 回應（2026-05-10）
    const maintenanceResponse = {
      OrderNo: "A1778430771425",
      ShopNo: "NA0639_001",
      TSNo: "",
      Amount: 50000,
      Status: "M",
      Description: "M0001 – 系統維護中",
      PayType: "A"
    };
    expect(() => parseOrderCreateResponse(maintenanceResponse, "A", "A123"))
      .toThrow("豐收款建立訂單失敗：M0001 – 系統維護中");
  });

  it("Status 非 S 且無 Description 時應顯示 Status 值", () => {
    const unknownFailResponse = { Status: "E" };
    expect(() => parseOrderCreateResponse(unknownFailResponse, "C", "C123"))
      .toThrow("豐收款建立訂單失敗：E");
  });

  it("Status 非 S 且無任何欄位時應顯示「未知錯誤」", () => {
    const emptyResponse = {};
    expect(() => parseOrderCreateResponse(emptyResponse, "C", "C123"))
      .toThrow("豐收款建立訂單失敗：未知錯誤");
  });

  it("舊版 Status: 0000 不再視為成功（應拋出錯誤）", () => {
    // 修復後只接受 Status: "S"，舊版 0000 格式不再支援
    const oldFormatResponse = { Status: "0000" };
    expect(() => parseOrderCreateResponse(oldFormatResponse, "C", "C123"))
      .toThrow("豐收款建立訂單失敗：0000");
  });
});

describe("V52 豐收款 TSNo 作為 payToken", () => {
  it("payToken 應使用 TSNo 欄位（交易序號）", () => {
    const response = {
      Status: "S",
      TSNo: "NA063900000004",
      CardParam: { CardPayURL: "https://example.com/pay" }
    };
    const result = parseOrderCreateResponse(response, "C", "C123");
    expect(result.payToken).toBe("NA063900000004");
  });

  it("TSNo 不存在時 payToken 應為空字串", () => {
    const response = {
      Status: "S",
      CardParam: { CardPayURL: "https://example.com/pay" }
    };
    const result = parseOrderCreateResponse(response, "C", "C123");
    expect(result.payToken).toBe("");
  });
});

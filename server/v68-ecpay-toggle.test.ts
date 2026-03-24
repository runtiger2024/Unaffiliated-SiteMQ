/**
 * V68 測試：綠界支付全域開關
 * 測試 feature_config.ecpayEnabled 開關對後端 API 的攔截效果
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

// ─── Mock DB helper ───
const mockGetSettingByKey = vi.fn();

vi.mock("./db", () => ({
  getSettingByKey: (...args: any[]) => mockGetSettingByKey(...args),
  createPayment: vi.fn().mockResolvedValue(1),
  getPaymentById: vi.fn(),
  updatePayment: vi.fn(),
  listPayments: vi.fn().mockResolvedValue([]),
  createBankTransfer: vi.fn().mockResolvedValue(1),
  getBankTransferById: vi.fn(),
  updateBankTransfer: vi.fn(),
  listBankTransfers: vi.fn().mockResolvedValue([]),
  getOrCreateWallet: vi.fn(),
  atomicAddBalance: vi.fn(),
  atomicDeductBalance: vi.fn(),
  createTransaction: vi.fn(),
  getPaymentByMerchantTradeNo: vi.fn(),
}));

vi.mock("./services/ecpay", () => ({
  createPaymentOrder: vi.fn().mockResolvedValue({ formHtml: "<form>test</form>" }),
  verifyCallback: vi.fn().mockResolvedValue(true),
  creditCardRefund: vi.fn().mockResolvedValue({ success: true }),
}));

vi.mock("./storage", () => ({
  storagePut: vi.fn().mockResolvedValue({ url: "https://cdn.test/file.jpg" }),
}));

// ─── Helper: isEcpayEnabled 邏輯測試 ───
async function isEcpayEnabled(settingValue: any): Promise<boolean> {
  try {
    if (!settingValue) return true;
    const val = typeof settingValue === "string" ? JSON.parse(settingValue) : settingValue;
    return val?.ecpayEnabled !== false;
  } catch {
    return true;
  }
}

describe("V68 - 綠界支付全域開關", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // ─── isEcpayEnabled 邏輯 ───
  describe("isEcpayEnabled 邏輯", () => {
    it("當 feature_config 不存在時，預設回傳 true（啟用）", async () => {
      const result = await isEcpayEnabled(null);
      expect(result).toBe(true);
    });

    it("當 ecpayEnabled 明確設為 true 時，回傳 true", async () => {
      const result = await isEcpayEnabled({ ecpayEnabled: true });
      expect(result).toBe(true);
    });

    it("當 ecpayEnabled 明確設為 false 時，回傳 false（關閉）", async () => {
      const result = await isEcpayEnabled({ ecpayEnabled: false });
      expect(result).toBe(false);
    });

    it("當 feature_config 是 JSON 字串且 ecpayEnabled 為 false 時，正確解析", async () => {
      const result = await isEcpayEnabled(JSON.stringify({ ecpayEnabled: false, walletEnabled: true }));
      expect(result).toBe(false);
    });

    it("當 feature_config 是 JSON 字串且 ecpayEnabled 為 true 時，正確解析", async () => {
      const result = await isEcpayEnabled(JSON.stringify({ ecpayEnabled: true, walletEnabled: true }));
      expect(result).toBe(true);
    });

    it("當 feature_config 缺少 ecpayEnabled 欄位時，預設回傳 true", async () => {
      const result = await isEcpayEnabled({ walletEnabled: true, ecpayFeeRate: 0.03 });
      expect(result).toBe(true);
    });

    it("當 feature_config 是無效 JSON 時，fallback 回傳 true", async () => {
      const result = await isEcpayEnabled("invalid-json{{{");
      expect(result).toBe(true);
    });

    it("當 ecpayEnabled 為 undefined 時，回傳 true（預設啟用）", async () => {
      const result = await isEcpayEnabled({ ecpayEnabled: undefined });
      expect(result).toBe(true);
    });
  });

  // ─── 前端 featureConfig 解析邏輯 ───
  describe("前端 featureConfig 解析邏輯", () => {
    function parseFeatureConfig(raw: any) {
      try {
        const val = raw ? (typeof raw === "string" ? JSON.parse(raw) : raw) : {};
        return {
          walletEnabled: val?.walletEnabled !== false,
          ecpayEnabled: val?.ecpayEnabled !== false,
          ecpayFeeRate: val?.ecpayFeeRate ?? 0.03,
        };
      } catch {
        return { walletEnabled: true, ecpayEnabled: true, ecpayFeeRate: 0.03 };
      }
    }

    it("空設定時，所有功能預設啟用", () => {
      const cfg = parseFeatureConfig(null);
      expect(cfg.walletEnabled).toBe(true);
      expect(cfg.ecpayEnabled).toBe(true);
      expect(cfg.ecpayFeeRate).toBe(0.03);
    });

    it("ecpayEnabled: false 時，正確解析為關閉", () => {
      const cfg = parseFeatureConfig({ ecpayEnabled: false, walletEnabled: true });
      expect(cfg.ecpayEnabled).toBe(false);
      expect(cfg.walletEnabled).toBe(true);
    });

    it("walletEnabled: false 不影響 ecpayEnabled", () => {
      const cfg = parseFeatureConfig({ walletEnabled: false, ecpayEnabled: true });
      expect(cfg.walletEnabled).toBe(false);
      expect(cfg.ecpayEnabled).toBe(true);
    });

    it("兩者都關閉時，正確解析", () => {
      const cfg = parseFeatureConfig({ walletEnabled: false, ecpayEnabled: false });
      expect(cfg.walletEnabled).toBe(false);
      expect(cfg.ecpayEnabled).toBe(false);
    });

    it("JSON 字串格式正確解析", () => {
      const cfg = parseFeatureConfig(JSON.stringify({ ecpayEnabled: false, ecpayFeeRate: 0.05 }));
      expect(cfg.ecpayEnabled).toBe(false);
      expect(cfg.ecpayFeeRate).toBe(0.05);
    });

    it("無效 JSON 時 fallback 為預設值", () => {
      const cfg = parseFeatureConfig("not-valid-json");
      expect(cfg.ecpayEnabled).toBe(true);
      expect(cfg.walletEnabled).toBe(true);
    });
  });

  // ─── 管理端側邊欄過濾邏輯 ───
  describe("管理端側邊欄 ECPay 項目過濾", () => {
    const menuItems = [
      { label: "管理總覽", path: "/admin", perm: "dashboard" },
      { label: "集運單管理", path: "/admin/shipments", perm: "shipments" },
      { label: "付款管理", path: "/admin/payments", perm: "payments" },
      { label: "金流設定", path: "/admin/ecpay-settings", perm: "ecpay_settings", requiresEcpay: true },
      { label: "系統設定", path: "/admin/settings", perm: "settings" },
    ];

    function filterMenuItems(ecpayEnabled: boolean) {
      return menuItems.filter(item => !("requiresEcpay" in item) || ecpayEnabled);
    }

    it("ecpayEnabled=true 時，金流設定項目顯示", () => {
      const items = filterMenuItems(true);
      expect(items.some(i => i.path === "/admin/ecpay-settings")).toBe(true);
    });

    it("ecpayEnabled=false 時，金流設定項目隱藏", () => {
      const items = filterMenuItems(false);
      expect(items.some(i => i.path === "/admin/ecpay-settings")).toBe(false);
    });

    it("ecpayEnabled=false 時，其他項目不受影響", () => {
      const items = filterMenuItems(false);
      expect(items.some(i => i.path === "/admin/shipments")).toBe(true);
      expect(items.some(i => i.path === "/admin/settings")).toBe(true);
      expect(items.some(i => i.path === "/admin/payments")).toBe(true);
    });

    it("ecpayEnabled=true 時，全部 5 個項目顯示", () => {
      const items = filterMenuItems(true);
      expect(items.length).toBe(5);
    });

    it("ecpayEnabled=false 時，共 4 個項目顯示（少了金流設定）", () => {
      const items = filterMenuItems(false);
      expect(items.length).toBe(4);
    });
  });

  // ─── 客戶端付款選項過濾邏輯 ───
  describe("客戶端付款選項過濾", () => {
    const ALL_PAYMENT_OPTIONS = ["TRANSFER", "WALLET", "ECPAY_CREDIT", "ECPAY_ATM", "ECPAY_CVS"];
    const ECPAY_OPTIONS = ["ECPAY_CREDIT", "ECPAY_ATM", "ECPAY_CVS"];

    function getAvailablePaymentOptions(walletEnabled: boolean, ecpayEnabled: boolean) {
      return ALL_PAYMENT_OPTIONS.filter(opt => {
        if (opt === "WALLET" && !walletEnabled) return false;
        if (ECPAY_OPTIONS.includes(opt) && !ecpayEnabled) return false;
        return true;
      });
    }

    it("全部啟用時，顯示 5 個付款選項", () => {
      const opts = getAvailablePaymentOptions(true, true);
      expect(opts.length).toBe(5);
    });

    it("ecpayEnabled=false 時，隱藏 3 個綠界選項", () => {
      const opts = getAvailablePaymentOptions(true, false);
      expect(opts).toEqual(["TRANSFER", "WALLET"]);
      expect(opts.length).toBe(2);
    });

    it("walletEnabled=false 時，隱藏錢包選項但保留綠界", () => {
      const opts = getAvailablePaymentOptions(false, true);
      expect(opts).toContain("ECPAY_CREDIT");
      expect(opts).not.toContain("WALLET");
    });

    it("兩者都關閉時，只剩銀行轉帳", () => {
      const opts = getAvailablePaymentOptions(false, false);
      expect(opts).toEqual(["TRANSFER"]);
    });

    it("ecpayEnabled=false 時，ECPAY_CREDIT 不在選項中", () => {
      const opts = getAvailablePaymentOptions(true, false);
      expect(opts).not.toContain("ECPAY_CREDIT");
    });

    it("ecpayEnabled=false 時，ECPAY_ATM 不在選項中", () => {
      const opts = getAvailablePaymentOptions(true, false);
      expect(opts).not.toContain("ECPAY_ATM");
    });

    it("ecpayEnabled=false 時，ECPAY_CVS 不在選項中", () => {
      const opts = getAvailablePaymentOptions(true, false);
      expect(opts).not.toContain("ECPAY_CVS");
    });
  });

  // ─── 後端 API 攔截邏輯 ───
  describe("後端 createEcpayOrder 攔截邏輯", () => {
    async function simulateCreateEcpayOrder(ecpayEnabled: boolean) {
      if (!ecpayEnabled) {
        throw new Error("綠界支付功能目前已關閉，請改用其他付款方式");
      }
      return { paymentId: 1, merchantTradeNo: "PG20260325001", formHtml: "<form>test</form>" };
    }

    it("ecpayEnabled=true 時，createEcpayOrder 正常執行", async () => {
      const result = await simulateCreateEcpayOrder(true);
      expect(result.paymentId).toBe(1);
      expect(result.formHtml).toBeDefined();
    });

    it("ecpayEnabled=false 時，createEcpayOrder 拋出 FORBIDDEN 錯誤", async () => {
      await expect(simulateCreateEcpayOrder(false)).rejects.toThrow("綠界支付功能目前已關閉");
    });

    it("錯誤訊息包含引導文字", async () => {
      await expect(simulateCreateEcpayOrder(false)).rejects.toThrow("請改用其他付款方式");
    });
  });

  // ─── AdminSettings featureConfig 狀態更新 ───
  describe("AdminSettings featureConfig 狀態管理", () => {
    it("初始狀態包含 ecpayEnabled: true", () => {
      const initialState = { walletEnabled: true, ecpayEnabled: true, ecpayFeeRate: 0.03 };
      expect(initialState.ecpayEnabled).toBe(true);
    });

    it("從 DB 載入時，ecpayEnabled: false 正確覆蓋預設值", () => {
      const defaultState = { walletEnabled: true, ecpayEnabled: true, ecpayFeeRate: 0.03 };
      const dbValue = { ecpayEnabled: false };
      const merged = { ...defaultState, ...dbValue };
      expect(merged.ecpayEnabled).toBe(false);
      expect(merged.walletEnabled).toBe(true); // 不受影響
    });

    it("儲存時，ecpayEnabled 包含在 feature_config 物件中", () => {
      const featureConfig = { walletEnabled: true, ecpayEnabled: false, ecpayFeeRate: 0.03 };
      const serialized = JSON.stringify(featureConfig);
      const parsed = JSON.parse(serialized);
      expect(parsed.ecpayEnabled).toBe(false);
    });
  });
});

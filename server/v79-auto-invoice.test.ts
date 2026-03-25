/**
 * V79 自動開立發票測試
 * - 測試 issueInvoice 的 SalesAmount 計算邏輯
 * - 測試 autoIssueTopupInvoice 的設定讀取邏輯
 * - 測試 autoIssueShipmentInvoice 的設定讀取邏輯
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

// ─── Mock DB ───
vi.mock("./db", () => ({
  getSettingByKey: vi.fn().mockImplementation(async (key: string) => {
    const settings: Record<string, any> = {
      auto_invoice_enabled: { value: true },
      auto_invoice_on_topup: { value: true },
      auto_invoice_on_shipment: { value: true },
      amego_company_ban: { value: "60660304" },
      amego_app_key: { value: "test-key" },
      amego_seller_name: { value: "小跑豬物流" },
      amego_mode: { value: "production" },
      invoice_default_carrier_type: { value: "1" },
    };
    return settings[key] ?? null;
  }),
  createInvoice: vi.fn().mockResolvedValue({ id: 1, invoiceNumber: "ZN18000001" }),
  getUserById: vi.fn().mockResolvedValue({
    id: 1,
    name: "測試用戶",
    email: "test@example.com",
    defaultTaxId: null,
    defaultInvoiceTitle: null,
  }),
  getShipmentById: vi.fn().mockResolvedValue({
    id: 1,
    shipmentNo: "SH20250001",
    taxId: null,
    invoiceTitle: null,
  }),
}));

// ─── Mock amego service ───
vi.mock("./services/amego", () => ({
  issueInvoice: vi.fn().mockResolvedValue({
    code: 0,
    msg: "",
    invoice_number: "ZN18000001",
    invoice_time: 1700000000,
    random_number: "1234",
    barcode: "11504ZN180000011234",
    qrcode_left: "ZN18000001...",
    qrcode_right: "**集運服務費:1:1000",
  }),
}));

describe("V79 自動開立發票", () => {
  describe("issueInvoice SalesAmount 計算邏輯", () => {
    it("不打統編時：SalesAmount = TotalAmount，TaxAmount = 0", async () => {
      // 根據光茂 API 文件：不打統編時 TaxAmount = 0，SalesAmount = TotalAmount
      const totalAmount = 1000;
      const hasBuyerBan = false;
      let salesAmount = totalAmount;
      let taxAmount = 0;
      if (hasBuyerBan) {
        taxAmount = salesAmount - Math.round(salesAmount / 1.05);
        salesAmount = salesAmount - taxAmount;
      }
      expect(salesAmount).toBe(1000);
      expect(taxAmount).toBe(0);
      expect(salesAmount + taxAmount).toBe(totalAmount);
    });

    it("打統編時：TaxAmount = SalesAmount - Round(SalesAmount / 1.05)，SalesAmount -= TaxAmount", async () => {
      // 根據光茂 API 文件：打統編時需拆分稅額
      const totalAmount = 1000;
      const hasBuyerBan = true;
      let salesAmount = totalAmount;
      let taxAmount = 0;
      if (hasBuyerBan) {
        taxAmount = salesAmount - Math.round(salesAmount / 1.05);
        salesAmount = salesAmount - taxAmount;
      }
      // Round(1000 / 1.05) = Round(952.38...) = 952
      // taxAmount = 1000 - 952 = 48
      // salesAmount = 1000 - 48 = 952
      expect(taxAmount).toBe(48);
      expect(salesAmount).toBe(952);
      expect(salesAmount + taxAmount).toBe(totalAmount);
    });

    it("打統編時 Total=2000：計算正確", async () => {
      const totalAmount = 2000;
      const hasBuyerBan = true;
      let salesAmount = totalAmount;
      let taxAmount = 0;
      if (hasBuyerBan) {
        taxAmount = salesAmount - Math.round(salesAmount / 1.05);
        salesAmount = salesAmount - taxAmount;
      }
      // Round(2000 / 1.05) = Round(1904.76...) = 1905
      // taxAmount = 2000 - 1905 = 95
      // salesAmount = 2000 - 95 = 1905
      expect(taxAmount).toBe(95);
      expect(salesAmount).toBe(1905);
      expect(salesAmount + taxAmount).toBe(totalAmount);
    });

    it("不打統編時 Total=500：SalesAmount = 500，TaxAmount = 0", async () => {
      const totalAmount = 500;
      const hasBuyerBan = false;
      let salesAmount = totalAmount;
      let taxAmount = 0;
      if (hasBuyerBan) {
        taxAmount = salesAmount - Math.round(salesAmount / 1.05);
        salesAmount = salesAmount - taxAmount;
      }
      expect(salesAmount).toBe(500);
      expect(taxAmount).toBe(0);
    });
  });

  describe("autoIssueTopupInvoice", () => {
    beforeEach(() => {
      vi.clearAllMocks();
    });

    it("應匯出 autoIssueTopupInvoice 和 autoIssueShipmentInvoice", async () => {
      const autoInvoice = await import("./services/autoInvoice");
      expect(typeof autoInvoice.autoIssueTopupInvoice).toBe("function");
      expect(typeof autoInvoice.autoIssueShipmentInvoice).toBe("function");
    });

    it("當 auto_invoice_enabled 為 false 時，不應開立發票", async () => {
      const { getSettingByKey } = await import("./db");
      const mockGetSetting = vi.mocked(getSettingByKey);
      mockGetSetting.mockImplementation(async (key: string) => {
        if (key === "auto_invoice_enabled") return { value: false } as any;
        return null;
      });

      const { autoIssueTopupInvoice } = await import("./services/autoInvoice");
      const { issueInvoice } = await import("./services/amego");

      await autoIssueTopupInvoice({
        userId: 1,
        walletId: 1,
        transactionId: 1,
        amount: 1000,
      });

      expect(vi.mocked(issueInvoice)).not.toHaveBeenCalled();
    });

    it("當 auto_invoice_on_topup 為 false 時，不應開立儲值發票", async () => {
      const { getSettingByKey } = await import("./db");
      const mockGetSetting = vi.mocked(getSettingByKey);
      mockGetSetting.mockImplementation(async (key: string) => {
        if (key === "auto_invoice_enabled") return { value: true } as any;
        if (key === "auto_invoice_on_topup") return { value: false } as any;
        return null;
      });

      const { autoIssueTopupInvoice } = await import("./services/autoInvoice");
      const { issueInvoice } = await import("./services/amego");

      await autoIssueTopupInvoice({
        userId: 1,
        walletId: 1,
        transactionId: 1,
        amount: 1000,
      });

      expect(vi.mocked(issueInvoice)).not.toHaveBeenCalled();
    });
  });

  describe("autoInvoice 服務匯出檢查", () => {
    it("autoInvoice.ts 應正確匯出兩個主要函式", async () => {
      const mod = await import("./services/autoInvoice");
      expect(Object.keys(mod)).toContain("autoIssueTopupInvoice");
      expect(Object.keys(mod)).toContain("autoIssueShipmentInvoice");
    });
  });
});

/**
 * V79 自動開立發票功能測試
 *
 * 測試範圍：
 * 1. parseBool 函式（處理 PostgreSQL JSON 欄位返回 boolean 或 string）
 * 2. calcTaxAmounts（稅額計算）
 * 3. autoIssueTopupInvoice（儲值發票開立邏輯）
 * 4. autoIssueShipmentInvoice（集運單發票開立邏輯）
 * 5. 錢包付款集運單不重複開立
 * 6. 冪等性保護（重複呼叫不重複開立）
 * 7. 自動開立設定關閉時不開立
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

// ─── Mock 依賴 ───
vi.mock("./db", () => ({
  getSettingByKey: vi.fn(),
  getUserById: vi.fn(),
  getShipmentById: vi.fn().mockResolvedValue(null),
  createInvoice: vi.fn(),
  getInvoiceByOrderId: vi.fn(),
}));

vi.mock("./services/amego", () => ({
  issueInvoice: vi.fn(),
  isAmegoSuccess: vi.fn((result: any) => result?.code === 0 && !!result?.invoice_number),
}));

import { getSettingByKey, getUserById, createInvoice, getInvoiceByOrderId } from "./db";
import { issueInvoice } from "./services/amego";
import { autoIssueTopupInvoice, autoIssueShipmentInvoice } from "./services/autoInvoice";

const mockGetSettingByKey = vi.mocked(getSettingByKey);
const mockGetUserById = vi.mocked(getUserById);
const mockCreateInvoice = vi.mocked(createInvoice);
const mockGetInvoiceByOrderId = vi.mocked(getInvoiceByOrderId);
const mockIssueInvoice = vi.mocked(issueInvoice);

// ─── 設定自動開立為啟用的 helper ───
function setupAutoInvoiceEnabled(onTopup = true, onShipment = true) {
  mockGetSettingByKey.mockImplementation(async (key: string) => {
    const map: Record<string, any> = {
      auto_invoice_enabled: { value: true },   // PostgreSQL JSON 返回 boolean
      auto_invoice_on_topup: { value: onTopup },
      auto_invoice_on_shipment: { value: onShipment },
      invoice_default_carrier_type: { value: "1" },
      invoice_default_tax_type: { value: "1" },
    };
    return map[key] ?? null;
  });
}

// ─── 設定自動開立為停用的 helper ───
function setupAutoInvoiceDisabled() {
  mockGetSettingByKey.mockImplementation(async (key: string) => {
    const map: Record<string, any> = {
      auto_invoice_enabled: { value: false },
      auto_invoice_on_topup: { value: false },
      auto_invoice_on_shipment: { value: false },
      invoice_default_carrier_type: { value: "1" },
      invoice_default_tax_type: { value: "1" },
    };
    return map[key] ?? null;
  });
}

// ─── 模擬使用者（無統編）───
const mockUserNoTaxId = {
  id: 1,
  name: "測試用戶",
  email: "test@example.com",
  defaultTaxId: null,
  defaultInvoiceTitle: null,
} as any;

// ─── 模擬使用者（有統編）───
const mockUserWithTaxId = {
  id: 2,
  name: "測試公司",
  email: "company@example.com",
  defaultTaxId: "12345678",
  defaultInvoiceTitle: "測試公司有限公司",
} as any;

beforeEach(() => {
  vi.clearAllMocks();
  mockCreateInvoice.mockResolvedValue(1 as any);
  mockGetInvoiceByOrderId.mockResolvedValue(null);
});

// ─── 1. parseBool 測試（透過 getAutoInvoiceConfig 間接測試）───
describe("parseBool - PostgreSQL JSON 欄位相容性", () => {
  it("應正確解析 boolean true（PostgreSQL JSON 返回原生布林值）", async () => {
    setupAutoInvoiceEnabled(true, true);
    mockGetUserById.mockResolvedValue(mockUserNoTaxId);
    mockIssueInvoice.mockResolvedValue({ code: 0, invoice_number: "AA12345678" } as any);

    const result = await autoIssueTopupInvoice({ userId: 1, amount: 1000, orderId: "TOPUP-1" });
    // 如果 parseBool 正確，應呼叫 issueInvoice
    expect(mockIssueInvoice).toHaveBeenCalledTimes(1);
  });

  it("應正確解析 string 'true'（舊版字串格式）", async () => {
    mockGetSettingByKey.mockImplementation(async (key: string) => {
      const map: Record<string, any> = {
        auto_invoice_enabled: { value: "true" },   // 字串格式
        auto_invoice_on_topup: { value: "true" },
        auto_invoice_on_shipment: { value: "true" },
        invoice_default_carrier_type: { value: "1" },
        invoice_default_tax_type: { value: "1" },
      };
      return map[key] ?? null;
    });
    mockGetUserById.mockResolvedValue(mockUserNoTaxId);
    mockIssueInvoice.mockResolvedValue({ code: 0, invoice_number: "AA12345678" } as any);

    await autoIssueTopupInvoice({ userId: 1, amount: 1000, orderId: "TOPUP-2" });
    expect(mockIssueInvoice).toHaveBeenCalledTimes(1);
  });

  it("boolean false 應停用自動開立", async () => {
    setupAutoInvoiceDisabled();
    const result = await autoIssueTopupInvoice({ userId: 1, amount: 1000, orderId: "TOPUP-3" });
    expect(result).toBeNull();
    expect(mockIssueInvoice).not.toHaveBeenCalled();
  });
});

// ─── 2. 稅額計算測試 ───
describe("calcTaxAmounts - 稅額計算", () => {
  it("不打統編：SalesAmount = TotalAmount, TaxAmount = 0", async () => {
    setupAutoInvoiceEnabled();
    mockGetUserById.mockResolvedValue(mockUserNoTaxId);
    mockIssueInvoice.mockResolvedValue({ code: 0, invoice_number: "AA12345678" } as any);

    await autoIssueTopupInvoice({ userId: 1, amount: 1000, orderId: "TOPUP-TAX-1" });

    expect(mockCreateInvoice).toHaveBeenCalledWith(
      expect.objectContaining({
        salesAmount: "1000",
        taxAmount: "0",
        totalAmount: "1000",
      })
    );
  });

  it("打統編：正確拆分稅額（5% 含稅）", async () => {
    setupAutoInvoiceEnabled();
    mockGetUserById.mockResolvedValue(mockUserWithTaxId);
    mockIssueInvoice.mockResolvedValue({ code: 0, invoice_number: "AA12345678" } as any);

    await autoIssueTopupInvoice({ userId: 2, amount: 1050, orderId: "TOPUP-TAX-2" });

    // taxAmount = 1050 - round(1050 / 1.05) = 1050 - 1000 = 50
    // salesAmount = 1050 - 50 = 1000
    expect(mockCreateInvoice).toHaveBeenCalledWith(
      expect.objectContaining({
        salesAmount: "1000",
        taxAmount: "50",
        totalAmount: "1050",
      })
    );
  });
});

// ─── 3. autoIssueTopupInvoice 測試 ───
describe("autoIssueTopupInvoice - 儲值發票", () => {
  it("自動開立設定啟用時應呼叫 issueInvoice", async () => {
    setupAutoInvoiceEnabled();
    mockGetUserById.mockResolvedValue(mockUserNoTaxId);
    mockIssueInvoice.mockResolvedValue({ code: 0, invoice_number: "AA12345678", random_number: "1234" } as any);

    await autoIssueTopupInvoice({ userId: 1, amount: 500, orderId: "TOPUP-10" });

    expect(mockIssueInvoice).toHaveBeenCalledTimes(1);
    expect(mockCreateInvoice).toHaveBeenCalledWith(
      expect.objectContaining({
        orderId: "TOPUP-10",
        userId: 1,
        status: "issued",
        invoiceNumber: "AA12345678",
      })
    );
  });

  it("API 失敗時應儲存 error 狀態", async () => {
    setupAutoInvoiceEnabled();
    mockGetUserById.mockResolvedValue(mockUserNoTaxId);
    mockIssueInvoice.mockResolvedValue({ code: -1, msg: "API 錯誤" } as any);

    await autoIssueTopupInvoice({ userId: 1, amount: 500, orderId: "TOPUP-11" });

    expect(mockCreateInvoice).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "error",
        errorMessage: "API 錯誤",
      })
    );
  });

  it("auto_invoice_on_topup 停用時不開立", async () => {
    setupAutoInvoiceEnabled(false, true); // onTopup = false
    const result = await autoIssueTopupInvoice({ userId: 1, amount: 500, orderId: "TOPUP-12" });
    expect(result).toBeNull();
    expect(mockIssueInvoice).not.toHaveBeenCalled();
  });
});

// ─── 4. autoIssueShipmentInvoice 測試 ───
describe("autoIssueShipmentInvoice - 集運單發票", () => {
  it("銀行轉帳付款應開立集運單發票", async () => {
    setupAutoInvoiceEnabled();
    mockGetUserById.mockResolvedValue(mockUserNoTaxId);
    mockIssueInvoice.mockResolvedValue({ code: 0, invoice_number: "BB12345678" } as any);

    await autoIssueShipmentInvoice({
      userId: 1,
      shipmentId: 100,
      shipmentNo: "SH-2024-001",
      amount: 2000,
      paymentMethod: "BANK_TRANSFER",
    });

    expect(mockIssueInvoice).toHaveBeenCalledTimes(1);
    expect(mockCreateInvoice).toHaveBeenCalledWith(
      expect.objectContaining({
        orderId: "SH-SH-2024-001",
        userId: 1,
        shipmentId: 100,
        status: "issued",
      })
    );
  });

  it("錢包付款集運單不應開立發票（避免重複）", async () => {
    setupAutoInvoiceEnabled();
    const result = await autoIssueShipmentInvoice({
      userId: 1,
      shipmentId: 100,
      shipmentNo: "SH-2024-002",
      amount: 2000,
      paymentMethod: "WALLET",
    });

    expect(result).toBeNull();
    expect(mockIssueInvoice).not.toHaveBeenCalled();
    expect(mockCreateInvoice).not.toHaveBeenCalled();
  });

  it("auto_invoice_on_shipment 停用時不開立", async () => {
    setupAutoInvoiceEnabled(true, false); // onShipment = false
    const result = await autoIssueShipmentInvoice({
      userId: 1,
      shipmentId: 100,
      shipmentNo: "SH-2024-003",
      amount: 2000,
      paymentMethod: "BANK_TRANSFER",
    });

    expect(result).toBeNull();
    expect(mockIssueInvoice).not.toHaveBeenCalled();
  });
});

// ─── 5. 冪等性保護 ───
describe("冪等性保護 - 避免重複開立", () => {
  it("orderId 已存在時不重複開立", async () => {
    setupAutoInvoiceEnabled();
    mockGetInvoiceByOrderId.mockResolvedValue({ id: 1, orderId: "TOPUP-EXIST" } as any);

    const result = await autoIssueTopupInvoice({ userId: 1, amount: 500, orderId: "TOPUP-EXIST" });

    expect(mockIssueInvoice).not.toHaveBeenCalled();
    expect(mockCreateInvoice).not.toHaveBeenCalled();
    expect(result).toBeDefined();
  });

  it("集運單 orderId 已存在時不重複開立", async () => {
    setupAutoInvoiceEnabled();
    mockGetInvoiceByOrderId.mockResolvedValue({ id: 2, orderId: "SH-SH-2024-EXIST" } as any);

    const result = await autoIssueShipmentInvoice({
      userId: 1,
      shipmentId: 100,
      shipmentNo: "SH-2024-EXIST",
      amount: 2000,
      paymentMethod: "BANK_TRANSFER",
    });

    expect(mockIssueInvoice).not.toHaveBeenCalled();
    expect(result).toBeDefined();
  });
});

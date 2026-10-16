/**
 * V81 測試：發票 email 載具邏輯 + 儲值申請統編/發票抬頭欄位
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

// ─── Mock 依賴 ───
vi.mock("../server/db", () => ({
  getSettingByKey: vi.fn(),
  getUserById: vi.fn(),
  getShipmentById: vi.fn().mockResolvedValue(null),
  createInvoice: vi.fn().mockResolvedValue(1),
  getInvoiceByOrderId: vi.fn().mockResolvedValue(null),
}));

vi.mock("../server/services/amego", () => ({
  issueInvoice: vi.fn(),
  isAmegoSuccess: vi.fn(),
}));

import { getSettingByKey, getUserById, getShipmentById, getInvoiceByOrderId } from "../server/db";
import { issueInvoice, isAmegoSuccess } from "../server/services/amego";
import { autoIssueTopupInvoice, autoIssueShipmentInvoice } from "../server/services/autoInvoice";

const mockGetSettingByKey = vi.mocked(getSettingByKey);
const mockGetUserById = vi.mocked(getUserById);
const mockGetShipmentById = vi.mocked(getShipmentById);
const mockGetInvoiceByOrderId = vi.mocked(getInvoiceByOrderId);
const mockIssueInvoice = vi.mocked(issueInvoice);
const mockIsAmegoSuccess = vi.mocked(isAmegoSuccess);

// 啟用自動開立的設定
function setupEnabledConfig() {
  mockGetSettingByKey.mockImplementation(async (key: string) => {
    const map: Record<string, any> = {
      auto_invoice_enabled: { value: true },
      auto_invoice_on_topup: { value: true },
      auto_invoice_on_shipment: { value: true },
      invoice_default_carrier_type: { value: "1" },
      invoice_default_tax_type: { value: 1 },
    };
    return map[key] ?? null;
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mockGetInvoiceByOrderId.mockResolvedValue(null);
  mockGetShipmentById.mockResolvedValue(null);
  mockIsAmegoSuccess.mockReturnValue(true);
  mockIssueInvoice.mockResolvedValue({ code: 0, InvoiceNumber: "AB12345678", RandomNumber: "1234" });
});

describe("V81 - 發票 email 載具邏輯", () => {
  it("無統編時，應以 email 作為載具（carrierType=1）", async () => {
    setupEnabledConfig();
    mockGetUserById.mockResolvedValue({
      id: 1,
      email: "user@example.com",
      name: "測試用戶",
      defaultTaxId: null,
      defaultInvoiceTitle: null,
    } as any);

    await autoIssueTopupInvoice({
      userId: 1,
      amount: 500,
      orderId: "TOPUP-100",
    });

    expect(mockIssueInvoice).toHaveBeenCalledWith(
      expect.objectContaining({
        buyerEmail: "user@example.com",
        carrierType: "1", // email 載具
        buyerIdentifier: "0000000000",
      })
    );
  });

  it("有統編時，不設載具（B2B 發票）", async () => {
    setupEnabledConfig();
    mockGetUserById.mockResolvedValue({
      id: 1,
      email: "user@example.com",
      name: "測試用戶",
      defaultTaxId: "12345678",
      defaultInvoiceTitle: "測試公司",
    } as any);

    await autoIssueTopupInvoice({
      userId: 1,
      amount: 500,
      orderId: "TOPUP-101",
    });

    const call = mockIssueInvoice.mock.calls[0][0];
    expect(call.buyerIdentifier).toBe("12345678");
    expect(call.buyerName).toBe("測試公司");
    // B2B 不設載具
    expect(call.carrierType).toBeUndefined();
  });

  it("overrideTaxId 優先於會員預設 defaultTaxId", async () => {
    setupEnabledConfig();
    mockGetUserById.mockResolvedValue({
      id: 1,
      email: "user@example.com",
      name: "測試用戶",
      defaultTaxId: "99999999",
      defaultInvoiceTitle: "預設公司",
    } as any);

    await autoIssueTopupInvoice({
      userId: 1,
      amount: 1000,
      orderId: "TOPUP-102",
      overrideTaxId: "12345678",
      overrideInvoiceTitle: "本次公司",
    });

    const call = mockIssueInvoice.mock.calls[0][0];
    expect(call.buyerIdentifier).toBe("12345678");
    expect(call.buyerName).toBe("本次公司");
    expect(call.carrierType).toBeUndefined(); // 有統編不設載具
  });

  it("overrideInvoiceTitle 優先於會員預設 defaultInvoiceTitle", async () => {
    setupEnabledConfig();
    mockGetUserById.mockResolvedValue({
      id: 1,
      email: "user@example.com",
      name: "測試用戶",
      defaultTaxId: null,
      defaultInvoiceTitle: "預設姓名",
    } as any);

    await autoIssueTopupInvoice({
      userId: 1,
      amount: 300,
      orderId: "TOPUP-103",
      overrideInvoiceTitle: "本次姓名",
    });

    const call = mockIssueInvoice.mock.calls[0][0];
    expect(call.buyerName).toBe("本次姓名");
    expect(call.carrierType).toBe("1"); // 無統編設 email 載具
  });

  it("無統編無 email 時，buyerEmail 為空字串", async () => {
    setupEnabledConfig();
    mockGetUserById.mockResolvedValue({
      id: 1,
      email: "",
      name: "測試用戶",
      defaultTaxId: null,
      defaultInvoiceTitle: null,
    } as any);

    await autoIssueTopupInvoice({
      userId: 1,
      amount: 200,
      orderId: "TOPUP-104",
    });

    const call = mockIssueInvoice.mock.calls[0][0];
    expect(call.buyerEmail).toBe("");
    expect(call.buyerIdentifier).toBe("0000000000");
  });
});

describe("V81 - 集運單發票 overrideTaxId 邏輯", () => {
  it("集運單有 overrideTaxId 時，優先使用", async () => {
    setupEnabledConfig();
    mockGetUserById.mockResolvedValue({
      id: 2,
      email: "ship@example.com",
      name: "集運用戶",
      defaultTaxId: null,
      defaultInvoiceTitle: null,
    } as any);

    await autoIssueShipmentInvoice({
      userId: 2,
      shipmentId: 10,
      shipmentNo: "SH2024001",
      amount: 1500,
      paymentMethod: "BANK_TRANSFER",
      overrideTaxId: "87654321",
      overrideInvoiceTitle: "集運公司",
    });

    const call = mockIssueInvoice.mock.calls[0][0];
    expect(call.buyerIdentifier).toBe("87654321");
    expect(call.buyerName).toBe("集運公司");
    expect(call.carrierType).toBeUndefined(); // 有統編不設載具
  });

  it("集運單無統編時，以 email 作為載具", async () => {
    setupEnabledConfig();
    mockGetUserById.mockResolvedValue({
      id: 2,
      email: "ship@example.com",
      name: "集運用戶",
      defaultTaxId: null,
      defaultInvoiceTitle: null,
    } as any);

    await autoIssueShipmentInvoice({
      userId: 2,
      shipmentId: 11,
      shipmentNo: "SH2024002",
      amount: 800,
      paymentMethod: "BANK_TRANSFER",
    });

    const call = mockIssueInvoice.mock.calls[0][0];
    expect(call.buyerEmail).toBe("ship@example.com");
    expect(call.carrierType).toBe("1");
  });

  it("本次集運填寫的企業統編與抬頭優先於會員預設資料", async () => {
    setupEnabledConfig();
    mockGetUserById.mockResolvedValue({
      id: 2,
      email: "ship@example.com",
      name: "集運用戶",
      defaultTaxId: "99999999",
      defaultInvoiceTitle: "預設公司",
    } as any);
    mockGetShipmentById.mockResolvedValue({ taxId: "12345678", invoiceTitle: "本次集運公司" } as any);

    await autoIssueShipmentInvoice({
      userId: 2,
      shipmentId: 379,
      shipmentNo: "SH-V379",
      amount: 1000,
      paymentMethod: "BANK_TRANSFER",
    });

    const call = mockIssueInvoice.mock.calls[0][0];
    expect(call.buyerIdentifier).toBe("12345678");
    expect(call.buyerName).toBe("本次集運公司");
    expect(call.carrierType).toBeUndefined();
  });

  it("WALLET 付款的集運單不開立發票", async () => {
    setupEnabledConfig();
    mockGetUserById.mockResolvedValue({
      id: 2,
      email: "ship@example.com",
      name: "集運用戶",
      defaultTaxId: null,
      defaultInvoiceTitle: null,
    } as any);

    const result = await autoIssueShipmentInvoice({
      userId: 2,
      shipmentId: 12,
      shipmentNo: "SH2024003",
      amount: 600,
      paymentMethod: "WALLET",
    });

    expect(result).toBeNull();
    expect(mockIssueInvoice).not.toHaveBeenCalled();
  });
});

describe("V81 - amego.ts email 載具設定", () => {
  it("issueInvoice 無統編時應傳入 carrierType=1 和 buyerEmail", async () => {
    setupEnabledConfig();
    mockGetUserById.mockResolvedValue({
      id: 3,
      email: "carrier@example.com",
      name: "載具用戶",
      defaultTaxId: null,
      defaultInvoiceTitle: null,
    } as any);

    await autoIssueTopupInvoice({
      userId: 3,
      amount: 700,
      orderId: "TOPUP-200",
    });

    expect(mockIssueInvoice).toHaveBeenCalledWith(
      expect.objectContaining({
        carrierType: "1",
        buyerEmail: "carrier@example.com",
      })
    );
  });
});

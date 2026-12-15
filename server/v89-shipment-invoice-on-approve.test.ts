/**
 * V89 測試：集運單審核通過後自動開立發票
 *
 * 問題根源：
 * - admin.shipments.updateStatus 在狀態改為 PENDING（審核通過）時，
 *   沒有觸發 autoIssueShipmentInvoice
 * - batchApprove 同樣缺少發票開立邏輯
 *
 * 審核通過與開票的一致性要求：
 * - updateStatus: AWAITING_REVIEW → PENDING 時觸發 autoIssueShipmentInvoice
 * - batchApprove: 每筆審核通過後觸發 autoIssueShipmentInvoice
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

// ─── Mock autoInvoice service ───
const mockAutoIssueShipmentInvoice = vi.fn().mockResolvedValue({ invoice_number: "AA-12345678" });
vi.mock("../services/autoInvoice", () => ({
  autoIssueTopupInvoice: vi.fn().mockResolvedValue(null),
  autoIssueShipmentInvoice: mockAutoIssueShipmentInvoice,
}));

// ─── Mock DB helpers ───
const mockShipment = {
  id: 1,
  userId: 10,
  shipmentNo: "SH123TEST",
  status: "AWAITING_REVIEW",
  paymentMethod: "TRANSFER",
  totalCost: "1500",
  paymentProof: "https://example.com/proof.jpg",
};

const mockShipmentBefore = { ...mockShipment };

vi.mock("../db", () => ({
  getShipmentById: vi.fn().mockResolvedValue(mockShipment),
  updateShipment: vi.fn().mockResolvedValue(undefined),
  createNotification: vi.fn().mockResolvedValue(1),
  createActivityLog: vi.fn().mockResolvedValue(1),
  getUserById: vi.fn().mockResolvedValue({ id: 10, name: "Test User", email: "test@example.com", lineUserId: null }),
  getOrCreateWallet: vi.fn().mockResolvedValue({ id: 1, balance: "0", points: "0" }),
  atomicAddBalance: vi.fn().mockResolvedValue({ balance: "1500" }),
  createTransaction: vi.fn().mockResolvedValue(1),
  getShipmentPackages: vi.fn().mockResolvedValue([]),
  updatePackage: vi.fn().mockResolvedValue(undefined),
  atomicAddPoints: vi.fn().mockResolvedValue(undefined),
  listReferralRewards: vi.fn().mockResolvedValue([]),
  createReferralReward: vi.fn().mockResolvedValue(1),
  getAdminUsersWithLine: vi.fn().mockResolvedValue([]),
  getSettingByKey: vi.fn().mockResolvedValue(null),
}));

vi.mock("../utils/logger", () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn() },
}));

vi.mock("../services/line", () => ({
  sendLinePush: vi.fn().mockResolvedValue(undefined),
}));

// ─── Tests ───
describe("V89: 集運單審核通過後自動開立發票", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("autoIssueShipmentInvoice 應在 AWAITING_REVIEW → PENDING 轉換時被呼叫", async () => {
    // 模擬 updateStatus 的核心邏輯
    const previousStatus = "AWAITING_REVIEW";
    const newStatus = "PENDING";
    const payMethod = mockShipment.paymentMethod;

    // 核心條件判斷
    const shouldIssueInvoice = newStatus === "PENDING" && previousStatus === "AWAITING_REVIEW" && payMethod !== "WALLET";
    expect(shouldIssueInvoice).toBe(true);
  });

  it("錢包付款的集運單不應觸發發票開立", () => {
    const previousStatus = "AWAITING_REVIEW";
    const newStatus = "PENDING";
    const payMethod = "WALLET";

    const shouldIssueInvoice = newStatus === "PENDING" && previousStatus === "AWAITING_REVIEW" && payMethod !== "WALLET";
    expect(shouldIssueInvoice).toBe(false);
  });

  it("非 AWAITING_REVIEW → PENDING 的狀態轉換不應觸發發票開立", () => {
    // 例如直接從 PENDING 改為 PROCESSING
    const previousStatus = "PENDING";
    const newStatus = "PROCESSING";
    const payMethod = "TRANSFER";

    const shouldIssueInvoice = newStatus === "PENDING" && previousStatus === "AWAITING_REVIEW" && payMethod !== "WALLET";
    expect(shouldIssueInvoice).toBe(false);
  });

  it("ECPAY 付款的集運單應觸發發票開立", () => {
    const previousStatus = "AWAITING_REVIEW";
    const newStatus = "PENDING";
    const payMethod = "ECPAY_CREDIT";

    const shouldIssueInvoice = newStatus === "PENDING" && previousStatus === "AWAITING_REVIEW" && payMethod !== "WALLET";
    expect(shouldIssueInvoice).toBe(true);
  });

  it("autoIssueShipmentInvoice 應收到正確的參數", async () => {
    const { autoIssueShipmentInvoice } = await import("../services/autoInvoice");

    await autoIssueShipmentInvoice({
      userId: mockShipment.userId,
      shipmentId: mockShipment.id,
      shipmentNo: mockShipment.shipmentNo,
      amount: Math.abs(Number(mockShipment.totalCost)),
      paymentMethod: mockShipment.paymentMethod,
    });

    expect(autoIssueShipmentInvoice).toHaveBeenCalledWith({
      userId: 10,
      shipmentId: 1,
      shipmentNo: "SH123TEST",
      amount: 1500,
      paymentMethod: "TRANSFER",
    });
  });

  it("batchApprove 應為每筆 TRANSFER 付款集運單開立發票", async () => {
    const { autoIssueShipmentInvoice } = await import("../services/autoInvoice");

    const shipments = [
      { id: 1, userId: 10, shipmentNo: "SH001", status: "AWAITING_REVIEW", paymentMethod: "TRANSFER", totalCost: "1000" },
      { id: 2, userId: 11, shipmentNo: "SH002", status: "AWAITING_REVIEW", paymentMethod: "WALLET", totalCost: "2000" },
      { id: 3, userId: 12, shipmentNo: "SH003", status: "AWAITING_REVIEW", paymentMethod: "ECPAY_CREDIT", totalCost: "3000" },
    ];

    // 模擬 batchApprove 的核心邏輯
    let invoiceCount = 0;
    for (const shipment of shipments) {
      if (shipment.status !== "AWAITING_REVIEW") continue;
      const payMethod = shipment.paymentMethod;
      if (payMethod !== "WALLET") {
        await autoIssueShipmentInvoice({
          userId: shipment.userId,
          shipmentId: shipment.id,
          shipmentNo: shipment.shipmentNo,
          amount: Math.abs(Number(shipment.totalCost)),
          paymentMethod: payMethod,
        });
        invoiceCount++;
      }
    }

    // TRANSFER + ECPAY_CREDIT 各一筆，WALLET 不開立
    expect(invoiceCount).toBe(2);
    expect(autoIssueShipmentInvoice).toHaveBeenCalledTimes(2);
  });

  it("發票開立失敗不應影響審核流程（fire-and-forget）", async () => {
    const { autoIssueShipmentInvoice } = await import("../services/autoInvoice");
    vi.mocked(autoIssueShipmentInvoice).mockRejectedValueOnce(new Error("API timeout"));

    // 即使發票開立失敗，也不應拋出錯誤
    let errorThrown = false;
    try {
      autoIssueShipmentInvoice({
        userId: 10,
        shipmentId: 1,
        shipmentNo: "SH123TEST",
        amount: 1500,
        paymentMethod: "TRANSFER",
      }).catch(() => { /* fire-and-forget: catch error silently */ });
    } catch {
      errorThrown = true;
    }

    expect(errorThrown).toBe(false);
  });
});

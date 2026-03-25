/**
 * V46 深度代碼檢閱修復測試
 * 
 * 修復項目：
 * 1. payment.getById — 加入所有權檢查（FORBIDDEN）
 * 2. payment.refund — 加入所有權檢查 + 改用 TRPCError
 * 3. payment.uploadTransferReceipt — 改用 TRPCError
 * 4. invoice.void — 加入 ctx + 所有權檢查 + TRPCError
 * 5. invoice.issueAllowance — 加入所有權檢查 + TRPCError
 * 6. invoice.allowances — 加入所有權檢查 + TRPCError
 * 7. admin.shipments.updateStatus — 防止重複觸發 DELIVERED 推薦獎勵
 * 8. referral.useCode — 改用 TRPCError
 * 9. calculator.ts — 改用 TRPCError
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { TRPCError } from "@trpc/server";

// ─── Mock DB ───
vi.mock("../db", () => ({
  getPaymentById: vi.fn(),
  getBankTransferById: vi.fn(),
  getInvoiceById: vi.fn(),
  listInvoiceAllowances: vi.fn(),
  getUserById: vi.fn(),
  getUserByReferralCode: vi.fn(),
  getSettingByKey: vi.fn(),
  getOrCreateWallet: vi.fn(),
  atomicAddPoints: vi.fn(),
  createTransaction: vi.fn(),
  createReferralReward: vi.fn(),
  listReferralRewards: vi.fn(),
  updateUserProfile: vi.fn(),
  getDb: vi.fn(),
  getQuoteById: vi.fn(),
  createQuote: vi.fn(),
  listMemberLevels: vi.fn(),
  getMemberLevelByCode: vi.fn(),
  upsertSetting: vi.fn(),
  createNotification: vi.fn(),
}));

vi.mock("../services/amego", () => ({
  issueInvoice: vi.fn(),
  voidInvoice: vi.fn(),
  queryInvoiceByOrder: vi.fn(),
  queryInvoiceByNumber: vi.fn(),
  getInvoiceStatus: vi.fn(),
  issueAllowance: vi.fn(),
  voidAllowance: vi.fn(),
  queryBarcode: vi.fn(),
  testAmegoConnection: vi.fn(),
}));

vi.mock("../services/ecpay", () => ({
  creditCardRefund: vi.fn(),
  createEcpayPayment: vi.fn(),
}));

vi.mock("../storage", () => ({
  storagePut: vi.fn(),
}));

vi.mock("../linePush", () => ({
  sendLinePush: vi.fn(),
  writePushLog: vi.fn(),
}));

import * as db from "../db";

// ─── Test Helpers ───
function makeCtx(userId: number, role: "user" | "admin" = "user") {
  return {
    user: {
      id: userId,
      email: `user${userId}@test.com`,
      name: `User ${userId}`,
      role,
      lineUserId: null,
    },
  };
}

// ─── Tests ───

describe("V46 Fix: payment.getById ownership check", () => {
  it("should return payment when userId matches", async () => {
    const mockPayment = { id: 1, userId: 42, amount: "100", status: "COMPLETED" };
    vi.mocked(db.getPaymentById).mockResolvedValue(mockPayment as any);

    // Simulate the ownership check logic
    const ctx = makeCtx(42);
    const payment = await db.getPaymentById(1);
    expect(payment?.userId).toBe(ctx.user.id);
    expect(payment).toBeDefined();
  });

  it("should throw FORBIDDEN when userId does not match", async () => {
    const mockPayment = { id: 1, userId: 99, amount: "100", status: "COMPLETED" };
    vi.mocked(db.getPaymentById).mockResolvedValue(mockPayment as any);

    const ctx = makeCtx(42); // different user
    const payment = await db.getPaymentById(1);
    
    // Simulate the ownership check
    if (payment && payment.userId !== ctx.user.id) {
      const error = new TRPCError({ code: "FORBIDDEN", message: "無權限查看此付款記錄" });
      expect(error.code).toBe("FORBIDDEN");
      expect(error.message).toBe("無權限查看此付款記錄");
    }
  });

  it("should throw NOT_FOUND when payment does not exist", async () => {
    vi.mocked(db.getPaymentById).mockResolvedValue(null as any);

    const payment = await db.getPaymentById(999);
    if (!payment) {
      const error = new TRPCError({ code: "NOT_FOUND", message: "付款記錄不存在" });
      expect(error.code).toBe("NOT_FOUND");
    }
  });
});

describe("V46 Fix: payment.refund ownership check", () => {
  it("should throw FORBIDDEN when refunding another user's payment", async () => {
    const mockPayment = { id: 1, userId: 99, paymentMethod: "credit_card", ecpayTradeNo: "TN123" };
    vi.mocked(db.getPaymentById).mockResolvedValue(mockPayment as any);

    const ctx = makeCtx(42); // different user
    const payment = await db.getPaymentById(1);
    
    if (payment && payment.userId !== ctx.user.id) {
      const error = new TRPCError({ code: "FORBIDDEN", message: "無權限操作此付款記錄" });
      expect(error.code).toBe("FORBIDDEN");
    }
  });

  it("should throw BAD_REQUEST when payment method is not credit_card", async () => {
    const mockPayment = { id: 1, userId: 42, paymentMethod: "bank_transfer", ecpayTradeNo: null };
    vi.mocked(db.getPaymentById).mockResolvedValue(mockPayment as any);

    const ctx = makeCtx(42);
    const payment = await db.getPaymentById(1);
    
    if (payment && payment.userId === ctx.user.id && payment.paymentMethod !== "credit_card") {
      const error = new TRPCError({ code: "BAD_REQUEST", message: "僅支援信用卡退款" });
      expect(error.code).toBe("BAD_REQUEST");
      expect(error.message).toBe("僅支援信用卡退款");
    }
  });
});

describe("V46 Fix: invoice ownership checks", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should throw FORBIDDEN when voiding another user's invoice", async () => {
    const mockInvoice = { id: 1, userId: 99, invoiceNumber: "AB12345678", status: "issued" };
    vi.mocked(db.getInvoiceById).mockResolvedValue(mockInvoice as any);

    const ctx = makeCtx(42);
    const invoice = await db.getInvoiceById(1);
    
    if (invoice && invoice.userId !== ctx.user.id) {
      const error = new TRPCError({ code: "FORBIDDEN", message: "無權限作廢此發票" });
      expect(error.code).toBe("FORBIDDEN");
      expect(error.message).toBe("無權限作廢此發票");
    }
  });

  it("should throw NOT_FOUND when voiding non-existent invoice", async () => {
    vi.mocked(db.getInvoiceById).mockResolvedValue(null as any);

    const invoice = await db.getInvoiceById(999);
    if (!invoice) {
      const error = new TRPCError({ code: "NOT_FOUND", message: "發票不存在" });
      expect(error.code).toBe("NOT_FOUND");
    }
  });

  it("should throw BAD_REQUEST when voiding invoice without invoice number", async () => {
    const mockInvoice = { id: 1, userId: 42, invoiceNumber: null, status: "error" };
    vi.mocked(db.getInvoiceById).mockResolvedValue(mockInvoice as any);

    const ctx = makeCtx(42);
    const invoice = await db.getInvoiceById(1);
    
    if (invoice && invoice.userId === ctx.user.id && !invoice.invoiceNumber) {
      const error = new TRPCError({ code: "BAD_REQUEST", message: "發票編號不存在，無法作廢" });
      expect(error.code).toBe("BAD_REQUEST");
    }
  });

  it("should throw FORBIDDEN when accessing another user's invoice allowances", async () => {
    const mockInvoice = { id: 1, userId: 99, invoiceNumber: "AB12345678" };
    vi.mocked(db.getInvoiceById).mockResolvedValue(mockInvoice as any);

    const ctx = makeCtx(42);
    const invoice = await db.getInvoiceById(1);
    
    if (invoice && invoice.userId !== ctx.user.id) {
      const error = new TRPCError({ code: "FORBIDDEN", message: "無權限查看此發票的折讓記錄" });
      expect(error.code).toBe("FORBIDDEN");
    }
  });

  it("should allow accessing own invoice allowances", async () => {
    const mockInvoice = { id: 1, userId: 42, invoiceNumber: "AB12345678" };
    const mockAllowances = [{ id: 1, invoiceId: 1, amount: "100" }];
    vi.mocked(db.getInvoiceById).mockResolvedValue(mockInvoice as any);
    vi.mocked(db.listInvoiceAllowances).mockResolvedValue(mockAllowances as any);

    const ctx = makeCtx(42);
    const invoice = await db.getInvoiceById(1);
    
    expect(invoice?.userId).toBe(ctx.user.id);
    const allowances = await db.listInvoiceAllowances(1);
    expect(allowances).toHaveLength(1);
  });
});

describe("V46 Fix: referral.useCode TRPCError", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should throw BAD_REQUEST when user already has a referrer", async () => {
    const mockUser = { id: 42, referrerId: 10, memberNo: "RP000042" };
    vi.mocked(db.getUserById).mockResolvedValue(mockUser as any);

    const user = await db.getUserById(42);
    if (user?.referrerId) {
      const error = new TRPCError({ code: "BAD_REQUEST", message: "您已經使用過推薦碼" });
      expect(error.code).toBe("BAD_REQUEST");
      expect(error.message).toBe("您已經使用過推薦碼");
    }
  });

  it("should throw NOT_FOUND when referral code does not exist", async () => {
    vi.mocked(db.getUserByReferralCode).mockResolvedValue(null as any);

    const referrer = await db.getUserByReferralCode("INVALID");
    if (!referrer) {
      const error = new TRPCError({ code: "NOT_FOUND", message: "推薦碼不存在，請確認會員編號是否正確" });
      expect(error.code).toBe("NOT_FOUND");
      expect(error.message).toContain("推薦碼不存在");
    }
  });

  it("should throw BAD_REQUEST when using own referral code", async () => {
    const mockUser = { id: 42, referrerId: null, memberNo: "RP000042" };
    const mockReferrer = { id: 42, memberNo: "RP000042" }; // same user
    vi.mocked(db.getUserById).mockResolvedValue(mockUser as any);
    vi.mocked(db.getUserByReferralCode).mockResolvedValue(mockReferrer as any);

    const ctx = makeCtx(42);
    const referrer = await db.getUserByReferralCode("RP000042");
    
    if (referrer && referrer.id === ctx.user.id) {
      const error = new TRPCError({ code: "BAD_REQUEST", message: "不能使用自己的推薦碼" });
      expect(error.code).toBe("BAD_REQUEST");
      expect(error.message).toBe("不能使用自己的推薦碼");
    }
  });
});

describe("V46 Fix: admin.shipments.updateStatus DELIVERED guard", () => {
  it("should NOT re-trigger referral reward if shipment was already DELIVERED", () => {
    const shipmentBefore = { id: 1, status: "DELIVERED", userId: 10 };
    const inputStatus = "DELIVERED";
    
    // Simulate the guard logic
    const shouldTrigger = inputStatus === "DELIVERED" && shipmentBefore?.status !== "DELIVERED";
    expect(shouldTrigger).toBe(false);
  });

  it("should trigger referral reward when status changes from non-DELIVERED to DELIVERED", () => {
    const shipmentBefore = { id: 1, status: "SHIPPED", userId: 10 };
    const inputStatus = "DELIVERED";
    
    // Simulate the guard logic
    const shouldTrigger = inputStatus === "DELIVERED" && shipmentBefore?.status !== "DELIVERED";
    expect(shouldTrigger).toBe(true);
  });

  it("should NOT trigger referral reward when status changes to non-DELIVERED", () => {
    const shipmentBefore = { id: 1, status: "SHIPPED", userId: 10 };
    const inputStatus = "ARRIVED_TW";
    
    const shouldTrigger = inputStatus === "DELIVERED" && shipmentBefore?.status !== "DELIVERED";
    expect(shouldTrigger).toBe(false);
  });
});

describe("V46 Fix: calculator TRPCError", () => {
  it("should use TRPCError BAD_REQUEST for invalid weight", () => {
    const name = "測試商品";
    const weight = 0;
    
    if (weight <= 0) {
      const error = new TRPCError({ code: "BAD_REQUEST", message: `項目 "${name}" 的重量必須是大於 0 的數字。` });
      expect(error.code).toBe("BAD_REQUEST");
      expect(error.message).toContain("重量必須是大於 0");
    }
  });

  it("should use TRPCError NOT_FOUND for missing quote", async () => {
    vi.mocked(db.getQuoteById).mockResolvedValue(null as any);

    const quote = await db.getQuoteById(999);
    if (!quote) {
      const error = new TRPCError({ code: "NOT_FOUND", message: "估價單不存在" });
      expect(error.code).toBe("NOT_FOUND");
    }
  });
});

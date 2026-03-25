import { describe, it, expect, vi, beforeEach } from "vitest";

// ─── Invoice Service Tests ───
describe("Amego Invoice Service", () => {
  it("should export all required invoice API methods", async () => {
    const amego = await import("./services/amego");
    expect(typeof amego.issueInvoice).toBe("function");
    expect(typeof amego.voidInvoice).toBe("function");
    expect(typeof amego.issueAllowance).toBe("function");
    expect(typeof amego.queryInvoice).toBe("function");
    expect(typeof amego.queryBarcode).toBe("function");
  });

  it("issueInvoice should throw or return API error when called with invalid/missing data", async () => {
    const amego = await import("./services/amego");
    // Either throws (if API key not configured) or returns an error code (if API key is configured)
    // Both are acceptable — the function must not silently succeed with invalid input
    let threw = false;
    let result: any;
    try {
      result = await amego.issueInvoice({
        buyerName: "Test",
        buyerEmail: "test@test.com",
        salesAmount: 100,
        items: [{ name: "Item", count: 1, unitPrice: 100, amount: 100 }],
      });
    } catch (e) {
      threw = true;
    }
    if (!threw) {
      // Amego API returns code > 0 for errors (e.g. 3040139 = description too short)
      expect(result).toBeDefined();
      expect(typeof result.code).toBe("number");
      expect(result.code).toBeGreaterThan(0);
    }
  });
});

// ─── ECPay Service Tests ───
describe("ECPay Payment Service", () => {
  it("should export all required payment API methods", async () => {
    const ecpay = await import("./services/ecpay");
    expect(typeof ecpay.createPaymentOrder).toBe("function");
    expect(typeof ecpay.verifyCheckMacValue).toBe("function");
    expect(typeof ecpay.creditCardRefund).toBe("function");
    expect(typeof ecpay.verifyCallback).toBe("function");
  });

  it("createPaymentOrder should throw when ECPay not configured in DB", async () => {
    const ecpay = await import("./services/ecpay");
    // ECPay requires MerchantID/HashKey/HashIV to be configured in DB settings
    // In test environment without DB ECPay settings, it should throw a configuration error
    await expect(
      ecpay.createPaymentOrder({
        merchantTradeNo: "TEST001",
        totalAmount: 100,
        tradeDesc: "Test",
        itemName: "Test Item",
        returnUrl: "http://localhost/callback",
        choosePayment: "Credit",
      })
    ).rejects.toThrow();
  });

  it("verifyCheckMacValue should return false for empty params", async () => {
    const ecpay = await import("./services/ecpay");
    // Without proper HashKey/HashIV, verification should fail
    const result = ecpay.verifyCheckMacValue({}, "", "");
    expect(result).toBe(false);
  });
});

// ─── DB Helper Tests ───
describe("Invoice DB Helpers", () => {
  it("should export createInvoice function", async () => {
    const db = await import("./db");
    expect(typeof db.createInvoice).toBe("function");
    expect(typeof db.getInvoiceById).toBe("function");
    expect(typeof db.getInvoiceByOrderId).toBe("function");
    expect(typeof db.updateInvoice).toBe("function");
    expect(typeof db.listInvoices).toBe("function");
    expect(typeof db.createInvoiceAllowance).toBe("function");
    expect(typeof db.listInvoiceAllowances).toBe("function");
  });
});

describe("Payment DB Helpers", () => {
  it("should export all payment CRUD functions", async () => {
    const db = await import("./db");
    expect(typeof db.createPayment).toBe("function");
    expect(typeof db.getPaymentByMerchantTradeNo).toBe("function");
    expect(typeof db.getPaymentById).toBe("function");
    expect(typeof db.updatePayment).toBe("function");
    expect(typeof db.listPayments).toBe("function");
  });
});

describe("Bank Transfer DB Helpers", () => {
  it("should export all bank transfer CRUD functions", async () => {
    const db = await import("./db");
    expect(typeof db.createBankTransfer).toBe("function");
    expect(typeof db.getBankTransferById).toBe("function");
    expect(typeof db.updateBankTransfer).toBe("function");
    expect(typeof db.listBankTransfers).toBe("function");
  });
});

describe("Referral Reward DB Helpers", () => {
  it("should export all referral reward functions", async () => {
    const db = await import("./db");
    expect(typeof db.createReferralReward).toBe("function");
    expect(typeof db.listReferralRewards).toBe("function");
    expect(typeof db.getUserByReferralCode).toBe("function");
    expect(typeof db.updateReferralReward).toBe("function");
  });
});

// ─── ECPay Callback Tests ───
describe("ECPay Callback Route", () => {
  it("should export ecpayCallbackRouter", async () => {
    const callback = await import("./ecpayCallback");
    expect(callback.ecpayCallbackRouter).toBeDefined();
  });
});

// ─── Router Tests ───
describe("Invoice Router", () => {
  it("should export invoiceRouter with required procedures", async () => {
    const { invoiceRouter } = await import("./routers/invoice");
    expect(invoiceRouter).toBeDefined();
    // Check that the router has the expected procedure keys
    const procedures = Object.keys(invoiceRouter._def.procedures);
    expect(procedures).toContain("list");
    expect(procedures).toContain("issue");
    expect(procedures).toContain("void");
    expect(procedures).toContain("issueAllowance");
    expect(procedures).toContain("verifyBarcode");
  });
});

describe("Payment Router", () => {
  it("should export paymentRouter with required procedures", async () => {
    const { paymentRouter } = await import("./routers/payment");
    expect(paymentRouter).toBeDefined();
    const procedures = Object.keys(paymentRouter._def.procedures);
    expect(procedures).toContain("createEcpayOrder");
    expect(procedures).toContain("list");
    expect(procedures).toContain("list");
  });
});

describe("Referral Router", () => {
  it("should export referralRouter with required procedures", async () => {
    const { referralRouter } = await import("./routers/referral");
    expect(referralRouter).toBeDefined();
    const procedures = Object.keys(referralRouter._def.procedures);
    expect(procedures).toContain("getMyCode");
    expect(procedures).toContain("getShareLink");
    expect(procedures).toContain("myRewards");
    expect(procedures).toContain("getShareLink");
  });
});

// ─── SEO Tests ───
describe("SEO Configuration", () => {
  it("robots.txt should exist and contain valid directives", async () => {
    const fs = await import("fs");
    const content = fs.readFileSync("client/public/robots.txt", "utf-8");
    expect(content).toContain("User-agent");
    expect(content).toContain("Sitemap");
    expect(content).toContain("Allow: /");
  });

  it("sitemap.xml should exist and contain valid XML", async () => {
    const fs = await import("fs");
    const content = fs.readFileSync("client/public/sitemap.xml", "utf-8");
    expect(content).toContain("<?xml");
    expect(content).toContain("<urlset");
    expect(content).toContain("<url>");
  });

  it("index.html should contain SEO meta tags", async () => {
    const fs = await import("fs");
    const content = fs.readFileSync("client/index.html", "utf-8");
    expect(content).toContain('og:title');
    expect(content).toContain('og:description');
    expect(content).toContain('application/ld+json');
    expect(content).toContain('lang="zh-TW"');
  });
});

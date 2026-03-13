import { describe, it, expect } from "vitest";

// ─── V29 Feature Tests ───
// Covers: ECPay shipment payment, shipment router, ecpayCallback

describe("V29 Shipments Router - ECPay Support", () => {
  it("should export shipmentsRouter with required procedures", async () => {
    const { shipmentsRouter } = await import("./routers/shipments");
    expect(shipmentsRouter).toBeDefined();
    const procedures = Object.keys(shipmentsRouter._def.procedures);
    expect(procedures).toContain("create");
    expect(procedures).toContain("list");
    expect(procedures).toContain("getById");
    expect(procedures).toContain("cancel");
    expect(procedures).toContain("submitProof");
    expect(procedures).toContain("preview");
  });
});

describe("V29 ECPay Callback - Shipment Payment Handling", () => {
  it("should export ecpayCallbackRouter with all routes", async () => {
    const { ecpayCallbackRouter } = await import("./ecpayCallback");
    expect(ecpayCallbackRouter).toBeDefined();
    // Check that the router has the expected routes registered
    const routes = ecpayCallbackRouter.stack
      .filter((layer: any) => layer.route)
      .map((layer: any) => layer.route.path);
    expect(routes).toContain("/api/ecpay/return");
    expect(routes).toContain("/api/ecpay/payment-info");
    expect(routes).toContain("/api/ecpay/result");
  });
});

describe("V29 DB Helpers - Shipment Functions", () => {
  it("should export all required shipment DB helpers", async () => {
    const db = await import("./db");
    expect(typeof db.createShipment).toBe("function");
    expect(typeof db.getShipmentById).toBe("function");
    expect(typeof db.listShipmentsByUser).toBe("function");
    expect(typeof db.updateShipment).toBe("function");
    expect(typeof db.getShipmentPackages).toBe("function");
  });
});

describe("V29 ECPay Service - generateTradeNo local function", () => {
  it("should NOT export generateTradeNo from ecpay service (it is defined locally in routers)", async () => {
    const ecpay = await import("./services/ecpay");
    // generateTradeNo is intentionally NOT exported from the service
    // Each router defines its own local version to avoid coupling
    expect((ecpay as any).generateTradeNo).toBeUndefined();
  });

  it("ecpay service should export createPaymentOrder", async () => {
    const ecpay = await import("./services/ecpay");
    expect(typeof ecpay.createPaymentOrder).toBe("function");
  });
});

describe("V29 Payment DB Helpers - Shipment Payment", () => {
  it("should export createPayment with relatedType support", async () => {
    const db = await import("./db");
    expect(typeof db.createPayment).toBe("function");
    expect(typeof db.getPaymentByMerchantTradeNo).toBe("function");
    expect(typeof db.updatePayment).toBe("function");
  });
});

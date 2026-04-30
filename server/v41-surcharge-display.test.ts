/**
 * V41 Tests: Payment surcharge display logic
 * Tests the surcharge calculation and display rules for:
 * 1. Shipment detail page (client-side fee breakdown)
 * 2. Retry payment confirmation dialog
 * 3. Admin shipment detail surcharge display
 */

import { describe, it, expect } from "vitest";

// ─── Helpers (mirrored from frontend logic) ───

function calcSurcharge(baseCost: number, surcharge: number) {
  return baseCost + surcharge;
}

function getGatewayName(paymentMethod: string): string {
  const nbp = ["NEWEBPAY_CREDIT", "NEWEBPAY_VACC", "NEWEBPAY_CVS", "newebpay_credit", "newebpay_vacc", "newebpay_cvs"];
  const ecp = ["ECPAY_CREDIT", "ECPAY_ATM", "ECPAY_CVS", "credit_card", "atm", "cvs_code"];
  if (nbp.includes(paymentMethod)) return "藍新金流";
  if (ecp.includes(paymentMethod)) return "綠界支付";
  return "線上支付";
}

function shouldShowSurcharge(paymentSurcharge: number | null | undefined): boolean {
  return paymentSurcharge != null && Number(paymentSurcharge) > 0;
}

// ─── Tests ───

describe("V41 Surcharge Display Logic", () => {
  // ── 1. Total with fee calculation ──
  describe("calcSurcharge", () => {
    it("adds surcharge to base cost correctly", () => {
      expect(calcSurcharge(1000, 20)).toBe(1020);
    });

    it("returns base cost when surcharge is 0", () => {
      expect(calcSurcharge(1500, 0)).toBe(1500);
    });

    it("handles large amounts correctly", () => {
      expect(calcSurcharge(50000, 1000)).toBe(51000);
    });
  });

  // ── 2. Gateway name resolution ──
  describe("getGatewayName", () => {
    it("identifies NewebPay methods", () => {
      expect(getGatewayName("NEWEBPAY_CREDIT")).toBe("藍新金流");
      expect(getGatewayName("NEWEBPAY_VACC")).toBe("藍新金流");
      expect(getGatewayName("NEWEBPAY_CVS")).toBe("藍新金流");
    });

    it("identifies ECPay methods", () => {
      expect(getGatewayName("ECPAY_CREDIT")).toBe("綠界支付");
      expect(getGatewayName("ECPAY_ATM")).toBe("綠界支付");
      expect(getGatewayName("ECPAY_CVS")).toBe("綠界支付");
    });

    it("returns generic label for unknown methods", () => {
      expect(getGatewayName("TRANSFER")).toBe("線上支付");
      expect(getGatewayName("WALLET")).toBe("線上支付");
    });
  });

  // ── 3. Surcharge visibility logic ──
  describe("shouldShowSurcharge", () => {
    it("shows surcharge when value is positive", () => {
      expect(shouldShowSurcharge(20)).toBe(true);
      expect(shouldShowSurcharge(1)).toBe(true);
    });

    it("hides surcharge when value is 0", () => {
      expect(shouldShowSurcharge(0)).toBe(false);
    });

    it("hides surcharge when value is null", () => {
      expect(shouldShowSurcharge(null)).toBe(false);
    });

    it("hides surcharge when value is undefined", () => {
      expect(shouldShowSurcharge(undefined)).toBe(false);
    });
  });

  // ── 4. Real-world scenario: 2% NewebPay surcharge ──
  describe("NewebPay 2% surcharge scenario", () => {
    const baseCost = 3500;
    const feeRate = 0.02;
    const surcharge = Math.round(baseCost * feeRate); // 70

    it("calculates 2% surcharge correctly", () => {
      expect(surcharge).toBe(70);
    });

    it("adds surcharge to get total payable", () => {
      expect(calcSurcharge(baseCost, surcharge)).toBe(3570);
    });

    it("correctly identifies as NewebPay gateway", () => {
      expect(getGatewayName("NEWEBPAY_CREDIT")).toBe("藍新金流");
    });

    it("shows surcharge in UI", () => {
      expect(shouldShowSurcharge(surcharge)).toBe(true);
    });
  });
});

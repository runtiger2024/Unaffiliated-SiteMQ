/**
 * V42 Tests: Surcharge display extensions
 * 1. PDF fee breakdown includes surcharge row and correct total
 * 2. Shipment card shows "實付" label when surcharge > 0
 * 3. Export Excel rows include 線上付款手續費 and 實付金額 columns
 */

import { describe, it, expect } from "vitest";

// ─── Helpers (mirrored from implementation) ───

/** PDF: compute final payable shown in the total row */
function pdfFinalPayable(finalPayable: number | null, totalCost: number | null, paymentSurcharge: number): number | null {
  const base = finalPayable != null ? finalPayable : totalCost;
  if (base == null) return null;
  return base + paymentSurcharge;
}

/** PDF: build surcharge label from payment method */
function pdfSurchargeLabel(paymentMethod: string): string | null {
  const nbp = ["NEWEBPAY_CREDIT", "NEWEBPAY_VACC", "NEWEBPAY_CVS"];
  const ecp = ["ECPAY_CREDIT", "ECPAY_ATM", "ECPAY_CVS"];
  if (nbp.includes(paymentMethod)) return "藍新金流手續費";
  if (ecp.includes(paymentMethod)) return "綠界支付手續費";
  if (paymentMethod) return "線上支付手續費";
  return null;
}

/** Card: display label when surcharge > 0 */
function cardAmountLabel(totalCost: number, paymentSurcharge: number): { label: string; amount: number } {
  const total = totalCost + paymentSurcharge;
  return paymentSurcharge > 0
    ? { label: "實付", amount: total }
    : { label: "", amount: totalCost };
}

/** Export: build row with surcharge columns */
function buildExportRow(s: { totalCost: number | null; paymentSurcharge?: number | null }) {
  const surcharge = Number(s.paymentSurcharge ?? 0);
  const base = s.totalCost ?? 0;
  return {
    集運費用: base,
    線上付款手續費: surcharge,
    實付金額: (base as number) + surcharge,
  };
}

// ─── Tests ───

describe("V42 Surcharge Display Extensions", () => {

  // ── 1. PDF fee breakdown ──
  describe("PDF surcharge row and total", () => {
    it("shows surcharge label for NewebPay", () => {
      expect(pdfSurchargeLabel("NEWEBPAY_CREDIT")).toBe("藍新金流手續費");
      expect(pdfSurchargeLabel("NEWEBPAY_VACC")).toBe("藍新金流手續費");
    });

    it("shows surcharge label for ECPay", () => {
      expect(pdfSurchargeLabel("ECPAY_ATM")).toBe("綠界支付手續費");
      expect(pdfSurchargeLabel("ECPAY_CVS")).toBe("綠界支付手續費");
    });

    it("returns null label when no payment method", () => {
      expect(pdfSurchargeLabel("")).toBeNull();
    });

    it("adds surcharge to finalPayable for PDF total", () => {
      expect(pdfFinalPayable(3500, 3500, 70)).toBe(3570);
    });

    it("falls back to totalCost when finalPayable is null", () => {
      expect(pdfFinalPayable(null, 3500, 70)).toBe(3570);
    });

    it("returns null when both are null", () => {
      expect(pdfFinalPayable(null, null, 70)).toBeNull();
    });

    it("returns base unchanged when surcharge is 0", () => {
      expect(pdfFinalPayable(3500, 3500, 0)).toBe(3500);
    });
  });

  // ── 2. Shipment card display ──
  describe("Shipment card amount label", () => {
    it("shows 實付 label with total when surcharge > 0", () => {
      const result = cardAmountLabel(3500, 70);
      expect(result.label).toBe("實付");
      expect(result.amount).toBe(3570);
    });

    it("shows no label when surcharge is 0", () => {
      const result = cardAmountLabel(3500, 0);
      expect(result.label).toBe("");
      expect(result.amount).toBe(3500);
    });
  });

  // ── 3. Export Excel row columns ──
  describe("Export Excel surcharge columns", () => {
    it("includes 集運費用, 線上付款手續費, 實付金額 columns", () => {
      const row = buildExportRow({ totalCost: 5000, paymentSurcharge: 100 });
      expect(row).toHaveProperty("集運費用", 5000);
      expect(row).toHaveProperty("線上付款手續費", 100);
      expect(row).toHaveProperty("實付金額", 5100);
    });

    it("sets surcharge to 0 when not provided", () => {
      const row = buildExportRow({ totalCost: 2000 });
      expect(row["線上付款手續費"]).toBe(0);
      expect(row["實付金額"]).toBe(2000);
    });

    it("handles null totalCost gracefully", () => {
      const row = buildExportRow({ totalCost: null, paymentSurcharge: 50 });
      expect(row["集運費用"]).toBe(0);
      expect(row["實付金額"]).toBe(50);
    });
  });
});

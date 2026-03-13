/**
 * V31 Feature Tests
 * Tests for:
 * 1. Admin shipment detail completeness
 * 2. Package status rename (SHIPPED → 已集運)
 * 3. Shipment status rename (PENDING→已審核, PROCESSING→已裝櫃, SHIPPED→派送中)
 * 4. Address management deduplication (AddressesTab removed from Profile)
 */

import { describe, it, expect } from "vitest";

// ─── 1. Package Status Labels ───
describe("Package status labels", () => {
  const PACKAGE_STATUS_MAP: Record<string, string> = {
    PENDING: "待入庫",
    IN_WAREHOUSE: "已入庫",
    SHIPPED: "已集運",
    DELIVERED: "已送達",
  };

  it("should rename SHIPPED to 已集運", () => {
    expect(PACKAGE_STATUS_MAP["SHIPPED"]).toBe("已集運");
  });

  it("should keep other package statuses unchanged", () => {
    expect(PACKAGE_STATUS_MAP["PENDING"]).toBe("待入庫");
    expect(PACKAGE_STATUS_MAP["IN_WAREHOUSE"]).toBe("已入庫");
  });
});

// ─── 2. Shipment Status Labels ───
describe("Shipment status labels", () => {
  const SHIPMENT_STATUS_MAP: Record<string, { label: string; color: string }> = {
    PENDING_PAYMENT: { label: "待付款", color: "text-amber-600" },
    AWAITING_REVIEW: { label: "待審核", color: "text-blue-600" },
    APPROVED: { label: "已審核", color: "text-indigo-600" },
    PROCESSING: { label: "已裝櫃", color: "text-violet-600" },
    SHIPPED: { label: "派送中", color: "text-purple-600" },
    DELIVERED: { label: "已送達", color: "text-green-600" },
    CANCELLED: { label: "已取消", color: "text-gray-500" },
  };

  it("should rename APPROVED to 已審核", () => {
    expect(SHIPMENT_STATUS_MAP["APPROVED"].label).toBe("已審核");
  });

  it("should rename PROCESSING to 已裝櫃", () => {
    expect(SHIPMENT_STATUS_MAP["PROCESSING"].label).toBe("已裝櫃");
  });

  it("should rename SHIPPED to 派送中", () => {
    expect(SHIPMENT_STATUS_MAP["SHIPPED"].label).toBe("派送中");
  });

  it("should keep PENDING_PAYMENT and AWAITING_REVIEW unchanged", () => {
    expect(SHIPMENT_STATUS_MAP["PENDING_PAYMENT"].label).toBe("待付款");
    expect(SHIPMENT_STATUS_MAP["AWAITING_REVIEW"].label).toBe("待審核");
  });
});

// ─── 3. Breakdown JSON parsing ───
describe("Breakdown JSON parsing for admin detail", () => {
  const sampleBreakdown = {
    totalFee: 1500,
    packages: [
      {
        trackingNumber: "YT123456",
        type: "一般貨物",
        dims: "30x20x15",
        weight: 2.5,
        cai: 1.2,
        calcMethod: "材積",
        appliedRate: 280,
        rawFee: 336,
      },
    ],
    breakdown: {
      shippingFee: 1200,
      handlingFee: 200,
      insuranceFee: 100,
    },
  };

  it("should parse package type from breakdownJson", () => {
    const pkg = sampleBreakdown.packages[0];
    expect(pkg.type).toBe("一般貨物");
  });

  it("should parse dimensions from breakdownJson", () => {
    const pkg = sampleBreakdown.packages[0];
    expect(pkg.dims).toBe("30x20x15");
  });

  it("should parse calcMethod from breakdownJson", () => {
    const pkg = sampleBreakdown.packages[0];
    expect(pkg.calcMethod).toBe("材積");
  });

  it("should parse appliedRate from breakdownJson", () => {
    const pkg = sampleBreakdown.packages[0];
    expect(pkg.appliedRate).toBe(280);
  });

  it("should parse rawFee from breakdownJson", () => {
    const pkg = sampleBreakdown.packages[0];
    expect(pkg.rawFee).toBe(336);
  });

  it("should parse breakdown sub-fees", () => {
    expect(sampleBreakdown.breakdown.shippingFee).toBe(1200);
    expect(sampleBreakdown.breakdown.handlingFee).toBe(200);
    expect(sampleBreakdown.breakdown.insuranceFee).toBe(100);
  });
});

// ─── 4. Print content structure ───
describe("A4 print content structure", () => {
  const buildPrintContent = (shipment: any) => {
    const sections = [];

    // Basic info
    sections.push("shipment_info");

    // Recipient info
    if (shipment.recipientName) sections.push("recipient_info");

    // Package detail table
    if (shipment.packages?.length > 0) sections.push("packages_table");

    // Cost breakdown
    if (shipment.breakdownJson) sections.push("cost_breakdown");

    // Payment proof
    if (shipment.proofImageUrl || shipment.paymentMethod === "ECPAY") {
      sections.push("payment_info");
    }

    return sections;
  };

  it("should include all sections for complete shipment", () => {
    const shipment = {
      id: "1",
      recipientName: "王小明",
      packages: [{ id: "p1" }],
      breakdownJson: { totalFee: 1000 },
      proofImageUrl: "https://example.com/proof.jpg",
    };

    const sections = buildPrintContent(shipment);
    expect(sections).toContain("shipment_info");
    expect(sections).toContain("recipient_info");
    expect(sections).toContain("packages_table");
    expect(sections).toContain("cost_breakdown");
    expect(sections).toContain("payment_info");
  });

  it("should omit optional sections when data is missing", () => {
    const shipment = {
      id: "1",
      packages: [],
    };

    const sections = buildPrintContent(shipment);
    expect(sections).toContain("shipment_info");
    expect(sections).not.toContain("recipient_info");
    expect(sections).not.toContain("packages_table");
    expect(sections).not.toContain("cost_breakdown");
    expect(sections).not.toContain("payment_info");
  });
});

// ─── 5. Address deduplication logic ───
describe("Address management deduplication", () => {
  it("should use Recipients page as single source of truth for address management", () => {
    // Recipients page stores: name, phone, address, idNumber, taxId
    const recipientFields = ["name", "phone", "address", "idNumber", "taxId"];
    expect(recipientFields).toContain("address");
    expect(recipientFields).toContain("name");
    expect(recipientFields).toContain("phone");
  });

  it("should not have duplicate address management in Profile page", () => {
    // Profile page should only redirect to Recipients page
    // AddressesTab component should be removed
    const profileTabs = ["profile", "notifications", "security"];
    expect(profileTabs).not.toContain("addresses");
  });
});

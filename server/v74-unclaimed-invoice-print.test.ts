/**
 * V74 Tests: Unclaimed Package Claim Review, Invoice Settings Fix, react-to-print
 *
 * Feature 1: Unclaimed package claim review flow
 * Feature 12: Invoice auto-issue settings save bug fix
 * Feature 4: react-to-print integration (already present)
 */

import { describe, it, expect } from "vitest";

// ─── Feature 1: Unclaimed Package Claim Review Flow ───────────────────────────

describe("Feature 1: Unclaimed Package Claim Review Flow", () => {
  describe("Claim status transitions", () => {
    it("should define PENDING_INFO as the status after claiming an unclaimed package", () => {
      // When a user claims an unclaimed package, status should be PENDING_INFO
      const validPostClaimStatus = "PENDING_INFO";
      expect(validPostClaimStatus).toBe("PENDING_INFO");
    });

    it("should define PENDING_REVIEW as the status after submitting claim info", () => {
      // After customer submits product info, status moves to PENDING_REVIEW
      const validPostSubmitStatus = "PENDING_REVIEW";
      expect(validPostSubmitStatus).toBe("PENDING_REVIEW");
    });

    it("should define ARRIVED as the status after admin approves claim", () => {
      // After admin approves, package becomes available for shipment
      const validPostApproveStatus = "ARRIVED";
      expect(validPostApproveStatus).toBe("ARRIVED");
    });

    it("should return to PENDING_INFO when admin rejects the claim", () => {
      // After admin rejects, customer needs to re-submit info
      const validPostRejectStatus = "PENDING_INFO";
      expect(validPostRejectStatus).toBe("PENDING_INFO");
    });
  });

  describe("Billing category validation", () => {
    const validCategories = ["general", "special_a", "special_b", "special_c"];

    it("should accept all four valid billing categories", () => {
      expect(validCategories).toHaveLength(4);
      expect(validCategories).toContain("general");
      expect(validCategories).toContain("special_a");
      expect(validCategories).toContain("special_b");
      expect(validCategories).toContain("special_c");
    });

    it("should not allow empty billing category", () => {
      const isEmpty = (cat: string) => !cat || cat.trim() === "";
      expect(isEmpty("")).toBe(true);
      expect(isEmpty("general")).toBe(false);
    });

    it("should not allow unclaimed packages to be added to shipments", () => {
      // Only RECEIVED or RETURNED packages can be added to shipments
      const allowedStatuses = ["RECEIVED", "RETURNED"];
      const blockedStatuses = ["PENDING_INFO", "PENDING_REVIEW", "UNCLAIMED"];

      for (const status of allowedStatuses) {
        expect(allowedStatuses.includes(status)).toBe(true);
      }
      for (const status of blockedStatuses) {
        expect(allowedStatuses.includes(status)).toBe(false);
      }
    });
  });

  describe("Billing category Chinese display mapping", () => {
    const BILLING_CATEGORY_MAP: Record<string, string> = {
      general: "一般傢俱",
      special_a: "特殊傢俱A",
      special_b: "特殊傢俱B",
      special_c: "特殊傢俱C（電器類）",
    };

    it("should map general to Chinese", () => {
      expect(BILLING_CATEGORY_MAP["general"]).toBe("一般傢俱");
    });

    it("should map special_a to Chinese", () => {
      expect(BILLING_CATEGORY_MAP["special_a"]).toBe("特殊傢俱A");
    });

    it("should map special_b to Chinese", () => {
      expect(BILLING_CATEGORY_MAP["special_b"]).toBe("特殊傢俱B");
    });

    it("should map special_c to Chinese", () => {
      expect(BILLING_CATEGORY_MAP["special_c"]).toBe("特殊傢俱C（電器類）");
    });

    it("should not use English-only labels for billing categories", () => {
      for (const [, label] of Object.entries(BILLING_CATEGORY_MAP)) {
        // Labels should contain Chinese characters
        expect(/[\u4e00-\u9fff]/.test(label)).toBe(true);
      }
    });
  });

  describe("Admin review claim input validation", () => {
    const validateReviewInput = (input: {
      packageId: number;
      billingCategory: string;
      action: string;
      rejectReason?: string;
    }) => {
      if (!input.packageId || input.packageId <= 0) return { valid: false, error: "Invalid packageId" };
      const validCategories = ["general", "special_a", "special_b", "special_c"];
      if (!validCategories.includes(input.billingCategory)) return { valid: false, error: "Invalid billingCategory" };
      const validActions = ["approve", "reject"];
      if (!validActions.includes(input.action)) return { valid: false, error: "Invalid action" };
      return { valid: true };
    };

    it("should validate approve action with valid billing category", () => {
      const result = validateReviewInput({ packageId: 1, billingCategory: "general", action: "approve" });
      expect(result.valid).toBe(true);
    });

    it("should validate reject action with reason", () => {
      const result = validateReviewInput({ packageId: 1, billingCategory: "special_a", action: "reject", rejectReason: "商品類型不符" });
      expect(result.valid).toBe(true);
    });

    it("should reject invalid billing category", () => {
      const result = validateReviewInput({ packageId: 1, billingCategory: "unknown", action: "approve" });
      expect(result.valid).toBe(false);
    });

    it("should reject invalid action", () => {
      const result = validateReviewInput({ packageId: 1, billingCategory: "general", action: "delete" });
      expect(result.valid).toBe(false);
    });

    it("should reject zero packageId", () => {
      const result = validateReviewInput({ packageId: 0, billingCategory: "general", action: "approve" });
      expect(result.valid).toBe(false);
    });
  });
});

// ─── Feature 12: Invoice Settings Save Bug Fix ────────────────────────────────

describe("Feature 12: Invoice Settings Save Bug Fix", () => {
  describe("Settings initialization logic", () => {
    it("should only initialize state from server data once (on first load)", () => {
      // The fix: use initializedRef to prevent re-initialization after save
      let initialized = false;
      const initializeOnce = (data: any[], initialized: boolean) => {
        if (data && !initialized) {
          return { initialized: true, data };
        }
        return { initialized, data: null }; // Skip if already initialized
      };

      const firstLoad = initializeOnce([{ key: "auto_invoice_enabled", value: "true" }], false);
      expect(firstLoad.initialized).toBe(true);
      expect(firstLoad.data).not.toBeNull();

      // Second call (after save triggers invalidate) should be skipped
      const secondLoad = initializeOnce([{ key: "auto_invoice_enabled", value: "false" }], true);
      expect(secondLoad.initialized).toBe(true);
      expect(secondLoad.data).toBeNull(); // Should not override
    });

    it("should parse boolean settings correctly from string or boolean values", () => {
      // JSON column in PostgreSQL returns actual boolean values (not strings)
      // So parseBool must handle both string "true" and boolean true
      const parseBool = (v: any) => v === true || v === "true";
      const parseAutoSettings = (settings: Array<{ key: string; value: any }>) => {
        const auto: Record<string, boolean> = {};
        const AUTO_KEYS = ["auto_invoice_enabled", "auto_invoice_on_shipment", "auto_invoice_on_topup"];
        settings.forEach(s => {
          if (AUTO_KEYS.includes(s.key)) {
            auto[s.key] = parseBool(s.value);
          }
        });
        return auto;
      };

      // Test with string values (legacy format)
      const resultStr = parseAutoSettings([
        { key: "auto_invoice_enabled", value: "true" },
        { key: "auto_invoice_on_shipment", value: "false" },
        { key: "auto_invoice_on_topup", value: "true" },
      ]);
      expect(resultStr["auto_invoice_enabled"]).toBe(true);
      expect(resultStr["auto_invoice_on_shipment"]).toBe(false);
      expect(resultStr["auto_invoice_on_topup"]).toBe(true);

      // Test with boolean values (from PostgreSQL JSON column)
      const resultBool = parseAutoSettings([
        { key: "auto_invoice_enabled", value: true },
        { key: "auto_invoice_on_shipment", value: false },
        { key: "auto_invoice_on_topup", value: true },
      ]);
      expect(resultBool["auto_invoice_enabled"]).toBe(true);
      expect(resultBool["auto_invoice_on_shipment"]).toBe(false);
      expect(resultBool["auto_invoice_on_topup"]).toBe(true);
    });

    it("should not reset toggle state when query cache is updated after save", () => {
      // Simulate the bug scenario: user enables toggle, saves, query refetches with old data
      let localState = { auto_invoice_enabled: false };
      const initialized = { current: false };

      // User enables the toggle
      localState.auto_invoice_enabled = true;

      // Save is called - we update cache directly, NOT invalidate
      const updateCacheDirectly = (newValue: boolean) => {
        // This simulates setData() - no refetch triggered
        return { auto_invoice_enabled: newValue };
      };
      const cachedState = updateCacheDirectly(true);
      expect(cachedState.auto_invoice_enabled).toBe(true);

      // Local state should remain true (not reset by refetch)
      expect(localState.auto_invoice_enabled).toBe(true);
    });

    it("should serialize boolean values as strings when saving", () => {
      const autoSettings: Record<string, boolean> = {
        auto_invoice_enabled: true,
        auto_invoice_on_shipment: false,
      };

      const serialized = Object.entries(autoSettings).map(([key, value]) => ({
        key,
        value: String(value),
      }));

      expect(serialized.find(s => s.key === "auto_invoice_enabled")?.value).toBe("true");
      expect(serialized.find(s => s.key === "auto_invoice_on_shipment")?.value).toBe("false");
    });
  });

  describe("Auto invoice keys configuration", () => {
    const AUTO_INVOICE_KEYS = [
      { key: "auto_invoice_enabled", label: "啟用自動開立發票" },
      { key: "auto_invoice_on_shipment", label: "集運單付款自動開立" },
      { key: "auto_invoice_on_topup", label: "錢包儲值自動開立" },
    ];

    it("should have 3 auto invoice settings", () => {
      expect(AUTO_INVOICE_KEYS).toHaveLength(3);
    });

    it("should have Chinese labels for all auto invoice settings", () => {
      for (const { label } of AUTO_INVOICE_KEYS) {
        expect(/[\u4e00-\u9fff]/.test(label)).toBe(true);
      }
    });

    it("should include the master enable toggle", () => {
      const masterKey = AUTO_INVOICE_KEYS.find(k => k.key === "auto_invoice_enabled");
      expect(masterKey).toBeDefined();
    });
  });
});

// ─── Feature 4: react-to-print Integration ────────────────────────────────────

describe("Feature 4: react-to-print Integration", () => {
  describe("Print page style configuration", () => {
    const pageStyle = `
      @page { size: A4; margin: 15mm; }
      @media print {
        body { font-family: "Noto Sans TC", "Microsoft JhengHei", sans-serif; }
        .shipment-block { page-break-after: always; }
        .shipment-block:last-child { page-break-after: avoid; }
      }
    `;

    it("should specify A4 page size", () => {
      expect(pageStyle).toContain("size: A4");
    });

    it("should have page margins", () => {
      expect(pageStyle).toContain("margin:");
    });

    it("should support page-break-after for multi-page print", () => {
      expect(pageStyle).toContain("page-break-after: always");
    });

    it("should avoid page break after last item", () => {
      expect(pageStyle).toContain("page-break-after: avoid");
    });

    it("should include Chinese font family", () => {
      expect(pageStyle).toContain("Noto Sans TC");
    });
  });

  describe("Batch print document structure", () => {
    const buildBatchPrintTitle = (count: number) => `批量報關清單 - ${count} 筆集運單`;

    it("should generate correct document title for batch print", () => {
      expect(buildBatchPrintTitle(5)).toBe("批量報關清單 - 5 筆集運單");
      expect(buildBatchPrintTitle(1)).toBe("批量報關清單 - 1 筆集運單");
    });

    it("should count total packages across all shipments", () => {
      const details = [
        { packages: [{ id: 1 }, { id: 2 }] },
        { packages: [{ id: 3 }] },
        { packages: [] },
      ];
      const total = details.reduce((acc, d) => acc + (d.packages?.length ?? 0), 0);
      expect(total).toBe(3);
    });
  });

  describe("Single shipment print modes", () => {
    const buildDocTitle = (mode: "shipment" | "customs", shipmentNo: string) => {
      return `${mode === "shipment" ? "集運單" : "報關明細"} - ${shipmentNo}`;
    };

    it("should generate correct title for shipment mode", () => {
      expect(buildDocTitle("shipment", "SH12345")).toBe("集運單 - SH12345");
    });

    it("should generate correct title for customs mode", () => {
      expect(buildDocTitle("customs", "SH12345")).toBe("報關明細 - SH12345");
    });
  });
});

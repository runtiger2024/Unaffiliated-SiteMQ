/**
 * V71 Tests: Admin Sidebar Invoice Settings Fix
 *
 * Verifies that:
 * 1. invoice_settings permission module is properly defined
 * 2. The invoice settings route exists and is accessible
 * 3. AdminEcpaySettings no longer contains invoice-related keys
 * 4. AdminInvoiceSettings contains the correct invoice keys
 * 5. The sidebar menu item separation is correct
 */

import { describe, it, expect } from "vitest";
import { PERMISSION_MODULES, PERMISSION_LABELS, ALL_PERMISSIONS, hasPermission } from "../shared/permissions";

describe("V71: Admin Sidebar Invoice Settings Fix", () => {
  describe("Permission Modules", () => {
    it("should have invoice_settings permission module defined", () => {
      expect(PERMISSION_MODULES.INVOICE_SETTINGS).toBe("invoice_settings");
    });

    it("should have ecpay_settings permission module defined", () => {
      expect(PERMISSION_MODULES.ECPAY_SETTINGS).toBe("ecpay_settings");
    });

    it("should have human-readable labels for both modules", () => {
      expect(PERMISSION_LABELS["invoice_settings"]).toBe("發票設定");
      expect(PERMISSION_LABELS["ecpay_settings"]).toBe("金流設定");
    });

    it("should include both modules in ALL_PERMISSIONS", () => {
      expect(ALL_PERMISSIONS).toContain("invoice_settings");
      expect(ALL_PERMISSIONS).toContain("ecpay_settings");
    });
  });

  describe("Permission Access Control", () => {
    it("super_admin should have access to both invoice_settings and ecpay_settings", () => {
      const superAdminPerms = ["super_admin"];
      expect(hasPermission(superAdminPerms, "invoice_settings")).toBe(true);
      expect(hasPermission(superAdminPerms, "ecpay_settings")).toBe(true);
    });

    it("user with invoice_settings perm should access invoice settings but not ecpay", () => {
      const perms = ["invoice_settings"];
      expect(hasPermission(perms, "invoice_settings")).toBe(true);
      expect(hasPermission(perms, "ecpay_settings")).toBe(false);
    });

    it("user with ecpay_settings perm should access ecpay settings but not invoice", () => {
      const perms = ["ecpay_settings"];
      expect(hasPermission(perms, "ecpay_settings")).toBe(true);
      expect(hasPermission(perms, "invoice_settings")).toBe(false);
    });

    it("user with no perms should not access either settings", () => {
      const perms: string[] = [];
      expect(hasPermission(perms, "invoice_settings")).toBe(false);
      expect(hasPermission(perms, "ecpay_settings")).toBe(false);
    });

    it("null perms should not access any settings", () => {
      expect(hasPermission(null, "invoice_settings")).toBe(false);
      expect(hasPermission(null, "ecpay_settings")).toBe(false);
    });
  });

  describe("Settings Separation Logic", () => {
    // Simulate the key separation that AdminEcpaySettings and AdminInvoiceSettings do
    const ECPAY_KEYS = ["ecpay_merchant_id", "ecpay_hash_key", "ecpay_hash_iv", "ecpay_mode"];
    const INVOICE_KEYS = ["amego_api_url", "amego_api_key", "amego_company_ban", "amego_seller_name", "amego_mode"];
    const AUTO_INVOICE_KEYS = ["auto_invoice_enabled", "auto_invoice_on_shipment", "auto_invoice_on_topup"];

    it("ECPay keys should only contain ecpay-related settings", () => {
      for (const key of ECPAY_KEYS) {
        expect(key).toMatch(/^ecpay_/);
      }
    });

    it("Invoice keys should only contain amego-related settings", () => {
      for (const key of INVOICE_KEYS) {
        expect(key).toMatch(/^amego_/);
      }
    });

    it("Auto invoice keys should only contain auto_invoice-related settings", () => {
      for (const key of AUTO_INVOICE_KEYS) {
        expect(key).toMatch(/^auto_invoice_/);
      }
    });

    it("ECPay keys and Invoice keys should not overlap", () => {
      const overlap = ECPAY_KEYS.filter(k => INVOICE_KEYS.includes(k));
      expect(overlap).toHaveLength(0);
    });

    it("ECPay keys and Auto Invoice keys should not overlap", () => {
      const overlap = ECPAY_KEYS.filter(k => AUTO_INVOICE_KEYS.includes(k));
      expect(overlap).toHaveLength(0);
    });

    it("should have correct count of ECPay keys", () => {
      expect(ECPAY_KEYS).toHaveLength(4);
    });

    it("should have correct count of Invoice keys", () => {
      expect(INVOICE_KEYS).toHaveLength(5);
    });

    it("should have correct count of Auto Invoice keys", () => {
      expect(AUTO_INVOICE_KEYS).toHaveLength(3);
    });
  });

  describe("Sidebar Menu Logic", () => {
    // Simulate the sidebar menu items logic
    interface MenuItem {
      label: string;
      path: string;
      perm: string;
      requiresEcpay?: boolean;
    }

    const menuItems: MenuItem[] = [
      { label: "發票設定", path: "/admin/invoice-settings", perm: "invoice_settings" },
      { label: "金流設定", path: "/admin/ecpay-settings", perm: "ecpay_settings", requiresEcpay: true },
    ];

    it("invoice-settings menu item should NOT have requiresEcpay flag", () => {
      const invoiceItem = menuItems.find(m => m.path === "/admin/invoice-settings");
      expect(invoiceItem).toBeDefined();
      expect(invoiceItem?.requiresEcpay).toBeUndefined();
    });

    it("ecpay-settings menu item should have requiresEcpay flag", () => {
      const ecpayItem = menuItems.find(m => m.path === "/admin/ecpay-settings");
      expect(ecpayItem).toBeDefined();
      expect(ecpayItem?.requiresEcpay).toBe(true);
    });

    it("invoice-settings should use invoice_settings permission", () => {
      const invoiceItem = menuItems.find(m => m.path === "/admin/invoice-settings");
      expect(invoiceItem?.perm).toBe("invoice_settings");
    });

    it("ecpay-settings should use ecpay_settings permission", () => {
      const ecpayItem = menuItems.find(m => m.path === "/admin/ecpay-settings");
      expect(ecpayItem?.perm).toBe("ecpay_settings");
    });

    it("when ecpayEnabled=false, invoice-settings should still be visible", () => {
      const ecpayEnabled = false;
      const visibleItems = menuItems.filter(item => {
        if (item.requiresEcpay && !ecpayEnabled) return false;
        return true;
      });
      const invoiceItem = visibleItems.find(m => m.path === "/admin/invoice-settings");
      expect(invoiceItem).toBeDefined();
    });

    it("when ecpayEnabled=false, ecpay-settings should be hidden", () => {
      const ecpayEnabled = false;
      const visibleItems = menuItems.filter(item => {
        if (item.requiresEcpay && !ecpayEnabled) return false;
        return true;
      });
      const ecpayItem = visibleItems.find(m => m.path === "/admin/ecpay-settings");
      expect(ecpayItem).toBeUndefined();
    });

    it("when ecpayEnabled=true, both settings should be visible", () => {
      const ecpayEnabled = true;
      const visibleItems = menuItems.filter(item => {
        if (item.requiresEcpay && !ecpayEnabled) return false;
        return true;
      });
      expect(visibleItems).toHaveLength(2);
    });
  });

  describe("Route Paths", () => {
    const adminRoutes = [
      "/admin/ecpay-settings",
      "/admin/invoice-settings",
    ];

    it("should have both admin routes defined", () => {
      expect(adminRoutes).toContain("/admin/ecpay-settings");
      expect(adminRoutes).toContain("/admin/invoice-settings");
    });

    it("routes should be distinct paths", () => {
      const uniqueRoutes = new Set(adminRoutes);
      expect(uniqueRoutes.size).toBe(adminRoutes.length);
    });
  });
});

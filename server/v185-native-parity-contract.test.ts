import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("V185 原生遷移完整性契約", () => {
  const root = resolve(import.meta.dirname, "..");
  const clientApp = resolve(root, "..", "piggy-mobile", "app");
  const adminApp = resolve(root, "..", "piggy-admin-mobile", "app", "admin");
  const webRoutes = readFileSync(resolve(root, "client", "src", "App.tsx"), "utf8");

  it("保留客戶端物流、財務、帳戶與內容安全原生頁", () => {
    for (const file of [
      "index.tsx", "packages.tsx", "shipment-create.tsx", "shipment-detail.tsx",
      "calculator.tsx", "recipients.tsx", "wallet.tsx", "finance-records.tsx",
      "profile.tsx", "notes.tsx", "unclaimed.tsx",
    ]) {
      expect(existsSync(resolve(clientApp, file))).toBe(true);
    }
  });

  it("保留管理端營運、財務、倉庫、內容與 RBAC 原生頁", () => {
    for (const file of [
      "dashboard.tsx", "packages.tsx", "shipments.tsx", "warehouse.tsx",
      "users.tsx", "finance.tsx", "rates.tsx", "notes.tsx", "settings.tsx",
      "permissions.tsx", "activity-logs.tsx", "line-broadcast.tsx",
    ]) {
      expect(existsSync(resolve(adminApp, file))).toBe(true);
    }
  });

  it("保留網站端公開、會員與管理路由作為安全交接來源", () => {
    for (const route of [
      'path="/dashboard/invoices"', 'path="/dashboard/payments"',
      'path="/admin/invoices"', 'path="/admin/payments"',
      'path="/admin/transfers"', 'path="/admin/invoice-settings"',
      'path="/privacy"', 'path="/account-deletion"',
    ]) {
      expect(webRoutes).toContain(route);
    }
  });
});

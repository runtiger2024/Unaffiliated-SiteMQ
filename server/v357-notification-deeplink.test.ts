import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { resolveNotificationLink } from "./services/notificationLinks";

describe("V357：通知安全深連結", () => {
  it("保留同站 dashboard 集運單目標與其 resource id", () => {
    expect(resolveNotificationLink("SHIPMENT", "/dashboard/shipments?shipmentId=42")).toBe("/dashboard/shipments?shipmentId=42");
  });

  it("將沒有明確 link 的既有通知安全地回退至其對應功能頁", () => {
    expect(resolveNotificationLink("SHIPMENT")).toBe("/dashboard/shipments");
    expect(resolveNotificationLink("wallet")).toBe("/dashboard/wallet");
    expect(resolveNotificationLink("REWARD")).toBe("/dashboard/referral");
  });

  it("拒絕外站與 protocol-relative link，避免通知成為已登入使用者的跳轉載體", () => {
    expect(resolveNotificationLink("SHIPMENT", "https://example.com/steal-session")).toBe("/dashboard/shipments");
    expect(resolveNotificationLink("SYSTEM", "//example.com")).toBe("/dashboard/notifications");
  });

  it("讓建立、付款與管理端狀態更新通知都保留單筆 shipmentId", () => {
    const root = resolve(import.meta.dirname, "..");
    const shipments = readFileSync(resolve(root, "server/routers/shipments.ts"), "utf8");
    const payment = readFileSync(resolve(root, "server/routers/payment.ts"), "utf8");
    const adminShipments = readFileSync(resolve(root, "server/routers/admin/shipments.ts"), "utf8");
    expect(shipments).toContain("/dashboard/shipments?shipmentId=${id}");
    expect(payment).toContain("/dashboard/shipments?shipmentId=${shipment.id}");
    expect(adminShipments).toContain("/dashboard/shipments?shipmentId=${shipment.id}");
  });
});

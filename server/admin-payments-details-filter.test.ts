import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

describe("管理端付款詳細資訊與日期篩選", () => {
  it("查詢以集運單關聯回傳 shipmentNo，並支援建立日期起訖條件", () => {
    const legacyDb = readFileSync(resolve(__dirname, "db.ts"), "utf-8");
    const router = readFileSync(resolve(__dirname, "routers/admin/index.ts"), "utf-8");
    expect(legacyDb).toContain("shipmentNo: shipments.shipmentNo");
    expect(legacyDb).toContain("leftJoin(shipments, and(eq(payments.relatedType, \"shipment\"), eq(payments.relatedId, shipments.id)))");
    expect(legacyDb).toContain("gte(payments.createdAt, new Date(`${opts.startDate}T00:00:00.000`))");
    expect(legacyDb).toContain("lte(payments.createdAt, new Date(`${opts.endDate}T23:59:59.999`))");
    expect(router).toContain("startDate: z.string().regex");
    expect(router).toContain("endDate: z.string().regex");
  });

  it("付款管理介面提供日期控制項並優先顯示集運單號", () => {
    const page = readFileSync(resolve(__dirname, "../client/src/pages/admin/AdminPayments.tsx"), "utf-8");
    expect(page).toContain('aria-label="開始日期"');
    expect(page).toContain('aria-label="結束日期"');
    expect(page).toContain("startDate: startDate || undefined");
    expect(page).toContain('p.relatedType === "shipment" && p.shipmentNo');
  });
});

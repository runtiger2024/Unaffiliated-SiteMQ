import { describe, expect, it } from "vitest";
import fs from "node:fs";

describe("V220 管理端付款清單資料完整性", () => {
  const financeDb = fs.readFileSync("/home/ubuntu/piggy-code-review/server/db/finance.ts", "utf8");
  const financeMobile = fs.readFileSync("/home/ubuntu/piggy-admin-mobile/app/admin/finance.tsx", "utf8");

  it("付款清單透過 users 與 shipments JOIN 提供會員與相關集運單資訊", () => {
    expect(financeDb).toContain("leftJoin(users, eq(payments.userId, users.id))");
    expect(financeDb).toContain('leftJoin(shipments, and(eq(payments.relatedType, "shipment"), eq(payments.relatedId, shipments.id)))');
    expect(financeDb).toContain("userName: users.name");
    expect(financeDb).toContain("userEmail: users.email");
    expect(financeDb).toContain("shipmentNo: shipments.shipmentNo");
    expect(financeDb).toContain("paymentMethod: payments.paymentMethod");
  });

  it("資料層接受狀態、關鍵字與起訖日期，避免只在前端過濾完整資料集", () => {
    expect(financeDb).toContain("opts.startDate");
    expect(financeDb).toContain("opts.endDate");
    expect(financeDb).toContain("opts.search");
    expect(financeDb).toContain("opts.status");
  });

  it("財務工作台將關鍵字與狀態交給付款 API，並保留退款與憑證檢視", () => {
    expect(financeMobile).toContain("adminApi.payments(filters)");
    expect(financeMobile).toContain("keyword.trim()");
    expect(financeMobile).toContain("會員：{row.memberNo || row.userName || \"--\"}");
    expect(financeMobile).toContain("放大檢視付款憑證");
    expect(financeMobile).toContain("標記為退款");
  });
});

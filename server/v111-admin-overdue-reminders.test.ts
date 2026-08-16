import { describe, expect, it } from "vitest";
import fs from "node:fs";

describe("V111 管理端逾期付款提醒契約", () => {
  const api = fs.readFileSync("/home/ubuntu/piggy-admin-mobile/src/admin/adminApi.ts", "utf8");
  const shipments = fs.readFileSync("/home/ubuntu/piggy-admin-mobile/app/admin/shipments.tsx", "utf8");

  it("以正式程序要求的 overdueDays 呼叫逾期提醒", () => {
    expect(api).toContain('"admin.shipments.sendOverdueReminders"');
    expect(api).toContain("sendOverdueReminders: (overdueDays = 3)");
    expect(api).toContain("{ overdueDays }");
  });

  it("逾期提醒不需選取特定集運單，其他批次操作仍要求選取", () => {
    expect(shipments).toContain('kind !== "remind" && !selected.length');
    expect(shipments).toContain("adminApi.sendOverdueReminders(3)");
    expect(shipments).toContain("已檢查待付款超過 3 天的集運單");
  });
});

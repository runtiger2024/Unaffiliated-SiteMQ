import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

describe("管理端付款批量操作", () => {
  it("只允許選取待處理付款，並逐筆重用既有 updateStatus mutation 以保留付款副作用", () => {
    const page = readFileSync(resolve(__dirname, "../client/src/pages/admin/AdminPayments.tsx"), "utf-8");
    expect(page).toContain('payment.status === "pending"');
    expect(page).toContain("selectedPaymentIds");
    expect(page).toContain("全選本頁");
    expect(page).toContain('updateStatusMutation.mutateAsync({ id, status })');
    expect(page).toContain('handleBulkStatus("paid")');
    expect(page).toContain('handleBulkStatus("failed")');
    expect(page).toContain("utils.admin.shipments.list.invalidate()");
  });
});

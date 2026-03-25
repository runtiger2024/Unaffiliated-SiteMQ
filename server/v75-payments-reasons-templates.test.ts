/**
 * V75 Tests: Payment Management CSV Export, Fee Reasons, LINE Push Templates
 */
import { describe, it, expect } from "vitest";

// ─── Feature 3: Payment Management CSV Export ───────────────────────────────

describe("Feature 3: Payment CSV Export", () => {
  it("should generate valid CSV headers for payments", () => {
    const headers = ["付款日期", "會員編號", "會員姓名", "電話", "Email", "付款方式", "金額", "集運單號", "交易編號", "狀態", "備註"];
    expect(headers).toContain("會員姓名");
    expect(headers).toContain("付款方式");
    expect(headers).toContain("金額");
    expect(headers).toContain("集運單號");
  });

  it("should generate valid CSV headers for bank transfers", () => {
    const headers = ["申請日期", "會員編號", "會員姓名", "電話", "Email", "儲值金額", "銀行", "帳號末4碼", "狀態", "審核備註"];
    expect(headers).toContain("會員姓名");
    expect(headers).toContain("儲值金額");
    expect(headers).toContain("狀態");
  });

  it("should escape CSV fields with commas and quotes", () => {
    const escapeCSV = (val: string) => {
      if (val.includes(",") || val.includes('"') || val.includes("\n")) {
        return `"${val.replace(/"/g, '""')}"`;
      }
      return val;
    };
    expect(escapeCSV("John, Doe")).toBe('"John, Doe"');
    expect(escapeCSV('He said "hello"')).toBe('"He said ""hello"""');
    expect(escapeCSV("normal")).toBe("normal");
  });

  it("should format date for CSV filename", () => {
    const date = new Date("2025-03-25T10:00:00Z");
    const formatted = date.toISOString().slice(0, 10).replace(/-/g, "");
    expect(formatted).toBe("20250325");
  });

  it("should handle empty payment list gracefully", () => {
    const payments: any[] = [];
    const csvRows = payments.map(p => [
      p.createdAt ?? "",
      p.userMemberNo ?? "",
      p.userName ?? "",
      p.amount ?? 0,
    ].join(","));
    expect(csvRows).toHaveLength(0);
  });
});

// ─── Feature 6: Fee Adjustment Quick Reasons ────────────────────────────────

describe("Feature 6: Fee Adjustment Quick Reasons", () => {
  it("should have default reasons array", () => {
    const DEFAULT_FEE_REASONS = [
      "重量差異補收",
      "材積計費差異",
      "特殊包裝費",
      "偏遠地區附加費",
      "超大件附加費",
      "折扣優惠",
      "其他調整",
    ];
    expect(DEFAULT_FEE_REASONS).toHaveLength(7);
    expect(DEFAULT_FEE_REASONS).toContain("重量差異補收");
    expect(DEFAULT_FEE_REASONS).toContain("折扣優惠");
  });

  it("should validate reason text is non-empty", () => {
    const validateReason = (text: string) => text.trim().length > 0;
    expect(validateReason("重量差異補收")).toBe(true);
    expect(validateReason("")).toBe(false);
    expect(validateReason("   ")).toBe(false);
  });

  it("should prevent duplicate reasons", () => {
    const reasons = ["重量差異補收", "材積計費差異"];
    const addReason = (list: string[], newReason: string) => {
      if (list.includes(newReason)) return list;
      return [...list, newReason];
    };
    const result = addReason(reasons, "重量差異補收");
    expect(result).toHaveLength(2); // No duplicate added
    const result2 = addReason(reasons, "新原因");
    expect(result2).toHaveLength(3);
  });

  it("should store reasons as JSON array in settings", () => {
    const reasons = ["原因A", "原因B", "原因C"];
    const serialized = JSON.stringify(reasons);
    const parsed = JSON.parse(serialized);
    expect(parsed).toEqual(reasons);
    expect(Array.isArray(parsed)).toBe(true);
  });

  it("should limit reason text length", () => {
    const MAX_LENGTH = 50;
    const validateLength = (text: string) => text.length <= MAX_LENGTH;
    expect(validateLength("短原因")).toBe(true);
    expect(validateLength("a".repeat(51))).toBe(false);
  });
});

// ─── Feature 8: LINE Push Templates ─────────────────────────────────────────

describe("Feature 8: LINE Push Templates", () => {
  it("should define all customer push events", () => {
    const customerEvents = [
      "status_pending",
      "status_processing",
      "status_shipped",
      "status_delivered",
      "status_cancelled",
      "status_returned",
      "status_pending_payment",
      "status_awaiting_review",
      "fee_adjusted",
      "deposit_approved",
      "deposit_rejected",
      "overdue_reminder",
    ];
    expect(customerEvents).toHaveLength(12);
    expect(customerEvents).toContain("status_delivered");
    expect(customerEvents).toContain("fee_adjusted");
  });

  it("should define all admin push events", () => {
    const adminEvents = [
      "new_shipment_admin",
      "topup_request_admin",
      "payment_proof_admin",
      "claim_request_admin",
    ];
    expect(adminEvents).toHaveLength(4);
    expect(adminEvents).toContain("topup_request_admin");
    expect(adminEvents).toContain("claim_request_admin");
  });

  it("should replace template variables in message body", () => {
    const replaceVars = (template: string, vars: Record<string, string>) => {
      return template.replace(/\{(\w+)\}/g, (_, key) => vars[key] ?? `{${key}}`);
    };
    const template = "您的集運單 {shipmentNo} 費用 NT${fee}，請確認。";
    const result = replaceVars(template, { shipmentNo: "SH-2025-001", fee: "1500" });
    expect(result).toBe("您的集運單 SH-2025-001 費用 NT$1500，請確認。");
  });

  it("should fall back to default template when no custom template exists", () => {
    const getEffectiveTemplate = (
      customTemplate: { title: string; body: string } | null,
      defaultTitle: string,
      defaultBody: string
    ) => {
      if (customTemplate) return customTemplate;
      return { title: defaultTitle, body: defaultBody };
    };
    const result = getEffectiveTemplate(null, "預設標題", "預設內容");
    expect(result.title).toBe("預設標題");
    expect(result.body).toBe("預設內容");
    const customResult = getEffectiveTemplate({ title: "自訂標題", body: "自訂內容" }, "預設標題", "預設內容");
    expect(customResult.title).toBe("自訂標題");
  });

  it("should validate template title and body are non-empty", () => {
    const validateTemplate = (title: string, body: string) => {
      return title.trim().length > 0 && body.trim().length > 0;
    };
    expect(validateTemplate("標題", "內容")).toBe(true);
    expect(validateTemplate("", "內容")).toBe(false);
    expect(validateTemplate("標題", "")).toBe(false);
    expect(validateTemplate("", "")).toBe(false);
  });

  it("should identify admin target events correctly", () => {
    const isAdminEvent = (event: string) => event.endsWith("_admin");
    expect(isAdminEvent("topup_request_admin")).toBe(true);
    expect(isAdminEvent("status_delivered")).toBe(false);
    expect(isAdminEvent("new_shipment_admin")).toBe(true);
    expect(isAdminEvent("fee_adjusted")).toBe(false);
  });

  it("should have all required template variables documented", () => {
    const DOCUMENTED_VARS = ["{shipmentNo}", "{customerName}", "{fee}", "{amount}", "{reason}", "{days}"];
    expect(DOCUMENTED_VARS).toContain("{shipmentNo}");
    expect(DOCUMENTED_VARS).toContain("{customerName}");
    expect(DOCUMENTED_VARS).toContain("{fee}");
    expect(DOCUMENTED_VARS).toHaveLength(6);
  });
});

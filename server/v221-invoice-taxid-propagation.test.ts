import { describe, expect, it } from "vitest";
import fs from "node:fs";

describe("V221 電子發票統編與抬頭傳遞", () => {
  const amego = fs.readFileSync("/home/ubuntu/piggy-code-review/server/services/amego.ts", "utf8");
  const autoInvoice = fs.readFileSync("/home/ubuntu/piggy-code-review/server/services/autoInvoice.ts", "utf8");
  const finance = fs.readFileSync("/home/ubuntu/piggy-code-review/server/routers/admin/finance.ts", "utf8");

  it("Amego 請求以買受人統編與抬頭組成 B2B 發票，沒有統編時才使用個人預設值", () => {
    expect(amego).toContain('BuyerIdentifier: params.buyerIdentifier || "0000000000"');
    expect(amego).toContain('BuyerName: params.buyerName || "消費者"');
    expect(amego).toContain('const hasTaxId = !!params.buyerIdentifier && params.buyerIdentifier !== "0000000000"');
  });

  it("自動開票優先使用本次訂單的覆寫統編與抬頭，再回退到會員預設資料", () => {
    expect(autoInvoice).toContain("const taxId = opts.overrideTaxId || user.defaultTaxId || \"\"");
    expect(autoInvoice).toContain("const invoiceTitle = opts.overrideInvoiceTitle || user.defaultInvoiceTitle || user.name || \"消費者\"");
    expect(autoInvoice).toContain("overrideTaxId?: string");
    expect(autoInvoice).toContain("overrideInvoiceTitle?: string");
  });

  it("管理端手動付款與銀行轉帳核准均傳遞集運單層級開票資料，發票重試維持原買受人資料", () => {
    const propagationCount = (finance.match(/overrideTaxId: shipment\.taxId \?\? undefined/g) ?? []).length;
    const titleCount = (finance.match(/overrideInvoiceTitle: shipment\.invoiceTitle \?\? undefined/g) ?? []).length;
    expect(propagationCount).toBe(2);
    expect(titleCount).toBe(2);
    expect(finance).toContain("buyerIdentifier: invoice.buyerIdentifier ?? undefined");
    expect(finance).toContain("buyerName: invoice.buyerName ?? undefined");
  });
});

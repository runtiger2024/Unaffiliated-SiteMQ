import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { CompanyInvoiceValidationError, normalizeCompanyInvoiceDetails } from "./services/companyInvoice";

const root = process.cwd();
const mobileRoot = resolve(root, "../piggy-mobile-full");
const read = (path: string) => readFileSync(resolve(root, path), "utf8");
const readMobile = (path: string) => readFileSync(resolve(mobileRoot, path), "utf8");

describe("V379：企業發票資料跨平台契約", () => {
  it("自然人可不提供統編；企業資料必須為 8 碼統編與非空抬頭", () => {
    expect(normalizeCompanyInvoiceDetails({})).toEqual({ taxId: "", invoiceTitle: "" });
    expect(normalizeCompanyInvoiceDetails({ taxId: "12345678", invoiceTitle: "小跑豬企業有限公司" })).toEqual({
      taxId: "12345678",
      invoiceTitle: "小跑豬企業有限公司",
    });
    expect(() => normalizeCompanyInvoiceDetails({ taxId: "1234567", invoiceTitle: "小跑豬企業有限公司" })).toThrow(CompanyInvoiceValidationError);
    expect(() => normalizeCompanyInvoiceDetails({ taxId: "12345678", invoiceTitle: "" })).toThrow(CompanyInvoiceValidationError);
  });

  it("正式 App API、網站集運與會員預設均共用相同的企業發票驗證", () => {
    const appApi = read("server/appApiRoute.ts");
    const shipments = read("server/routers/shipments.ts");
    const auth = read("server/routers/auth.ts");
    expect(appApi).toContain("normalizeCompanyInvoiceDetails({ taxId: input.taxId, invoiceTitle: input.invoiceTitle })");
    expect(shipments).toContain("companyInvoice = normalizeCompanyInvoiceDetails({ taxId, invoiceTitle })");
    expect(auth).toContain("companyInvoice = normalizeCompanyInvoiceDetails({ taxId: defaultTaxId, invoiceTitle: defaultInvoiceTitle })");
  });

  it("行動端只在企業勾選時送出本次資料，並可帶入常用收件人與保存預設", () => {
    const shipmentCreate = readMobile("app/shipment-create.tsx");
    const recipients = readMobile("app/recipients.tsx");
    const profile = readMobile("app/profile.tsx");
    expect(shipmentCreate).toContain("本次需要開立公司發票");
    expect(shipmentCreate).toContain("自然人請維持未勾選，會以個人電子發票開立。");
    expect(shipmentCreate).toContain("taxId: normalizedTaxId || undefined, invoiceTitle: normalizedInvoiceTitle || undefined");
    expect(shipmentCreate).toContain("儲存為預設企業發票資料");
    expect(recipients).toContain('params: {recipientId: String(item.id)}');
    expect(shipmentCreate).toContain('recipients.find(row => row.id === Number(params.recipientId))');
    expect(shipmentCreate).toContain('setTaxId(recipient.taxId ?? "")');
    expect(shipmentCreate).toContain('setInvoiceTitle(recipient.invoiceTitle ?? "")');
    expect(shipmentCreate).toContain(String.raw`setCompanyInvoice(/^\d{8}$/.test(recipient.taxId ?? "") && !!recipient.invoiceTitle)`);
    expect(profile).toContain("企業發票預設資料（自然人免填）");
  });

  it("自動開票會優先保留本次集運的企業資料，而非以會員後來的預設覆蓋", () => {
    const autoInvoice = read("server/services/autoInvoice.ts");
    expect(autoInvoice).toContain("const shipment = await getShipmentById(opts.shipmentId)");
    expect(autoInvoice).toContain("const taxId = opts.overrideTaxId || shipmentTaxId || user.defaultTaxId || \"\"");
    expect(autoInvoice).toContain("const invoiceTitle = opts.overrideInvoiceTitle || shipmentInvoiceTitle || user.defaultInvoiceTitle || user.name || \"消費者\"");
  });
});

export type CompanyInvoiceDetails = {
  taxId: string;
  invoiceTitle: string;
};

export class CompanyInvoiceValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CompanyInvoiceValidationError";
  }
}

/**
 * 稅籍資料只在客戶明確選擇「開立公司發票」時才提供。
 * 空白的統編與抬頭代表自然人電子發票，兩者不得只填其中之一。
 */
export function normalizeCompanyInvoiceDetails(input: {
  taxId?: unknown;
  invoiceTitle?: unknown;
}): CompanyInvoiceDetails {
  const taxId = typeof input.taxId === "string" ? input.taxId.trim() : "";
  const invoiceTitle = typeof input.invoiceTitle === "string" ? input.invoiceTitle.trim() : "";

  if (!taxId && !invoiceTitle) return { taxId: "", invoiceTitle: "" };
  if (!/^[0-9]{8}$/.test(taxId)) {
    throw new CompanyInvoiceValidationError("公司統一編號須為 8 碼數字");
  }
  if (!invoiceTitle) {
    throw new CompanyInvoiceValidationError("開立公司發票時，請填寫公司發票抬頭");
  }

  return { taxId, invoiceTitle };
}

/** 僅在輸入實際帶有欄位時才改變舊有訂單或會員的預設發票行為。 */
export function hasCompanyInvoiceFields(input: Record<string, unknown>): boolean {
  return Object.prototype.hasOwnProperty.call(input, "taxId")
    || Object.prototype.hasOwnProperty.call(input, "invoiceTitle")
    || Object.prototype.hasOwnProperty.call(input, "defaultTaxId")
    || Object.prototype.hasOwnProperty.call(input, "defaultInvoiceTitle");
}

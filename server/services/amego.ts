/**
 * 光茂電子發票 API 封裝模組
 * API 文件: https://invoice.amego.tw/api_doc/
 * Base URL: https://invoice-api.amego.tw
 */
import { getSettingByKey } from "../db";

const AMEGO_API_BASE = "https://invoice-api.amego.tw";

async function getAmegoConfig() {
  const companyId = await getSettingByKey("amego_company_id");
  const appKey = await getSettingByKey("amego_app_key");
  if (!companyId || !appKey) {
    throw new Error("光茂發票 API 尚未設定，請至管理後台設定統編和 App Key");
  }
  return { companyId: companyId.value, appKey: appKey.value };
}

async function amegoRequest(endpoint: string, body: any) {
  const { companyId, appKey } = await getAmegoConfig();
  const response = await fetch(`${AMEGO_API_BASE}${endpoint}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "CompanyId": companyId,
      "AppKey": appKey,
    },
    body: JSON.stringify(body),
  });
  const data = await response.json();
  return data;
}

// ─── 開立發票（自動配號）───
export interface IssueInvoiceParams {
  orderId: string;
  buyerIdentifier?: string;
  buyerName?: string;
  buyerEmail?: string;
  carrierType?: string;
  carrierId1?: string;
  carrierId2?: string;
  npoban?: string;
  items: Array<{
    description: string;
    quantity: number;
    unitPrice: number;
    amount: number;
    remark?: string;
  }>;
  taxType?: number;
  mainRemark?: string;
}

export async function issueInvoice(params: IssueInvoiceParams) {
  const totalAmount = params.items.reduce((sum, item) => sum + item.amount, 0);
  const taxAmount = params.buyerIdentifier && params.buyerIdentifier !== "0000000000"
    ? Math.round(totalAmount / 1.05 * 0.05)
    : 0;
  const salesAmount = totalAmount - taxAmount;

  const body: any = {
    OrderId: params.orderId,
    BuyerIdentifier: params.buyerIdentifier || "0000000000",
    BuyerName: params.buyerName || "消費者",
    BuyerEmailAddress: params.buyerEmail || "",
    MainRemark: params.mainRemark || "",
    ProductItem: params.items.map((item) => ({
      Description: item.description,
      Quantity: item.quantity,
      UnitPrice: item.unitPrice,
      Amount: item.amount,
      Remark: item.remark || "",
    })),
    TaxType: params.taxType || 1,
    SalesAmount: salesAmount,
    FreeTaxSalesAmount: 0,
    ZeroTaxSalesAmount: 0,
    TaxRate: "0.05",
    TaxAmount: taxAmount,
    TotalAmount: totalAmount,
  };

  if (params.carrierType) {
    body.CarrierType = params.carrierType;
    body.CarrierId1 = params.carrierId1 || "";
    body.CarrierId2 = params.carrierId2 || "";
  }
  if (params.npoban) {
    body.NPOBAN = params.npoban;
  }

  return amegoRequest("/json/f0401", body);
}

// ─── 作廢發票 ───
export async function voidInvoice(invoiceNumbers: string[]) {
  return amegoRequest("/json/f0501", {
    array: invoiceNumbers.map((n) => ({ CancelInvoiceNumber: n })),
  });
}

// ─── 發票狀態查詢 ───
export async function getInvoiceStatus(invoiceNumbers: string[]) {
  return amegoRequest("/json/invoice_status", {
    array: invoiceNumbers.map((n) => ({ InvoiceNumber: n })),
  });
}

// ─── 發票查詢（依訂單編號或發票號碼）───
export async function queryInvoice(type: "order" | "invoice", id: string) {
  const body: any = { type };
  if (type === "order") {
    body.order_id = id;
  } else {
    body.invoice_number = id;
  }
  return amegoRequest("/json/invoice_query", body);
}

// ─── 開立折讓 ───
export interface IssueAllowanceParams {
  invoiceNumber: string;
  buyerIdentifier?: string;
  items: Array<{
    description: string;
    quantity: number;
    unitPrice: number;
    amount: number;
  }>;
}

export async function issueAllowance(params: IssueAllowanceParams) {
  const totalAmount = params.items.reduce((sum, item) => sum + item.amount, 0);
  const taxAmount = params.buyerIdentifier && params.buyerIdentifier !== "0000000000"
    ? Math.round(totalAmount / 1.05 * 0.05)
    : 0;

  return amegoRequest("/json/g0401", {
    AllowanceInvoiceNumber: params.invoiceNumber,
    BuyerIdentifier: params.buyerIdentifier || "0000000000",
    AllowanceItem: params.items.map((item) => ({
      Description: item.description,
      Quantity: item.quantity,
      UnitPrice: item.unitPrice,
      Amount: item.amount,
    })),
    TaxType: 1,
    TaxAmount: taxAmount,
    TotalAmount: totalAmount,
  });
}

// ─── 作廢折讓 ───
export async function voidAllowance(allowanceNumbers: string[]) {
  return amegoRequest("/json/g0501", {
    array: allowanceNumbers.map((n) => ({ AllowanceNumber: n })),
  });
}

// ─── 手機條碼查詢 ───
export async function queryBarcode(barcode: string) {
  return amegoRequest("/json/barcode", { barcode });
}

// ─── 公司名稱查詢 ───
export async function queryCompanyName(ban: string) {
  return amegoRequest("/json/ban_query", { ban });
}

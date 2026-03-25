/**
 * 光茂電子發票 API 封裝模組
 * API 文件: https://invoice.amego.tw/api_doc/
 * Base URL: https://invoice-api.amego.tw
 *
 * 重要：
 * - Content-Type: application/x-www-form-urlencoded（不可用 application/json）
 * - 每個請求必須帶 invoice（統編）、data（JSON字串）、time（Unix時間戳）、sign（MD5簽名）
 * - sign = md5(data的JSON字串 + time + APP Key)
 * - 所有 API 呼叫必須從後端發送（避免 CORS）
 */
import crypto from "crypto";
import { getSettingByKey } from "../db";

const AMEGO_API_BASE = "https://invoice-api.amego.tw";

// ─── Config keys (must match AdminInvoiceSettings.tsx) ───
const SETTING_KEYS = {
  ban: "amego_company_ban",       // 統一編號
  appKey: "amego_app_key",        // App Key
  sellerName: "amego_seller_name", // 賣方名稱
  mode: "amego_mode",             // test | production
};

export async function getAmegoConfig() {
  const [banSetting, appKeySetting, sellerNameSetting, modeSetting] = await Promise.all([
    getSettingByKey(SETTING_KEYS.ban),
    getSettingByKey(SETTING_KEYS.appKey),
    getSettingByKey(SETTING_KEYS.sellerName),
    getSettingByKey(SETTING_KEYS.mode),
  ]);

  const ban = banSetting?.value;
  const appKey = appKeySetting?.value;

  if (!ban || !appKey) {
    throw new Error("光茂發票 API 尚未設定，請至管理後台「發票設定」填寫統一編號和 App Key");
  }

  return {
    ban,
    appKey,
    sellerName: sellerNameSetting?.value || "",
    mode: modeSetting?.value || "test",
  };
}

/**
 * 計算 MD5 簽名
 * sign = md5(data的JSON字串 + time + APP Key)
 */
function calcSign(dataJson: string, time: number, appKey: string): string {
  return crypto.createHash("md5").update(dataJson + time + appKey).digest("hex");
}

/**
 * 發送光茂 API 請求
 * Content-Type: application/x-www-form-urlencoded
 */
async function amegoRequest(endpoint: string, data: Record<string, any>) {
  const config = await getAmegoConfig();
  const time = Math.floor(Date.now() / 1000);
  const dataJson = JSON.stringify(data);
  const sign = calcSign(dataJson, time, config.appKey);

  const body = new URLSearchParams({
    invoice: config.ban,
    data: dataJson,
    time: String(time),
    sign,
  });

  const response = await fetch(`${AMEGO_API_BASE}${endpoint}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: body.toString(),
  });

  if (!response.ok) {
    throw new Error(`光茂 API 請求失敗：HTTP ${response.status}`);
  }

  const result = await response.json();
  return result;
}

/**
 * 測試 API 連線（使用伺服器時間 API，不需要任何資料）
 */
export async function testAmegoConnection() {
  const config = await getAmegoConfig();
  const time = Math.floor(Date.now() / 1000);
  const dataJson = JSON.stringify({});
  const sign = calcSign(dataJson, time, config.appKey);

  const body = new URLSearchParams({
    invoice: config.ban,
    data: dataJson,
    time: String(time),
    sign,
  });

  const response = await fetch(`${AMEGO_API_BASE}/json/time`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });

  if (!response.ok) {
    throw new Error(`API 連線失敗：HTTP ${response.status}`);
  }

  const result = await response.json();
  return result;
}

// ─── 開立發票（自動配號）───
export interface IssueInvoiceParams {
  orderId: string;
  buyerIdentifier?: string;
  buyerName?: string;
  buyerEmail?: string;
  buyerAddress?: string;
  buyerTel?: string;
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
  // 光茂 API 規格（含稅商品金額計算邏輯）：
  // - 不打統編：SalesAmount = TotalAmount，TaxAmount = 0
  // - 打統編：TaxAmount = SalesAmount - Round(SalesAmount / 1.05)，然後 SalesAmount -= TaxAmount
  const hasBuyerBan = params.buyerIdentifier && params.buyerIdentifier !== "0000000000";
  let salesAmount = totalAmount;
  let taxAmount = 0;
  if (hasBuyerBan) {
    taxAmount = salesAmount - Math.round(salesAmount / 1.05);
    salesAmount = salesAmount - taxAmount;
  }

  const data: Record<string, any> = {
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
    TaxType: params.taxType ?? 1,
    SalesAmount: salesAmount,
    FreeTaxSalesAmount: 0,
    ZeroTaxSalesAmount: 0,
    TaxRate: "0.05",
    TaxAmount: taxAmount,
    TotalAmount: totalAmount,
  };

  if (params.buyerAddress) data.BuyerAddress = params.buyerAddress;
  if (params.buyerTel) data.BuyerTelephoneNumber = params.buyerTel;

  if (params.carrierType) {
    data.CarrierType = params.carrierType;
    data.CarrierId1 = params.carrierId1 || "";
    data.CarrierId2 = params.carrierId2 || "";
  }
  if (params.npoban) {
    data.NPOBAN = params.npoban;
  }

  return amegoRequest("/json/f0401", data);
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

// ─── 發票內容查詢（依訂單編號或發票號碼）───
export async function queryInvoiceByOrder(orderId: string) {
  return amegoRequest("/json/invoice_query", { order_id: orderId });
}

export async function queryInvoiceByNumber(invoiceNumber: string) {
  return amegoRequest("/json/invoice_query", { invoice_number: invoiceNumber });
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
  const hasBuyerBan = params.buyerIdentifier && params.buyerIdentifier !== "0000000000";
  const taxAmount = hasBuyerBan ? Math.round(totalAmount / 1.05 * 0.05) : 0;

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

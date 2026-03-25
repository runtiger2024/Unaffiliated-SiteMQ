/**
 * 光茂電子發票 API 封裝模組
 * API 文件: https://invoice.amego.tw/api_doc/
 * Base URL: https://invoice-api.amego.tw
 *
 * 認證方式：HTTP Header
 *   CompanyId: 公司統一編號（8 碼）
 *   AppKey:    光茂提供的 App Key
 */
import { getSettingByKey } from "../db";

const AMEGO_API_BASE = "https://invoice-api.amego.tw";

// ─── 讀取光茂設定（統一 key 名稱）───
async function getAmegoConfig() {
  // 設定 key 對照：
  //   amego_company_ban  → 公司統一編號（CompanyId header）
  //   amego_api_key      → 光茂 App Key（AppKey header）
  const [companyBan, appKey] = await Promise.all([
    getSettingByKey("amego_company_ban"),
    getSettingByKey("amego_api_key"),
  ]);
  if (!companyBan?.value || !appKey?.value) {
    throw new Error("光茂發票 API 尚未設定，請至管理後台「發票設定 → API 設定」填入統一編號和 App Key");
  }
  return {
    companyId: String(companyBan.value),
    appKey: String(appKey.value),
  };
}

async function amegoRequest(endpoint: string, body: any) {
  const { companyId, appKey } = await getAmegoConfig();
  const url = `${AMEGO_API_BASE}${endpoint}`;
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "CompanyId": companyId,
        "AppKey": appKey,
      },
      body: JSON.stringify(body),
    });
  } catch (networkErr: any) {
    throw new Error(`光茂 API 網路錯誤（${endpoint}）：${networkErr.message}`);
  }

  let data: any;
  try {
    data = await response.json();
  } catch {
    const text = await response.text().catch(() => "");
    throw new Error(`光茂 API 回應非 JSON（HTTP ${response.status}）：${text.slice(0, 200)}`);
  }

  // 記錄 API 回應供除錯
  if (data?.code !== 0 && data?.code !== undefined) {
    console.warn(`[Amego] ${endpoint} 回應 code=${data.code} msg=${data.msg}`, JSON.stringify(body).slice(0, 300));
  }

  return data;
}

// ─── 測試 API 連線 ───
export async function testAmegoConnection() {
  try {
    // 使用查詢公司名稱 API 測試連線（需要有效的統編）
    const { companyId } = await getAmegoConfig();
    const data = await amegoRequest("/json/ban_query", { ban: companyId });
    return { success: true, data };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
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

  // 稅額計算：
  //   - 打統編（B2B）：TaxAmount = TotalAmount - Round(TotalAmount / 1.05)
  //   - 不打統編（B2C）：SalesAmount = TotalAmount, TaxAmount = 0
  const hasTaxId = !!params.buyerIdentifier && params.buyerIdentifier !== "0000000000";
  const taxAmount = hasTaxId
    ? totalAmount - Math.round(totalAmount / 1.05)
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
    TaxType: params.taxType ?? 1,
    SalesAmount: salesAmount,
    FreeTaxSalesAmount: 0,
    ZeroTaxSalesAmount: 0,
    TaxRate: hasTaxId ? "0.05" : "0",
    TaxAmount: taxAmount,
    TotalAmount: totalAmount,
  };

  // 載具設定邏輯：
  //   1. 打統編（B2B）→ 不設載具（發票歸公司）
  //   2. 無統編 + 有 email → 自動設 CarrierType=1（會員載具），CarrierId1=email
  //   3. 無統編 + 有手機條碼 → CarrierType=3
  //   4. 捐贈碼優先於載具
  if (!hasTaxId && !params.npoban) {
    if (params.carrierType && params.carrierType !== "0") {
      // 明確指定載具（手機條碼等）
      body.CarrierType = params.carrierType;
      body.CarrierId1 = params.carrierId1 || "";
      body.CarrierId2 = params.carrierId2 || "";
    } else if (params.buyerEmail) {
      // 無統編且無指定載具 → 以 email 作為會員載具（CarrierType=1）
      body.CarrierType = "1";
      body.CarrierId1 = params.buyerEmail;
      body.CarrierId2 = params.buyerEmail;
    }
  }

  // 捐贈碼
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
  const body: any = {};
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
  const hasTaxId = !!params.buyerIdentifier && params.buyerIdentifier !== "0000000000";
  const taxAmount = hasTaxId
    ? totalAmount - Math.round(totalAmount / 1.05)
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

// ─── 判斷 API 回應是否成功 ───
export function isAmegoSuccess(result: any): boolean {
  // 光茂 API 成功時 code === 0，且有 InvoiceNumber
  return result?.code === 0 && !!result?.InvoiceNumber;
}

// ─── 判斷折讓 API 回應是否成功 ───
export function isAmegoAllowanceSuccess(result: any): boolean {
  return result?.code === 0 && !!result?.AllowanceNumber;
}

/**
 * 光茂電子發票 API 封裝模組
 * API 文件: https://invoice.amego.tw/api_doc/
 * Base URL: https://invoice-api.amego.tw
 *
 * 認證方式：application/x-www-form-urlencoded
 *   invoice: 公司統一編號（8 碼）
 *   data:    API 的 JSON 格式字串（需 url encode）
 *   time:    Unix Timestamp 10位數（不含毫秒）
 *   sign:    md5(data + time + APP Key)
 *
 * 注意：POST Header Content-Type 應為 application/x-www-form-urlencoded
 *       不可使用 Content-Type: application/json
 */
import { createHash } from "crypto";
import { getSettingByKey } from "../db";
import { assertExternalEffectAllowed } from "../_core/staging";
import { ENV } from "../_core/env";
import type { MallInvoiceIntentPayload } from "../../shared/mallV397Invoice";
import { mallInvoiceBody, merchantBan } from "./mallInvoiceSnapshot";
import type { MallAllowanceBody } from "./mallInvoiceAllowance";

const AMEGO_API_BASE = "https://invoice-api.amego.tw";
const AMEGO_TIME_CACHE_MS = 5 * 60 * 1000;

let amegoTimeOffsetMs = 0;
let amegoTimeOffsetFetchedAt = 0;

export type AmegoServerTime = {
  timestamp: number;
  text?: string;
  source: "amego" | "local";
};

/**
 * Amego only accepts a request timestamp within ±60 seconds of its server.
 * Keep a short-lived offset so every signed request shares the same official clock
 * without adding a second network request to each invoice operation.
 */
export async function getAmegoServerTime(): Promise<AmegoServerTime> {
  const localTimestamp = Math.floor(Date.now() / 1000);
  if (ENV.isStaging) return { timestamp: localTimestamp, source: "local" };

  const response = await fetch(`${AMEGO_API_BASE}/json/time`, {
    headers: { Accept: "application/json" },
  });
  if (!response.ok)
    throw new Error(`光茂伺服器時間查詢失敗（HTTP ${response.status}）`);

  const data = (await response.json()) as {
    timestamp?: unknown;
    text?: unknown;
  };
  const timestamp = Number(data.timestamp);
  if (!Number.isInteger(timestamp) || timestamp <= 0) {
    throw new Error("光茂伺服器時間回應格式不正確");
  }
  return {
    timestamp,
    text: typeof data.text === "string" ? data.text : undefined,
    source: "amego",
  };
}

async function getAmegoRequestTime(): Promise<string> {
  if (ENV.isStaging) return Math.floor(Date.now() / 1000).toString();

  const now = Date.now();
  if (now - amegoTimeOffsetFetchedAt > AMEGO_TIME_CACHE_MS) {
    try {
      const serverTime = await getAmegoServerTime();
      amegoTimeOffsetMs = serverTime.timestamp * 1000 - now;
      amegoTimeOffsetFetchedAt = now;
    } catch (error) {
      // Preserve availability for a transient read failure; the existing local clock
      // remains the safe fallback and the original API response will still surface.
      console.warn("[Amego] 伺服器時間同步失敗，改用本機時間", error);
    }
  }
  return Math.floor((now + amegoTimeOffsetMs) / 1000).toString();
}

// ─── 讀取光茂設定 ───
async function getAmegoConfig() {
  // 設定 key 對照：
  //   amego_company_ban  → 公司統一編號（8 碼）
  //   amego_api_key      → 光茂 App Key
  const [companyBan, appKey] = await Promise.all([
    getSettingByKey("amego_company_ban"),
    getSettingByKey("amego_api_key"),
  ]);
  if (!companyBan?.value || !appKey?.value) {
    throw new Error(
      "光茂發票 API 尚未設定，請至管理後台「發票設定 → API 設定」填入統一編號和 App Key"
    );
  }
  return {
    companyBan: String(companyBan.value),
    appKey: String(appKey.value),
  };
}

/**
 * 發送 Amego API 請求
 * 使用 form-urlencoded + MD5 簽名認證（官方規格）
 */
async function amegoRequest(
  endpoint: string,
  body: any,
  expectedCompanyBan?: string
) {
  assertExternalEffectAllowed("電子發票 API");
  const { companyBan, appKey } = await getAmegoConfig();
  if (expectedCompanyBan !== undefined && companyBan !== expectedCompanyBan)
    throw new Error("MALL_MERCHANT_CHANGED: 必須使用原商城發票商家，禁止切換");
  const url = `${AMEGO_API_BASE}${endpoint}`;

  // 1. 將 body 轉為 JSON 字串
  const dataString = JSON.stringify(body);

  // 2. 計算 Unix timestamp（10位數，不含毫秒），以官方時間校正時差
  const time = await getAmegoRequestTime();

  // 3. 計算 MD5 簽名：md5(data + time + APP Key)
  const signSource = dataString + time + appKey;
  const sign = createHash("md5").update(signSource, "utf8").digest("hex");

  // 4. 組成 form-urlencoded 格式
  const formData = new URLSearchParams();
  formData.append("invoice", companyBan);
  formData.append("data", dataString);
  formData.append("time", time);
  formData.append("sign", sign);

  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: formData.toString(),
    });
  } catch (networkErr: any) {
    throw new Error(`光茂 API 網路錯誤（${endpoint}）：${networkErr.message}`);
  }

  let data: any;
  try {
    data = await response.json();
  } catch {
    const text = await response.text().catch(() => "");
    throw new Error(
      `光茂 API 回應非 JSON（HTTP ${response.status}）：${text.slice(0, 200)}`
    );
  }

  // 記錄 API 回應供除錯
  if (data?.code !== 0 && data?.code !== undefined) {
    console.warn(
      `[Amego] ${endpoint} 回應 code=${data.code} msg=${data.msg}`,
      JSON.stringify(body).slice(0, 300)
    );
  }

  return data;
}

// ─── 測試 API 連線 ───
export async function testAmegoConnection() {
  try {
    const { companyBan } = await getAmegoConfig();
    // 使用查詢公司名稱 API 測試連線
    const data = await amegoRequest("/json/ban_query", [{ ban: companyBan }]);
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

export async function issueInvoice(
  params: IssueInvoiceParams,
  merchantIdentity?: string
) {
  if (/^SH-/i.test(params.orderId)) {
    const { withTransaction } = await import("../db");
    const { shipments, invoices, payments } = await import(
      "../../drizzle/schema"
    );
    const { eq, and, asc } = await import("drizzle-orm");
    const { assertShipmentCancellationOpenTx } = await import(
      "./shipmentCancellationFence"
    );
    const { object } = await import("./shipmentCancellationFence");
    const configured =
      merchantIdentity ?? (await getShipmentInvoiceMerchantIdentity());
    await withTransaction(async tx => {
      const [row] = await tx
        .select()
        .from(shipments)
        .where(eq(shipments.shipmentNo, params.orderId.slice(3)))
        .for("update");
      if (!row) throw new Error("ORIGINAL_SHIPMENT_INVOICE_PARENT_REQUIRED");
      await assertShipmentCancellationOpenTx(tx, row.id);
      const ledger = await tx
        .select()
        .from(invoices)
        .where(eq(invoices.shipmentId, row.id))
        .orderBy(asc(invoices.id))
        .for("update");
      if (
        ledger.length !== 1 ||
        ledger[0].orderId !== params.orderId ||
        ledger[0].userId !== row.userId
      )
        throw new Error("ORIGINAL_SHIPMENT_INVOICE_RESERVATION_REQUIRED");
      const invoice = ledger[0],
        response = object(invoice.amegoResponse),
        issue = object(response.piggyOriginalIssueV1);
      if (issue.state !== undefined) {
        if (issue.state !== "DISPATCHING" || !issue.merchantIdentity)
          throw new Error("ORIGINAL_SHIPMENT_INVOICE_NOT_DISPATCHABLE");
        if (merchantIdentity && merchantIdentity !== issue.merchantIdentity)
          throw new Error("ORIGINAL_SHIPMENT_MERCHANT_CHANGED");
        merchantIdentity = issue.merchantIdentity;
      } else {
        // Existing sea invoice intent is already reserved by its canonical writer.
        const { isV398SeaExpressSnapshot } = await import(
          "./seaExpressSettlement"
        );
        if (
          !isV398SeaExpressSnapshot(row.breakdownJson) ||
          invoice.invoiceNumber ||
          invoice.invoiceDate ||
          invoice.status !== "error"
        )
          throw new Error("ORIGINAL_SHIPMENT_INVOICE_INTENT_REQUIRED");
        const ps = await tx
          .select()
          .from(payments)
          .where(
            and(
              eq(payments.relatedType, "shipment"),
              eq(payments.relatedId, row.id)
            )
          )
          .orderBy(asc(payments.id))
          .for("update");
        const { assertOriginalCashPaidTx } = await import(
          "./cashFundingIntegration"
        );
        const funding = await assertOriginalCashPaidTx(tx, row, ps);
        if (funding.kind === "NONE") {
          const { hasFullOriginalShipmentPayment } = await import(
            "./shipmentCompletion"
          );
          const { readProofHistory } = await import("./paymentProofHistory");
          if (
            !hasFullOriginalShipmentPayment(
              row,
              ps,
              await readProofHistory(tx, { kind: "SHIPMENT", id: row.id })
            )
          )
            throw new Error("ORIGINAL_SHIPMENT_PAID_EVIDENCE_REQUIRED");
        }
        merchantIdentity = configured;
        await tx
          .update(invoices)
          .set({
            amegoResponse: {
              ...response,
              shipmentMerchantIdentityV1: {
                version: 1,
                merchantIdentity: configured,
              },
            },
            updatedAt: new Date(),
          })
          .where(eq(invoices.id, invoice.id));
      }
    });
  }
  const totalAmount = params.items.reduce((sum, item) => sum + item.amount, 0);

  // 稅額計算：
  //   - 打統編（B2B）：TaxAmount = TotalAmount - Round(TotalAmount / 1.05)
  //   - 不打統編（B2C）：SalesAmount = TotalAmount, TaxAmount = 0
  const hasTaxId =
    !!params.buyerIdentifier && params.buyerIdentifier !== "0000000000";
  const taxAmount = hasTaxId ? totalAmount - Math.round(totalAmount / 1.05) : 0;
  const salesAmount = totalAmount - taxAmount;

  const body: any = {
    OrderId: params.orderId,
    BuyerIdentifier: params.buyerIdentifier || "0000000000",
    BuyerName: params.buyerName || "消費者",
    BuyerEmailAddress: params.buyerEmail || "",
    MainRemark: params.mainRemark || "",
    ProductItem: params.items.map(item => ({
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
    TaxRate: hasTaxId ? "0.05" : "0.05",
    TaxAmount: taxAmount,
    TotalAmount: totalAmount,
  };

  // 載具設定邏輯：
  //   1. 打統編（B2B）→ 不設載具（發票歸公司）
  //   2. 無統編 + 有 email → 自動設 CarrierType=amego（光茂會員載具），CarrierId1=email
  //   3. 無統編 + 有手機條碼 → CarrierType=3J0002
  //   4. 捐贈碼優先於載具
  //
  // 內部代碼對應 Amego API 代碼：
  //   "0" → 不使用載具（紙本發票）
  //   "1" → 光茂會員載具（"amego"）
  //   "2" → 自然人憑證（"CQ0001"）
  //   "3" → 手機條碼（"3J0002"）
  const CARRIER_TYPE_MAP: Record<string, string> = {
    "1": "amego",
    "2": "CQ0001",
    "3": "3J0002",
  };

  if (!hasTaxId && !params.npoban) {
    const rawCarrierType = params.carrierType || "";
    const amegoCarrierType = CARRIER_TYPE_MAP[rawCarrierType] || rawCarrierType;

    if (amegoCarrierType && amegoCarrierType !== "0") {
      if (amegoCarrierType === "amego") {
        // 光茂會員載具：CarrierId1 和 CarrierId2 都填 email
        body.CarrierType = "amego";
        body.CarrierId1 = params.carrierId1 || params.buyerEmail || "";
        body.CarrierId2 = params.carrierId2 || params.buyerEmail || "";
      } else {
        // 手機條碼或自然人憑證
        body.CarrierType = amegoCarrierType;
        body.CarrierId1 = params.carrierId1 || "";
        body.CarrierId2 = params.carrierId2 || "";
      }
    } else if (params.buyerEmail) {
      // 無統編且無指定載具 → 以 email 作為光茂會員載具（CarrierType=amego）
      body.CarrierType = "amego";
      body.CarrierId1 = params.buyerEmail;
      body.CarrierId2 = params.buyerEmail;
    }
  }

  // 捐贈碼
  if (params.npoban) {
    body.NPOBAN = params.npoban;
  }

  return amegoRequest(
    "/json/f0401",
    body,
    merchantIdentity ? shipmentMerchantBan(merchantIdentity) : undefined
  );
}

// ─── 作廢發票 ───
export async function voidInvoice(invoiceNumbers: string[]) {
  return amegoRequest(
    "/json/f0501",
    invoiceNumbers.map(n => ({ CancelInvoiceNumber: n }))
  );
}

// ─── 發票狀態查詢 ───
export async function getInvoiceStatus(invoiceNumbers: string[]) {
  return amegoRequest(
    "/json/invoice_status",
    invoiceNumbers.map(n => ({ InvoiceNumber: n }))
  );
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

/** Mall only: frozen merchant and exact totals, never the legacy logistics tax calculator. */
export async function issueMallInvoiceExact(
  payload: MallInvoiceIntentPayload
): Promise<unknown> {
  return amegoRequest(
    "/json/f0401",
    mallInvoiceBody(payload),
    merchantBan(payload.merchantIdentity)
  );
}
export async function queryMallInvoiceExact(
  orderKey: string,
  merchantIdentity: string
): Promise<unknown> {
  if (!/^MALL-[1-9]\d*$/.test(orderKey))
    throw new Error("MALL_IDENTITY_INVALID");
  return amegoRequest(
    "/json/invoice_query",
    { type: "order", order_id: orderKey },
    merchantBan(merchantIdentity)
  );
}
export async function voidMallInvoiceExact(
  numbers: string[],
  merchantIdentity: string
): Promise<unknown> {
  return amegoRequest(
    "/json/f0501",
    numbers.map(CancelInvoiceNumber => ({ CancelInvoiceNumber })),
    merchantBan(merchantIdentity)
  );
}
export async function allowanceMallInvoiceExact(
  body: MallAllowanceBody,
  merchantIdentity: string
): Promise<unknown> {
  return amegoRequest("/json/g0401", [body], merchantBan(merchantIdentity));
}

// ─── 發票列表查詢 ───
export async function listAmegoInvoices(input: {
  dateSelect: 1 | 2;
  dateStart: string;
  dateEnd: string;
  limit?: number;
  page?: number;
}) {
  return amegoRequest("/json/invoice_list", {
    date_select: input.dateSelect,
    date_start: input.dateStart,
    date_end: input.dateEnd,
    limit: input.limit ?? 20,
    page: input.page ?? 1,
  });
}

// ─── 開立折讓 ───
export interface IssueAllowanceParams {
  invoiceNumber: string;
  invoiceDate: number; // YYYYMMDD 格式
  buyerIdentifier?: string;
  buyerName?: string;
  items: Array<{
    description: string;
    quantity: number;
    unitPrice: number;
    amount: number;
  }>;
}

export async function issueAllowance(params: IssueAllowanceParams) {
  const totalAmount = params.items.reduce((sum, item) => sum + item.amount, 0);
  const hasTaxId =
    !!params.buyerIdentifier && params.buyerIdentifier !== "0000000000";
  const taxAmount = hasTaxId ? totalAmount - Math.round(totalAmount / 1.05) : 0;

  // 折讓 API 接受陣列格式
  return amegoRequest("/json/g0401", [
    {
      OriginalInvoiceDate: params.invoiceDate,
      OriginalInvoiceNumber: params.invoiceNumber,
      BuyerIdentifier: params.buyerIdentifier || "0000000000",
      BuyerName: params.buyerName || "消費者",
      AllowanceType: 2, // 2: 一般折讓
      ProductItem: params.items.map(item => ({
        OriginalDescription: item.description,
        Quantity: item.quantity,
        UnitPrice: item.unitPrice,
        Amount: item.amount,
        Tax: hasTaxId ? Math.round(item.amount - item.amount / 1.05) : 0,
        TaxType: 1,
      })),
      TaxType: 1,
      TaxAmount: taxAmount,
      TotalAmount: totalAmount,
    },
  ]);
}

// ─── 作廢折讓 ───
export async function voidAllowance(allowanceNumbers: string[]) {
  return amegoRequest(
    "/json/g0501",
    allowanceNumbers.map(n => ({ CancelAllowanceNumber: n }))
  );
}

// ─── 手機條碼查詢 ───
export async function queryBarcode(barcode: string) {
  return amegoRequest("/json/barcode", { barcode });
}

// ─── 公司名稱查詢 ───
export async function queryCompanyName(ban: string) {
  return amegoRequest("/json/ban_query", [{ ban }]);
}

// ─── 判斷 API 回應是否成功 ───
// f0401 成功時：code === 0，且有 invoice_number 欄位
export function isAmegoSuccess(result: any): boolean {
  return result?.code === 0 && !!result?.invoice_number;
}

// ─── 判斷折讓 API 回應是否成功 ───
// g0401 成功時：code === 0，且 data 陣列第一筆有 allowance_number
export function isAmegoAllowanceSuccess(result: any): boolean {
  if (result?.code !== 0) return false;
  // 折讓回應可能是 data 陣列或直接物件
  if (Array.isArray(result?.data) && result.data[0]?.allowance_number)
    return true;
  if (result?.data?.allowance_number) return true;
  // 舊版回應格式
  if (result?.AllowanceNumber) return true;
  return false;
}

// ─── 從折讓回應中取得折讓號碼 ───
export function getAllowanceNumber(result: any): string | null {
  if (Array.isArray(result?.data) && result.data[0]?.allowance_number)
    return result.data[0].allowance_number;
  if (result?.data?.allowance_number) return result.data.allowance_number;
  if (result?.AllowanceNumber) return result.AllowanceNumber;
  return null;
}

/** Logistics identity is deliberately separate from Mall orders/intents. Never persist keys. */
export function shipmentMerchantBan(identity: string): string {
  const match = /^AMEGO:(\d{8}):shipment-v1$/.exec(identity);
  if (!match) throw new Error("ORIGINAL_SHIPMENT_MERCHANT_IDENTITY_REQUIRED");
  return match[1];
}
export async function getShipmentInvoiceMerchantIdentity(): Promise<string> {
  const setting = await getSettingByKey("amego_company_ban");
  const ban = String(setting?.value ?? "");
  if (!/^\d{8}$/.test(ban))
    throw new Error("ORIGINAL_SHIPMENT_MERCHANT_IDENTITY_REQUIRED");
  return `AMEGO:${ban}:shipment-v1`;
}
export function queryShipmentInvoiceExact(
  orderId: string,
  merchantIdentity: string
): Promise<unknown> {
  return amegoRequest(
    "/json/invoice_query",
    { type: "order", order_id: orderId },
    shipmentMerchantBan(merchantIdentity)
  );
}
export function voidShipmentInvoiceExact(
  invoiceNumber: string,
  merchantIdentity: string,
  reason: string
): Promise<unknown> {
  return amegoRequest(
    "/json/f0501",
    [
      {
        CancelInvoiceNumber: invoiceNumber,
        CancelReason: Array.from(reason).slice(0, 20).join(""),
      },
    ],
    shipmentMerchantBan(merchantIdentity)
  );
}

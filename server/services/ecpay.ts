/**
 * 綠界 ECPay 金流 API 封裝模組
 * API 文件: https://developers.ecpay.com.tw/
 * 支援: 信用卡、ATM 虛擬帳號、超商代碼
 */
import crypto from "crypto";
import { getSettingByKey } from "../db";
import { assertExternalEffectAllowed } from "../_core/staging";

// ─── 設定 ───
async function getEcpayConfig() {
  const merchantId = await getSettingByKey("ecpay_merchant_id");
  const hashKey = await getSettingByKey("ecpay_hash_key");
  const hashIv = await getSettingByKey("ecpay_hash_iv");
  // ecpay_mode 儲存 "production" 或 "test"（與管理後台 AdminEcpaySettings 一致）
  const ecpayMode = await getSettingByKey("ecpay_mode");

  if (!merchantId || !hashKey || !hashIv) {
    throw new Error("綠界金流 API 尚未設定，請至管理後台「金流設定」填入 MerchantID/HashKey/HashIV");
  }

  // 預設為測試模式，只有明確設定為 "production" 才使用正式環境
  const isTestMode = ecpayMode?.value !== "production";

  return {
    merchantId: merchantId.value,
    hashKey: hashKey.value,
    hashIv: hashIv.value,
    isTestMode,
    baseUrl: isTestMode
      ? "https://payment-stage.ecpay.com.tw"
      : "https://payment.ecpay.com.tw",
  };
}

// ─── CheckMacValue 產生 ───
export function generateCheckMacValue(params: Record<string, string>, hashKey: string, hashIv: string): string {
  // 1. 依照參數名稱排序
  const sorted = Object.keys(params)
    .sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()))
    .map((key) => `${key}=${params[key]}`)
    .join("&");

  // 2. 前後加上 HashKey 和 HashIV
  const raw = `HashKey=${hashKey}&${sorted}&HashIV=${hashIv}`;

  // 3. URL encode 並轉小寫
  const encoded = encodeURIComponent(raw)
    .toLowerCase()
    .replace(/%2d/g, "-")
    .replace(/%5f/g, "_")
    .replace(/%2e/g, ".")
    .replace(/%21/g, "!")
    .replace(/%2a/g, "*")
    .replace(/%28/g, "(")
    .replace(/%29/g, ")")
    .replace(/%20/g, "+");

  // 4. SHA256 雜湊並轉大寫
  return crypto.createHash("sha256").update(encoded).digest("hex").toUpperCase();
}

// ─── 驗證綠界回傳的 CheckMacValue ───
export function verifyCheckMacValue(params: Record<string, string>, hashKey: string, hashIv: string): boolean {
  const receivedMac = params.CheckMacValue;
  const filteredParams = { ...params };
  delete filteredParams.CheckMacValue;

  const calculatedMac = generateCheckMacValue(filteredParams, hashKey, hashIv);
  return receivedMac === calculatedMac;
}

// ─── 建立付款訂單 ───
export interface CreatePaymentParams {
  merchantTradeNo: string;
  totalAmount: number;
  tradeDesc: string;
  itemName: string;
  returnUrl: string;
  clientBackUrl?: string;
  paymentInfoUrl?: string;
  choosePayment: "Credit" | "ATM" | "CVS" | "BARCODE" | "ALL";
  expireDate?: number; // ATM/CVS 繳費期限（天）
  orderResultUrl?: string;
}

export async function createPaymentOrder(params: CreatePaymentParams) {
  assertExternalEffectAllowed("綠界付款訂單建立");
  const config = await getEcpayConfig();
  const now = new Date();
  const merchantTradeDate = `${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, "0")}/${String(now.getDate()).padStart(2, "0")} ${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}:${String(now.getSeconds()).padStart(2, "0")}`;

  const tradeParams: Record<string, string> = {
    MerchantID: config.merchantId,
    MerchantTradeNo: params.merchantTradeNo,
    MerchantTradeDate: merchantTradeDate,
    PaymentType: "aio",
    TotalAmount: String(Math.round(params.totalAmount)),
    TradeDesc: params.tradeDesc,
    ItemName: params.itemName,
    ReturnURL: params.returnUrl,
    ChoosePayment: params.choosePayment,
    NeedExtraPaidInfo: "Y",
    EncryptType: "1",
  };

  if (params.clientBackUrl) tradeParams.ClientBackURL = params.clientBackUrl;
  if (params.orderResultUrl) tradeParams.OrderResultURL = params.orderResultUrl;
  if (params.paymentInfoUrl) tradeParams.PaymentInfoURL = params.paymentInfoUrl;
  if (params.expireDate) tradeParams.ExpireDate = String(params.expireDate);

  // 產生 CheckMacValue
  tradeParams.CheckMacValue = generateCheckMacValue(tradeParams, config.hashKey, config.hashIv);

  const actionUrl = `${config.baseUrl}/Cashier/AioCheckOut/V5`;

  // 產生 HTML form 供前端直接 submit（POST 跳轉至綠界付款頁面）
  const inputFields = Object.entries(tradeParams)
    .map(([k, v]) => `<input type="hidden" name="${k}" value="${v}">`)
    .join("");
  const formHtml = `<form id="ecpay-form" method="POST" action="${actionUrl}">${inputFields}</form>`;

  return {
    actionUrl,
    params: tradeParams,
    formHtml,
  };
}

// ─── 查詢交易 ───
export async function queryTrade(merchantTradeNo: string) {
  assertExternalEffectAllowed("綠界付款查詢");
  const config = await getEcpayConfig();

  const params: Record<string, string> = {
    MerchantID: config.merchantId,
    MerchantTradeNo: merchantTradeNo,
    TimeStamp: String(Math.floor(Date.now() / 1000)),
  };

  params.CheckMacValue = generateCheckMacValue(params, config.hashKey, config.hashIv);

  const response = await fetch(`${config.baseUrl}/Cashier/QueryTradeInfo/V5`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(params).toString(),
  });

  return response.text();
}

// ─── 信用卡退款 ───
export type EcpayRefundResult = { outcome: "SUCCESS" | "FAILED" | "UNKNOWN"; responseHash: string | null };
/** DoAction RtnCode=1 is API action acceptance, not proof the bank/cardholder settled.
 * Malformed, HTTP failure, mismatched identities and transport timeout are UNKNOWN.
 * ReturnURL's 1|OK acknowledgement is NOT a refund success response. */
export function classifyEcpayRefundResponse(raw: string, httpOK: boolean, expected: { merchantId: string; merchantTradeNo: string; tradeNo: string }): EcpayRefundResult {
  const responseHash = crypto.createHash("sha256").update(raw).digest("hex");
  const unknown = { outcome: "UNKNOWN" as const, responseHash };
  if (!httpOK || raw.length > 65536) return unknown;
  let body: Record<string, unknown>;
  try {
    if (raw.trim().startsWith("{")) {
      const value: unknown = JSON.parse(raw);
      if (!value || typeof value !== "object" || Array.isArray(value)) return unknown;
      body = value as Record<string, unknown>;
    } else {
      const params = new URLSearchParams(raw);
      if (["MerchantID", "MerchantTradeNo", "TradeNo", "RtnCode"].some(key => params.getAll(key).length !== 1)) return unknown;
      body = Object.fromEntries(params);
    }
    if (body.MerchantID !== expected.merchantId || body.MerchantTradeNo !== expected.merchantTradeNo || body.TradeNo !== expected.tradeNo || !/^\d+$/.test(String(body.RtnCode))) return unknown;
    return { outcome: String(body.RtnCode) === "1" ? "SUCCESS" : "FAILED", responseHash };
  } catch { return unknown; }
}
export async function creditCardRefund(merchantTradeNo: string, tradeNo: string, totalAmount: number) {
  if (!Number.isSafeInteger(totalAmount) || totalAmount <= 0) throw new Error("REFUND_EXACT_WHOLE_TWD_REQUIRED");
  assertExternalEffectAllowed("綠界退款");
  const config = await getEcpayConfig();

  const params: Record<string, string> = {
    MerchantID: config.merchantId,
    MerchantTradeNo: merchantTradeNo,
    TradeNo: tradeNo,
    Action: "R",
    TotalAmount: String(totalAmount),
  };

  params.CheckMacValue = generateCheckMacValue(params, config.hashKey, config.hashIv);

  const response = await fetch(`${config.baseUrl}/CreditDetail/DoAction`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(params).toString(),
  });

  return classifyEcpayRefundResponse(await response.text(), response.ok, { merchantId: config.merchantId, merchantTradeNo, tradeNo });
}

// ─── 驗證回調 ───
export async function verifyCallback(body: Record<string, string>) {
  const config = await getEcpayConfig();
  return verifyCheckMacValue(body, config.hashKey, config.hashIv);
}

// ─── 取得設定（供 router 使用）───
export { getEcpayConfig };

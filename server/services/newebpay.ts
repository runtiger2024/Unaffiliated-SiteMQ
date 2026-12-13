/**
 * 藍新金流（NewebPay）MPG 幕前支付服務
 * 文件版本：V3.0 - 修復付款跳轉問題
 * 支援：信用卡一次付清（CREDIT）、ATM 轉帳（VACC）、超商代碼（CVS）
 *
 * 修復項目：
 * 1. toQueryString 移除不必要的排序，藍新規格不要求 key 排序
 * 2. CreateNewebpayOrderOptions 新增獨立 notifyUrl 參數，不再從 returnUrl 推導
 * 3. createNewebpayOrder 包裝函式直接接受 returnUrl + notifyUrl，避免字串替換邏輯
 * 4. HashKey/HashIV 長度驗證，確保 AES-256-CBC 金鑰正確
 */
import crypto from "crypto";
import { getSettingByKey } from "../db";
import { assertExternalEffectAllowed } from "../_core/staging";

// ─── 藍新金流 API 端點 ───
const NEWEBPAY_GATEWAY = {
  test: "https://ccore.newebpay.com/MPG/mpg_gateway",
  production: "https://core.newebpay.com/MPG/mpg_gateway",
};

// ─── 取得藍新金流設定 ───
export async function getNewebpayConfig() {
  const [merchantIdRow, hashKeyRow, hashIVRow, modeRow] = await Promise.all([
    getSettingByKey("newebpay_merchant_id"),
    getSettingByKey("newebpay_hash_key"),
    getSettingByKey("newebpay_hash_iv"),
    getSettingByKey("newebpay_mode"),
  ]);

  const mode = (String(modeRow?.value || "test")) as "test" | "production";

  return {
    merchantId: String(merchantIdRow?.value || ""),
    hashKey: String(hashKeyRow?.value || ""),
    hashIV: String(hashIVRow?.value || ""),
    mode,
    gatewayUrl: mode === "production" ? NEWEBPAY_GATEWAY.production : NEWEBPAY_GATEWAY.test,
  };
}

// ─── AES-256-CBC 加密（TradeInfo）───
// 藍新規格：HashKey 為 32 bytes，HashIV 為 16 bytes
export function encryptAES(data: string, hashKey: string, hashIV: string): string {
  // 確保 key 和 IV 長度正確（AES-256 需要 32 bytes key，16 bytes IV）
  const keyBuf = Buffer.alloc(32);
  const ivBuf = Buffer.alloc(16);
  Buffer.from(hashKey, "utf8").copy(keyBuf);
  Buffer.from(hashIV, "utf8").copy(ivBuf);

  const cipher = crypto.createCipheriv("aes-256-cbc", keyBuf, ivBuf);
  let encrypted = cipher.update(data, "utf8", "hex");
  encrypted += cipher.final("hex");
  return encrypted;
}

// ─── AES-256-CBC 解密（回調 TradeInfo）───
export function decryptAES(encryptedData: string, hashKey: string, hashIV: string): string {
  const keyBuf = Buffer.alloc(32);
  const ivBuf = Buffer.alloc(16);
  Buffer.from(hashKey, "utf8").copy(keyBuf);
  Buffer.from(hashIV, "utf8").copy(ivBuf);

  if (!/^[a-fA-F0-9]+$/.test(encryptedData) || encryptedData.length % 32 !== 0) {
    throw new Error("NEWEBPAY_CIPHER_INVALID");
  }
  const decipher = crypto.createDecipheriv("aes-256-cbc", keyBuf, ivBuf);
  // Provider callbacks may use its legacy 32-byte padding. Validate every tail
  // byte explicitly; disabling Node's 16-byte unpadding must not disable checks.
  decipher.setAutoPadding(false);
  const padded = Buffer.concat([decipher.update(Buffer.from(encryptedData, "hex")), decipher.final()]);
  const padding = padded[padded.length - 1];
  if (!padding || padding > 32 || padding > padded.length ||
      !padded.subarray(-padding).every(value => value === padding)) {
    throw new Error("NEWEBPAY_PADDING_INVALID");
  }
  return new TextDecoder("utf-8", { fatal: true }).decode(padded.subarray(0, -padding));
}

// ─── SHA256 產生 TradeSha ───
export function buildTradeSha(tradeInfo: string, hashKey: string, hashIV: string): string {
  const raw = `HashKey=${hashKey}&${tradeInfo}&HashIV=${hashIV}`;
  return crypto.createHash("sha256").update(raw).digest("hex").toUpperCase();
}

// ─── 驗證回調 TradeSha ───
export function verifyTradeSha(tradeInfo: string, tradeSha: string, hashKey: string, hashIV: string): boolean {
  const expected = buildTradeSha(tradeInfo, hashKey, hashIV);
  try {
    return crypto.timingSafeEqual(
      Buffer.from(expected),
      Buffer.from(tradeSha.toUpperCase())
    );
  } catch {
    return false;
  }
}

// NDNF 4.1.1: http form encoding precedes AES and SHA. Never concatenate raw
// values: an ampersand, plus sign or URL query must remain inside its own field.
function toQueryString(params: Record<string, string | number>): string {
  return new URLSearchParams(Object.entries(params).map(([key, value]) => [key, String(value)])).toString();
}

// ─── 付款方式參數 ───
export type NewebpayPaymentType = "CREDIT" | "VACC" | "CVS";

// ─── 建立藍新付款表單 HTML ───
export interface CreateNewebpayOrderOptions {
  merchantOrderNo: string;
  amt: number;
  itemDesc: string;
  email: string;
  paymentType: NewebpayPaymentType;
  returnUrl: string;    // 前端付款結果頁（POST redirect，藍新 ReturnURL）
  notifyUrl: string;    // 後端付款通知（POST callback，藍新 NotifyURL）
  clientBackUrl?: string; // 返回商店按鈕
}

export async function createNewebpayFormHtml(options: CreateNewebpayOrderOptions): Promise<{
  formHtml: string;
  gatewayUrl: string;
  merchantOrderNo: string;
  params: Record<string, string>;
}> {
  assertExternalEffectAllowed("藍新付款訂單建立");
  const config = await getNewebpayConfig();

  if (!config.merchantId || !config.hashKey || !config.hashIV) {
    throw new Error("藍新金流尚未設定，請至管理後台「系統設定 → 金流 API 設定」完成設定");
  }

  // 付款方式參數（只傳入啟用的付款方式，值為 1；藍新規格不應傳入值為 0 的欄位）
  const paymentParams: Record<string, number> = {};
  paymentParams[options.paymentType] = 1;

  // 交易資訊（TradeInfo 原始資料）
  // 注意：藍新規格要求特定欄位順序，不可隨意排序
  // 藍新規格：Amt 必須為正整數，小數會導致 TradeSha 驗證失敗（MPG03009）
  const amt = Math.round(options.amt);
  if (amt < 1) {
    throw new Error(`藍新金流 Amt 必須為正整數，收到：${options.amt}`);
  }

  const tradeInfoParams: Record<string, string | number> = {
    MerchantID: config.merchantId,
    RespondType: "JSON",
    TimeStamp: Math.floor(Date.now() / 1000).toString(),
    Version: "2.0",
    MerchantOrderNo: options.merchantOrderNo,
    Amt: amt,
    ItemDesc: options.itemDesc.substring(0, 50),
    Email: options.email,
    ReturnURL: options.returnUrl,
    NotifyURL: options.notifyUrl,
    ...paymentParams,
  };

  if (options.clientBackUrl) {
    tradeInfoParams.ClientBackURL = options.clientBackUrl;
  }

  // 超商代碼有效期限（3 天後，格式 YYYYMMDD）
  if (options.paymentType === "CVS") {
    const expDate = new Date();
    expDate.setDate(expDate.getDate() + 3);
    const pad = (n: number) => String(n).padStart(2, "0");
    tradeInfoParams.ExpireDate = `${expDate.getFullYear()}${pad(expDate.getMonth() + 1)}${pad(expDate.getDate())}`;
  }

  // ATM 繳費期限（3 天）
  if (options.paymentType === "VACC") {
    tradeInfoParams.ExpireDate = (() => {
      const d = new Date();
      d.setDate(d.getDate() + 3);
      const pad = (n: number) => String(n).padStart(2, "0");
      return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
    })();
  }

  const tradeInfoStr = toQueryString(tradeInfoParams as Record<string, string | number>);
  const tradeInfo = encryptAES(tradeInfoStr, config.hashKey, config.hashIV);
  const tradeSha = buildTradeSha(tradeInfo, config.hashKey, config.hashIV);

  // Transaction plaintext, signature and merchant material must never enter logs.

  // 建立 HTML Form（藍新要求以 POST 方式提交至 gateway）
  // 使用唯一 ID 避免多次呼叫衝突
  const formId = `newebpay_form_${options.merchantOrderNo}_${Date.now()}`;
  const formHtml = `<form id="${formId}" method="POST" action="${config.gatewayUrl}" style="display:none">
  <input type="hidden" name="MerchantID" value="${config.merchantId}" />
  <input type="hidden" name="TradeInfo" value="${tradeInfo}" />
  <input type="hidden" name="TradeSha" value="${tradeSha}" />
  <input type="hidden" name="Version" value="2.0" />
</form>
<script>
(function() {
  var form = document.getElementById("${formId}");
  if (form) {
    document.body.appendChild(form);
    form.submit();
  }
})();
</script>`;

  return {
    formHtml,
    gatewayUrl: config.gatewayUrl,
    merchantOrderNo: options.merchantOrderNo,
    params: {
      MerchantID: config.merchantId,
      TradeInfo: tradeInfo,
      TradeSha: tradeSha,
      Version: "2.0",
    },
  };
}

// ─── 解析藍新回調資料 ───
export async function parseNewebpayCallback(body: Record<string, string>): Promise<{
  isValid: boolean;
  status: string;
  merchantOrderNo: string;
  tradeNo: string;
  amt: number;
  paymentType: string;
  payTime: string;
  bankCode?: string;
  vAccount?: string;
  cvsPaymentNo?: string;
  cvsExpireDate?: string;
  raw: any;
  validationError?: "signature" | "decode" | "payload";
}> {
  const config = await getNewebpayConfig();

  const invalid = (validationError: "signature" | "decode" | "payload") => ({
    isValid: false,
    status: typeof body?.Status === "string" && /^[A-Z0-9_]{1,32}$/.test(body.Status) ? body.Status : "FAIL",
    merchantOrderNo: "", tradeNo: "", amt: 0, paymentType: "", payTime: "",
    raw: {}, validationError,
  });
  const { Status, MerchantID, TradeInfo, TradeSha } = body ?? {};
  // Do not decrypt or return transaction identity from unauthenticated input.
  if (typeof TradeInfo !== "string" || typeof TradeSha !== "string" ||
      !/^[a-fA-F0-9]{64}$/.test(TradeSha) ||
      !verifyTradeSha(TradeInfo, TradeSha, config.hashKey, config.hashIV)) {
    return invalid("signature");
  }
  let tradeData: any;
  try {
    tradeData = JSON.parse(decryptAES(TradeInfo, config.hashKey, config.hashIV));
  } catch {
    return invalid("decode");
  }
  const record = (value: unknown): value is Record<string, any> =>
    !!value && typeof value === "object" && !Array.isArray(value);
  if (!record(tradeData)) return invalid("payload");
  const result = "Result" in tradeData ? tradeData.Result : tradeData;
  if (!record(result) || typeof Status !== "string" ||
      !/^[A-Z0-9_]{1,32}$/.test(Status) || tradeData.Status !== Status ||
      MerchantID !== config.merchantId ||
      (tradeData.MerchantID !== undefined && tradeData.MerchantID !== config.merchantId) ||
      (result.MerchantID !== undefined && result.MerchantID !== config.merchantId) ||
      typeof result.MerchantOrderNo !== "string" ||
      !/^[A-Za-z0-9_]{1,30}$/.test(result.MerchantOrderNo)) return invalid("payload");
  const amtText = String(result.Amt ?? "");
  const amt = Number(amtText);
  if (!/^[0-9]+$/.test(amtText) || !Number.isSafeInteger(amt) || amt < 1 ||
      (Status === "SUCCESS" && (typeof result.TradeNo !== "string" || !result.TradeNo))) {
    return invalid("payload");
  }
  return {
    isValid: true, status: Status, merchantOrderNo: result.MerchantOrderNo,
    tradeNo: typeof result.TradeNo === "string" ? result.TradeNo : "", amt,
    paymentType: typeof result.PaymentType === "string" ? result.PaymentType : "",
    payTime: typeof result.PayTime === "string" ? result.PayTime : "",
    bankCode: result.BankCode,
    vAccount: result.CodeNo || result.Account,
    cvsPaymentNo: result.CodeNo,
    cvsExpireDate: result.ExpireDate,
    raw: tradeData,
  };
}

// ─── createNewebpayOrder：給 shipments.ts 和 payment.ts 使用的包裝函式 ───
// 注意：returnUrl = 藍新 ReturnURL（前端重導），notifyUrl = 藍新 NotifyURL（後端通知）
export interface CreateNewebpayOrderParams {
  merchantOrderNo: string;
  amt: number;
  itemDesc: string;
  paymentType: NewebpayPaymentType;
  returnUrl: string;    // 藍新 ReturnURL（前端付款結果頁）
  notifyUrl: string;    // 藍新 NotifyURL（後端付款通知）
  clientBackUrl?: string;
  email?: string;
}

export async function createNewebpayOrder(options: CreateNewebpayOrderParams): Promise<{
  formHtml: string;
  gatewayUrl: string;
  merchantOrderNo: string;
}> {
  return createNewebpayFormHtml({
    merchantOrderNo: options.merchantOrderNo,
    amt: options.amt,
    itemDesc: options.itemDesc,
    email: options.email || "",
    paymentType: options.paymentType,
    returnUrl: options.returnUrl,
    notifyUrl: options.notifyUrl,
    clientBackUrl: options.clientBackUrl,
  });
}

// Never called by checkout, callbacks, shipment cancellation or process startup.
async function originalNewebpayRefundProvider() {
  const { createNewebpayRefundProvider } = await import("./newebpayRefund");
  return createNewebpayRefundProvider(await getNewebpayConfig(), { async post(url, params) {
    const r = await fetch(url, { method: "POST", redirect: "error", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(params).toString(), signal: AbortSignal.timeout(15000) });
    return { ok: r.ok, raw: await r.text() };
  } });
}
export async function queryOriginalNewebpayCredit(identity: import("./newebpayRefund").NewebpayRefundIdentity) {
  assertExternalEffectAllowed("藍新原信用卡退款查證");
  return (await originalNewebpayRefundProvider()).query(identity);
}
export async function refundOriginalNewebpayCredit(identity: import("./newebpayRefund").NewebpayRefundIdentity, amountMoneyCents: number, metadata: import("./newebpayRefund").NewebpayRefundMetadata) {
  assertExternalEffectAllowed("藍新原信用卡退授權或退款");
  return (await originalNewebpayRefundProvider()).dispatch(identity, amountMoneyCents, metadata);
}

/** Read-only original CREDIT query, including orders with no local TradeNo. */
export async function queryOriginalNewebpayPayment(identity: import('./newebpayPaymentQuery').NewebpayPaymentIdentity) {
  assertExternalEffectAllowed('藍新原付款查核');
  const { createNewebpayPaymentQueryProvider } = await import('./newebpayPaymentQuery');
  return createNewebpayPaymentQueryProvider(await getNewebpayConfig(), { async post(url, params) {
    const response = await fetch(url, { method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(params).toString(), signal: AbortSignal.timeout(15000) });
    return { ok: response.ok, raw: await response.text() };
  } }).query(identity);
}

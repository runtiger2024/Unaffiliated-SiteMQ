/**
 * 藍新金流（NewebPay）MPG 幕前支付服務
 * 文件版本：V2.0
 * 支援：信用卡一次付清（CREDIT）、ATM 轉帳（VACC）、超商代碼（CVS）
 */
import crypto from "crypto";
import { getSettingByKey } from "../db";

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
export function encryptAES(data: string, hashKey: string, hashIV: string): string {
  const cipher = crypto.createCipheriv(
    "aes-256-cbc",
    Buffer.from(hashKey),
    Buffer.from(hashIV)
  );
  let encrypted = cipher.update(data, "utf8", "hex");
  encrypted += cipher.final("hex");
  return encrypted;
}

// ─── AES-256-CBC 解密（回調 TradeInfo）───
export function decryptAES(encryptedData: string, hashKey: string, hashIV: string): string {
  const decipher = crypto.createDecipheriv(
    "aes-256-cbc",
    Buffer.from(hashKey),
    Buffer.from(hashIV)
  );
  decipher.setAutoPadding(false);
  let decrypted = decipher.update(encryptedData, "hex", "utf8");
  decrypted += decipher.final("utf8");
  // 移除 PKCS#7 padding 後的空白字元
  return decrypted.replace(/[\x00-\x1F]+$/, "").trim();
}

// ─── SHA256 產生 TradeSha ───
export function buildTradeSha(tradeInfo: string, hashKey: string, hashIV: string): string {
  const raw = `HashKey=${hashKey}&${tradeInfo}&HashIV=${hashIV}`;
  return crypto.createHash("sha256").update(raw).digest("hex").toUpperCase();
}

// ─── 驗證回調 TradeSha ───
export function verifyTradeSha(tradeInfo: string, tradeSha: string, hashKey: string, hashIV: string): boolean {
  const expected = buildTradeSha(tradeInfo, hashKey, hashIV);
  return crypto.timingSafeEqual(
    Buffer.from(expected),
    Buffer.from(tradeSha.toUpperCase())
  );
}

// ─── 將物件轉換為 URL query string（依 key 排序）───
function toQueryString(params: Record<string, string | number>): string {
  return Object.keys(params)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join("&");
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
  returnUrl: string;   // 前端付款結果頁（GET redirect）
  notifyUrl: string;   // 後端付款通知（POST callback）
  clientBackUrl?: string; // 返回商店按鈕
}

export async function createNewebpayFormHtml(options: CreateNewebpayOrderOptions): Promise<{
  formHtml: string;
  gatewayUrl: string;
  merchantOrderNo: string;
}> {
  const config = await getNewebpayConfig();

  if (!config.merchantId || !config.hashKey || !config.hashIV) {
    throw new Error("藍新金流尚未設定，請至管理後台完成設定");
  }

  // 付款方式參數
  const paymentParams: Record<string, number> = {
    CREDIT: 0,
    VACC: 0,
    CVS: 0,
  };
  paymentParams[options.paymentType] = 1;

  // 交易資訊（TradeInfo 原始資料）
  const tradeInfoParams: Record<string, string | number> = {
    MerchantID: config.merchantId,
    RespondType: "JSON",
    TimeStamp: Math.floor(Date.now() / 1000).toString(),
    Version: "2.0",
    MerchantOrderNo: options.merchantOrderNo,
    Amt: options.amt,
    ItemDesc: options.itemDesc.substring(0, 50),
    Email: options.email,
    ReturnURL: options.returnUrl,
    NotifyURL: options.notifyUrl,
    ...paymentParams,
  };

  if (options.clientBackUrl) {
    tradeInfoParams.ClientBackURL = options.clientBackUrl;
  }

  // 超商代碼有效期限（3 天後）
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

  // 建立 HTML Form（藍新要求以 POST 方式提交）
  const formHtml = `
<form id="newebpay_form_${options.merchantOrderNo}" method="POST" action="${config.gatewayUrl}">
  <input type="hidden" name="MerchantID" value="${config.merchantId}" />
  <input type="hidden" name="TradeInfo" value="${tradeInfo}" />
  <input type="hidden" name="TradeSha" value="${tradeSha}" />
  <input type="hidden" name="Version" value="2.0" />
</form>
<script>document.getElementById("newebpay_form_${options.merchantOrderNo}").submit();</script>
`;

  return {
    formHtml,
    gatewayUrl: config.gatewayUrl,
    merchantOrderNo: options.merchantOrderNo,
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
}> {
  const config = await getNewebpayConfig();

  const { Status, MerchantID, TradeInfo, TradeSha } = body;

  // 驗證 TradeSha
  const isValid = verifyTradeSha(TradeInfo, TradeSha, config.hashKey, config.hashIV);

  if (!isValid) {
    return {
      isValid: false,
      status: "FAIL",
      merchantOrderNo: "",
      tradeNo: "",
      amt: 0,
      paymentType: "",
      payTime: "",
      raw: body,
    };
  }

  // 解密 TradeInfo
  let tradeData: any = {};
  try {
    const decrypted = decryptAES(TradeInfo, config.hashKey, config.hashIV);
    tradeData = JSON.parse(decrypted);
  } catch (e) {
    console.error("[NewebPay] 解密 TradeInfo 失敗:", e);
  }

  const result = tradeData.Result || tradeData;

  return {
    isValid: true,
    status: Status,
    merchantOrderNo: result.MerchantOrderNo || "",
    tradeNo: result.TradeNo || "",
    amt: parseInt(result.Amt || "0", 10),
    paymentType: result.PaymentType || "",
    payTime: result.PayTime || "",
    bankCode: result.BankCode,
    vAccount: result.CodeNo || result.Account,
    cvsPaymentNo: result.CodeNo,
    cvsExpireDate: result.ExpireDate,
    raw: tradeData,
  };
}

// ─── createNewebpayOrder：給 shipments.ts 使用的包裝函式 ───
export interface CreateNewebpayOrderParams {
  merchantOrderNo: string;
  amt: number;
  itemDesc: string;
  paymentType: NewebpayPaymentType;
  returnUrl: string;
  clientBackUrl?: string;
  email?: string;
}

export async function createNewebpayOrder(options: CreateNewebpayOrderParams): Promise<{
  formHtml: string;
  gatewayUrl: string;
  merchantOrderNo: string;
}> {
  const config = await getNewebpayConfig();
  const notifyUrl = options.returnUrl.replace("/api/newebpay/callback", "/api/newebpay/notify")
    .replace("/api/newebpay/return", "/api/newebpay/notify");

  return createNewebpayFormHtml({
    merchantOrderNo: options.merchantOrderNo,
    amt: options.amt,
    itemDesc: options.itemDesc,
    email: options.email || "",
    paymentType: options.paymentType,
    returnUrl: options.returnUrl,
    notifyUrl,
    clientBackUrl: options.clientBackUrl,
  });
}

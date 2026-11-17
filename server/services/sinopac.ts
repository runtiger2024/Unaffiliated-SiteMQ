/**
 * 永豐銀行豐收款（QPay）服務模組
 * API 文件：https://sandbox.sinopac.com/DSF.Portal/
 * 加密範例：https://sandbox.sinopac.com/QPay.ApiClient/Calc/Encrypt
 *
 * 加密流程：
 * 1. 取得 Nonce（POST /Nonce）
 // 2. HashID = XOR(A1,A2) + XOR(B1,B2)，轉大寫，作為 AES-256-CBC 金鑰（32 bytes UTF-8） * 3. IV = SHA256(Nonce) 的最後 16 個字元
 * 4. Sign = SHA256(第一層欄位升序排序 + Nonce + HashID)，轉大寫
 * 5. Message = AES-256-CBC 加密(JSON 訊息, HashID, IV)，輸出 HEX 大寫十六進位
 */
import crypto from "crypto";
import { getSettingByKey } from "../db";
import { assertExternalEffectAllowed } from "../_core/staging";

// ─── API 端點 ───
// 官方文件確認（developer.sinopac.com）：
//   主要測試環境：https://sandbox.sinopac.com/QPay.WebAPI/api/
//   備援測試環境：https://apisbx.sinopac.com/funBIZ/QPay.WebAPI/api/
//   正式環境：    https://api.sinopac.com/funBIZ/QPay.WebAPI/api/
// curl 驗證：sandbox.sinopac.com/QPay.WebAPI/api/Nonce → 200 ✅
const SINOPAC_API = {
  test: "https://sandbox.sinopac.com/QPay.WebAPI/api",
  production: "https://api.sinopac.com/funBIZ/QPay.WebAPI/api",
};

// ─── 取得豐收款設定 ───
export async function getSinopacConfig() {
  const [shopNoRow, a1Row, a2Row, b1Row, b2Row, xkeyRow, modeRow] = await Promise.all([
    getSettingByKey("sinopac_merchant_id"),  // 前端 AdminSettings 使用 sinopac_merchant_id
    getSettingByKey("sinopac_a1"),
    getSettingByKey("sinopac_a2"),
    getSettingByKey("sinopac_b1"),
    getSettingByKey("sinopac_b2"),
    getSettingByKey("sinopac_x_key"),         // 前端 AdminSettings 使用 sinopac_x_key
    getSettingByKey("sinopac_mode"),
  ]);

  const mode = (String(modeRow?.value || "test")) as "test" | "production";

  return {
    shopNo: String(shopNoRow?.value || ""),
    a1: String(a1Row?.value || ""),
    a2: String(a2Row?.value || ""),
    b1: String(b1Row?.value || ""),
    b2: String(b2Row?.value || ""),
    xkey: String(xkeyRow?.value || ""),
    mode,
    baseUrl: mode === "production" ? SINOPAC_API.production : SINOPAC_API.test,
  };
}

// ─── 計算 HashID（AES 金鑰）───
// HashID = XOR(A1, A2) + XOR(B1, B2)，轉大寫，共 32 hex chars
// 作為 UTF-8 字串（32 bytes）使用 → AES-256-CBC 金鑰
// 實測確認（2026-05-10）：AES-256-CBC + utf8 key → HTTP 200 ✅
//                         AES-128-CBC + hex key  → HTTP 400 E3501 ❌
export function computeHashID(a1: string, a2: string, b1: string, b2: string): string {
  const xorHex = (h1: string, h2: string): string => {
    const buf1 = Buffer.from(h1, "hex");
    const buf2 = Buffer.from(h2, "hex");
    const result = Buffer.alloc(buf1.length);
    for (let i = 0; i < buf1.length; i++) {
      result[i] = buf1[i] ^ buf2[i];
    }
    return result.toString("hex");
  };
  return (xorHex(a1, a2) + xorHex(b1, b2)).toUpperCase();
}

// ─── 計算 IV（初始向量）───
// IV = SHA256(Nonce) 的最後 16 個字元（大寫）
// 官方工具確認（2026-05-10）：IV 必須使用大寫 HEX 字串
// 例：SHA256("TestNonce12345678") 末 16 碼 = "AF9D9A1078AB6CAE"（大寫）
// 若使用小寫 "af9d9a1078ab6cae" 作為 IV，AES 加密結果會不同 → E3501 錯誤
export function computeIV(nonce: string): string {
  const hash = crypto.createHash("sha256").update(nonce).digest("hex");
  return hash.slice(-16).toUpperCase();
}

// ─── 計算 Sign（安全簽章）───
// 1. 取第一層欄位（移除 null/undefined/陣列/物件）
// 2. 欄位名稱升序排序
// 3. 組合成 key1=val1&key2=val2
// 4. 末尾附加 Nonce + HashID
// 5. SHA256 → 轉大寫
export function computeSign(
  payload: Record<string, unknown>,
  nonce: string,
  hashId: string
): string {
  const filtered = Object.entries(payload)
    .filter(([, v]) => v !== null && v !== undefined && !Array.isArray(v) && typeof v !== "object")
    .sort(([a], [b]) => a.localeCompare(b));
  const content = filtered.map(([k, v]) => `${k}=${v}`).join("&");
  return crypto
    .createHash("sha256")
    .update(content + nonce + hashId)
    .digest("hex")
    .toUpperCase();
}

// ─── AES-256-CBC 加密 ───
// 豐收款 API 要求 Message 以 HEX 大寫格式傳送
// 重要：hashId 是 32 個十六進位字元，作為 UTF-8 字串 = 32 bytes（AES-256 金鑰）
// IV 是 16 個 ASCII 字元，直接作為 UTF-8 字串（= 16 bytes，符合 AES-CBC IV 長度）
// 實測確認（2026-05-10）：AES-256-CBC + utf8 key → HTTP 200 ✅
export function encryptAesCBC(plaintext: string, hashId: string, iv: string): string {
  const cipher = crypto.createCipheriv(
    "aes-256-cbc",
    Buffer.from(hashId, "utf8"),  // hashId: 32 hex chars as UTF-8 → 32 bytes（AES-256 金鑰）
    Buffer.from(iv, "utf8")      // iv: 16 ASCII chars → 16 bytes
  );
  let encrypted = cipher.update(plaintext, "utf8", "hex");
  encrypted += cipher.final("hex");
  return encrypted.toUpperCase();
}

// ─── AES-256-CBC 解密 ───
// 豐收款 API 回應的 Message 為 HEX 格式
export function decryptAesCBC(ciphertext: string, hashId: string, iv: string): string {
  const decipher = crypto.createDecipheriv(
    "aes-256-cbc",
    Buffer.from(hashId, "utf8"),  // hashId: 32 hex chars as UTF-8 → 32 bytes（AES-256 金鑰）
    Buffer.from(iv, "utf8")      // iv: 16 ASCII chars → 16 bytes
  );
  let decrypted = decipher.update(ciphertext, "hex", "utf8");
  decrypted += decipher.final("utf8");
  return decrypted;
}

// ─── 取得 Nonce ───
// 官方 PHP 範例確認：Nonce 請求不需要 X-Key Header
// Nonce 回應格式：{ "Nonce": "<Base64 字串>" }
// 直接使用 Base64 字串（不解碼）作為 Nonce 計算 IV 和 Sign
export async function getNonce(shopNo: string, baseUrl: string, xkey: string): Promise<string> {
  const res = await fetch(`${baseUrl}/Nonce`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ ShopNo: shopNo }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`豐收款 Nonce 取得失敗：HTTP ${res.status} - ${errText.substring(0, 200)}`);
  }
  const responseJson = await res.json();
  // Nonce API 回應 JSON：{ Nonce: "<Base64 字串>" }
  // 直接使用 Base64 字串（不解碼），官方 PHP 範例也是直接使用
  const nonce = responseJson?.Nonce;
  if (!nonce) {
    throw new Error(`豐收款 Nonce 回應格式錯誤：${JSON.stringify(responseJson)}`);
  }
  return String(nonce);
}

// ─── 呼叫豐收款 API ───
async function callSinopacAPI(
  service: string,
  payload: Record<string, unknown>,
  config: Awaited<ReturnType<typeof getSinopacConfig>>
): Promise<any> {
  assertExternalEffectAllowed("豐收款 API");
  const { shopNo, a1, a2, b1, b2, baseUrl } = config;

  if (!shopNo || !a1 || !a2 || !b1 || !b2) {
    throw new Error("豐收款尚未設定，請至管理後台「系統設定 → 金流 API 設定」完成設定");
  }

  const nonce = await getNonce(shopNo, baseUrl, config.xkey);
  const hashId = computeHashID(a1, a2, b1, b2);
  const iv = computeIV(nonce);
  const sign = computeSign(payload, nonce, hashId);
  const message = encryptAesCBC(JSON.stringify(payload), hashId, iv);

  const requestBody = {
    Version: "1.0.0",
    ShopNo: shopNo,
    APIService: service,
    Sign: sign,
    Nonce: nonce,
    Message: message,
  };

  console.log(`[Sinopac DEBUG] Service: ${service} | ShopNo: ${shopNo} | Mode: ${config.mode}`);
  console.log(`[Sinopac DEBUG] Sign: ${sign}`);
  console.log(`[Sinopac DEBUG] Message (first 40): ${message.substring(0, 40)}...`);

  const res = await fetch(`${baseUrl}/Order`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Key": config.xkey,
    },
    body: JSON.stringify(requestBody),
  });

  if (!res.ok) {
    throw new Error(`豐收款 API 呼叫失敗：HTTP ${res.status}`);
  }

  const responseJson = await res.json();

  // 解密回應 Message
  if (responseJson.Message) {
    const resNonce = responseJson.Nonce || nonce;
    const resIV = computeIV(resNonce);
    try {
      const decrypted = decryptAesCBC(responseJson.Message, hashId, resIV);
      return JSON.parse(decrypted);
    } catch (e) {
      console.error("[Sinopac] 解密回應失敗:", e);
      return responseJson;
    }
  }

  return responseJson;
}

// ─── 建立訂單參數 ───
export interface CreateSinopacOrderOptions {
  orderNo: string;
  amount: number;           // 整數，單位：分（NT$100 = 10000）
  prdtName: string;
  payType: "C" | "A";       // C=信用卡, A=虛擬帳號
  returnUrl: string;        // 前端導回頁
  backendUrl: string;       // 後端通知 URL
  param1?: string;          // 自訂參數（可存 paymentId）
  expireDate?: string;      // 虛擬帳號截止日 YYYYMMDD
}

export interface SinopacOrderResult {
  payToken: string;         // 付款 Token（導向付款頁用）
  payUrl: string;           // 付款頁面 URL
  orderNo: string;
  virtualAccount?: string;  // 虛擬帳號（ATM 用）
  expireDate?: string;      // 截止日期
}

// ─── 建立豐收款訂單 ───
export async function createSinopacOrder(
  options: CreateSinopacOrderOptions
): Promise<SinopacOrderResult> {
  const config = await getSinopacConfig();

  // 金額處理：豐收款 API 規格書說明 Amount 單位為「分」（即 1/100 元）
  // 視格書範例：若金額為 10 元則將入 1000，500 元將入 50000
  // E0401 原因：我們直接傳 NT$513 而非 NT$51300，導致後兩位為 13 而非 00
  // 修復：將元轉換為分（乘以 100），任意整數元金額都合法（NT$513 → 51300）
  const rawAmount = Math.round(options.amount);
  if (rawAmount < 1) {
    throw new Error(`豐收款 Amount 必須為正整數，收到：${options.amount}`);
  }
  // 元 → 分：乘以 100（豐收款規格 Amount 單位為分，後兩位必須為 00 即不得有角分）
  const amount = rawAmount * 100;

  const payload: Record<string, unknown> = {
    ShopNo: config.shopNo,
    OrderNo: options.orderNo,
    Amount: amount,
    CurrencyID: "TWD",
    PayType: options.payType,
    PrdtName: options.prdtName.substring(0, 50),
    ReturnURL: options.returnUrl,
    BackendURL: options.backendUrl,
    ...(options.param1 ? { Param1: options.param1 } : {}),
  };

  // 信用卡參數
  if (options.payType === "C") {
    payload.CardParam = {
      AutoBilling: "Y",
      ExpMinutes: 30,
    };
  }

  // 虛擬帳號參數
  if (options.payType === "A") {
    const expireDate = options.expireDate || (() => {
      const d = new Date();
      d.setDate(d.getDate() + 7);
      const pad = (n: number) => String(n).padStart(2, "0");
      return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
    })();
    payload.ATMParam = { ExpireDate: expireDate };
  }

  const result = await callSinopacAPI("OrderCreate", payload, config);

  console.log("[Sinopac DEBUG] OrderCreate result:", JSON.stringify(result).substring(0, 300));

  // 豐收款回應結構（實測 2026-05-10）：
  // 信用卡：{ Status: "S", CardParam: { CardPayURL: "https://..." }, TSNo: "...", ... }
  // ATM：   { Status: "S", ATMParam: { VirtualAccount: "...", ExpireDate: "..." }, ... }
  // 失敗：  { Status: "F", Description: "Fxxxx – ...", ... }
  //         { Status: "M", Description: "M0001 – 系統維護中", ... }
  if (result.Status !== "S") {
    const errMsg = result.Description || result.Status || "未知錯誤";
    throw new Error(`豐收款建立訂單失敗：${errMsg}`);
  }

  // 信用卡：付款 URL 在 CardParam.CardPayURL
  // ATM：虛擬帳號在 ATMParam.VirtualAccount
  let payUrl = "";
  let payToken = result.TSNo || "";
  let virtualAccount: string | undefined;
  let expireDate: string | undefined;

  if (options.payType === "C") {
    // 信用卡：直接使用 CardPayURL
    payUrl = result.CardParam?.CardPayURL || "";
    if (!payUrl) {
      throw new Error("豐收款信用卡訂單建立成功，但未收到付款 URL（CardParam.CardPayURL）");
    }
  } else if (options.payType === "A") {
    // ATM 虛擬帳號
    virtualAccount = result.ATMParam?.VirtualAccount || result.VirtualAccount || result.Account;
    expireDate = result.ATMParam?.ExpireDate || result.ExpireDate;
    // ATM 不需要跳轉 URL，直接顯示虛擬帳號
    payUrl = "";
  }

  return {
    payToken,
    payUrl,
    orderNo: options.orderNo,
    virtualAccount,
    expireDate,
  };
}

// ─── 查詢訂單付款狀態（OrderPayQuery）───
export interface SinopacPaymentStatus {
  orderNo: string;
  payFlag: "Y" | "N" | string;   // Y=已付款
  payType: string;
  amount: number;
  /** Untouched cents evidence for strict V398 financial adapters; legacy amount remains unchanged. */
  amountRaw?: unknown;
  payTime?: string;
  tradeNo?: string;
  virtualAccount?: string;
}

export async function querySinopacPayment(payToken: string): Promise<SinopacPaymentStatus> {
  const config = await getSinopacConfig();

  const payload = {
    ShopNo: config.shopNo,
    PayToken: payToken,
  };

  const result = await callSinopacAPI("OrderPayQuery", payload, config);

  console.log("[Sinopac DEBUG] OrderPayQuery result:", JSON.stringify(result).substring(0, 300));

  return {
    orderNo: result.OrderNo || "",
    payFlag: result.PayFlag || "N",
    payType: result.PayType || "",
    amount: parseInt(result.Amount || "0", 10),
    amountRaw: result.Amount,
    payTime: result.PayTime,
    tradeNo: result.TradeNo,
    virtualAccount: result.VirtualAccount,
  };
}

// ─── 驗證豐收款回調（BackendURL）───
// 豐收款 POST 到 BackendURL，body 為 { ShopNo, PayToken }
// 收到後需用 OrderPayQuery 查詢確認
export async function handleSinopacCallback(body: {
  ShopNo?: string;
  PayToken?: string;
}): Promise<{
  isValid: boolean;
  payToken: string;
  shopNo: string;
  paymentStatus?: SinopacPaymentStatus;
}> {
  const { ShopNo, PayToken } = body;

  if (!ShopNo || !PayToken) {
    return { isValid: false, payToken: "", shopNo: "" };
  }

  const config = await getSinopacConfig();

  // 驗證 ShopNo 是否與設定一致
  if (ShopNo !== config.shopNo) {
    console.error(`[Sinopac] ShopNo 不符：收到 ${ShopNo}，設定為 ${config.shopNo}`);
    return { isValid: false, payToken: PayToken, shopNo: ShopNo };
  }

  try {
    const paymentStatus = await querySinopacPayment(PayToken);
    return {
      isValid: true,
      payToken: PayToken,
      shopNo: ShopNo,
      paymentStatus,
    };
  } catch (e) {
    console.error("[Sinopac] 查詢付款狀態失敗:", e);
    return { isValid: false, payToken: PayToken, shopNo: ShopNo };
  }
}

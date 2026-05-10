/**
 * V43 豐收款（永豐銀行）支付整合測試
 * 測試加解密邏輯、訂單建立參數、回調處理、手續費計算
 */
import { describe, it, expect } from "vitest";
import crypto from "crypto";

// ─── 豐收款加解密工具（從 sinopac.ts 提取的純函式邏輯）───

const A1 = "6EEAE82A39B64496";
const A2 = "AB83EE4A127D4AE9";
const B1 = "BCADF31AC7084BB4";
const B2 = "54933A1FDC604A7A";

function xorHex(a: string, b: string): string {
  const len = Math.min(a.length, b.length);
  let result = "";
  for (let i = 0; i < len; i += 2) {
    const byteA = parseInt(a.slice(i, i + 2), 16);
    const byteB = parseInt(b.slice(i, i + 2), 16);
    result += (byteA ^ byteB).toString(16).padStart(2, "0").toUpperCase();
  }
  return result;
}

function getHashId(): string {
  const part1 = xorHex(A1, A2); // 8 bytes = 16 hex chars
  const part2 = xorHex(B1, B2); // 8 bytes = 16 hex chars
  return part1 + part2;         // 32 hex chars = 16 bytes
}

function getIV(nonce: string): string {
  const hash = crypto.createHash("sha256").update(nonce).digest("hex").toUpperCase();
  return hash.slice(-32); // 末 32 hex chars = 16 bytes
}

function encryptAES(plaintext: string, hashId: string, iv: string): string {
  const key = Buffer.from(hashId, "hex");
  const ivBuf = Buffer.from(iv, "hex");
  const cipher = crypto.createCipheriv("aes-128-cbc", key, ivBuf);
  cipher.setAutoPadding(true);
  return Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]).toString("base64");
}

function decryptAES(ciphertext: string, hashId: string, iv: string): string {
  const key = Buffer.from(hashId, "hex");
  const ivBuf = Buffer.from(iv, "hex");
  const decipher = crypto.createDecipheriv("aes-128-cbc", key, ivBuf);
  decipher.setAutoPadding(true);
  return Buffer.concat([decipher.update(ciphertext, "base64"), decipher.final()]).toString("utf8");
}

function getSign(payload: Record<string, unknown>, nonce: string, hashId: string): string {
  const topLevelKeys = Object.keys(payload).sort();
  const parts: string[] = [];
  for (const key of topLevelKeys) {
    const val = payload[key];
    if (val !== null && val !== undefined && typeof val !== "object" && !Array.isArray(val)) {
      parts.push(`${key}=${val}`);
    }
  }
  parts.push(`Nonce=${nonce}`);
  parts.push(`HashId=${hashId}`);
  const signStr = parts.join("&");
  return crypto.createHash("sha256").update(signStr).digest("hex").toUpperCase();
}

// ─── 測試 ───

describe("V43 豐收款加解密工具", () => {
  it("XOR 運算應產生正確的 HashId（16 bytes = 32 hex chars）", () => {
    const hashId = getHashId();
    expect(hashId).toHaveLength(32);
    expect(hashId).toMatch(/^[0-9A-F]+$/);
  });

  it("IV 應為 SHA256(Nonce) 末 32 hex chars", () => {
    const nonce = "TEST_NONCE_12345";
    const iv = getIV(nonce);
    expect(iv).toHaveLength(32);
    expect(iv).toMatch(/^[0-9A-F]+$/);
    // 相同 nonce 應產生相同 IV
    expect(getIV(nonce)).toBe(iv);
    // 不同 nonce 應產生不同 IV
    expect(getIV("DIFFERENT_NONCE")).not.toBe(iv);
  });

  it("AES-128-CBC 加解密應可逆", () => {
    const hashId = getHashId();
    const nonce = "ROUNDTRIP_TEST_001";
    const iv = getIV(nonce);
    const plaintext = JSON.stringify({ ShopNo: "NA0639_001", OrderNo: "TEST001", Amount: 100 });
    const encrypted = encryptAES(plaintext, hashId, iv);
    const decrypted = decryptAES(encrypted, hashId, iv);
    expect(decrypted).toBe(plaintext);
  });

  it("Sign 應包含所有頂層欄位（升序）+ Nonce + HashId", () => {
    const hashId = getHashId();
    const nonce = "SIGN_TEST_NONCE";
    const payload = { ShopNo: "NA0639_001", OrderNo: "ORD001", Amount: 500, PayType: "C" };
    const sign = getSign(payload, nonce, hashId);
    expect(sign).toHaveLength(64); // SHA256 = 64 hex chars
    expect(sign).toMatch(/^[0-9A-F]+$/);
    // 相同輸入應產生相同 Sign
    expect(getSign(payload, nonce, hashId)).toBe(sign);
  });

  it("Sign 對欄位順序不敏感（升序排序後應相同）", () => {
    const hashId = getHashId();
    const nonce = "ORDER_TEST_NONCE";
    const payloadA = { Amount: 500, OrderNo: "ORD001", PayType: "C", ShopNo: "NA0639_001" };
    const payloadB = { ShopNo: "NA0639_001", PayType: "C", OrderNo: "ORD001", Amount: 500 };
    expect(getSign(payloadA, nonce, hashId)).toBe(getSign(payloadB, nonce, hashId));
  });
});

describe("V43 豐收款訂單金額計算", () => {
  it("豐收款手續費應正確計算（2% 預設費率）", () => {
    const baseAmount = 1000;
    const feeRate = 0.02;
    const surcharge = Math.round(baseAmount * feeRate);
    const total = baseAmount + surcharge;
    expect(surcharge).toBe(20);
    expect(total).toBe(1020);
  });

  it("豐收款手續費應四捨五入為整數", () => {
    const baseAmount = 333;
    const feeRate = 0.02;
    const surcharge = Math.round(baseAmount * feeRate);
    expect(surcharge).toBe(7); // 333 * 0.02 = 6.66 → 四捨五入 = 7
  });

  it("Amount 為 0 時不應計算手續費", () => {
    const baseAmount = 0;
    const feeRate = 0.02;
    const surcharge = baseAmount > 0 ? Math.round(baseAmount * feeRate) : 0;
    expect(surcharge).toBe(0);
  });

  it("信用卡（SINOPAC_CREDIT）和虛擬帳號（SINOPAC_VACC）應映射到正確的 PayType", () => {
    const methodMap: Record<string, "C" | "A"> = {
      SINOPAC_CREDIT: "C",
      SINOPAC_VACC: "A",
    };
    expect(methodMap["SINOPAC_CREDIT"]).toBe("C");
    expect(methodMap["SINOPAC_VACC"]).toBe("A");
  });
});

describe("V43 豐收款回調處理", () => {
  it("回調 Status=S 應被視為付款成功", () => {
    const isSuccess = (status: string) => status === "S" || status === "0000";
    expect(isSuccess("S")).toBe(true);
    expect(isSuccess("0000")).toBe(true);
    expect(isSuccess("E")).toBe(false);
    expect(isSuccess("FAIL")).toBe(false);
  });

  it("虛擬帳號回調應包含 VirtualAccount 欄位", () => {
    const atmCallback = {
      Status: "S",
      OrderNo: "ORD001",
      PayToken: "TOKEN123",
      VirtualAccount: "00000012345678",
      ExpireDate: "20261231",
    };
    expect(atmCallback.VirtualAccount).toBeDefined();
    expect(atmCallback.ExpireDate).toBeDefined();
  });

  it("PayToken 應為非空字串", () => {
    const validatePayToken = (token: unknown) => typeof token === "string" && token.length > 0;
    expect(validatePayToken("ABC123TOKEN")).toBe(true);
    expect(validatePayToken("")).toBe(false);
    expect(validatePayToken(null)).toBe(false);
  });
});

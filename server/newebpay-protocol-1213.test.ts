import crypto from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";

const KEY = "12345678901234567890123456789012";
const IV = "1234567890123456";
const MID = "MS_SYNTHETIC";
vi.mock("./db", () => ({ getSettingByKey: async (key: string) => ({ value: ({
  newebpay_merchant_id: "MS_SYNTHETIC",
  newebpay_hash_key: "12345678901234567890123456789012",
  newebpay_hash_iv: "1234567890123456",
  newebpay_mode: "production",
} as Record<string, string>)[key] }) }));
vi.mock("./_core/staging", () => ({ assertExternalEffectAllowed: vi.fn() }));
import * as provider from "./services/newebpay";

// Independent provider-side encoder: never calls the implementation under test.
function encryptRaw(raw: Buffer) {
  const cipher = crypto.createCipheriv("aes-256-cbc", KEY, IV);
  cipher.setAutoPadding(false);
  return Buffer.concat([cipher.update(raw), cipher.final()]).toString("hex");
}
function encode(plain: string, block = 32) {
  const raw = Buffer.from(plain);
  const pad = block - raw.length % block;
  return encryptRaw(Buffer.concat([raw, Buffer.alloc(pad, pad)]));
}
function sha(info: string) {
  return crypto.createHash("sha256").update(`HashKey=${KEY}&${info}&HashIV=${IV}`).digest("hex").toUpperCase();
}
function body(plain: string, status = "SUCCESS", block = 32) {
  const TradeInfo = encode(plain, block);
  return { Status: status, MerchantID: MID, TradeInfo, TradeSha: sha(TradeInfo) };
}
function payload(extra: Record<string, unknown> = {}) {
  return { Status: "SUCCESS", Result: { MerchantID: MID, MerchantOrderNo: "RPAPP_SYNTHETIC", TradeNo: "SYNTHETIC_TRADE", Amt: 103, PaymentType: "CREDIT", ...extra } };
}
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe("NewebPay callback interoperability", () => {
  for (let expectedPad = 1; expectedPad <= 32; expectedPad++) {
    it(`accepts authenticated provider padding ${expectedPad} without losing the order`, async () => {
      let plain = "";
      for (let n = 0; n < 32; n++) {
        plain = JSON.stringify({ ...payload(), paddingProbe: "x".repeat(n) });
        if (32 - Buffer.byteLength(plain) % 32 === expectedPad) break;
      }
      expect(32 - Buffer.byteLength(plain) % 32).toBe(expectedPad);
      const decoded = await provider.parseNewebpayCallback(body(plain));
      expect(decoded).toMatchObject({ isValid: true, status: "SUCCESS", merchantOrderNo: "RPAPP_SYNTHETIC", tradeNo: "SYNTHETIC_TRADE", amt: 103 });
    });
  }
  it("keeps standard CBC padding compatible", async () => {
    expect(await provider.parseNewebpayCallback(body(JSON.stringify(payload()), "SUCCESS", 16))).toMatchObject({ isValid: true, amt: 103 });
  });
  it("does not accept valid SHA when ciphertext padding is malformed", async () => {
    const TradeInfo = encryptRaw(Buffer.alloc(32, 0));
    const decoded = await provider.parseNewebpayCallback({ Status: "SUCCESS", MerchantID: MID, TradeInfo, TradeSha: sha(TradeInfo) });
    expect(decoded.isValid).toBe(false);
    expect(decoded.merchantOrderNo).toBe("");
  });
  it("rejects inconsistent tail bytes rather than blindly truncating", () => {
    const raw = Buffer.concat([Buffer.from("x".repeat(12)), Buffer.alloc(19, 20), Buffer.from([19])]);
    expect(() => provider.decryptAES(encryptRaw(raw), KEY, IV)).toThrow();
  });
  for (const text of ["not-json", "null", "[]", '"string"', "{}", '{"Status":"SUCCESS","Result":null}']) {
    it(`fails closed for non-transaction plaintext ${text}`, async () => {
      expect((await provider.parseNewebpayCallback(body(text))).isValid).toBe(false);
    });
  }
  it("does not expose an order from a bad signature", async () => {
    const value = body(JSON.stringify(payload())); value.TradeSha = "0".repeat(64);
    expect(await provider.parseNewebpayCallback(value)).toMatchObject({ isValid: false, merchantOrderNo: "", tradeNo: "", amt: 0 });
  });
  it("rejects unsigned outer success when signed content reports failure", async () => {
    const value = { ...payload(), Status: "MPG02004" };
    expect((await provider.parseNewebpayCallback(body(JSON.stringify(value)))).isValid).toBe(false);
  });
  it("rejects merchant mismatch", async () => {
    expect((await provider.parseNewebpayCallback(body(JSON.stringify(payload({ MerchantID: "OTHER" }))))).isValid).toBe(false);
  });
  for (const amt of ["103abc", "103.4", -1, 0, null, Number.MAX_SAFE_INTEGER + 1]) {
    it(`rejects invalid callback amount ${amt}`, async () => {
      expect((await provider.parseNewebpayCallback(body(JSON.stringify(payload({ Amt: amt }))))).isValid).toBe(false);
    });
  }
  it("keeps an authenticated failure identifiable without inventing success", async () => {
    const plain = JSON.stringify({ Status: "MPG02004", Message: "fixture timeout", Result: { MerchantID: MID, MerchantOrderNo: "RPAPP_SYNTHETIC", Amt: 103 } });
    expect(await provider.parseNewebpayCallback(body(plain, "MPG02004"))).toMatchObject({ isValid: true, status: "MPG02004", merchantOrderNo: "RPAPP_SYNTHETIC", amt: 103 });
  });
  for (const value of ["", "ab", "gg".repeat(16), "a".repeat(33), "a".repeat(31) + "Z"]) {
    it(`rejects malformed cipher length ${value.length}`, () => {
      expect(() => provider.decryptAES(value, KEY, IV)).toThrow();
    });
  }
});

describe("NewebPay outgoing fields", () => {
  it("form-encodes values before encryption, preserving ampersands, plus and Chinese", async () => {
    const out = await provider.createNewebpayFormHtml({ merchantOrderNo: "RPAPP_SYNTHETIC", amt: 103, itemDesc: "桌子 A&B=50%", email: "a+b@example.test", paymentType: "CREDIT", returnUrl: "https://example.test/return?a=1&b=2", notifyUrl: "https://example.test/notify", clientBackUrl: "https://example.test/back?a=1&b=2" });
    const params = new URLSearchParams(provider.decryptAES(out.params.TradeInfo, KEY, IV));
    expect(params.get("ItemDesc")).toBe("桌子 A&B=50%");
    expect(params.get("Email")).toBe("a+b@example.test");
    expect(params.get("ReturnURL")).toBe("https://example.test/return?a=1&b=2");
    expect(params.get("ClientBackURL")).toBe("https://example.test/back?a=1&b=2");
    expect(params.has("b")).toBe(false);
    expect(out.params.TradeSha).toBe(sha(out.params.TradeInfo));
  });
});

// Official public test keys/known answers, NDNF-1.2.6 pp.20-26.
describe("official NDNF known-answer vectors", () => {
  const key = "Fs5cX1TGqYM2PpdbE14a9H83YQSQF5jn";
  const iv = "C6AcmfqJILwgnhIP";
  const request = 'f79eac33c4f3245d58f17b544c5d38b09457a6d77e77bae6f10fcc7236fe153ccef1a80001c0746afc063a7570f80ad970d8a32c72332c9ec5547410188007876bdca2bafa52d07d31b6b183f2204d6e4feee6d245e286ab198cf95422ad5843c7696fc943cbb65979ad207607d4b5d97dac4a90ccd5e7a37adb7d7062e838be09d94e8c5dfa145c048e17feabe58c2e310792f0f50f5af32961ffb07ff6649ae1021ad558242551de5f09316e3182e198775e5d1ad5b66a70be290004de750fa85d86b0c2f087b40005d89e048be2ab6fd83f1c522494c093426a10a1f73fe4';
  const callback = 'ee11d1501e6dc8433c75988258f2343d11f4d0a423be672e8e02aaf373c53c2363aeffdb4992579693277359b3e449ebe644d2075fdfbc10150b1c40e7d24cb215febefdb85b16a5cde449f6b06c58a5510d31e8d34c95284d459ae4b52afc1509c2800976a5c0b99ef24cfd28a2dfc8004215a0c98a1d3c77707773c2f2132f9a9a4ce3475cb888c2ad372485971876f8e2fec0589927544c3463d30c785c2d3bd947c06c8c33cf43e131f57939e1f7e3b3d8c3f08a84f34ef1a67a08efe177f1e663ecc6bedc7f82640a1ced807b548633cfa72d060864271ec79854ee2f5a170aa902000e7c61d1269165de330fce7d10663d1668c711571776365bfdcd7ddc915dcb90d31a9f27af9b79a443ca8302e508b0dbaac817d44cfc44247ae613075dde4ac960f1bdff4173b915e4344bc4567bd32e86be7d796e6d9b9cf20476e4996e98ccc315f1ed03a34139f936797d971f2a3f90bc18f8a155a290bcbcf04f4277171c305bf554f5cba243154b30082748a81f2e5aa432ef9950cc9668cd4330ef7c37537a6dcb5e6ef01b4eca9705e4b097cf6913ee96e81d0389e5f775';
  it("matches the official request cipher and TradeSha exactly", () => {
    const plain = "MerchantID=MS127874575&RespondType=String&TimeStamp=1695795410&Version=2.0&MerchantOrderNo=Vanespl_ec_1695795410&Amt=30&ItemDesc=test&NotifyURL=https%3A%2F%2Fwebhook.site%2Fd4db5ad1-2278-466a-9d66-78585c0dbadb";
    expect(provider.encryptAES(plain, key, iv)).toBe(request);
    expect(provider.decryptAES(request, key, iv)).toBe(plain);
    expect(provider.buildTradeSha(request, key, iv)).toBe("84E4D9F96537E029F8450BE1E759080F9AF6995921B7F6F9AAFDDD2C36E7B287");
  });
  it("decrypts the official callback without relying on our own encoder", () => {
    const plain = provider.decryptAES(callback, key, iv);
    const fields = new URLSearchParams(plain);
    expect(fields.get("Status")).toBe("SUCCESS");
    expect(fields.get("MerchantOrderNo")).toBe("Vanespl_ec_1695795668");
    expect(fields.get("Amt")).toBe("30");
    expect(provider.buildTradeSha(callback, key, iv)).toBe("C80876AEBAC0036268C0E240E5BFF69C0470DE9606EEE083C5C8DD64FDB3347A");
  });
});

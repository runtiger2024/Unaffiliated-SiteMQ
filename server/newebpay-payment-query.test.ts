import crypto from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createNewebpayPaymentQueryProvider,
  type NewebpayPaymentIdentity,
  type NewebpayPaymentQueryConfig,
} from "./services/newebpayPaymentQuery";
import type { NewebpayRefundTransport } from "./services/newebpayRefund";

// Synthetic credentials/identities only. Every request stays inside this fake transport.
const config: NewebpayPaymentQueryConfig = {
  merchantId: "MS12345678", hashKey: "k".repeat(32), hashIV: "v".repeat(16), mode: "test",
};
const identity: NewebpayPaymentIdentity = {
  merchantId: config.merchantId, mode: "test", merchantTradeNo: "SYNTH_ORDER_01", amountMoneyCents: 206000,
};
const tradeNo = "26121312345678901";
const at = new Date("2026-12-13T10:00:00.000Z");
const clock = () => new Date(at);
const hash = (s: string) => crypto.createHash("sha256").update(s).digest("hex");

// Independent protocol fixture: do not call production checksum helpers to sign test responses.
function signedResult(overrides: Record<string, unknown> = {}, c = config): Record<string, unknown> {
  const result: Record<string, unknown> = {
    MerchantID: c.merchantId, MerchantOrderNo: identity.merchantTradeNo, Amt: 2060, TradeNo: tradeNo,
    PaymentType: "CREDIT", PaymentMethod: "CREDIT", TradeStatus: "1", CloseStatus: "0", BackStatus: "0",
    Card6No: "CARD_DATA_MUST_NOT_LEAK", Card4No: "CARD_TAIL_MUST_NOT_LEAK", Auth: "PRIVATE_AUTH",
    Email: "private@example.invalid", PayInfo: "PRIVATE_ACCOUNT", ...overrides,
  };
  result.CheckCode = hash(`HashIV=${c.hashIV}&Amt=${String(result.Amt)}&MerchantID=${String(result.MerchantID)}&MerchantOrderNo=${String(result.MerchantOrderNo)}&TradeNo=${String(result.TradeNo)}&HashKey=${c.hashKey}`).toUpperCase();
  return result;
}
function response(overrides: Record<string, unknown> = {}, stringResult = false, c = config) {
  const result = signedResult(overrides, c);
  return JSON.stringify({ Status: "SUCCESS", Message: "PRIVATE_PROVIDER_MESSAGE", Result: stringResult ? JSON.stringify(result) : result });
}
function fixture(raw = response(), ok = true, c = config) {
  const post = vi.fn<NewebpayRefundTransport["post"]>().mockResolvedValue({ ok, raw });
  const provider = createNewebpayPaymentQueryProvider(c, { post }, clock);
  return { provider, post };
}

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(() => { throw new Error("REAL_PROVIDER_HTTP_FORBIDDEN"); }));
});
afterEach(() => vi.unstubAllGlobals());

describe("NewebPay read-only QueryTradeInfo 1.3 real protocol, fake transport", () => {
  it.each(["test", "production"] as const)("posts exact %s endpoint, fields, hash and form body without local TradeNo", async mode => {
    const c = { ...config, mode };
    const i = { ...identity, mode };
    const raw = response({}, false, c);
    const { provider, post } = fixture(raw, true, c);
    expect(Object.keys(provider)).toEqual(["query"]);
    expect((await provider.query(i)).outcome).toBe("PAID");
    const checkValue = hash(`IV=${c.hashIV}&Amt=2060&MerchantID=MS12345678&MerchantOrderNo=SYNTH_ORDER_01&Key=${c.hashKey}`).toUpperCase();
    expect(post).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledWith(
      `https://${mode === "production" ? "core" : "ccore"}.newebpay.com/API/QueryTradeInfo`,
      { MerchantID: "MS12345678", Version: "1.3", RespondType: "JSON", CheckValue: checkValue,
        TimeStamp: String(at.getTime() / 1000), MerchantOrderNo: "SYNTH_ORDER_01", Amt: "2060" },
    );
    const [url, params] = post.mock.calls[0];
    expect(new URLSearchParams(params).toString()).toBe(`MerchantID=MS12345678&Version=1.3&RespondType=JSON&CheckValue=${checkValue}&TimeStamp=${at.getTime() / 1000}&MerchantOrderNo=SYNTH_ORDER_01&Amt=2060`);
    expect(params).not.toHaveProperty("TradeNo");
    expect(params).not.toHaveProperty("IndexType");
    expect(url).not.toMatch(/CreditCard|Cancel|Close|refund/i);
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it("supports actual MS5 composite merchant protocol instead of prefix rejection", async () => {
    const c = { ...config, merchantId: "MS512345678" };
    const { provider, post } = fixture(response({}, false, c), true, c);
    expect((await provider.query({ ...identity, merchantId: c.merchantId })).outcome).toBe("PAID");
    expect(post.mock.calls[0][1]).toEqual({
      MerchantID: c.merchantId, Version: "1.3", RespondType: "JSON", Gateway: "Composite",
      CheckValue: hash(`IV=${c.hashIV}&Amt=2060&MerchantID=${c.merchantId}&MerchantOrderNo=SYNTH_ORDER_01&Key=${c.hashKey}`).toUpperCase(),
      TimeStamp: String(at.getTime() / 1000), MerchantOrderNo: "SYNTH_ORDER_01", Amt: "2060",
    });
  });

  it.each([false, true])("accepts Result object/string (string=%s), returns exactly safe fields and raw SHA256", async stringResult => {
    const raw = response({}, stringResult);
    const { provider } = fixture(raw);
    const result = await provider.query({ ...identity, extraCardData: "CALLER_SECRET" } as NewebpayPaymentIdentity);
    expect(result).toEqual({ ...identity, outcome: "PAID", tradeNo, tradeStatus: "1", closeStatus: "0", backStatus: "0", responseHash: hash(raw), checkedAt: at.toISOString() });
    expect(JSON.stringify(result)).not.toMatch(/CARD_|PRIVATE_|CALLER_SECRET|private@example|CheckCode|PaymentMethod|BackStatus|raw/);
    expect(result).not.toHaveProperty("canRelease");
    expect(result).not.toHaveProperty("terminal");
  });

  it.each([
    ["0", "UNPAID"], ["1", "PAID"], ["2", "FAILED"], ["3", "CANCELLED"], ["6", "REFUNDED"],
  ])("maps only official TradeStatus %s to %s", async (status, outcome) => {
    const { provider } = fixture(response({ TradeStatus: status }));
    expect((await provider.query(identity)).outcome).toBe(outcome);
  });

  it("does not infer refund/cancellation/finality from PAID plus close/back states", async () => {
    const { provider } = fixture(response({ TradeStatus: "1", CloseStatus: "3", BackStatus: "3", BackBalance: "0" }));
    expect((await provider.query(identity)).outcome).toBe("PAID");
  });

  it.each(["CREDIT", "FOREIGN", "NTCB", "UNIONPAY", "APPLEPAY", "GOOGLEPAY", "SAMSUNGPAY"])("accepts official credit PaymentMethod %s", async PaymentMethod => {
    expect((await fixture(response({ PaymentMethod })).provider.query(identity)).outcome).toBe("PAID");
  });
  it.each(["0", "1", "2", "3"])("accepts known close/back state %s", async value => {
    expect((await fixture(response({ CloseStatus: value, BackStatus: value })).provider.query(identity)).outcome).toBe("PAID");
  });
  it("accepts numeric state/amount values and canonical string amount", async () => {
    expect((await fixture(response({ Amt: "2060", TradeStatus: 0, CloseStatus: 0, BackStatus: 0 })).provider.query(identity)).outcome).toBe("UNPAID");
  });

  it("compares CheckCode timing-safely using exact official sorted four-field preimage", async () => {
    const spy = vi.spyOn(crypto, "timingSafeEqual");
    try {
      const { provider } = fixture(response());
      expect((await provider.query(identity)).outcome).toBe("PAID");
      const expected = hash(`HashIV=${config.hashIV}&Amt=2060&MerchantID=MS12345678&MerchantOrderNo=SYNTH_ORDER_01&TradeNo=${tradeNo}&HashKey=${config.hashKey}`);
      expect(spy).toHaveBeenCalledWith(Buffer.from(expected, "hex"), Buffer.from(expected, "hex"));
    } finally { spy.mockRestore(); }
  });
  it("accepts case-insensitive hex CheckCode", async () => {
    const result = signedResult();
    result.CheckCode = String(result.CheckCode).toLowerCase();
    expect((await fixture(JSON.stringify({ Status: "SUCCESS", Result: result })).provider.query(identity)).outcome).toBe("PAID");
  });
  it.each(["0".repeat(64), "x".repeat(64), "A".repeat(63), "", null, 123])("rejects missing/malformed/incorrect CheckCode %s", async CheckCode => {
    const raw = JSON.stringify({ Status: "SUCCESS", Result: { ...signedResult(), CheckCode } });
    expect(await fixture(raw).provider.query(identity)).toEqual({ ...identity, outcome: "UNKNOWN", responseHash: hash(raw), checkedAt: at.toISOString() });
  });

  it.each([
    { MerchantID: "MS99999999" }, { MerchantOrderNo: "OTHER_ORDER" }, { Amt: 2059 },
    { Amt: "02060" }, { Amt: "2060.0" }, { Amt: "2.06e3" }, { Amt: true }, { Amt: null },
    { TradeNo: 26121312345678901 }, { TradeNo: "" }, { TradeNo: "1".repeat(21) }, { TradeNo: "12x" },
  ])("rejects even a re-signed foreign/malformed response identity %j", async override => {
    const raw = response(override);
    expect(await fixture(raw).provider.query(identity)).toEqual({ ...identity, outcome: "UNKNOWN", responseHash: hash(raw), checkedAt: at.toISOString() });
  });
  it("strictly matches an optional local TradeNo, including leading zeroes", async () => {
    expect((await fixture().provider.query({ ...identity, tradeNo })).outcome).toBe("PAID");
    expect((await fixture(response({ TradeNo: "0" + tradeNo })).provider.query({ ...identity, tradeNo })).outcome).toBe("UNKNOWN");
    expect((await fixture().provider.query({ ...identity, tradeNo: "999" })).tradeNo).toBe("999");
    expect((await fixture().provider.query({ ...identity, tradeNo: "999" })).outcome).toBe("UNKNOWN");
  });
  it.each(["1", "0".repeat(20)])("accepts valid returned TradeNo boundary %s when local trade number absent", async TradeNo => {
    const result = await fixture(response({ TradeNo })).provider.query(identity);
    expect(result).toMatchObject({ outcome: "PAID", tradeNo: TradeNo });
  });

  it.each([
    { TradeStatus: "4" }, { TradeStatus: "UNKNOWN" }, { TradeStatus: null }, { TradeStatus: true },
    { TradeStatus: "01" }, { CloseStatus: "4" }, { CloseStatus: null }, { BackStatus: "4" },
    { BackStatus: false }, { PaymentType: "VACC" }, { PaymentMethod: "OTHER" }, { PaymentMethod: null },
  ])("does not trust unsupported/missing credit states %j", async override => {
    const result = await fixture(response(override)).provider.query(identity);
    expect(result.outcome).toBe("UNKNOWN");
    expect(result).not.toHaveProperty("tradeStatus");
    expect(result).not.toHaveProperty("closeStatus");
    expect(result).not.toHaveProperty("tradeNo");
  });

  it.each(["TRA10021", "TRA10071", "MPG03007", "MPG03011", "MPG01003", "1103", "NEW_CODE", "success", "FAILED"])("keeps non-SUCCESS %s UNKNOWN, never guesses not-found or failed", async Status => {
    const raw = JSON.stringify({ Status, Message: "查無交易資料 PRIVATE_PROVIDER_MESSAGE", Result: response() });
    expect(await fixture(raw).provider.query(identity)).toEqual({ ...identity, outcome: "UNKNOWN", responseHash: hash(raw), checkedAt: at.toISOString() });
  });
  it("recognizes ONLY documented TRA20002, without requiring Result or granting release authority", async () => {
    // NewebPay NDNF-1.2.6 §5 p95: TRA20002 = 查無交易資料.
    const raw = JSON.stringify({ Status: "TRA20002", Message: "PRIVATE_PROVIDER_MESSAGE" });
    expect(await fixture(raw).provider.query(identity)).toEqual({ ...identity, outcome: "NOT_FOUND", responseHash: hash(raw), checkedAt: at.toISOString() });
    expect((await fixture(raw, false).provider.query(identity)).outcome).toBe("UNKNOWN");
  });

  it.each([
    "<!doctype html><html>PRIVATE_CARD_DETAILS</html>", "not json PRIVATE_CARD_DETAILS", "null", "[]", "1",
    JSON.stringify({ Status: "SUCCESS", Result: "{broken PRIVATE_CARD_DETAILS" }),
    JSON.stringify({ Status: "SUCCESS", Result: [] }), JSON.stringify({ Status: "SUCCESS" }),
  ])("contains malformed/HTML/non-object responses as safe UNKNOWN: %s", async raw => {
    expect(await fixture(raw).provider.query(identity)).toEqual({ ...identity, outcome: "UNKNOWN", responseHash: hash(raw), checkedAt: at.toISOString() });
  });
  it("requires HTTP ok even if payload is valid and signed", async () => {
    const raw = response();
    expect(await fixture(raw, false).provider.query(identity)).toEqual({ ...identity, outcome: "UNKNOWN", responseHash: hash(raw), checkedAt: at.toISOString() });
  });
  it("limits actual UTF-8 bytes to 64KiB, not JavaScript character length", async () => {
    const base = response();
    const exact = base + " ".repeat(65536 - Buffer.byteLength(base));
    expect((await fixture(exact).provider.query(identity)).outcome).toBe("PAID");
    expect((await fixture(exact + " ").provider.query(identity)).outcome).toBe("UNKNOWN");
    const multibyte = JSON.stringify({ Status: "SUCCESS", Result: signedResult(), Message: "字".repeat(23000) });
    expect(multibyte.length).toBeLessThan(65536);
    expect(Buffer.byteLength(multibyte)).toBeGreaterThan(65536);
    expect((await fixture(multibyte).provider.query(identity)).outcome).toBe("UNKNOWN");
  });
  it("contains timeout as UNKNOWN with no retries, leaked errors, or provider mutations", async () => {
    const post = vi.fn<NewebpayRefundTransport["post"]>().mockRejectedValue(new Error("timeout PRIVATE_CARD_DETAILS"));
    const provider = createNewebpayPaymentQueryProvider(config, { post }, clock);
    expect(await provider.query(identity)).toEqual({ ...identity, outcome: "UNKNOWN", responseHash: hash(""), checkedAt: at.toISOString() });
    expect(post).toHaveBeenCalledTimes(1);
    expect(post.mock.calls[0][0]).toBe("https://ccore.newebpay.com/API/QueryTradeInfo");
  });

  it.each([
    { merchantId: "OTHER" }, { mode: "production" }, { merchantTradeNo: "with-dash" },
    { merchantTradeNo: "" }, { merchantTradeNo: "x".repeat(31) }, { merchantTradeNo: 123 },
    { amountMoneyCents: 0 }, { amountMoneyCents: -100 }, { amountMoneyCents: 100.1 },
    { amountMoneyCents: 101 }, { amountMoneyCents: NaN }, { amountMoneyCents: Infinity },
    { amountMoneyCents: Number.MAX_SAFE_INTEGER + 1 }, { amountMoneyCents: 1000000000000 },
    { amountMoneyCents: "206000" }, { tradeNo: "" }, { tradeNo: "1".repeat(21) }, { tradeNo: 123 },
  ])("rejects invalid/changed original identity before transport: %j", async override => {
    const { provider, post } = fixture();
    await expect(provider.query({ ...identity, ...override } as NewebpayPaymentIdentity)).rejects.toThrow("ORIGINAL_IDENTITY_REQUIRED");
    expect(post).not.toHaveBeenCalled();
  });
  it.each([
    { merchantId: "" }, { merchantId: "x".repeat(16) }, { merchantId: "BAD_ID" },
    { hashKey: "short" }, { hashKey: "字".repeat(32) }, { hashIV: "short" }, { mode: "staging" },
  ])("validates config before any transport: %j", override => {
    const post = vi.fn();
    expect(() => createNewebpayPaymentQueryProvider({ ...config, ...override } as NewebpayPaymentQueryConfig, { post }, clock)).toThrow("CONFIG_REQUIRED");
    expect(post).not.toHaveBeenCalled();
  });

  it("snapshots config and identity; asynchronous caller mutations cannot switch merchant, mode, amount or trade", async () => {
    const c = { ...config };
    const i = { ...identity };
    let finish!: (value: { ok: boolean; raw: string }) => void;
    const post = vi.fn<NewebpayRefundTransport["post"]>(() => new Promise(resolve => { finish = resolve; }));
    const provider = createNewebpayPaymentQueryProvider(c, { post }, clock);
    c.merchantId = "MS99999999";
    c.mode = "production";
    c.hashKey = "z".repeat(32);
    const pending = provider.query(i);
    i.merchantTradeNo = "OTHER_ORDER";
    i.amountMoneyCents = 100;
    i.mode = "production";
    i.tradeNo = "999";
    finish({ ok: true, raw: response() });
    expect(await pending).toMatchObject({ ...identity, outcome: "PAID", tradeNo });
    expect(post.mock.calls[0][0]).toContain("ccore.newebpay.com");
    expect(post.mock.calls[0][1].MerchantID).toBe(config.merchantId);
    expect(post.mock.calls[0][1].Amt).toBe("2060");
  });
  it("records completion time rather than treating the request timestamp as checkedAt", async () => {
    let tick = 0;
    const end = new Date(at.getTime() + 5000);
    const post = vi.fn<NewebpayRefundTransport["post"]>().mockResolvedValue({ ok: true, raw: response() });
    const provider = createNewebpayPaymentQueryProvider(config, { post }, () => new Date(tick++ === 0 ? at : end));
    expect((await provider.query(identity)).checkedAt).toBe(end.toISOString());
    expect(post.mock.calls[0][1].TimeStamp).toBe(String(at.getTime() / 1000));
  });
});

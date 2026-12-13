import crypto from "node:crypto";
import http from "node:http";
import express from "express";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ setting: vi.fn(), guard: vi.fn() }));
vi.mock("./db", () => ({ getSettingByKey: mocks.setting }));
vi.mock("./_core/env", () => ({ ENV: { cookieSecret: "synthetic-handoff-secret-only" } }));
vi.mock("./_core/staging", () => ({ assertExternalEffectAllowed: mocks.guard }));
// The separate original-payment PG suite covers the database cancellation fence.
vi.mock("./services/appPaymentHandoffFence", () => ({ assertOriginalPaymentHandoff: async () => undefined }));
import { appPaymentHandoffRouter } from "./appPaymentHandoffRoute";
import { prepareNewebpayHandoff } from "./services/newebpayHandoff";
import { buildTradeSha, decryptAES, encryptAES } from "./services/newebpay";
import { appPaymentHandoffTtlMs, createAppPaymentHandoff, verifyAppPaymentHandoff } from "./services/appPaymentHandoff";

const KEY = "12345678901234567890123456789012", IV = "1234567890123456";
const MID = "MS_SYNTHETIC", ACTION = "https://core.newebpay.com/MPG/mpg_gateway";
const settings: Record<string, string> = {};
let server: http.Server, port: number;
function plain(encoded = false) {
  const old = String(Math.floor(Date.now() / 1000) - 30 * 60);
  const value = (text: string) => encoded ? encodeURIComponent(text) : text;
  return `MerchantID=${MID}&RespondType=JSON&TimeStamp=${old}&Version=2.0&MerchantOrderNo=RPAPP_SYNTHETIC_1213&Amt=00103&ItemDesc=${value("桌子+50%='\"<>")}&Email=${value("a+b@example.test")}&ReturnURL=${value("https://example.test/return?order=x=y+50%中文")}&NotifyURL=${value("https://example.test/notify?x=a=b")}&CREDIT=1&ClientBackURL=${value("https://example.test/back?encoded=%2F%3D%2B")}`;
}
function fields(text = plain()): Record<string, string> {
  const TradeInfo = encryptAES(text, KEY, IV);
  return { MerchantID: MID, TradeInfo, TradeSha: buildTradeSha(TradeInfo, KEY, IV), Version: "2.0", EncryptType: "0", Trace: "synthetic +%中文 <tag> & \" '" };
}
function token(value = fields(), actionUrl = ACTION, now = Date.now()) {
  return createAppPaymentHandoff({ gateway: "newebpay", userId: 42, actionUrl, fields: value }, undefined, now);
}
// The only HTTP requests in this suite go to a real, local Express listener.
function request(value: string, method = "GET") {
  return new Promise<{ status: number; headers: http.IncomingHttpHeaders; html: string }>((resolve, reject) => {
    const req = http.request({ hostname: "127.0.0.1", port, method, path: `/api/app-payment-handoff/${encodeURIComponent(value)}` }, res => {
      let html = "";
      res.setEncoding("utf8");
      res.on("data", chunk => { html += chunk; });
      res.on("end", () => resolve({ status: res.statusCode!, headers: res.headers, html }));
    });
    req.on("error", reject); req.end();
  });
}
function unescape(value: string) {
  return value.replace(/&(amp|lt|gt|quot|#39);/g, (_, name: string) => ({ amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'" })[name]!);
}
function hidden(html: string) {
  const result: Record<string, string> = {};
  for (const match of html.matchAll(/<input type="hidden" name="([^"]*)" value="([^"]*)">/g)) result[unescape(match[1])] = unescape(match[2]);
  return result;
}
function noForm(response: Awaited<ReturnType<typeof request>>) {
  expect(response.status).toBe(400);
  expect(response.html).not.toMatch(/<form|<input|\.submit\(/i);
  expect(response.headers["cache-control"]).toBe("no-store, private");
  expect(response.headers["content-security-policy"]).toContain("default-src 'none'");
}
function timestamp(text: string) { return Number(text.match(/(?:^|&)TimeStamp=(\d+)(?:&|$)/)![1]); }
function assertOnlyTimestamp(before: string, after: string, lower: number, upper: number) {
  const stamp = timestamp(after);
  expect(stamp).toBeGreaterThanOrEqual(lower);
  expect(stamp).toBeLessThanOrEqual(upper);
  expect(stamp - timestamp(before)).toBeGreaterThanOrEqual(1800);
  expect(after).toBe(before.replace(/(^|&)TimeStamp=\d+(?=&|$)/, `$1TimeStamp=${stamp}`));
  expect(after.split("&").filter(part => !part.startsWith("TimeStamp="))).toEqual(before.split("&").filter(part => !part.startsWith("TimeStamp=")));
}
function rawCipher(raw: Buffer) {
  const cipher = crypto.createCipheriv("aes-256-cbc", KEY, IV);
  cipher.setAutoPadding(false);
  return Buffer.concat([cipher.update(raw), cipher.final()]).toString("hex");
}
function replaceCipher(value: Record<string, string>, TradeInfo: string) {
  return { ...value, TradeInfo, TradeSha: buildTradeSha(TradeInfo, KEY, IV) };
}

beforeAll(async () => {
  const app = express(); app.use(appPaymentHandoffRouter);
  server = await new Promise<http.Server>(resolve => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  port = (server.address() as { port: number }).port;
});
afterAll(async () => { await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); });
beforeEach(() => {
  Object.assign(settings, { newebpay_merchant_id: MID, newebpay_hash_key: KEY, newebpay_hash_iv: IV, newebpay_mode: "production" });
  mocks.setting.mockReset().mockImplementation(async (key: string) => ({ value: settings[key] }));
  mocks.guard.mockReset();
});
afterEach(() => { vi.restoreAllMocks(); });

describe("real foreground handoff: no DB/provider POST, no helper/AES/route mocks", () => {
  for (const encoded of [false, true]) {
    it(`GET refreshes only 30-minute-old TimeStamp, preserving ${encoded ? "encoded" : "raw legacy"} bytes`, async () => {
      const originalPlain = plain(encoded), original = fields(originalPlain), snapshot = { ...original };
      const signed = token(original), expiresAt = verifyAppPaymentHandoff(signed).expiresAt;
      const lower = Math.floor(Date.now() / 1000), response = await request(signed), upper = Math.floor(Date.now() / 1000);
      expect(response.status).toBe(200);
      const actual = hidden(response.html);
      expect(Object.keys(actual)).toEqual(Object.keys(original));
      for (const name of Object.keys(original).filter(name => !["TradeInfo", "TradeSha"].includes(name))) expect(actual[name]).toBe(original[name]);
      expect(actual.TradeInfo).not.toBe(original.TradeInfo);
      expect(actual.TradeSha).not.toBe(original.TradeSha);
      expect(actual.TradeSha).toBe(buildTradeSha(actual.TradeInfo, KEY, IV));
      assertOnlyTimestamp(originalPlain, decryptAES(actual.TradeInfo, KEY, IV), lower, upper);
      expect(original).toEqual(snapshot);
      expect(verifyAppPaymentHandoff(signed).expiresAt).toBe(expiresAt);
      expect(mocks.setting).toHaveBeenCalledTimes(4);
      expect(mocks.guard).toHaveBeenCalledWith("藍新付款表單交接");
      expect(response.headers["cache-control"]).toBe("no-store, private");
      expect(response.headers["referrer-policy"]).toBe("no-referrer");
      expect(response.headers["x-content-type-options"]).toBe("nosniff");
      expect(response.headers["content-type"]).toContain("text/html");
      const nonce = response.html.match(/<script nonce="([^"]+)">/)![1];
      expect(response.headers["content-security-policy"]).toBe(`default-src 'none'; form-action ${ACTION}; script-src 'nonce-${nonce}'; base-uri 'none'; frame-ancestors 'none'`);
      expect(response.html).toContain(`method="post" action="${ACTION}"`);
      expect(response.html).toContain("&lt;tag&gt; &amp; &quot; &#39;");
      expect(response.html).not.toContain("<tag>");
      expect(response.html.match(/<script\b/g)).toHaveLength(1);
    });
  }
  it("repeated GET keeps the same order and amount without extending original token expiry", async () => {
    let now = Date.now(); vi.spyOn(Date, "now").mockImplementation(() => now);
    const original = fields(), signed = token(original), expiry = verifyAppPaymentHandoff(signed).expiresAt;
    const first = await request(signed); now += 2000;
    const second = await request(signed);
    expect(first.status).toBe(200); expect(second.status).toBe(200);
    const a = decryptAES(hidden(first.html).TradeInfo, KEY, IV), b = decryptAES(hidden(second.html).TradeInfo, KEY, IV);
    expect(timestamp(b) - timestamp(a)).toBe(2);
    for (const text of [a, b]) {
      expect(text).toContain("MerchantOrderNo=RPAPP_SYNTHETIC_1213&Amt=00103");
      expect(text).toContain("&CREDIT=1&");
    }
    expect(verifyAppPaymentHandoff(signed).expiresAt).toBe(expiry);
    mocks.setting.mockClear(); mocks.guard.mockClear(); now = expiry;
    noForm(await request(signed));
    expect(mocks.setting).not.toHaveBeenCalled(); expect(mocks.guard).not.toHaveBeenCalled();
  });
  for (const kind of ["HMAC", "expiry", "HEAD"] as const) {
    it(`${kind} never reads config or enters re-signing`, async () => {
      const now = Date.now(), valid = token(fields(), ACTION, kind === "expiry" ? now - appPaymentHandoffTtlMs : now);
      const signed = kind === "HMAC" ? valid.slice(0, -1) + (valid.endsWith("A") ? "B" : "A") : valid;
      const cipherSpy = vi.spyOn(crypto, "createCipheriv");
      const response = await request(signed, kind === "HEAD" ? "HEAD" : "GET");
      if (kind === "HEAD") {
        expect(response.status).toBe(405); expect(response.headers.allow).toBe("GET");
        expect(response.html).toBe(""); expect(response.headers["cache-control"]).toBe("no-store, private");
      } else noForm(response);
      expect(mocks.setting).not.toHaveBeenCalled(); expect(mocks.guard).not.toHaveBeenCalled();
      expect(cipherSpy).not.toHaveBeenCalled();
    });
  }
  it("rechecks the original expiry after awaited configuration reads", async () => {
    let now = Date.now(); vi.spyOn(Date, "now").mockImplementation(() => now);
    const signed = token(fields(), ACTION, now - appPaymentHandoffTtlMs + 10);
    let release!: () => void, entered!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const started = new Promise<void>(resolve => { entered = resolve; });
    mocks.setting.mockImplementation(async (key: string) => { entered(); await gate; return { value: settings[key] }; });
    const pending = request(signed); await started; now += 11; release();
    noForm(await pending); expect(mocks.setting).toHaveBeenCalledTimes(4);
    expect(() => verifyAppPaymentHandoff(signed)).toThrow();
  });
  it("ECPay passes fields through unchanged without NewebPay config/guard", async () => {
    const original = { MerchantID: "SYNTHETIC_ECPAY", MerchantTradeNo: "SYNTHETIC_1213", CheckMacValue: "UNCHANGED", CustomField1: "中文 +% <tag> & \" '" };
    const actionUrl = "https://payment-stage.ecpay.com.tw/Cashier/AioCheckOut/V5";
    const signed = createAppPaymentHandoff({ gateway: "ecpay", userId: 42, actionUrl, fields: original });
    const response = await request(signed);
    expect(response.status).toBe(200); expect(hidden(response.html)).toEqual(original);
    expect(response.html).toContain(`action="${actionUrl}"`);
    expect(mocks.setting).not.toHaveBeenCalled(); expect(mocks.guard).not.toHaveBeenCalled();
  });
  it("staging guard blocks re-signing before configuration and emits no form", async () => {
    const value = fields(), signed = token(value), cipherSpy = vi.spyOn(crypto, "createCipheriv");
    mocks.guard.mockImplementation(() => { throw new Error("STAGING_MODE synthetic block"); });
    noForm(await request(signed));
    expect(mocks.guard).toHaveBeenCalledTimes(1); expect(mocks.setting).not.toHaveBeenCalled();
    expect(cipherSpy).not.toHaveBeenCalled();
    await expect(prepareNewebpayHandoff(ACTION, value)).rejects.toThrow("STAGING_MODE");
  });
});

describe("real helper preserves data and rejects ambiguous/invalid original forms", () => {
  for (const encoded of [false, true]) {
    it(`helper returns a new envelope and only refreshes timestamp (${encoded ? "encoded" : "raw"})`, async () => {
      const text = plain(encoded), input = fields(text), snapshot = { ...input }, lower = Math.floor(Date.now() / 1000);
      const output = await prepareNewebpayHandoff(ACTION, input);
      assertOnlyTimestamp(text, decryptAES(output.TradeInfo, KEY, IV), lower, Math.floor(Date.now() / 1000));
      expect(output).not.toBe(input); expect(input).toEqual(snapshot);
      expect({ ...output, TradeInfo: input.TradeInfo, TradeSha: input.TradeSha }).toEqual(input);
      expect(output.TradeSha).toBe(buildTradeSha(output.TradeInfo, KEY, IV));
    });
  }
  const mutations: [string, (value: Record<string, string>, text: string) => Record<string, string>][] = [
    ["bad SHA", value => ({ ...value, TradeSha: "0".repeat(64) })],
    ["short SHA", value => ({ ...value, TradeSha: "abc" })],
    ["non-hex ciphertext with matching SHA", value => replaceCipher(value, "gg".repeat(16))],
    ["truncated ciphertext with matching SHA", value => replaceCipher(value, value.TradeInfo.slice(0, -2))],
    ["zero padding with matching SHA", value => replaceCipher(value, rawCipher(Buffer.alloc(32, 0)))],
    ["inconsistent padding with matching SHA", value => replaceCipher(value, rawCipher(Buffer.concat([Buffer.alloc(30, 7), Buffer.from([3, 2])])) )],
    ...["TimeStamp", "MerchantOrderNo", "Amt"].map(name => [`duplicate ${name}`, (_value: Record<string, string>, text: string) => fields(`${text}&${name}=1`)] as [string, (value: Record<string, string>, text: string) => Record<string, string>]),
    ["encoded timestamp key", (_value, text) => fields(text.replace("TimeStamp=", "%54imeStamp="))],
    ["encoded duplicate key", (_value, text) => fields(`${text}&%41mt=103`)],
    ["extra VACC instruction", (_value, text) => fields(`${text}&VACC=1`)],
    ["extra CVS instruction", (_value, text) => fields(`${text}&CVS=1`)],
    ["CREDIT disabled", (_value, text) => fields(text.replace("CREDIT=1", "CREDIT=0"))],
    ["inner version mismatch", (_value, text) => fields(text.replace("Version=2.0", "Version=2.3"))],
    ["outer unsupported version", value => ({ ...value, Version: "9.9" })],
    ["inner merchant mismatch", (_value, text) => fields(text.replace(`MerchantID=${MID}`, "MerchantID=OTHER"))],
    ["outer merchant mismatch", value => ({ ...value, MerchantID: "OTHER" })],
    ["outer EncryptType", value => ({ ...value, EncryptType: "1" })],
    ["wrong response mode", (_value, text) => fields(text.replace("RespondType=JSON", "RespondType=String"))],
    ["invalid timestamp", (_value, text) => fields(text.replace(/TimeStamp=\d+/, "TimeStamp=1.5"))],
    ["invalid order", (_value, text) => fields(text.replace("RPAPP_SYNTHETIC_1213", "order+bad"))],
    ["zero amount", (_value, text) => fields(text.replace("Amt=00103", "Amt=0"))],
    ["unsafe amount", (_value, text) => fields(text.replace("Amt=00103", "Amt=9007199254740992"))],
  ];
  for (const [name, mutate] of mutations) {
    it(`${name}: helper rejects; actual HTTP returns 400 without form`, async () => {
      const text = plain(), invalid = mutate(fields(text), text);
      await expect(prepareNewebpayHandoff(ACTION, invalid)).rejects.toThrow();
      noForm(await request(token(invalid)));
    });
  }
  for (const [name, key, value, action] of [
    ["merchant config", "newebpay_merchant_id", "OTHER", ACTION],
    ["test/production mode mismatch", "newebpay_mode", "test", ACTION],
    ["invalid configured mode", "newebpay_mode", "invalid", "https://ccore.newebpay.com/MPG/mpg_gateway"],
    ["short key", "newebpay_hash_key", "k".repeat(31), ACTION],
    ["long key", "newebpay_hash_key", "k".repeat(33), ACTION],
    ["short IV", "newebpay_hash_iv", "i".repeat(15), ACTION],
    ["long IV", "newebpay_hash_iv", "i".repeat(17), ACTION],
    ["multibyte key length", "newebpay_hash_key", "中".repeat(32), ACTION],
    ["multibyte IV length", "newebpay_hash_iv", "中".repeat(16), ACTION],
  ]) {
    it(`${name}: helper rejects; actual HTTP returns 400 without form`, async () => {
      const input = fields(); settings[key] = value;
      const rejected = await prepareNewebpayHandoff(action, input).then(() => false, () => true);
      const response = await request(token(input, action));
      expect.soft(rejected).toBe(true);
      noForm(response);
    });
  }
});

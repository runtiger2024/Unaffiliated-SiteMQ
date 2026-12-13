import crypto from "node:crypto";
import type { Server } from "node:http";
import { inspect } from "node:util";
import express from "express";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// No real DB, provider, invoice or merchant credentials are loaded by these tests.
const mocks = vi.hoisted(() => ({
  db: {
    getSettingByKey: vi.fn(), getPaymentByMerchantTradeNo: vi.fn(), updatePayment: vi.fn(),
    getOrCreateWallet: vi.fn(), atomicAddBalance: vi.fn(), createTransaction: vi.fn(),
    getShipmentById: vi.fn(), updateShipment: vi.fn(), createNotification: vi.fn(),
  },
  invoice: { autoIssueShipmentInvoice: vi.fn(), autoIssueTopupInvoice: vi.fn() },
  sea: {
    readSeaCallbackReference: vi.fn(), approveSeaCallback: vi.fn(),
    updateSeaCallback: vi.fn(), issueSeaCallbackInvoice: vi.fn(),
  },
}));
vi.mock("./db", () => mocks.db);
vi.mock("./services/autoInvoice", () => mocks.invoice);
vi.mock("./services/seaExpressProviderCallbacks", () => mocks.sea);
import { newebpayCallbackRouter } from "./newebpayCallback";
import { decryptAES, parseNewebpayCallback } from "./services/newebpay";

const KEY = "0123456789abcdef0123456789abcdef";
const IV = "abcdef0123456789";
const MERCHANT = "SYNTHETIC_MERCHANT";
const ORDER = "SYNTHETIC_ORDER_1213";
const TRADE = "SYNTHETIC_TRADE_1213";
const FALLBACK = "https://run-piggy.com";
const routes = ["notify", "return"] as const;
type Route = typeof routes[number];
type Body = Record<string, string>;
const payment = {
  id: 1213, userId: 77, amount: "100.00", status: "pending",
  merchantTradeNo: ORDER, relatedType: "shipment", relatedId: 88, frontendOrigin: null,
};

function signedData(status = "SUCCESS") {
  return { Status: status, MerchantID: MERCHANT, Result: {
    MerchantID: MERCHANT, MerchantOrderNo: ORDER, TradeNo: TRADE,
    Amt: 100, PaymentType: "CREDIT", PayTime: "2026-12-13 14:25:00",
  } };
}

// Independent fixture encoder: explicit bytes, never production encryptAES/padding.
function encode(text: string, padding = 16, corrupt = false): Body {
  const bytes = Buffer.from(text);
  const alignment = (32 - ((bytes.length + padding) % 32)) % 32;
  const plain = Buffer.concat([bytes, Buffer.alloc(alignment, 0x20)]);
  const tail = Buffer.alloc(padding, padding);
  if (corrupt) tail[0] = padding === 32 ? 0x09 : padding - 1;
  const cipher = crypto.createCipheriv("aes-256-cbc", Buffer.from(KEY), Buffer.from(IV));
  cipher.setAutoPadding(false);
  const TradeInfo = Buffer.concat([cipher.update(Buffer.concat([plain, tail])), cipher.final()]).toString("hex");
  const TradeSha = crypto.createHash("sha256")
    .update(`HashKey=${KEY}&${TradeInfo}&HashIV=${IV}`).digest("hex").toUpperCase();
  return { Status: "SUCCESS", MerchantID: MERCHANT, TradeInfo, TradeSha };
}
const fixture = (padding = 16) => encode(JSON.stringify(signedData()), padding);

let server: Server;
let base: string;
let logs: ReturnType<typeof vi.spyOn>[] = [];
beforeAll(async () => {
  const app = express();
  app.use(express.urlencoded({ extended: false }));
  app.use(newebpayCallbackRouter);
  server = await new Promise<Server>((resolve, reject) => {
    const listening = app.listen(0, "127.0.0.1", () => resolve(listening));
    listening.on("error", reject);
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Expected loopback TCP address");
  base = `http://127.0.0.1:${address.port}`;
});
afterAll(async () => {
  if (server) await new Promise<void>((resolve, reject) => {
    server.close(error => error ? reject(error) : resolve());
    server.closeAllConnections();
  });
});
beforeEach(() => {
  vi.resetAllMocks();
  const settings: Record<string, string> = {
    newebpay_merchant_id: MERCHANT, newebpay_hash_key: KEY,
    newebpay_hash_iv: IV, newebpay_mode: "test",
  };
  mocks.db.getSettingByKey.mockImplementation(async (key: string) => ({ value: settings[key] }));
  mocks.db.getPaymentByMerchantTradeNo.mockImplementation(async (order: string) => order === ORDER ? { ...payment } : undefined);
  mocks.db.getShipmentById.mockResolvedValue(undefined); // Do not enter shipment-finance branches.
  mocks.sea.readSeaCallbackReference.mockResolvedValue({ handled: false });
  mocks.sea.updateSeaCallback.mockResolvedValue(false);
  for (const fn of Object.values(mocks.invoice)) fn.mockResolvedValue(undefined);
  logs = ["log", "info", "warn", "error", "debug"].map(method =>
    vi.spyOn(console, method as "log").mockImplementation(() => {}));
});
afterEach(() => { vi.restoreAllMocks(); });

async function post(route: Route, body: Body, headers: Record<string, string> = {}) {
  const response = await fetch(`${base}/api/newebpay/${route}`, {
    method: "POST", redirect: "manual",
    headers: { "Content-Type": "application/x-www-form-urlencoded", ...headers },
    body: new URLSearchParams(body),
  });
  const text = await response.text();
  return { response, text };
}
function noSideEffects() {
  for (const [name, fn] of Object.entries(mocks.db)) {
    if (!name.startsWith("get")) expect(fn, name).not.toHaveBeenCalled();
  }
  expect(mocks.db.getOrCreateWallet).not.toHaveBeenCalled();
  for (const [name, fn] of Object.entries({ ...mocks.invoice, ...mocks.sea })) {
    if (name !== "readSeaCallbackReference") expect(fn, name).not.toHaveBeenCalled();
  }
}
function expectRejected(route: Route, result: Awaited<ReturnType<typeof post>>) {
  noSideEffects();
  if (route === "notify") {
    expect(result.response.status).toBe(200);
    expect(result.text).toBe("FAIL");
  } else {
    expect(result.response.status).toBe(302);
    const location = new URL(result.response.headers.get("location")!, base);
    expect(location.searchParams.get("status")).not.toBe("success");
  }
}

describe.each(routes)("real NewebPay %s callback over loopback HTTP", route => {
  it.each([1, 16, 17, 31, 32])("accepts authentic %i-byte padding and credits only the matching payment", async padding => {
    const body = fixture(padding);
    const result = await post(route, body);
    expect(mocks.db.updatePayment).toHaveBeenCalledTimes(1);
    expect(mocks.db.updatePayment).toHaveBeenCalledWith(payment.id,
      expect.objectContaining({ status: "paid", newebpayTradeNo: TRADE, paymentGateway: "newebpay" }),
      expect.objectContaining({ gateway: "newebpay", merchantTradeNo: ORDER, providerTradeNo: TRADE, amount: 100 }));
    expect(mocks.db.atomicAddBalance).not.toHaveBeenCalled();
    expect(mocks.db.updateShipment).not.toHaveBeenCalled();
    expect(mocks.sea.approveSeaCallback).not.toHaveBeenCalled();
    expect(mocks.invoice.autoIssueShipmentInvoice).not.toHaveBeenCalled();
    expect(mocks.invoice.autoIssueTopupInvoice).not.toHaveBeenCalled();
    if (route === "notify") expect(result.text).toBe("OK");
    else {
      expect(result.response.status).toBe(302);
      const url = new URL(result.response.headers.get("location")!);
      expect(url.origin).toBe(FALLBACK);
      expect(url.searchParams.get("status")).toBe("success");
      expect(url.searchParams.get("type")).toBe("shipment");
      expect(url.searchParams.get("tradeNo")).toBe(ORDER);
    }
  });

  it.each([16, 32])("rejects malformed %i-byte padding even with a correct TradeSha", async padding => {
    // For 32, a tab replaces one space: trim()/length-only unpadding would still accept the JSON.
    const body = encode(JSON.stringify(signedData()), padding, true);
    expectRejected(route, await post(route, body));
  });

  it("rejects wrong SHA without any financial write", async () => {
    const body = fixture();
    body.TradeSha = "0".repeat(64);
    expectRejected(route, await post(route, body));
  });

  it("checks SHA before attempting AES decryption", async () => {
    const decrypt = vi.spyOn(crypto, "createDecipheriv");
    const body = { ...fixture(), TradeInfo: "00", TradeSha: "0".repeat(64) };
    expectRejected(route, await post(route, body));
    expect(decrypt).not.toHaveBeenCalled();
  });

  it.each([["SUCCESS", "FAIL"], ["FAIL", "SUCCESS"]])("rejects outer %s versus signed %s", async (outer, inner) => {
    const body = encode(JSON.stringify(signedData(inner)));
    body.Status = outer;
    expectRejected(route, await post(route, body));
  });

  it.each(["outer", "signed", "result"])("rejects a present mismatched %s merchant", async where => {
    const data = signedData();
    if (where === "signed") data.MerchantID = "OTHER_SYNTHETIC_MERCHANT";
    if (where === "result") data.Result.MerchantID = "OTHER_SYNTHETIC_MERCHANT";
    const body = encode(JSON.stringify(data));
    if (where === "outer") body.MerchantID = "OTHER_SYNTHETIC_MERCHANT";
    expectRejected(route, await post(route, body));
  });

  it.each(["null", "[]", "true", "\"not-an-object\"", "{broken"])("rejects signed non-object/invalid JSON: %s", async text => {
    expectRejected(route, await post(route, encode(text)));
  });
});

describe("real parser fails closed", () => {
  it("decodes actual 32 trailing 0x20 padding bytes", async () => {
    const body = fixture(32);
    expect(JSON.parse(decryptAES(body.TradeInfo, KEY, IV))).toEqual(signedData());
    expect(await parseNewebpayCallback(body)).toMatchObject({
      isValid: true, status: "SUCCESS", merchantOrderNo: ORDER, tradeNo: TRADE, amt: 100,
    });
  });
  it.each([16, 32])("returns isValid=false for malformed %i-byte padding with valid SHA", async padding => {
    const body = encode(JSON.stringify(signedData()), padding, true);
    await expect(parseNewebpayCallback(body)).resolves.toMatchObject({ isValid: false });
  });
  it.each([0, 33, 48])("rejects out-of-range padding %i", async padding => {
    const body = fixture(padding);
    expect(() => decryptAES(body.TradeInfo, KEY, IV)).toThrow();
    expect(await parseNewebpayCallback(body)).toMatchObject({ isValid: false });
  });
  it.each(["null", "[]", "true", "{broken"])("returns isValid=false, without throwing, for %s", async text => {
    await expect(parseNewebpayCallback(encode(text))).resolves.toMatchObject({ isValid: false });
  });
  it("does not expose decrypted identifiers from a wrong-SHA payload", async () => {
    const body = { ...fixture(), TradeSha: "0".repeat(64) };
    expect(await parseNewebpayCallback(body)).toMatchObject({ isValid: false, merchantOrderNo: "", tradeNo: "" });
  });
});

describe("Return redirect trust boundary", () => {
  it.each([null, "https://evil.invalid", "https://run-piggy.com.evil.invalid"])("ignores malicious Referer/Origin and unsafe stored origin %s", async frontendOrigin => {
    mocks.db.getPaymentByMerchantTradeNo.mockResolvedValue({ ...payment, frontendOrigin });
    const { response } = await post("return", fixture(), {
      Referer: "https://evil.invalid/collect", Origin: "https://also-evil.invalid",
      "X-Forwarded-Host": "forwarded-evil.invalid",
    });
    expect(response.status).toBe(302);
    const url = new URL(response.headers.get("location")!);
    expect(url.origin).toBe(FALLBACK);
    expect(url.pathname).toBe("/payment/result");
  });
  it("keeps failed callbacks on the fixed safe frontend as well", async () => {
    const { response } = await post("return", { ...fixture(), TradeSha: "0".repeat(64) }, {
      Referer: "https://evil.invalid/collect",
    });
    expect(new URL(response.headers.get("location")!).origin).toBe(FALLBACK);
    noSideEffects();
  });
});

describe("Notify logging boundary", () => {
  it.each([false, true])("never logs raw body, ciphertext, SHA or keys (wrong SHA=%s)", async wrongSha => {
    const body: Body = { ...fixture(), RawBodyCanary: "SYNTHETIC_RAW_BODY_CANARY_1213" };
    if (wrongSha) body.TradeSha = "0".repeat(64);
    await post("notify", body);
    const output = logs.flatMap(spy => spy.mock.calls).map(args => inspect(args, { depth: 8 })).join("\n");
    for (const secret of [body.RawBodyCanary, body.TradeInfo, body.TradeInfo.slice(0, 20), body.TradeSha, KEY, IV]) {
      expect(output).not.toContain(secret);
    }
    if (wrongSha) noSideEffects();
  });
});

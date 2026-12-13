import crypto from "node:crypto";
import { ENV } from "../_core/env";

const HANDOFF_TTL_MS = 10 * 60 * 1000;
const MAX_FIELDS = 32;
const MAX_FIELD_VALUE_LENGTH = 4_096;
const SAFE_FIELD_NAME = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;

export type AppPaymentGateway = "ecpay" | "newebpay";

export type AppPaymentHandoff = {
  gateway: AppPaymentGateway;
  actionUrl: string;
  fields: Record<string, string>;
  expiresAt: number;
};

type SignedAppPaymentHandoff = AppPaymentHandoff & {
  version: 1;
  userId: number;
};

function requireSigningSecret(secret: string) {
  if (!secret) throw new Error("付款 handoff 簽章設定未完成");
  return secret;
}

function encode(value: unknown) {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

function decode(value: string) {
  return JSON.parse(Buffer.from(value, "base64url").toString("utf8")) as unknown;
}

function sign(payload: string, secret: string) {
  return crypto.createHmac("sha256", secret).update(payload).digest("base64url");
}

function validateForm(gateway: AppPaymentGateway, actionUrl: string, fields: Record<string, string>) {
  const url = new URL(actionUrl);
  const hosts = gateway === "ecpay" ? ["payment.ecpay.com.tw", "payment-stage.ecpay.com.tw"] : gateway === "newebpay" ? ["core.newebpay.com", "ccore.newebpay.com"] : [];
  const path = gateway === "ecpay" ? "/Cashier/AioCheckOut/V5" : "/MPG/mpg_gateway";
  if (url.protocol !== "https:" || !hosts.includes(url.hostname) || url.pathname !== path || url.port || url.username || url.password || url.search || url.hash) throw new Error("付款網址無效");
  if (!fields || typeof fields !== "object" || Array.isArray(fields)) throw new Error("付款表單欄位無效");
  const entries = Object.entries(fields);
  if (!entries.length || entries.length > MAX_FIELDS) throw new Error("付款表單欄位無效");
  for (const [name, value] of entries) {
    if (!SAFE_FIELD_NAME.test(name) || typeof value !== "string" || value.length > MAX_FIELD_VALUE_LENGTH) {
      throw new Error("付款表單欄位無效");
    }
  }
}

export function createAppPaymentHandoff(
  input: { gateway: AppPaymentGateway; userId: number; actionUrl: string; fields: Record<string, string> },
  secret = ENV.cookieSecret,
  now = Date.now()
) {
  if (!Number.isSafeInteger(input.userId) || input.userId < 1) throw new Error("付款使用者無效");
  validateForm(input.gateway, input.actionUrl, input.fields);
  const payload: SignedAppPaymentHandoff = {
    version: 1,
    gateway: input.gateway,
    userId: input.userId,
    actionUrl: input.actionUrl,
    fields: input.fields,
    expiresAt: now + HANDOFF_TTL_MS,
  };
  const encoded = encode(payload);
  return `${encoded}.${sign(encoded, requireSigningSecret(secret))}`;
}

export function verifyAppPaymentHandoff(token: string, secret = ENV.cookieSecret, now = Date.now()): AppPaymentHandoff {
  const [encoded, signature, extra] = token.split(".");
  if (!encoded || !signature || extra) throw new Error("付款連結格式無效");
  const expected = Buffer.from(sign(encoded, requireSigningSecret(secret)));
  const received = Buffer.from(signature);
  if (expected.length !== received.length || !crypto.timingSafeEqual(expected, received)) throw new Error("付款連結驗證失敗");

  let payload: SignedAppPaymentHandoff;
  try {
    payload = decode(encoded) as SignedAppPaymentHandoff;
  } catch {
    throw new Error("付款連結格式無效");
  }
  if (payload.version !== 1 || !["ecpay", "newebpay"].includes(payload.gateway) || !Number.isSafeInteger(payload.userId) || payload.userId < 1 || !Number.isFinite(payload.expiresAt) || payload.expiresAt <= now) {
    throw new Error("付款連結已過期或無效");
  }
  validateForm(payload.gateway, payload.actionUrl, payload.fields);
  return { gateway: payload.gateway, actionUrl: payload.actionUrl, fields: payload.fields, expiresAt: payload.expiresAt };
}

/** Server-only identity for the original-payment fence; never trust an unverified payload. */
export function verifyAppPaymentHandoffOwner(token: string, secret = ENV.cookieSecret, now = Date.now()): number {
  verifyAppPaymentHandoff(token, secret, now);
  const payload = decode(token.split(".")[0]) as SignedAppPaymentHandoff;
  return payload.userId;
}

export const appPaymentHandoffTtlMs = HANDOFF_TTL_MS;

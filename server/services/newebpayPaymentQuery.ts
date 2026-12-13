import crypto from "node:crypto";
import type { NewebpayRefundTransport } from "./newebpayRefund";

export interface NewebpayPaymentIdentity {
  merchantId: string;
  mode: "test" | "production";
  merchantTradeNo: string;
  amountMoneyCents: number;
  tradeNo?: string;
}

export interface NewebpayPaymentQueryResult extends NewebpayPaymentIdentity {
  outcome:
    | "PAID"
    | "UNPAID"
    | "FAILED"
    | "CANCELLED"
    | "REFUNDED"
    | "NOT_FOUND"
    | "UNKNOWN";
  tradeNo?: string;
  tradeStatus?: string;
  closeStatus?: string;
  backStatus?: string;
  responseHash: string;
  checkedAt: string;
}

export interface NewebpayPaymentQueryConfig {
  merchantId: string;
  hashKey: string;
  hashIV: string;
  mode: "test" | "production";
}

const sha256 = (raw: string) =>
  crypto.createHash("sha256").update(raw, "utf8").digest("hex");
const record = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const matches = (value: unknown, pattern: RegExp): value is string =>
  typeof value === "string" && pattern.test(value);
const state = (value: unknown): string | undefined =>
  (typeof value === "string" || typeof value === "number") &&
  /^[0-9]$/.test(String(value))
    ? String(value)
    : undefined;
const creditMethods = new Set([
  "CREDIT",
  "FOREIGN",
  "NTCB",
  "UNIONPAY",
  "APPLEPAY",
  "GOOGLEPAY",
  "SAMSUNGPAY",
]);
const closeAndBackStates = new Set(["0", "1", "2", "3"]);
const outcomes: Record<string, NewebpayPaymentQueryResult["outcome"]> = {
  "0": "UNPAID",
  "1": "PAID",
  "2": "FAILED",
  "3": "CANCELLED",
  "6": "REFUNDED",
};

function validateConfig(config: NewebpayPaymentQueryConfig) {
  if (
    !config ||
    !matches(config.merchantId, /^[A-Za-z0-9]{1,15}$/) ||
    typeof config.hashKey !== "string" ||
    Buffer.byteLength(config.hashKey, "utf8") !== 32 ||
    typeof config.hashIV !== "string" ||
    Buffer.byteLength(config.hashIV, "utf8") !== 16 ||
    !["test", "production"].includes(config.mode)
  ) {
    throw new Error("NEWEBPAY_PAYMENT_QUERY_CONFIG_REQUIRED");
  }
  // MS and MS5 are valid current merchant prefixes, not test placeholders.
}

function snapshotIdentity(
  input: NewebpayPaymentIdentity,
  config: NewebpayPaymentQueryConfig
): NewebpayPaymentIdentity {
  if (
    !input ||
    input.merchantId !== config.merchantId ||
    input.mode !== config.mode ||
    !matches(input.merchantTradeNo, /^[A-Za-z0-9_]{1,30}$/) ||
    !Number.isSafeInteger(input.amountMoneyCents) ||
    input.amountMoneyCents <= 0 ||
    input.amountMoneyCents % 100 !== 0 ||
    input.amountMoneyCents / 100 > 9999999999 ||
    (input.tradeNo !== undefined && !matches(input.tradeNo, /^[0-9]{1,20}$/))
  ) {
    throw new Error("NEWEBPAY_PAYMENT_QUERY_ORIGINAL_IDENTITY_REQUIRED");
  }
  // Select fields rather than spreading caller input, and snapshot before awaiting IO.
  return Object.freeze({
    merchantId: input.merchantId,
    mode: input.mode,
    merchantTradeNo: input.merchantTradeNo,
    amountMoneyCents: input.amountMoneyCents,
    ...(input.tradeNo === undefined ? {} : { tradeNo: input.tradeNo }),
  });
}

/**
 * Read-only QueryTradeInfo 1.3; never calls Cancel/Close or changes local state.
 * Protocol: NewebPay NDNF-1.2.6 §§4.1.5–4.1.6, 4.3, 5.
 * The injected refund-compatible transport owns HTTP encoding/timeout; no retries.
 * UNKNOWN covers HTTP, timeout, JSON, identity, checksum and unsupported-state failures.
 * An empty-response SHA-256 marks transport failure with no response, not provider proof.
 * UNPAID/FAILED/NOT_FOUND are observations ONLY, never authority to release a reservation:
 * an old external checkout may still be payable. PAID also implies no terminal state.
 */
export function createNewebpayPaymentQueryProvider(
  config: NewebpayPaymentQueryConfig,
  transport: NewebpayRefundTransport,
  clock: () => Date = () => new Date()
) {
  validateConfig(config);
  const frozenConfig = Object.freeze({
    merchantId: config.merchantId,
    hashKey: config.hashKey,
    hashIV: config.hashIV,
    mode: config.mode,
  });
  const base =
    frozenConfig.mode === "production"
      ? "https://core.newebpay.com"
      : "https://ccore.newebpay.com";

  async function query(
    input: NewebpayPaymentIdentity
  ): Promise<NewebpayPaymentQueryResult> {
    const identity = snapshotIdentity(input, frozenConfig);
    const amount = String(identity.amountMoneyCents / 100);
    const sorted = new URLSearchParams({
      Amt: amount,
      MerchantID: identity.merchantId,
      MerchantOrderNo: identity.merchantTradeNo,
    }).toString();
    const params: Record<string, string> = {
      MerchantID: identity.merchantId,
      Version: "1.3",
      RespondType: "JSON",
      CheckValue: sha256(
        `IV=${frozenConfig.hashIV}&${sorted}&Key=${frozenConfig.hashKey}`
      ).toUpperCase(),
      TimeStamp: String(Math.floor(clock().getTime() / 1000)),
      MerchantOrderNo: identity.merchantTradeNo,
      Amt: amount,
    };
    // Official §4.3.1: composite merchants require this source selector.
    if (identity.merchantId.startsWith("MS5")) params.Gateway = "Composite";

    let responseHash = sha256("");
    const safeResult = (
      outcome: NewebpayPaymentQueryResult["outcome"]
    ): NewebpayPaymentQueryResult => ({
      ...identity,
      outcome,
      responseHash,
      checkedAt: clock().toISOString(),
    });
    try {
      const response = await transport.post(
        `${base}/API/QueryTradeInfo`,
        params
      );
      if (typeof response.raw !== "string") return safeResult("UNKNOWN");
      responseHash = sha256(response.raw);
      if (
        response.ok !== true ||
        Buffer.byteLength(response.raw, "utf8") > 65536
      )
        return safeResult("UNKNOWN");
      const body: unknown = JSON.parse(response.raw);
      if (!record(body)) return safeResult("UNKNOWN");
      if (body.Status !== "SUCCESS") {
        // Official §5: TRA20002 = 查無交易資料. This unsigned observation is NOT release authority.
        // TRA10021 is ambiguous (also non-credit); MPG/other API codes must not be guessed.
        return safeResult(body.Status === "TRA20002" ? "NOT_FOUND" : "UNKNOWN");
      }
      const result: unknown =
        typeof body.Result === "string" ? JSON.parse(body.Result) : body.Result;
      if (!record(result)) return safeResult("UNKNOWN");
      const amt = result.Amt;
      if (
        result.MerchantID !== identity.merchantId ||
        result.MerchantOrderNo !== identity.merchantTradeNo ||
        !(
          (typeof amt === "number" && Number.isSafeInteger(amt)) ||
          (typeof amt === "string" && /^[1-9][0-9]*$/.test(amt))
        ) ||
        String(amt) !== amount ||
        !matches(result.TradeNo, /^[0-9]{1,20}$/) ||
        (identity.tradeNo !== undefined && result.TradeNo !== identity.tradeNo)
      ) {
        return safeResult("UNKNOWN");
      }
      const responseFields = new URLSearchParams({
        Amt: amount,
        MerchantID: identity.merchantId,
        MerchantOrderNo: identity.merchantTradeNo,
        TradeNo: result.TradeNo,
      }).toString();
      const expected = sha256(
        `HashIV=${frozenConfig.hashIV}&${responseFields}&HashKey=${frozenConfig.hashKey}`
      ).toUpperCase();
      if (
        !matches(result.CheckCode, /^[A-Fa-f0-9]{64}$/) ||
        !crypto.timingSafeEqual(
          Buffer.from(expected, "hex"),
          Buffer.from(result.CheckCode, "hex")
        )
      ) {
        return safeResult("UNKNOWN");
      }
      const tradeStatus = state(result.TradeStatus);
      const closeStatus = state(result.CloseStatus);
      const backStatus = state(result.BackStatus);
      if (
        result.PaymentType !== "CREDIT" ||
        typeof result.PaymentMethod !== "string" ||
        !creditMethods.has(result.PaymentMethod) ||
        !tradeStatus ||
        !Object.hasOwn(outcomes, tradeStatus) ||
        !closeStatus ||
        !closeAndBackStates.has(closeStatus) ||
        !backStatus ||
        !closeAndBackStates.has(backStatus)
      ) {
        return safeResult("UNKNOWN");
      }
      // CheckCode authenticates only the four official identity fields, not the entire response.
      // Never expose raw response, signatures, card/buyer data, or inferred financial authority.
      return {
        ...safeResult(outcomes[tradeStatus]),
        tradeNo: result.TradeNo,
        tradeStatus,
        closeStatus,
        backStatus,
      };
    } catch {
      // Never leak a transport exception or JSON parser message containing provider/card data.
      return safeResult("UNKNOWN");
    }
  }
  return { query };
}

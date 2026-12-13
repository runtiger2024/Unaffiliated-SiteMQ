import { buildTradeSha, decryptAES, encryptAES, getNewebpayConfig, verifyTradeSha } from "./newebpay";
import { assertExternalEffectAllowed } from "../_core/staging";

const allowed = new Set([
  "MerchantID", "RespondType", "TimeStamp", "Version", "MerchantOrderNo", "Amt",
  "ItemDesc", "Email", "ReturnURL", "NotifyURL", "CREDIT", "ClientBackURL",
]);

/**
 * A handoff may outlive NewebPay's 120-second request timestamp. Prepare the
 * SAME signed credit-card order at the actual foreground handoff. No provider
 * request, payment write, new order number or new attempt is performed.
 */
export async function prepareNewebpayHandoff(
  actionUrl: string,
  fields: Record<string, string>,
): Promise<Record<string, string>> {
  assertExternalEffectAllowed("藍新付款表單交接");
  const config = await getNewebpayConfig();
  if (!["test", "production"].includes(config.mode) ||
      actionUrl !== config.gatewayUrl || !config.merchantId ||
      Buffer.byteLength(config.hashKey, "utf8") !== 32 ||
      Buffer.byteLength(config.hashIV, "utf8") !== 16 ||
      fields.MerchantID !== config.merchantId ||
      !["2.0", "2.3"].includes(fields.Version) ||
      (fields.EncryptType !== undefined && fields.EncryptType !== "0") ||
      typeof fields.TradeInfo !== "string" || typeof fields.TradeSha !== "string" ||
      !/^[a-fA-F0-9]{64}$/.test(fields.TradeSha) ||
      !verifyTradeSha(fields.TradeInfo, fields.TradeSha, config.hashKey, config.hashIV)) {
    throw new Error("NEWEBPAY_ORIGINAL_FORM_INVALID");
  }
  const plaintext = decryptAES(fields.TradeInfo, config.hashKey, config.hashIV);
  const parts = plaintext.split("&");
  const values = new Map<string, string>();
  for (const part of parts) {
    const separator = part.indexOf("=");
    const name = part.slice(0, separator);
    if (separator < 1 || !allowed.has(name) || values.has(name)) {
      throw new Error("NEWEBPAY_ORIGINAL_FORM_INVALID");
    }
    values.set(name, part.slice(separator + 1));
  }
  const amount = values.get("Amt") ?? "";
  if (values.get("MerchantID") !== fields.MerchantID ||
      values.get("Version") !== fields.Version || values.get("RespondType") !== "JSON" ||
      values.get("CREDIT") !== "1" || !values.get("ItemDesc") ||
      !values.get("ReturnURL") || !values.get("NotifyURL") ||
      !/^[A-Za-z0-9_]{1,30}$/.test(values.get("MerchantOrderNo") ?? "") ||
      !/^[0-9]+$/.test(amount) || !Number.isSafeInteger(Number(amount)) || Number(amount) < 1 ||
      !/^[0-9]+$/.test(values.get("TimeStamp") ?? "") ||
      !Number.isSafeInteger(Number(values.get("TimeStamp")))) {
    throw new Error("NEWEBPAY_ORIGINAL_FORM_INVALID");
  }
  // Only replace the unique raw timestamp field. Preserve every other byte,
  // including older unencoded values, field order and existing callback URLs.
  const now = String(Math.floor(Date.now() / 1000));
  const refreshed = parts.map(part => part.startsWith("TimeStamp=") ? `TimeStamp=${now}` : part).join("&");
  const TradeInfo = encryptAES(refreshed, config.hashKey, config.hashIV);
  return { ...fields, TradeInfo, TradeSha: buildTradeSha(TradeInfo, config.hashKey, config.hashIV) };
}

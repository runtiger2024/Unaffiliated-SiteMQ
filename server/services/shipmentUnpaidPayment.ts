import { createHash } from "node:crypto";
import { asc, eq, inArray } from "drizzle-orm";
import {
  packages,
  systemSettings,
  type Package,
  type Payment,
  type Shipment,
  type ShipmentStatusEvent,
} from "../../drizzle/schema";
import type { ShipmentTx } from "./shipmentCompletion";
import { decimalUnits } from "../../shared/mallV397Pricing";
import { decryptAES, verifyTradeSha } from "./newebpay";
import { cashHash, cashShipmentFingerprint } from "./cashWalletMath";
import type {
  NewebpayPaymentIdentity,
  NewebpayPaymentQueryResult,
} from "./newebpayPaymentQuery";
import type { ProviderClosureEvidence } from "../../shared/shipmentCancellation";

export const unpaidHash = (v: unknown) =>
  createHash("sha256").update(JSON.stringify(v)).digest("hex");
const obj = (v: unknown): Record<string, any> =>
  v && typeof v === "object" && !Array.isArray(v)
    ? (v as Record<string, any>)
    : {};
const invalid = (): never => {
  throw Error("原藍新付款身分或金額不一致，請財務核對；未取消、未釋回包裹");
};
export type OriginalUnpaidIdentity = NewebpayPaymentIdentity & {
  paymentId: number;
  intentId: number;
  formHash: string;
};

/** Same immutable array and stable hash as shipmentCashier.parseIntent. Do not use
 * unpaidHash: JSON property order is not preserved by PostgreSQL jsonb. Legacy
 * receipt-only intents without sourceIdentity cannot authorize unpaid release. */
function validateOriginalIntent(
  row: Shipment,
  p: Payment,
  e: ShipmentStatusEvent,
  parcels: Package[]
): void {
  const m = obj(e.metadata),
    a = obj(m.sourceIdentity),
    hex = (v: unknown) => typeof v === "string" && /^[a-f0-9]{64}$/.test(v);
  if (
    e.shipmentId !== row.id ||
    e.dedupeKey !== "app_cashier_v1_original_payment" ||
    typeof m.operationKey !== "string" ||
    !/^[A-Za-z0-9_-]{16,128}$/.test(m.operationKey) ||
    !hex(m.requestHash) ||
    !hex(m.sourceHash) ||
    !hex(m.identityHash) ||
    m.identityHash !==
      cashHash([
        m.version,
        m.actorId,
        m.shipmentId,
        m.paymentId,
        m.merchantTradeNo,
        m.method,
        m.expectedRevision,
        m.revision,
        m.baseCents,
        m.feeCents,
        m.totalCents,
        m.operationKey,
        m.requestHash,
        m.sourceHash,
        ...(m.sourceIdentity
          ? [m.originalMerchantTradeNo, m.savedPaymentNo, m.sourceIdentity]
          : []),
      ]) ||
    !Number.isSafeInteger(m.revision) ||
    m.revision !== e.shipmentRevision ||
    !Number.isSafeInteger(m.expectedRevision) ||
    m.expectedRevision < 1 ||
    m.expectedRevision !== m.revision - 1 ||
    m.revision > row.revision ||
    !Number.isSafeInteger(m.paymentId) ||
    m.paymentId < 1 ||
    ![m.baseCents, m.feeCents, m.totalCents].every(
      n => typeof n === "string" && /^(0|[1-9]\d*)$/.test(n)
    ) ||
    BigInt(m.baseCents) + BigInt(m.feeCents) !== BigInt(m.totalCents) ||
    a.version !== 1 ||
    a.shipmentId !== row.id ||
    a.shipmentNo !== row.shipmentNo ||
    a.paymentId !== p.id ||
    a.actorId !== row.userId ||
    a.originalMerchantTradeNo !== m.originalMerchantTradeNo ||
    a.currentProviderMerchantTradeNo !== m.merchantTradeNo ||
    m.savedPaymentNo !== m.merchantTradeNo ||
    a.originalAmountCents !== m.baseCents ||
    a.originalPaymentMethod !== "transfer" ||
    ![null, "transfer", "ecpay"].includes(a.originalPaymentGateway) ||
    a.originalShipmentPaymentMethod !== "TRANSFER" ||
    a.originalPaymentSurchargeCents !== "0" ||
    ![null, "0", "0.0", "0.00"].includes(a.originalPaymentSurchargeValue) ||
    a.originalRevision !== m.expectedRevision ||
    !hex(a.originalSourceHash) ||
    typeof a.originalMerchantTradeNo !== "string" ||
    (a.originalMerchantTradeNo !== m.merchantTradeNo &&
      (a.originalMerchantTradeNo !== `TRANSFER-${a.shipmentNo}` ||
        m.merchantTradeNo !== `RPAPP${p.id.toString(36).toUpperCase()}`)) ||
    !parcels.length ||
    parcels.length !== row.packageCount ||
    parcels.some(
      parcel =>
        parcel.userId !== row.userId || parcel.warehouseId !== row.warehouseId
    ) ||
    m.sourceHash !== cashHash([cashShipmentFingerprint(row), parcels]) ||
    a.originalSourceHash !==
      cashHash([
        cashShipmentFingerprint({
          ...row,
          paymentMethod: a.originalShipmentPaymentMethod,
          paymentSurcharge: a.originalPaymentSurchargeValue,
        }),
        parcels,
      ])
  )
    invalid();
  // Revision is intentionally not part of cashShipmentFingerprint: submitting and
  // reviewing cancellation bumps it without changing the original checkout source.
}

/** Under the same shipment/payment mutex. Configuration and original encrypted form
 * must agree; a current merchant number alone is not historical merchant evidence. */
export async function originalUnpaidIdentityTx(
  tx: ShipmentTx,
  row: Shipment,
  ps: Payment[],
  events: ShipmentStatusEvent[]
): Promise<OriginalUnpaidIdentity> {
  const intentRows = events.filter(e => e.action === "APP_CASHIER_INTENT");
  if (ps.length !== 1 || intentRows.length !== 1) invalid();
  const p = ps[0],
    e = intentRows[0],
    m = obj(e.metadata),
    form = obj(m.form),
    fields = obj(form.fields);
  if (
    p.relatedType !== "shipment" ||
    p.relatedId !== row.id ||
    p.userId !== row.userId ||
    p.paymentGateway !== "newebpay" ||
    !["credit_card", "newebpay_credit"].includes(p.paymentMethod) ||
    !["pending", "failed", "expired"].includes(p.status) ||
    p.paymentDate ||
    Number(p.refundAmount ?? 0) !== 0 ||
    p.ecpayTradeNo ||
    p.sinopacPayToken ||
    p.bankCode ||
    p.vAccount ||
    p.paymentNo ||
    p.barcode1 ||
    p.barcode2 ||
    p.barcode3 ||
    p.expireDate ||
    p.ecpayResponse ||
    p.sinopacResponse ||
    row.paymentMethod !== "NEWEBPAY_CREDIT" ||
    row.transactionId ||
    row.paymentProof ||
    e.userId !== row.userId ||
    e.actorUserId !== row.userId ||
    e.source !== "app_cashier_v1" ||
    m.version !== 1 ||
    m.shipmentId !== row.id ||
    m.actorId !== row.userId ||
    m.paymentId !== p.id ||
    m.method !== "newebpay" ||
    !["READY", "UNKNOWN", "DISPATCHING"].includes(m.state) ||
    m.merchantTradeNo !== p.merchantTradeNo ||
    !/^[A-Za-z0-9_]{1,30}$/.test(p.merchantTradeNo)
  )
    invalid();
  const amount = Number(decimalUnits(p.amount, 2, 10));
  if (
    !Number.isSafeInteger(amount) ||
    amount <= 0 ||
    amount % 100 ||
    m.totalCents !== String(amount) ||
    decimalUnits(String(row.totalCost), 2, 10) +
      decimalUnits(String(row.paymentSurcharge ?? 0), 2, 10) !==
      BigInt(amount) ||
    String(m.baseCents) !==
      decimalUnits(String(row.totalCost), 2, 10).toString() ||
    String(m.feeCents) !==
      decimalUnits(String(row.paymentSurcharge ?? 0), 2, 10).toString()
  )
    invalid();
  const parcels = await tx
    .select()
    .from(packages)
    .where(eq(packages.shipmentId, row.id))
    .orderBy(asc(packages.id))
    .for("share");
  validateOriginalIntent(row, p, e, parcels);
  const values = await tx
    .select()
    .from(systemSettings)
    .where(
      inArray(systemSettings.key, [
        "newebpay_merchant_id",
        "newebpay_hash_key",
        "newebpay_hash_iv",
        "newebpay_mode",
      ])
    )
    .orderBy(asc(systemSettings.id))
    .for("share");
  const config = Object.fromEntries(values.map(v => [v.key, v.value]));
  const mid = config.newebpay_merchant_id,
    key = config.newebpay_hash_key,
    iv = config.newebpay_hash_iv,
    mode = config.newebpay_mode;
  if (
    typeof mid !== "string" ||
    !/^[A-Za-z0-9]{1,15}$/.test(mid) ||
    mid.startsWith("MS5") ||
    typeof key !== "string" ||
    Buffer.byteLength(key) !== 32 ||
    typeof iv !== "string" ||
    Buffer.byteLength(iv) !== 16 ||
    !["production", "test"].includes(mode) ||
    fields.MerchantID !== mid ||
    form.actionUrl !==
      (mode === "production"
        ? "https://core.newebpay.com/MPG/mpg_gateway"
        : "https://ccore.newebpay.com/MPG/mpg_gateway") ||
    typeof fields.TradeInfo !== "string" ||
    typeof fields.TradeSha !== "string" ||
    !verifyTradeSha(fields.TradeInfo, fields.TradeSha, key, iv)
  )
    invalid();
  const plain = new URLSearchParams(decryptAES(fields.TradeInfo, key, iv));
  for (const name of [
    "MerchantID",
    "MerchantOrderNo",
    "Amt",
    "CREDIT",
    "TimeStamp",
    "Version",
    "RespondType",
  ])
    if (plain.getAll(name).length !== 1) invalid();
  if (
    plain.get("MerchantID") !== mid ||
    plain.get("MerchantOrderNo") !== p.merchantTradeNo ||
    !/^\d+$/.test(plain.get("Amt") ?? "") ||
    Number(plain.get("Amt")) * 100 !== amount ||
    plain.get("CREDIT") !== "1" ||
    plain.get("RespondType") !== "JSON" ||
    !["2.0", "2.3"].includes(plain.get("Version") ?? "")
  )
    invalid();
  return {
    merchantId: mid,
    mode,
    merchantTradeNo: p.merchantTradeNo,
    amountMoneyCents: amount,
    ...(p.newebpayTradeNo ? { tradeNo: p.newebpayTradeNo } : {}),
    paymentId: p.id,
    intentId: e.id,
    formHash: unpaidHash(form),
  };
}
export function validProviderClosure(
  value: ProviderClosureEvidence | undefined,
  now: Date
): boolean {
  if (!value) return false;
  const at = Date.parse(value.confirmedAt);
  return (
    value.confirmed === true &&
    value.scope === "ALL_PAYMENT_SESSIONS" &&
    typeof value.reference === "string" &&
    value.reference.trim().length >= 4 &&
    value.reference.trim().length <= 200 &&
    typeof value.evidence === "string" &&
    value.evidence.trim().length >= 30 &&
    value.evidence.trim().length <= 1000 &&
    Number.isFinite(at) &&
    at <= now.getTime() &&
    at >= now.getTime() - 30 * 24 * 60 * 60 * 1000
  );
}
/** Query 0/2/not-found and local token expiry NEVER establish provider closure.
 * The manual route is an explicit, audited full-admin attestation of provider written closure. */
export function unpaidReleaseAllowed(
  result: NewebpayPaymentQueryResult,
  closure?: ProviderClosureEvidence
): boolean {
  return (
    result.outcome === "CANCELLED" ||
    (!!closure && ["UNPAID", "FAILED"].includes(result.outcome))
  );
}

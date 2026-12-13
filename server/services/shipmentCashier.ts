import { createHmac, timingSafeEqual } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { and, asc, eq, inArray } from "drizzle-orm";
import {
  packages,
  payments,
  shipments,
  shipmentStatusEvents,
  systemSettings,
  users,
  type Shipment,
} from "../../drizzle/schema";
import { withTransaction } from "../db";
import { ENV } from "../_core/env";
import {
  lockShipmentRow,
  validateShipmentStatusSources,
  hasFullOriginalShipmentPayment,
  type ShipmentTx,
} from "./shipmentCompletion";
import {
  readProofFinancialRows,
  hasExternalPaymentEvidence,
  shipmentProofEligibility,
} from "./v414ProofEligibility";
import { readProofHistory } from "./paymentProofHistory";
import {
  cashHash,
  cashObject,
  cashShipmentFingerprint,
  decimalToCashCents,
  centsToCashDecimal,
  MAX_CENTS,
} from "./cashWalletMath";
import { lockSeaExpressFinancialContext } from "./seaExpressFinancialGuard";
import { validateSeaProofIdentity } from "./seaExpressShipmentFinancial";
import { isV398SeaExpressSnapshot } from "./seaExpressSettlement";
import { assertNoUnresolvedPaymentRefund } from "./paymentWriterSafety";
import { parseClientPaymentFeatureFlags } from "./clientFeatureFlags";
import { createPaymentOrder } from "./ecpay";
import { createNewebpayFormHtml } from "./newebpay";
import {
  createAppPaymentHandoff,
  verifyAppPaymentHandoff,
  type AppPaymentGateway,
} from "./appPaymentHandoff";
import { assertShipmentCancellationOpenTx } from "./shipmentCancellationFence";

const SLOT = "app_cashier_v1_original_payment";
const ACTION = "APP_CASHIER_INTENT";
const SOURCE = "app_cashier_v1";
// Known deployed API and official site only; never request Origin/Host/client origin.
const API = "https://runpiggy-api.onrender.com";
const SITE = "https://run-piggy.com";
const KEY = /^[A-Za-z0-9_-]{16,128}$/;
const HEX = /^[a-f0-9]{64}$/;
const seaReason = "此海快單目前請使用轉帳；線上付款費用待確認";
function fail(
  message: string,
  code:
    | "BAD_REQUEST"
    | "FORBIDDEN"
    | "CONFLICT"
    | "PRECONDITION_FAILED" = "PRECONDITION_FAILED"
): never {
  throw new TRPCError({ code, message });
}
export type CheckoutResult = {
  shipmentId: number;
  paymentId: number;
  revision: number;
  method: AppPaymentGateway;
  baseCents: string;
  feeCents: string;
  totalCents: string;
  operationKey: string;
  state: "ready" | "paid" | "unknown";
  appPaymentHandoff?: { gateway: AppPaymentGateway; url: string };
  replayed: boolean;
};
type Form = { version: 1; actionUrl: string; fields: Record<string, string> };
type Intent = Omit<
  CheckoutResult,
  "appPaymentHandoff" | "replayed" | "state"
> & {
  version: 1;
  actorId: number;
  merchantTradeNo: string;
  expectedRevision: number;
  requestHash: string;
  sourceHash: string;
  identityHash: string;
  state: "DISPATCHING" | "READY" | "UNKNOWN";
  form?: Form;
  originalMerchantTradeNo?: string;
  savedPaymentNo?: string;
  sourceIdentity?: {
    version: 1;
    shipmentId: number;
    shipmentNo: string;
    paymentId: number;
    actorId: number;
    originalMerchantTradeNo: string;
    currentProviderMerchantTradeNo: string;
    originalAmountCents: string;
    originalPaymentMethod: "transfer";
    originalPaymentGateway: string | null;
    originalShipmentPaymentMethod: "TRANSFER";
    originalPaymentSurchargeCents: "0";
    originalPaymentSurchargeValue: string | null;
    originalRevision: number;
    originalSourceHash: string;
  };
};
export type CheckoutOptions = {
  shipmentId: number;
  revision: number;
  baseCents: string | null;
  payable: boolean;
  reason: string | null;
  transferEnabled: boolean;
  walletEnabled: boolean;
  pointsEnabled: boolean;
  confirmationToken: string | null;
  options: Array<{
    id: "transfer" | AppPaymentGateway;
    label: string;
    baseCents: string;
    feeCents: string;
    totalCents: string;
  }>;
  operation?: CheckoutResult | null;
};
export type CheckoutInput = {
  method: AppPaymentGateway;
  expectedRevision: number;
  confirmationToken: string;
  operationKey: string;
};
type Config = {
  flags: Record<string, unknown>;
  ready: Record<AppPaymentGateway, boolean>;
  fingerprint: string;
};
async function config(tx: ShipmentTx): Promise<Config> {
  const rows = await tx
    .select()
    .from(systemSettings)
    .where(
      inArray(systemSettings.key, [
        "feature_config",
        ...["ecpay", "newebpay"].flatMap(g =>
          ["mode", "merchant_id", "hash_key", "hash_iv"].map(k => `${g}_${k}`)
        ),
      ])
    )
    .orderBy(asc(systemSettings.id));
  const values = new Map(rows.map(r => [r.key, r.value]));
  let raw = values.get("feature_config");
  if (typeof raw === "string") {
    try {
      raw = JSON.parse(raw);
    } catch {
      raw = {};
    }
  }
  const flags = cashObject(raw),
    text = (key: string) =>
      typeof values.get(key) === "string"
        ? (values.get(key) as string).trim()
        : "";
  const ready = {
    ecpay:
      text("ecpay_mode") === "production" &&
      ["ecpay_merchant_id", "ecpay_hash_key", "ecpay_hash_iv"].every(
        k => !!text(k)
      ),
    newebpay:
      text("newebpay_mode") === "production" &&
      !!text("newebpay_merchant_id") &&
      Buffer.byteLength(text("newebpay_hash_key")) === 32 &&
      Buffer.byteLength(text("newebpay_hash_iv")) === 16,
  };
  return {
    flags,
    ready,
    fingerprint: cashHash([
      flags,
      ...["ecpay", "newebpay"].flatMap(g =>
        ["mode", "merchant_id", "hash_key", "hash_iv"].map(k =>
          values.get(`${g}_${k}`)
        )
      ),
    ]),
  };
}
async function context(tx: ShipmentTx, shipmentId: number, actorId: number) {
  const s = await lockShipmentRow(tx, shipmentId);
  const [actor] = await tx
    .select({ id: users.id, isActive: users.isActive })
    .from(users)
    .where(eq(users.id, actorId))
    .for("share");
  if (!actor?.isActive || s.userId !== actorId)
    fail("無權查看此集運單", "FORBIDDEN");
  const rows = await readProofFinancialRows(tx, s, true);
  const history = await readProofHistory(tx, { kind: "SHIPMENT", id: s.id });
  const events = await tx
    .select()
    .from(shipmentStatusEvents)
    .where(
      and(
        eq(shipmentStatusEvents.shipmentId, s.id),
        eq(shipmentStatusEvents.dedupeKey, SLOT)
      )
    )
    .for("update");
  if (events.length > 1) fail("原付款紀錄需確認", "CONFLICT");
  const parcels = await tx
    .select()
    .from(packages)
    .where(eq(packages.shipmentId, s.id))
    .orderBy(asc(packages.id));
  const numberRows = rows.payments.length
    ? await tx
        .select({ id: payments.id, merchantTradeNo: payments.merchantTradeNo })
        .from(payments)
        .where(
          inArray(
            payments.merchantTradeNo,
            rows.payments.map(p => p.merchantTradeNo)
          )
        )
    : [];
  return { tx, s, rows, history, event: events[0] ?? null, parcels, numberRows };
}
type Context = Awaited<ReturnType<typeof context>>;
const intentIdentityHash = (i: Omit<Intent, "identityHash">) =>
  cashHash([
    i.version,
    i.actorId,
    i.shipmentId,
    i.paymentId,
    i.merchantTradeNo,
    i.method,
    i.expectedRevision,
    i.revision,
    i.baseCents,
    i.feeCents,
    i.totalCents,
    i.operationKey,
    i.requestHash,
    i.sourceHash,
    ...(i.sourceIdentity
      ? [i.originalMerchantTradeNo, i.savedPaymentNo, i.sourceIdentity]
      : []),
  ]);
const fingerprint = (c: Context) =>
  cashHash([cashShipmentFingerprint(c.s), c.parcels]);
function base(s: Shipment): string | null {
  try {
    return s.totalCost === null
      ? null
      : decimalToCashCents(s.totalCost).toString();
  } catch {
    return null;
  }
}
function onlineReason(c: Context): string | null {
  const { s, rows, history, parcels } = c;
  if (isV398SeaExpressSnapshot(s.breakdownJson)) return seaReason;
  if (!base(s) || base(s) === "0") return "本單費用尚未核定，請稍後確認";
  if (decimalToCashCents(s.totalCost) % BigInt(100) !== BigInt(0))
    return "線上付款金額需確認，請使用轉帳";
  if (
    s.status !== "PENDING_PAYMENT" ||
    s.completedAt ||
    s.deliveredAt ||
    s.loadingDate ||
    s.containerDate ||
    s.paymentProof ||
    s.paymentProofUploadedAt ||
    s.invoiceNumber ||
    s.invoiceDate ||
    s.invoiceStatus ||
    s.transactionId !== null ||
    s.paymentMethod !== "TRANSFER" ||
    !s.shipmentNo
  )
    return "本單目前不可新增線上付款";
  if (rows.cashFunding?.kind !== "NONE")
    return "本單已使用本金抵用，請依原單剩餘金額轉帳";
  if (
    decimalToCashCents(s.pointsUsed ?? "0") !== BigInt(0) ||
    decimalToCashCents(s.pointsDiscount ?? "0") !== BigInt(0) ||
    cashObject(s.breakdownJson).pointsRedemption
  )
    return "本單折抵需依原付款流程確認";
  if (
    rows.invoices.length ||
    rows.transfers.length ||
    rows.intents.length ||
    history.length ||
    rows.payments.length !== 1
  )
    return "原付款資料需確認，請勿重複付款";
  if (
    !parcels.length ||
    parcels.length !== s.packageCount ||
    parcels.some(
      p =>
        p.userId !== s.userId ||
        p.warehouseId !== s.warehouseId ||
        !["SHIPPED", "IN_SHIPMENT"].includes(p.status)
    )
  )
    return "本單來源資料需確認";
  const p = rows.payments[0];
  try {
    assertNoUnresolvedPaymentRefund(p);
  } catch {
    return "原付款退款資料需確認";
  }
  if (
    p.relatedType !== "shipment" ||
    p.relatedId !== s.id ||
    p.userId !== s.userId ||
    p.status !== "pending" ||
    p.paymentDate ||
    p.refundAmount ||
    hasExternalPaymentEvidence(p) ||
    p.errorMessage ||
    p.paymentMethod !== "transfer" ||
    ![null, "transfer", "ecpay"].includes(p.paymentGateway) ||
    !p.merchantTradeNo ||
    p.merchantTradeNo.length > 64 ||
    decimalToCashCents(p.amount).toString() !== base(s) ||
    decimalToCashCents(s.paymentSurcharge ?? "0") !== BigInt(0) ||
    c.numberRows.length !== 1 ||
    c.numberRows[0].id !== p.id
  )
    return "原付款資料需確認，請勿重複付款";
  return null;
}
function merchantNumberAllowed(
  method: AppPaymentGateway,
  trade: string
): boolean {
  return (
    method === "ecpay" ? /^[A-Za-z0-9]{1,20}$/ : /^[A-Za-z0-9_]{1,30}$/
  ).test(trade);
}
/** Only the untouched, exact original transfer identity may be renamed.
 * Legal saved provider numbers are retained. No random retry/fallback on collision. */
function providerNumber(c: Context, method: AppPaymentGateway): string | null {
  const p = c.rows.payments[0];
  if (!p) return null;
  if (merchantNumberAllowed(method, p.merchantTradeNo))
    return p.merchantTradeNo;
  if (
    p.merchantTradeNo !== `TRANSFER-${c.s.shipmentNo}` ||
    !Number.isSafeInteger(p.id) ||
    p.id < 1
  )
    return null;
  const trade = `RPAPP${p.id.toString(36).toUpperCase()}`;
  return /^[A-Za-z0-9]{1,20}$/.test(trade) ? trade : null;
}
async function uniqueProviderNumber(
  tx: ShipmentTx,
  c: Context,
  method: AppPaymentGateway
) {
  const trade = providerNumber(c, method);
  if (!trade) return null;
  const matches = await tx
    .select({ id: payments.id })
    .from(payments)
    .where(eq(payments.merchantTradeNo, trade));
  return matches.some(p => p.id !== c.rows.payments[0].id) ? null : trade;
}
function fee(baseCents: string, rate: unknown): string | null {
  if (
    typeof rate !== "number" ||
    !Number.isFinite(rate) ||
    rate < 0 ||
    rate > 1
  )
    return null;
  const n = Math.round(Number(BigInt(baseCents) / BigInt(100)) * rate);
  return Number.isSafeInteger(n) &&
    n >= 0 &&
    BigInt(n) * BigInt(100) + BigInt(baseCents) <= MAX_CENTS
    ? (BigInt(n) * BigInt(100)).toString()
    : null;
}
function token(
  c: Context,
  cfg: Config,
  options: CheckoutOptions["options"]
): string {
  if (!ENV.cookieSecret) fail("付款服務尚未完成設定");
  return createHmac("sha256", ENV.cookieSecret)
    .update(
      cashHash([
        "app_cashier_confirmation_v1",
        c.s.id,
        c.s.userId,
        c.s.revision,
        c.rows.payments.map(p => [
          p.id,
          p.amount,
          p.merchantTradeNo,
          p.status,
          p.paymentGateway,
          p.paymentMethod,
          p.paymentDate,
          hasExternalPaymentEvidence(p),
        ]),
        fingerprint(c),
        cfg.fingerprint,
        options,
      ])
    )
    .digest("hex");
}
function parseIntent(c: Context): Intent | null {
  if (!c.event) return null;
  const e = c.event,
    i = cashObject(e.metadata) as unknown as Intent;
  if (
    e.action !== ACTION ||
    e.source !== SOURCE ||
    e.userId !== c.s.userId ||
    e.actorUserId !== c.s.userId ||
    i.version !== 1 ||
    i.shipmentId !== c.s.id ||
    i.actorId !== c.s.userId ||
    !KEY.test(i.operationKey) ||
    !HEX.test(i.requestHash) ||
    !HEX.test(i.sourceHash) ||
    i.identityHash !== intentIdentityHash(i) ||
    !["ecpay", "newebpay"].includes(i.method) ||
    !["DISPATCHING", "READY", "UNKNOWN"].includes(i.state) ||
    !Number.isSafeInteger(i.revision) ||
    i.revision !== e.shipmentRevision ||
    i.expectedRevision !== i.revision - 1 ||
    ![i.baseCents, i.feeCents, i.totalCents].every(
      n => typeof n === "string" && /^(0|[1-9]\d*)$/.test(n)
    ) ||
    BigInt(i.baseCents) + BigInt(i.feeCents) !== BigInt(i.totalCents)
  )
    fail("原付款紀錄需確認", "CONFLICT");
  // Legacy unrenamed intents remain receipt-only; new intents bind both identities.
  const a = i.sourceIdentity;
  if (
    a
      ? a.version !== 1 ||
        a.shipmentId !== i.shipmentId ||
        a.shipmentNo !== c.s.shipmentNo ||
        a.paymentId !== i.paymentId ||
        a.actorId !== i.actorId ||
        a.originalMerchantTradeNo !== i.originalMerchantTradeNo ||
        a.currentProviderMerchantTradeNo !== i.merchantTradeNo ||
        i.savedPaymentNo !== i.merchantTradeNo ||
        a.originalAmountCents !== i.baseCents ||
        a.originalPaymentMethod !== "transfer" ||
        ![null, "transfer", "ecpay"].includes(a.originalPaymentGateway) ||
        a.originalShipmentPaymentMethod !== "TRANSFER" ||
        a.originalPaymentSurchargeCents !== "0" ||
        ![null, "0", "0.0", "0.00"].includes(a.originalPaymentSurchargeValue) ||
        a.originalRevision !== i.expectedRevision ||
        !HEX.test(a.originalSourceHash) ||
        typeof a.originalMerchantTradeNo !== "string" ||
        (a.originalMerchantTradeNo !== i.merchantTradeNo &&
          (a.originalMerchantTradeNo !== `TRANSFER-${a.shipmentNo}` ||
            i.merchantTradeNo !==
              `RPAPP${i.paymentId.toString(36).toUpperCase()}`)) ||
        a.originalSourceHash !==
          fingerprint({
            ...c,
            s: {
              ...c.s,
              paymentMethod: a.originalShipmentPaymentMethod,
              paymentSurcharge: a.originalPaymentSurchargeValue,
            },
          })
      : i.originalMerchantTradeNo !== undefined ||
        i.savedPaymentNo !== undefined
  )
    fail("原付款身分審計需確認", "CONFLICT");
  if (
    !Number.isSafeInteger(i.paymentId) ||
    i.paymentId < 1 ||
    typeof i.merchantTradeNo !== "string" ||
    !merchantNumberAllowed(i.method, i.merchantTradeNo)
  )
    fail("原付款編號需確認", "CONFLICT");
  return i;
}
async function originalResult(
  c: Context,
  i: Intent,
  replayed: boolean
): Promise<CheckoutResult> {
  const p = c.rows.payments.find(p => p.id === i.paymentId);
  if (
    c.rows.payments.length !== 1 ||
    !p ||
    p.userId !== i.actorId ||
    p.relatedType !== "shipment" ||
    p.relatedId !== i.shipmentId ||
    c.numberRows.length !== 1 ||
    c.numberRows[0].id !== i.paymentId ||
    p.merchantTradeNo !== i.merchantTradeNo ||
    p.paymentGateway !== i.method ||
    p.paymentMethod !== "credit_card" ||
    c.s.paymentMethod !==
      (i.method === "ecpay" ? "ECPAY_CREDIT" : "NEWEBPAY_CREDIT") ||
    decimalToCashCents(p.amount).toString() !== i.totalCents ||
    base(c.s) !== i.baseCents ||
    decimalToCashCents(c.s.paymentSurcharge ?? "0").toString() !== i.feeCents
  )
    fail("原付款金額或身分已變更，請勿重複付款", "CONFLICT");
  assertNoUnresolvedPaymentRefund(p);
  const paid =
    p.status === "paid" && hasFullOriginalShipmentPayment(c.s, [p], c.history);
  let cancellationOpen = true;
  try { await assertShipmentCancellationOpenTx(c.tx, c.s.id); } catch { cancellationOpen = false; }
  const unchanged =
    c.s.revision === i.revision &&
    fingerprint(c) === i.sourceHash &&
    p.status === "pending" &&
    !p.paymentDate &&
    !p.errorMessage &&
    c.s.status === "PENDING_PAYMENT" &&
    c.rows.cashFunding?.kind === "NONE" &&
    !c.rows.transfers.length &&
    !c.rows.invoices.length &&
    !c.history.length &&
    !hasExternalPaymentEvidence(p);
  const state = paid
    ? "paid"
    : cancellationOpen && unchanged && i.state === "READY" && i.form
      ? "ready"
      : "unknown";
  const r: CheckoutResult = {
    shipmentId: i.shipmentId,
    paymentId: i.paymentId,
    revision: i.revision,
    method: i.method,
    baseCents: i.baseCents,
    feeCents: i.feeCents,
    totalCents: i.totalCents,
    operationKey: i.operationKey,
    state,
    replayed,
  };
  if (state === "ready") {
    const signed = createAppPaymentHandoff({
      userId: i.actorId,
      gateway: i.method,
      actionUrl: i.form!.actionUrl,
      fields: i.form!.fields,
    });
    r.appPaymentHandoff = {
      gateway: i.method,
      url: `/api/app-payment-handoff/${encodeURIComponent(signed)}`,
    };
  }
  return r;
}
async function quote(
  tx: ShipmentTx,
  c: Context,
  cfg: Config
): Promise<CheckoutOptions> {
  const b = base(c.s),
    transferEnabled = cfg.flags.transferEnabled === true;
  const r: CheckoutOptions = {
    shipmentId: c.s.id,
    revision: c.s.revision,
    baseCents: b,
    payable: false,
    reason: null,
    transferEnabled,
    walletEnabled: transferEnabled && cfg.flags.walletEnabled === true,
    pointsEnabled: transferEnabled && cfg.flags.pointsEnabled === true,
    confirmationToken: null,
    options: [],
    operation: null,
  };
  const intent = parseIntent(c);
  if (intent) {
    r.operation = await originalResult(c, intent, true);
    delete r.operation.appPaymentHandoff;
    r.reason = "請查看原付款結果，勿重複付款";
    return r;
  }
  try { await assertShipmentCancellationOpenTx(tx, c.s.id); }
  catch { r.reason = "本單取消申請處理中，請先查看取消進度"; return r; }
  let reason: string | null;
  try {
    reason = onlineReason(c);
  } catch {
    reason = "原付款金額需確認";
  }
  r.reason = reason;
  // Preserve real transfer/points/cash lanes; never fabricate a second payment.
  let seaValid = false;
  if (isV398SeaExpressSnapshot(c.s.breakdownJson)) {
    try {
      const sea = await lockSeaExpressFinancialContext(tx, c.s.id, {
        role: "MEMBER",
        id: c.s.userId,
      });
      if (sea) {
        await validateSeaProofIdentity(sea);
        seaValid = true;
      }
    } catch {
      /* unpriced/conflict: never manufacture transfer eligibility */
    }
  }
  if (
    b !== null &&
    transferEnabled &&
    (!isV398SeaExpressSnapshot(c.s.breakdownJson) || seaValid) &&
    shipmentProofEligibility(c.s, c.rows, c.history, "SUBMITTED", seaValid)
      .allowed
  ) {
    const total =
      c.rows.cashFunding?.kind === "MIXED"
        ? c.rows.cashFunding.transferCents
        : b;
    r.options.push({
      id: "transfer",
      label: "銀行轉帳",
      baseCents: total,
      feeCents: "0",
      totalCents: total,
    });
  }
  if (!reason && b !== null) {
    try {
      await validateShipmentStatusSources(tx, c.s);
    } catch {
      r.reason = "本單來源資料需確認";
      r.payable = r.options.length > 0;
      if (r.payable) r.confirmationToken = token(c, cfg, r.options);
      return r;
    }
    const gates = parseClientPaymentFeatureFlags(cfg.flags);
    for (const method of ["ecpay", "newebpay"] as const) {
      const f = fee(b, cfg.flags[`${method}FeeRate`]);
      const trade = await uniqueProviderNumber(tx, c, method);
      if (
        gates[`${method}Enabled`] &&
        cfg.ready[method] &&
        ENV.cookieSecret &&
        f !== null &&
        trade !== null
      )
        r.options.push({
          id: method,
          label: method === "ecpay" ? "信用卡（綠界）" : "信用卡（藍新）",
          baseCents: b,
          feeCents: f,
          totalCents: (BigInt(b) + BigInt(f)).toString(),
        });
    }
    if (!r.options.some(o => o.id !== "transfer"))
      r.reason = ["ecpay", "newebpay"].some(g =>
        providerNumber(c, g as AppPaymentGateway)
      )
        ? "線上付款目前未開放，請使用轉帳"
        : "原付款編號暫不支援線上付款，請使用轉帳";
  }
  r.payable = r.options.length > 0;
  if (r.payable) r.confirmationToken = token(c, cfg, r.options);
  if (!r.payable && !r.reason) r.reason = "本單目前不可付款";
  return r;
}
export async function shipmentCheckoutOptions(
  shipmentId: number,
  actorId: number
): Promise<CheckoutOptions> {
  return withTransaction(async (tx: ShipmentTx) =>
    quote(tx, await context(tx, shipmentId, actorId), await config(tx))
  );
}
export async function shipmentCheckoutReceipt(
  shipmentId: number,
  actorId: number,
  key: string
): Promise<CheckoutResult | { state: "unconfirmed" }> {
  if (!KEY.test(key)) fail("原操作查詢格式無效", "BAD_REQUEST");
  return withTransaction(async (tx: ShipmentTx) => {
    const c = await context(tx, shipmentId, actorId),
      i = parseIntent(c);
    return !i || i.operationKey !== key
      ? { state: "unconfirmed" as const }
      : originalResult(c, i, true);
  });
}
export async function shipmentCheckout(
  shipmentId: number,
  actorId: number,
  input: CheckoutInput
): Promise<CheckoutResult> {
  if (
    !KEY.test(input.operationKey) ||
    !["ecpay", "newebpay"].includes(input.method) ||
    !Number.isSafeInteger(input.expectedRevision) ||
    input.expectedRevision < 1 ||
    !HEX.test(input.confirmationToken)
  )
    fail("付款確認資料無效", "BAD_REQUEST");
  const requestHash = cashHash(input);
  const reserved = await withTransaction(async (tx: ShipmentTx) => {
    const c = await context(tx, shipmentId, actorId),
      prior = parseIntent(c);
    if (prior) {
      if (
        prior.operationKey !== input.operationKey ||
        prior.requestHash !== requestHash
      )
        fail("已有原付款操作，請勿再次送出", "CONFLICT");
      return { result: await originalResult(c, prior, true) };
    }
    if (c.s.revision !== input.expectedRevision) fail("費用已更新，請重新確認");
    const cfg = await config(tx),
      q = await quote(tx, c, cfg),
      chosen = q.options.find(o => o.id === input.method);
    if (!chosen || !q.confirmationToken)
      fail(q.reason ?? "此付款方式目前不可使用", "FORBIDDEN");
    if (
      !timingSafeEqual(
        Buffer.from(input.confirmationToken),
        Buffer.from(q.confirmationToken)
      )
    )
      fail("付款選項已更新，請重新確認");
    const p = c.rows.payments[0],
      revision = c.s.revision + 1;
    const shipmentNo = c.s.shipmentNo;
    if (!shipmentNo) fail("原集運單編號需確認", "CONFLICT");
    const trade = await uniqueProviderNumber(tx, c, input.method);
    if (!trade) fail("原付款編號需確認，請勿重複付款", "CONFLICT");
    const [saved] = await tx
      .update(shipments)
      .set({
        paymentMethod:
          input.method === "ecpay" ? "ECPAY_CREDIT" : "NEWEBPAY_CREDIT",
        paymentSurcharge: centsToCashDecimal(BigInt(chosen.feeCents)),
        revision,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(shipments.id, shipmentId),
          eq(shipments.revision, input.expectedRevision)
        )
      )
      .returning();
    if (!saved) fail("費用已更新，請重新確認");
    await tx
      .update(payments)
      .set({
        merchantTradeNo: trade,
        amount: centsToCashDecimal(BigInt(chosen.totalCents)),
        paymentMethod: "credit_card",
        paymentGateway: input.method,
        frontendOrigin: SITE,
        updatedAt: new Date(),
      })
      .where(eq(payments.id, p.id));
    const intent: Intent = {
      version: 1,
      shipmentId,
      paymentId: p.id,
      revision,
      method: input.method,
      baseCents: chosen.baseCents,
      feeCents: chosen.feeCents,
      totalCents: chosen.totalCents,
      operationKey: input.operationKey,
      actorId,
      merchantTradeNo: trade,
      originalMerchantTradeNo: p.merchantTradeNo,
      savedPaymentNo: trade,
      sourceIdentity: {
        version: 1,
        shipmentId,
        shipmentNo,
        paymentId: p.id,
        actorId,
        originalMerchantTradeNo: p.merchantTradeNo,
        currentProviderMerchantTradeNo: trade,
        originalAmountCents: chosen.baseCents,
        originalPaymentMethod: "transfer",
        originalPaymentGateway: p.paymentGateway,
        originalShipmentPaymentMethod: "TRANSFER",
        originalPaymentSurchargeCents: "0",
        originalPaymentSurchargeValue: c.s.paymentSurcharge,
        originalRevision: input.expectedRevision,
        originalSourceHash: fingerprint(c),
      },
      expectedRevision: input.expectedRevision,
      requestHash,
      sourceHash: fingerprint({ ...c, s: saved }),
      identityHash: "",
      state: "DISPATCHING",
    };
    intent.identityHash = intentIdentityHash(intent);
    await tx.insert(shipmentStatusEvents).values({
      shipmentId,
      userId: actorId,
      actorUserId: actorId,
      previousStatus: saved.status,
      status: saved.status,
      source: SOURCE,
      action: ACTION,
      dedupeKey: SLOT,
      shipmentRevision: revision,
      metadata: intent,
    });
    return { intent };
  });
  if (reserved.result) return reserved.result;
  const i = reserved.intent!;
  // Reservation is durable BEFORE any adapter IO. Failure never deletes/reopens it.
  let form: Form | undefined;
  try {
    const amt = Number(BigInt(i.totalCents) / BigInt(100));
    const response =
      i.method === "ecpay"
        ? await createPaymentOrder({
            merchantTradeNo: i.merchantTradeNo,
            totalAmount: amt,
            tradeDesc: "集運單付款",
            itemName: "集運費用",
            returnUrl: `${API}/api/ecpay/return`,
            orderResultUrl: `${API}/api/ecpay/result`,
            clientBackUrl: `${SITE}/dashboard/shipments`,
            choosePayment: "Credit",
          })
        : await createNewebpayFormHtml({
            merchantOrderNo: i.merchantTradeNo,
            amt,
            itemDesc: "集運費用",
            email: "",
            paymentType: "CREDIT",
            returnUrl: `${API}/api/newebpay/return`,
            notifyUrl: `${API}/api/newebpay/notify`,
            clientBackUrl: `${SITE}/dashboard/shipments`,
          });
    const actionUrl =
      "actionUrl" in response ? response.actionUrl : response.gatewayUrl;
    if (
      actionUrl !==
      (i.method === "ecpay"
        ? "https://payment.ecpay.com.tw/Cashier/AioCheckOut/V5"
        : "https://core.newebpay.com/MPG/mpg_gateway")
    )
      throw new Error("PROVIDER_FORM_INVALID");
    if (
      (i.method === "ecpay" &&
        (response.params.MerchantTradeNo !== i.merchantTradeNo ||
          response.params.TotalAmount !== String(amt))) ||
      (i.method === "newebpay" &&
        (!("merchantOrderNo" in response) ||
          response.merchantOrderNo !== i.merchantTradeNo))
    )
      throw new Error("PROVIDER_FORM_INVALID");
    // Validate the exact provider host/path and bounded field shape before storage.
    const signed = createAppPaymentHandoff({
      userId: actorId,
      gateway: i.method,
      actionUrl,
      fields: response.params,
    });
    verifyAppPaymentHandoff(signed);
    form = { version: 1, actionUrl, fields: response.params };
  } catch {
    /* Network/timeout/format/staging refusal: durable UNKNOWN, no logs. */
  }
  return withTransaction(async (tx: ShipmentTx) => {
    const c = await context(tx, shipmentId, actorId),
      current = parseIntent(c);
    if (
      !current ||
      current.operationKey !== i.operationKey ||
      current.requestHash !== i.requestHash
    )
      fail("原付款紀錄需確認", "CONFLICT");
    const beforeFinish = await originalResult(c, current, false);
    if (beforeFinish.state === "paid") return beforeFinish; // Callback won: strictly read only.
    const updated: Intent = {
      ...current,
      state: form ? "READY" : "UNKNOWN",
      ...(form ? { form } : {}),
    };
    await tx
      .update(shipmentStatusEvents)
      .set({ metadata: updated })
      .where(eq(shipmentStatusEvents.id, c.event!.id));
    return originalResult(c, updated, false);
  });
}
export async function assertNativeTransferEnabled(): Promise<void> {
  await withTransaction(async (tx: ShipmentTx) => {
    if ((await config(tx)).flags.transferEnabled !== true)
      fail("銀行轉帳目前暫停，請保留原單並稍後確認", "FORBIDDEN");
  });
}

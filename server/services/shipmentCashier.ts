import { previewSeaFundingTx, type SeaFundingInput } from "./seaExpressFunding";
import { readSeaSurchargePolicyTx } from "./seaExpressSurcharge";
import { createHmac, timingSafeEqual } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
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
import { reserveCanonicalSeaSurchargeTx, type SeaFinancialIdentity, type SeaPaymentReference, finishSeaExpressPaymentIntent, lockSeaExpressFinancialContext } from "./seaExpressFinancialGuard";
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
import {
  projectShipmentCheckoutInvoiceBasis,
  type ShipmentCheckoutInvoiceBasis,
} from "./shipmentCheckoutProjection";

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
  method: "transfer" | AppPaymentGateway;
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
  sea?: { identity: SeaFinancialIdentity; fullTotalCents: string; funding?: SeaFundingInput };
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
  invoiceBasis?: ShipmentCheckoutInvoiceBasis | null;
  seaPreview?: Awaited<ReturnType<typeof previewSeaFundingTx>> & {paymentQuotes?: Array<{method:"transfer"|AppPaymentGateway;feeCents:string;providerCents:string;available:boolean;reason:string|null}>};
};
export type CheckoutInput = {
  method: "transfer" | AppPaymentGateway;
  expectedRevision: number;
  confirmationToken: string;
  operationKey: string;
  seaFunding?: SeaFundingInput;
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
  // Every cashier read (including payment options/invoice basis) validates the
  // same immutable coin operation; never fall back to a stale real amount.
  const savedCoin = coinSnapshot(s);
  if (savedCoin) await coinEvidence(tx, s, savedCoin);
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
    ...(i.sea ? [i.sea] : []),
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
function onlineReason(c: Context, bankTransferCoins = false): string | null {
  const { s, rows, history, parcels } = c;
  if (isV398SeaExpressSnapshot(s.breakdownJson)) return seaReason;
  if (!base(s) || base(s) === "0") return "本單費用尚未核定，請稍後確認";
  if (!bankTransferCoins && decimalToCashCents(s.totalCost) % BigInt(100) !== BigInt(0))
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
    !["transfer", "ecpay", "newebpay"].includes(i.method) ||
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
  if(i.sea) {
    if(i.sourceIdentity || i.originalMerchantTradeNo || i.savedPaymentNo || i.paymentId<1 || i.sea.identity.shipmentId!==c.s.id || i.sea.identity.userId!==c.s.userId || !KEY.test(i.operationKey))fail("SEA_APP_ORIGINAL_IDENTITY_INVALID","CONFLICT");
    return i;
  }
  if(i.method==="transfer")fail("SEA_APP_ORIGINAL_IDENTITY_REQUIRED","CONFLICT");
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
  if(i.sea)return originalSeaResult(c,i,replayed);
  if(i.method==="transfer")fail("SEA_APP_ORIGINAL_IDENTITY_REQUIRED","CONFLICT");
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
  cfg: Config,
  seaFunding?: SeaFundingInput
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
    invoiceBasis: projectShipmentCheckoutInvoiceBasis(c.s, c.rows.cashFunding),
  };
  if(!isV398SeaExpressSnapshot(c.s.breakdownJson)&&(itemSnapshot(c.s)?.result.netCents==="0"||coinSnapshot(c.s)?.result.netCents==="0")){
    const paid=await readShipmentZeroCoinPaidTx(tx,c.s,c.rows.payments)??await readShipmentZeroCouponPaidTx(tx,c.s,c.rows.payments);
    if(!paid)fail("SHIPMENT_ZERO_COUPON_ORIGINAL_EVIDENCE_REQUIRED","CONFLICT");
    r.operation={shipmentId:c.s.id,paymentId:paid.paymentId,revision:paid.fundingRevision,method:"transfer",baseCents:"0",feeCents:"0",totalCents:"0",operationKey:paid.operationKey,state:"paid",replayed:true};
    r.reason="本單已由原折抵全額支付，無須另外付款";
    return r;
  }
  const intent = parseIntent(c);
  if (intent) {
    r.operation = await originalResult(c, intent, true);
    if(intent.sea)r.baseCents=r.operation.baseCents;
    delete r.operation.appPaymentHandoff;
    r.reason = "請查看原付款結果，勿重複付款";
    return r;
  }
  try { await assertShipmentCancellationOpenTx(tx, c.s.id); }
  catch { r.reason = "本單取消申請處理中，請先查看取消進度"; return r; }
  if(isV398SeaExpressSnapshot(c.s.breakdownJson))return seaQuote(tx,c,cfg,r,seaFunding);
  if(seaFunding)fail("SEA_FUNDING_SHIPMENT_REQUIRED","BAD_REQUEST");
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
    (shipmentProofEligibility(c.s, c.rows, c.history, "SUBMITTED", seaValid)
      .allowed || pristineMixedTransfer(c))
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
  actorId: number,
  seaFunding?: SeaFundingInput
): Promise<CheckoutOptions> {
  return withTransaction(async (tx: ShipmentTx) =>
    quote(tx, await context(tx, shipmentId, actorId), await config(tx), seaFunding)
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
    if(!i&&!isV398SeaExpressSnapshot(c.s.breakdownJson)&&(itemSnapshot(c.s)?.result.netCents==="0"||coinSnapshot(c.s)?.result.netCents==="0")){
      const paid=await readShipmentZeroCoinPaidTx(tx,c.s,c.rows.payments)??await readShipmentZeroCouponPaidTx(tx,c.s,c.rows.payments);
      if(paid?.operationKey===key)return {shipmentId:c.s.id,paymentId:paid.paymentId,revision:paid.fundingRevision,method:"transfer" as const,baseCents:"0",feeCents:"0",totalCents:"0",operationKey:key,state:"paid" as const,replayed:true};
    }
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
    !["transfer", "ecpay", "newebpay"].includes(input.method) ||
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
      q = await quote(tx, c, cfg, input.seaFunding),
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
    if(isV398SeaExpressSnapshot(c.s.breakdownJson))return reserveSeaCashierTx(tx,c,input,chosen,requestHash);
    if(input.method==="transfer"||input.seaFunding)fail("SEA_FUNDING_SHIPMENT_REQUIRED","BAD_REQUEST");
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
  if ("result" in reserved) return reserved.result;
  const i = reserved.intent;
  if(i.method==="transfer")return shipmentCheckoutReceipt(shipmentId,actorId,i.operationKey).then(r=>"shipmentId" in r?{...r,replayed:false}:fail("SEA_APP_RECEIPT_REQUIRED"));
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
  if(i.sea)await finishSeaExpressPaymentIntent({...i.sea.identity,paymentId:i.paymentId,merchantTradeNo:i.merchantTradeNo,gateway:i.method} as SeaPaymentReference,{role:"MEMBER",id:actorId},form?{outcome:"ready"}:{outcome:"unknown"});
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

import { piggyCoinFundingTx, lockPiggyCoins, coinHash } from "./piggyCoinsFunding";
import { updateShipmentLocked } from "./shipmentLifecycle";
import { assertPointsRealSafe } from "./shipmentPointsMath";
import { shipmentIntegerCheckoutRule, readIntegerCheckoutRule, assertNewCheckoutCoins, assertNewCheckoutWholeCents, type IntegerCheckoutRule } from "./integerCheckoutPricing";
import { readShipmentZeroCoinPaidTx, writeShipmentZeroCoinPaidTx } from "./shipmentCoinZeroFunding";

export type ShipmentCoinQuote={unit:"COIN_V1";shipmentId:number;revision:number;paymentId:number;coins:number;availableCoins:number;discountCents:string;grossCents:string;netCents:string;confirmationToken:string;integerCheckoutRule?:IntegerCheckoutRule};
export type ShipmentCoinResult=Omit<ShipmentCoinQuote,"availableCoins"|"confirmationToken">&{operationKey:string;debitLedgerId:string;receiptId:string;replayed:boolean};
type CoinSnapshot={version:1;amountStorage?:"PG_NUMERIC_CENTS_V1";userId:number;requestHash:string;result:ShipmentCoinResult};
const COIN_SLOT="app_cashier_coin_v1";
/** Integer operation cents are authoritative. Numeric totalCost is the exact
 * compatible projection consumed by existing cash/payment/invoice services.
 * Query raw PG text, not the driver's Number decoder, to prove persistence. */
async function coinNumericReadback(tx:ShipmentTx,s:Shipment,netCents?:string,discountCents?:string){
 const row=(await tx.execute(sql`SELECT pg_typeof("totalCost")::text AS storage_type, "totalCost"::text AS net, "pointsDiscount"::text AS discount, "pointsUsed"::text AS old_points FROM ${shipments} WHERE id=${s.id}`)).rows[0];
 if(!row||row.storage_type!=="numeric")fail("COIN_EXACT_STORAGE_MIGRATION_REQUIRED","CONFLICT");
 const net=decimalToCashCents(row.net).toString(),discount=decimalToCashCents(row.discount??"0").toString();
 if(net!==base(s)||discount!==decimalToCashCents(s.pointsDiscount??"0").toString()||decimalToCashCents(row.old_points??"0")!==BigInt(0)||(netCents!==undefined&&net!==netCents)||(discountCents!==undefined&&discount!==discountCents))fail("COIN_NUMERIC_READBACK_INVALID","CONFLICT");
 return {netCents:net,discountCents:discount};
}
function coinSnapshot(s:Shipment):CoinSnapshot|null{
 const value=cashObject(s.breakdownJson).piggyCoinRedemption;if(value===undefined)return null;const v=cashObject(value),r=cashObject(v.result);
 if(v.version!==1||(v.amountStorage!==undefined&&v.amountStorage!=="PG_NUMERIC_CENTS_V1")||v.userId!==s.userId||typeof v.requestHash!=="string"||!HEX.test(v.requestHash)||r.unit!=="COIN_V1"||r.shipmentId!==s.id||!Number.isSafeInteger(r.revision)||Number(r.revision)>s.revision||!Number.isSafeInteger(r.paymentId)||!Number.isSafeInteger(r.coins)||Number(r.coins)<=0||typeof r.operationKey!=="string"||!KEY.test(r.operationKey)||![r.debitLedgerId,r.receiptId].every(x=>typeof x==="string"&&/^[a-f0-9-]{36}$/.test(x))||r.replayed!==false||![r.grossCents,r.discountCents,r.netCents].every(x=>typeof x==="string"&&/^(0|[1-9]\d*)$/.test(x)))fail("COIN_SAVED_IDENTITY_INVALID","CONFLICT");
 if(BigInt(r.coins as number)*BigInt(10)!==BigInt(r.discountCents as string)||BigInt(r.grossCents as string)-BigInt(r.discountCents as string)!==BigInt(r.netCents as string)||BigInt(r.netCents as string)<BigInt(0)||base(s)!==r.netCents||decimalToCashCents(s.pointsDiscount??"0")!==BigInt(r.discountCents as string)+BigInt(itemSnapshot(s)?.result.incrementalDiscountCents??0)||decimalToCashCents(s.pointsUsed??"0")!==BigInt(0))fail("COIN_SAVED_AMOUNTS_INVALID","CONFLICT");
 const rule=readIntegerCheckoutRule(r.integerCheckoutRule);if(rule){if(cashHash(rule)!==cashHash(shipmentIntegerCheckoutRule(s.breakdownJson)))fail("COIN_SAVED_RULE_INVALID","CONFLICT");assertNewCheckoutCoins(Number(r.coins),rule);assertNewCheckoutWholeCents(BigInt(String(r.grossCents)),rule);assertNewCheckoutWholeCents(BigInt(String(r.netCents)),rule);}else if(r.netCents==="0")fail("COIN_SAVED_ZERO_RULE_REQUIRED","CONFLICT");return v as unknown as CoinSnapshot;
}
async function coinEvidence(tx:ShipmentTx,s:Shipment,v:CoinSnapshot){
 const events=await tx.select().from(shipmentStatusEvents).where(and(eq(shipmentStatusEvents.shipmentId,s.id),eq(shipmentStatusEvents.dedupeKey,COIN_SLOT))),r=v.result;
 if(v.amountStorage==="PG_NUMERIC_CENTS_V1")await coinNumericReadback(tx,s,r.netCents,(BigInt(r.discountCents)+BigInt(itemSnapshot(s)?.result.incrementalDiscountCents??0)).toString());
 const payment=(await tx.execute(sql`SELECT "userId" AS owner, "relatedType" AS kind, "relatedId" AS order_id, amount::text AS amount FROM ${payments} WHERE id=${r.paymentId}`)).rows[0];
 if(!payment||Number(payment.owner)!==s.userId||payment.kind!=="shipment"||Number(payment.order_id)!==s.id||decimalToCashCents(payment.amount).toString()!==r.netCents)fail("COIN_CANONICAL_PAYMENT_INVALID","CONFLICT");
 const ledger=(await tx.execute(sql`SELECT l.*,p.actor_id,p.request_id,p.operation,p.request_hash,p.result AS receipt_result FROM piggy_coin_ledger l JOIN piggy_coin_receipts p ON p.id=l.receipt_id WHERE l.id=${r.debitLedgerId}::uuid`)).rows[0];
 const receipt=cashObject(ledger?.receipt_result),payload={userId:s.userId,coins:r.coins,orderKind:"shipment",orderId:s.id,businessKey:`fund:shipment:${s.id}`,requestId:r.operationKey,...(r.integerCheckoutRule?{integerNtd:true}:{})};
 if(!ledger||ledger.unit!=="COIN_V1"||ledger.reverses_id||Number(ledger.actor_id)!==s.userId||ledger.request_id!==r.operationKey||ledger.operation!=="funding.debit"||ledger.request_hash!==coinHash({operation:"funding.debit",payload})||receipt.state!=="CONFIRMED"||receipt.receiptId!==r.receiptId||receipt.ledgerId!==r.debitLedgerId||receipt.coins!==r.coins)fail("COIN_DEBIT_RECEIPT_INVALID","CONFLICT");
 if(events.length!==1||events[0].action!=="COIN_REDEEMED"||events[0].userId!==s.userId||cashHash(events[0].metadata)!==cashHash(v)||!ledger||Number(ledger.user_id)!==s.userId||Number(ledger.delta_coins)!==-r.coins||ledger.kind!=="CHECKOUT"||ledger.business_key!==`fund:shipment:${s.id}`||ledger.receipt_id!==r.receiptId||cashObject(ledger.metadata).orderId!==s.id||cashObject(ledger.metadata).orderKind!=="shipment")fail("COIN_ORIGINAL_RECEIPT_INVALID","CONFLICT");if(r.netCents==="0")await readShipmentZeroCoinPaidTx(tx,s);return r;
}
async function coinFresh(tx:ShipmentTx,c:Context,coins:number):Promise<ShipmentCoinQuote>{
 if(!Number.isSafeInteger(coins)||coins<=0||coins>9_000_000_000_000)fail("小豬幣請填正整數","BAD_REQUEST");const cfg=await config(tx);
 if(cfg.flags.transferEnabled!==true||cfg.flags.pointsEnabled!==true)fail("本單小豬幣折抵通道未開放","FORBIDDEN");await assertShipmentCancellationOpenTx(tx,c.s.id);const b=cashObject(c.s.breakdownJson);
 if(b.mode==="sea_express"||isV398SeaExpressSnapshot(b))fail("海快請沿原核價付款流程","FORBIDDEN");
 const rule=shipmentIntegerCheckoutRule(b);try{assertNewCheckoutCoins(coins,rule);}catch(e){fail((e as Error).message,"BAD_REQUEST");}
 const item=itemSnapshot(c.s);if(item)await itemEvidence(tx,c.s,item);
 if(coinSnapshot(c.s)||b.pointsRedemption||b.agentRewardSpend||decimalToCashCents(c.s.pointsUsed??"0")!==BigInt(0)||decimalToCashCents(c.s.pointsDiscount??"0")!==BigInt(item?.result.incrementalDiscountCents??0))fail("本單已有原折抵紀錄","CONFLICT");
 const reason=onlineReason(item?{...c,s:{...c.s,pointsDiscount:"0.00"}}:c,true);if(reason)fail(reason,"FORBIDDEN");
 if(!shipmentProofEligibility(c.s,c.rows,c.history,"SUBMITTED").allowed||c.event)fail("本單目前不能新增折抵","FORBIDDEN");await validateShipmentStatusSources(tx,c.s);
 if(c.rows.payments[0].merchantTradeNo!==`TRANSFER-${c.s.shipmentNo}`)fail("原轉帳付款身分待確認","CONFLICT");
 await coinNumericReadback(tx,c.s);
 const balance=await piggyCoinFundingTx(tx).read(c.s.userId),gross=decimalToCashCents(c.s.totalCost),discount=BigInt(coins)*BigInt(10),net=gross-discount;
 assertNewCheckoutWholeCents(gross,rule);assertNewCheckoutWholeCents(net,rule);
 if(coins>balance.balanceCoins||net<BigInt(0)||net===BigInt(0)&&(!rule||!!item))fail("可用小豬幣或本單折抵金額不足");
 const payload={unit:"COIN_V1" as const,shipmentId:c.s.id,revision:c.s.revision,paymentId:c.rows.payments[0].id,coins,availableCoins:balance.balanceCoins,discountCents:discount.toString(),grossCents:gross.toString(),netCents:net.toString(),...(rule?{integerCheckoutRule:rule}:{})};if(!ENV.cookieSecret)fail("付款服務尚未完成設定");
 return {...payload,confirmationToken:createHmac("sha256",ENV.cookieSecret).update(cashHash(["shipping_coin_v1",payload,fingerprint(c),cfg.fingerprint,c.rows.payments])).digest("hex")};
}
export async function shipmentCoinQuote(shipmentId:number,actorId:number,coins:number):Promise<ShipmentCoinQuote>{return withTransaction(async(tx:ShipmentTx)=>coinFresh(tx,await context(tx,shipmentId,actorId),coins));}
export async function shipmentCoinConfirm(shipmentId:number,actorId:number,input:{coins:number;expectedRevision:number;confirmationToken:string;operationKey:string}):Promise<ShipmentCoinResult>{
 if(!KEY.test(input.operationKey)||!HEX.test(input.confirmationToken)||!Number.isSafeInteger(input.expectedRevision)||input.expectedRevision<1)fail("小豬幣確認資料無效","BAD_REQUEST");const hash=cashHash(input);
 return withTransaction(async(tx:ShipmentTx)=>{const c=await context(tx,shipmentId,actorId),prior=coinSnapshot(c.s);if(prior){if(prior.requestHash!==hash||prior.result.operationKey!==input.operationKey)fail("已有原小豬幣操作，請勿再次送出","CONFLICT");return {...await coinEvidence(tx,c.s,prior),replayed:true};}
 if(c.s.revision!==input.expectedRevision)fail("費用已變更，請重新預覽","CONFLICT");await lockPiggyCoins(tx);const q=await coinFresh(tx,c,input.coins);if(!timingSafeEqual(Buffer.from(q.confirmationToken),Buffer.from(input.confirmationToken)))fail("餘額或費用已變更，請重新預覽","CONFLICT");
 const debit=await piggyCoinFundingTx(tx).debit({userId:actorId,coins:q.coins,orderKind:"shipment",orderId:shipmentId,businessKey:`shipping:coin:${shipmentId}`,requestId:input.operationKey,...(q.integerCheckoutRule?{integerNtd:true}:{})});
 const result:ShipmentCoinResult={unit:"COIN_V1",shipmentId,revision:c.s.revision+1,paymentId:q.paymentId,coins:q.coins,discountCents:q.discountCents,grossCents:q.grossCents,netCents:q.netCents,...(q.integerCheckoutRule?{integerCheckoutRule:q.integerCheckoutRule}:{}),operationKey:input.operationKey,debitLedgerId:debit.ledgerId,receiptId:debit.receiptId,replayed:false},snapshot:CoinSnapshot={version:1,amountStorage:"PG_NUMERIC_CENTS_V1",userId:actorId,requestHash:hash,result};
 const write=await updateShipmentLocked(tx,shipmentId,{totalCost:Number(centsToCashDecimal(BigInt(q.netCents))),pointsDiscount:centsToCashDecimal(BigInt(q.discountCents)+BigInt(itemSnapshot(c.s)?.result.incrementalDiscountCents??0)),breakdownJson:{...cashObject(c.s.breakdownJson),piggyCoinRedemption:snapshot}},{expectedRevision:c.s.revision,expectedStatus:"PENDING_PAYMENT",actorUserId:actorId,source:"shipment_coin_save"});
 await (await import("./piggyCoinsDailyBudget")).reviseDailyShipmentQuoteTx(tx,write.after,{reason:"CASHIER_COIN_SELECTION"});
 if(write.after.revision!==result.revision||!coinSnapshot(write.after))fail("COIN_ORDER_READBACK_FAILED","CONFLICT");const [p]=await tx.update(payments).set({amount:centsToCashDecimal(BigInt(q.netCents)),updatedAt:new Date()}).where(and(eq(payments.id,q.paymentId),eq(payments.userId,actorId),eq(payments.status,"pending"),eq(payments.amount,c.rows.payments[0].amount))).returning();if(!p||decimalToCashCents(p.amount).toString()!==q.netCents)fail("COIN_PAYMENT_SYNC_FAILED","CONFLICT");
 await coinNumericReadback(tx,write.after,q.netCents,(BigInt(q.discountCents)+BigInt(itemSnapshot(c.s)?.result.incrementalDiscountCents??0)).toString());
 await tx.insert(shipmentStatusEvents).values({shipmentId,userId:actorId,actorUserId:actorId,previousStatus:c.s.status,status:c.s.status,source:"shipment_coin_save",action:"COIN_REDEEMED",dedupeKey:COIN_SLOT,shipmentRevision:result.revision,metadata:snapshot});
 if(q.netCents==="0"){
   await writeShipmentZeroCoinPaidTx(tx,write.after,c.rows.payments[0]);
   await updateShipmentLocked(tx,shipmentId,{status:"PENDING"},{expectedRevision:write.after.revision,expectedStatus:"PENDING_PAYMENT",actorUserId:actorId,source:"shipment_coin_funding",coinPaidOperationKey:input.operationKey} as Parameters<typeof updateShipmentLocked>[3]);
 }
 return coinEvidence(tx,write.after,snapshot);});
}
export async function shipmentCoinReceipt(shipmentId:number,actorId:number,key?:string):Promise<{state:"CONFIRMED";result:ShipmentCoinResult}|{state:"UNKNOWN"}>{if(key!==undefined&&!KEY.test(key))fail("小豬幣收據查詢格式無效","BAD_REQUEST");return withTransaction(async(tx:ShipmentTx)=>{const c=await context(tx,shipmentId,actorId),s=coinSnapshot(c.s);return s&&(!key||s.result.operationKey===key)?{state:"CONFIRMED",result:await coinEvidence(tx,c.s,s)}:{state:"UNKNOWN"};});}
/** Internal only: caller owns canonical cancellation/payment/invoice authority and mutex. */
export async function refundShipmentCheckoutCoinsTx(tx:ShipmentTx,original:Shipment,cancelled:Shipment,actorId:number,evidenceReference:string){
 if(cashObject(original.breakdownJson).seaFunding!==undefined)return (await import("./seaExpressFunding")).refundSeaFundingCoinsTx(tx,original,cancelled,actorId,evidenceReference);
 const s=coinSnapshot(original);if(!s)return null;if(cancelled.id!==original.id||cancelled.userId!==original.userId||!["CANCELLED","RETURNED"].includes(cancelled.status)||cancelled.revision<=original.revision||!Number.isSafeInteger(actorId)||actorId<1||!evidenceReference.startsWith(`CONFIRMED:shipment_cancel:${original.id}:revision:`))fail("COIN_CANCELLATION_AUTHORITY_REQUIRED","CONFLICT");
 const r=await coinEvidence(tx,original,s),refund=await piggyCoinFundingTx(tx).refund({userId:original.userId,debitLedgerId:r.debitLedgerId,businessKey:`shipping:refund:${original.id}`,requestId:`shipping_coin_refund_${original.id}`});
 const prior=await tx.select().from(shipmentStatusEvents).where(and(eq(shipmentStatusEvents.shipmentId,original.id),eq(shipmentStatusEvents.dedupeKey,"app_cashier_coin_refund_v1")));if(!prior.length)await tx.insert(shipmentStatusEvents).values({shipmentId:original.id,userId:original.userId,actorUserId:actorId,status:cancelled.status,source:"shipment_coin_refund",action:"COIN_REFUNDED",dedupeKey:"app_cashier_coin_refund_v1",shipmentRevision:cancelled.revision,metadata:{unit:"COIN_V1",debitLedgerId:r.debitLedgerId,refund,evidenceReference}});return refund;
}
function pristineMixedTransfer(c:Context):boolean{
 const {s,rows,history}=c,f=rows.cashFunding,p=rows.payments[0];return f?.kind==="MIXED"&&!f.releaseOperationId&&BigInt(f.transferCents)>BigInt(0)&&s.status==="PENDING_PAYMENT"&&s.paymentMethod==="TRANSFER"&&!s.completedAt&&!s.deliveredAt&&!s.loadingDate&&!s.containerDate&&s.transactionId===null&&!s.invoiceNumber&&!s.invoiceDate&&!s.invoiceStatus&&!s.paymentProof&&!s.paymentProofUploadedAt&&rows.payments.length===1&&!rows.invoices.length&&!rows.transfers.length&&!rows.intents.length&&!history.length&&!!p&&p.id===f.paymentId&&p.userId===s.userId&&p.relatedType==="shipment"&&p.relatedId===s.id&&p.status==="pending"&&!p.paymentDate&&!p.refundAmount&&!p.errorMessage&&!hasExternalPaymentEvidence(p)&&p.paymentMethod==="transfer"&&p.merchantTradeNo===`TRANSFER-${s.shipmentNo}`&&decimalToCashCents(p.amount).toString()===f.feeCents&&base(s)===f.feeCents&&decimalToCashCents(s.paymentSurcharge??"0")===BigInt(0);
}

// Checkout coupons use a trusted original server main-freight decomposition only.
import { consumePiggyCoinItemTx } from "./piggyCoinsItems";
import { readShipmentZeroCouponPaidTx, writeShipmentZeroCouponPaidTx } from "./shipmentCouponFunding";
export type ShipmentItemQuote={unit:"TWD_CENTS";shipmentId:number;revision:number;paymentId:number;inventoryId:string;title:string;eligibleMainCents:number;existingMainDiscountCents:number;totalDiscountCents:number;incrementalDiscountCents:number;grossCents:string;netCents:string;confirmationToken:string};
export type ShipmentItemResult=Omit<ShipmentItemQuote,"confirmationToken">&{operationKey:string;useId:string;replayed:boolean};
type ItemSnapshot={version:1;userId:number;requestHash:string;result:ShipmentItemResult};
function itemSnapshot(s:Shipment):ItemSnapshot|null {
  const raw=cashObject(s.breakdownJson).piggyCoinItemRedemption;if(raw===undefined)return null;
  const v=cashObject(raw),r=cashObject(v.result);
  if(v.version!==1||v.userId!==s.userId||typeof v.requestHash!=="string"||!HEX.test(v.requestHash)||r.unit!=="TWD_CENTS"||r.shipmentId!==s.id||!Number.isSafeInteger(r.revision)||Number(r.revision)>s.revision||!Number.isSafeInteger(r.paymentId)||typeof r.operationKey!=="string"||!KEY.test(r.operationKey)||![r.inventoryId,r.useId].every(x=>typeof x==="string"&&/^[a-f0-9-]{36}$/.test(x))||![r.eligibleMainCents,r.existingMainDiscountCents,r.totalDiscountCents,r.incrementalDiscountCents].every(x=>typeof x==="number"&&Number.isSafeInteger(x)&&x>=0)||Number(r.incrementalDiscountCents)<=0||Number(r.totalDiscountCents)-Number(r.existingMainDiscountCents)!==r.incrementalDiscountCents||Number(r.totalDiscountCents)>Number(r.eligibleMainCents)||![r.grossCents,r.netCents].every(x=>typeof x==="string"&&/^(0|[1-9]\d*)$/.test(x))||BigInt(r.grossCents as string)-BigInt(r.incrementalDiscountCents as number)!==BigInt(r.netCents as string))fail("COIN_ITEM_SNAPSHOT_INVALID","CONFLICT");
  return v as unknown as ItemSnapshot;
}
async function itemEvidence(tx:ShipmentTx,s:Shipment,v:ItemSnapshot){
  const r=v.result,e=await tx.select().from(shipmentStatusEvents).where(and(eq(shipmentStatusEvents.shipmentId,s.id),eq(shipmentStatusEvents.dedupeKey,"app_cashier_item_v1")));
  const use=(await tx.execute(sql`SELECT * FROM piggy_coin_item_uses WHERE id=${r.useId}::uuid`)).rows[0];
  if(e.length!==1||e[0].action!=="COIN_ITEM_CONSUMED"||e[0].userId!==s.userId||cashHash(e[0].metadata)!==cashHash(v)||!use||use.state!=="CONSUMED"||Number(use.user_id)!==s.userId||use.order_kind!=="shipment"||Number(use.order_id)!==s.id||use.inventory_id!==r.inventoryId||Number(use.benefit_money_cents)!==r.totalDiscountCents)fail("COIN_ITEM_RECEIPT_INVALID","CONFLICT");
  if(r.netCents==="0")await readShipmentZeroCouponPaidTx(tx,s);
  return r;
}
function originalItemBasis(s:Shipment){
  const b=cashObject(s.breakdownJson),basis=cashObject(b.checkoutBenefitBasis),membership=cashObject(b.businessMembershipPricing);
  const trusted=basis.version===1&&basis.unit==="TWD_CENTS"&&basis.origin==="ORIGINAL_SERVER_PRICING";
  const eligible=trusted?basis.eligibleMainCents:membership.version===1&&membership.unit==="TWD_CENTS"?membership.eligibleMainCents:undefined;
  const existing=trusted?basis.existingMainDiscountCents:membership.effectiveMainDiscountCents;
  const total=decimalToCashCents(b.finalTotal).toString();
  if(typeof eligible!=="number"||!Number.isSafeInteger(eligible)||eligible<0||typeof existing!=="number"||!Number.isSafeInteger(existing)||existing<0||existing>eligible||trusted&&String(basis.totalCents)!==total||base(s)!==total)fail("本單缺少可核實的主運費優惠明細，暫不可用券");
  return {eligible,existing};
}
async function itemFresh(tx:ShipmentTx,c:Context,inventoryId:string):Promise<ShipmentItemQuote>{
  if(!/^[a-f0-9-]{36}$/.test(inventoryId))fail("抵用券格式無效","BAD_REQUEST");
  const cfg=await config(tx);if(cfg.flags.transferEnabled!==true||cfg.flags.pointsEnabled!==true)fail("本單抵用券通道未開放","FORBIDDEN");
  await assertShipmentCancellationOpenTx(tx,c.s.id);
  if(cashObject(c.s.breakdownJson).mode==="sea_express"||coinSnapshot(c.s)||itemSnapshot(c.s))fail("本單已折抵或須沿原核價流程","FORBIDDEN");
  const reason=onlineReason(c,true);if(reason)fail(reason,"FORBIDDEN");
  if(!shipmentProofEligibility(c.s,c.rows,c.history).allowed||c.event)fail("本單不可新增抵用券","FORBIDDEN");await validateShipmentStatusSources(tx,c.s);
  const {eligible,existing}=originalItemBasis(c.s);
  const item=(await tx.execute(sql`SELECT * FROM piggy_coin_inventory WHERE id=${inventoryId}::uuid AND user_id=${c.s.userId}`)).rows[0];
  if(!item||item.status!=="AVAILABLE"||!["VOUCHER","SHIPPING_DISCOUNT"].includes(String(item.kind)))fail("抵用券已使用或不屬於本人","FORBIDDEN");
  const benefit=cashObject(item.benefit);if(benefit.scope&&benefit.scope!=="shipment")fail("此抵用券不適用集運","FORBIDDEN");
  let concession:number;
  if(item.kind==="VOUCHER"){if(!Number.isSafeInteger(benefit.moneyCents)||Number(benefit.moneyCents)<=0)fail("券額待確認");concession=Math.min(eligible,Number(benefit.moneyCents));}
  else {if(!Number.isSafeInteger(benefit.discountPercent)||Number(benefit.discountPercent)<1||Number(benefit.discountPercent)>=100)fail("優惠卡規則待確認");concession=Number((BigInt(eligible)*BigInt(100-Number(benefit.discountPercent))+BigInt(50))/BigInt(100));}
  const total=Math.max(existing,concession),increment=total-existing,gross=base(c.s)!,net=BigInt(gross)-BigInt(increment);
  if(increment<=0)fail("原優惠已較優，不能重疊使用此券");if(net<0n||net===0n&&item.kind!=="VOUCHER")fail("抵用額或原券權威待確認");assertPointsRealSafe(centsToCashDecimal(net));
  const payload={unit:"TWD_CENTS" as const,shipmentId:c.s.id,revision:c.s.revision,paymentId:c.rows.payments[0].id,inventoryId,title:String(item.title),eligibleMainCents:eligible,existingMainDiscountCents:existing,totalDiscountCents:total,incrementalDiscountCents:increment,grossCents:gross,netCents:net.toString()};
  if(!ENV.cookieSecret)fail("付款服務尚未完成設定");return {...payload,confirmationToken:createHmac("sha256",ENV.cookieSecret).update(cashHash(["shipping_item_v1",payload,fingerprint(c),cfg.fingerprint,item])).digest("hex")};
}
export async function shipmentItemQuote(shipmentId:number,actorId:number,inventoryId:string){return withTransaction(async(tx:ShipmentTx)=>itemFresh(tx,await context(tx,shipmentId,actorId),inventoryId));}
export async function shipmentItemConfirm(shipmentId:number,actorId:number,input:{inventoryId:string;expectedRevision:number;confirmationToken:string;operationKey:string}):Promise<ShipmentItemResult>{
  if(!KEY.test(input.operationKey)||!HEX.test(input.confirmationToken)||!Number.isSafeInteger(input.expectedRevision))fail("抵用券確認資料無效","BAD_REQUEST");const hash=cashHash(input);
  return withTransaction(async(tx:ShipmentTx)=>{const c=await context(tx,shipmentId,actorId),prior=itemSnapshot(c.s);if(prior){if(prior.requestHash!==hash||prior.result.operationKey!==input.operationKey)fail("已有原抵用券操作","CONFLICT");return {...await itemEvidence(tx,c.s,prior),replayed:true};}
    if(c.s.revision!==input.expectedRevision)fail("本單已更新，請重新預覽","CONFLICT");await lockPiggyCoins(tx);const q=await itemFresh(tx,c,input.inventoryId);if(q.confirmationToken!==input.confirmationToken)fail("券或本單資料已變更，請重新預覽","CONFLICT");
    const use=await consumePiggyCoinItemTx(tx,{userId:actorId,inventoryId:q.inventoryId,orderKind:"shipment",orderId:shipmentId,eligibleMoneyCents:q.eligibleMainCents,existingDiscountCents:q.existingMainDiscountCents,businessKey:`shipping:item:${shipmentId}`});
    if(use.incrementalDiscountCents!==q.incrementalDiscountCents||use.totalDiscountCents!==q.totalDiscountCents)fail("COIN_ITEM_QUOTE_CHANGED","CONFLICT");
    const {confirmationToken:_,...amounts}=q,result:ShipmentItemResult={...amounts,revision:q.revision+1,operationKey:input.operationKey,useId:use.useId,replayed:false},snapshot:ItemSnapshot={version:1,userId:actorId,requestHash:hash,result};
    const write=await updateShipmentLocked(tx,shipmentId,{totalCost:Number(centsToCashDecimal(BigInt(q.netCents))),pointsDiscount:centsToCashDecimal(BigInt(q.incrementalDiscountCents)),breakdownJson:{...cashObject(c.s.breakdownJson),piggyCoinItemRedemption:snapshot}},{expectedRevision:c.s.revision,expectedStatus:"PENDING_PAYMENT",actorUserId:actorId,source:"shipment_coin_item_save"});
    await (await import("./piggyCoinsDailyBudget")).reviseDailyShipmentQuoteTx(tx,write.after,{reason:"CASHIER_COUPON_SELECTION"});
    const [p]=await tx.update(payments).set({amount:centsToCashDecimal(BigInt(q.netCents)),updatedAt:new Date()}).where(and(eq(payments.id,q.paymentId),eq(payments.status,"pending"),eq(payments.amount,c.rows.payments[0].amount))).returning();if(!p)fail("COIN_ITEM_PAYMENT_SYNC_FAILED","CONFLICT");
    await tx.insert(shipmentStatusEvents).values({shipmentId,userId:actorId,actorUserId:actorId,status:c.s.status,source:"shipment_coin_item_save",action:"COIN_ITEM_CONSUMED",dedupeKey:"app_cashier_item_v1",shipmentRevision:write.after.revision,metadata:snapshot});
    if(q.netCents==="0"){
      await writeShipmentZeroCouponPaidTx(tx,write.after,c.rows.payments[0]);
      await updateShipmentLocked(tx,shipmentId,{status:"PENDING"},{expectedRevision:write.after.revision,expectedStatus:"PENDING_PAYMENT",actorUserId:actorId,source:"shipment_coupon_funding",couponPaidOperationKey:input.operationKey});
    }
    return itemEvidence(tx,write.after,snapshot);
  });
}
export async function shipmentItemReceipt(shipmentId:number,actorId:number,key?:string){if(key&&!KEY.test(key))fail("抵用券原收據格式無效","BAD_REQUEST");return withTransaction(async(tx:ShipmentTx)=>{const c=await context(tx,shipmentId,actorId),s=itemSnapshot(c.s);return s&&(!key||s.result.operationKey===key)?{state:"CONFIRMED" as const,result:await itemEvidence(tx,c.s,s)}:{state:"UNKNOWN" as const};});}

/** Same parent transaction as the original durable cashier event. */
async function seaQuote(tx:ShipmentTx,c:Context,cfg:Config,r:CheckoutOptions,funding?:SeaFundingInput):Promise<CheckoutOptions>{
  const sea=await lockSeaExpressFinancialContext(tx,c.s.id,{role:"MEMBER",id:c.s.userId});
  if(!sea)fail("SEA_SHIPMENT_REQUIRED");
  if(sea.surchargeReceipt){r.reason="本單已有原海快付款，請只查原紀錄";return r;}
  await validateSeaProofIdentity(sea);
  if(c.s.status!=="PENDING_PAYMENT"||c.history.length||c.s.paymentProof||c.rows.invoices.length||c.rows.transfers.length)fail("SEA_NEW_CHECKOUT_CONFLICT");
  let preview:Awaited<ReturnType<typeof previewSeaFundingTx>>;
  try{preview=await previewSeaFundingTx(tx,c.s,sea.settlement,funding);}catch(e){
    if(!funding && e instanceof TRPCError && e.message==='SEA_FUNDING_NUMERIC_MIGRATION_REQUIRED'){
      r.reason='本單新抵用通道待確認；仍可使用原銀行轉帳';
      if(r.transferEnabled&&r.baseCents&&r.baseCents!=='0'){r.options.push({id:'transfer',label:'銀行轉帳',baseCents:r.baseCents,feeCents:'0',totalCents:r.baseCents});r.payable=true;r.confirmationToken=token(c,cfg,r.options);}return r;
    }throw e;
  }
  r.seaPreview={...preview,paymentQuotes:[]};
  r.baseCents=(BigInt(preview.netCents)-BigInt(preview.cashCents)).toString();
  const gates=parseClientPaymentFeatureFlags(cfg.flags);
  for(const method of ["transfer","ecpay","newebpay"] as const){
    if(method==="transfer"?!r.transferEnabled:!gates[`${method}Enabled`]||!cfg.ready[method])continue;
    const policy=await readSeaSurchargePolicyTx(tx,method,BigInt(preview.netCents));
    const total=BigInt(r.baseCents)+BigInt(policy.handlingFeeCents);
    const providerKey=method==='transfer'?sea.payments[0]?.merchantTradeNo:await uniqueProviderNumber(tx,c,method);
    const couponZero=preview.netCents==="0"&&!!preview.input.inventoryId&&preview.coinDiscountCents==="0"&&preview.cashCents==="0";
    const coinZero=(await import("./seaExpressFunding")).isNewSeaCoinZero(c.s,BigInt(preview.grossCents),BigInt(preview.itemDiscountCents),BigInt(preview.coinDiscountCents),preview.input.coins??0,BigInt(preview.cashCents));
    const reason=total===0n&&!(method==='transfer'&&(BigInt(preview.cashCents)>0n||couponZero||coinZero))?"NO_AMOUNT":method!=="transfer"&&total%100n!==0n?"SEA_GATEWAY_WHOLE_TWD_REQUIRED":method!=="transfer"&&!providerKey?"SEA_ORIGINAL_MERCHANT_KEY_PROVIDER_FORMAT_UNCONFIRMED":null;
    r.seaPreview.paymentQuotes!.push({method,feeCents:policy.handlingFeeCents,providerCents:total.toString(),available:reason===null,reason});
    if(reason)continue;
    r.options.push({id:method,label:method==="transfer"?"銀行轉帳":method==="ecpay"?"信用卡（綠界）":"信用卡（藍新）",baseCents:r.baseCents,feeCents:policy.handlingFeeCents,totalCents:total.toString()});
  }
  r.payable=r.options.length>0;
  r.reason=r.payable?(r.options.some(o=>o.id!=="transfer")?null:r.seaPreview.paymentQuotes!.some(q=>q.reason==="SEA_GATEWAY_WHOLE_TWD_REQUIRED")?"非整元線上收款能力未確認，請依精確金額銀行轉帳":"原付款編號的供應商相容性未確認，請使用銀行轉帳"):"本次沒有可用付款方式，請調整抵用金額";
  if(r.payable)r.confirmationToken=createHmac("sha256",ENV.cookieSecret).update(cashHash([token(c,cfg,r.options),preview])).digest("hex");
  return r;
}
async function reserveSeaCashierTx(tx:ShipmentTx,c:Context,input:CheckoutInput,chosen:CheckoutOptions["options"][number],requestHash:string){
  const sea=await lockSeaExpressFinancialContext(tx,c.s.id,{role:"MEMBER",id:c.s.userId});if(!sea)fail("SEA_SHIPMENT_REQUIRED");
  const reservation=await reserveCanonicalSeaSurchargeTx(sea,{relatedType:"shipment",relatedId:c.s.id,existingPaymentId:sea.payments[0].id,merchantTradeNo:sea.payments[0].merchantTradeNo,paymentMethod:input.method==="transfer"?"transfer":"credit_card",gateway:input.method,amount:centsToCashDecimal(BigInt(chosen.totalCents)),canonicalSurcharge:{...(input.method!=="transfer"?{appProviderAlias:true as const}:{}),operationKey:input.operationKey,expectedRevision:input.expectedRevision,...(input.seaFunding?{funding:input.seaFunding}:{})}},{role:"MEMBER",id:c.s.userId});
  const i:Intent={version:1,shipmentId:c.s.id,paymentId:reservation.payment.id,revision:sea.shipment.revision,expectedRevision:input.expectedRevision,method:input.method,baseCents:chosen.baseCents,feeCents:chosen.feeCents,totalCents:chosen.totalCents,operationKey:input.operationKey,actorId:c.s.userId,merchantTradeNo:reservation.payment.merchantTradeNo,requestHash,sourceHash:fingerprint({...c,s:sea.shipment}),identityHash:"",state:input.method==="transfer"?"READY":"DISPATCHING",sea:{identity:reservation.identity,fullTotalCents:decimalToCashCents(reservation.payment.amount).toString(),...(input.seaFunding?{funding:input.seaFunding}:{})}};
  i.identityHash=intentIdentityHash(i);
  await tx.insert(shipmentStatusEvents).values({shipmentId:c.s.id,userId:c.s.userId,actorUserId:c.s.userId,previousStatus:sea.shipment.status,status:sea.shipment.status,source:SOURCE,action:ACTION,dedupeKey:SLOT,shipmentRevision:i.revision,metadata:i});
  return {intent:i};
}
async function originalSeaResult(c:Context,i:Intent,replayed:boolean):Promise<CheckoutResult>{
  const sea=await lockSeaExpressFinancialContext(c.tx,c.s.id,{role:"MEMBER",id:c.s.userId});
  if(!sea||cashHash(sea.identity)!==cashHash(i.sea!.identity)||sea.surchargeReceipt?.operationKey!==i.operationKey||sea.payments.length!==1)fail("SEA_APP_RECEIPT_IDENTITY_INVALID","CONFLICT");
  const p=sea.payments[0],funding=cashObject(c.s.breakdownJson).seaFunding as {providerCents?:string;cashCents?:string}|undefined;
  const residual=funding?.providerCents??decimalToCashCents(p.amount).toString();
  if(p.id!==i.paymentId||p.merchantTradeNo!==i.merchantTradeNo||p.paymentGateway!==i.method||decimalToCashCents(p.amount).toString()!==i.sea!.fullTotalCents||residual!==i.totalCents||BigInt(i.baseCents)+BigInt(funding?.cashCents??"0")!==decimalToCashCents(c.s.totalCost)||decimalToCashCents(c.s.paymentSurcharge??"0").toString()!==i.feeCents)fail("SEA_APP_RECEIPT_AMOUNTS_INVALID","CONFLICT");
  const events=await c.tx.select().from(shipmentStatusEvents).where(and(eq(shipmentStatusEvents.shipmentId,c.s.id),eq(shipmentStatusEvents.dedupeKey,`sea_fin_payment_${p.id}`))).for("update");
  const original=cashObject(events[0]?.metadata);
  const coinPaid=await (await import("./seaCoinZeroFunding")).readSeaZeroCoinPaidTx(c.tx,c.s,[p]);
  const couponPaid=coinPaid?null:await readShipmentZeroCouponPaidTx(c.tx,c.s,[p]);
  const paid=p.status==="paid"&&original.state==="PAID"&&(!!coinPaid||!!couponPaid||sea.cashFunding.kind==="CASH_FULL"||hasFullOriginalShipmentPayment(c.s,[p],c.history));
  let open=true;try{await assertShipmentCancellationOpenTx(c.tx,c.s.id);}catch{open=false;}
  const ready=open&&p.status==="pending"&&i.state==="READY"&&c.s.revision===i.revision&&c.s.status==="PENDING_PAYMENT"&&!c.history.length&&(i.method==="transfer"?original.state==="RESERVED":original.state==="READY"&&!!i.form);
  const state=paid?"paid":ready?"ready":"unknown";
  const result:CheckoutResult={shipmentId:i.shipmentId,paymentId:i.paymentId,revision:i.revision,method:i.method,baseCents:i.baseCents,feeCents:i.feeCents,totalCents:i.totalCents,operationKey:i.operationKey,state,replayed};
  if(state==="ready"&&i.method!=="transfer")result.appPaymentHandoff={gateway:i.method,url:`/api/app-payment-handoff/${createAppPaymentHandoff({userId:i.actorId,gateway:i.method,actionUrl:i.form!.actionUrl,fields:i.form!.fields})}`};
  return result;
}

/** Canonical original-paid reward hook revalidates checkout evidence in its SAME transaction.
 * Does not create funding, mutate receipt, acquire a second connection or re-price fees.
 * Payment may by now include a canonical gateway fee, so only original offset authority
 * is checked here; daily settlement independently checks full paid amount/proof. */
export async function assertDailyShipmentOffsetsTx(tx:ShipmentTx,s:Shipment):Promise<void>{
 const b=cashObject(s.breakdownJson);
 if(b.seaFunding!==undefined){
   const ps=await tx.select().from(payments).where(and(eq(payments.relatedType,"shipment"),eq(payments.relatedId,s.id))).for("share");
   await (await import("./seaExpressFunding")).readVerifiedSeaFundingTx(tx,s,ps);return;
 }
 const coin=coinSnapshot(s),item=itemSnapshot(s);
 if(!coin&&!item)return; // Legacy POINTS has its own original verifier; no reinterpretation.
 let offset=0n;
 if(item){
   const r=await itemEvidence(tx,s,item),inventory=(await tx.execute(sql`SELECT * FROM piggy_coin_inventory WHERE id=${r.inventoryId}::uuid FOR SHARE`)).rows[0];
   const receipt=(await tx.execute(sql`SELECT * FROM piggy_coin_receipts WHERE actor_id=${s.userId} AND request_id=${`item-consume:${r.inventoryId}`} AND operation='item.consume' FOR SHARE`)).rows[0];
   const payload={userId:s.userId,inventoryId:r.inventoryId,orderKind:"shipment",orderId:s.id,eligibleMoneyCents:r.eligibleMainCents,existingDiscountCents:r.existingMainDiscountCents,businessKey:`shipping:item:${s.id}`};
   if(!inventory||inventory.status!=="USED"||Number(inventory.user_id)!==s.userId||inventory.used_order_kind!=="shipment"||Number(inventory.used_order_id)!==s.id||!receipt||receipt.request_hash!==coinHash({operation:"item.consume",payload})||cashObject(receipt.result).useId!==r.useId||cashObject(receipt.result).incrementalDiscountCents!==r.incrementalDiscountCents||cashObject(receipt.result).totalDiscountCents!==r.totalDiscountCents)fail("COIN_ITEM_ORIGINAL_RECEIPT_REQUIRED","CONFLICT");
   offset+=BigInt(r.incrementalDiscountCents);
 }
 if(coin){
   const r=coin.result;
   const events=await tx.select().from(shipmentStatusEvents).where(and(eq(shipmentStatusEvents.shipmentId,s.id),eq(shipmentStatusEvents.dedupeKey,COIN_SLOT)));
   const ledger=(await tx.execute(sql`SELECT l.*,p.actor_id,p.request_id,p.operation,p.request_hash,p.result AS receipt_result FROM piggy_coin_ledger l JOIN piggy_coin_receipts p ON p.id=l.receipt_id WHERE l.id=${r.debitLedgerId}::uuid FOR SHARE OF l,p`)).rows[0];
   const payload={userId:s.userId,coins:r.coins,orderKind:"shipment",orderId:s.id,businessKey:`fund:shipment:${s.id}`,requestId:r.operationKey,...(r.integerCheckoutRule?{integerNtd:true}:{})},receipt=cashObject(ledger?.receipt_result);
   if(events.length!==1||cashHash(events[0].metadata)!==cashHash(coin)||events[0].action!=="COIN_REDEEMED"||events[0].userId!==s.userId||!ledger||ledger.unit!=="COIN_V1"||ledger.kind!=="CHECKOUT"||ledger.reverses_id||Number(ledger.user_id)!==s.userId||Number(ledger.delta_coins)!==-r.coins||ledger.business_key!==`fund:shipment:${s.id}`||ledger.receipt_id!==r.receiptId||Number(ledger.actor_id)!==s.userId||ledger.request_id!==r.operationKey||ledger.operation!=="funding.debit"||ledger.request_hash!==coinHash({operation:"funding.debit",payload})||receipt.state!=="CONFIRMED"||receipt.receiptId!==r.receiptId||receipt.ledgerId!==r.debitLedgerId||receipt.coins!==r.coins||cashObject(ledger.metadata).orderKind!=="shipment"||cashObject(ledger.metadata).orderId!==s.id)fail("COIN_DEBIT_ORIGINAL_RECEIPT_REQUIRED","CONFLICT");
   offset+=BigInt(r.discountCents);
 }
 if(offset!==decimalToCashCents(s.pointsDiscount??"0"))fail("COIN_OFFSET_ORIGINAL_RECONCILIATION_REQUIRED","CONFLICT");
}

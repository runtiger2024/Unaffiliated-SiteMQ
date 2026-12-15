import { createHash, randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import {
  activityLogs,
  bankTransfers,
  invoiceAllowances,
  invoices,
  paymentProofEvents,
  payments,
  shipmentStatusEvents,
  shipments,
  type Invoice,
  type Shipment,
} from "../../drizzle/schema";
import type {
  CancellationActor,
  CancellationView,
  SubmitShipmentCancellationInput,
  ReviewShipmentCancellationInput,
} from "../../shared/shipmentCancellation";
import { withTransaction } from "../db";
import {
  hasFullManualShipmentPayment,
  hasFullOriginalShipmentPayment,
  lockShipmentRow,
  type ShipmentTx,
} from "./shipmentCompletion";
import { cancellationBlockReason } from "./shipmentLifecycle";
import { assertOriginalCashPaidTx } from "./cashFundingIntegration";
import { readShipmentCashFundingTx } from "./cashWalletFunding";
import { hasExternalPaymentEvidence } from "./v414ProofEligibility";
import { assertSeaCashCancellationIntentsTx } from "./seaExpressFinancialGuard";
import {
  cancelShipmentsTx,
  finalizeReviewedShipmentCancellationTx,
  staffScope,
} from "./shipmentCancellation";
import {
  CANCELLATION_ACTION,
  cancellationActive,
  cancellationJournal,
  confirmedShipmentCancellationVoid,
  confirmedShipmentInvoiceVoid,
  latestCancellation,
  object,
  readCancellationEventsTx,
  shipmentInvoiceIdentity,
  shipmentInvoiceState,
  type CancellationJournal,
} from "./shipmentCancellationFence";
import {
  getShipmentInvoiceMerchantIdentity,
  queryShipmentInvoiceExact,
  shipmentMerchantBan,
  voidShipmentInvoiceExact,
} from "./amego";
import {
  originalUnpaidIdentityTx,
  unpaidHash,
  unpaidReleaseAllowed,
  validProviderClosure,
} from "./shipmentUnpaidPayment";
import type {
  NewebpayPaymentIdentity,
  NewebpayPaymentQueryResult,
} from "./newebpayPaymentQuery";
import { queryOriginalNewebpayPayment } from "./newebpay";
export type {
  CancellationActor,
  CancellationView,
  SubmitShipmentCancellationInput,
  ReviewShipmentCancellationInput,
} from "../../shared/shipmentCancellation";

function fail(
  message: string,
  code: "BAD_REQUEST" | "CONFLICT" | "FORBIDDEN" | "NOT_FOUND" = "CONFLICT"
): never {
  throw new TRPCError({ code, message });
}
const hash = (v: unknown) =>
  createHash("sha256").update(JSON.stringify(v)).digest("hex");
const physicalBlock = (s: Shipment) =>
  cancellationBlockReason({
    ...s,
    invoiceNumber: null,
    invoiceDate: null,
    invoiceStatus: null,
    paymentProof: null,
    paymentStatus: null,
    transactionId: null,
  });
function validate(
  input: SubmitShipmentCancellationInput,
  actor: CancellationActor
) {
  if (
    !Number.isSafeInteger(input.shipmentId) ||
    input.shipmentId < 1 ||
    !Number.isSafeInteger(input.expectedRevision) ||
    input.expectedRevision < 1 ||
    !Number.isSafeInteger(actor.id) ||
    actor.id < 1 ||
    !["MEMBER", "STAFF"].includes(actor.role) ||
    !/^[A-Za-z0-9_.:-]{8,128}$/.test(input.operationKey) ||
    !input.reason?.trim() ||
    input.reason.trim().length > 500
  )
    fail("取消申請資料無效；請填寫原因（最多500字）", "BAD_REQUEST");
}
async function authorize(
  tx: ShipmentTx,
  row: Shipment,
  actor: CancellationActor
) {
  if (
    !Number.isSafeInteger(actor.id) ||
    actor.id < 1 ||
    !["MEMBER", "STAFF"].includes(actor.role)
  )
    fail("無權限", "FORBIDDEN");
  if (actor.role === "MEMBER") {
    if (row.userId !== actor.id) fail("集運單不存在", "NOT_FOUND");
  } else {
    const scope = await staffScope(tx, actor.id);
    if (scope && (row.warehouseId === null || !scope.has(row.warehouseId)))
      fail("此集運單不在您的倉庫範圍", "FORBIDDEN");
  }
}
async function context(
  tx: ShipmentTx,
  shipmentId: number,
  actor: CancellationActor
) {
  const row = await lockShipmentRow(tx, shipmentId);
  await authorize(tx, row, actor);
  const ps = await tx
    .select()
    .from(payments)
    .where(
      and(
        eq(payments.relatedType, "shipment"),
        eq(payments.relatedId, shipmentId)
      )
    )
    .orderBy(asc(payments.id))
    .for("update");
  const ledger = await tx
    .select()
    .from(invoices)
    .where(eq(invoices.shipmentId, shipmentId))
    .orderBy(asc(invoices.id))
    .for("update");
  const ts = ps.length
    ? await tx
        .select()
        .from(bankTransfers)
        .where(
          inArray(
            bankTransfers.paymentId,
            ps.map(p => p.id)
          )
        )
        .orderBy(asc(bankTransfers.id))
        .for("update")
    : [];
  const proofs = await tx
    .select()
    .from(paymentProofEvents)
    .where(eq(paymentProofEvents.shipmentId, shipmentId))
    .orderBy(asc(paymentProofEvents.id));
  const events = await readCancellationEventsTx(tx, shipmentId);
  let paid = false,
    cashInvalid = false;
  try {
    const funding = await readShipmentCashFundingTx(tx, row, ps);
    if (funding.kind !== "NONE" && !funding.releaseOperationId) {
      try {
        await assertOriginalCashPaidTx(tx, row, ps, ts, proofs);
        paid = true;
      } catch {
        if (
          funding.kind === "CASH_FULL" ||
          ps.some(p => p.status === "paid" || p.paymentDate)
        )
          cashInvalid = true;
      }
    } else if (funding.kind === "NONE") {
      paid = !!await (await import("./shipmentCoinZeroFunding")).readShipmentZeroCoinPaidTx(tx,row,ps) || !!await (await import("./shipmentCouponFunding")).readShipmentZeroCouponPaidTx(tx,row,ps) || hasFullOriginalShipmentPayment(row, ps, proofs);
      if (!paid && ps.length) {
        const audits = await tx
          .select()
          .from(activityLogs)
          .where(
            and(
              eq(activityLogs.action, "UPDATE_PAYMENT_STATUS"),
              inArray(
                activityLogs.targetId,
                ps.map(p => String(p.id))
              )
            )
          )
          .orderBy(asc(activityLogs.id));
        paid = hasFullManualShipmentPayment(row, ps, ts, audits);
      }
    }
  } catch {
    cashInvalid = true;
  }
  const sea = events.filter(
    e =>
      e.action === "SEA_FINANCIAL_INTENT" || e.dedupeKey?.startsWith("sea_fin_")
  );
  let unresolvedIntent = sea.some(e => object(e.metadata).state !== "NOT_SENT");
  if (unresolvedIntent && !paid) {
    try {
      unresolvedIntent = !(await assertSeaCashCancellationIntentsTx(
        tx,
        row,
        ps,
        sea
      ));
    } catch {
      /* unsafe */
    }
  }
  // A settled original provider payment may retain its original form forever; it is evidence, not a second pending payment.
  const mirrorPaymentBlock =
    !paid &&
    cancellationBlockReason({
      ...row,
      invoiceNumber: null,
      invoiceDate: null,
      invoiceStatus: null,
      allowUnapprovedProof: true,
    });
  const uncertainPayment =
    cashInvalid ||
    (!!mirrorPaymentBlock && !physicalBlock(row)) ||
    (!paid &&
      (ps.some(
        p =>
          p.userId !== row.userId ||
          p.paymentDate ||
          (p.refundAmount && Number(p.refundAmount) !== 0) ||
          !["pending", "failed", "expired"].includes(p.status) ||
          hasExternalPaymentEvidence(p) ||
          p.paymentMethod !== "transfer"
      ) ||
        ts.some(
          t =>
            t.userId !== row.userId ||
            !["pending", "reviewing", "rejected"].includes(t.status)
        ) ||
        proofs.some(p => p.eventType === "APPROVED") ||
        row.transactionId !== null ||
        unresolvedIntent ||
        events.some(
          e =>
            e.action === "APP_CASHIER_INTENT" &&
            object(e.metadata).state !== "NOT_SENT"
        )));
  let invoiceStatus = shipmentInvoiceState(row, ledger);
  if (
    sea.some(
      e =>
        object(e.metadata).kind === "invoice" &&
        !["NOT_SENT", "ISSUED"].includes(object(e.metadata).state)
    )
  )
    invoiceStatus = "UNKNOWN";
  return {
    row,
    ps,
    ledger,
    events,
    paid,
    uncertainPayment,
    invoiceStatus,
    latest: latestCancellation(events),
    cashInvalid,
    unresolvedIntent,
    ts,
    proofs,
  };
}
type Context = Awaited<ReturnType<typeof context>>;
function view(c: Context): CancellationView {
  const j = c.latest?.journal,
    state =
      c.row.status === "CANCELLED"
        ? "CANCELLED"
        : j?.state === "PAYMENT_CHECK_REQUIRED" &&
            !j.paid &&
            c.paid &&
            !c.uncertainPayment &&
            ["NONE", "ISSUED"].includes(c.invoiceStatus)
          ? "PENDING_REVIEW"
          : (j?.state ?? "NONE"),
    physical = physicalBlock(c.row);
  const active = cancellationActive(state),
    direct =
      !active &&
      !physical &&
      !c.paid &&
      !c.uncertainPayment &&
      c.invoiceStatus === "NONE";
  const block =
    state === "PAYMENT_CHECK_REQUIRED"
      ? "原付款或開票送出／結果待核對，尚未取消；不釋回包裹，退款待人工核對"
      : state === "VOID_PENDING"
        ? "原發票作廢結果待確認，請查詢原票；尚未取消"
        : state === "PENDING_REVIEW"
          ? "取消申請待管理審核；已付款不會自動退款"
          : state === "CANCELLED"
            ? c.paid || j?.paid
              ? "已取消；原款保留，退款待人工處理"
              : "已取消"
            : (physical ??
              (c.uncertainPayment
                ? "原付款結果待核對，請提出取消申請"
                : c.paid || c.invoiceStatus !== "NONE"
                  ? "需申請取消並由管理端核對原款及原票"
                  : null));
  return {
    shipmentId: c.row.id,
    shipmentNo: c.row.shipmentNo,
    revision: c.row.revision,
    state,
    requestKey: j?.requestKey ?? null,
    canCancelDirect: direct,
    canRequestReview: !active && !physical && state !== "CANCELLED",
    blockReason: block,
    reason: j?.customerReason ?? null,
    customerReason: j?.customerReason ?? null,
    reviewReason: j?.reviewReason ?? null,
    paid: c.paid || j?.paid === true,
    invoiceStatus: c.invoiceStatus,
    refundStatus: c.paid || j?.paid ? "MANUAL_REVIEW" : "NOT_REQUIRED",
    ...(j?.paymentCheck ? { paymentCheck: j.paymentCheck } : {}),
    canCheckNewebpay:
      state === "PAYMENT_CHECK_REQUIRED" &&
      c.ps.some(
        p =>
          p.paymentGateway === "newebpay" &&
          ["credit_card", "newebpay_credit"].includes(p.paymentMethod)
      ),
  };
}
function opKey(
  input: SubmitShipmentCancellationInput,
  actor: CancellationActor
) {
  return `cancel_v1_op_${hash([actor.role, actor.id, input.operationKey])}`;
}
function replay(
  c: Context,
  key: string,
  payloadHash: string
): CancellationView | null {
  const event = c.events.find(e => e.dedupeKey === key);
  if (!event) return null;
  const j = cancellationJournal(event);
  if (!j || j.operationHash !== payloadHash) fail("IDEMPOTENCY_KEY_REUSED");
  return j.result ?? view(c);
}
async function bump(tx: ShipmentTx, row: Shipment) {
  const [saved] = await tx
    .update(shipments)
    .set({ revision: row.revision + 1, updatedAt: new Date() })
    .where(and(eq(shipments.id, row.id), eq(shipments.revision, row.revision)))
    .returning();
  if (!saved) fail("REVISION_CONFLICT");
  return saved;
}
async function journal(
  tx: ShipmentTx,
  row: Shipment,
  actor: CancellationActor,
  key: string,
  j: CancellationJournal
) {
  const [event] = await tx
    .insert(shipmentStatusEvents)
    .values({
      shipmentId: row.id,
      userId: row.userId,
      previousStatus: row.status,
      status: row.status,
      source: "shipment_cancel_review",
      actorUserId: actor.id,
      reason: j.reviewReason ?? j.customerReason,
      action: CANCELLATION_ACTION,
      shipmentRevision: row.revision,
      dedupeKey: key,
      metadata: { shipmentCancellationV1: j },
    })
    .returning();
  if (!event) fail("CANCELLATION_JOURNAL_WRITE_FAILED");
  return event;
}
async function saveResult(
  tx: ShipmentTx,
  c: Context,
  event: typeof shipmentStatusEvents.$inferSelect,
  j: CancellationJournal
) {
  const fresh = await context(tx, c.row.id, {
      role: j.actorRole,
      id: j.actorId,
    }),
    result = view(fresh);
  await tx
    .update(shipmentStatusEvents)
    .set({
      metadata: {
        ...object(event.metadata),
        shipmentCancellationV1: { ...j, result },
      },
    })
    .where(eq(shipmentStatusEvents.id, event.id));
  return result;
}
export async function getShipmentCancellation(
  shipmentId: number,
  actor: CancellationActor,
  adapter: ShipmentCancellationInvoiceAdapter = provider
): Promise<CancellationView> {
  if (!Number.isSafeInteger(shipmentId) || shipmentId < 1)
    throw new TRPCError({ code: "BAD_REQUEST" });
  return reconcileShipmentCancellationRead(shipmentId, actor, adapter);
}
export async function submitShipmentCancellation(
  input: SubmitShipmentCancellationInput,
  actor: CancellationActor
): Promise<CancellationView> {
  validate(input, actor);
  const operationHash = hash(["SUBMIT", actor, input]),
    key = opKey(input, actor);
  return withTransaction(async (tx: ShipmentTx) => {
    const c = await context(tx, input.shipmentId, actor),
      previous = replay(c, key, operationHash);
    if (previous) return previous;
    if (c.row.revision !== input.expectedRevision) fail("REVISION_CONFLICT");
    if (c.latest && cancellationActive(c.latest.journal.state))
      fail("已有取消申請，請查詢原申請");
    const blocked = physicalBlock(c.row);
    if (blocked) fail(blocked, "BAD_REQUEST");
    const direct = view(c).canCancelDirect;
    if (direct)
      await cancelShipmentsTx(
        tx,
        {
          ids: [c.row.id],
          single: true,
          reason: input.reason.trim(),
          expectedRevision: c.row.revision,
          source:
            actor.role === "MEMBER" ? "customer_cancel" : "admin_single_cancel",
        },
        actor
      );
    else await bump(tx, c.row);
    const row = await lockShipmentRow(tx, c.row.id);
    const j: CancellationJournal = {
      version: 1,
      requestKey: randomUUID(),
      state: direct
        ? "CANCELLED"
        : c.uncertainPayment || c.invoiceStatus === "UNKNOWN"
          ? "PAYMENT_CHECK_REQUIRED"
          : "PENDING_REVIEW",
      customerReason: input.reason.trim(),
      paid: c.paid,
      operationHash,
      actorId: actor.id,
      actorRole: actor.role,
    };
    const e = await journal(tx, row, actor, key, j);
    return saveResult(tx, c, e, j);
  });
}
export interface ShipmentCancellationInvoiceAdapter {
  merchantIdentity(): Promise<string>;
  lookup(orderId: string, merchantIdentity: string): Promise<unknown>;
  void(
    invoiceNumber: string,
    merchantIdentity: string,
    reason: string
  ): Promise<unknown>;
}
const provider: ShipmentCancellationInvoiceAdapter = {
  merchantIdentity: getShipmentInvoiceMerchantIdentity,
  lookup: queryShipmentInvoiceExact,
  void: voidShipmentInvoiceExact,
};
const fingerprint = (i: Invoice) =>
  hash([
    i.id,
    i.shipmentId,
    i.userId,
    i.orderId,
    i.invoiceNumber,
    i.invoiceDate,
    i.buyerIdentifier,
    i.buyerName,
    i.salesAmount,
    i.taxAmount,
    i.totalAmount,
  ]);
function merchantFor(i: Invoice): string | null {
  const response = object(i.amegoResponse);
  const value =
    object(response.shipmentCancellationVoidV1).merchantIdentity ??
    object(response.piggyOriginalIssueV1).merchantIdentity ??
    object(response.shipmentMerchantIdentityV1).merchantIdentity;
  try {
    shipmentMerchantBan(value);
    return value;
  } catch {
    return null;
  }
}
const SYNC_LOOKUP_DEADLINE_MS = 5_000;
const SYNC_LOOKUP_COOLDOWN_MS = 30_000;

async function hasUnresolvedAllowance(tx: ShipmentTx, invoiceId: number) {
  const allowances = await tx
    .select()
    .from(invoiceAllowances)
    .where(eq(invoiceAllowances.invoiceId, invoiceId))
    .for("update");
  return allowances.some(a => a.status !== "voided");
}
/** Approval belongs to the persisted scoped staff actor, never the status reader. */
async function readApproval(tx: ShipmentTx, c: Context) {
  const latest = c.latest;
  if (
    !latest ||
    latest.journal.decision !== "APPROVE" ||
    !cancellationActive(latest.journal.state) ||
    latest.journal.actorRole !== "STAFF" ||
    latest.event.actorUserId !== latest.journal.actorId ||
    latest.event.userId !== c.row.userId ||
    latest.event.shipmentId !== c.row.id
  )
    return null;
  const approver: CancellationActor = {
    role: "STAFF",
    id: latest.journal.actorId,
  };
  try {
    await authorize(tx, c.row, approver);
    return approver;
  } catch (error) {
    if (error instanceof TRPCError && error.code === "FORBIDDEN") return null;
    throw error;
  }
}
function originalReadIntent(c: Context) {
  const j = c.latest?.journal,
    invoice = c.ledger[0];
  if (
    !j ||
    c.ledger.length !== 1 ||
    !invoice ||
    !["VOID_PENDING", "VOIDED"].includes(c.invoiceStatus) ||
    invoice.orderId !== `SH-${c.row.shipmentNo}` ||
    !invoice.invoiceNumber ||
    !invoice.invoiceDate ||
    invoice.id !== j.invoiceId ||
    !j.voidId ||
    !j.merchantIdentity
  )
    return null;
  const proof = object(
    object(invoice.amegoResponse).shipmentCancellationVoidV1
  );
  if (
    proof.version !== 1 ||
    proof.id !== j.voidId ||
    proof.invoiceId !== invoice.id ||
    proof.orderId !== invoice.orderId ||
    proof.invoiceNumber !== invoice.invoiceNumber ||
    proof.requestKey !== j.requestKey ||
    proof.merchantIdentity !== j.merchantIdentity ||
    merchantFor(invoice) !== j.merchantIdentity ||
    !["UNKNOWN", "CONFIRMED"].includes(proof.state)
  )
    return null;
  return { invoice, proof, identity: j.merchantIdentity };
}
async function boundedOriginalLookup(
  adapter: ShipmentCancellationInvoiceAdapter,
  orderId: string,
  identity: string
): Promise<unknown> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Promise.resolve().then(() => adapter.lookup(orderId, identity)),
      new Promise<null>(resolve => {
        timer = setTimeout(() => resolve(null), SYNC_LOOKUP_DEADLINE_MS);
      }),
    ]);
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}
async function reconcileShipmentCancellationRead(
  shipmentId: number,
  reader: CancellationActor,
  adapter: ShipmentCancellationInvoiceAdapter
): Promise<CancellationView> {
  // Commit a durable lease under the same shipment mutex before any external read.
  const prepared = await withTransaction(async (tx: ShipmentTx) => {
    const c = await context(tx, shipmentId, reader);
    const intent = originalReadIntent(c);
    if (!intent || physicalBlock(c.row)) return { done: view(c) };
    if (await hasUnresolvedAllowance(tx, intent.invoice.id))
      return { done: view(c) };
    const approver = await readApproval(tx, c);
    if (!approver) return { done: view(c) };
    const sync = object(intent.proof.sync),
      now = Date.now();
    if (typeof sync.nextAttemptAt === "number" && sync.nextAttemptAt > now)
      return { done: view(c) };
    const token = randomUUID();
    await tx
      .update(invoices)
      .set({
        amegoResponse: {
          ...object(intent.invoice.amegoResponse),
          shipmentCancellationVoidV1: {
            ...intent.proof,
            sync: {
              token,
              startedAt: now,
              nextAttemptAt: now + SYNC_LOOKUP_COOLDOWN_MS,
            },
          },
        },
        updatedAt: new Date(),
      })
      .where(eq(invoices.id, intent.invoice.id));
    return { c, intent, approver, token };
  });
  if ("done" in prepared) return prepared.done!;
  // Query only the original order under its frozen merchant. Never discover or resend VOID.
  const result = confirmedShipmentCancellationVoid(
    prepared.intent.invoice,
    prepared.c.latest!.journal.requestKey
  )
    ? prepared.intent.proof.result
    : await boundedOriginalLookup(
        adapter,
        prepared.intent.invoice.orderId,
        prepared.intent.identity
      );
  return withTransaction(async (tx: ShipmentTx) => {
    const c = await context(tx, shipmentId, reader),
      intent = originalReadIntent(c);
    if (
      !intent ||
      c.row.revision !== prepared.c.row.revision ||
      c.latest?.event.id !== prepared.c.latest?.event.id ||
      c.latest?.journal.requestKey !== prepared.c.latest?.journal.requestKey ||
      fingerprint(intent.invoice) !== fingerprint(prepared.intent.invoice) ||
      intent.proof.id !== prepared.intent.proof.id ||
      intent.identity !== prepared.intent.identity ||
      object(intent.proof.sync).token !== prepared.token ||
      physicalBlock(c.row)
    )
      return view(c);
    const approver = await readApproval(tx, c);
    if (!approver || approver.id !== prepared.approver.id) return view(c);
    if (await hasUnresolvedAllowance(tx, intent.invoice.id)) return view(c);
    const seller = object(object(result).data).seller_identifier;
    const confirmed =
      (seller === undefined ||
        seller === shipmentMerchantBan(intent.identity)) &&
      confirmedShipmentInvoiceVoid(result, intent.invoice);
    const evidence = {
      ...intent.proof,
      state: confirmed ? "CONFIRMED" : "UNKNOWN",
      result,
      sync: { ...object(intent.proof.sync), finishedAt: Date.now() },
    };
    await tx
      .update(invoices)
      .set({
        status: confirmed ? "voided" : intent.invoice.status,
        amegoResponse: {
          ...object(intent.invoice.amegoResponse),
          shipmentCancellationVoidV1: evidence,
        },
        errorMessage: confirmed ? null : "原發票作廢結果未知，只可查詢原票",
        updatedAt: new Date(),
      })
      .where(eq(invoices.id, intent.invoice.id));
    if (!confirmed || c.uncertainPayment)
      return view(await context(tx, shipmentId, reader));
    await finalizeReviewedShipmentCancellationTx(
      tx,
      c.row,
      c.latest!.journal.requestKey,
      approver,
      c.latest!.journal.reviewReason ?? c.latest!.journal.customerReason
    );
    await tx
      .update(shipments)
      .set({
        invoiceStatus: "voided",
        invoiceNumber: intent.invoice.invoiceNumber,
        invoiceDate: intent.invoice.invoiceDate,
        updatedAt: new Date(),
      })
      .where(eq(shipments.id, shipmentId));
    const j: CancellationJournal = { ...c.latest!.journal, state: "CANCELLED" };
    delete j.result;
    const row = await lockShipmentRow(tx, shipmentId);
    const event = await journal(
      tx,
      row,
      approver,
      `cancel_v1_sync_${prepared.token}`,
      j
    );
    return saveResult(tx, c, event, j);
  });
}
export async function reviewShipmentCancellation(
  input: ReviewShipmentCancellationInput,
  actor: CancellationActor,
  adapter = provider,
  paymentAdapter: ShipmentCancellationPaymentAdapter = {
    query: queryOriginalNewebpayPayment,
  }
): Promise<CancellationView> {
  validate(input, actor);
  if (actor.role !== "STAFF") fail("客戶不能審核或作廢發票", "FORBIDDEN");
  if (input.providerClosure && input.decision !== "CHECK")
    fail("藍新關閉確認只能用於原付款查核", "BAD_REQUEST");
  if (input.decision === "CHECK") {
    const checked = await checkUnpaidNewebpayCancellation(
      input,
      actor,
      paymentAdapter
    );
    if (checked) return checked;
  }
  const operationHash = hash(["REVIEW", actor, input]),
    key = opKey(input, actor);
  // Legacy merchant discovery is read-only and outside locks; freeze only after a full ledger identity match.
  const probe = await withTransaction(async (tx: ShipmentTx) => {
    const c = await context(tx, input.shipmentId, actor);
    const r = replay(c, key, operationHash);
    if (r) return { replayed: r };
    if (c.row.revision !== input.expectedRevision) fail("REVISION_CONFLICT");
    if (c.latest?.journal.requestKey !== input.requestKey)
      fail("取消申請身份不一致");
    const i =
      c.ledger.length === 1 && c.ledger[0].orderId === `SH-${c.row.shipmentNo}`
        ? c.ledger[0]
        : null;
    return {
      invoice: i,
      need:
        input.decision !== "REJECT" &&
        !!i &&
        (!merchantFor(i) ||
          c.invoiceStatus === "UNKNOWN" ||
          input.decision === "CHECK"),
    };
  });
  if ("replayed" in probe) return probe.replayed!;
  let candidate: string | null = null,
    identityResult: unknown = null;
  if (probe.need && probe.invoice) {
    try {
      candidate =
        merchantFor(probe.invoice) ?? (await adapter.merchantIdentity());
      shipmentMerchantBan(candidate);
      identityResult = await adapter.lookup(probe.invoice.orderId, candidate);
    } catch {
      /* remain queryable unknown */
    }
  }
  const prepared = await withTransaction(async (tx: ShipmentTx) => {
    const c = await context(tx, input.shipmentId, actor),
      r = replay(c, key, operationHash);
    if (r) return { done: r };
    if (c.row.revision !== input.expectedRevision) fail("REVISION_CONFLICT");
    const old = c.latest?.journal;
    if (
      !old ||
      old.requestKey !== input.requestKey ||
      !cancellationActive(old.state)
    )
      fail("取消申請已變動");
    const physical = physicalBlock(c.row);
    if (physical) fail(physical, "BAD_REQUEST");
    if (input.decision === "REJECT" && old.decision === "APPROVE")
      fail("已核准／作廢中的申請不得駁回，請查詢原票");
    let j: CancellationJournal = {
      ...old,
      operationHash,
      actorId: actor.id,
      actorRole: actor.role,
      reviewReason: input.reason.trim(),
      paid: c.paid || old.paid,
    };
    delete j.result;
    let invoice =
        c.ledger.length === 1 &&
        c.ledger[0].orderId === `SH-${c.row.shipmentNo}`
          ? c.ledger[0]
          : null,
      identity = invoice ? merchantFor(invoice) : null;
    const queried = object(object(identityResult).data),
      discoveredNumber =
        typeof queried.invoice_number === "string" &&
        /^[A-Z]{2}\d{8}$/.test(queried.invoice_number)
          ? queried.invoice_number
          : null;
    const identityInvoice =
      invoice && !invoice.invoiceNumber && discoveredNumber
        ? { ...invoice, invoiceNumber: discoveredNumber }
        : invoice;
    if (
      invoice &&
      identityInvoice &&
      candidate &&
      probe.invoice &&
      fingerprint(invoice) === fingerprint(probe.invoice) &&
      shipmentInvoiceIdentity(identityResult, identityInvoice)
    ) {
      const seller = object(object(identityResult).data).seller_identifier;
      if (seller === undefined || seller === shipmentMerchantBan(candidate)) {
        identity = candidate;
        if (
          !invoice.invoiceNumber &&
          discoveredNumber &&
          ["C0401", "A0401", "C0501", "A0501"].includes(queried.invoice_type) &&
          typeof queried.invoice_date === "string" &&
          /^\d{8}$/.test(queried.invoice_date)
        ) {
          const { mallOriginalInvoiceDate } = await import(
            "./mallInvoiceSnapshot"
          );
          const date = mallOriginalInvoiceDate(queried.invoice_date);
          if (date)
            [invoice] = await tx
              .update(invoices)
              .set({
                invoiceNumber: discoveredNumber,
                invoiceDate: date,
                status: ["C0401", "A0401"].includes(queried.invoice_type)
                  ? "issued"
                  : invoice.status,
                updatedAt: new Date(),
              })
              .where(eq(invoices.id, invoice.id))
              .returning();
        }
        [invoice] = await tx
          .update(invoices)
          .set({
            amegoResponse: {
              ...object(invoice.amegoResponse),
              shipmentMerchantIdentityV1: {
                version: 1,
                merchantIdentity: identity,
                confirmedBy: actor.id,
                queryResult: identityResult,
              },
            },
            updatedAt: new Date(),
          })
          .where(eq(invoices.id, invoice.id))
          .returning();
      }
    }
    if (invoice) {
      c.ledger = [invoice];
      c.invoiceStatus = shipmentInvoiceState(c.row, c.ledger);
    }
    if (
      invoice &&
      identity &&
      shipmentInvoiceIdentity(identityResult, invoice) &&
      confirmedShipmentInvoiceVoid(identityResult, invoice) &&
      (input.decision === "APPROVE" || old.decision === "APPROVE")
    ) {
      const existing = object(
          object(invoice.amegoResponse).shipmentCancellationVoidV1
        ),
        id = existing.id ?? randomUUID();
      [invoice] = await tx
        .update(invoices)
        .set({
          status: "voided",
          amegoResponse: {
            ...object(invoice.amegoResponse),
            shipmentCancellationVoidV1: {
              ...existing,
              version: 1,
              id,
              invoiceId: invoice.id,
              orderId: invoice.orderId,
              invoiceNumber: invoice.invoiceNumber,
              merchantIdentity: identity,
              requestKey: old.requestKey,
              state: "CONFIRMED",
              result: identityResult,
            },
          },
          updatedAt: new Date(),
        })
        .where(eq(invoices.id, invoice.id))
        .returning();
      c.ledger = [invoice];
      c.invoiceStatus = shipmentInvoiceState(c.row, c.ledger);
    }
    let first = false,
      voidId: string | undefined;
    if (input.decision === "REJECT")
      j = { ...j, state: "REJECTED", decision: "REJECT" };
    else if (c.uncertainPayment)
      j = {
        ...j,
        state: "PAYMENT_CHECK_REQUIRED",
        ...(input.decision === "APPROVE"
          ? { decision: "APPROVE" as const }
          : {}),
      };
    else if (c.invoiceStatus === "NONE") {
      if (input.decision === "APPROVE" || old.decision === "APPROVE")
        j = { ...j, state: "PENDING_REVIEW", decision: "APPROVE" };
      else j = { ...j, state: "PENDING_REVIEW" };
    } else if (
      invoice &&
      identity &&
      ["ISSUED", "VOIDED", "VOID_PENDING"].includes(c.invoiceStatus)
    ) {
      const allowances = await tx
        .select()
        .from(invoiceAllowances)
        .where(eq(invoiceAllowances.invoiceId, invoice.id))
        .for("update");
      if (allowances.some(a => a.status !== "voided"))
        fail("原票已有折讓，請財務核對，不可整票作廢");
      const existing = object(
        object(invoice.amegoResponse).shipmentCancellationVoidV1
      );
      if (input.decision === "APPROVE" || old.decision === "APPROVE") {
        if (input.decision === "CHECK" && !existing.id) {
          j = { ...j, state: "PENDING_REVIEW", decision: "APPROVE" };
        } else {
          voidId = existing.id ?? randomUUID();
          first =
            !existing.id &&
            c.invoiceStatus === "ISSUED" &&
            input.decision === "APPROVE";
          const proof = {
            ...existing,
            version: 1,
            id: voidId,
            invoiceId: invoice.id,
            orderId: invoice.orderId,
            invoiceNumber: invoice.invoiceNumber,
            merchantIdentity: identity,
            requestKey: old.requestKey,
            state: existing.state ?? "DISPATCHING",
            reason: input.reason.trim(),
          };
          if (!existing.id)
            await tx
              .update(invoices)
              .set({
                amegoResponse: {
                  ...object(invoice.amegoResponse),
                  shipmentCancellationVoidV1: proof,
                },
                updatedAt: new Date(),
              })
              .where(eq(invoices.id, invoice.id));
          j = {
            ...j,
            state: "VOID_PENDING",
            decision: "APPROVE",
            invoiceId: invoice.id,
            voidId,
            merchantIdentity: identity,
          };
        }
      } else j = { ...j, state: "PENDING_REVIEW" };
    } else
      j = {
        ...j,
        state: "PAYMENT_CHECK_REQUIRED",
        ...(input.decision === "APPROVE"
          ? { decision: "APPROVE" as const }
          : {}),
      };
    const row = await bump(tx, c.row),
      e = await journal(tx, row, actor, key, j);
    if (
      j.decision === "APPROVE" &&
      c.invoiceStatus === "NONE" &&
      !c.uncertainPayment
    ) {
      await finalizeReviewedShipmentCancellationTx(
        tx,
        row,
        j.requestKey,
        actor,
        input.reason.trim()
      );
      j.state = "CANCELLED";
      await tx
        .update(shipmentStatusEvents)
        .set({ metadata: { shipmentCancellationV1: j } })
        .where(eq(shipmentStatusEvents.id, e.id));
      return { done: await saveResult(tx, c, e, j) };
    }
    if (j.state === "REJECTED" || !invoice || !identity || !j.voidId)
      return { done: await saveResult(tx, c, e, j) };
    return { c, event: e, j, invoice, identity, first };
  });
  if ("done" in prepared) return prepared.done!;
  let result: unknown = null;
  // Reserve commits before VOID. Even a thrown/accepted VOID is never resent; CHECK only queries.
  if (prepared.first) {
    try {
      await adapter.void(
        prepared.invoice.invoiceNumber!,
        prepared.identity,
        input.reason.trim()
      );
    } catch {
      /* lookup may still confirm */
    }
  }
  try {
    result = await adapter.lookup(prepared.invoice.orderId, prepared.identity);
  } catch {
    /* unknown remains recoverable */
  }
  return withTransaction(async (tx: ShipmentTx) => {
    const c = await context(tx, input.shipmentId, actor),
      current = c.latest?.journal;
    if (
      current?.requestKey !== prepared.j.requestKey ||
      current.voidId !== prepared.j.voidId
    )
      fail("取消申請已變動，請重新查詢");
    if (c.row.status === "CANCELLED") return view(c);
    const invoice = c.ledger.find(i => i.id === prepared.invoice.id);
    if (!invoice || fingerprint(invoice) !== fingerprint(prepared.invoice))
      fail("原發票身份已變動");
    const prior = object(
      object(invoice.amegoResponse).shipmentCancellationVoidV1
    );
    if (
      prior.id !== prepared.j.voidId ||
      prior.requestKey !== current.requestKey ||
      prior.merchantIdentity !== prepared.identity
    )
      fail("原作廢意圖已變動");
    const resultSeller = object(object(result).data).seller_identifier;
    const confirmed =
      ((resultSeller === undefined ||
        resultSeller === shipmentMerchantBan(prepared.identity)) &&
        confirmedShipmentInvoiceVoid(result, invoice)) ||
      (prior.state === "CONFIRMED" &&
        confirmedShipmentInvoiceVoid(prior.result, invoice));
    const evidence = {
      ...prior,
      state: confirmed ? "CONFIRMED" : "UNKNOWN",
      result: confirmed && prior.state === "CONFIRMED" ? prior.result : result,
    };
    await tx
      .update(invoices)
      .set({
        status: confirmed ? "voided" : invoice.status,
        amegoResponse: {
          ...object(invoice.amegoResponse),
          shipmentCancellationVoidV1: evidence,
        },
        errorMessage: confirmed ? null : "原發票作廢結果未知，只可查詢原票",
        updatedAt: new Date(),
      })
      .where(eq(invoices.id, invoice.id));
    let j: CancellationJournal = {
      ...current,
      state: confirmed && !c.uncertainPayment ? "CANCELLED" : "VOID_PENDING",
      operationHash,
      actorId: actor.id,
      actorRole: actor.role,
    };
    delete j.result;
    if (confirmed && !c.uncertainPayment) {
      await finalizeReviewedShipmentCancellationTx(
        tx,
        c.row,
        j.requestKey,
        actor,
        input.reason.trim()
      );
      // Mirror update and cancellation live in the same provider-confirmed local transaction.
      await tx
        .update(shipments)
        .set({
          invoiceStatus: "voided",
          invoiceNumber: invoice.invoiceNumber,
          invoiceDate: invoice.invoiceDate,
          updatedAt: new Date(),
        })
        .where(eq(shipments.id, c.row.id));
    } else await bump(tx, c.row);
    const row = await lockShipmentRow(tx, c.row.id),
      event = await journal(
        tx,
        row,
        actor,
        `cancel_v1_finish_${randomUUID()}`,
        j
      );
    const final = await saveResult(tx, c, event, j);
    // Original operation replay returns its committed outcome, not a fresh mutation.
    await tx
      .update(shipmentStatusEvents)
      .set({
        metadata: {
          ...object(prepared.event.metadata),
          shipmentCancellationV1: { ...prepared.j, result: final },
        },
      })
      .where(eq(shipmentStatusEvents.id, prepared.event.id));
    return final;
  });
}
export async function listShipmentCancellationReviews(
  actor: CancellationActor,
  options: { limit?: number } = {}
): Promise<CancellationView[]> {
  if (actor.role !== "STAFF") fail("無權限", "FORBIDDEN");
  const limit = Math.min(100, Math.max(1, options.limit ?? 50));
  return withTransaction(async (tx: ShipmentTx) => {
    const scope = await staffScope(tx, actor.id);
    const events = await tx
      .select()
      .from(shipmentStatusEvents)
      .where(eq(shipmentStatusEvents.action, CANCELLATION_ACTION))
      .orderBy(desc(shipmentStatusEvents.id));
    const seen = new Set<number>(),
      out: CancellationView[] = [];
    for (const e of events) {
      if (seen.has(e.shipmentId)) continue;
      seen.add(e.shipmentId);
      const j = cancellationJournal(e);
      if (!j || !cancellationActive(j.state)) continue;
      const [row] = await tx
        .select()
        .from(shipments)
        .where(eq(shipments.id, e.shipmentId));
      if (
        !row ||
        (scope && (row.warehouseId === null || !scope.has(row.warehouseId)))
      )
        continue;
      out.push(view(await context(tx, row.id, actor)));
      if (out.length >= limit) break;
    }
    return out;
  });
}

export interface ShipmentCancellationPaymentAdapter {
  query(identity: NewebpayPaymentIdentity): Promise<NewebpayPaymentQueryResult>;
}
const unpaidContextHash = (c: Context) =>
  unpaidHash([c.row, c.ps, c.ledger, c.events, c.ts, c.proofs]);

/** External IO is outside locks; every owner/scope/version/financial row is rechecked
 * under the original mutex before any write. No Cancel/Close/VOID/refund is sent here. */
async function checkUnpaidNewebpayCancellation(
  input: ReviewShipmentCancellationInput,
  actor: CancellationActor,
  adapter: ShipmentCancellationPaymentAdapter
): Promise<CancellationView | null> {
  const operationHash = hash(["REVIEW", actor, input]),
    key = opKey(input, actor);
  const prepared = await withTransaction(async (tx: ShipmentTx) => {
    const c = await context(tx, input.shipmentId, actor),
      prior = replay(c, key, operationHash);
    if (prior) return { replayed: prior };
    if (c.row.revision !== input.expectedRevision) fail("REVISION_CONFLICT");
    const old = c.latest?.journal;
    if (
      !old ||
      old.requestKey !== input.requestKey ||
      old.state !== "PAYMENT_CHECK_REQUIRED" ||
      c.paid ||
      old.paid ||
      !c.ps.some(
        p =>
          p.paymentGateway === "newebpay" &&
          ["credit_card", "newebpay_credit"].includes(p.paymentMethod)
      )
    ) {
      if (input.providerClosure)
        fail("此原單不適用未付款關閉確認", "BAD_REQUEST");
      return { skip: true };
    }
    const physical = physicalBlock(c.row);
    if (physical) fail(physical, "BAD_REQUEST");
    if (
      c.cashInvalid ||
      c.unresolvedIntent ||
      c.ts.length ||
      c.proofs.some(p => p.eventType === "APPROVED")
    )
      fail("原付款仍有其他帳務或核款待核對，不會釋回包裹");
    if (input.providerClosure) {
      if (!validProviderClosure(input.providerClosure, new Date()))
        fail("請填寫藍新完整書面關閉依據與有效確認時間", "BAD_REQUEST");
      const { authorizeNewebpayRefundAdmin } = await import(
        "./newebpayRefundAdmin"
      );
      await authorizeNewebpayRefundAdmin(tx, c.row, actor.id);
    }
    let identity: Awaited<ReturnType<typeof originalUnpaidIdentityTx>> | null =
      null;
    try {
      identity = await originalUnpaidIdentityTx(tx, c.row, c.ps, c.events);
    } catch {
      /* Keep an actionable UNKNOWN receipt, never relax original identity. */
    }
    return { fingerprint: unpaidContextHash(c), identity };
  });
  if ("replayed" in prepared) return prepared.replayed!;
  if ("skip" in prepared) return null;
  let result: NewebpayPaymentQueryResult | null = null;
  if (prepared.identity) {
    try {
      result = await adapter.query(prepared.identity);
    } catch {
      /* network/config unknown */
    }
  }
  return withTransaction(async (tx: ShipmentTx) => {
    const c = await context(tx, input.shipmentId, actor),
      prior = replay(c, key, operationHash);
    if (prior) return prior;
    if (
      c.row.revision !== input.expectedRevision ||
      unpaidContextHash(c) !== prepared.fingerprint
    )
      fail("原付款或取消申請已變動，請重新讀取原單", "CONFLICT");
    const old = c.latest!.journal,
      now = new Date();
    let verified = false;
    if (prepared.identity && result) {
      const identity = await originalUnpaidIdentityTx(
        tx,
        c.row,
        c.ps,
        c.events
      );
      verified =
        unpaidHash(identity) === unpaidHash(prepared.identity) &&
        result.merchantId === identity.merchantId &&
        result.mode === identity.mode &&
        result.merchantTradeNo === identity.merchantTradeNo &&
        result.amountMoneyCents === identity.amountMoneyCents &&
        (!identity.tradeNo || result.tradeNo === identity.tradeNo) &&
        /^[a-f0-9]{64}$/.test(result.responseHash) &&
        Number.isFinite(Date.parse(result.checkedAt)) &&
        Math.abs(now.getTime() - Date.parse(result.checkedAt)) <= 60000;
    }
    if (input.providerClosure) {
      const { authorizeNewebpayRefundAdmin } = await import(
        "./newebpayRefundAdmin"
      );
      await authorizeNewebpayRefundAdmin(tx, c.row, actor.id);
      const requestedAt = c.events.find(
        e => cancellationJournal(e)?.requestKey === old.requestKey
      )?.createdAt;
      if (
        !requestedAt ||
        !validProviderClosure(input.providerClosure, now) ||
        Date.parse(input.providerClosure.confirmedAt) < requestedAt.getTime()
      )
        fail(
          "藍新關閉確認時間須在本次取消申請之後，請核對原案件",
          "BAD_REQUEST"
        );
    }
    let j: CancellationJournal = {
      ...old,
      operationHash,
      actorId: actor.id,
      actorRole: actor.role,
      reviewReason: input.reason.trim(),
      state: "PAYMENT_CHECK_REQUIRED",
    };
    delete j.result;
    const safe =
      verified &&
      result &&
      result.tradeNo &&
      /^\d{1,20}$/.test(result.tradeNo) &&
      ["UNPAID", "FAILED", "CANCELLED", "PAID", "REFUNDED"].includes(
        result.outcome
      );
    let savedPayment = c.ps[0];
    if (safe) {
      [savedPayment] = await tx
        .update(payments)
        .set({ newebpayTradeNo: result!.tradeNo, updatedAt: now })
        .where(eq(payments.id, savedPayment.id))
        .returning();
    }
    if (safe && result!.outcome === "PAID") {
      [savedPayment] = await tx
        .update(payments)
        .set({ status: "paid", paymentDate: now, updatedAt: now })
        .where(eq(payments.id, savedPayment.id))
        .returning();
      const { captureWarehouseOriginalProviderPaidTx } = await import(
        "./warehouseCompletion"
      );
      await captureWarehouseOriginalProviderPaidTx(tx, c.row, savedPayment, {
        gateway: "newebpay",
        merchantTradeNo: savedPayment.merchantTradeNo,
        providerTradeNo: result!.tradeNo!,
        amount: savedPayment.amount,
      });
      j = {
        ...j,
        paid: true,
        state: "PENDING_REVIEW",
        paymentCheck: {
          outcome: "PAID",
          checkedAt: now.toISOString(),
          message:
            "藍新已確認原付款成功，已保存原款；請改用已付款取消審核，不會自動刷退。",
        },
      };
      delete j.decision;
    } else {
      const release =
        !!safe &&
        result!.closeStatus === "0" &&
        result!.backStatus === "0" &&
        unpaidReleaseAllowed(result!, input.providerClosure) &&
        c.invoiceStatus === "NONE";
      j.paymentCheck = {
        outcome: release
          ? "UNPAID_TERMINAL"
          : !safe
            ? result?.outcome === "NOT_FOUND" && verified
              ? "NOT_FOUND"
              : "UNKNOWN"
            : "PENDING",
        checkedAt: now.toISOString(),
        message: release
          ? "原付款終止依據已核對；取消後包裹恢復已入庫，可重新下單。"
          : !prepared.identity
            ? "原付款身分或原表單資料不完整，請財務核對；未取消、未釋回包裹。"
            : result?.outcome === "REFUNDED"
              ? "藍新原交易有退款紀錄，請財務核對原款；未釋回包裹。"
              : c.invoiceStatus !== "NONE"
                ? "原發票尚待核對，不能走未開票取消；未釋回包裹。"
                : result?.outcome === "UNPAID" || result?.outcome === "FAILED"
                  ? "藍新目前未付款／未授權成功，但未證明舊付款頁及銀行3D驗證已關閉。請先取得藍新書面關閉確認，再登錄依據；包裹仍保留在原單。"
                  : result?.outcome === "NOT_FOUND"
                    ? "藍新查無原交易；查無紀錄不代表付款入口已關閉，請核對原交易，包裹仍保留在原單。"
                    : "藍新原交易結果尚未確認，請稍後重新查核；未取消、未釋回包裹。",
      };
      if (release) {
        if (input.providerClosure) {
          const closureAt = Date.parse(input.providerClosure.confirmedAt);
          if (
            closureAt <
            c.events
              .filter(e => e.action === "APP_CASHIER_INTENT")
              .at(-1)!
              .createdAt.getTime()
          )
            fail("關閉依據早於原付款，不能取消");
        }
        [savedPayment] = await tx
          .update(payments)
          .set({ status: "expired", updatedAt: now })
          .where(eq(payments.id, savedPayment.id))
          .returning();
        j = {
          ...j,
          paid: false,
          decision: "APPROVE",
          state: "PAYMENT_CHECK_REQUIRED",
          unpaidPayment: {
            version: 1,
            paymentId: savedPayment.id,
            paymentHash: unpaidHash(savedPayment),
            identityHash: unpaidHash(prepared.identity),
            query: result!,
            ...(input.providerClosure
              ? { providerClosure: input.providerClosure }
              : {}),
            actorId: actor.id,
            requestKey: old.requestKey,
          },
        };
      }
    }
    if (j.paymentCheck) j.paymentCheck.operationKey = input.operationKey;
    const row = await bump(tx, c.row),
      event = await journal(tx, row, actor, key, j);
    await tx
      .insert(activityLogs)
      .values({
        action: "CHECK_ORIGINAL_NEWEBPAY_CANCELLATION",
        targetId: String(row.id),
        userId: actor.id,
        userEmail: "",
        details: JSON.stringify({
          shipmentNo: row.shipmentNo,
          paymentId: savedPayment.id,
          outcome: j.paymentCheck?.outcome,
          providerClosureReference: input.providerClosure?.reference ?? null,
          checkedAt: now.toISOString(),
          responseHash: verified ? result?.responseHash : null,
        }),
      });
    if (j.unpaidPayment && j.paymentCheck?.outcome === "UNPAID_TERMINAL") {
      await finalizeReviewedShipmentCancellationTx(
        tx,
        row,
        j.requestKey,
        actor,
        input.reason.trim()
      );
      j.state = "CANCELLED";
      await tx
        .update(shipmentStatusEvents)
        .set({ metadata: { shipmentCancellationV1: j } })
        .where(eq(shipmentStatusEvents.id, event.id));
    }
    return saveResult(tx, c, event, j);
  });
}

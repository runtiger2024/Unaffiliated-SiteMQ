import { savedPointsSnapshot } from "./shipmentPointsMath";
import { readAgentRewardSpendSnapshot } from "./agentRewardBusinessBridge";
import { randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { and, asc, desc, eq, inArray, lt, or, sql } from "drizzle-orm";
import {
  activityLogs,
  bankTransfers,
  packages,
  payments,
  paymentProofEvents,
  shipmentBoxes,
  shipmentStatusEvents,
  shipments,
  transactions,
  users,
  wallets,
  type Shipment,
  type Payment,
  type ShipmentStatusEvent,
  type Wallet,
} from "../../drizzle/schema";
import {
  cashWalletOperations,
  type CashOperationRow,
} from "../../drizzle/cashWalletSchema";
import {
  cashApplyShipmentInputSchema,
  cashCreditOverpaymentInputSchema,
  cashPreviewOverpaymentInputSchema,
  cashPreviewShipmentInputSchema,
  cashOperationsInputSchema,
  cashOperationReceiptInputSchema,
  cashAdminOperationReceiptInputSchema,
  CASH_UNIT,
  type CashApplyResult,
  type CashCreditResult,
  type CashOperationResult,
  type CashOperationReceipt,
  type CashOverpaymentPreview,
  type CashShipmentPreview,
  type CashPreviewOverpaymentInput,
  type CashCreditOverpaymentInput,
} from "../../shared/cashWallet";
import { getDb } from "../db";
import {
  lockShipmentRow,
  validateShipmentStatusSources,
  hasFullOriginalShipmentPayment,
  type ShipmentTx,
} from "./shipmentCompletion";
import {
  readProofFinancialRows,
  hasExternalPaymentEvidence,
  type ProofFinancialRows,
} from "./v414ProofEligibility";
import {
  assertSeaSettlementReady,
  isV398SeaExpressSnapshot,
} from "./seaExpressSettlement";
import { isCashTransferGatewayLabel, lockSeaExpressFinancialContext } from "./seaExpressFinancialGuard";
import {
  cashError,
  cashHash,
  cashObject,
  cashShipmentFingerprint,
  cashSourceKey,
  cashInstant,
  decimalToCashCents,
  centsToCashDecimal,
  cashLegacyReal,
  MAX_CENTS,
} from "./cashWalletMath";
import {
  readShipmentCashFundingTx,
  validateCashFundingEvidence,
  validateCashOperationRow,
  type CashFunding,
} from "./cashWalletFunding";
export {
  validateCashFundingEvidence,
  readShipmentCashFundingTx,
  assertCashTransferEvidence,
  assertFullCashPaidEvidence,
} from "./cashWalletFunding";
export { releaseShipmentCashTx } from "./cashWalletRelease";
export type { CashFunding } from "./cashWalletFunding";
export type CashWalletDb = NonNullable<Awaited<ReturnType<typeof getDb>>>;
export interface CashWalletIntegration {
  /** Must only read gates; preview invokes this in a READ ONLY transaction. */
  assertWriteEnabledTx(input: {
    tx: ShipmentTx;
    kind: "SHIPMENT_APPLY" | "OVERPAYMENT_CREDIT";
    actorId: number;
    userId: number;
  }): Promise<{ fingerprint: string }>;
  /** Canonical server-owned pricing/source assertion; never an HTTP field. Read-only when locked=false. */
  assertShipmentPricingTx?(input: {
    tx: ShipmentTx;
    shipment: Shipment;
    locked: boolean;
  }): Promise<{ fingerprint: string }>;
  fullCashPaidTx(input: {
    tx: ShipmentTx;
    shipment: Shipment;
    payment: Payment;
    operation: CashOperationRow;
    funding: Exclude<CashFunding, { kind: "NONE" }>;
    event: ShipmentStatusEvent;
    actorId: number;
    at: Date;
  }): Promise<{ shipment: Shipment; payment: Payment }>;
}
let integration: CashWalletIntegration | undefined;
/** Called only by server composition after canonical hooks/guards are connected. */
export function configureCashWalletIntegration(
  value: CashWalletIntegration
): void {
  if (
    !value ||
    typeof value.assertWriteEnabledTx !== "function" ||
    typeof value.fullCashPaidTx !== "function"
  )
    cashError("CASH_CANONICAL_INTEGRATION_REQUIRED", "PRECONDITION_FAILED");
  integration = value;
}
async function database(): Promise<CashWalletDb> {
  const db = await getDb();
  if (!db)
    throw new TRPCError({
      code: "SERVICE_UNAVAILABLE",
      message: "CASH_DATABASE_UNAVAILABLE",
    });
  return db;
}
function isKnownGuard(e: unknown): e is TRPCError {
  return (
    e instanceof TRPCError &&
    ["CONFLICT", "PRECONDITION_FAILED", "BAD_REQUEST", "FORBIDDEN"].includes(
      e.code
    )
  );
}
function pgCode(e: unknown): string | undefined {
  const o = cashObject(e);
  return typeof o.code === "string"
    ? o.code
    : o.cause
      ? pgCode(o.cause)
      : undefined;
}
function pgConstraint(e: unknown): string | undefined {
  const o = cashObject(e);
  return typeof o.constraint === "string"
    ? o.constraint
    : o.cause
      ? pgConstraint(o.cause)
      : undefined;
}
export async function guardedWrite<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (pgCode(e) === "23505") {
      const c = pgConstraint(e) ?? "";
      if (c.includes("credit_source") || c.includes("credit_transfer"))
        cashError("CASH_SOURCE_ALREADY_CREDITED");
      if (c.includes("apply_shipment")) cashError("CASH_ALREADY_APPLIED");
      if (c.includes("actor_key")) cashError("CASH_OPERATION_KEY_REUSED");
    }
    throw e;
  }
}
function owns(s: Shipment, userId: number) {
  if (s.userId !== userId) cashError("集運單不存在", "NOT_FOUND");
}
export async function fullAdmin(tx: ShipmentTx, actorId: number, locked: boolean) {
  const q = tx.select().from(users).where(eq(users.id, actorId));
  const [u] = await (locked ? q.for("share") : q);
  if (!u || !u.isActive || u.role !== "admin")
    cashError("CASH_FULL_ADMIN_REQUIRED", "FORBIDDEN");
  return u;
}
async function actorActive(tx: ShipmentTx, actorId: number) {
  const [u] = await tx
    .select()
    .from(users)
    .where(eq(users.id, actorId))
    .for("share");
  if (!u?.isActive) cashError("CASH_ACTOR_INACTIVE", "FORBIDDEN");
}
export async function changeCashWalletBalanceTx(
  tx: ShipmentTx,
  w: Wallet,
  delta: bigint,
  at: Date
): Promise<Wallet> {
  const before = decimalToCashCents(w.balance),
    after = before + delta;
  if (after < BigInt(0))
    cashError("CASH_INSUFFICIENT_BALANCE", "PRECONDITION_FAILED");
  if (after > MAX_CENTS) cashError("CASH_BALANCE_LIMIT", "PRECONDITION_FAILED");
  const [next] = await tx
    .update(wallets)
    .set({ balance: centsToCashDecimal(after), updatedAt: at })
    .where(
      and(
        eq(wallets.id, w.id),
        eq(wallets.userId, w.userId),
        eq(wallets.balance, w.balance),
        eq(wallets.points, w.points)
      )
    )
    .returning();
  if (
    !next ||
    next.userId !== w.userId ||
    next.points !== w.points ||
    decimalToCashCents(next.balance) !== after
  )
    cashError("CASH_BALANCE_READBACK_INVALID");
  return next;
}
export async function cashLegacyProjectionTx(
  tx: ShipmentTx,
  w: Wallet,
  cents: bigint,
  kind: CashOperationRow["kind"],
  shipmentId: number,
  at: Date
): Promise<number | null> {
  const amount = cashLegacyReal(cents);
  if (amount === null) return null;
  const type =
    kind === "SHIPMENT_APPLY"
      ? "CASH_APPLY"
      : kind === "SHIPMENT_RELEASE"
        ? "CASH_RELEASE"
        : "CASH_CREDIT";
  const [r] = await tx
    .insert(transactions)
    .values({
      walletId: w.id,
      amount,
      type,
      status: "COMPLETED",
      pointsChange: 0,
      relatedType: "shipment",
      relatedId: shipmentId,
      description: `現金 ${type}`,
      createdAt: at,
      updatedAt: at,
    })
    .returning();
  if (
    !r ||
    r.walletId !== w.id ||
    r.type !== type ||
    r.status !== "COMPLETED" ||
    r.amount !== amount ||
    r.pointsChange !== 0 ||
    r.relatedType !== "shipment" ||
    r.relatedId !== shipmentId
  )
    cashError("CASH_LEGACY_READBACK_INVALID");
  return r.id;
}
export async function cashAuditTx(
  tx: ShipmentTx,
  actorId: number,
  operation: CashOperationRow,
  at: Date
): Promise<void> {
  const [u] = await tx
    .select({ email: users.email })
    .from(users)
    .where(eq(users.id, actorId));
  const rows = await tx
    .insert(activityLogs)
    .values({
      action: operation.kind,
      targetId: operation.id,
      userId: actorId,
      userEmail: u?.email ?? "",
      details: JSON.stringify({
        version: 1,
        operationId: operation.id,
        requestHash: operation.requestHash,
        userId: operation.userId,
        amountCents: operation.amountCents.toString(),
        shipmentId: operation.shipmentId,
        paymentId: operation.paymentId,
      }),
      createdAt: at,
    })
    .returning();
  if (rows.length !== 1) cashError("CASH_AUDIT_WRITE_FAILED");
}
export async function prior(
  tx: ShipmentTx,
  actorId: number,
  key: string,
  hash: string,
  ownerId: number
): Promise<CashOperationRow | null> {
  const [r] = await tx
    .select()
    .from(cashWalletOperations)
    .where(
      and(
        eq(cashWalletOperations.actorId, actorId),
        eq(cashWalletOperations.operationKey, key)
      )
    );
  if (!r) return null;
  if (r.userId !== ownerId || r.requestHash !== hash)
    cashError("CASH_OPERATION_KEY_REUSED");
  validateCashOperationRow(r);
  return r;
}
export async function gate(
  tx: ShipmentTx,
  kind: "SHIPMENT_APPLY" | "OVERPAYMENT_CREDIT",
  actorId: number,
  userId: number
): Promise<string> {
  if (!integration)
    cashError("CASH_CANONICAL_INTEGRATION_REQUIRED", "PRECONDITION_FAILED");
  const g = await integration.assertWriteEnabledTx({
    tx,
    kind,
    actorId,
    userId,
  });
  if (!g || typeof g.fingerprint !== "string" || !g.fingerprint.trim())
    cashError("CASH_WRITE_DISABLED", "PRECONDITION_FAILED");
  return g.fingerprint;
}
async function pricing(
  tx: ShipmentTx,
  s: Shipment,
  locked: boolean
): Promise<string> {
  if (integration?.assertShipmentPricingTx) {
    const p = await integration.assertShipmentPricingTx({
      tx,
      shipment: s,
      locked,
    });
    if (!p?.fingerprint)
      cashError("CASH_PRICING_AUTHORITY_REQUIRED", "PRECONDITION_FAILED");
    return p.fingerprint;
  }
  savedPointsSnapshot(s);
  readAgentRewardSpendSnapshot(s);
  assertSeaSettlementReady(s);
  if (locked && isV398SeaExpressSnapshot(s.breakdownJson)) {
    const c = await lockSeaExpressFinancialContext(tx, s.id, {
      role: "MEMBER",
      id: s.userId,
    });
    if (!c) cashError("CASH_PRICING_AUTHORITY_REQUIRED");
    // Keep the original locked authority checks, but use the same canonical
    // serialization as the read-only preview when hashing this snapshot.
    return cashHash(s.breakdownJson);
  }
  // Existing kernel's priced construction snapshot, not package SHIPPED alone or totalCost alone.
  const b = cashObject(s.breakdownJson);
  if (isV398SeaExpressSnapshot(b)) return cashHash(b);
  if (
    b.mode === "sea_express" ||
    b.measurementStatus === "packing_required" ||
    b.requiresFinalPackingMeasurement === true ||
    !Array.isArray(b.packages) ||
    b.packages.length === 0 ||
    b.finalTotal === undefined ||
    decimalToCashCents(b.finalTotal) < decimalToCashCents(s.totalCost)
  )
    cashError("CASH_PRICING_AUTHORITY_REQUIRED", "PRECONDITION_FAILED");
  const creationEvents = await tx
    .select()
    .from(shipmentStatusEvents)
    .where(
      and(
        eq(shipmentStatusEvents.shipmentId, s.id),
        eq(shipmentStatusEvents.source, "shipment_create")
      )
    );
  if (
    !creationEvents.some(
      e =>
        e.userId === s.userId &&
        e.action === "STATUS_CHANGE" &&
        e.shipmentRevision !== null &&
        e.shipmentRevision <= s.revision
    )
  )
    cashError("CASH_PRICING_AUTHORITY_REQUIRED", "PRECONDITION_FAILED");
  if (locked) await validateShipmentStatusSources(tx, s);
  const pq = tx
    .select()
    .from(packages)
    .where(eq(packages.shipmentId, s.id))
    .orderBy(asc(packages.id));
  const ps = await (locked ? pq.for("update") : pq);
  const bq = tx
    .select()
    .from(shipmentBoxes)
    .where(eq(shipmentBoxes.shipmentId, s.id))
    .orderBy(asc(shipmentBoxes.id));
  const boxes = await (locked ? bq.for("share") : bq);
  if (
    ps.length !== s.packageCount ||
    !ps.length ||
    ps.some(
      p =>
        p.userId !== s.userId ||
        p.warehouseId !== s.warehouseId ||
        !["SHIPPED", "IN_SHIPMENT"].includes(p.status)
    ) ||
    !boxes.length ||
    boxes.some(
      b =>
        !ps.some(p => p.id === b.packageId) ||
        [b.length, b.width, b.height].some(
          v => v === null || !Number.isFinite(v) || v <= 0
        ) ||
        b.weight === null ||
        b.weight < 0
    ) ||
    ps.some(p => !boxes.some(b => b.packageId === p.id))
  )
    cashError("CASH_SOURCE_IDENTITY_MISMATCH", "PRECONDITION_FAILED");
  return cashHash({
    breakdown: s.breakdownJson,
    packages: ps.map(p => ({
      id: p.id,
      userId: p.userId,
      warehouseId: p.warehouseId,
      shipmentId: p.shipmentId,
      sourceOrderId: p.sourceOrderId,
      sourceOrderItemId: p.sourceOrderItemId,
      arrivedBoxesJson: p.arrivedBoxesJson,
    })),
    boxes,
  });
}
async function shipmentFinancial(
  tx: ShipmentTx,
  s: Shipment,
  locked: boolean
): Promise<ProofFinancialRows> {
  const f = await readProofFinancialRows(tx, s, locked);
  const hq = tx
    .select()
    .from(paymentProofEvents)
    .where(eq(paymentProofEvents.shipmentId, s.id))
    .orderBy(asc(paymentProofEvents.id));
  const history = await (locked ? hq.for("update") : hq);
  const oq = tx
    .select()
    .from(cashWalletOperations)
    .where(
      and(
        eq(cashWalletOperations.shipmentId, s.id),
        inArray(cashWalletOperations.kind, [
          "SHIPMENT_APPLY",
          "SHIPMENT_RELEASE",
        ])
      )
    );
  const ops = await oq;
  if (ops.length) cashError("CASH_ALREADY_APPLIED");
  const cashEvents = await tx
    .select()
    .from(shipmentStatusEvents)
    .where(
      and(
        eq(shipmentStatusEvents.shipmentId, s.id),
        inArray(shipmentStatusEvents.action, [
          "CASH_APPLIED",
          "SHIPMENT_CASH_PAID",
          "CASH_RELEASED",
        ])
      )
    );
  if (cashEvents.length) cashError("CASH_FUNDING_EVIDENCE_INVALID");
  if (
    s.status !== "PENDING_PAYMENT" ||
    s.paymentMethod !== "TRANSFER" ||
    !s.shipmentNo ||
    s.transactionId !== null ||
    s.completedAt ||
    s.deliveredAt ||
    s.loadingDate ||
    s.containerDate ||
    s.invoiceNumber ||
    s.invoiceDate ||
    s.invoiceStatus ||
    s.paymentProof ||
    s.paymentProofUploadedAt ||
    decimalToCashCents(s.paymentSurcharge ?? "0") !== BigInt(0) ||
    decimalToCashCents(s.totalCost) < BigInt(1) ||
    f.payments.length !== 1 ||
    f.invoices.length ||
    f.transfers.length ||
    f.intents.length ||
    history.length
  )
    cashError("CASH_SHIPMENT_NOT_ELIGIBLE", "PRECONDITION_FAILED");
  const p = f.payments[0];
  if (
    p.userId !== s.userId ||
    p.relatedId !== s.id ||
    p.relatedType !== "shipment" ||
    p.merchantTradeNo !== `TRANSFER-${s.shipmentNo}` ||
    p.paymentMethod !== "transfer" ||
    !isCashTransferGatewayLabel(p) ||
    p.status !== "pending" ||
    p.paymentDate ||
    decimalToCashCents(p.refundAmount ?? "0") !== BigInt(0) ||
    hasExternalPaymentEvidence(p) ||
    decimalToCashCents(p.amount) !== decimalToCashCents(s.totalCost)
  )
    cashError("CASH_PAYMENT_IDENTITY_MISMATCH");
  return f;
}
async function shipmentPreviewTx(
  tx: ShipmentTx,
  s: Shipment,
  cashCents: string,
  locked: boolean
): Promise<{
  preview: CashShipmentPreview;
  wallet: Wallet | null;
  payment: Payment | null;
}> {
  let wallet: Wallet | null = null,
    payment: Payment | null = null;
  const fee = decimalToCashCents(s.totalCost),
    cash = BigInt(cashCents);
  let reason: string | null = null,
    token: string | null = null;
  try {
    const f = await shipmentFinancial(tx, s, locked);
    payment = f.payments[0];
    const pf = await pricing(tx, s, locked),
      gf = await gate(tx, "SHIPMENT_APPLY", s.userId, s.userId);
    const wq = tx.select().from(wallets).where(eq(wallets.userId, s.userId));
    wallet = (await (locked ? wq.for("update") : wq))[0] ?? null;
    if (!wallet) cashError("CASH_WALLET_UNAVAILABLE", "PRECONDITION_FAILED");
    const available = decimalToCashCents(wallet.balance);
    if (cash > fee) cashError("CASH_EXCEEDS_FEE", "PRECONDITION_FAILED");
    if (cash > available)
      cashError("CASH_INSUFFICIENT_BALANCE", "PRECONDITION_FAILED");
    token = cashHash({
      version: 1,
      userId: s.userId,
      shipmentId: s.id,
      revision: s.revision,
      shipment: cashShipmentFingerprint(s),
      payment,
      feeCents: fee.toString(),
      cashCents,
      transferCents: (fee - cash).toString(),
      walletId: wallet.id,
      balanceCents: available.toString(),
      pricingFingerprint: pf,
      gateFingerprint: gf,
    });
  } catch (e) {
    if (!isKnownGuard(e)) throw e;
    reason = e.message;
    const [w] = await tx
      .select()
      .from(wallets)
      .where(eq(wallets.userId, s.userId));
    wallet = w ?? null;
  }
  return {
    preview: {
      shipmentId: s.id,
      paymentId: payment?.id ?? null,
      revision: s.revision,
      feeCents: fee.toString(),
      availableCashCents: wallet
        ? decimalToCashCents(wallet.balance).toString()
        : null,
      requestedCashCents: cashCents,
      remainingTransferCents: cash > fee ? null : (fee - cash).toString(),
      mode:
        cash === BigInt(0)
          ? "TRANSFER_ONLY"
          : cash === fee
            ? "CASH_FULL"
            : "MIXED",
      eligible: reason === null,
      ineligibleReason: reason,
      confirmationToken: token,
      dataReadAt: new Date().toISOString(),
    },
    wallet,
    payment,
  };
}
async function creditSourceTx(
  tx: ShipmentTx,
  s: Shipment,
  data: CashPreviewOverpaymentInput,
  actorId: number,
  locked: boolean
): Promise<{
  preview: CashOverpaymentPreview;
  wallet: Wallet | null;
  payment: Payment | null;
  sourceKey: string;
}> {
  const sourceKey = cashSourceKey(data.source);
  let expected: string | null = null,
    reason: string | null = null,
    token: string | null = null,
    payment: Payment | null = null,
    wallet: Wallet | null = null;
  try {
    if (
      s.userId !== data.userId ||
      s.revision !== data.expectedShipmentRevision
    )
      cashError("CASH_SOURCE_REVISION_OR_OWNER_MISMATCH");
    const f = await readProofFinancialRows(tx, s, locked);
    const q = tx
      .select()
      .from(paymentProofEvents)
      .where(eq(paymentProofEvents.shipmentId, s.id))
      .orderBy(asc(paymentProofEvents.id));
    const history = await (locked ? q.for("update") : q);
    payment = f.payments.find(p => p.id === data.source.paymentId) ?? null;
    const transfer = f.transfers.find(t => t.id === data.source.bankTransferId);
    if (
      f.payments.length !== 1 ||
      !payment ||
      !transfer ||
      transfer.paymentId !== payment.id ||
      transfer.userId !== data.userId ||
      transfer.status !== "approved" ||
      !transfer.reviewedBy ||
      !transfer.reviewedAt ||
      !payment.paymentDate ||
      transfer.reviewedAt > payment.paymentDate ||
      hasExternalPaymentEvidence(payment) ||
      f.intents.some(e =>
        ["UNKNOWN", "DISPATCHING", "RESERVED"].includes(
          String(cashObject(e.metadata).state)
        )
      ) ||
      !hasFullOriginalShipmentPayment(s, f.payments, history) ||
      decimalToCashCents(transfer.amount) !== decimalToCashCents(s.totalCost) ||
      s.paymentMethod !== "TRANSFER"
    )
      cashError("CASH_SOURCE_PAYMENT_AUTHORITY_REQUIRED");
    const allocated = decimalToCashCents(payment.amount);
    if (allocated !== BigInt(data.source.allocatedToOriginalCents))
      cashError("CASH_SOURCE_ALLOCATION_MISMATCH");
    const remaining =
      BigInt(data.source.receivedCents) -
      allocated -
      BigInt(data.source.alreadyReturnedCents);
    if (remaining <= BigInt(0) || remaining > MAX_CENTS)
      cashError("CASH_SOURCE_NO_OVERPAYMENT");
    expected = remaining.toString();
    if (expected !== data.amountCents)
      cashError("CASH_OVERPAYMENT_AMOUNT_MISMATCH");
    const existing = await tx
      .select()
      .from(cashWalletOperations)
      .where(
        and(
          eq(cashWalletOperations.kind, "OVERPAYMENT_CREDIT"),
          or(
            eq(cashWalletOperations.sourceKey, sourceKey),
            sql`${cashWalletOperations.evidence}->'source'->>'bankTransferId' = ${String(data.source.bankTransferId)}`
          )
        )
      );
    if (existing.length) cashError("CASH_SOURCE_ALREADY_CREDITED");
    const gf = await gate(tx, "OVERPAYMENT_CREDIT", actorId, data.userId);
    const wq = tx.select().from(wallets).where(eq(wallets.userId, data.userId));
    wallet = (await (locked ? wq.for("update") : wq))[0] ?? null;
    if (
      (wallet ? decimalToCashCents(wallet.balance) : BigInt(0)) + remaining >
      MAX_CENTS
    )
      cashError("CASH_BALANCE_LIMIT");
    token = cashHash({
      version: 1,
      actorId,
      input: data,
      sourceKey,
      shipment: cashShipmentFingerprint(s),
      revision: s.revision,
      payment,
      transfer,
      proofs: history,
      gateFingerprint: gf,
      walletId: wallet?.id ?? null,
      balanceCents: wallet
        ? decimalToCashCents(wallet.balance).toString()
        : null,
    });
  } catch (e) {
    if (!isKnownGuard(e)) throw e;
    reason = e.message;
  }
  return {
    preview: {
      expectedAmountCents: expected,
      sourceShipment: {
        id: s.id,
        userId: s.userId,
        revision: s.revision,
        status: s.status,
      },
      sourcePayment: payment
        ? {
            id: payment.id,
            amountCents: decimalToCashCents(payment.amount).toString(),
            status: payment.status,
          }
        : null,
      receivedCents: data.source.receivedCents,
      allocatedToOriginalCents: data.source.allocatedToOriginalCents,
      alreadyReturnedCents: data.source.alreadyReturnedCents,
      eligible: reason === null,
      reason,
      token,
      readAt: new Date().toISOString(),
    },
    wallet,
    payment,
    sourceKey,
  };
}

export function createCashWalletService(db: CashWalletDb) {
  return {
    async balance(userId: number) {
      const [w] = await db
        .select()
        .from(wallets)
        .where(eq(wallets.userId, userId));
      return {
        unit: CASH_UNIT,
        balanceCents: w ? decimalToCashCents(w.balance).toString() : null,
        walletExists: Boolean(w),
        dataReadAt: new Date().toISOString(),
      };
    },
    async operations(input: unknown, userId: number) {
      const data = cashOperationsInputSchema.parse(input);
      const c = data.cursor;
      const rows = await db
        .select()
        .from(cashWalletOperations)
        .where(
          and(
            eq(cashWalletOperations.userId, userId),
            c
              ? or(
                  lt(cashWalletOperations.createdAt, new Date(c.createdAt)),
                  and(
                    eq(cashWalletOperations.createdAt, new Date(c.createdAt)),
                    lt(cashWalletOperations.id, c.id)
                  )
                )
              : undefined
          )
        )
        .orderBy(
          desc(cashWalletOperations.createdAt),
          desc(cashWalletOperations.id)
        )
        .limit(data.limit + 1);
      const more = rows.length > data.limit,
        shown = rows.slice(0, data.limit),
        last = shown.at(-1);
      return {
        unit: CASH_UNIT,
        data: shown.map(r => {
          validateCashOperationRow(r);
          return {
            id: r.id,
            kind: r.kind,
            amountCents: r.amountCents.toString(),
            direction:
              r.kind === "SHIPMENT_APPLY"
                ? ("DEBIT" as const)
                : ("CREDIT" as const),
            balanceBeforeCents: r.balanceBeforeCents.toString(),
            balanceAfterCents: r.balanceAfterCents.toString(),
            shipmentId: r.shipmentId,
            paymentId: r.paymentId,
            createdAt: r.createdAt.toISOString(),
            description:
              r.kind === "OVERPAYMENT_CREDIT"
                ? "溢繳款結轉現金"
                : r.kind === "SHIPMENT_APPLY"
                  ? "集運單現金抵用"
                  : "取消未付款現金退還",
            legacyTransactionId: r.legacyTransactionId,
          };
        }),
        nextCursor:
          more && last
            ? { createdAt: last.createdAt.toISOString(), id: last.id }
            : null,
        dataReadAt: new Date().toISOString(),
      };
    },
    async previewShipment(input: unknown, userId: number) {
      const data = cashPreviewShipmentInputSchema.parse(input);
      return db.transaction(
        async tx => {
          const [s] = await tx
            .select()
            .from(shipments)
            .where(
              and(
                eq(shipments.id, data.shipmentId),
                eq(shipments.userId, userId)
              )
            );
          if (!s) cashError("集運單不存在", "NOT_FOUND");
          if (s.totalCost === null)
            return {
              shipmentId: s.id,
              paymentId: null,
              revision: s.revision,
              feeCents: null,
              availableCashCents: null,
              requestedCashCents: data.cashCents,
              remainingTransferCents: null,
              mode: "TRANSFER_ONLY" as const,
              eligible: false,
              ineligibleReason: "CASH_PRICING_AUTHORITY_REQUIRED",
              confirmationToken: null,
              dataReadAt: new Date().toISOString(),
            };
          return (await shipmentPreviewTx(tx, s, data.cashCents, false))
            .preview;
        },
        { isolationLevel: "repeatable read", accessMode: "read only" }
      );
    },
    async applyShipment(
      input: unknown,
      userId: number
    ): Promise<CashApplyResult> {
      const data = cashApplyShipmentInputSchema.parse(input),
        hash = cashHash({
          version: 1,
          kind: "SHIPMENT_APPLY",
          actorId: userId,
          userId,
          input: data,
        });
      return guardedWrite(() =>
        db.transaction(async tx => {
          const r = await prior(tx, userId, data.operationKey, hash, userId);
          if (r) {
            const s = await tx
              .select()
              .from(shipments)
              .where(eq(shipments.id, r.shipmentId));
            owns(s[0], userId);
            const p = await tx
              .select()
              .from(payments)
              .where(
                and(
                  eq(payments.relatedType, "shipment"),
                  eq(payments.relatedId, r.shipmentId)
                )
              );
            const funding = await readShipmentCashFundingTx(tx, s[0], p);
            if (funding.kind === "NONE" || funding.operationId !== r.id)
              cashError("CASH_RESULT_EVIDENCE_INVALID");
            return { ...(r.result as CashApplyResult), replayed: true };
          }
          const s = await lockShipmentRow(tx, data.shipmentId);
          owns(s, userId);
          await actorActive(tx, userId);
          const again = await prior(
            tx,
            userId,
            data.operationKey,
            hash,
            userId
          );
          if (again) {
            const ps = await tx
              .select()
              .from(payments)
              .where(
                and(
                  eq(payments.relatedType, "shipment"),
                  eq(payments.relatedId, s.id)
                )
              );
            await readShipmentCashFundingTx(tx, s, ps);
            return { ...(again.result as CashApplyResult), replayed: true };
          }
          if (s.revision !== data.expectedRevision)
            cashError("CASH_RECONFIRM_REQUIRED");
          const fresh = await shipmentPreviewTx(tx, s, data.cashCents, true);
          if (!fresh.preview.eligible)
            cashError(
              fresh.preview.ineligibleReason ?? "CASH_NOT_ELIGIBLE",
              "PRECONDITION_FAILED"
            );
          if (fresh.preview.confirmationToken !== data.confirmationToken)
            cashError("CASH_RECONFIRM_REQUIRED");
          const w = fresh.wallet!,
            p = fresh.payment!,
            fee = decimalToCashCents(s.totalCost),
            cash = BigInt(data.cashCents),
            remaining = fee - cash,
            full = remaining === BigInt(0);
          if (full && !integration?.fullCashPaidTx)
            cashError(
              "CASH_CANONICAL_INTEGRATION_REQUIRED",
              "PRECONDITION_FAILED"
            );
          const at = new Date(),
            id = randomUUID(),
            next = await changeCashWalletBalanceTx(tx, w, -cash, at),
            revision = s.revision + 1,
            paidAt = full ? at.toISOString() : null;
          const evidence = {
            version: 1,
            operationId: id,
            requestHash: hash,
            shipmentId: s.id,
            userId,
            actorId: userId,
            walletId: w.id,
            paymentId: p.id,
            feeCents: fee.toString(),
            cashCents: data.cashCents,
            transferCents: remaining.toString(),
            mode: full ? "CASH_FULL" : "MIXED",
            balanceBeforeCents: decimalToCashCents(w.balance).toString(),
            balanceAfterCents: decimalToCashCents(next.balance).toString(),
            shipmentFingerprint: cashShipmentFingerprint(s),
            appliedRevision: revision,
            paidAt,
            appliedAt: at.toISOString(),
          };
          const [event] = await tx
            .insert(shipmentStatusEvents)
            .values({
              shipmentId: s.id,
              userId,
              previousStatus: s.status,
              status: full ? "PENDING" : s.status,
              source: "cash_wallet",
              actorUserId: userId,
              action: full ? "SHIPMENT_CASH_PAID" : "CASH_APPLIED",
              shipmentRevision: revision,
              dedupeKey: `${full ? "cash_paid" : "cash_apply"}_${id}`,
              metadata: evidence,
              createdAt: at,
            })
            .returning();
          if (!event) cashError("CASH_EVENT_WRITE_FAILED");
          const result: CashApplyResult = {
            operationId: id,
            operationKey: data.operationKey,
            shipmentId: s.id,
            paymentId: p.id,
            revision,
            feeCents: fee.toString(),
            cashAppliedCents: data.cashCents,
            remainingTransferCents: remaining.toString(),
            balanceAfterCents: decimalToCashCents(next.balance).toString(),
            mode: full ? "CASH_FULL" : "MIXED",
            paymentState: full ? "PAID" : "PENDING_TRANSFER",
            shipmentStatus: full ? "PENDING" : "PENDING_PAYMENT",
            paidAt,
            eventId: event.id,
            replayed: false,
          };
          const legacyTransactionId = await cashLegacyProjectionTx(
            tx,
            w,
            -cash,
            "SHIPMENT_APPLY",
            s.id,
            at
          );
          const [operation] = await tx
            .insert(cashWalletOperations)
            .values({
              id,
              kind: "SHIPMENT_APPLY",
              userId,
              walletId: w.id,
              actorId: userId,
              operationKey: data.operationKey,
              requestHash: hash,
              amountCents: cash,
              balanceBeforeCents: decimalToCashCents(w.balance),
              balanceAfterCents: decimalToCashCents(next.balance),
              sourceKey: null,
              shipmentId: s.id,
              paymentId: p.id,
              reversesOperationId: null,
              legacyTransactionId,
              evidence,
              result,
              createdAt: at,
            })
            .returning();
          validateCashOperationRow(operation);
          if (full) {
            const funding: Exclude<CashFunding, { kind: "NONE" }> = {
              kind: "CASH_FULL",
              operationId: id,
              requestHash: hash,
              shipmentId: s.id,
              userId,
              walletId: w.id,
              paymentId: p.id,
              feeCents: fee.toString(),
              cashCents: data.cashCents,
              transferCents: "0",
              appliedRevision: revision,
              appliedAt: at.toISOString(),
              paidAt,
              releaseOperationId: null,
            };
            const applied = await integration!.fullCashPaidTx({
              tx,
              shipment: s,
              payment: p,
              operation,
              funding,
              event,
              actorId: userId,
              at,
            });
            if (
              !applied ||
              applied.shipment.id !== s.id ||
              applied.payment.id !== p.id ||
              applied.shipment.status !== "PENDING" ||
              applied.shipment.revision !== revision
            )
              cashError("CASH_CANONICAL_READBACK_INVALID");
          } else {
            const [updated] = await tx
              .update(shipments)
              .set({ revision, updatedAt: at })
              .where(
                and(
                  eq(shipments.id, s.id),
                  eq(shipments.revision, s.revision),
                  eq(shipments.status, "PENDING_PAYMENT")
                )
              )
              .returning();
            if (!updated) cashError("CASH_REVISION_CONFLICT");
          }
          const [savedS] = await tx
            .select()
            .from(shipments)
            .where(eq(shipments.id, s.id));
          const savedPs = await tx
            .select()
            .from(payments)
            .where(
              and(
                eq(payments.relatedType, "shipment"),
                eq(payments.relatedId, s.id)
              )
            );
          const fs = await readShipmentCashFundingTx(tx, savedS, savedPs);
          if (
            savedS.revision !== revision ||
            savedS.status !== result.shipmentStatus ||
            savedPs.length !== 1 ||
            savedPs[0].id !== p.id ||
            savedPs[0].status !== (full ? "paid" : "pending") ||
            savedS.paymentProof ||
            fs.kind === "NONE" ||
            fs.operationId !== id
          )
            cashError("CASH_CANONICAL_READBACK_INVALID");
          if (full) {
            const transfers = await tx
              .select()
              .from(bankTransfers)
              .where(eq(bankTransfers.paymentId, p.id));
            const proofs = await tx
              .select()
              .from(paymentProofEvents)
              .where(eq(paymentProofEvents.shipmentId, s.id));
            if (transfers.length || proofs.length)
              cashError("CASH_FULL_FAKE_TRANSFER_PROOF_REJECTED");
          }
          await cashAuditTx(tx, userId, operation, at);
          return result;
        })
      );
    },
    async previewOverpayment(input: unknown, actorId: number) {
      const data = cashPreviewOverpaymentInputSchema.parse(input);
      return db.transaction(
        async tx => {
          await fullAdmin(tx, actorId, false);
          const [s] = await tx
            .select()
            .from(shipments)
            .where(eq(shipments.id, data.source.shipmentId));
          if (!s) cashError("來源集運單不存在", "NOT_FOUND");
          return (await creditSourceTx(tx, s, data, actorId, false)).preview;
        },
        { isolationLevel: "repeatable read", accessMode: "read only" }
      );
    },
    async creditOverpayment(
      input: unknown,
      actorId: number
    ): Promise<CashCreditResult> {
      const data = cashCreditOverpaymentInputSchema.parse(input),
        hash = cashHash({
          version: 1,
          kind: "OVERPAYMENT_CREDIT",
          actorId,
          userId: data.userId,
          input: data,
        });
      return guardedWrite(() =>
        db.transaction(async tx => {
          await fullAdmin(tx, actorId, true);
          const r = await prior(
            tx,
            actorId,
            data.operationKey,
            hash,
            data.userId
          );
          if (r) return { ...(r.result as CashCreditResult), replayed: true };
          const s = await lockShipmentRow(tx, data.source.shipmentId);
          const again = await prior(
            tx,
            actorId,
            data.operationKey,
            hash,
            data.userId
          );
          if (again)
            return { ...(again.result as CashCreditResult), replayed: true };
          const { operationKey, confirmationToken, ...previewInput } = data;
          const fresh = await creditSourceTx(
            tx,
            s,
            previewInput,
            actorId,
            true
          );
          if (!fresh.preview.eligible)
            cashError(fresh.preview.reason ?? "CASH_SOURCE_NOT_ELIGIBLE");
          if (fresh.preview.token !== confirmationToken)
            cashError("CASH_RECONFIRM_REQUIRED");
          let w = fresh.wallet;
          if (!w) {
            await tx
              .insert(wallets)
              .values({ userId: data.userId, balance: "0.00", points: "0.00" })
              .onConflictDoNothing();
            [w] = await tx
              .select()
              .from(wallets)
              .where(eq(wallets.userId, data.userId))
              .for("update");
            if (!w || decimalToCashCents(w.balance) !== BigInt(0))
              cashError("CASH_RECONFIRM_REQUIRED");
          }
          const at = new Date(),
            id = randomUUID(),
            amount = BigInt(data.amountCents),
            next = await changeCashWalletBalanceTx(tx, w, amount, at);
          const result: CashCreditResult = {
            operationId: id,
            operationKey,
            kind: "OVERPAYMENT_CREDIT",
            userId: data.userId,
            amountCents: data.amountCents,
            balanceBeforeCents: decimalToCashCents(w.balance).toString(),
            balanceAfterCents: decimalToCashCents(next.balance).toString(),
            sourceShipmentId: s.id,
            sourcePaymentId: fresh.payment!.id,
            createdAt: at.toISOString(),
            replayed: false,
          };
          const legacyTransactionId = await cashLegacyProjectionTx(
            tx,
            w,
            amount,
            "OVERPAYMENT_CREDIT",
            s.id,
            at
          );
          const evidence = {
            version: 1,
            operationId: id,
            requestHash: hash,
            sourceKey: fresh.sourceKey,
            source: data.source,
            attestation: {
              mode: "FULL_ADMIN_MANUAL_BANK_RECONCILIATION",
              reason: data.reason,
              customerConsentReference: data.customerConsentReference,
              legacyCreditReviewReference: data.legacyCreditReviewReference,
              statement:
                "Manual review reference; no automatic identification of legacy credits is claimed.",
              actorId,
              at: at.toISOString(),
            },
            sourceShipmentFingerprint: cashShipmentFingerprint(s),
            sourceShipmentRevision: s.revision,
            sourcePaymentId: fresh.payment!.id,
            expectedAmountCents: fresh.preview.expectedAmountCents,
          };
          const [operation] = await tx
            .insert(cashWalletOperations)
            .values({
              id,
              kind: "OVERPAYMENT_CREDIT",
              userId: data.userId,
              walletId: w.id,
              actorId,
              operationKey,
              requestHash: hash,
              amountCents: amount,
              balanceBeforeCents: decimalToCashCents(w.balance),
              balanceAfterCents: decimalToCashCents(next.balance),
              sourceKey: fresh.sourceKey,
              shipmentId: s.id,
              paymentId: fresh.payment!.id,
              reversesOperationId: null,
              legacyTransactionId,
              evidence,
              result,
              createdAt: at,
            })
            .returning();
          validateCashOperationRow(operation);
          await cashAuditTx(tx, actorId, operation, at);
          return result;
        })
      );
    },
    async operationReceipt(
      input: unknown,
      userId: number
    ): Promise<CashOperationReceipt> {
      const data = cashOperationReceiptInputSchema.parse(input);
      return readReceipt(db, data.operationKey, userId, userId);
    },
    async adminOperationReceipt(
      input: unknown,
      actorId: number
    ): Promise<CashOperationReceipt> {
      const data = cashAdminOperationReceiptInputSchema.parse(input);
      return db.transaction(
        async tx => {
          await fullAdmin(tx, actorId, false);
          return readReceipt(tx, data.operationKey, data.actorId, undefined);
        },
        { isolationLevel: "repeatable read", accessMode: "read only" }
      );
    },
  };
}
async function readReceipt(
  db: Pick<ShipmentTx, "select">,
  key: string,
  actorId: number,
  userId: number | undefined
): Promise<CashOperationReceipt> {
  const [r] = await db
    .select()
    .from(cashWalletOperations)
    .where(
      and(
        eq(cashWalletOperations.actorId, actorId),
        eq(cashWalletOperations.operationKey, key),
        userId === undefined
          ? undefined
          : eq(cashWalletOperations.userId, userId)
      )
    );
  const owner = userId ?? r?.userId;
  const [w] =
    owner === undefined
      ? []
      : await db.select().from(wallets).where(eq(wallets.userId, owner));
  const authoritative: CashOperationReceipt["authoritative"] = {
    balanceCents: w ? decimalToCashCents(w.balance).toString() : null,
  };
  if (r) {
    validateCashOperationRow(r);
    const [s] = await db
      .select()
      .from(shipments)
      .where(eq(shipments.id, r.shipmentId));
    const ps = await db
      .select()
      .from(payments)
      .where(
        and(
          eq(payments.relatedType, "shipment"),
          eq(payments.relatedId, r.shipmentId)
        )
      );
    if (!s || s.userId !== r.userId) cashError("CASH_RESULT_EVIDENCE_INVALID");
    if (r.kind !== "OVERPAYMENT_CREDIT") {
      const f = await readShipmentCashFundingTx(db as ShipmentTx, s, ps);
      if (f.kind === "NONE") cashError("CASH_RESULT_EVIDENCE_INVALID");
      authoritative.shipment = {
        id: s.id,
        revision: s.revision,
        status: s.status,
        paymentStatus: ps.find(p => p.id === r.paymentId)?.status ?? null,
        releaseOperationId: f.releaseOperationId,
      };
    } else
      authoritative.shipment = {
        id: s.id,
        revision: s.revision,
        status: s.status,
        paymentStatus: ps.find(p => p.id === r.paymentId)?.status ?? null,
        releaseOperationId: null,
      };
  }
  return {
    state: r ? "CONFIRMED" : "UNKNOWN",
    retryAllowed: false,
    result: r?.result ?? null,
    authoritative,
    dataReadAt: new Date().toISOString(),
  };
}
async function service() {
  return createCashWalletService(await database());
}
export async function readCashBalance(userId: number) {
  return (await service()).balance(userId);
}
export async function readCashOperations(input: unknown, userId: number) {
  return (await service()).operations(input, userId);
}
export async function previewShipmentCash(input: unknown, userId: number) {
  return (await service()).previewShipment(input, userId);
}
export async function applyShipmentCash(input: unknown, userId: number) {
  return (await service()).applyShipment(input, userId);
}
export async function previewCashOverpayment(input: unknown, actorId: number) {
  return (await service()).previewOverpayment(input, actorId);
}
export async function creditCashOverpayment(input: unknown, actorId: number) {
  return (await service()).creditOverpayment(input, actorId);
}
export async function readCashOperationReceipt(input: unknown, userId: number) {
  return (await service()).operationReceipt(input, userId);
}
export async function readAdminCashOperationReceipt(
  input: unknown,
  actorId: number
) {
  return (await service()).adminOperationReceipt(input, actorId);
}

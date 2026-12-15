import { validateSeaCashFunding } from "./cashWalletFundingSea";
import { and, asc, eq, inArray } from "drizzle-orm";
import {
  shipmentStatusEvents,
  type Shipment,
  type Payment,
  type BankTransfer,
  type ShipmentStatusEvent,
} from "../../drizzle/schema";
import {
  cashWalletOperations,
  type CashOperationRow,
} from "../../drizzle/cashWalletSchema";
import type { ShipmentTx } from "./shipmentCompletion";
import { hasExternalPaymentEvidence } from "./v414ProofEligibility";
import {
  cashError,
  cashHash,
  cashObject,
  cashInstant,
  cashShipmentFingerprint,
  decimalToCashCents,
  MAX_CENTS,
} from "./cashWalletMath";
export type CashFunding =
  | { kind: "NONE"; feeCents: string; transferCents: string }
  | {
      kind: "MIXED" | "CASH_FULL";
      version?:2; fundingReceiptHash?:string;
      operationId: string;
      requestHash: string;
      shipmentId: number;
      userId: number;
      walletId: number;
      paymentId: number;
      feeCents: string;
      cashCents: string;
      transferCents: string;
      appliedRevision: number;
      appliedAt: string;
      paidAt: string | null;
      releaseOperationId: string | null;
    };
const invalid = (): never => cashError("CASH_FUNDING_EVIDENCE_INVALID");
export function validateCashOperationRow(row: CashOperationRow): void {
  if (
    !/^[0-9a-f-]{36}$/i.test(row.id) ||
    !/^[A-Za-z0-9_-]{8,128}$/.test(row.operationKey) ||
    !/^[a-f0-9]{64}$/.test(row.requestHash) ||
    [row.userId, row.walletId, row.actorId, row.shipmentId, row.paymentId].some(
      v => !Number.isSafeInteger(v) || v < 1
    ) ||
    row.amountCents < BigInt(1) ||
    row.amountCents > MAX_CENTS ||
    row.balanceBeforeCents < BigInt(0) ||
    row.balanceAfterCents < BigInt(0) ||
    row.balanceBeforeCents > MAX_CENTS ||
    row.balanceAfterCents > MAX_CENTS ||
    !cashInstant(row.createdAt)
  )
    invalid();
  if (
    row.kind === "SHIPMENT_APPLY"
      ? row.balanceBeforeCents - row.amountCents !== row.balanceAfterCents ||
        row.sourceKey !== null ||
        row.reversesOperationId !== null
      : row.balanceBeforeCents + row.amountCents !== row.balanceAfterCents
  )
    invalid();
  if (
    (row.kind === "OVERPAYMENT_CREDIT" &&
      (!row.sourceKey ||
        !/^[a-f0-9]{64}$/.test(row.sourceKey) ||
        row.reversesOperationId !== null)) ||
    (row.kind === "SHIPMENT_RELEASE" &&
      (!row.reversesOperationId || row.sourceKey !== null))
  )
    invalid();
  if (row.kind === "OVERPAYMENT_CREDIT") {
    const e = cashObject(row.evidence),
      source = cashObject(e.source),
      attestation = cashObject(e.attestation);
    if (
      e.requestHash !== row.requestHash ||
      e.operationId !== row.id ||
      e.sourceKey !== row.sourceKey ||
      cashHash([
        source.kind,
        String(source.bankAccountScope).trim(),
        String(source.receiptReference).trim(),
      ]) !== row.sourceKey ||
      source.kind !== "BANK_RECEIPT" ||
      source.shipmentId !== row.shipmentId ||
      source.paymentId !== row.paymentId ||
      !Number.isSafeInteger(source.bankTransferId) ||
      Number(source.bankTransferId) < 1 ||
      attestation.actorId !== row.actorId ||
      attestation.at !== cashInstant(row.createdAt) ||
      typeof attestation.legacyCreditReviewReference !== "string" ||
      !attestation.legacyCreditReviewReference.trim() ||
      attestation.legacyCreditReviewReference.length > 256
    )
      invalid();
    try {
      if (
        BigInt(String(source.receivedCents)) -
          BigInt(String(source.allocatedToOriginalCents)) -
          BigInt(String(source.alreadyReturnedCents)) !==
        row.amountCents
      )
        invalid();
    } catch {
      invalid();
    }
  }
  const r = cashObject(row.result);
  if (
    r.operationId !== row.id ||
    r.operationKey !== row.operationKey ||
    r.replayed !== false
  )
    invalid();
  if (r.balanceAfterCents !== row.balanceAfterCents.toString()) invalid();
  if (
    row.kind === "OVERPAYMENT_CREDIT" &&
    (r.kind !== row.kind ||
      r.userId !== row.userId ||
      r.sourceShipmentId !== row.shipmentId ||
      r.sourcePaymentId !== row.paymentId ||
      r.amountCents !== row.amountCents.toString() ||
      r.balanceBeforeCents !== row.balanceBeforeCents.toString() ||
      r.createdAt !== cashInstant(row.createdAt))
  )
    invalid();
}
export function validateCashFundingEvidence(input: {
  shipment: Shipment;
  payments: readonly Payment[];
  operations: readonly CashOperationRow[];
  events: readonly ShipmentStatusEvent[];
}): CashFunding {
  const { shipment: s, payments: ps, operations: ops, events } = input;
  const cashEvents = events.filter(e =>
    ["CASH_APPLIED", "SHIPMENT_CASH_PAID", "CASH_RELEASED"].includes(
      e.action ?? ""
    )
  );
  const applies = ops.filter(o => o.kind === "SHIPMENT_APPLY"),
    releases = ops.filter(o => o.kind === "SHIPMENT_RELEASE");
  if (!applies.length && !releases.length && !cashEvents.length) {
    let fee = "";
    try {
      fee = decimalToCashCents(s.totalCost).toString();
    } catch {
      /* NONE is not new authority; preserve legacy guards, including unpriced drafts. */
    }
    return { kind: "NONE", feeCents: fee, transferCents: fee };
  }
  if(applies.some(a=>cashObject(a.evidence).version===2))return validateSeaCashFunding(input);
  const fee = decimalToCashCents(s.totalCost);
  if (
    applies.length !== 1 ||
    releases.length > 1 ||
    ps.length !== 1 ||
    fee < BigInt(1) ||
    s.paymentMethod !== "TRANSFER" ||
    s.transactionId !== null ||
    decimalToCashCents(s.paymentSurcharge ?? "0") !== BigInt(0)
  )
    invalid();
  const a = applies[0],
    p = ps[0];
  validateCashOperationRow(a);
  if (
    a.shipmentId !== s.id ||
    a.userId !== s.userId ||
    a.paymentId !== p.id ||
    a.actorId !== s.userId ||
    p.relatedId !== s.id ||
    p.relatedType !== "shipment" ||
    p.userId !== s.userId ||
    p.paymentMethod !== "transfer" ||
    p.merchantTradeNo !== `TRANSFER-${s.shipmentNo}` ||
    decimalToCashCents(p.amount) !== fee ||
    a.amountCents > fee
  )
    invalid();
  const evidence = cashObject(a.evidence),
    r = cashObject(a.result),
    transfer = fee - a.amountCents,
    mode = transfer === BigInt(0) ? "CASH_FULL" : "MIXED";
  if (
    evidence.version !== 1 ||
    evidence.requestHash !== a.requestHash ||
    evidence.shipmentFingerprint !== cashShipmentFingerprint(s) ||
    evidence.paymentId !== p.id ||
    evidence.userId !== s.userId ||
    evidence.walletId !== a.walletId ||
    evidence.shipmentId !== s.id ||
    evidence.feeCents !== fee.toString() ||
    evidence.cashCents !== a.amountCents.toString() ||
    evidence.transferCents !== transfer.toString() ||
    evidence.mode !== mode ||
    evidence.balanceBeforeCents !== a.balanceBeforeCents.toString() ||
    evidence.balanceAfterCents !== a.balanceAfterCents.toString()
  )
    invalid();
  if (
    r.shipmentId !== s.id ||
    r.paymentId !== p.id ||
    r.feeCents !== fee.toString() ||
    r.cashAppliedCents !== a.amountCents.toString() ||
    r.remainingTransferCents !== transfer.toString() ||
    r.mode !== mode ||
    r.revision !== evidence.appliedRevision ||
    r.paidAt !== evidence.paidAt ||
    !Number.isSafeInteger(r.revision) ||
    Number(r.revision) < 2 ||
    Number(r.revision) > s.revision ||
    r.paymentState !== (mode === "CASH_FULL" ? "PAID" : "PENDING_TRANSFER") ||
    r.shipmentStatus !== (mode === "CASH_FULL" ? "PENDING" : "PENDING_PAYMENT")
  )
    invalid();
  const action = mode === "CASH_FULL" ? "SHIPMENT_CASH_PAID" : "CASH_APPLIED";
  const matching = cashEvents.filter(e => e.action === action);
  if (matching.length !== 1) invalid();
  const e = matching[0],
    m = cashObject(e.metadata);
  if (
    e.id !== r.eventId ||
    e.shipmentId !== s.id ||
    e.userId !== s.userId ||
    e.actorUserId !== a.actorId ||
    e.source !== "cash_wallet" ||
    e.shipmentRevision !== r.revision ||
    e.dedupeKey !==
      `${mode === "CASH_FULL" ? "cash_paid" : "cash_apply"}_${a.id}` ||
    cashInstant(e.createdAt) !== cashInstant(a.createdAt) ||
    cashHash(m) !== cashHash(evidence)
  )
    invalid();
  let releaseOperationId: string | null = null;
  if (releases.length) {
    const release = releases[0];
    validateCashOperationRow(release);
    const rr = cashObject(release.result),
      re = cashObject(release.evidence);
    const es = cashEvents.filter(e => e.action === "CASH_RELEASED");
    if (
      mode !== "MIXED" ||
      release.reversesOperationId !== a.id ||
      release.amountCents !== a.amountCents ||
      release.userId !== a.userId ||
      release.walletId !== a.walletId ||
      release.shipmentId !== s.id ||
      release.paymentId !== p.id ||
      rr.reversesOperationId !== a.id ||
      rr.amountCents !== a.amountCents.toString() ||
      rr.shipmentId !== s.id ||
      rr.paymentId !== p.id ||
      es.length !== 1 ||
      es[0].id !== rr.eventId ||
      es[0].userId !== s.userId ||
      es[0].dedupeKey !== `cash_release_${a.id}` ||
      cashInstant(es[0].createdAt) !== cashInstant(release.createdAt) ||
      cashHash(es[0].metadata) !== cashHash(re) ||
      re.applyOperationId !== a.id ||
      re.requestHash !== release.requestHash ||
      re.amountCents !== a.amountCents.toString() ||
      !["CANCELLED", "RETURNED"].includes(s.status)
    )
      invalid();
    releaseOperationId = release.id;
  }
  if (cashEvents.length !== 1 + releases.length) invalid();
  const paidAt = mode === "CASH_FULL" ? cashInstant(String(r.paidAt)) : null;
  if (
    mode === "CASH_FULL" &&
    (hasExternalPaymentEvidence(p) ||
      (!!paidAt && new Date(paidAt) > new Date()) ||
      !paidAt ||
      paidAt !== cashInstant(a.createdAt) ||
      p.status !== "paid" ||
      cashInstant(p.paymentDate) !== paidAt ||
      decimalToCashCents(p.refundAmount ?? "0") !== BigInt(0) ||
      s.paymentProof ||
      e.status !== "PENDING")
  )
    invalid();
  return {
    kind: mode,
    operationId: a.id,
    requestHash: a.requestHash,
    shipmentId: s.id,
    userId: s.userId,
    walletId: a.walletId,
    paymentId: p.id,
    feeCents: fee.toString(),
    cashCents: a.amountCents.toString(),
    transferCents: transfer.toString(),
    appliedRevision: Number(r.revision),
    appliedAt: cashInstant(a.createdAt)!,
    paidAt,
    releaseOperationId,
  };
}
export async function readShipmentCashFundingTx(
  tx: ShipmentTx,
  shipment: Shipment,
  payments: readonly Payment[]
): Promise<CashFunding> {
  const operations = await tx
    .select()
    .from(cashWalletOperations)
    .where(
      and(
        eq(cashWalletOperations.shipmentId, shipment.id),
        /* CREDIT points to its source, not funding. */ inArray(
          cashWalletOperations.kind,
          ["SHIPMENT_APPLY", "SHIPMENT_RELEASE"]
        )
      )
    )
    .orderBy(asc(cashWalletOperations.createdAt), asc(cashWalletOperations.id));
  const events = await tx
    .select()
    .from(shipmentStatusEvents)
    .where(eq(shipmentStatusEvents.shipmentId, shipment.id))
    .orderBy(asc(shipmentStatusEvents.id));
  return validateCashFundingEvidence({
    shipment,
    payments,
    operations,
    events,
  });
}
export function assertCashTransferEvidence(input: {
  shipment: Shipment;
  payment: Payment;
  transfers: readonly BankTransfer[];
  funding: CashFunding;
  phase: "PENDING" | "APPROVED";
}): { feeCents: string; transferCents: string } {
  const { shipment: s, payment: p, transfers: ts, funding: f, phase } = input;
  if (
    f.kind === "CASH_FULL" ||
    (f.kind !== "NONE" &&
      (f.releaseOperationId ||
        f.shipmentId !== s.id ||
        f.userId !== s.userId ||
        f.paymentId !== p.id))
  )
    cashError("CASH_TRANSFER_NOT_ALLOWED");
  if (
    (decimalToCashCents(s.totalCost)+(f.kind!=="NONE"&&f.version===2?decimalToCashCents(s.paymentSurcharge??"0"):0n)).toString() !== f.feeCents ||
    decimalToCashCents(p.amount).toString() !== f.feeCents ||
    p.relatedId !== s.id ||
    p.relatedType !== "shipment" ||
    p.userId !== s.userId ||
    p.paymentMethod !== "transfer" ||
    BigInt(f.transferCents) <= BigInt(0) ||
    ts.length !== 1
  )
    cashError("CASH_TRANSFER_EVIDENCE_INVALID");
  const t = ts[0];
  if (
    t.paymentId !== p.id ||
    t.userId !== s.userId ||
    decimalToCashCents(t.amount).toString() !== f.transferCents ||
    decimalToCashCents(p.refundAmount ?? "0") !== BigInt(0) ||
    (phase === "APPROVED"
      ? t.status !== "approved" ||
        !t.reviewedBy ||
        !t.reviewedAt ||
        p.status !== "paid" ||
        !p.paymentDate ||
        t.reviewedAt > p.paymentDate
      : !["pending", "reviewing"].includes(t.status) ||
        p.status !== "pending" ||
        p.paymentDate !== null ||
        t.reviewedBy !== null ||
        t.reviewedAt !== null)
  )
    cashError("CASH_TRANSFER_EVIDENCE_INVALID");
  return { feeCents: f.feeCents, transferCents: f.transferCents };
}
export function assertFullCashPaidEvidence(input: {
  shipment: Shipment;
  payment: Payment;
  funding: CashFunding;
  events: readonly ShipmentStatusEvent[];
}): {
  kind: "CASH_FULL";
  paymentId: number;
  cashOperationId: string;
  cashRequestHash: string;
  feeCents: string;
  paidAt: string;
} {
  const { shipment: s, payment: p, funding: f, events } = input;
  if (
    f.kind !== "CASH_FULL" ||
    hasExternalPaymentEvidence(p) ||
    (!!f.paidAt && new Date(f.paidAt) > new Date()) ||
    f.releaseOperationId ||
    !f.paidAt ||
    f.shipmentId !== s.id ||
    f.userId !== s.userId ||
    f.paymentId !== p.id ||
    f.cashCents !== f.feeCents ||
    f.transferCents !== "0" ||
    p.status !== "paid" ||
    p.relatedType !== "shipment" ||
    p.relatedId !== s.id ||
    p.userId !== s.userId ||
    p.merchantTradeNo !== `TRANSFER-${s.shipmentNo}` ||
    p.paymentMethod !== "transfer" ||
    s.paymentMethod !== "TRANSFER" ||
    s.transactionId !== null ||
    s.paymentProof ||
    (decimalToCashCents(s.totalCost)+(f.version===2?decimalToCashCents(s.paymentSurcharge??"0"):0n)).toString() !== f.feeCents ||
    decimalToCashCents(p.amount).toString() !== f.feeCents ||
    decimalToCashCents(p.refundAmount ?? "0") !== BigInt(0) ||
    cashInstant(p.paymentDate) !== f.paidAt
  )
    cashError("CASH_FULL_PAID_EVIDENCE_INVALID");
  const es = events.filter(
    e =>
      e.action === "SHIPMENT_CASH_PAID" &&
      e.dedupeKey === `cash_paid_${f.operationId}`
  );
  if (es.length !== 1) cashError("CASH_FULL_PAID_EVIDENCE_INVALID");
  const e = es[0],
    m = cashObject(e.metadata);
  if (
    e.source !== "cash_wallet" ||
    !e.actorUserId ||
    e.actorUserId !== s.userId ||
    e.shipmentId !== s.id ||
    e.userId !== s.userId ||
    e.shipmentRevision !== f.appliedRevision ||
    e.status !== "PENDING" ||
    cashInstant(e.createdAt) !== f.paidAt ||
    m.operationId !== f.operationId ||
    m.requestHash !== f.requestHash ||
    m.paymentId !== p.id ||
    m.feeCents !== f.feeCents ||
    m.cashCents !== f.cashCents ||
    m.transferCents !== "0" ||
    m.paidAt !== f.paidAt ||
    m.appliedRevision !== f.appliedRevision
  )
    cashError("CASH_FULL_PAID_EVIDENCE_INVALID");
  return {
    kind: "CASH_FULL",
    paymentId: p.id,
    cashOperationId: f.operationId,
    cashRequestHash: f.requestHash,
    feeCents: f.feeCents,
    paidAt: f.paidAt,
  };
}

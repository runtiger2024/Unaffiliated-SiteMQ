import { randomUUID } from "node:crypto";
import { and, asc, eq } from "drizzle-orm";
import {
  payments as paymentTable,
  shipmentStatusEvents,
  wallets,
  type Shipment,
  type Payment,
} from "../../drizzle/schema";
import { cashWalletOperations } from "../../drizzle/cashWalletSchema";
import type { ShipmentTx } from "./shipmentCompletion";
import { cancellationBlockReason } from "./shipmentLifecycle";
import { shipmentInvoiceState } from "./shipmentCancellationFence";
import { readProofFinancialRows } from "./v414ProofEligibility";
import {
  readShipmentCashFundingTx,
  validateCashOperationRow,
  type CashFunding,
} from "./cashWalletFunding";
import {
  cashError,
  cashHash,
  cashObject,
  decimalToCashCents,
} from "./cashWalletMath";
import {
  changeCashWalletBalanceTx,
  cashAuditTx,
  cashLegacyProjectionTx,
} from "./cashWallet";
import type { CashReleaseResult } from "../../shared/cashWallet";
export async function releaseShipmentCashTx(input: {
  tx: ShipmentTx;
  shipment: Shipment;
  payments: readonly Payment[];
  funding: CashFunding;
  actor: { id: number; role: "MEMBER" | "STAFF" };
  cancellation: {
    expectedRevision: number;
    finalStatus: "CANCELLED" | "RETURNED";
    evidenceReference: string;
  };
}): Promise<{
  released: boolean;
  operationId: string | null;
  amountCents: string;
  balanceAfterCents: string | null;
}> {
  const { tx, shipment: s, actor, cancellation: c } = input;
  if (actor.role === "MEMBER" && actor.id !== s.userId)
    cashError("CASH_RELEASE_FORBIDDEN", "FORBIDDEN");
  if (
    !Number.isSafeInteger(actor.id) ||
    actor.id < 1 ||
    !c.evidenceReference.trim() ||
    c.evidenceReference.length > 256
  )
    cashError("CASH_RELEASE_EVIDENCE_INVALID");
  const f = await readShipmentCashFundingTx(tx, s, input.payments);
  if (cashHash(f) !== cashHash(input.funding))
    cashError("CASH_RELEASE_EVIDENCE_INVALID");
  if (f.kind === "NONE")
    return {
      released: false,
      operationId: null,
      amountCents: "0",
      balanceAfterCents: null,
    };
  if (f.releaseOperationId) {
    if (!["CANCELLED", "RETURNED"].includes(s.status))
      cashError("CASH_RELEASE_EVIDENCE_INVALID");
    const [r] = await tx
      .select()
      .from(cashWalletOperations)
      .where(eq(cashWalletOperations.id, f.releaseOperationId));
    validateCashOperationRow(r);
    return {
      released: false,
      operationId: r.id,
      amountCents: r.amountCents.toString(),
      balanceAfterCents: r.balanceAfterCents.toString(),
    };
  }
  if (["CANCELLED", "RETURNED"].includes(s.status))
    cashError("CASH_RELEASE_EVIDENCE_INVALID");
  if (s.revision !== c.expectedRevision || f.kind !== "MIXED" || f.paidAt)
    cashError("CASH_RELEASE_NOT_ALLOWED");
  const financial = await readProofFinancialRows(tx, s, true),
    p = financial.payments[0];
  const block = cancellationBlockReason({
    ...s,
    paymentStatus: p?.status,
    invoiceNumber: null,
    invoiceDate: null,
    invoiceStatus: null,
    allowUnapprovedProof: true,
  });
  if (
    block ||
    financial.payments.length !== 1 ||
    p.id !== f.paymentId ||
    !["pending", "failed", "expired"].includes(p.status) ||
    p.paymentDate ||
    decimalToCashCents(p.refundAmount ?? "0") !== BigInt(0) ||
    shipmentInvoiceState(s, financial.invoices) !== "NONE" ||
    financial.transfers.some(
      t => t.status === "approved" || t.reviewedBy || t.reviewedAt
    ) ||
    financial.intents.some(
      e =>
        !["NOT_SENT", "READY", "RESERVED"].includes(
          String(cashObject(e.metadata).state)
        )
    )
  )
    cashError("CASH_RELEASE_NOT_ALLOWED");
  const history = await tx
    .select()
    .from((await import("../../drizzle/schema")).paymentProofEvents)
    .where(
      eq(
        (await import("../../drizzle/schema")).paymentProofEvents.shipmentId,
        s.id
      )
    );
  if (history.some(e => e.eventType === "APPROVED"))
    cashError("CASH_RELEASE_NOT_ALLOWED");
  const [wallet] = await tx
    .select()
    .from(wallets)
    .where(eq(wallets.userId, s.userId))
    .for("update");
  const [apply] = await tx
    .select()
    .from(cashWalletOperations)
    .where(eq(cashWalletOperations.id, f.operationId))
    .for("update");
  if (
    !wallet ||
    !apply ||
    wallet.id !== apply.walletId ||
    apply.amountCents.toString() !== f.cashCents ||
    apply.userId !== s.userId
  )
    cashError("CASH_RELEASE_EVIDENCE_INVALID");
  const existing = await tx
    .select()
    .from(cashWalletOperations)
    .where(eq(cashWalletOperations.reversesOperationId, apply.id))
    .for("update");
  if (existing.length) cashError("CASH_RELEASE_EVIDENCE_INVALID");
  // Deterministic server-owned key derived from the original immutable APPLY UUID.
  // Reusing its literal client key would violate the global (actor,key) uniqueness.
  const operationKey = `release_${apply.id.replaceAll("-", "")}`,
    id = randomUUID(),
    at = new Date();
  const requestHash = cashHash({
    version: 1,
    kind: "SHIPMENT_RELEASE",
    actorId: actor.id,
    userId: s.userId,
    applyOperationId: apply.id,
    cancellation: c,
  });
  const next = await changeCashWalletBalanceTx(
    tx,
    wallet,
    apply.amountCents,
    at
  );
  const evidence = {
    version: 1,
    operationId: id,
    requestHash,
    applyOperationId: apply.id,
    applyRequestHash: apply.requestHash,
    userId: s.userId,
    walletId: wallet.id,
    shipmentId: s.id,
    paymentId: p.id,
    amountCents: apply.amountCents.toString(),
    balanceBeforeCents: decimalToCashCents(wallet.balance).toString(),
    balanceAfterCents: decimalToCashCents(next.balance).toString(),
    actorId: actor.id,
    cancellation: c,
  };
  const [event] = await tx
    .insert(shipmentStatusEvents)
    .values({
      shipmentId: s.id,
      userId: s.userId,
      previousStatus: s.status,
      status: c.finalStatus,
      source: "cash_wallet",
      actorUserId: actor.id,
      action: "CASH_RELEASED",
      shipmentRevision: s.revision + 1,
      dedupeKey: `cash_release_${apply.id}`,
      metadata: evidence,
      createdAt: at,
    })
    .returning();
  if (!event) cashError("CASH_RELEASE_EVENT_WRITE_FAILED");
  const result: CashReleaseResult = {
    operationId: id,
    operationKey,
    kind: "SHIPMENT_RELEASE",
    shipmentId: s.id,
    paymentId: p.id,
    reversesOperationId: apply.id,
    amountCents: apply.amountCents.toString(),
    balanceAfterCents: decimalToCashCents(next.balance).toString(),
    createdAt: at.toISOString(),
    eventId: event.id,
    replayed: false,
  };
  const legacyTransactionId = await cashLegacyProjectionTx(
    tx,
    wallet,
    apply.amountCents,
    "SHIPMENT_RELEASE",
    s.id,
    at
  );
  const [r] = await tx
    .insert(cashWalletOperations)
    .values({
      id,
      kind: "SHIPMENT_RELEASE",
      userId: s.userId,
      walletId: wallet.id,
      actorId: actor.id,
      operationKey,
      requestHash,
      amountCents: apply.amountCents,
      balanceBeforeCents: decimalToCashCents(wallet.balance),
      balanceAfterCents: decimalToCashCents(next.balance),
      shipmentId: s.id,
      paymentId: p.id,
      reversesOperationId: apply.id,
      sourceKey: null,
      legacyTransactionId,
      evidence,
      result,
      createdAt: at,
    })
    .returning();
  validateCashOperationRow(r);
  await cashAuditTx(tx, actor.id, r, at);
  return {
    released: true,
    operationId: id,
    amountCents: apply.amountCents.toString(),
    balanceAfterCents: r.balanceAfterCents.toString(),
  };
}

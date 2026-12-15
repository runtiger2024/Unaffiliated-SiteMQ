import { TRPCError } from "@trpc/server";
import { and, asc, eq } from "drizzle-orm";
import { bankTransfers, payments, shipmentStatusEvents, type BankTransfer, type Payment, type Shipment } from "../../drizzle/schema";
import type { ShipmentTx } from "./shipmentCompletion";
import { readProofHistory, type ProofEvent } from "./paymentProofHistory";
import { readShipmentCashFundingTx, assertCashTransferEvidence, assertFullCashPaidEvidence, type CashFunding } from "./cashWalletFunding";

/** Internal authority only. NONE preserves the caller's original legacy checks. */
export async function assertOriginalCashPaidTx(tx: ShipmentTx, shipment: Shipment, paymentRows?: readonly Payment[], transferRows?: readonly BankTransfer[], proofRows?: readonly ProofEvent[]): Promise<CashFunding> {
  const ps = paymentRows ?? await tx.select().from(payments).where(and(eq(payments.relatedType, "shipment"), eq(payments.relatedId, shipment.id))).orderBy(asc(payments.id)).for("update");
  const funding = await readShipmentCashFundingTx(tx, shipment, ps);
  if (funding.kind === "NONE") return funding;
  if (funding.releaseOperationId || ps.length !== 1) throw new TRPCError({ code: "CONFLICT", message: "CASH_PAYMENT_EVIDENCE_REQUIRED" });
  const payment = ps[0];
  if (funding.kind === "CASH_FULL") {
    const events = await tx.select().from(shipmentStatusEvents).where(eq(shipmentStatusEvents.shipmentId, shipment.id)).orderBy(asc(shipmentStatusEvents.id));
    assertFullCashPaidEvidence({ shipment, payment, funding, events });
  } else {
    const ts = transferRows ?? await tx.select().from(bankTransfers).where(eq(bankTransfers.paymentId, payment.id)).orderBy(asc(bankTransfers.id)).for("update");
    assertCashTransferEvidence({ shipment, payment, transfers: ts, funding, phase: "APPROVED" });
    const proofs = proofRows ?? await readProofHistory(tx, { kind: "SHIPMENT", id: shipment.id });
    const approved = proofs.filter(p => p.eventType === "APPROVED");
    if (approved.length !== 1 || approved[0].shipmentId !== shipment.id || !approved[0].actorUserId || !approved[0].operationKey || !/^[a-f0-9]{64}$/.test(approved[0].requestHash) || approved[0].createdAt.getTime() !== payment.paymentDate?.getTime() || payment.paymentDate! > new Date()) throw new TRPCError({ code: "CONFLICT", message: "CASH_MIXED_APPROVAL_EVIDENCE_REQUIRED" });
  }
  return funding;
}

/** Canonical parent mutex: gateway re-routing must not race an APPLY. */
export async function assertNoCashGatewayTx(tx: ShipmentTx, shipment: Shipment): Promise<void> {
  const ps = await tx.select().from(payments).where(and(eq(payments.relatedType, "shipment"), eq(payments.relatedId, shipment.id))).orderBy(asc(payments.id)).for("update");
  if ((await readShipmentCashFundingTx(tx, shipment, ps)).kind !== "NONE") throw new TRPCError({ code: "CONFLICT", message: "已使用現金抵用，請依本單剩餘金額完成銀行轉帳，不可改用其他金流" });
}

/** Pre-upload check only. The generic bank-transfer writer independently rechecks under the same parent mutex. */
export async function assertLegacyCashReceiptUploadAllowed(payment:Payment,transfer:BankTransfer,actorId:number):Promise<void> {
 if(payment.relatedType==="wallet_topup")throw new TRPCError({code:"FORBIDDEN",message:"不提供儲值"});
 if(payment.relatedType!=="shipment")return;
 if(payment.relatedId==null)throw new TRPCError({code:"CONFLICT",message:"銀行憑證原單缺少"});
 const {withTransaction}=await import("../db");
 const {lockShipmentRow}=await import("./shipmentCompletion");
 await withTransaction(async(tx:ShipmentTx)=>{
  const s=await lockShipmentRow(tx,payment.relatedId!);
  if(s.userId!==actorId||s.userId!==payment.userId||s.userId!==transfer.userId||transfer.paymentId!==payment.id)throw new TRPCError({code:"FORBIDDEN",message:"銀行憑證原單不符"});
  await assertNoCashGatewayTx(tx,s);
 });
}

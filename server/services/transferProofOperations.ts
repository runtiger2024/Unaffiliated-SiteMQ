import { TRPCError } from "@trpc/server";
import { and, asc, eq } from "drizzle-orm";
import { bankTransfers, payments, invoices } from "../../drizzle/schema";
import { withTransaction, database, assertUploadUrls, type Tx } from "./mallCore";
import { lockShipmentRow } from "./shipmentCompletion";
import { lockSeaExpressFinancialContext } from "./seaExpressFinancialGuard";
import { updateShipmentLocked } from "./shipmentLifecycle";
import { approveShipmentProof } from "./shipmentProofApproval";
import { appendProofEvent, captureLegacyProof, checkProofAttempt, readProofHistory, currentProofEvent, proofConflict, projectProofReview, proofPayloadHash } from "./paymentProofHistory";
import { paymentOperation, transferProofOperationSchema, type ProofReason } from "../../shared/paymentProof";
export interface TransferProofInput {id:number;operationKey?:string;expectedProofEventId?:number|null;expectedRevision?:number;expectedTransfer?:{status:string;receiptImageUrl:string|null;reviewedAt:string|null;updatedAt:string};proofUrl?:string;reasonCode?:ProofReason;customerReason?:string}
export async function transferProofOperation(input:TransferProofInput,actor:{id:number;role:"MEMBER"|"STAFF"},action:"SUBMITTED"|"APPROVED"|"REJECTED") {
  input=transferProofOperationSchema.parse(input);
  const db=await database();
  const [routing]=await db.select().from(bankTransfers).where(eq(bankTransfers.id,input.id));
  if(!routing || actor.role === "MEMBER" && routing.userId !== actor.id)throw new TRPCError({code:"NOT_FOUND",message:"轉帳記錄不存在"});
  if(actor.role !== "STAFF" && action !== "SUBMITTED")throw new TRPCError({code:"FORBIDDEN"});
  const [routingPayment]=routing.paymentId ? await db.select().from(payments).where(eq(payments.id,routing.paymentId)) : [];
  if(routing.paymentId && !routingPayment)proofConflict();
  // Linked sea approval goes ONLY through canonical shipment PAID engine. Old upload/reject remain closed.
  if(routingPayment?.relatedType === "shipment" && routingPayment.relatedId) {
    const checked=await withTransaction(async (tx:Tx) => {
      const sea=await lockSeaExpressFinancialContext(tx,routingPayment.relatedId!,{role:actor.role,id:actor.id,...(actor.role === "STAFF" ? {userId:routing.userId} : {})} as any);
      if(sea && (sea.payments.length !== 1 || sea.payments[0].id !== routingPayment.id || sea.transfers.length !== 1 || sea.transfers[0].id !== routing.id))proofConflict();
      return !!sea;
    });
    if(checked) {
      if(action !== "APPROVED" || actor.role !== "STAFF")throw new TRPCError({code:"PRECONDITION_FAILED",message:"海快須從集運憑證受控入口操作"});
      return approveShipmentProof({...input,id:routingPayment.relatedId},{role:"STAFF",id:actor.id,userId:routing.userId});
    }
  }
  return withTransaction(async (tx:Tx) => {
    const shipment=routingPayment?.relatedType === "shipment" && routingPayment.relatedId ? await lockShipmentRow(tx,routingPayment.relatedId) : null;
    if(shipment) {
      const sea=await lockSeaExpressFinancialContext(tx,shipment.id,{role:"STAFF",id:actor.id,userId:routing.userId});
      if(sea)proofConflict(); // snapshot changed since routing
    }
    const paymentRows=routingPayment ? await tx.select().from(payments).where(eq(payments.id,routingPayment.id)).for("update") : [];
    const p=paymentRows[0];
    if(routingPayment && (!p || p.userId !== routing.userId || p.paymentMethod !== "transfer" || p.relatedType !== "shipment" || !shipment || p.relatedId !== shipment.id || shipment.userId !== routing.userId || Number(p.amount) !== shipment.totalCost))proofConflict();
    const linked=p ? await tx.select().from(bankTransfers).where(eq(bankTransfers.paymentId,p.id)).orderBy(asc(bankTransfers.id)).for("update") : await tx.select().from(bankTransfers).where(eq(bankTransfers.id,routing.id)).for("update");
    const found=linked.find(t => t.id === routing.id);
    if(!found) return proofConflict();
    const t=found;
    if(linked.length !== 1 || t.userId !== routing.userId || t.paymentId !== routing.paymentId || p && Number(t.amount) !== Number(p.amount))proofConflict();
    const scope={kind:"BANK_TRANSFER" as const,id:t.id};
    const history=await readProofHistory(tx,scope);
    const expected=input.expectedTransfer;
    if(!expected || !input.operationKey || input.expectedProofEventId === undefined)throw new TRPCError({code:"PRECONDITION_FAILED",message:"請更新應用程式並重新讀取轉帳資料"});
    const payload={action,id:input.id,proofUrl:input.proofUrl ?? null,reasonCode:input.reasonCode ?? null,customerReason:input.customerReason ?? null,expected};
    const attempt=checkProofAttempt(history,input.operationKey,payload,actor.id,1,1,input.expectedProofEventId);
    if(attempt.prior)return {success:true as const,id:t.id,status:t.status,operation:paymentOperation("REPLAYED")};
    if(t.status !== expected.status || t.receiptImageUrl !== expected.receiptImageUrl || (t.reviewedAt?.toISOString() ?? null) !== expected.reviewedAt || t.updatedAt.toISOString() !== expected.updatedAt)proofConflict();
    if(!["pending","reviewing"].includes(t.status) || p && (p.status !== "pending" || p.paymentDate || p.refundAmount) || shipment?.completedAt)proofConflict();
    if(action === "SUBMITTED" && (t.status !== "pending" || !input.proofUrl))proofConflict();
    if(action !== "SUBMITTED" && (!t.receiptImageUrl || t.status !== "reviewing"))proofConflict();
    if(action === "REJECTED" && (!input.reasonCode || !input.customerReason?.trim()))proofConflict();
    if(action === "SUBMITTED")await assertUploadUrls(tx,[input.proofUrl!]);
    await captureLegacyProof(tx,scope,history,t.receiptImageUrl,null);
    const now=new Date();
    const e=await appendProofEvent(tx,scope,{eventType:action,proofUrl:action === "SUBMITTED" ? input.proofUrl : t.receiptImageUrl,originalSubmittedAt:action === "SUBMITTED" ? now : currentProofEvent(history)?.originalSubmittedAt ?? null,reasonCode:action === "REJECTED" ? input.reasonCode : null,customerReason:action === "REJECTED" ? input.customerReason : null,actorUserId:actor.id,operationKey:input.operationKey,requestHash:attempt.hash});
    const [after]=await tx.update(bankTransfers).set(action === "SUBMITTED" ? {receiptImageUrl:input.proofUrl,status:"reviewing",updatedAt:now} : {status:action === "APPROVED" ? "approved" : "rejected",reviewedAt:now,reviewedBy:actor.id,rejectReason:action === "REJECTED" ? input.customerReason : null,updatedAt:now}).where(and(eq(bankTransfers.id,t.id),eq(bankTransfers.status,t.status),eq(bankTransfers.updatedAt,t.updatedAt))).returning();
    if(!after)proofConflict();
    if(action === "APPROVED" && p && shipment) {
      if(input.expectedRevision === undefined)throw new TRPCError({code:"PRECONDITION_FAILED",message:"請重新讀取集運輪次"});
      const existingInvoice=await tx.select().from(invoices).where(eq(invoices.shipmentId,shipment.id));if(existingInvoice.length || shipment.invoiceStatus || shipment.invoiceNumber)proofConflict();
      await tx.update(payments).set({status:"paid",paymentDate:now,updatedAt:now}).where(and(eq(payments.id,p.id),eq(payments.status,"pending")));
      await updateShipmentLocked(tx,shipment.id,{status:"PENDING",paymentProof:`MANUAL:${actor.id}`,paymentProofUploadedAt:now},{expectedRevision:input.expectedRevision,expectedStatus:shipment.status,actorUserId:actor.id,source:"transfer_payment_review"});
    }
    return {success:true as const,id:t.id,status:after.status,proofEventId:action === "SUBMITTED" ? e.id : currentProofEvent(history)?.id ?? null,operation:paymentOperation("APPLIED")};
  });
}
export async function transferProofProgress(id:number,userId?:number) {const db=await database();const [t]=await db.select().from(bankTransfers).where(and(eq(bankTransfers.id,id),userId === undefined ? undefined : eq(bankTransfers.userId,userId)));if(!t)throw new TRPCError({code:"NOT_FOUND"});return projectProofReview(await readProofHistory(db,{kind:"BANK_TRANSFER",id}),{status:t.status === "approved" ? "approved" : t.status === "reviewing" ? "waiting_review" : t.status === "pending" || t.status === "rejected" ? "awaiting_proof" : "unknown",canSubmit:t.status === "pending",reviewedAt:t.reviewedAt});}

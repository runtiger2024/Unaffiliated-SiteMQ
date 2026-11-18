import { TRPCError } from "@trpc/server";
import { and, asc, eq, inArray } from "drizzle-orm";
import { invoices, mallInvoiceIntents, mallOrders, mallPayments, mallOrderItems, mallFulfillmentGroups, mallExtraChargeQuotes, payments, shipmentStatusEvents, activityLogs, users } from "../../drizzle/schema";
import { database, withTransaction, orderLock, type Tx } from "./mallCore";
import { getUserPermissions } from "../db";
import { ENV } from "../_core/env";
import { lockSeaExpressFinancialContext } from "./seaExpressFinancialGuard";
import { buildMallInvoiceSnapshot, invoicePayloadHash } from "./mallInvoiceSnapshot";
import { proofPayloadHash, proofConflict } from "./paymentProofHistory";
import { appendInvoiceAudit, readInvoiceAudit } from "./invoiceAudit";
import { invoiceRecordReviewSchema, type InvoiceRecordReviewInput } from "../../shared/invoiceReview";
import { invoiceFaceItems } from "../../shared/invoiceReview";
import { paymentOperation } from "../../shared/paymentProof";
export async function invoiceReviewActor(id:number) {const db=await database();const [user]=await db.select().from(users).where(eq(users.id,id));if(!user?.isActive)throw new TRPCError({code:"FORBIDDEN"});const permissions=await getUserPermissions(id);if(user.role !== "admin" && !(user.email && ENV.adminEmail && user.email === ENV.adminEmail) && !permissions.includes("invoices") && !permissions.includes("super_admin"))throw new TRPCError({code:"FORBIDDEN",message:"無發票核對權限"});return user;}
/** Locks for consistency only. This GET performs SELECT exclusively: no reserve, dispatch or current merchant read. */
export async function readInvoiceReview(actorId:number,invoiceId:number) {
  await invoiceReviewActor(actorId);
  return withTransaction((tx:Tx) => readInvoiceReviewLocked(tx,actorId,invoiceId));
}
export async function readInvoiceReviewLocked(tx:Tx,actorId:number,invoiceId:number) {
    const [routing]=await tx.select().from(invoices).where(eq(invoices.id,invoiceId));if(!routing)throw new TRPCError({code:"NOT_FOUND"});
    const [intentRouting]=await tx.select().from(mallInvoiceIntents).where(eq(mallInvoiceIntents.invoiceId,invoiceId));
    const differences:string[]=[];
    let business:"MALL"|"SHIPMENT"|"LEGACY"="LEGACY",originalIntentState:string|null=null,expectedOrderRevision:number|null=null,expectedIntentRevision:number|null=null;
    let originalPayload:any=null,paymentBasis:any[]=[];
    if(intentRouting) {
      business="MALL";
      const order=await orderLock(tx,intentRouting.orderId);
      const [intent]=await tx.select().from(mallInvoiceIntents).where(eq(mallInvoiceIntents.id,intentRouting.id)).for("update");
      const [invoice]=await tx.select().from(invoices).where(eq(invoices.id,invoiceId)).for("update");
      originalIntentState=intent.state;expectedOrderRevision=order.revision;expectedIntentRevision=intent.revision;originalPayload=intent.payload;
      if(intent.invoiceId !== order.invoiceId || intent.orderKey !== invoice.orderId || intent.orderKey !== `MALL-${order.id}` || intent.payload.orderId !== order.id || intent.payload.orderKey !== intent.orderKey || intent.payload.merchantIdentity !== intent.merchantIdentity || invoicePayloadHash(intent.payload) !== intent.payloadHash)differences.push("原發票識別或不可變內容不一致");
      if(invoice.totalAmount !== intent.payload.totalAmount || invoice.salesAmount !== intent.payload.salesAmount || invoice.taxAmount !== intent.payload.taxAmount || invoice.buyerIdentifier !== intent.payload.buyerIdentifier || invoice.buyerName !== intent.payload.buyerName)differences.push("原票面與保留意圖不一致");
      const paid=await tx.select().from(mallPayments).where(eq(mallPayments.orderId,order.id)).orderBy(asc(mallPayments.id)).for("update");
      paymentBasis=paid.map(p => ({business:"MALL",id:p.id,purpose:p.purpose,groupId:p.groupId,quoteId:p.quoteId,amount:p.amount,status:p.status,reviewedAt:p.reviewedAt,approved:p.status === "APPROVED" && !!p.reviewedAt && !!p.reviewedBy}));
      if(!paid.some(p => p.purpose === "BASE" && p.status === "APPROVED" && !!p.reviewedAt && !!p.reviewedBy && p.amount === order.amount))differences.push("商品款核准依據未完整提供");
      const itemRows=await tx.select().from(mallOrderItems).where(eq(mallOrderItems.orderId,order.id));
      if(!itemRows.length)differences.push("成交品項未提供");
      const groupRows=await tx.select().from(mallFulfillmentGroups).where(eq(mallFulfillmentGroups.orderId,order.id));
      const quoteRows=await tx.select().from(mallExtraChargeQuotes).where(eq(mallExtraChargeQuotes.orderId,order.id));
      try {const rebuilt=buildMallInvoiceSnapshot(order,itemRows,paid,groupRows,quoteRows,intent.merchantIdentity);if(invoicePayloadHash(rebuilt) !== intent.payloadHash)differences.push("原票面與完整成交／核准依據不一致");}catch{differences.push("完整成交品項或BASE／EXTRA全額核款依據需確認");}
    } else if(routing.shipmentId) {
      business="SHIPMENT";
      try {
        const sea=await lockSeaExpressFinancialContext(tx,routing.shipmentId,{role:"STAFF",id:actorId,userId:routing.userId ?? 0});
        if(sea) {
          const eventRows=await tx.select().from(shipmentStatusEvents).where(and(eq(shipmentStatusEvents.shipmentId,sea.shipment.id),eq(shipmentStatusEvents.dedupeKey,`sea_fin_invoice_${invoiceId}`))).for("update");
          const event=eventRows[0],intent=event?.metadata as any;
          if(eventRows.length !== 1 || event.action !== "SEA_FINANCIAL_INTENT" || intent?.version !== 398 || intent.kind !== "invoice" || intent.recordId !== invoiceId || intent.key !== routing.orderId || intent.shipmentId !== sea.shipment.id || intent.userId !== sea.identity.userId || intent.confirmedRevision !== sea.identity.confirmedRevision || intent.snapshotHash !== sea.identity.snapshotHash || intent.amount !== sea.identity.amount)differences.push("海快原發票意圖未完整核對");
          else {originalIntentState=intent.state;originalPayload=intent.payload;}
          const p=sea.payments[0];
          const paidIntent=await tx.select().from(shipmentStatusEvents).where(and(eq(shipmentStatusEvents.shipmentId,sea.shipment.id),eq(shipmentStatusEvents.dedupeKey,`sea_fin_payment_${p?.id}`)));
          const pi=paidIntent[0]?.metadata as any;
          if(sea.payments.length !== 1 || !p || p.status !== "paid" || !p.paymentDate || p.refundAmount || paidIntent.length !== 1 || pi?.state !== "PAID" || pi.recordId !== p.id || pi.snapshotHash !== sea.identity.snapshotHash || pi.amount !== sea.identity.amount || intent?.paymentId !== p.id)differences.push("海快可信全額核准證據未完整提供");
          paymentBasis=sea.payments.map(p => ({business:"SHIPMENT",id:p.id,merchantTradeNo:p.merchantTradeNo,amount:p.amount,status:p.status,reviewedAt:p.paymentDate}));
        } else {
          const paid=await tx.select().from(payments).where(and(eq(payments.relatedType,"shipment"),eq(payments.relatedId,routing.shipmentId))).orderBy(asc(payments.id));
          paymentBasis=paid.map(p => ({business:"SHIPMENT",id:p.id,merchantTradeNo:p.merchantTradeNo,amount:p.amount,status:p.status,reviewedAt:p.paymentDate}));
          differences.push("歷史發票未保存可靠原商家意圖；僅可交接核對");
        }
      } catch(error) { if(!(error instanceof TRPCError) || !["PRECONDITION_FAILED","CONFLICT"].includes(error.code))throw error;differences.push("海快金融或終包證據需財務核對"); }
    } else differences.push("歷史發票缺少可靠原意圖；不可由現行設定重建");
    const [invoice]=await tx.select().from(invoices).where(eq(invoices.id,invoiceId)).for("update");
    const originalFace=originalPayload ? {orderKey:invoice.orderId,buyerIdentifier:originalPayload.buyerIdentifier ?? invoice.buyerIdentifier,buyerName:originalPayload.buyerName ?? invoice.buyerName,buyerEmail:originalPayload.buyerEmail ?? invoice.buyerEmail,totalAmount:originalPayload.totalAmount ?? invoice.totalAmount,salesAmount:originalPayload.salesAmount ?? invoice.salesAmount,taxAmount:originalPayload.taxAmount ?? invoice.taxAmount,items:invoiceFaceItems(originalPayload.items ?? invoice.items)} : {orderKey:invoice.orderId,buyerIdentifier:invoice.buyerIdentifier,buyerName:invoice.buyerName,buyerEmail:invoice.buyerEmail,totalAmount:invoice.totalAmount,salesAmount:invoice.salesAmount,taxAmount:invoice.taxAmount,items:invoiceFaceItems(invoice.items)};
    const logs=await readInvoiceAudit(tx,invoiceId);
    const reviewRevision=Math.max(0,...logs.map(l=>l.details.reviewRevision ?? 0));
    const reviewDigest=proofPayloadHash({invoiceId,updatedAt:invoice.updatedAt,originalFace,paymentBasis,differences,originalIntentState});
    return {invoiceId,business,status:invoice.status,invoiceNumber:invoice.invoiceNumber,invoiceDate:invoice.invoiceDate,originalFace,paymentBasis,differences,originalIntentState,expectedOrderRevision,expectedIntentRevision,expectedUpdatedAt:invoice.updatedAt.toISOString(),reviewDigest,expectedReviewRevision:reviewRevision,history:logs.map(({actorId,...l})=>l),historyComplete:false,allowedActions:invoice.invoiceNumber ? ["VIEW_ORIGINAL"] : differences.length ? ["HANDOFF"] : ["VIEW_ORIGINAL","HANDOFF","CONFIRMED"],customerResult:"核對不代表重新開票或已配號"};
}
export async function recordInvoiceReview(actorId:number,input:InvoiceRecordReviewInput) {
  const data=invoiceRecordReviewSchema.parse(input);await invoiceReviewActor(actorId);
  return withTransaction(async(tx:Tx)=>{
    const review=await readInvoiceReviewLocked(tx,actorId,data.invoiceId);
    const history=await readInvoiceAudit(tx,data.invoiceId);
    const requestHash=proofPayloadHash({actorId,input:data});
    const prior=history.find(l=>l.details.operationKey === data.operationKey);
    if(prior) {
      if(prior.actorId !== actorId || prior.details.requestHash !== requestHash)proofConflict();
      return {success:true,invoiceId:data.invoiceId,reviewRevision:review.expectedReviewRevision,operation:paymentOperation("REPLAYED"),status:review.status,invoiceNumber:review.invoiceNumber};
    }
    if(data.expectedUpdatedAt !== review.expectedUpdatedAt || data.reviewDigest !== review.reviewDigest || data.expectedReviewRevision !== review.expectedReviewRevision || data.expectedOrderRevision !== review.expectedOrderRevision || data.expectedIntentRevision !== review.expectedIntentRevision)proofConflict();
    if(data.decision === "CONFIRMED" && review.differences.length)throw new TRPCError({code:"PRECONDITION_FAILED",message:"資料仍有差異，請交接財務核對"});
    const reviewRevision=review.expectedReviewRevision+1;
    await appendInvoiceAudit(tx,actorId,{version:402,operationKey:data.operationKey,invoiceId:data.invoiceId,business:review.business,originalKey:review.originalFace.orderKey,action:data.decision,result:"RECORDED",requestHash,reviewRevision,reason:data.reason});
    return {success:true,invoiceId:data.invoiceId,reviewRevision,operation:paymentOperation("APPLIED"),status:review.status,invoiceNumber:review.invoiceNumber};
  });
}

import { TRPCError } from '@trpc/server';
import { and, asc, eq } from 'drizzle-orm';
import { invoices, payments, shipments, type InsertInvoice } from '../../drizzle/schema';
import { withTransaction } from '../db';
import { type ShipmentTx, lockShipmentRow } from './shipmentCompletion';
import { assertNoUnresolvedPaymentRefund } from './paymentRefund';
import { assertOriginalCashPaidTx } from './cashFundingIntegration';
import { decimalToCashCents } from './cashWalletMath';
async function cashInvoiceAuthority(tx:ShipmentTx,shipment:import('../../drizzle/schema').Shipment,paid:typeof payments.$inferSelect[],data:InsertInvoice) {
 const funding=await assertOriginalCashPaidTx(tx,shipment,paid);
 if(funding.kind!=="NONE" && (decimalToCashCents(data.totalAmount).toString()!==funding.feeCents || data.orderId!==`SH-${shipment.shipmentNo}`))throw new TRPCError({code:'CONFLICT',message:'CASH_INVOICE_CANONICAL_AMOUNT_REQUIRED'});
 if(funding.kind!=="NONE") {
  const items=data.items;
  if(!Array.isArray(items)||items.length!==1)throw new TRPCError({code:'CONFLICT',message:'CASH_INVOICE_CANONICAL_ITEMS_REQUIRED'});
  const item=items[0] as {quantity?:unknown;unitPrice?:unknown;amount?:unknown};
  if(item.quantity!==1||decimalToCashCents(String(item.unitPrice)).toString()!==funding.feeCents||decimalToCashCents(String(item.amount)).toString()!==funding.feeCents)throw new TRPCError({code:'CONFLICT',message:'CASH_INVOICE_CANONICAL_ITEMS_REQUIRED'});
 }
}
/** Original non-sea issuance now reserves the existing invoice row before provider IO.
 * No new schema, guessed outcome, retry key, or in-transaction provider call. */
export async function issueOriginalShipmentInvoice(data:InsertInvoice, dispatch:()=>Promise<Partial<InsertInvoice>>) {
 if(data.shipmentId==null)throw new TRPCError({code:'BAD_REQUEST',message:'SHIPMENT_INVOICE_PARENT_REQUIRED'});
 const shipmentId=data.shipmentId;
 const reserved=await withTransaction(async (tx:ShipmentTx)=>{
  const shipment=await lockShipmentRow(tx,shipmentId);
  if(shipment.userId!==data.userId)throw new TRPCError({code:'FORBIDDEN',message:'SHIPMENT_INVOICE_OWNER_REQUIRED'});
  const paid=await tx.select().from(payments).where(and(eq(payments.relatedType,'shipment'),eq(payments.relatedId,shipmentId))).orderBy(asc(payments.id)).for('update');
  paid.forEach(assertNoUnresolvedPaymentRefund);
  if(paid.some(p=>p.refundAmount&&Number(p.refundAmount)>0))throw new TRPCError({code:'CONFLICT',message:'REFUNDED_SHIPMENT_INVOICE_RECONCILIATION_REQUIRED'});
  await cashInvoiceAuthority(tx,shipment,paid,data);
  const prior=await tx.select().from(invoices).where(eq(invoices.shipmentId,shipmentId)).orderBy(asc(invoices.id)).for('update');
  if(prior.length)throw new TRPCError({code:'CONFLICT',message:'ORIGINAL_INVOICE_ALREADY_RESERVED_QUERY_ORIGINAL'});
  const [invoice]=await tx.insert(invoices).values({...data,status:'error',amegoResponse:{piggyOriginalIssueV1:{state:'DISPATCHING'}},invoiceNumber:null,invoiceDate:null}).returning();
  return invoice;
 });
 let result:Partial<InsertInvoice>;
 try{result=await dispatch();}catch(error){result={status:'error',errorMessage:'ORIGINAL_INVOICE_RESULT_UNKNOWN',amegoResponse:{piggyOriginalIssueV1:{state:'UNKNOWN'}}};}
 return withTransaction(async (tx:ShipmentTx)=>{
  const shipment=await lockShipmentRow(tx,shipmentId);
  if(shipment.userId!==data.userId)throw new TRPCError({code:'CONFLICT'});
  const paid=await tx.select().from(payments).where(and(eq(payments.relatedType,'shipment'),eq(payments.relatedId,shipmentId))).orderBy(asc(payments.id)).for('update');paid.forEach(assertNoUnresolvedPaymentRefund);
  await cashInvoiceAuthority(tx,shipment,paid,{...data,...result});
  const [original]=await tx.select().from(invoices).where(eq(invoices.id,reserved.id)).for('update');
  if(!original||original.orderId!==reserved.orderId||original.shipmentId!==shipmentId||(original.amegoResponse as any)?.piggyOriginalIssueV1?.state!=='DISPATCHING')throw new TRPCError({code:'CONFLICT',message:'ORIGINAL_INVOICE_INTENT_CHANGED'});
  const [saved]=await tx.update(invoices).set({...result,updatedAt:new Date()}).where(eq(invoices.id,original.id)).returning();return saved;
 });
}

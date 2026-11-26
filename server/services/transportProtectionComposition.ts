import { TRPCError } from '@trpc/server';
import { and, asc, eq } from 'drizzle-orm';
import { shipments, payments, invoices } from '../../drizzle/schema';
import { withTransaction } from '../db';
import { lockShipmentRow } from './shipmentCompletion';
import { assertNoUnresolvedPaymentRefund } from './paymentRefund';
import { resolveOriginalProtectionFreight, originalProtectionSelection } from './transportProtectionOriginalBridge';
import { createTransportProtectionCandidateRouter } from '../routers/transportProtectionCandidate';
import { createProtectionCandidateService,type ProtectionCandidateAdapters } from './transportProtectionCandidate';
import { createPostgresProtectionCandidateStore, protectionCandidateTransaction } from './transportProtectionCandidateStore';
import { protectionCandidateQuoteInput,protectionCandidateSelectInput } from '../../shared/transportProtectionCandidate';
import {bindProtectionOperationsAuthority} from './transportProtectionOperationalEvidence';
import {createProtectionOperationsAuthorityAdapters} from './transportProtectionOperationsStore';
/** Candidate raw getters acquire existing original financial locks first. Other candidate
 * operations never acquire original locks after its aggregate. No startup/flag writes. */
export function createOriginalProtectionCandidateService(configuration:ProtectionCandidateAdapters={}, operationalAuthority=false) {
 const standalone=createProtectionCandidateService(createPostgresProtectionCandidateStore(async()=>{const {getDb}=await import('../db');return getDb();}),configuration);
 const original=<T,>(ownerId:number,shipmentId:string,work:(service:ReturnType<typeof createProtectionCandidateService>,bind:(selectionId:string)=>Promise<void>)=>Promise<T>)=>withTransaction(async tx=>{
  if(!/^shipment_[1-9]\d*$/.test(shipmentId))throw new TRPCError({code:'PRECONDITION_FAILED',message:'可信原集運單終包主運費未知'});
  const row=await lockShipmentRow(tx,Number(shipmentId.slice(9)));
  if(row.userId!==ownerId)throw new TRPCError({code:'FORBIDDEN'});
  const locked=await tx.select().from(payments).where(and(eq(payments.relatedType,'shipment'),eq(payments.relatedId,row.id))).orderBy(asc(payments.id)).for('update');locked.forEach(assertNoUnresolvedPaymentRefund);
  const issued=await tx.select().from(invoices).where(eq(invoices.shipmentId,row.id)).orderBy(asc(invoices.id)).for('update');
  const approvedConfig={...configuration,...(operationalAuthority?createProtectionOperationsAuthorityAdapters():{}),freight:{resolve:async(owner:number,id:string)=>owner===row.userId&&id===shipmentId?resolveOriginalProtectionFreight(tx,row):null}};
  const service=createProtectionCandidateService({transaction:async fn=>{const c=await protectionCandidateTransaction(tx);if(operationalAuthority)await bindProtectionOperationsAuthority(tx,c);return fn(c);}},approvedConfig);
  const bind=async(selectionId:string)=>{
   const before=originalProtectionSelection(row);
   if(before===selectionId)return;
   if(before||locked.some((p:typeof payments.$inferSelect)=>p.status!=='pending'||p.paymentDate||p.ecpayTradeNo||p.newebpayTradeNo||p.sinopacPayToken||p.ecpayResponse||p.newebpayResponse||p.sinopacResponse||p.vAccount||p.paymentNo||p.barcode1||p.bankCode)||issued.length||row.status!=='PENDING_PAYMENT'||row.paymentProof||row.transactionId||row.completedAt||row.deliveredAt)throw new TRPCError({code:'CONFLICT',message:'原單已有付款或出貨證據，不能再加價選用保障'});
   // Bind exact selection, never reprice main freight, copy arbitrary body or turn ON.
   await tx.update(shipments).set({breakdownJson:{...row.breakdownJson,transportProtectionCandidateSelectionId:selectionId},updatedAt:new Date()}).where(eq(shipments.id,row.id));
  };
  return work(service,bind);
 });
 const service={...standalone,
  getQuote:async(a:Parameters<typeof standalone.getQuote>[0],raw:unknown)=>{const input=protectionCandidateQuoteInput.parse(raw);return original(a.id,input.shipmentId,s=>s.getQuote(a,input));},
  select:async(a:Parameters<typeof standalone.select>[0],raw:unknown)=>{const input=protectionCandidateSelectInput.parse(raw);return original(a.id,input.shipmentId,async(s,bind)=>{const r=await s.select(a,input);if(r.result)await bind(r.result.id);return r;});},
 };
 return service;
}
export function createOriginalProtectionCandidateRouter(configuration:ProtectionCandidateAdapters={}) {
 return createTransportProtectionCandidateRouter(createOriginalProtectionCandidateService(configuration));
}

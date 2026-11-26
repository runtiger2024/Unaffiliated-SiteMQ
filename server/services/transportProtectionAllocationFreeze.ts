import {createHash} from 'node:crypto';
import {sql} from 'drizzle-orm';
import {TRPCError} from '@trpc/server';
import type {Shipment} from '../../drizzle/schema';
import {readShipmentRewardSplit} from './agentRewardBusinessBridge';
import {readPaymentRefundJournal} from './paymentRefund';
import type {ProtectionTrustedFreight} from '../../shared/transportProtectionCandidate';
import type {ProtectionOperationsState} from '../../shared/transportProtectionOperations';
function deny(message:string):never{throw new TRPCError({code:'PRECONDITION_FAILED',message});}
const hash=(v:unknown)=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
type Tx={execute:(q:ReturnType<typeof sql>)=>Promise<{rows:Record<string,any>[]}>};
/** INTERNAL SAME PARENT TX. Explicit confirmed FINAL-UNIT draft only; no rate, package or box inference. */
export async function freezeProtectionAllocationTx(tx:Tx,row:Shipment,actorId:number,input:{operationKey:string;shipmentId:number;expectedRevision:number;allocationVersion:number;reason:string},ops:ProtectionOperationsState){
 const user=(await tx.execute(sql`SELECT id FROM users WHERE id=${actorId} AND role='admin' AND "isActive"=true FOR SHARE`)).rows;if(user.length!==1)throw new TRPCError({code:'FORBIDDEN',message:'需有效完整管理員核定原終包分配。'});
 const old=(await tx.execute(sql`SELECT request_hash,dto FROM transport_protection_allocation_freezes WHERE actor_id=${actorId} AND operation_key=${input.operationKey}`)).rows[0];if(old){if(old.request_hash!==hash(input))deny('原核定操作內容不同');return old.dto;}
 const b=row.breakdownJson as any,raw=b?.packedUnits??b?.packages,ids=b?.packingUnit==='final_packed_unit'&&Array.isArray(raw)?raw.map((u:any)=>String(u.unitId??u.id)):[];
 const split=readShipmentRewardSplit(row),draft=ops.allocationDrafts.filter(d=>d.shipmentId===row.id).at(-1);
 if(row.id!==input.shipmentId||row.revision!==input.expectedRevision||!draft||draft.version!==input.allocationVersion||draft.shipmentRevision!==row.revision||!split||!ids.length||new Set(ids).size!==ids.length||b?.transportProtectionCandidateSelectionId||row.invoiceNumber||row.invoiceDate||['issued','issuing','allowance','voided'].includes(String(row.invoiceStatus).toLowerCase())||row.loadingDate||row.containerDate||!['PENDING_PAYMENT','AWAITING_REVIEW','PENDING'].includes(row.status))deny('原父單、最後終包分配、版本或金融狀態未確認；不可核定');
 const payments=(await tx.execute(sql`SELECT status,"paymentDate","ecpayResponse","refundAmount" FROM payments WHERE "relatedType"='shipment' AND "relatedId"=${row.id} ORDER BY id FOR UPDATE`)).rows;
 if(payments.some(p=>p.status!=='pending'||p.paymentDate||Number(p.refundAmount??0)!==0||readPaymentRefundJournal(p as any).intents.length))deny('原退款操作存在，不得改終包金融來源');
 const event=(await tx.execute(sql`SELECT id FROM shipment_status_events WHERE id=${draft.sourceEventId} AND "shipmentId"=${row.id} AND "userId"=${row.userId} AND "shipmentRevision"<=${row.revision} AND "actorUserId"=${actorId} AND source IN ('admin_update','admin_batch_update') AND action='STATUS_CHANGE' FOR SHARE`)).rows;if(event.length!==1)deny('缺原受權物流事件，不採客戶verified來源');
 if(JSON.stringify([...ids].sort())!==JSON.stringify(draft.units.map(u=>u.unitId).sort())||draft.units.reduce((n,u)=>n+u.primaryFreightCents,0)!==split.grossMainShippingMoneyCents||draft.units.reduce((n,u)=>n+u.cashFreightCents,0)!==split.mainShippingMoneyCents)deny('終包與原主運費加總不一致');
 const snapshot:ProtectionTrustedFreight={shipmentId:`shipment_${row.id}`,ownerId:row.userId,quoteRevision:row.revision,sourceEventId:`allocation_freeze_${hash({shipmentId:row.id,revision:row.revision,version:draft.version}).slice(0,48)}`,currency:'TWD',status:'CONFIRMED',units:draft.units};
 const dto={state:'CONFIRMED',operationKey:input.operationKey,shipmentId:row.id,shipmentRevision:row.revision,allocationVersion:draft.version,financiallyApplied:true,sourceEventId:snapshot.sourceEventId};
 await tx.execute(sql`INSERT INTO transport_protection_allocation_freezes(shipment_id,shipment_revision,allocation_version,actor_id,operation_key,request_hash,final_unit_ids,gross_cents,cash_cents,snapshot,dto,reason) VALUES(${row.id},${row.revision},${draft.version},${actorId},${input.operationKey},${hash(input)},${JSON.stringify(ids)}::jsonb,${split.grossMainShippingMoneyCents},${split.mainShippingMoneyCents},${JSON.stringify(snapshot)}::jsonb,${JSON.stringify(dto)}::jsonb,${input.reason})`);return dto;
}
/** Read original immutable authority; subsequent payment revisions do not change original frozen units or price. */
export async function resolveFrozenProtectionAllocation(tx:Tx,row:Shipment):Promise<ProtectionTrustedFreight|null>{
 const catalog=(await tx.execute(sql`SELECT to_regclass('transport_protection_allocation_freezes') AS freezes`)).rows[0];if(!catalog?.freezes)return null;
 const rows=(await tx.execute(sql`SELECT final_unit_ids,gross_cents,cash_cents,snapshot FROM transport_protection_allocation_freezes WHERE shipment_id=${row.id}`)).rows;if(rows.length!==1)return null;
 const f=rows[0],b=row.breakdownJson as any,raw=b?.packedUnits??b?.packages,ids=b?.packingUnit==='final_packed_unit'&&Array.isArray(raw)?raw.map((u:any)=>String(u.unitId??u.id)):[],split=readShipmentRewardSplit(row);
 if(!split||JSON.stringify([...ids].sort())!==JSON.stringify([...f.final_unit_ids].sort())||Number(f.gross_cents)!==split.grossMainShippingMoneyCents||Number(f.cash_cents)!==split.mainShippingMoneyCents||f.snapshot.ownerId!==row.userId||f.snapshot.shipmentId!==`shipment_${row.id}`)deny('原核定終包、本人或主運費已變更');return f.snapshot;
}

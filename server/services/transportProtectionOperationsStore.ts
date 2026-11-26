import { and, asc, eq, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { payments,invoices } from "../../drizzle/schema";
import { lockShipmentRow } from "./shipmentCompletion";
import { protectionCandidateTransaction,type ProtectionCandidateTransaction } from "./transportProtectionCandidateStore";
import type { ProtectionCandidateActor,ProtectionSelection,ProtectionTrustedFreight } from "../../shared/transportProtectionCandidate";
import type { ProtectionOperationsState } from "../../shared/transportProtectionOperations";
import { ProtectionDraftError } from "./transportProtectionDraft";
import { resolveOriginalProtectionFreight } from "./transportProtectionOriginalBridge";
import { createProtectionBankEvidenceIngestor,protectionOperationalEvidenceReaders } from "./transportProtectionOperationalEvidence";
import { readShipmentRewardSplit } from "./agentRewardBusinessBridge";
export type ProtectionOperationsScope={selectionId?:string;caseId?:string;shipmentId?:number};
export interface ProtectionOriginalSubject {id:number;ownerId:number;revision:number;warehouseId:number|null;grossMainFreightCents:number|null;cashMainFreightCents:number|null;unitIds:string[];}
export interface ProtectionLogisticsFact {id:number;shipmentId:number;ownerId:number;actorId:number;warehouseId:number;revision:number;occurredAt:string;source:string;status:string;}
export interface ProtectionOperationsTransaction {freezeAllocation?:(actorId:number,input:{operationKey:string;shipmentId:number;expectedRevision:number;allocationVersion:number;reason:string},state:ProtectionOperationsState)=>Promise<unknown>;candidate:ProtectionCandidateTransaction;subject:ProtectionOriginalSubject|null;authenticate(a:ProtectionCandidateActor):Promise<void>;freight?():Promise<ProtectionTrustedFreight|null>;bankEvidence?:ReturnType<typeof protectionOperationalEvidenceReaders>["bankEvidence"];beneficiary?:ReturnType<typeof protectionOperationalEvidenceReaders>["beneficiary"];read():Promise<ProtectionOperationsState>;save(s:ProtectionOperationsState):Promise<void>;logisticsEvent(id:number):Promise<ProtectionLogisticsFact|null>;}
export interface ProtectionOperationsStore {transaction<T>(scope:ProtectionOperationsScope,work:(tx:ProtectionOperationsTransaction)=>Promise<T>):Promise<T>;}
const fail=(message:string):never=>{throw new ProtectionDraftError("PERSISTENCE_UNAVAILABLE",message);};
/** Locks: original shipment -> payments ASC -> invoices ASC -> candidate aggregate -> operations.
 * Routing reads are not authority: candidate binding and owner are rechecked under both locks.
 * Never starts services, mutates feature flags, creates schema or accesses environment. */
export function createPostgresProtectionOperationsStore(getDb:()=>Promise<NodePgDatabase<any>|null>,bankSource?:{readOriginal(reference:string):Promise<unknown>}):ProtectionOperationsStore {
 return {async transaction(scope,work){try{
  const db=await getDb();if(!db)fail("保障營運資料庫未配置。");
  return await db!.transaction(async tx=>{
   const q=async(s:ReturnType<typeof sql>)=>(await tx.execute(s)).rows as Record<string,any>[];
   let shipmentId=scope.shipmentId;
   if(scope.selectionId||scope.caseId){
    const row=(await q(sql`SELECT dto FROM transport_protection_candidate_state WHERE id=1`))[0];if(!row)fail("保障選用資料未配置。");
    const state=typeof row.dto==="string"?JSON.parse(row.dto):row.dto;
    const sid=scope.selectionId??state.cases.find((c:any)=>c.id===scope.caseId)?.selectionId;
    const s=state.selections.find((s:any)=>s.id===sid) as ProtectionSelection|undefined;
    if(!s||!/^shipment_[1-9]\d*$/.test(s.shipmentId))throw new ProtectionDraftError("UNKNOWN_SOURCE","原保障父單未確認。");shipmentId=Number(s.shipmentId.slice(9));
   }
   let subject:ProtectionOriginalSubject|null=null;let originalRow:Awaited<ReturnType<typeof lockShipmentRow>>|null=null;
   if(shipmentId){const row=await lockShipmentRow(tx,shipmentId);originalRow=row;
    await tx.select().from(payments).where(and(eq(payments.relatedType,"shipment"),eq(payments.relatedId,row.id))).orderBy(asc(payments.id)).for("update");
    await tx.select().from(invoices).where(eq(invoices.shipmentId,row.id)).orderBy(asc(invoices.id)).for("update");
    const split=readShipmentRewardSplit(row);
    // Only original final-unit IDs; original packages cannot be mistaken for final consolidated boxes.
    const b=row.breakdownJson as any;const raw=b?.packedUnits??b?.packages;
    const units=b?.packingUnit==="final_packed_unit"&&Array.isArray(raw)?raw.map((u:any)=>String(u.unitId??u.id)):[];
    subject={id:row.id,ownerId:row.userId,revision:row.revision,warehouseId:row.warehouseId,grossMainFreightCents:split?.grossMainShippingMoneyCents??null,cashMainFreightCents:split?.mainShippingMoneyCents??null,unitIds:units};
   }
   const candidate=await protectionCandidateTransaction(tx);
   if(scope.selectionId||scope.caseId){const state=await candidate.readState();const sid=scope.selectionId??state.cases.find(c=>c.id===scope.caseId)?.selectionId;const s=state.selections.find(s=>s.id===sid);const bound=(originalRow?.breakdownJson as Record<string,unknown>|null)?.transportProtectionCandidateSelectionId;if(!s||bound!==s.id||s.ownerId!==subject?.ownerId||s.shipmentId!==`shipment_${subject.id}`)throw new ProtectionDraftError("CONFLICT","原保障綁定已變更。");}
   await q(sql`SELECT pg_advisory_xact_lock(181025,114)`);
   const catalog=(await q(sql`SELECT to_regclass('transport_protection_operations_state') AS state`))[0];if(!catalog?.state)fail("保障營運 draft schema 未配置。");
   let revision:number|null=null;
   return work({freezeAllocation:async(actorId,input,state)=>{if(!originalRow)throw new ProtectionDraftError("UNKNOWN_SOURCE","原父單未鎖定");const {freezeProtectionAllocationTx}=await import("./transportProtectionAllocationFreeze");return freezeProtectionAllocationTx(tx,originalRow,actorId,input,state);},candidate,subject,...protectionOperationalEvidenceReaders(tx),bankEvidence:{async resolve(reference,originalKey){
     const existing=await protectionOperationalEvidenceReaders(tx).bankEvidence.resolve(reference,originalKey);if(existing||!bankSource)return existing;
     const evidence=await createProtectionBankEvidenceIngestor(bankSource)(tx,reference);if(evidence.originalKey!==originalKey)throw new ProtectionDraftError("CONFLICT","可信銀行來源不是原批次operationKey");return evidence;
    }},freight:async()=>originalRow?resolveOriginalProtectionFreight(tx,originalRow):null,
    authenticate:async a=>candidate.authenticate(a),
    async read(){const r=(await q(sql`SELECT revision,dto FROM transport_protection_operations_state WHERE id=1 FOR UPDATE`))[0];if(!r)fail("保障營運狀態未初始化。");revision=Number(r.revision);const state=typeof r.dto==="string"?JSON.parse(r.dto):r.dto;if(state.version!==1||![state.registry,state.revocations,state.documents,state.feeOrders,state.batches,state.lossDecisions,state.allocationDrafts,state.receipts,state.audit,state.bankObservations].every(Array.isArray))fail("保障營運持久資料不完整。");return structuredClone(state);},
    async save(state){if(revision===null)fail("保障營運狀態未鎖定。");const r=(await q(sql`UPDATE transport_protection_operations_state SET revision=revision+1,dto=${JSON.stringify(state)}::jsonb WHERE id=1 AND revision=${revision} RETURNING revision`))[0];if(!r||Number(r.revision)!==revision!+1)throw new ProtectionDraftError("CONFLICT","保障營運版本已更新。");revision=Number(r.revision);},
    async logisticsEvent(id){if(!subject?.warehouseId)return null;const e=(await q(sql`SELECT * FROM shipment_status_events WHERE id=${id} AND "shipmentId"=${subject.id} AND "userId"=${subject.ownerId}`))[0];if(!e||!e.actorUserId||!Number.isSafeInteger(e.shipmentRevision)||e.shipmentRevision>subject.revision||!["admin_update","admin_batch_update"].includes(e.source)||e.action!=="STATUS_CHANGE")return null;
     const u=(await q(sql`SELECT role,"isActive",permissions FROM users WHERE id=${e.actorUserId} FOR SHARE`))[0];if(!u?.isActive)return null;
     const roles=await q(sql`SELECT r.permissions FROM admin_role_assignments a JOIN admin_roles r ON r.id=a."roleId" WHERE a."userId"=${e.actorUserId} AND r."isActive"=true`);
     const perms=new Set<string>([...(u.permissions??[]),...roles.flatMap(r=>typeof r.permissions==="string"?JSON.parse(r.permissions):r.permissions??[])]);
     if(u.role!=="admin"&&(!perms.has("warehouse_scan")||!perms.has(`warehouse_scope:${subject.warehouseId}`)))return null;
     return {id:e.id,shipmentId:subject.id,ownerId:subject.ownerId,actorId:e.actorUserId,warehouseId:subject.warehouseId,revision:e.shipmentRevision,occurredAt:new Date(e.createdAt).toISOString(),source:e.source,status:e.status};
    },
   });
  });
 }catch(e){if(e instanceof ProtectionDraftError||e instanceof Error&&e.name==="TRPCError")throw e;return fail("保障營運保存結果未知，請查原操作，不得換識別重送。");}}};
}
/** Adapter resolves in the original candidate TX. No separate SQL transaction / reverse lock. */
export function createProtectionOperationsAuthorityAdapters(){
 return {
  authorization:{async resolve(reference:string,tx:ProtectionCandidateTransaction){const s=await tx.readState();void s;const read=(tx as ProtectionCandidateTransaction&{readProtectionOperations?:()=>Promise<ProtectionOperationsState>}).readProtectionOperations;if(!read)return null;const ops=await read();const r=ops.registry.find(x=>x.reference===reference);return r&&!ops.revocations.some(x=>x.reference===reference)?{reference:r.reference,policyDigest:r.policyDigest,scope:r.scope,approvedAdminId:r.approvedAdminId,validFrom:r.validFrom,validUntil:r.validUntil,evidenceSha256:r.evidenceSha256}:null;}},
  documents:{async resolve(documentId:string,ownerId:number,tx?:ProtectionCandidateTransaction){const read=(tx as ProtectionCandidateTransaction&{readProtectionOperations?:()=>Promise<ProtectionOperationsState>}|undefined)?.readProtectionOperations;if(!read)return null;const ops=await read();const d=ops.documents.find(d=>d.documentId===documentId&&d.ownerId===ownerId&&d.status==="AVAILABLE"&&d.purpose==="CASE");return d?{documentId:d.documentId,ownerId:d.ownerId,sha256:d.sha256,receivedAt:d.receivedAt,mime:d.mime,byteLength:d.byteLength}:null;}},
  lossEvidence:{async resolve(selection:ProtectionSelection,unitIds:string[],tx:ProtectionCandidateTransaction){const read=(tx as ProtectionCandidateTransaction&{readProtectionOperations?:()=>Promise<ProtectionOperationsState>}).readProtectionOperations;if(!read)return null;const s=await read();const d=s.lossDecisions.findLast(d=>d.selectionId===selection.id&&JSON.stringify(d.unitIds)===JSON.stringify([...unitIds].sort()));return d?{sourceEventId:d.id,shipmentId:d.shipmentId,unitIds:d.unitIds,conclusion:"CONFIRMED_LOST" as const,confirmedAt:d.confirmedAt,evidenceSha256:d.evidenceSha256}:null;}},
 };
}

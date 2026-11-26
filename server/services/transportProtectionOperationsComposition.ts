import { createProtectionCandidateService,type ProtectionCandidateAdapters } from "./transportProtectionCandidate";
import { createProtectionOperationsService,type ProtectionOperationsAdapters } from "./transportProtectionOperations";
import { createTransportProtectionCandidateRouter } from "../routers/transportProtectionCandidate";
import { createTransportProtectionOperationsRouter } from "../routers/transportProtectionOperations";
import type { ProtectionOperationsStore,ProtectionOperationsScope } from "./transportProtectionOperationsStore";
import type { ProtectionCandidateActor } from "../../shared/transportProtectionCandidate";
import { ProtectionDraftError } from "./transportProtectionDraft";
/** No constructor I/O, default OFF. Original quote/select remain the existing guarded bridge;
 * integrator passes those 2 functions so exact original binding/signatures are preserved. The other
 * case/review operations join original parent TX using operations store, not standalone reverse locks. */
export function createProtectionOperationalComposition(store:ProtectionOperationsStore,options:ProtectionOperationsAdapters={},original:Pick<ReturnType<typeof createProtectionCandidateService>,"getQuote"|"select">){
 const operations=createProtectionOperationsService(store,options);
 const run=async(a:ProtectionCandidateActor,scope:ProtectionOperationsScope,method:keyof ReturnType<typeof createProtectionCandidateService>,raw?:unknown)=>store.transaction(scope,async tx=>{
  await tx.authenticate(a);if(tx.subject&&a.role!=="ADMIN"&&tx.subject.ownerId!==a.id)throw new ProtectionDraftError("FORBIDDEN","原案件／父單非本人。");
  const ops=await tx.read();const state=await tx.candidate.readState();const boundSelectionId=scope.selectionId??state.cases.find(c=>c.id===scope.caseId)?.selectionId;
  const adapters:ProtectionCandidateAdapters={...options.candidate,enabled:options.enabled===true,now:options.now,
   authorization:{async resolve(reference){const r=ops.registry.find(r=>r.reference===reference);return r&&!ops.revocations.some(x=>x.reference===reference)?{reference:r.reference,policyDigest:r.policyDigest,scope:r.scope,approvedAdminId:r.approvedAdminId,validFrom:r.validFrom,validUntil:r.validUntil,evidenceSha256:r.evidenceSha256}:null;}},
   documents:{async resolve(documentId,ownerId){const d=ops.documents.find(d=>d.documentId===documentId&&d.ownerId===ownerId&&d.purpose==="CASE"&&d.status==="AVAILABLE"&&(!tx.subject||d.selectionId===boundSelectionId));return d?{documentId:d.documentId,ownerId:d.ownerId,sha256:d.sha256,receivedAt:d.receivedAt,mime:d.mime,byteLength:d.byteLength}:null;}},
   lossEvidence:{async resolve(selection,unitIds){const d=ops.lossDecisions.findLast(d=>d.selectionId===selection.id&&JSON.stringify(d.unitIds)===JSON.stringify([...unitIds].sort()));return d?{sourceEventId:d.id,shipmentId:d.shipmentId,unitIds:d.unitIds,conclusion:"CONFIRMED_LOST" as const,confirmedAt:d.confirmedAt,evidenceSha256:d.evidenceSha256}:null;}},
  };
  const candidate=createProtectionCandidateService({transaction:async fn=>fn(tx.candidate)},adapters);
  if(method==="adminReviewCase"&&ops.batches.some(b=>b.caseId===scope.caseId&&["PREPARED","UNKNOWN","CONFIRMED"].includes(b.state)))throw new ProtectionDraftError("CONFLICT","原人工銀行批次未結或已補償，不能改審／放開已付主運費保留。");
  return (candidate[method] as (a:ProtectionCandidateActor,raw?:unknown)=>Promise<any>)(a,raw);
 });
 const candidate={...original,
  getPolicy:(a:ProtectionCandidateActor)=>run(a,{},"getPolicy"),
  adminSavePolicy:(a:ProtectionCandidateActor,raw:unknown)=>run(a,{},"adminSavePolicy",raw),
  adminApprovePolicy:(a:ProtectionCandidateActor,raw:unknown)=>run(a,{},"adminApprovePolicy",raw),
  getMySelections:(a:ProtectionCandidateActor)=>run(a,{},"getMySelections"),
  getMyCases:(a:ProtectionCandidateActor)=>run(a,{},"getMyCases"),
  adminListCases:(a:ProtectionCandidateActor)=>run(a,{},"adminListCases"),
  submitCase:(a:ProtectionCandidateActor,raw:unknown)=>run(a,{selectionId:(raw as any).selectionId},"submitCase",raw),
  supplementCase:(a:ProtectionCandidateActor,raw:unknown)=>run(a,{caseId:(raw as any).caseId},"supplementCase",raw),
  adminReviewCase:(a:ProtectionCandidateActor,raw:unknown)=>run(a,{caseId:(raw as any).caseId},"adminReviewCase",raw),
  getOperationReceipt:(a:ProtectionCandidateActor,raw:unknown)=>run(a,{},"getOperationReceipt",raw),
 };
 return {enabled:options.enabled===true,candidate,operations,candidateRouter:createTransportProtectionCandidateRouter(candidate),operationsRouter:createTransportProtectionOperationsRouter(operations)};
}

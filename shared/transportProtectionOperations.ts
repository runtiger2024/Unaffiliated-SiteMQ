import { z } from "zod";
import type { ProtectionCaseDocument, ProtectionWrittenAuthorization } from "./transportProtectionCandidate";
const token = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
const key = token.min(16);
const n = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const reason = z.string().trim().min(2).max(6000).regex(/[\u3400-\u9fff]/);
const base = { operationKey:key };
export const protectionDocumentUploadInput = z.object({...base,selectionId:token.optional(),purpose:z.enum(["CASE","SERVICE_PROOF","BANK_RESULT","AUTHORIZATION"]),mime:z.enum(["image/jpeg","image/png","application/pdf"]),base64:z.string().min(4).max(7*1024*1024)}).strict();
export const protectionDocumentReadInput = z.object({documentId:token}).strict();
export const protectionRegistryInput = z.object({...base,reference:token,policyRevision:n.positive(),policyDigest:z.string().regex(/^[a-f0-9]{64}$/),documentId:token,validFrom:z.string().datetime(),validUntil:z.string().datetime(),responsibilityText:reason,acknowledgedWrittenResponsibility:z.literal(true)}).strict();
export const protectionRevokeInput = z.object({...base,reference:token,reason}).strict();
export const protectionFeeCreateInput = z.object({...base,selectionId:token}).strict();
export const protectionFeeProofInput = z.object({...base,selectionId:token,feeOrderId:token,documentId:token}).strict();
export const protectionBankBatchInput = z.object({...base,caseId:token,expectedCaseRevision:n,beneficiaryReference:token,reason}).strict();
export const protectionBankReconcileInput = z.object({...base,selectionId:token,targetId:token,evidenceReference:token,documentId:token,bankReference:token,reason}).strict();
export const protectionLossDecisionInput = z.object({...base,selectionId:token,unitIds:z.array(token).min(1).max(200),logisticsEventId:n.positive(),documentId:token,reason}).strict();
export const protectionAllocationDraftInput = z.object({...base,shipmentId:n.positive(),expectedShipmentRevision:n,sourceEventId:n.positive(),expectedAllocationVersion:n,reason,units:z.array(z.object({unitId:token,primaryFreightCents:n,pointsDiscountCents:n,cashFreightCents:n}).strict()).min(1).max(200)}).strict();
export const protectionAllocationFreezeInput=z.object({...base,shipmentId:n.positive(),expectedRevision:n.positive(),allocationVersion:n.positive(),reason}).strict();
export const protectionOperationsScopeInput = z.object({selectionId:token.optional(),caseId:token.optional(),shipmentId:n.positive().optional()}).strict().refine(v=>[v.selectionId,v.caseId,v.shipmentId].filter(x=>x!==undefined).length<=1);
export const protectionOperationsReceiptInput = z.object({operationKey:key}).strict();
export interface ProtectionPrivateDocument extends ProtectionCaseDocument { objectKey:string;purpose:"CASE"|"SERVICE_PROOF"|"BANK_RESULT"|"AUTHORIZATION";selectionId:string|null;uploaderId:number;status:"RESERVED"|"AVAILABLE"; }
export interface ProtectionRegistryRecord extends ProtectionWrittenAuthorization { policyRevision:number;documentId:string;responsibilityText:string;recordedAt:string; }
export type BankState = "PREPARED"|"CONFIRMED"|"FAILED"|"UNKNOWN";
export interface ProtectionFeeOrder { id:string;selectionId:string;ownerId:number;amountCents:number;originalKey:string;createdAt:string;state:BankState;proofDocumentIds:string[];bankReference:string|null; }
export interface ProtectionBankBatch { id:string;caseId:string;selectionId:string;ownerId:number;originalKey:string;createdAt:string;caseRevision:number;beneficiaryToken:string;units:{unitId:string;cashCents:number}[];state:BankState;bankReference:string|null; }
/** Server-only original-key bank evidence. Not an API input. CONFIRMED means settled in the
 * original bank evidence, NOT provider accepted / a staff button / screenshot assertion. */
export interface ProtectionBankEvidence { reference:string;originalKey:string;targetId:string;selectionId:string;ownerId:number;direction:"SERVICE_COLLECTION"|"COMPENSATION";state:"CONFIRMED"|"FAILED"|"UNKNOWN";settled:boolean;amountCents:number;beneficiaryToken:string|null;bankReference:string;documentSha256:string;observedAt:string; }
export interface ProtectionOperationsReceipt<T=unknown> {state:"CONFIRMED";operationKey:string;committedAt:string;result:T;executesBank:false;}
export interface ProtectionOperationsState {version:1;registry:ProtectionRegistryRecord[];revocations:{reference:string;adminId:number;reason:string;at:string}[];documents:ProtectionPrivateDocument[];feeOrders:ProtectionFeeOrder[];batches:ProtectionBankBatch[];lossDecisions:{id:string;selectionId:string;shipmentId:string;unitIds:string[];logisticsEventId:number;documentId:string;evidenceSha256:string;adminId:number;confirmedAt:string;reason:string}[];allocationDrafts:{shipmentId:number;shipmentRevision:number;version:number;sourceEventId:number;units:z.infer<typeof protectionAllocationDraftInput>["units"];reason:string;adminId:number;createdAt:string;financiallyApplied:false}[];receipts:{actorId:number;operationKey:string;requestHash:string;receipt:ProtectionOperationsReceipt}[];audit:{actorId:number;operationKey:string;action:string;at:string;evidence:unknown}[];bankObservations:{targetId:string;originalKey:string;operatorId:number;state:BankState;evidence:ProtectionBankEvidence|null;documentId:string;reason:string;at:string}[];}
export const emptyProtectionOperationsState = ():ProtectionOperationsState=>({version:1,registry:[],revocations:[],documents:[],feeOrders:[],batches:[],lossDecisions:[],allocationDrafts:[],receipts:[],audit:[],bankObservations:[]});

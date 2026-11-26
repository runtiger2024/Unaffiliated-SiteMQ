import { sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { z } from "zod";
import type { ProtectionBankEvidence,ProtectionOperationsState } from "../../shared/transportProtectionOperations";
import type { ProtectionCandidateTransaction } from "./transportProtectionCandidateStore";
import { ProtectionDraftError } from "./transportProtectionDraft";
const token=z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
export const protectionBankEvidenceSchema=z.object({reference:token,originalKey:token.min(16),targetId:token,selectionId:token,ownerId:z.number().int().positive(),direction:z.enum(["SERVICE_COLLECTION","COMPENSATION"]),state:z.enum(["CONFIRMED","FAILED","UNKNOWN"]),settled:z.boolean(),amountCents:z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),beneficiaryToken:token.nullable(),bankReference:token,documentSha256:z.string().regex(/^[a-f0-9]{64}$/),observedAt:z.string().datetime()}).strict().refine(x=>x.state!=="CONFIRMED"||x.settled).refine(x=>x.state!=="FAILED"||!x.settled);
type Execute=Pick<NodePgDatabase<any>,"execute">;
/** Server-only ingestion capability: no public API, no staff body, no bank dispatch. The source
 * is a separately configured authenticated bank reconciliation reader. Its evidence binds the
 * original key and private bank-document hash. Invocation never means this project sent money. */
export function createProtectionBankEvidenceIngestor(source:{readOriginal(reference:string):Promise<unknown>}){
 return async(dbtx:Execute,reference:string)=>{
  token.parse(reference);const evidence=protectionBankEvidenceSchema.parse(await source.readOriginal(reference));if(evidence.reference!==reference)throw new ProtectionDraftError("UNKNOWN_SOURCE","銀行證據 reference 不一致。");
  const prior=(await dbtx.execute(sql`SELECT dto FROM transport_protection_bank_evidence WHERE reference=${reference}`)).rows[0] as any;
  if(prior){const saved=typeof prior.dto==="string"?JSON.parse(prior.dto):prior.dto;for(const k of Object.keys(evidence) as (keyof ProtectionBankEvidence)[])if(saved[k]!==evidence[k])throw new ProtectionDraftError("CONFLICT","銀行證據版本不可覆寫，需新可信證據 reference。");return evidence;}
  await dbtx.execute(sql`INSERT INTO transport_protection_bank_evidence(reference,original_key,dto) VALUES(${reference},${evidence.originalKey},${JSON.stringify(evidence)}::jsonb)`);return evidence;
 };
}
/** These readers join the already locked parent TX; credentials and real remote source are not
 * guessed. Official bank APIs are intentionally not invented; all exercised source IO is synthetic. */
export function protectionOperationalEvidenceReaders(dbtx:Execute,now:()=>Date=()=>new Date()){
 return {
  bankEvidence:{async resolve(reference:string,originalKey:string){const r=(await dbtx.execute(sql`SELECT dto FROM transport_protection_bank_evidence WHERE reference=${reference} AND original_key=${originalKey}`)).rows[0] as any;return r?protectionBankEvidenceSchema.parse(typeof r.dto==="string"?JSON.parse(r.dto):r.dto):null;}},
  beneficiary:{async resolve(ownerId:number,reference:string){const r=(await dbtx.execute(sql`SELECT dto FROM private_verification_entities WHERE kind='APPLICATION' AND id=${reference} AND owner_id=${ownerId} FOR SHARE`)).rows[0] as any;if(!r)return null;const v=typeof r.dto==="string"?JSON.parse(r.dto):r.dto;const i=v.identity,b=v.bank;
   if(v.status!=="APPROVED"||!i||!b||i.status!=="APPROVED"||b.status!=="APPROVED"||i.ownerId!==ownerId||b.ownerId!==ownerId||i.verifiedSubjectKey!==b.verifiedSubjectKey||i.verifiedSubjectKey!==i.purchaserSubjectKey||i.verifiedSubjectKey!==i.applicantSubjectKey||b.verifiedSubjectKey!==b.accountHolderSubjectKey||!v.evidenceReference||v.expiresAt&&Date.parse(v.expiresAt)<=now().getTime())return null;
   return {ownerId,token:token.parse(b.bankAccountToken),identityEvidenceReference:token.parse(v.evidenceReference)};
  }},
 };
}
/** Decorate candidate before invoking its existing policy/loss service. Acquires operations AFTER
 * candidate aggregate, never parent here. Every caller must already own original parent locks for
 * selection-specific work. No new transaction is opened. */
export async function bindProtectionOperationsAuthority(dbtx:Execute,candidate:ProtectionCandidateTransaction){
 const extended=candidate as ProtectionCandidateTransaction&{readProtectionOperations:()=>Promise<ProtectionOperationsState>};
 extended.readProtectionOperations=async()=>{
  await dbtx.execute(sql`SELECT pg_advisory_xact_lock(181025,114)`);
  const r=(await dbtx.execute(sql`SELECT dto FROM transport_protection_operations_state WHERE id=1 FOR UPDATE`)).rows[0] as any;if(!r)throw new ProtectionDraftError("PERSISTENCE_UNAVAILABLE","保障營運 schema 未配置。");return structuredClone(typeof r.dto==="string"?JSON.parse(r.dto):r.dto);
 };
 return extended;
}

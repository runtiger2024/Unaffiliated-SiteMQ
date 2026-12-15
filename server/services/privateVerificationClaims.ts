import { sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { identityInput,privacyId,privacyInt } from '../../shared/privateVerification';
import type { TrustedVerificationClaims } from './privateVerification';
import { privacyUnavailable,type PrivacyCrypto,type PrivateCipher } from './privateVerificationObjects';
export function createPostgresTrustedVerificationClaims(database:()=>Promise<NodePgDatabase<any>|null>,crypto:PrivacyCrypto):TrustedVerificationClaims {
 return {async resolve(input,transaction){privacyInt.min(1).parse(input.ownerId);privacyId.parse(input.claimReference);privacyId.parse(input.purchaseReference);const db=transaction?.execute?{execute:transaction.execute}:await database();if(!db)privacyUnavailable('購買人與申請人的可信身分資料服務尚未設定');try{const rows=(await db!.execute(sql`SELECT terms_version, evidence_reference, encrypted_payload FROM private_verification_claim_facts WHERE owner_id = ${input.ownerId} AND claim_reference = ${input.claimReference} AND purchase_reference = ${input.purchaseReference}`)).rows;if(rows.length!==1)privacyUnavailable('缺可信購買/申請身份核實事實');const row=rows[0] as Record<string,unknown>,cipher=(typeof row.encrypted_payload==='string'?JSON.parse(row.encrypted_payload):row.encrypted_payload) as PrivateCipher;const facts=JSON.parse(crypto.decrypt(cipher,`claims:${input.ownerId}:${input.claimReference}:${input.purchaseReference}`).toString());return {...input,termsVersion:privacyId.parse(row.terms_version),evidenceReference:privacyId.parse(row.evidence_reference),claimant:identityInput.parse(facts.claimant),purchaser:identityInput.parse(facts.purchaser)};}catch{return privacyUnavailable('可信購買/申請身份資料缺失或不可靠');}}};
}
/** INTERNAL ONLY. Integrator may call in a trusted original evidence transaction.
 * Never wire directly to member/admin payload APIs; real proof adapter must authenticate evidence. */
export async function appendTrustedVerificationClaimFact(tx:{execute:(statement:ReturnType<typeof sql>)=>Promise<{rows:unknown[]}>},crypto:PrivacyCrypto,input:{ownerId:number;claimReference:string;purchaseReference:string;termsVersion:string;evidenceReference:string;claimant:unknown;purchaser:unknown}){
 privacyInt.min(1).parse(input.ownerId);for(const v of [input.claimReference,input.purchaseReference,input.termsVersion,input.evidenceReference])privacyId.parse(v);
 const payload=crypto.encrypt(Buffer.from(JSON.stringify({claimant:identityInput.parse(input.claimant),purchaser:identityInput.parse(input.purchaser)})),`claims:${input.ownerId}:${input.claimReference}:${input.purchaseReference}`);
 const result=await tx.execute(sql`INSERT INTO private_verification_claim_facts(owner_id,claim_reference,purchase_reference,terms_version,evidence_reference,encrypted_payload) VALUES (${input.ownerId},${input.claimReference},${input.purchaseReference},${input.termsVersion},${input.evidenceReference},${JSON.stringify(payload)}::jsonb) RETURNING evidence_reference`);
 if(result.rows.length!==1||(result.rows[0] as Record<string,unknown>).evidence_reference!==input.evidenceReference)privacyUnavailable('可信身份事實未可靠持久化');
}

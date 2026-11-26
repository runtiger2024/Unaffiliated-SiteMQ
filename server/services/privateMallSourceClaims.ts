import {requireRetainedPrivacyCrypto,retainedFingerprintVersion} from './privateVerificationContinuity';
import {sql} from 'drizzle-orm';
import {identityInput} from '../../shared/privateVerification';
import {privacyUnavailable,type PrivacyCrypto,type PrivateCipher} from './privateVerificationObjects';
import type {TrustedVerificationClaims} from './privateVerification';
import type {PrivateSourceTx} from './privateManualIdentity';
/** Original parent + signed/manual source anchor is persisted BEFORE review, not approved-review bootstrap.
 * Read-only within review: must not invert parent->case lock by taking a parent lock here. */
export function createPrivateMallSourceClaims(database:()=>Promise<PrivateSourceTx|null>,crypto:PrivacyCrypto):TrustedVerificationClaims{return {async resolve(input,transaction){
 if(crypto.readiness().length||!/^MALL-[1-9]\d*$/.test(input.purchaseReference))privacyUnavailable('商城權威購買人來源未配置');const db=transaction?.execute?{execute:transaction.execute}:await database();if(!db)privacyUnavailable('商城來源資料庫不可用');
 const rows=(await db!.execute(sql`SELECT f.terms_version,f.evidence_reference,f.encrypted_payload,a.subject_key,a.key_version FROM private_verification_claim_facts f JOIN private_mall_purchase_source_anchors a ON a.owner_id=f.owner_id AND a.evidence_reference=f.evidence_reference AND a.order_id=${Number(input.purchaseReference.slice(5))} JOIN mall_orders m ON m.id=a.order_id AND m."userId"=a.owner_id JOIN mall_payments p ON p.id=a.payment_id AND p."orderId"=m.id AND p."userId"=a.owner_id JOIN payment_proof_events e ON e.id=a.proof_event_id AND e."mallPaymentId"=p.id AND e."eventType"='APPROVED' WHERE f.owner_id=${input.ownerId} AND f.claim_reference=${input.claimReference} AND f.purchase_reference=${input.purchaseReference} AND m."paymentStatus"='APPROVED' AND m.status NOT IN ('CANCELLED','EXPIRED','RETURN_REQUESTED','RETURNED') AND p.purpose='BASE' AND p.status='APPROVED'`)).rows;
 if(rows.length!==1)privacyUnavailable('缺獨立人工／authenticated來源與原商城owner核款anchor');const row=rows[0],cipher=(typeof row.encrypted_payload==='string'?JSON.parse(row.encrypted_payload):row.encrypted_payload) as PrivateCipher;
 const data=JSON.parse(crypto.decrypt(cipher,`claims:${input.ownerId}:${input.claimReference}:${input.purchaseReference}`).toString()),claimant=identityInput.parse(data.claimant),purchaser=identityInput.parse(data.purchaser);
 if(retainedFingerprintVersion(crypto,String(row.subject_key))!==row.key_version||[claimant,purchaser].some(p=>!requireRetainedPrivacyCrypto(crypto).matchesFingerprint(String(row.subject_key),p.country,p.identityNumber)))privacyUnavailable('商城來源指紋不符');return {...input,termsVersion:String(row.terms_version),evidenceReference:String(row.evidence_reference),claimant,purchaser};
 }};}

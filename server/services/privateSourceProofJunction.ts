import {requireRetainedPrivacyCrypto,retainedFingerprintVersion} from './privateVerificationContinuity';
import {TRPCError} from '@trpc/server';
import {sql} from 'drizzle-orm';
import {withTransaction} from '../db';
import {randomUUID} from 'node:crypto';
import {identityInput} from '../../shared/privateVerification';
import type {PrivacyCrypto} from './privateVerificationObjects';
import {appendTrustedVerificationClaimFact} from './privateVerificationClaims';
import type {ShipmentPrivateSourceProofProvider} from './agentRewardBusinessBridge';
import {lockPrivatePurchaseBinding,type PrivateSourceTx} from './privateManualIdentity';
/** Request body is only applicationId. Parent order -> payment -> case -> immutable source fact/anchor/audit in ONE TX.
 * Fixed server-only authenticated proof provider, or independently recorded manual registry; no verified boolean. */
export function createPrivateSourceProofJunction(crypto:PrivacyCrypto,provider:ShipmentPrivateSourceProofProvider,transaction:<T>(work:(tx:PrivateSourceTx)=>Promise<T>)=>Promise<T>=work=>withTransaction(work)){
 return async(actorId:number,input:{applicationId:string})=>transaction(async tx=>{
 const admin=(await tx.execute(sql`SELECT id FROM users WHERE id=${actorId} AND role='admin' AND "isActive"=true FOR SHARE`)).rows;
 if(admin.length!==1)throw new TRPCError({code:'FORBIDDEN'});
 const routing=(await tx.execute(sql`SELECT dto FROM private_verification_entities WHERE kind='APPLICATION' AND id=${input.applicationId}`)).rows[0];const route=typeof routing?.dto==='string'?JSON.parse(routing.dto):routing?.dto as any;
 if(/^AGENT_SUBSCRIPTION_[1-9]\d*$/.test(String(route?.purchaseReference)))throw new TRPCError({code:'PRECONDITION_FAILED',message:'年費本人核實請用adminRecordManualSource；不寫商城／集運payment來源'});
 const {application:v,binding}=await lockPrivatePurchaseBinding(tx,input.applicationId);
 if('annualPurchaseId' in binding)throw new TRPCError({code:'PRECONDITION_FAILED',message:'年費來源不可轉為commerce核款證據'});
 if(v.status!=='SUBMITTED')throw new TRPCError({code:'PRECONDITION_FAILED',message:'可信來源只核對當輪待審案件'});
 const prior=(await tx.execute(sql`SELECT evidence_reference FROM private_verification_claim_facts WHERE owner_id=${binding.ownerId} AND claim_reference=${v.claimReference} AND purchase_reference=${binding.purchaseReference}`)).rows;
 if(prior.length===1){const current=(await tx.execute(sql`SELECT evidence_reference FROM private_identity_source_bindings WHERE application_id=${v.id} AND application_revision=${v.revision} AND evidence_reference=${prior[0].evidence_reference} FOR SHARE`)).rows;if(current.length!==1)throw new TRPCError({code:'PRECONDITION_FAILED',message:'舊核實來源不屬本輪案件；不可循環自認證，須查原案與當輪來源'});return {state:'SOURCE_PROOF_CAPTURED' as const,evidenceReference:prior[0].evidence_reference};}
 const evidence=await provider.resolve(tx as Parameters<ShipmentPrivateSourceProofProvider['resolve']>[0],binding),claimant=identityInput.parse(evidence.claimant),purchaser=identityInput.parse(evidence.purchaser);
 for(const key of Object.keys(binding) as (keyof Pick<typeof binding,'caseId'|'purchaseReference'|'ownerId'|'paymentId'|'proofEventId'>)[])if(evidence[key]!==binding[key])throw new TRPCError({code:'PRECONDITION_FAILED',message:'可信來源原單不符'});
 if(evidence.termsVersion!==v.termsVersion||!evidence.evidenceReference||!Number.isFinite(Date.parse(evidence.verifiedAt))||Date.parse(evidence.verifiedAt)>Date.now()||!evidence.verifiedSubjectKey||[claimant,purchaser].some(i=>!requireRetainedPrivacyCrypto(crypto).matchesFingerprint(evidence.verifiedSubjectKey,i.country,i.identityNumber)))throw new TRPCError({code:'PRECONDITION_FAILED',message:'可信來源本人證據不符'});
 await appendTrustedVerificationClaimFact(tx,crypto,{ownerId:binding.ownerId,claimReference:v.claimReference,purchaseReference:binding.purchaseReference,termsVersion:evidence.termsVersion,evidenceReference:evidence.evidenceReference,claimant,purchaser});
 await tx.execute(sql`INSERT INTO private_identity_source_bindings(application_id,application_revision,owner_id,purchase_reference,payment_id,proof_event_id,evidence_reference,source_kind) VALUES(${v.id},${v.revision},${binding.ownerId},${binding.purchaseReference},${binding.paymentId},${binding.proofEventId},${evidence.evidenceReference},'SIGNED_HTTPS')`);
 if(binding.purchaseReference.startsWith('MALL-'))await tx.execute(sql`INSERT INTO private_mall_purchase_source_anchors(order_id,owner_id,payment_id,proof_event_id,application_id,application_revision,evidence_reference,subject_key,key_version) VALUES(${Number(binding.purchaseReference.slice(5))},${binding.ownerId},${binding.paymentId},${binding.proofEventId},${v.id},${v.revision},${evidence.evidenceReference},${evidence.verifiedSubjectKey},${retainedFingerprintVersion(crypto,evidence.verifiedSubjectKey)})`);
 await tx.execute(sql`INSERT INTO private_verification_audit(id,actor_id,owner_id,action,target_id,reason,occurred_at) VALUES(${randomUUID()},${actorId},${binding.ownerId},'AUTHENTICATED_SOURCE_CAPTURED',${v.id},'server-only authenticated source; not a document authenticity claim',${new Date().toISOString()}::timestamptz)`);
 return {state:'SOURCE_PROOF_CAPTURED' as const,evidenceReference:evidence.evidenceReference};
 });
}

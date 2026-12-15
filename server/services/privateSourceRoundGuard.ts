import {sql} from 'drizzle-orm';
import {privacyUnavailable} from './privateVerificationObjects';
import {lockPrivatePurchaseBinding} from './privateManualIdentity';
import type {PrivacyTransaction} from './privateVerification';
/** Current independent source must attest THIS submitted revision; old claim facts alone are insufficient. */
export async function lockCurrentPrivateSourceForReview(tx:PrivacyTransaction,applicationId:string){
 if(!tx.execute)privacyUnavailable('尚未提供原身分核實交易的整合服務');const {application:v,binding}=await lockPrivatePurchaseBinding({execute:tx.execute!},applicationId);
 // REJECT remains allowed without an attestation; approval calls the assertion below.
 return {v,binding};
}
export async function assertCurrentPrivateSourceForApproval(tx:PrivacyTransaction,applicationId:string,revision:number,actorId:number){
 if(!tx.execute)privacyUnavailable('尚未提供本次申請核實來源的交易整合服務');
 const routing=(await tx.execute!(sql`SELECT dto FROM private_verification_entities WHERE kind='APPLICATION' AND id=${applicationId}`)).rows[0];const dto=typeof routing?.dto==='string'?JSON.parse(routing.dto):routing?.dto as any;
 const annual=/^AGENT_SUBSCRIPTION_[1-9]\d*$/.test(String(dto?.purchaseReference));
 const rows=annual?(await tx.execute!(sql`SELECT b.evidence_reference FROM private_annual_identity_bindings b JOIN private_identity_manual_registry m ON m.application_id=b.application_id AND m.application_revision=b.application_revision JOIN private_annual_identity_facts f ON f.evidence_reference=b.evidence_reference AND f.registry_id=m.id WHERE b.application_id=${applicationId} AND b.application_revision=${revision} AND b.owner_id=${dto.ownerId} AND m.owner_id=b.owner_id AND m.round=${dto.round} AND m.actor_id<>b.owner_id AND f.external_identity_verified=false AND b.source_kind='COMPANY_MANUAL_ANNUAL' FOR SHARE OF b,m,f`)).rows:(await tx.execute!(sql`SELECT evidence_reference FROM private_identity_source_bindings WHERE application_id=${applicationId} AND application_revision=${revision} FOR SHARE`)).rows;
 if(rows.length!==1)privacyUnavailable('缺本輪獨立人工或經身分驗證的核實來源；不能重用舊案件作為本輪核實依據');
 if(!Number.isSafeInteger(actorId)||actorId<1)privacyUnavailable('核准人員身份未知');
 // A different administrator's registry entry is not evidence that THIS reviewer read the documents.
 // Current document IDs are immutable across reads; replacement uploads receive new IDs.
 const reads=(await tx.execute!(sql`SELECT DISTINCT a.target_id FROM private_verification_audit a JOIN private_verification_entities v ON v.kind='APPLICATION' AND v.id=${applicationId} WHERE v.revision=${revision} AND jsonb_array_length(v.dto->'documentIds')=3 AND a.actor_id=${actorId} AND a.owner_id=v.owner_id AND a.action='READ_DOCUMENT_CONFIRMED' AND a.target_id IN (SELECT jsonb_array_elements_text(v.dto->'documentIds'))`)).rows;
 if(reads.length!==3)privacyUnavailable('核准人員須先成功讀取本輪三張私有文件；他人的來源紀錄或僅取得讀取憑證，均不視為本人已讀取文件');
}

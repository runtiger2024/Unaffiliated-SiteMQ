import {requireRetainedPrivacyCrypto,retainedFingerprintVersion} from './privateVerificationContinuity';
import {verifyHistoricalIdentityContinuity,findAnnualIdentityMatches,type AnnualIdentityClaimRow} from './privateVerificationKeyMaintenance';
import type {PrivacyCrypto} from './privateVerificationObjects';
import { TRPCError } from '@trpc/server';
import { sql } from 'drizzle-orm';
import type { CampaignIdentity, CampaignIdentityProvider, CampaignOrder } from '../../shared/inviteCampaign';
import type { CampaignSqlExecutor } from './inviteCampaignStore';

export type CampaignPurchaseIdentity = CampaignIdentity & { priorSubjectPaidOrderCount: number; dedupSubjectKey?:string };
export interface TransactionalCampaignIdentityProvider extends CampaignIdentityProvider {
  annualMatchesOnTransaction?(identity:CampaignIdentity,year:number,rows:AnnualIdentityClaimRow[],tx:CampaignSqlExecutor,at:string):Promise<string[]>;
  verifyOnTransaction(ownerId:number,orderKey:string,at:string,tx:CampaignSqlExecutor,lockForCommit?:boolean):Promise<CampaignPurchaseIdentity>;
}
export interface CampaignPurchaseIdentityDependencies {
  getDatabase:()=>Promise<CampaignSqlExecutor|null>;
  /** Authoritative runtime readiness only; never infer this from a stored name/image. */
  assertConfigured:()=>Promise<void>;
  fingerprintVersion:()=>string|null;
  crypto?:PrivacyCrypto;
}
const decode=<T,>(v:unknown):T=>(typeof v==='string'?JSON.parse(v):v) as T;
function refuse():never { throw new TRPCError({code:'PRECONDITION_FAILED',message:'缺原購買本人一致、首購及可靠跨帳號身分核實證據'}); }
const time=(v:unknown)=>typeof v==='string'&&Number.isFinite(Date.parse(v))?Date.parse(v):NaN;
/** Claims already own the campaign lock. Do not FOR SHARE the original mall order here:
 * checkout/outbound lock that order BEFORE campaign, so that would invert lock order.
 * The immutable campaign facts prove payment/outbound in the original parent TX.
 * Private review rows are locked until the claim's original transaction commits. */
export function createCampaignPurchaseIdentityProvider(deps:CampaignPurchaseIdentityDependencies):TransactionalCampaignIdentityProvider {
 const verifyOnTransaction=async(ownerId:number,orderKey:string,at:string,tx:CampaignSqlExecutor,lockForCommit?:boolean):Promise<CampaignPurchaseIdentity>=>{
  await deps.assertConfigured();const version=deps.fingerprintVersion();
  if(!version||version==='UNKNOWN'||!/^MALL-[1-9]\d*$/.test(orderKey)||!Number.isSafeInteger(ownerId)||ownerId<1||!Number.isFinite(time(at)))refuse();
  const rows=(await tx.execute(sql`SELECT v.id,v.revision,v.dto,o.dto AS campaign_dto FROM private_verification_entities v JOIN invite_campaign_orders o ON o.order_key=${orderKey} AND o.owner_id=v.owner_id JOIN mall_orders m ON m.id=${Number(orderKey.slice(5))} AND m."userId"=v.owner_id WHERE v.kind='APPLICATION' AND v.owner_id=${ownerId} AND m."paymentStatus"='APPROVED' AND m.status NOT IN ('CANCELLED','RETURNED') ORDER BY (v.dto->>'round')::integer DESC,v.dto->>'createdAt' DESC,v.id DESC LIMIT 1 ${lockForCommit?sql`FOR SHARE OF v`:sql``}`)).rows;
  if(rows.length!==1)refuse();const r=rows[0],v=decode<Record<string,any>>(r.dto),o=decode<CampaignOrder>(r.campaign_dto),i=v.identity;
  if(v.id!==r.id||v.ownerId!==ownerId||v.revision!==r.revision||v.status!=='APPROVED'||v.purchaseReference!==orderKey||(!deps.crypto&&v.fingerprintVersion!==version)||!v.evidenceReference||!i||i.status!=='APPROVED'||i.ownerId!==ownerId||i.reviewId!==v.id||i.revision!==v.revision||!i.verifiedSubjectKey||i.purchaserSubjectKey!==i.verifiedSubjectKey||i.applicantSubjectKey!==i.verifiedSubjectKey||!Number.isSafeInteger(i.reviewedBy)||i.reviewedBy<1||!Array.isArray(i.documentIds)||i.documentIds.length!==3||new Set(i.documentIds).size!==3||!Number.isFinite(time(i.reviewedAt))||time(i.reviewedAt)>time(at)||!Number.isFinite(time(v.reviewedAt))||time(v.reviewedAt)>time(at)||[v.expiresAt,i.expiresAt].some(e=>e!==null&&e!==undefined&&(!Number.isFinite(time(e))||time(e)<=time(at)))||o.ownerId!==ownerId||o.orderKey!==orderKey||!o.paymentEventId||!o.paymentEvidenceReference||!o.outboundEventId||!o.outboundEvidenceReference||o.canceledAt||o.anomalyReason||!o.paidAt||!o.outboundAt||time(o.outboundAt)<time(o.paidAt)||time(o.outboundAt)>time(at))refuse();
  // Any earlier APPROVED BASE purchase by the same trusted subject defeats first purchase,
  // including another account. Pending/unpaid orders never become identity evidence.
  let aliases=[i.verifiedSubjectKey],dedupSubjectKey=i.verifiedSubjectKey;
   if(deps.crypto){const c=requireRetainedPrivacyCrypto(deps.crypto),p=JSON.parse(c.decrypt(v.privatePayload,`application:${v.ownerId}:${v.id}:${v.round}`).toString());verifyHistoricalIdentityContinuity({ownerId:v.ownerId,revision:v.revision,reviewId:v.id,status:'APPROVED',fingerprintVersion:v.fingerprintVersion,identity:i,bank:v.bank},{country:p.identity.country,identityNumber:p.identity.identityNumber,bankCode:p.bank.bankCode,accountNumber:p.bank.accountNumber},c);aliases=c.fingerprintCandidates(p.identity.country,p.identity.identityNumber);dedupSubjectKey=c.fingerprint(p.identity.country,p.identity.identityNumber);
    const versions=(await tx.execute(sql`SELECT subject_key,key_version FROM mall_campaign_purchase_anchors UNION ALL SELECT dto->'identity'->>'verifiedSubjectKey',dto->>'fingerprintVersion' FROM private_verification_entities WHERE kind='APPLICATION' AND dto->>'status'='APPROVED'`)).rows;for(const row of versions)if(retainedFingerprintVersion(c,String(row.subject_key))!==row.key_version)refuse();
   }
   const history=await tx.execute(sql`SELECT count(DISTINCT m.id)::integer AS count FROM mall_orders m JOIN mall_payments p ON p."orderId"=m.id WHERE m.id<>${Number(orderKey.slice(5))} AND p.purpose='BASE' AND p.status='APPROVED' AND p."reviewedAt"<${o.createdAt}::timestamptz AND m.status<>'CANCELLED' AND (EXISTS (SELECT 1 FROM mall_campaign_purchase_anchors a WHERE a.order_id=m.id AND a.subject_key=ANY(ARRAY[${sql.join(aliases.map(k=>sql`${k}`),sql`, `)}]::text[])) OR EXISTS (SELECT 1 FROM private_verification_entities h WHERE h.kind='APPLICATION' AND h.owner_id=m."userId" AND h.dto->>'purchaseReference'='MALL-'||m.id::text AND h.dto->>'status'='APPROVED' AND h.dto->'identity'->>'status'='APPROVED' AND h.dto->'identity'->>'verifiedSubjectKey'=ANY(ARRAY[${sql.join(aliases.map(k=>sql`${k}`),sql`, `)}]::text[]) AND h.dto->>'evidenceReference' IS NOT NULL))`);
  const prior=Number(history.rows[0]?.count);if(!Number.isSafeInteger(prior)||prior<0)refuse();
  return {ownerId,orderKey,subjectKey:i.verifiedSubjectKey,purchaserSubjectKey:i.verifiedSubjectKey,reliableAnnualDedup:true,proofReference:`${v.fingerprintVersion}_${v.id}_${v.revision}`,verifiedAt:i.reviewedAt,priorSubjectPaidOrderCount:prior,dedupSubjectKey};
 };
 const verify=async(owner:number,order:string,at:string)=>{const tx=await deps.getDatabase();if(!tx)refuse();return verifyOnTransaction(owner,order,at,tx);};
 return {verify,verifyOnTransaction,async annualMatchesOnTransaction(identity,year,claims,tx,at){if(!deps.crypto)return claims.filter(r=>r.ownerId===identity.ownerId||r.subjectKey===identity.subjectKey).map(r=>r.id);const current=await verifyOnTransaction(identity.ownerId,identity.orderKey,at,tx,true);if(current.subjectKey!==identity.subjectKey||current.proofReference!==identity.proofReference)refuse();const row=(await tx.execute(sql`SELECT dto FROM private_verification_entities WHERE kind='APPLICATION' AND owner_id=${identity.ownerId} AND dto->>'purchaseReference'=${identity.orderKey} ORDER BY (dto->>'round')::integer DESC,dto->>'createdAt' DESC,id DESC LIMIT 1 FOR SHARE`)).rows[0];if(!row)refuse();const v=decode<Record<string,any>>(row.dto),c=requireRetainedPrivacyCrypto(deps.crypto),p=JSON.parse(c.decrypt(v.privatePayload,`application:${v.ownerId}:${v.id}:${v.round}`).toString());return findAnnualIdentityMatches({year,currentOwnerId:identity.ownerId,verifiedReviewId:v.id,current:p.identity,currentSubjectKey:identity.subjectKey,rows:claims,scopeComplete:true},c).matchingClaimIds;},async assertStillValid(identity,at){const current=await verify(identity.ownerId,identity.orderKey,at);if(current.subjectKey!==identity.subjectKey||current.proofReference!==identity.proofReference)refuse();}};
}

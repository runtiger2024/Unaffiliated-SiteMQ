import {sql} from 'drizzle-orm';
import * as D from '../../shared/privateVerification';
import {privacyUnavailable,type PrivacyCrypto,type PrivateCipher} from './privateVerificationObjects';
import type {PrivateSourceTx} from './privateManualIdentity';
import type {TrustedVerificationClaims} from './privateVerification';
import {validateAnnualReservation} from './annualPoints';
const parse=<T,>(raw:unknown):T=>(typeof raw==='string'?JSON.parse(raw):raw) as T;
const stable=(raw:unknown):string=>{const sort=(v:any):any=>Array.isArray(v)?v.map(sort):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b)).map(([k,x])=>[k,sort(x)])):v;return JSON.stringify(sort(raw));};
const iso=(raw:unknown)=>{const d=raw instanceof Date?raw:new Date(String(raw));if(!Number.isFinite(d.getTime()))privacyUnavailable('年費期間時間無效');return d.toISOString();};
export const isAnnualPrivateReference=(reference:string)=>/^AGENT_SUBSCRIPTION_[1-9]\d*$/.test(reference);
export interface AnnualPrivateAuthority {claimReference:string;purchaseReference:string;termsVersion:string;annualPurchaseId:number;approvalEventId:number;submittedEventId:number;period:{startAt:string;endAt:string};}
/** Parent period -> purchase -> immutable events, before ANY private application lock.
 * active is required for new intake only; already accepted history is not deleted on expiry. */
export async function lockAnnualPrivateAuthority(tx:PrivateSourceTx,ownerId:number,reference?:string,active=true,at=new Date().toISOString(),expectedCloudName?:string):Promise<AnnualPrivateAuthority>{
 D.privacyInt.min(1).parse(ownerId);if(!Number.isFinite(Date.parse(at)))privacyUnavailable('年費核對時間無效');
 if(reference!==undefined&&!isAnnualPrivateReference(reference))privacyUnavailable('年費來源識別無效');
 const id=reference===undefined?null:Number(reference.slice('AGENT_SUBSCRIPTION_'.length));if(id!==null&&(!Number.isSafeInteger(id)||id<1))privacyUnavailable('年費來源識別無效');
 const periods=(await tx.execute(sql`SELECT purchase_id,user_id,start_at,end_at FROM agent_subscription_periods WHERE user_id=${ownerId} AND (${id}::integer IS NULL OR purchase_id=${id}) AND (${!active} OR (start_at<=${at}::timestamptz AND end_at>${at}::timestamptz)) ORDER BY start_at DESC,purchase_id DESC FOR UPDATE`)).rows;
 if(!periods.length)privacyUnavailable('STAR_BOSS_ACTIVE_ANNUAL_PERIOD_REQUIRED');
 // At a boundary choose the unique currently effective period; overlapping periods are invalid evidence.
 if(active&&periods.length!==1)privacyUnavailable('STAR_BOSS_ANNUAL_PERIOD_AMBIGUOUS');
 const period=periods[0],purchaseId=Number(period.purchase_id);
 const row=(await tx.execute(sql`SELECT id,user_id,revision,status,snapshot,dto FROM agent_subscription_purchases WHERE id=${purchaseId} FOR UPDATE`)).rows[0];
 if(!row)privacyUnavailable('年費核定購買不存在');const p=parse<any>(row.dto),snapshot=parse<any>(row.snapshot),startAt=iso(period.start_at),endAt=iso(period.end_at);
 if(Number(row.user_id)!==ownerId||Number(period.user_id)!==ownerId||p.id!==purchaseId||p.userId!==ownerId||row.status!=='APPROVED'||p.status!=='APPROVED'||p.revision!==Number(row.revision)||p.revision<2||snapshot?.planCode!=='YEARLY'||snapshot.months!==12||snapshot.moneyCents!==360000||snapshot.currency!=='TWD'||stable(p.snapshot)!==stable(snapshot)||p.period?.purchaseId!==purchaseId||p.period.startAt!==startAt||p.period.endAt!==endAt||Date.parse(startAt)>=Date.parse(endAt)||!Number.isSafeInteger(p.proofEventId)||p.proofEventId<1)privacyUnavailable('年費購買／核准期間快照不一致');
 const termsVersion=String(snapshot.termsVersion??'');if(!termsVersion.trim()||termsVersion.length>80)privacyUnavailable('缺原年費實際條款版本');
 const approvals=(await tx.execute(sql`SELECT id,purchase_id,user_id,actor_id,actor_role,event_kind,purchase_revision,detail,created_at FROM agent_subscription_events WHERE purchase_id=${purchaseId} AND user_id=${ownerId} AND event_kind='APPROVED' ORDER BY id FOR SHARE`)).rows;
 if(approvals.length!==1)privacyUnavailable('缺唯一年費核准不可變事件');const approval=approvals[0],detail=parse<any>(approval.detail),method=p.payment?.method??'BANK_TRANSFER';
 if(approval.actor_role!=='ADMIN'||Number(approval.actor_id)===ownerId||Number(approval.actor_id)<1||Number(approval.purchase_revision)!==p.revision-1||detail.expectedRevision!==p.revision-1||detail.proofEventId!==p.proofEventId||stable(detail.priceSnapshot)!==stable(snapshot)||stable(detail.period)!==stable(p.period)||detail.paymentMethod!==method||iso(approval.created_at)!==p.reviewedAt)privacyUnavailable('年費核准事件／本人／revision不一致');
 const submitted=(await tx.execute(sql`SELECT id,purchase_id,user_id,actor_id,actor_role,event_kind,purchase_revision,detail,created_at FROM agent_subscription_events WHERE id=${p.proofEventId} AND purchase_id=${purchaseId} AND user_id=${ownerId} FOR SHARE`)).rows[0],proof=parse<any>(submitted?.detail);
 if(!submitted||submitted.event_kind!=='SUBMITTED'||Number(submitted.actor_id)!==ownerId||submitted.actor_role!=='MEMBER'||Number(submitted.purchase_revision)!==p.revision-2||stable(proof?.priceSnapshot)!==stable(snapshot)||iso(submitted.created_at)!==p.submittedAt)privacyUnavailable('缺原年費當輪SUBMITTED事件');
 if(method==='BANK_TRANSFER'){
  let url:URL;try{url=new URL(proof?.proofRef?.url);}catch{return privacyUnavailable('年費真轉帳憑證缺失');}
  const cloud=(await tx.execute(sql`SELECT value FROM system_settings WHERE "settingKey"='cloudinary_cloud_name' FOR SHARE`)).rows[0]?.value;let cloudName=cloud??expectedCloudName;try{cloudName=typeof cloud==='string'&&cloud.startsWith('"')?JSON.parse(cloud):cloud??expectedCloudName;}catch{}
  if(proof.proofRef.kind!=='PAYMENT_IMAGE'||expectedCloudName!==undefined&&cloudName!==expectedCloudName||typeof cloudName!=='string'||!cloudName||url.protocol!=='https:'||url.hostname!=='res.cloudinary.com'||url.port||url.username||url.password||url.pathname.split('/')[1]!==cloudName||url.pathname.split('/')[2]!=='image'||url.pathname.split('/')[3]!=='upload'||!url.pathname.split('/').slice(4).join('/')||detail.receivedMoneyCents!==snapshot.moneyCents||typeof detail.bankReference!=='string'||detail.bankReference.trim().length<6)privacyUnavailable('年費全額核款／系統真憑證事件不符');
 }else if(method==='POINTS'){
  if(p.payment?.status!=='CONSUMED'||p.payment.points!==3600||proof.paymentMethod!=='POINTS'||!proof.reservation||detail.receivedMoneyCents!==null||detail.bankReference!==null)privacyUnavailable('年費續期積分消耗證據不符');
  validateAnnualReservation(proof.reservation,purchaseId,ownerId,3600);
 }else privacyUnavailable('年費付款來源未知');
 const purchaseReference=`AGENT_SUBSCRIPTION_${purchaseId}`;
 return {claimReference:purchaseReference,purchaseReference,termsVersion,annualPurchaseId:purchaseId,approvalEventId:Number(approval.id),submittedEventId:Number(submitted.id),period:{startAt,endAt}};
}
export async function assertAnnualPrivateIntake(tx:PrivateSourceTx,ownerId:number,input:{claimReference:string;purchaseReference:string;termsVersion:string},at?:string,expectedCloudName?:string){const bound=await lockAnnualPrivateAuthority(tx,ownerId,input.purchaseReference,true,at,expectedCloudName);if(input.claimReference!==bound.claimReference||input.termsVersion!==bound.termsVersion)privacyUnavailable('年費申請識別與原條款已變更；請重新取得本人context');return bound;}
export function createAnnualPrivateClaims(crypto:PrivacyCrypto,expectedCloudName?:string):TrustedVerificationClaims{
 return {async resolve(input,tx){if(!tx?.execute)privacyUnavailable('年費身份需同TX來源接線');const bound=await lockAnnualPrivateAuthority({execute:tx!.execute!},input.ownerId,input.purchaseReference,false,undefined,expectedCloudName);if(bound.claimReference!==input.claimReference)privacyUnavailable('年費本人claim不符');
 const rows=(await tx!.execute!(sql`SELECT f.terms_version,f.evidence_reference,f.encrypted_payload,f.external_identity_verified FROM private_annual_identity_facts f JOIN private_verification_entities v ON v.kind='APPLICATION' AND v.id=f.application_id AND v.revision=f.application_revision JOIN private_annual_identity_bindings b ON b.application_id=f.application_id AND b.application_revision=f.application_revision AND b.evidence_reference=f.evidence_reference WHERE f.owner_id=${input.ownerId} AND f.claim_reference=${input.claimReference} AND f.purchase_reference=${input.purchaseReference} AND v.dto->>'status'='SUBMITTED' AND b.annualpurchase_id=${bound.annualPurchaseId} AND b.approval_event_id=${bound.approvalEventId} AND b.submitted_event_id=${bound.submittedEventId} FOR SHARE OF f,b`)).rows;
 if(rows.length!==1||rows[0].external_identity_verified!==false||rows[0].terms_version!==bound.termsVersion)privacyUnavailable('缺當輪公司人工年費核實事實');const row=rows[0],facts=JSON.parse(crypto.decrypt(parse<PrivateCipher>(row.encrypted_payload),`annual-claims:${input.ownerId}:${input.claimReference}:${input.purchaseReference}`).toString());return {...input,termsVersion:bound.termsVersion,evidenceReference:D.privacyId.parse(row.evidence_reference),claimant:D.identityInput.parse(facts.claimant),purchaser:D.identityInput.parse(facts.purchaser)};
 }};
}

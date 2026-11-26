import { z } from 'zod';
import type { RewardActor, WithdrawalSafetySnapshot } from './agentRewards';
export const campaignInt = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
export const campaignKey = z.string().min(1).max(160).regex(/^[A-Za-z0-9_-]+$/);
export const campaignOperationKey = z.string().min(8).max(128).regex(/^[A-Za-z0-9_-]+$/);
const words = ['免單','砍價','集讚','分銷','下線','拉人頭'];
export const campaignCopy = z.string().trim().min(1).max(4000).refine(v => !words.some(w => v.includes(w)), '活動文案含不適用詞語');
export const campaignConfigSchema = z.object({
  id: campaignKey, revision: campaignInt, name: campaignCopy, status: z.enum(['DRAFT','OPEN','CLOSED']),
  startsAt: z.string().datetime().nullable(), endsAt: z.string().datetime().nullable(),
  outboundDeadline: z.string().datetime().nullable(), claimDeadline: z.string().datetime().nullable(),
  skuIds: z.array(campaignInt.min(1)).min(1).max(100).refine(v => new Set(v).size === v.length),
  priceMoneyCents: campaignInt.min(1), costMoneyCents: campaignInt, feeMoneyCents: campaignInt,
  creditMoneyCents: campaignInt.min(1), reserveMoneyCents: campaignInt,
  inviteTarget: z.literal(3), quotaTotal: campaignInt.min(1), quotaDaily: campaignInt.min(1).nullable(),
  termsVersion: campaignKey, termsText: campaignCopy,
}).strict().superRefine((c, ctx) => {
  if (c.feeMoneyCents >= c.priceMoneyCents) ctx.addIssue({ code: 'custom', message: '手續費須低於活動商品價格' });
  if (c.status === 'OPEN' && [c.startsAt,c.endsAt,c.outboundDeadline,c.claimDeadline,c.quotaDaily].some(v => v === null)) ctx.addIssue({code:'custom',message:'開放前須明確配置期間、每日配額、出庫及申請期限'});
  if (c.startsAt && c.endsAt && Date.parse(c.startsAt) >= Date.parse(c.endsAt)) ctx.addIssue({code:'custom',message:'期間無效'});
  if (c.endsAt && c.outboundDeadline && Date.parse(c.outboundDeadline) < Date.parse(c.endsAt)) ctx.addIssue({code:'custom',message:'出庫期限不能早於購買結束'});
  if (c.outboundDeadline && c.claimDeadline && Date.parse(c.claimDeadline) < Date.parse(c.outboundDeadline)) ctx.addIssue({code:'custom',message:'申請期限不能早於出庫期限'});
});
export type CampaignConfig = z.infer<typeof campaignConfigSchema>;
export const defaultCampaignConfig = (id: string, skuIds: number[]): CampaignConfig => ({ id, revision:0, name:'邀請有禮',status:'DRAFT',startsAt:null,endsAt:null,outboundDeadline:null,claimDeadline:null,skuIds,priceMoneyCents:60000,costMoneyCents:20000,feeMoneyCents:1500,creditMoneyCents:70000,reserveMoneyCents:19500,inviteTarget:3,quotaTotal:5000,quotaDaily:null,termsVersion:'draft-1',termsText:'每期跨規格及配送方式限購一件。商品發往海外中轉倉，後續集運另計；邀請三位首購新客且經核款、海外出庫與風險覆核後，可申請一次回饋。現金與購物金互斥，同占臺北自然年名額；須可靠的本人年度唯一驗證。購物金不可提領，現金須本人帳戶及人工批次處理，結果未知不會自動重付。' });
export type CampaignActor = RewardActor;
export interface CampaignStage { schemaVersion:number; enabled:boolean; commerceIntegrated:boolean; financialApproved:boolean }
export interface CampaignRelation { inviteeId:number; inviterId:number; campaignId:string; code:string; boundAt:string }
export interface CampaignCode { code:string; ownerId:number; campaignId:string }
export interface CampaignOrder {
  orderKey:string; campaignId:string; ownerId:number; skuId:number; quantity:1; deliveryMode:'WAREHOUSE'|'DIRECT_TW';
  createdAt:string; day:string; configSnapshot:CampaignConfig; historicProof:{ reference:string; priorPaidOrderCount:number };
  inviterId:number|null; paymentEventId:string|null; paidMoneyCents:number|null; paidAt:string|null; paymentEvidenceReference:string|null; outboundEventId:string|null; outboundEvidenceReference:string|null;
  outboundAt:string|null; canceledAt:string|null; anomalyReason:string|null;
  risk:{ status:'CLEAR'|'PENDING'|'APPROVED'|'REJECTED'; reasons:string[]; reviewedBy:number|null; reviewReason:string|null; revision:number };
  signals:{ addressHash:string|null; sharedWarehouse:boolean; ipHash:string|null; deviceHash:string|null; paymentHash:string|null; subjectHash:string|null };
}
export interface CampaignFact { eventId:string; orderKey:string; occurredAt:string; evidenceReference:string; kind:'PAID'|'OUTBOUND'|'CANCELLED'|'ANOMALY'; paidMoneyCents?:number; reason?:string }
export interface CampaignIdentity { ownerId:number; orderKey:string; subjectKey:string; purchaserSubjectKey:string; reliableAnnualDedup:true; proofReference:string; verifiedAt:string }
export interface CampaignIdentityProvider { verify(ownerId:number,orderKey:string,at:string):Promise<CampaignIdentity>; assertStillValid(identity:CampaignIdentity,at:string):Promise<void> }
export type CampaignClaimStatus = 'REVIEWING'|'APPROVED'|'RETURNED'|'EXPORTED'|'UNKNOWN'|'PAID'|'CREDIT_ISSUED'|'HOLD';
export interface CampaignClaim {
  id:string; ownerId:number; campaignId:string; orderKey:string; year:number; kind:'CASH'|'CREDIT'; status:CampaignClaimStatus;
  revision:number; grossMoneyCents:number; feeMoneyCents:number; netMoneyCents:number; createdAt:string;
  identity:CampaignIdentity; safety:WithdrawalSafetySnapshot|null; batchId:string|null; bankReference:string|null; reason:string|null;
}
export type CampaignClaimDTO = Omit<CampaignClaim,'identity'|'safety'|'ownerId'|'orderKey'> & { bankAccountMask:string|null };
export interface CampaignLedger { id:string; campaignId:string; ownerId:number; reference:string; kind:'RESERVE'|'RESERVE_RELEASE'|'LIABILITY_CASH'|'CASH_PAID'|'CREDIT_ISSUED'|'CREDIT_CONSUMED'|'CREDIT_RETURNED'; moneyCents:number; at:string }
export interface CampaignReceipt { actorId:number; actorRole:'MEMBER'|'ADMIN'; kind:string; key:string; hash:string; result:unknown }
export interface CampaignBatch { id:string; claimIds:string[]; createdAt:string; csv:string; executableBankFile:false }
export interface CampaignState { configs:CampaignConfig[]; orders:CampaignOrder[]; relations:CampaignRelation[]; codes:CampaignCode[]; claims:CampaignClaim[]; ledger:CampaignLedger[]; receipts:CampaignReceipt[]; batches:CampaignBatch[]; bankRefs:Array<{reference:string;claimId:string}>; consumptions:Array<{orderKey:string;ownerId:number;moneyCents:number}> }
export interface CampaignProgressDTO {
  state:'READY'|'UNAVAILABLE'; campaignId:string; count:number|null; target:3; inviteCode:string|null;
  rows:Array<{customerKey:string; customerMask:string; state:string; counted:boolean; reason:string}>|null;
  ownOrder:{paidMoneyCents:number|null;state:string}|null; claims:CampaignClaimDTO[]|null;
  creditBalanceMoneyCents:number|null; canClaimCash:boolean; canClaimCredit:boolean; blockers:string[];
}
export interface CampaignCatalogDTO { state:'READY'|'UNAVAILABLE'; rows:Array<Omit<CampaignConfig,'costMoneyCents'|'reserveMoneyCents'> & { remainingTotal:number; remainingDaily:number|null; purchasable:boolean }>; message:string }
export const campaignIdInput = z.object({campaignId:campaignKey}).strict();
export const campaignSaveInput = z.object({operationKey:campaignOperationKey,expectedRevision:campaignInt,config:campaignConfigSchema}).strict();
export const campaignBindInput = z.object({operationKey:campaignOperationKey,campaignId:campaignKey,code:campaignKey}).strict();
export const campaignClaimInput = z.object({operationKey:campaignOperationKey,campaignId:campaignKey,kind:z.enum(['CASH','CREDIT']),termsVersion:campaignKey,accepted:z.literal(true)}).strict();
export const campaignEventInput = z.object({operationKey:campaignOperationKey,eventId:campaignKey}).strict();
export const campaignRiskInput = z.object({operationKey:campaignOperationKey,orderKey:campaignKey,expectedRevision:campaignInt,decision:z.enum(['APPROVE','REJECT']),reason:z.string().trim().min(1).max(500)}).strict();
export const campaignReviewInput = z.object({operationKey:campaignOperationKey,claimId:campaignKey,expectedRevision:campaignInt,decision:z.enum(['APPROVE','RETURN']),reason:z.string().trim().min(1).max(500)}).strict();
export const campaignBatchInput = z.object({operationKey:campaignOperationKey,claimIds:z.array(campaignKey).min(1).max(100).refine(v=>new Set(v).size===v.length)}).strict();
export const campaignResultInput = z.object({operationKey:campaignOperationKey,claimId:campaignKey,expectedRevision:campaignInt,artifactId:campaignKey}).strict();
export const campaignReceiptInput = z.object({operationKey:campaignOperationKey,kind:z.enum(['CONFIG','BIND','CLAIM','EVENT','RISK','REVIEW','BATCH','RESULT','CONSUME'])}).strict();
export const campaignConsumeInput = z.object({operationKey:campaignOperationKey,orderKey:campaignKey,moneyCents:campaignInt.min(1)}).strict();
export type CampaignWriteReceipt<T> = {state:'CONFIRMED';operationKey:string;result:T};
export const campaignClaimDTO = (c:CampaignClaim):CampaignClaimDTO => { const {identity: _i,safety,ownerId:_o,orderKey:_k,...safe}=c; return {...safe,bankAccountMask:safety?.bank.bankAccountMask??null}; };
export const campaignMoney = (n:number) => `NT$${(n / 100).toLocaleString('zh-TW',{minimumFractionDigits:n%100?2:0,maximumFractionDigits:2})}`;
export const taipeiCampaignDay = (at:string) => new Date(Date.parse(at)+28800000).toISOString().slice(0,10);
export const taipeiCampaignYear = (at:string) => Number(taipeiCampaignDay(at).slice(0,4));

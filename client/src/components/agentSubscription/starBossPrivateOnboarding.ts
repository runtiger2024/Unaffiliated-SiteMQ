import {z} from 'zod';
import type {StarBossOnboardingContextDTO} from '@shared/privateVerification';
export {createStarBossVerificationInput} from '@shared/privateVerificationConsent';
const timestamp=z.string().datetime({offset:true}),positive=z.number().int().min(1).max(Number.MAX_SAFE_INTEGER);
const notice=z.object({state:z.enum(['CANDIDATE','APPROVED']),version:z.string().regex(/^[A-Za-z0-9_-]{1,160}$/),noticeDigest:z.string().regex(/^[a-f0-9]{64}$/),controllerName:z.string().trim().min(1).max(160),contact:z.string().trim().min(1).max(200),effectiveAt:timestamp,draftHours:z.number().int().min(1).max(24),submittedDays:z.number().int().min(1).max(90),reviewedDays:z.number().int().min(1).max(90),maximumReviewValidityDays:z.number().int().min(1).max(366),paragraphs:z.array(z.string().trim().min(1).max(10000)).min(1)}).strict();
const context=z.object({state:z.enum(['READY','UNAVAILABLE']),checkedAt:timestamp,canCreate:z.boolean(),externalIdentityVerified:z.literal(false),blockers:z.array(z.string().trim().min(1).max(200)),binding:z.object({claimReference:z.string(),purchaseReference:z.string(),termsVersion:z.string().trim().min(1).max(80),annualPurchaseId:positive,approvalEventId:positive,submittedEventId:positive,period:z.object({startAt:timestamp,endAt:timestamp}).strict()}).strict().nullable(),documentPolicy:notice}).strict().superRefine((c,ctx)=>{
 const b=c.binding;
 if(b&&(b.claimReference!==`AGENT_SUBSCRIPTION_${b.annualPurchaseId}`||b.purchaseReference!==b.claimReference||b.approvalEventId===b.submittedEventId||Date.parse(b.period.startAt)>Date.parse(c.checkedAt)||Date.parse(c.checkedAt)>=Date.parse(b.period.endAt)))ctx.addIssue({code:'custom',message:'年費依據或有效期間待確認'});
 if(c.state==='READY'?(c.canCreate!==true||!b||c.blockers.length!==0||c.documentPolicy.state!=='APPROVED'||Date.parse(c.documentPolicy.effectiveAt)>Date.parse(c.checkedAt)):c.canCreate!==false)ctx.addIssue({code:'custom',message:'收件條件尚未確認'});
});
/** Query is a server observation, not a token; creation revalidates the annual source in the server transaction. */
export function validStarBossOnboardingContext(value:unknown):StarBossOnboardingContextDTO|null{const result=context.safeParse(value);return result.success?result.data:null;}
export function starBossContextBinding(c:StarBossOnboardingContextDTO|null|undefined){return c?JSON.stringify({state:c.state,canCreate:c.canCreate,binding:c.binding,policy:c.documentPolicy}):'';}

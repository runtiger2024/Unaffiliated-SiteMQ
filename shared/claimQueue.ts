import { z } from 'zod';
import { claimRequestIdSchema, revisionSchema } from './packageSupplement';
export const claimStages = { unclaimed: 'UNCLAIMED', pending_info: 'PENDING_INFO', pending_review: 'PENDING_REVIEW' } as const;
export const claimQueueInput = z.object({ page: z.number().int().min(1).default(1), limit: z.number().int().min(1).max(100).default(30), stage: z.enum(['unclaimed','pending_info','pending_review','notification_failed','notification_unnotified']).optional(), search: z.string().trim().max(256).optional(), warehouseId: z.number().int().positive().optional() }).strict();
export type ClaimQueueInput = z.infer<typeof claimQueueInput>;
export const assignClaimInput = z.object({ packageId:z.number().int().positive(), userId:z.number().int().positive(), warehouseId:z.number().int().positive().optional(), reason:z.string().trim().min(1).max(500), requestId:claimRequestIdSchema, expectedRevision:revisionSchema }).strict();
export const reviewClaimInput = z.object({ packageId:z.number().int().positive(), billingCategory:z.string().trim().min(1).max(64).optional(), action:z.enum(['approve','reject']), rejectReason:z.string().trim().max(500).optional(), requestId:claimRequestIdSchema, expectedRevision:revisionSchema }).strict().superRefine((v,c)=>{if(v.action==='approve'&&!v.billingCategory)c.addIssue({code:'custom',path:['billingCategory'],message:'請選擇正式計價類別'});if(v.action==='reject'&&!v.rejectReason)c.addIssue({code:'custom',path:['rejectReason'],message:'請填寫會員可見的補件原因'});});
export function maskClaimTracking(value:string) { return value.length<=4 ? '*'.repeat(value.length) : '*'.repeat(Math.min(value.length-4,12))+value.slice(-4); }
export const claimActions = ['CLAIM_REQUESTED','CLAIM_INFO_SUBMITTED','ASSIGN_PACKAGE_USER','APPROVE_CLAIM_REVIEW','REJECT_CLAIM_REVIEW'] as const;
export const claimNotificationActions = ['ASSIGN_PACKAGE_USER','APPROVE_CLAIM_REVIEW','REJECT_CLAIM_REVIEW'] as const;
export type ClaimNotificationState = 'accepted'|'failed'|'disabled'|'unbound'|'unknown';
/** accepted means provider accepted, never delivery/read. Missing exact logs remain unknown. */
export interface ClaimNotificationDTO { activityId:number; userId:number; state:ClaimNotificationState; logId:number|null; attemptedAt:Date|null }
export interface ClaimQueueRowDTO {
 id:number; trackingNumber:string; trackingMasked:true; productName:string; quantity:number; status:string; userId:number;
 memberNo:string|null; userName:string|null; warehouseId:number|null; warehouseName:string|null;
 productImages:string[]|null; warehouseImages:string[]|null; claimInfoRevision:number;
 claimRequestedAt:Date|null; claimInfoSubmittedAt:Date|null; claimInfoReviewedAt:Date|null;
 claimReviewStatus:string|null; claimPublicRejectReason:string|null; createdAt:Date; waitingSince:Date|null;
 notifications:ClaimNotificationDTO[];
}
export interface ClaimQueuePageDTO { data:ClaimQueueRowDTO[]; total:number; page:number; limit:number; hasMore:boolean; counts:Record<keyof typeof claimStages,number>; notificationCounts:{notification_failed:number;notification_unnotified:number}; slaConfigured:false }
export interface ClaimMutationResultDTO { success:true; packageId:number; revision:number; status:string; committedAt:string; replayed:boolean; activityId:number; notification:{state:ClaimNotificationState;activityId?:number} }

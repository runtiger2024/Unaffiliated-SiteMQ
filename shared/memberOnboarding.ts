import { z } from 'zod';
export const ONBOARDING_REVISION='v402-1';
export const onboardingStatuses=['not_started','in_progress','paused','skipped','completed'] as const;
export const onboardingUpdateInput=z.object({expectedRevision:z.number().int().min(0).max(2147483646),status:z.enum(onboardingStatuses).optional(),doneMask:z.number().int().min(0).max(15).optional(),deferredMask:z.union([z.literal(0),z.literal(4)]).optional()}).strict();
export interface MemberOnboardingDTO {tutorialRevision:string;status:typeof onboardingStatuses[number];doneMask:number;deferredMask:number;firstPrealertRecordedAt:string|null;revision:number;eligible:boolean}
export function validateOnboardingState(value:{status:string;doneMask:number;deferredMask:number;firstPrealertRecordedAt:Date|null}){if((value.doneMask&value.deferredMask)!==0 || value.status==='completed'&&(value.doneMask|value.deferredMask)!==15 || (value.doneMask&4)!==0&&!value.firstPrealertRecordedAt)throw new Error('請先完成預報，或明確選擇暫緩預報步驟');}

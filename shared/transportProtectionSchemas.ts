import {z} from 'zod';
export const transportProtectionConfigSchema=z.object({
 version:z.literal(1),serviceItemId:z.number().int().positive().max(Number.MAX_SAFE_INTEGER),rateBps:z.number().int().min(0).max(10000),
 basis:z.literal('BASIC_FREIGHT'),rounding:z.literal('TWD_HALF_UP'),termsVersion:z.string().trim().min(1).max(64),termsText:z.string().trim().min(1).max(4000),
}).strict();
export const transportProtectionSelectionSchema=z.object({kind:z.literal('TRANSPORT_PROTECTION_V1'),config:transportProtectionConfigSchema}).strict();
export const transportProtectionSnapshotSchema=z.object({...transportProtectionSelectionSchema.shape,name:z.string().trim().min(1).max(128),baseMoneyCents:z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),feeMoneyCents:z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)}).strict();

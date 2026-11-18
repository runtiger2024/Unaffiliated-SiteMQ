import {z} from 'zod';
import {operationKeySchema,revisionSchema} from './packageSupplement';
const id=z.number().int().positive(),reason=z.string().trim().min(1).max(1000);
export const warehouseExceptionCreateInput=z.object({packageId:id.optional(),trackingNumber:z.string().trim().min(1).max(128).optional(),category:z.enum(['WRONG_WAREHOUSE','LABEL_MISMATCH','DAMAGED','MISSING','OTHER']),reason,observedWarehouseId:id.nullable().optional(),requestId:operationKeySchema}).strict().refine(v=>v.packageId!==undefined||!!v.trackingNumber,{message:'請提供已確認的包裹或實物物流編號'});
export const warehouseExceptionListInput=z.object({page:z.number().int().min(1).default(1),limit:z.number().int().min(1).max(100).default(30),status:z.enum(['OPEN','IN_PROGRESS','RESOLVED']).optional(),responsibleWarehouseId:id.optional(),unassigned:z.boolean().optional(),search:z.string().trim().max(256).optional(),packageId:id.optional(),sort:z.enum(['updated_desc','created_asc']).default('updated_desc')}).strict();
export const warehouseExceptionAppendInput=z.object({id,expectedRevision:revisionSchema,requestId:operationKeySchema,type:z.enum(['COMMENT','EVIDENCE','HANDOFF','ACCEPT','RESOLVE']),reason,details:z.string().trim().max(2000).optional(),responsibleWarehouseId:id.optional(),assigneeId:id.optional(),evidencePackagePhotoIndexes:z.array(z.number().int().min(0)).max(5).optional(),resolutionCode:z.enum(['CONFIRMED_ORIGINAL_WAREHOUSE','DATA_RECONFIRMED','LEGACY_ASSIGNMENT_CONFIRMED']).optional(),confirmedWarehouseId:id.optional()}).strict().superRefine((v,c)=>{
 if(v.type==='HANDOFF'&&(!v.responsibleWarehouseId||!v.assigneeId))c.addIssue({code:'custom',message:'交接須指定責任倉與既有可承接人員'});
 if(v.type==='EVIDENCE'&&!v.evidencePackagePhotoIndexes?.length)c.addIssue({code:'custom',message:'請選擇此案既有包裹倉庫照片'});
 if(v.type==='RESOLVE'&&(!v.resolutionCode||!v.confirmedWarehouseId))c.addIssue({code:'custom',message:'結案須填寫核對結論與實際確認倉'});
 if(v.type!=='HANDOFF'&&(v.responsibleWarehouseId!==undefined||v.assigneeId!==undefined))c.addIssue({code:'custom',message:'只有交接可變更案件責任'});
 if(v.type!=='RESOLVE'&&(v.resolutionCode!==undefined||v.confirmedWarehouseId!==undefined))c.addIssue({code:'custom',message:'結案核對欄位只適用結案'});
 if(v.type!=='EVIDENCE'&&v.evidencePackagePhotoIndexes!==undefined)c.addIssue({code:'custom',message:'照片引用只適用追加證據'});
});
export const publicReasonCodes=['CUSTOMS_RANDOM_INSPECTION','LOGISTICS_REARRANGEMENT','CUSTOMER_REQUEST_CANCEL','REVIEW_RETURNED'] as const;
// Internal cases never become public reasons, shipment state, owner changes, or warehouse transfers.
export type WarehouseExceptionCreateInput=z.infer<typeof warehouseExceptionCreateInput>;
export type WarehouseExceptionAppendInput=z.infer<typeof warehouseExceptionAppendInput>;

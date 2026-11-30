import { z } from 'zod';
export const operationKeySchema = z.string().regex(/^[A-Za-z0-9_-]{8,128}$/, '請更新應用程式後重新操作');
export const claimRequestIdSchema = z.string().regex(/^[A-Za-z0-9_-]{8,64}$/, '請更新應用程式後重新操作');
export const revisionSchema = z.number().int().min(0).max(2147483646);
export const offsetIsoSchema = z.string().datetime({ offset: true });
export function escapeLiteralLike(value: string) { return value.replace(/[\\%_]/g, '\\$&'); }
export function validCalendarDate(value: string) { if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false; const d=new Date(value+'T00:00:00Z'); return Number.isFinite(d.getTime()) && d.toISOString().slice(0,10)===value; }
export const packageSearchFields = {
  search: z.string().trim().max(256).optional(),
  dateFrom: z.string().refine(validCalendarDate,'起日格式無效').optional(),
  dateTo: z.string().refine(validCalendarDate,'迄日格式無效').optional(),
};
export function assertDateRange(v:{dateFrom?:string;dateTo?:string}) { return !v.dateFrom || !v.dateTo || v.dateFrom<=v.dateTo; }
export function packageSupplementRules(pkg:{status:string;shipmentId?:number|null;sourceOrderId?:number|null;sourceOrderItemId?:number|null}) {
  const source=pkg.sourceOrderId!=null || pkg.sourceOrderItemId!=null;
  const evidence = source || ['RECEIVED','ARRIVED','PENDING_INFO','PENDING_REVIEW'].includes(pkg.status);
  return { canEdit: pkg.shipmentId == null && ['PENDING','RECEIVED','ARRIVED','PENDING_INFO','PENDING_REVIEW'].includes(pkg.status), canSubmitClaim:pkg.shipmentId == null && !source && pkg.status==='PENDING_INFO', photosRequired:['RECEIVED','ARRIVED'].includes(pkg.status), photoOrLinkRequired:['PENDING_INFO','PENDING_REVIEW'].includes(pkg.status), allowedFields:evidence ? ['productUrl','productImages'] : ['trackingNumber','productName','productUrl','quantity','modelNumber','spec','productImages','note'] };
}
export const CUSTOMER_PACKAGE_KEYS = ['id','userId','trackingNumber','productName','quantity','productUrl','modelNumber','spec','productImages','warehouseImages','warehouseThumbnails','status','totalCalculatedFee','billingCategory','claimReviewStatus','shipmentId','warehouseId','sourceOrderId','sourceOrderItemId','createdAt','updatedAt','claimInfoRevision','claimRequestedAt','claimInfoSubmittedAt','claimInfoReviewedAt','claimPublicRejectReason'] as const;
export function customerPackage<T extends Record<string,any>>(pkg:T): Pick<T,Extract<typeof CUSTOMER_PACKAGE_KEYS[number],keyof T>> & {arrivedBoxesJson:Record<string,unknown>[]|null} {
  const selected=Object.fromEntries(CUSTOMER_PACKAGE_KEYS.filter(k=>k in pkg).map(k=>[k,pkg[k]]));
  const boxes=Array.isArray(pkg.arrivedBoxesJson)?pkg.arrivedBoxesJson.map((b:any)=>Object.fromEntries(['boxNumber','length','width','height','weight','cbm','type'].filter(k=>k in b).map(k=>[k,b[k]]))):null;
  return {...selected,arrivedBoxesJson:boxes} as any;
}

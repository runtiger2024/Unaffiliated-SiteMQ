import { z } from "zod";
const id = z.number().int().positive().max(2147483647);
const cents = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
export const warehouseOperationKey = z.string().regex(/^[A-Za-z0-9_-]{16,128}$/);
export const INSPECTION_TERMS = "逐原始包裹開箱核對外觀、數量及規格並重封；不承諾功能檢驗、真偽、保固或性能。來源尺寸不是最後外箱；每原始包裹只收一次。";
export const warehouseConfigSchema = z.object({ revision: id, inspectionEnabled: z.boolean(), inspectionUnitMoneyCents: cents, inspectionTermsVersion: z.string().trim().min(1).max(80), inspectionTerms: z.string().trim().min(1).max(2000), quoteEnabled: z.boolean(), quoteTtlMs: z.number().int().min(60000).max(30 * 86400000).nullable() }).strict();
export type WarehouseConfig = z.infer<typeof warehouseConfigSchema>;
export function defaultWarehouseConfig(): WarehouseConfig { return { revision: 1, inspectionEnabled: false, inspectionUnitMoneyCents: 5000, inspectionTermsVersion: "inspection-draft-1", inspectionTerms: INSPECTION_TERMS, quoteEnabled: false, quoteTtlMs: null }; }
export const inspectionSelectionSchema = z.object({ packageIds: z.array(id).min(1).max(500), expectedConfigRevision: id, termsVersion: z.string().min(1), authorized: z.literal(true) }).strict();
export interface InspectionSnapshot { basis: "ORIGINAL_PACKAGE"; packageIds: number[]; quantity: number; unitMoneyCents: number; totalMoneyCents: number; configRevision: number; termsVersion: string; terms: string; authorizedBy: number; authorizedAt: string }
export const inspectionAttachSchema = inspectionSelectionSchema.extend({ operationKey: warehouseOperationKey, shipmentId: id, expectedRevision: id }).strict();
export const inspectionTaskSchema = z.object({ shipmentId: id, packageId: id, revision: id, status: z.enum(["AUTHORIZED", "IN_PROGRESS", "PAUSED", "COMPLETED", "CANCELLED"]), beforePhotoRefs: z.array(z.string()).max(30), itemPhotoRefs: z.array(z.string()).max(30), afterPhotoRefs: z.array(z.string()).max(30), findings: z.string().max(1000), exceptionReason: z.string().max(1000).nullable(), resolutionReason: z.string().max(1000).nullable(), resealedAt: z.string().datetime().nullable(), actorId: id, updatedAt: z.string().datetime() }).strict();
export type InspectionTask = z.infer<typeof inspectionTaskSchema>;
const photo = z.string().regex(/^warehouse-photo:[A-Za-z0-9_-]{16,128}$/);
export const inspectionTaskUpdateSchema = z.object({ operationKey: warehouseOperationKey, shipmentId: id, packageId: id, expectedTaskRevision: id, action: z.enum(["START", "EVIDENCE", "STOP", "RESOLVE", "COMPLETE", "CANCEL"]), beforePhotoRefs: z.array(photo).max(30).optional(), itemPhotoRefs: z.array(photo).max(30).optional(), afterPhotoRefs: z.array(photo).max(30).optional(), findings: z.string().trim().max(1000).optional(), reason: z.string().trim().min(1).max(1000).optional(), resealed: z.boolean().optional() }).strict();
export const warehousePackedUnitSchema = z.object({ id: z.string().trim().min(1).max(64), packingUnit: z.literal("final_packed_unit"), measurementStatus: z.literal("measured"), length: z.number().finite().positive(), width: z.number().finite().positive(), height: z.number().finite().positive(), weight: z.number().finite().positive(), sources: z.array(z.object({ packageId: id, sourceBoxNumber: id }).strict()).min(1).max(500) }).strict();
export interface RemoteOperationsSummary { areaName: string | null; resolutionStatus: "CONFIRMED" | "PENDING"; level: string | null; matchedRuleId: string | null; configRevision: number | null; estimatedCbm: number | null; ratePerCbm: number | null; estimatedMoneyCents: number | null; customerQuoteMoneyCents: number | null; differenceMoneyCents: number | null }
export interface SeaQuoteDTO { shipmentId: number; quoteRevision: number; shipmentRevision: number; digest: string; state: "AWAITING_ACCEPTANCE" | "ACCEPTED" | "SUPERSEDED"; createdAt: string; expiresAt: string; acceptedAt: string | null; packedUnits: z.infer<typeof warehousePackedUnitSchema>[]; totalMoneyCents: number; feeRows: { label: string; moneyCents: number }[]; reason: string; remote: RemoteOperationsSummary; inspection: InspectionSnapshot | null }
export const publishSeaQuoteSchema = z.object({ operationKey: warehouseOperationKey, shipmentId: id, expectedRevision: id, expectedQuoteRevision: z.number().int().nonnegative(), packedUnits: z.array(warehousePackedUnitSchema).min(1).max(200), reason: z.string().trim().min(1).max(500) }).strict();
export const acceptSeaQuoteSchema = z.object({ operationKey: warehouseOperationKey, shipmentId: id, expectedRevision: id, quoteRevision: id, digest: z.string().regex(/^[a-f0-9]{64}$/), explicitlyAccepted: z.literal(true) }).strict();
export const warehouseSubjectSchema = z.object({ shipmentId: id }).strict();
export const warehouseReceiptSchema = z.object({ operationKey: warehouseOperationKey, kind: z.enum(["INSPECTION", "TASK", "QUOTE", "ACCEPT", "CONFIG"]) }).strict();
export const warehouseSaveConfigSchema = z.object({ operationKey: warehouseOperationKey, expectedRevision: id, config: warehouseConfigSchema.omit({ revision: true }) }).strict();
export interface WarehouseReceipt<T = unknown> { state: "CONFIRMED"; operationKey: string; kind: z.infer<typeof warehouseReceiptSchema>["kind"]; result: T; confirmedAt: string }
export interface WarehouseOperationsDetail { shipmentNo?: string; sourcePackages?: WarehouseSourcePackage[]; canEdit?: boolean; canInspect?:boolean; blockedReason?: string | null; operationsReady?: boolean; notice?: WarehouseQuoteNotice | null; shipmentId: number; shipmentRevision: number; sourcePackageIds: number[]; inspection: InspectionSnapshot | null; tasks: InspectionTask[]; quote: SeaQuoteDTO | null; remote: RemoteOperationsSummary }
export function formatWarehouseMoney(value: number | null): string { return value === null ? "待確認（不是零元）" : `NT$${(value / 100).toLocaleString("zh-TW", { maximumFractionDigits: 2 })}`; }
/** Saved snapshot ONLY. No current address matcher/rates and no historical repricing. */
export function savedRemoteOperationsSummary(value: unknown): RemoteOperationsSummary {
 const b = value && typeof value === "object" ? value as Record<string, unknown> : {};
 const s = b.remoteDeliverySnapshot && typeof b.remoteDeliverySnapshot === "object" ? b.remoteDeliverySnapshot as Record<string, unknown> : {};
 const n = (v: unknown) => typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null;
 const money = (v: unknown) => { const x = n(v); return x !== null && Number.isSafeInteger(x * 100) ? x * 100 : null; };
 const estimate = money(s.estimatedFee), confirmed = s.quoteStatus === "confirmed" ? money(s.customerQuote) : null;
 return { areaName: typeof s.areaName === "string" ? s.areaName : null, resolutionStatus: s.resolutionStatus === "CONFIRMED" ? "CONFIRMED" : "PENDING", level: typeof s.level === "string" ? s.level : null, matchedRuleId: typeof s.matchedRuleId === "string" ? s.matchedRuleId : null, configRevision: n(s.configRevision), estimatedCbm: n(s.estimatedCbm), ratePerCbm: n(s.ratePerCbm), estimatedMoneyCents: estimate, customerQuoteMoneyCents: confirmed, differenceMoneyCents: estimate !== null && confirmed !== null ? confirmed - estimate : null };
}

/** Exact business identifiers only; never wildcard/member name/telephone or client actor scope. */
export const warehouseSearchSchema = z.object({ query: z.string().trim().toUpperCase().regex(/^(?:LH[A-Z0-9-]{6,62}|RP\d{4,14})$/, "請輸入完整 LH 集運單號或 RP 會員編號"), cursor: id.optional() }).strict();
export interface WarehouseSearchRow { shipmentId: number; shipmentNo: string; memberNo: string; status: string; warehouseId: number | null; revision: number; packageCount: number; canEdit: boolean; blockedReason: string | null }
export interface WarehouseSearchResult { rows: WarehouseSearchRow[]; nextCursor: number | null }
export interface WarehouseSourcePackage { packageId: number; trackingNumber: string; productName: string; sourceBoxNumbers: number[] }
export interface WarehouseQuoteNotice { inApp: "SAVED"; line: "PENDING" | "RETRY" | "SENDING" | "SENT" | "UNKNOWN" | "SKIPPED" | "NOT_QUEUED"; providerAcceptanceOnly: true }

import { TRPCError } from "@trpc/server";
import { createHash } from "node:crypto";
import type { z } from "zod";
import * as D from "../../shared/warehouseOperations";
import type { Shipment, Package } from "../../drizzle/schema";
import { assertSeaSourcesUnchanged, calculateConfirmedSeaSettlement, readSeaSettlementContext } from "./seaExpressSettlement";
export interface WarehouseActor { id: number; role: "MEMBER" | "STAFF" | "ADMIN" }
export interface StoredWarehouseQuote { dto: D.SeaQuoteDTO; settlement: ReturnType<typeof calculateConfirmedSeaSettlement>; measuredBy: number; warehouseSnapshot: unknown }
export interface WarehouseSubject { shipment: Shipment; packages: Package[]; warehouseSnapshot: unknown; canEdit: boolean; canInspect?:boolean; blockedReason: string | null }
export interface WarehouseStoredReceipt { hash: string; receipt: D.WarehouseReceipt }
export interface WarehouseOperationsTx {
 authenticate(actor: WarehouseActor, warehouseId?: number | null, permission?: "shipments" | "warehouse_scan" | "service_items"): Promise<void>;
 ready(): Promise<boolean>; config(): Promise<D.WarehouseConfig>; saveConfig(config: D.WarehouseConfig, previous: number): Promise<void>;
 subject: WarehouseSubject | null;
 search?(actor: WarehouseActor, input: z.infer<typeof D.warehouseSearchSchema>): Promise<D.WarehouseSearchResult>;
 quoteNotice?(quote: StoredWarehouseQuote, ownerId: number): Promise<D.WarehouseQuoteNotice | null>;
 receipt(actor: WarehouseActor, kind: string, key: string): Promise<WarehouseStoredReceipt | null>;
 saveReceipt(actor: WarehouseActor, row: WarehouseStoredReceipt): Promise<void>;
 inspection(id: number): Promise<D.InspectionSnapshot | null>;
 saveInspection(id: number, snapshot: D.InspectionSnapshot): Promise<void>;
 tasks(id: number): Promise<D.InspectionTask[]>; saveTask(task: D.InspectionTask, previous: number | null): Promise<void>;
 verifyPhotos(refs: string[], packageId: number, warehouseId: number): Promise<void>;
 savePhoto?(fact:{ref:string;packageId:number;warehouseId:number;objectKey:string;sha256:string;actorId:number;providerEvidence:string}):Promise<void>;
 readPhoto?(ref:string):Promise<{objectKey:string;sha256:string;packageId:number;warehouseId:number}|null>;
 quote(id: number): Promise<StoredWarehouseQuote | null>;
 saveQuote(row: StoredWarehouseQuote, previous: number): Promise<void>;
 stageQuote(subject: WarehouseSubject, row: StoredWarehouseQuote): Promise<number>;
 activateQuote(subject: WarehouseSubject, row: StoredWarehouseQuote, actor: WarehouseActor): Promise<{ revision: number; paymentId: number }>;
 notifyQuote(row: StoredWarehouseQuote, ownerId: number): Promise<void>;
 audit(actor: WarehouseActor, subjectId: number | null, action: string, evidence: unknown): Promise<void>;
}
export interface WarehouseOperationsStore { transaction<T>(shipmentId: number | null, run: (tx: WarehouseOperationsTx) => Promise<T>): Promise<T> }
export const warehouseStable = (value: unknown): string => {
 const sort = (v: unknown): unknown => Array.isArray(v) ? v.map(sort) : v !== null && typeof v === "object" ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)).map(([k, x]) => [k, sort(x)])) : v;
 return JSON.stringify(sort(value));
};
export const warehouseDigest = (v: unknown) => createHash("sha256").update(warehouseStable(v)).digest("hex");
function fail(message: string, code: "BAD_REQUEST" | "FORBIDDEN" | "NOT_FOUND" | "CONFLICT" | "PRECONDITION_FAILED" | "SERVICE_UNAVAILABLE" = "PRECONDITION_FAILED"): never { throw new TRPCError({ code, message }); }
function subject(tx: WarehouseOperationsTx, actor: WarehouseActor): WarehouseSubject {
 const s = tx.subject;
 if (!s || actor.role === "MEMBER" && s.shipment.userId !== actor.id) fail("集運單不存在", "NOT_FOUND");
 if (s.shipment.warehouseId === null || !s.packages.length || s.packages.length !== s.shipment.packageCount || s.packages.some(p => p.userId !== s.shipment.userId || p.warehouseId !== s.shipment.warehouseId || p.shipmentId !== s.shipment.id || !["IN_SHIPMENT", "SHIPPED"].includes(p.status))) fail("原包裹／本人／倉庫／狀態證據不完整", "CONFLICT");
 return s;
}
function editable(s: WarehouseSubject, revision?: number) { if (!s.canEdit) fail(s.blockedReason ?? "已有金融或出貨證據，不可修改", "CONFLICT"); if (revision !== undefined && s.shipment.revision !== revision) fail("REVISION_CONFLICT", "CONFLICT"); }
function moneyCents(v: number) { const n = v * 100; if (!Number.isSafeInteger(n) || n < 0) fail("費用不是可信完整TWD金額"); return n; }
/** Shared preview/create extension: caller supplies server-locked eligible IDs and persisted config.
 * No client price/quantity. Does not charge, create independent orders or modify wallets. */
export function buildInspectionSnapshot(config: D.WarehouseConfig, selection: z.infer<typeof D.inspectionSelectionSchema>, eligibleIds: readonly number[], ownerId: number, at: string): D.InspectionSnapshot {
 const v = D.inspectionSelectionSchema.parse({packageIds:selection.packageIds,expectedConfigRevision:selection.expectedConfigRevision,termsVersion:selection.termsVersion,authorized:selection.authorized}), c = D.warehouseConfigSchema.parse(config);
 if (!c.inspectionEnabled) fail("開箱服務未啟用");
 if (v.expectedConfigRevision !== c.revision || v.termsVersion !== c.inspectionTermsVersion) fail("開箱價格或條款已更新，請重新預覽授權", "CONFLICT");
 const ids = Array.from(new Set(v.packageIds)).sort((a,b) => a-b);
 if (ids.some(id => !eligibleIds.includes(id)) || ids.length !== new Set(eligibleIds).size) fail("授權須涵蓋本單全部原始包裹", "BAD_REQUEST");
 const totalMoneyCents = c.inspectionUnitMoneyCents * ids.length;
 if (!Number.isSafeInteger(totalMoneyCents) || !Number.isSafeInteger(ownerId) || ownerId < 1 || !Number.isFinite(Date.parse(at))) fail("開箱快照無效", "BAD_REQUEST");
 return { basis: "ORIGINAL_PACKAGE", packageIds: ids, quantity: ids.length, unitMoneyCents: c.inspectionUnitMoneyCents, totalMoneyCents, configRevision: c.revision, termsVersion: c.inspectionTermsVersion, terms: c.inspectionTerms, authorizedBy: ownerId, authorizedAt: at };
}
export function inspectionSeaService(snapshot: D.InspectionSnapshot) { return { id: "warehouse-inspection", name: `開箱驗貨（${snapshot.quantity}原包×NT$${snapshot.unitMoneyCents / 100}）`, price: snapshot.totalMoneyCents / 100 }; }
export function createWarehouseOperationsService(store: WarehouseOperationsStore, now = () => new Date()) {
 async function run<T>(actor: WarehouseActor, shipmentId: number | null, fn: (tx: WarehouseOperationsTx) => Promise<T>, permission?: "shipments" | "warehouse_scan" | "service_items", requireReady = true) {
  return store.transaction(shipmentId, async tx => { await tx.authenticate(actor, tx.subject?.shipment.warehouseId, permission); if (requireReady && !await tx.ready()) fail("倉庫作業schema尚未驗收，拒絕寫入", "SERVICE_UNAVAILABLE"); return fn(tx); });
 }
 async function mutate<T>(actor: WarehouseActor, shipmentId: number | null, kind: z.infer<typeof D.warehouseReceiptSchema>["kind"], input: { operationKey: string }, fn: (tx: WarehouseOperationsTx) => Promise<T>, permission?: "shipments" | "warehouse_scan" | "service_items"): Promise<D.WarehouseReceipt<T>> {
  return run(actor, shipmentId, async tx => {
   const hash = warehouseDigest(input), prior = await tx.receipt(actor, kind, input.operationKey);
   if (prior) { if (prior.hash !== hash) fail("同一operationKey內容不同", "CONFLICT"); return prior.receipt as D.WarehouseReceipt<T>; }
   const result = await fn(tx), receipt: D.WarehouseReceipt<T> = { state: "CONFIRMED", operationKey: input.operationKey, kind, result, confirmedAt: now().toISOString() };
   await tx.audit(actor, shipmentId, kind, { inputHash: hash, result }); await tx.saveReceipt(actor, { hash, receipt }); return receipt;
  }, permission);
 }
 return {
  getConfig(actor: WarehouseActor) { return run(actor, null, async tx => await tx.ready() ? tx.config() : D.defaultWarehouseConfig(), undefined, false); },
  adminSearch(actor: WarehouseActor, raw: z.infer<typeof D.warehouseSearchSchema>) { const input = D.warehouseSearchSchema.parse(raw); if (actor.role === "MEMBER") fail("未授倉庫查詢權限", "FORBIDDEN"); return run(actor, null, async tx => { if (!tx.search) fail("倉庫搜尋store未接線", "SERVICE_UNAVAILABLE"); return tx.search(actor, input); }, "shipments", false); },
  adminSaveConfig(actor: WarehouseActor, raw: z.infer<typeof D.warehouseSaveConfigSchema>) { const input = D.warehouseSaveConfigSchema.parse(raw); if (actor.role !== "ADMIN") fail("只有管理員可改價格條款", "FORBIDDEN"); return mutate(actor, null, "CONFIG", input, async tx => { const c = await tx.config(); if (c.revision !== input.expectedRevision) fail("CONFIG_REVISION_CONFLICT", "CONFLICT"); if ((input.config.inspectionTerms !== c.inspectionTerms || input.config.inspectionUnitMoneyCents !== c.inspectionUnitMoneyCents) && input.config.inspectionTermsVersion === c.inspectionTermsVersion) fail("改價／改條款須新版本"); const saved = { ...input.config, revision: c.revision + 1 }; await tx.saveConfig(saved, c.revision); return saved; }, "service_items"); },
  getDetail(actor: WarehouseActor, input: z.infer<typeof D.warehouseSubjectSchema>) { const p = D.warehouseSubjectSchema.parse(input); return run(actor, p.shipmentId, async tx => {
   const s = subject(tx, actor), ready = await tx.ready(), context = readSeaSettlementContext(s.shipment.breakdownJson);
   const q = ready ? await tx.quote(p.shipmentId) : null;
   return { shipmentNo: s.shipment.shipmentNo ?? undefined, shipmentId: s.shipment.id, shipmentRevision: s.shipment.revision, sourcePackageIds: s.packages.map(p => p.id), sourcePackages: s.packages.map(p => ({packageId:p.id,trackingNumber:p.trackingNumber,productName:p.productName,sourceBoxNumbers:context?.sources.filter(v=>v.packageId===p.id).map(v=>v.sourceBoxNumber) ?? []})), operationsReady:ready, canEdit:ready && s.canEdit, canInspect:ready && (s.canInspect??s.canEdit), blockedReason:!ready ? "倉庫作業資料表尚未驗收；只讀原單，不收費、不上傳、不報價" : s.blockedReason, inspection: ready ? await tx.inspection(p.shipmentId) : null, tasks: ready ? await tx.tasks(p.shipmentId) : [], quote: q?.dto ?? null, notice:q && tx.quoteNotice ? await tx.quoteNotice(q,s.shipment.userId) : null, remote: q?.dto.remote ?? D.savedRemoteOperationsSummary(s.shipment.breakdownJson) } satisfies D.WarehouseOperationsDetail;
  }, actor.role === "MEMBER" ? undefined : "shipments", false); },
  previewInspection(actor: WarehouseActor, raw: z.infer<typeof D.inspectionAttachSchema>) { const input = D.inspectionAttachSchema.parse(raw); return run(actor, input.shipmentId, async tx => { const s = subject(tx, actor); if (actor.role !== "MEMBER") fail("須由客戶本人授權", "FORBIDDEN"); editable(s, input.expectedRevision); return buildInspectionSnapshot(await tx.config(), input, s.packages.map(p => p.id), actor.id, now().toISOString()); }); },
  authorizeInspection(actor: WarehouseActor, raw: z.infer<typeof D.inspectionAttachSchema>) { const input = D.inspectionAttachSchema.parse(raw); if (actor.role !== "MEMBER") fail("須由客戶本人授權", "FORBIDDEN"); return mutate(actor, input.shipmentId, "INSPECTION", input, async tx => {
   const s = subject(tx, actor); editable(s, input.expectedRevision); if (!readSeaSettlementContext(s.shipment.breakdownJson)) fail("一般集運請在建立原單同TX授權，不另立收費單");
   if (await tx.quote(input.shipmentId)) fail("報價已產生，新增授權須客服作廢重報價", "CONFLICT");
   if (await tx.inspection(input.shipmentId)) fail("本單已授權，不重複收費", "CONFLICT");
   const snapshot = buildInspectionSnapshot(await tx.config(), input, s.packages.map(p => p.id), actor.id, now().toISOString()); await tx.saveInspection(input.shipmentId, snapshot);
   for (const packageId of snapshot.packageIds) await tx.saveTask({ shipmentId: input.shipmentId, packageId, revision: 1, status: "AUTHORIZED", beforePhotoRefs: [], itemPhotoRefs: [], afterPhotoRefs: [], findings: "", exceptionReason: null, resolutionReason: null, resealedAt: null, actorId: actor.id, updatedAt: snapshot.authorizedAt }, null);
   return snapshot;
  }); },
  updateTask(actor: WarehouseActor, raw: z.infer<typeof D.inspectionTaskUpdateSchema>) { const input = D.inspectionTaskUpdateSchema.parse(raw); if (actor.role === "MEMBER") fail("未授倉庫作業權限", "FORBIDDEN"); return mutate(actor, input.shipmentId, "TASK", input, async tx => {
   const s = subject(tx, actor); if(!(s.canInspect??s.canEdit)) fail(s.blockedReason??"裝櫃／出貨後不可開箱", "CONFLICT"); const snapshot = await tx.inspection(input.shipmentId), old = (await tx.tasks(input.shipmentId)).find(t => t.packageId === input.packageId);
   if (!snapshot || !snapshot.packageIds.includes(input.packageId) || !old) fail("未授權開箱", "FORBIDDEN"); if (old.revision !== input.expectedTaskRevision) fail("TASK_REVISION_CONFLICT", "CONFLICT"); if (["COMPLETED", "CANCELLED"].includes(old.status)) fail("終態不可重做", "CONFLICT");
   const task = { ...old, beforePhotoRefs: Array.from(new Set([...old.beforePhotoRefs, ...(input.beforePhotoRefs ?? [])])), itemPhotoRefs: Array.from(new Set([...old.itemPhotoRefs, ...(input.itemPhotoRefs ?? [])])), afterPhotoRefs: Array.from(new Set([...old.afterPhotoRefs, ...(input.afterPhotoRefs ?? [])])), findings: input.findings ?? old.findings, actorId: actor.id, revision: old.revision + 1, updatedAt: now().toISOString() };
   if ([task.beforePhotoRefs, task.itemPhotoRefs, task.afterPhotoRefs].some(refs => refs.length > 30)) fail("每包每階段最多30張照片", "BAD_REQUEST");
   await tx.verifyPhotos([...task.beforePhotoRefs, ...task.itemPhotoRefs, ...task.afterPhotoRefs], input.packageId, s.shipment.warehouseId!);
   if (input.resealed) task.resealedAt = task.updatedAt;
   if (input.action === "START") { if (old.status !== "AUTHORIZED" || !task.beforePhotoRefs.length) fail("開始前需原包開箱前照片"); task.status = "IN_PROGRESS"; }
   if (input.action === "EVIDENCE" && old.status !== "IN_PROGRESS" && old.status !== "PAUSED") fail("尚未開始作業");
   if (input.action === "STOP") { if (old.status !== "IN_PROGRESS" || !input.reason) fail("异常停止須原因與進行中任務"); task.status = "PAUSED"; task.exceptionReason = input.reason; task.resolutionReason = null; }
   if (input.action === "RESOLVE") { if (actor.role !== "ADMIN" || old.status !== "PAUSED" || !input.reason || !task.resealedAt || !task.afterPhotoRefs.length) fail("異常須客服管理員具理由與重封證據覆核"); task.resolutionReason = input.reason; task.status = "IN_PROGRESS"; }
   if (input.action === "COMPLETE") { if (old.status !== "IN_PROGRESS" || task.exceptionReason && !task.resolutionReason || !task.beforePhotoRefs.length || !task.itemPhotoRefs.length || !task.afterPhotoRefs.length || !task.resealedAt) fail("缺逐包before/items/after／重封或異常未解，不可完工"); task.status = "COMPLETED"; }
   if (input.action === "CANCEL") { if (old.status !== "AUTHORIZED" || task.beforePhotoRefs.length || task.itemPhotoRefs.length || task.afterPhotoRefs.length || !input.reason) fail("開始／產生證據後不可取消"); task.status = "CANCELLED"; task.resolutionReason = input.reason; }
   await tx.saveTask(task, old.revision); return task;
  }, "warehouse_scan"); },
  publishQuote(actor: WarehouseActor, raw: z.infer<typeof D.publishSeaQuoteSchema>) { const input = D.publishSeaQuoteSchema.parse(raw); if (actor.role === "MEMBER") fail("未授報價權限", "FORBIDDEN"); return mutate(actor, input.shipmentId, "QUOTE", input, async tx => {
   const s = subject(tx, actor); editable(s, input.expectedRevision); const config = await tx.config(); if (!config.quoteEnabled || config.quoteTtlMs === null) fail("海快報價未啟用或有效期未配置");
   const context = readSeaSettlementContext(s.shipment.breakdownJson); if (!context) fail("只支持明確海快來源，不改海運歷史單"); assertSeaSourcesUnchanged(context, s.packages);
   const old = await tx.quote(input.shipmentId); if ((old?.dto.quoteRevision ?? 0) !== input.expectedQuoteRevision) fail("QUOTE_REVISION_CONFLICT", "CONFLICT");
   const inspection = await tx.inspection(input.shipmentId), tasks = await tx.tasks(input.shipmentId);
   if (inspection && (tasks.length !== inspection.quantity || tasks.some(t => t.status !== "COMPLETED"))) fail("開箱任務尚未逐包完成，不能最終報價");
   if (inspection) { const existing=context.additionalServiceItems.filter(v=>v.id==="warehouse-inspection"); if(existing.length>1||existing.length===1&&existing[0].price!==inspection.totalMoneyCents/100)fail("原開箱收費與授權快照不一致，不重複收費"); if(!existing.length)context.additionalServiceItems.push(inspectionSeaService(inspection)); }
   const settlement = calculateConfirmedSeaSettlement(context, input.packedUnits);
   if (settlement.breakdown.transferBoardWarning && settlement.breakdown.transferBoardFee === null) fail("轉板費未知，不可假定零元產生應付報價");
   const at = now(), quoteRevision = (old?.dto.quoteRevision ?? 0) + 1;
   const remote = D.savedRemoteOperationsSummary(s.shipment.breakdownJson);
   const rows = [{ label: "基本運費", moneyCents: moneyCents(settlement.breakdown.subtotal) }, ...settlement.breakdown.surcharges.map(r => ({ label: r.name, moneyCents: r.amount < 0 ? -moneyCents(-r.amount) : moneyCents(r.amount) }))];
   const dto: D.SeaQuoteDTO = { shipmentId: input.shipmentId, quoteRevision, shipmentRevision: s.shipment.revision + 1, digest: "", state: "AWAITING_ACCEPTANCE", createdAt: at.toISOString(), expiresAt: new Date(at.getTime() + config.quoteTtlMs).toISOString(), acceptedAt: null, packedUnits: input.packedUnits, totalMoneyCents: moneyCents(settlement.totalCost), feeRows: rows, reason: input.reason, remote: { ...remote, customerQuoteMoneyCents: moneyCents(settlement.breakdown.remoteFee), differenceMoneyCents: remote.estimatedMoneyCents === null ? null : moneyCents(settlement.breakdown.remoteFee) - remote.estimatedMoneyCents }, inspection };
   dto.digest = warehouseDigest({ ...dto, digest: undefined, settlement }); const row = { dto, settlement, measuredBy: actor.id, warehouseSnapshot: s.warehouseSnapshot };
   const revision = await tx.stageQuote(s, row); if (revision !== dto.shipmentRevision) fail("報價集運版本未確認", "CONFLICT"); await tx.saveQuote(row, input.expectedQuoteRevision); await tx.notifyQuote(row, s.shipment.userId); return dto;
  }, "shipments"); },
  acceptQuote(actor: WarehouseActor, raw: z.infer<typeof D.acceptSeaQuoteSchema>) { const input = D.acceptSeaQuoteSchema.parse(raw); if (actor.role !== "MEMBER") fail("須本人明示同意", "FORBIDDEN"); return mutate(actor, input.shipmentId, "ACCEPT", input, async tx => {
   const s = subject(tx, actor); editable(s, input.expectedRevision); const c = await tx.config(); if (!c.quoteEnabled) fail("海快報價接受已停用");
   const row = await tx.quote(input.shipmentId); if (!row || row.dto.state !== "AWAITING_ACCEPTANCE" || row.dto.quoteRevision !== input.quoteRevision || row.dto.shipmentRevision !== input.expectedRevision || row.dto.digest !== input.digest) fail("僅可接受最新版報價，舊同意無效", "CONFLICT");
   if (!Number.isFinite(Date.parse(row.dto.expiresAt)) || Date.parse(row.dto.expiresAt) <= now().getTime()) fail("報價已過期，請重新詢價", "CONFLICT"); if (!row.dto.totalMoneyCents) fail("零元／未知付款不可建立");
   if (row.dto.digest !== warehouseDigest({ ...row.dto, digest: undefined, settlement: row.settlement }) || !Number.isSafeInteger(row.dto.totalMoneyCents) || row.dto.totalMoneyCents !== moneyCents(row.settlement.totalCost)) fail("保存報價摘要／金額證據不一致", "CONFLICT");
   assertSeaSourcesUnchanged(row.settlement.breakdown.seaSettlementContext, s.packages);
   const result = await tx.activateQuote(s, row, actor); row.dto.state = "ACCEPTED"; row.dto.acceptedAt = now().toISOString(); await tx.saveQuote(row, row.dto.quoteRevision); return { shipmentId: input.shipmentId, quoteRevision: input.quoteRevision, shipmentRevision: result.revision, paymentId: result.paymentId, totalMoneyCents: row.dto.totalMoneyCents };
  }); },
  getOperationReceipt(actor: WarehouseActor, raw: z.infer<typeof D.warehouseReceiptSchema>) { const input = D.warehouseReceiptSchema.parse(raw); if (actor.role === "MEMBER" && ["QUOTE", "TASK", "CONFIG"].includes(input.kind)) fail("無收據權限", "FORBIDDEN"); return run(actor, null, async tx => (await tx.receipt(actor, input.kind, input.operationKey))?.receipt ?? { state: "UNKNOWN" as const, operationKey: input.operationKey, retryAllowed: false as const }, actor.role === "STAFF" ? input.kind === "TASK" ? "warehouse_scan" : "shipments" : undefined); },
 };
}
export type WarehouseOperationsService = ReturnType<typeof createWarehouseOperationsService>;

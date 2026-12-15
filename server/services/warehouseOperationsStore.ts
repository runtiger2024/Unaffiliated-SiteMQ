import { sql, and, asc, eq, inArray } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { TRPCError } from "@trpc/server";
import { packages, payments, invoices, bankTransfers, warehouses, notifications, notificationOutbox, users } from "../../drizzle/schema";
import { lockShipmentRow, validateShipmentStatusSources } from "./shipmentCompletion";
import { updateShipmentLocked } from "./shipmentLifecycle";
import { publicWarehouse } from "../../shared/warehouse";
import * as D from "../../shared/warehouseOperations";
import { randomUUID } from "node:crypto";
import { warehouseStable, type WarehouseOperationsStore, type WarehouseOperationsTx, type WarehouseSubject, type StoredWarehouseQuote } from "./warehouseOperations";
type Row = Record<string, unknown>;
export const quoteNoticeMessage = (row: StoredWarehouseQuote) => `海快報價第${row.dto.quoteRevision}版已備妥，請登入核對規格與費用並明示接受；通知不是已讀／已同意。`;
const parse = <T>(v: unknown): T => (typeof v === "string" ? JSON.parse(v) : v) as T;
function failure(): never { throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "倉庫作業commit未確認，請保存原operationKey查收據，不自動重送" }); }
function only(rows: Row[]): Row { if (rows.length !== 1) failure(); return rows[0]; }
export function createPostgresWarehouseOperationsStore(getDatabase: () => Promise<NodePgDatabase<any> | null>, dispatchProduced:(ids:number[])=>Promise<unknown> = async ids => {const {createDefaultScheduledLineNotificationDispatcher}=await import("./scheduledLineNotificationDispatcher");return createDefaultScheduledLineNotificationDispatcher(getDatabase)(ids.length,{notificationIds:ids,warehouseQuotes:true});}): WarehouseOperationsStore {
 return { async transaction(shipmentId, run) {
  const db = await getDatabase(); if (!db) failure();
  const producedIds:number[]=[];
  try { const result=await db.transaction(async tx => {
   const q = async (statement: ReturnType<typeof sql>) => (await tx.execute(statement)).rows as Row[];
   await q(sql`SELECT pg_advisory_xact_lock(170725, 5)`);
   let subject: WarehouseSubject | null = null;
   if (shipmentId !== null) {
    // Identical existing financial order, never payments-first even when none exist.
    const shipment = await lockShipmentRow(tx, shipmentId);
    const paid = await tx.select().from(payments).where(and(eq(payments.relatedType, "shipment"), eq(payments.relatedId, shipmentId))).orderBy(asc(payments.id)).for("update");
    const invoiceRows = await tx.select().from(invoices).where(eq(invoices.shipmentId, shipmentId)).orderBy(asc(invoices.id)).for("update");
    const transferRows = paid.length ? await tx.select().from(bankTransfers).where(inArray(bankTransfers.paymentId, paid.map(p => p.id))).orderBy(asc(bankTransfers.id)).for("update") : [];
    await validateShipmentStatusSources(tx, shipment);
    const source = await tx.select().from(packages).where(eq(packages.shipmentId, shipmentId)).orderBy(asc(packages.id)).for("update");
    const [warehouse] = shipment.warehouseId === null ? [] : await tx.select().from(warehouses).where(eq(warehouses.id, shipment.warehouseId)).for("share");
    const blocked = shipment.status !== "PENDING_PAYMENT" || shipment.paymentProof || shipment.paymentProofUploadedAt || shipment.transactionId || shipment.completedAt || shipment.deliveredAt || shipment.invoiceNumber || shipment.invoiceDate || shipment.invoiceStatus || shipment.loadingDate || shipment.containerDate || Number(shipment.pointsUsed ?? 0) !== 0 || Number(shipment.pointsDiscount ?? 0) !== 0 || paid.length || invoiceRows.length || transferRows.length || !warehouse?.isActive;
    subject = { shipment, packages: source, warehouseSnapshot: warehouse ? publicWarehouse(warehouse) : null, canEdit: !blocked, canInspect:!!warehouse?.isActive && ["PENDING_PAYMENT","AWAITING_REVIEW","PENDING","OCEAN_EXPRESS"].includes(shipment.status) && !shipment.loadingDate && !shipment.containerDate && !shipment.completedAt && !shipment.deliveredAt, blockedReason: blocked ? "已有付款／憑證／核款／開票／出貨證據或倉庫不可用；請走受控帳務覆核，不直接改價" : null };
   }
   const ops: WarehouseOperationsTx = {
    subject,
    async authenticate(actor, warehouseId, permission) {
     const [user] = await tx.select().from(users).where(eq(users.id, actor.id)).for("share");
     if (!user?.isActive || actor.role === "ADMIN" && user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN", message: "帳號／管理權限已變更" });
     if (actor.role !== "MEMBER") {
      const roles = await q(sql`SELECT r.permissions FROM admin_role_assignments a JOIN admin_roles r ON r.id=a."roleId" WHERE a."userId"=${actor.id} AND r."isActive"=true`);
      const perms = new Set<string>([...user.permissions ?? [], ...roles.flatMap(r => parse<string[]>(r.permissions) ?? [])]);
      // Local warehouse-operation permission only; never grants global admin.shipments/payment access.
      const hasOperationPermission = !!permission && (perms.has(permission) || permission === "shipments" && perms.has("warehouse_scan"));
      if (user.role !== "admin" && (!hasOperationPermission || warehouseId !== undefined && warehouseId !== null && !perms.has(`warehouse_scope:${warehouseId}`))) throw new TRPCError({ code: "FORBIDDEN", message: "缺作業權限或原倉庫範圍" });
     }
    },
    async search(actor,input) {
     const scoped = actor.role === "ADMIN" ? sql`` : sql`AND EXISTS (SELECT 1 FROM users staff WHERE staff.id=${actor.id} AND (coalesce(staff.permissions::jsonb,'[]'::jsonb) ? ('warehouse_scope:' || s."warehouseId"::text) OR EXISTS (SELECT 1 FROM admin_role_assignments a JOIN admin_roles r ON r.id=a."roleId" WHERE a."userId"=staff.id AND r."isActive"=true AND r.permissions::jsonb ? ('warehouse_scope:' || s."warehouseId"::text))))`;
     const match = input.query.startsWith("LH") ? sql`s."shipmentNo"=${input.query}` : sql`u."memberNo"=${input.query}`;
     const rows = await q(sql`SELECT s.id,s."shipmentNo",u."memberNo",s.status,s."warehouseId",s.revision,s."packageCount",(s.status='PENDING_PAYMENT' AND s."paymentProof" IS NULL AND s."paymentProofUploadedAt" IS NULL AND s."transactionId" IS NULL AND s."completedAt" IS NULL AND s."deliveredAt" IS NULL AND s."invoiceNumber" IS NULL AND s."invoiceDate" IS NULL AND s."invoiceStatus" IS NULL AND s."loadingDate" IS NULL AND s."containerDate" IS NULL AND coalesce(s."pointsUsed",0)=0 AND coalesce(s."pointsDiscount",0)=0 AND w."isActive"=true AND NOT EXISTS(SELECT 1 FROM payments p WHERE p."relatedType"='shipment' AND p."relatedId"=s.id) AND NOT EXISTS(SELECT 1 FROM invoices i WHERE i."shipmentId"=s.id)) AS editable FROM shipments s JOIN users u ON u.id=s."userId" LEFT JOIN warehouses w ON w.id=s."warehouseId" WHERE ${match} AND s.id>${input.cursor ?? 0} ${scoped} ORDER BY s.id LIMIT 51`);
     return {rows:rows.slice(0,50).map(r=>({shipmentId:Number(r.id),shipmentNo:String(r.shipmentNo),memberNo:String(r.memberNo),status:String(r.status),warehouseId:r.warehouseId===null?null:Number(r.warehouseId),revision:Number(r.revision),packageCount:Number(r.packageCount),canEdit:r.editable===true,blockedReason:r.editable===true?null:"已有帳務／裝櫃／出貨證據或倉庫不可用，只可查看"})),nextCursor:rows.length>50?Number(rows[49].id):null};
    },
    async quoteNotice(row,ownerId) {
     const link=`/dashboard/sea-express-quote?shipmentId=${row.dto.shipmentId}`;
     const result=await q(sql`SELECT o.status FROM notifications n LEFT JOIN notification_outbox o ON o."notificationId"=n.id WHERE n."userId"=${ownerId} AND n.link=${link} AND n.message=${quoteNoticeMessage(row)} ORDER BY n.id DESC LIMIT 1`);
     if(!result.length)return null;
     const status=String(result[0].status ?? "NOT_QUEUED");
     return {inApp:"SAVED",line:(["PENDING","RETRY","SENDING","SENT","UNKNOWN","SKIPPED"].includes(status)?status:"NOT_QUEUED") as D.WarehouseQuoteNotice["line"],providerAcceptanceOnly:true};
    },
    async ready() { return warehouseOperationsReady(tx); },
    async config() { return readWarehouseOperationsConfig(tx); },
    async saveConfig(c,previous) { const rows=await q(sql`INSERT INTO public.warehouse_operations(kind,key,revision,dto) VALUES('CONFIG','current',${c.revision},${JSON.stringify(c)}::jsonb) ON CONFLICT(kind,key) DO UPDATE SET revision=excluded.revision,dto=excluded.dto,updated_at=now() WHERE warehouse_operations.revision=${previous} RETURNING dto`); const row=only(rows); if(warehouseStable(row.dto)!==warehouseStable(c))failure(); },
    async receipt(actor,kind,key) { const row=(await q(sql`SELECT dto FROM public.warehouse_operations WHERE kind='RECEIPT' AND key=${`${actor.id}:${actor.role}:${kind}:${key}`}`))[0]; return row?parse(row.dto):null; },
    async saveReceipt(actor,row) { only(await q(sql`INSERT INTO public.warehouse_operations(kind,key,revision,actor_id,shipment_id,dto) VALUES('RECEIPT',${`${actor.id}:${actor.role}:${row.receipt.kind}:${row.receipt.operationKey}`},1,${actor.id},${shipmentId},${JSON.stringify(row)}::jsonb) RETURNING key`)); },
    async inspection(id) { const row=(await q(sql`SELECT dto FROM public.warehouse_operations WHERE kind='INSPECTION' AND shipment_id=${id}`))[0];return row?parse<D.InspectionSnapshot>(row.dto):null; },
    async saveInspection(id,snapshot) { await persistWarehouseInspection(tx,id,snapshot); },
    async tasks(id) { return (await q(sql`SELECT dto FROM public.warehouse_operations WHERE kind='TASK' AND shipment_id=${id} ORDER BY package_id FOR UPDATE`)).map(r=>D.inspectionTaskSchema.parse(parse(r.dto))); },
    async saveTask(t,previous) {
     if(previous===null)only(await q(sql`INSERT INTO public.warehouse_operations(kind,key,revision,shipment_id,package_id,owner_id,warehouse_id,actor_id,dto) VALUES('TASK',${`${t.shipmentId}:${t.packageId}`},${t.revision},${t.shipmentId},${t.packageId},${subject!.shipment.userId},${subject!.shipment.warehouseId},${t.actorId},${JSON.stringify(t)}::jsonb) RETURNING key`));
     else only(await q(sql`UPDATE public.warehouse_operations SET revision=${t.revision},dto=${JSON.stringify(t)}::jsonb,updated_at=now() WHERE kind='TASK' AND key=${`${t.shipmentId}:${t.packageId}`} AND revision=${previous} RETURNING key`));
    },
    async verifyPhotos(refs,packageId,warehouseId) { for(const ref of refs){const row=(await q(sql`SELECT key FROM public.warehouse_operations WHERE kind='PHOTO' AND key=${ref} AND package_id=${packageId} AND warehouse_id=${warehouseId} AND dto->>'providerVerified'='true'`))[0];if(!row)throw new TRPCError({code:'PRECONDITION_FAILED',message:'照片不是本包／本倉的已保存provider證據'});} },
    async savePhoto(fact) { await appendVerifiedWarehousePhoto(tx,fact); },
    async readPhoto(ref) { const row=(await q(sql`SELECT dto,package_id,warehouse_id FROM public.warehouse_operations WHERE kind='PHOTO' AND key=${ref} AND dto->>'providerVerified'='true'`))[0];if(!row)return null;const dto=parse<any>(row.dto);return {objectKey:dto.objectKey,sha256:dto.sha256,packageId:Number(row.package_id),warehouseId:Number(row.warehouse_id)}; },
    async quote(id) {const row=(await q(sql`SELECT dto FROM public.warehouse_operations WHERE kind='QUOTE' AND shipment_id=${id} ORDER BY (dto->'dto'->>'quoteRevision')::integer DESC LIMIT 1 FOR UPDATE`))[0];return row?parse<StoredWarehouseQuote>(row.dto):null; },
    async saveQuote(row,previous) {
     const key=`${row.dto.shipmentId}:${row.dto.quoteRevision}`;
     if(row.dto.state==='ACCEPTED')only(await q(sql`UPDATE public.warehouse_operations SET revision=revision+1,dto=${JSON.stringify(row)}::jsonb,updated_at=now() WHERE kind='QUOTE' AND key=${key} AND dto->'dto'->>'state'='AWAITING_ACCEPTANCE' AND dto->'dto'->>'digest'=${row.dto.digest} RETURNING key`));
     else {if(previous)only(await q(sql`UPDATE public.warehouse_operations SET revision=revision+1,dto=jsonb_set(dto,'{dto,state}','"SUPERSEDED"'::jsonb),updated_at=now() WHERE kind='QUOTE' AND key=${`${row.dto.shipmentId}:${previous}`} AND dto->'dto'->>'state'='AWAITING_ACCEPTANCE' RETURNING key`));only(await q(sql`INSERT INTO public.warehouse_operations(kind,key,revision,shipment_id,owner_id,warehouse_id,actor_id,dto) VALUES('QUOTE',${key},1,${row.dto.shipmentId},${subject!.shipment.userId},${subject!.shipment.warehouseId},${row.measuredBy},${JSON.stringify(row)}::jsonb) RETURNING key`));}
    },
    async stageQuote(s, row) { const write = await updateShipmentLocked(tx, s.shipment.id, { totalCost: null, breakdownJson: { ...s.shipment.breakdownJson, warehouseQuote: { quoteRevision: row.dto.quoteRevision, state: "AWAITING_ACCEPTANCE", digest: row.dto.digest }, dailyStagedPricing: {totalCost:row.settlement.totalCost,pointsDiscount:"0",breakdownJson:row.settlement.breakdown}, measurementStatus: "packing_required", requiresFinalPackingMeasurement: true } }, { expectedRevision: s.shipment.revision, expectedStatus: "PENDING_PAYMENT", actorUserId: row.measuredBy, source: "warehouse_quote_published", reason: row.dto.reason }); await (await import("./piggyCoinsDailyBudget")).reviseDailyShipmentQuoteTx(tx, write.after, {reason:"WAREHOUSE_QUOTE_PUBLISHED"}); return write.after.revision; },
    async activateQuote(s, row, actor) {
     const r = row.settlement;
     const prior = s.shipment.breakdownJson as Record<string,unknown> | null;
     const remote = prior?.remoteDeliverySnapshot && typeof prior.remoteDeliverySnapshot==='object' ? prior.remoteDeliverySnapshot as Record<string,unknown> : {};
     const breakdown = { ...r.breakdown, remoteDeliverySnapshot:{...remote,customerQuote:r.breakdown.remoteFee,quoteStatus:'confirmed',quoteRevision:row.dto.quoteRevision}, warehouseSnapshot: row.warehouseSnapshot, warehouseQuote: { quoteRevision: row.dto.quoteRevision, state: "ACCEPTED", digest: row.dto.digest, acceptedBy: actor.id, acceptedAt: new Date().toISOString() }, packingVerification: { source: "warehouse_admin", actorUserId: row.measuredBy, warehouseId: s.shipment.warehouseId, measuredAt: row.dto.createdAt, note: row.dto.reason, confirmedRevision: s.shipment.revision + 1 } };
     const write = await updateShipmentLocked(tx, s.shipment.id, { totalCost: r.totalCost, totalWeight: r.totalActualWeight, totalCbm: r.totalCbm, totalCai: r.totalVolumetricCai, paymentMethod: "TRANSFER", paymentSurcharge: "0", breakdownJson: breakdown }, { expectedRevision: s.shipment.revision, expectedStatus: "PENDING_PAYMENT", actorUserId: actor.id, source: "warehouse_quote_accepted", reason: `本人接受報價v${row.dto.quoteRevision}` });
     await (await import("./piggyCoinsDailyBudget")).reserveDailyShipmentQuoteTx(tx, write.after);
     const [payment] = await tx.insert(payments).values({ merchantTradeNo: `TRANSFER-${s.shipment.shipmentNo}`, userId: s.shipment.userId, relatedType: "shipment", relatedId: s.shipment.id, amount: String(r.totalCost), paymentMethod: "transfer", status: "pending" }).returning({ id: payments.id }); if (!payment) failure();
     return { revision: write.after.revision, paymentId: payment.id };
    },
    async notifyQuote(row, ownerId) {
     const link = `/dashboard/sea-express-quote?shipmentId=${row.dto.shipmentId}`, message = quoteNoticeMessage(row);
     // Same original transaction/notification outbox. Quote primary key + operation receipt are the dedupe authority.
     // Do not revoke a SENDING/UNKNOWN provider effect: the original retry key/worker remains authoritative.
     await q(sql`UPDATE notification_outbox o SET status='SKIPPED',"lastError"='QUOTE_SUPERSEDED_BEFORE_DISPATCH',"updatedAt"=now() FROM notifications n WHERE o."notificationId"=n.id AND n."userId"=${ownerId} AND n.link=${link} AND o.event='fee_adjusted' AND o.status IN('PENDING','RETRY')`);
     const [notice] = await tx.insert(notifications).values({userId:ownerId,title:"海快報價待確認",message,type:"shipment",link}).returning({id:notifications.id}); if(!notice)failure();
     const [user] = await tx.select().from(users).where(eq(users.id,ownerId)).for("share");
     if(user?.isActive && user.lineUserId && user.notificationPrefs?.line!==false) {
      const [outbox] = await tx.insert(notificationOutbox).values({notificationId:notice.id,userId:ownerId,lineUserId:user.lineUserId,event:"fee_adjusted",message,actionUrl:link,status:"PENDING"}).returning({id:notificationOutbox.id}); if(!outbox)failure();producedIds.push(notice.id);
     }
    },
    async audit(actor, subjectId, action, evidence) { only(await q(sql`INSERT INTO public.warehouse_operations(kind,key,revision,actor_id,shipment_id,dto) VALUES('AUDIT',${randomUUID()},1,${actor.id},${subjectId},${JSON.stringify({action,evidence})}::jsonb) RETURNING key`)); },
   };
   return run(ops);
  }); if(producedIds.length) {try {await dispatchProduced(producedIds);}catch {/* durable PENDING/UNKNOWN retained; never claim delivered */}}return result; } catch (error) { if (error instanceof TRPCError) throw error; failure(); }
 } };
}
/** Provider metadata bridge only. Ref is never accepted as photo proof merely because the client supplied it.
 * Call in an authorized warehouse upload TX AFTER a configured object provider confirms immutable upload.
 * This module neither sends provider requests nor reads provider credentials. */
export async function appendVerifiedWarehousePhoto(tx: Pick<NodePgDatabase<any>, "execute">, fact: { ref: string; packageId: number; warehouseId: number; objectKey: string; sha256: string; actorId: number; providerEvidence: string }) {
 if (!/^warehouse-photo:[A-Za-z0-9_-]{16,128}$/.test(fact.ref) || !/^[a-f0-9]{64}$/.test(fact.sha256) || !fact.objectKey || !fact.providerEvidence) throw new TRPCError({ code: "BAD_REQUEST", message: "可信照片證據不足" });
 const result = await tx.execute(sql`INSERT INTO public.warehouse_operations(kind,key,revision,shipment_id,package_id,owner_id,warehouse_id,actor_id,dto) SELECT 'PHOTO',${fact.ref},1,p."shipmentId",p.id,p."userId",p."warehouseId",${fact.actorId},${JSON.stringify({...fact,providerVerified:true})}::jsonb FROM public.packages p WHERE p.id=${fact.packageId} AND p."warehouseId"=${fact.warehouseId} RETURNING key`);if(result.rows.length!==1)failure();
}
export async function warehouseOperationsReady(tx:Pick<NodePgDatabase<any>,"execute">) {
 const row=(await tx.execute(sql`SELECT to_regclass('public.warehouse_operations') AS operations,to_regclass('public.notifications') AS notices,to_regclass('public.notification_outbox') AS outbox`)).rows[0];
 if(!row?.operations||!row.notices||!row.outbox)return false;
 // Real schema columns are checked, not merely a matching table name or enabled flag.
 const cols=(await tx.execute(sql`SELECT count(*)::integer AS count FROM information_schema.columns WHERE table_schema='public' AND table_name='warehouse_operations' AND column_name IN('kind','key','revision','schema_version','shipment_id','package_id','owner_id','warehouse_id','actor_id','dto','created_at','updated_at')`)).rows[0];
 return cols?.count===12;
}
export async function readWarehouseOperationsConfig(tx:Pick<NodePgDatabase<any>,"execute">):Promise<D.WarehouseConfig> {
 const row=(await tx.execute(sql`SELECT dto FROM public.warehouse_operations WHERE kind='CONFIG' AND key='current' FOR SHARE`)).rows[0];return row?D.warehouseConfigSchema.parse(parse(row.dto)):D.defaultWarehouseConfig();
}
export async function persistWarehouseInspection(tx:Pick<NodePgDatabase<any>,"execute">,shipmentId:number,snapshot:D.InspectionSnapshot) {
 const saved=await tx.execute(sql`INSERT INTO public.warehouse_operations(kind,key,revision,shipment_id,owner_id,warehouse_id,actor_id,dto) SELECT 'INSPECTION',${String(shipmentId)},1,s.id,s."userId",s."warehouseId",${snapshot.authorizedBy},${JSON.stringify(snapshot)}::jsonb FROM public.shipments s WHERE s.id=${shipmentId} AND s."userId"=${snapshot.authorizedBy} RETURNING key`);if(saved.rows.length!==1)failure();
}

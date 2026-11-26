import { sql, and, asc, eq, inArray } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { TRPCError } from "@trpc/server";
import { packages, payments, invoices, bankTransfers, warehouses, notifications, users } from "../../drizzle/schema";
import { lockShipmentRow, validateShipmentStatusSources } from "./shipmentCompletion";
import { updateShipmentLocked } from "./shipmentLifecycle";
import { publicWarehouse } from "../../shared/warehouse";
import * as D from "../../shared/warehouseOperations";
import { warehouseStable, type WarehouseOperationsStore, type WarehouseOperationsTx, type WarehouseSubject, type StoredWarehouseQuote } from "./warehouseOperations";
type Row = Record<string, unknown>;
const parse = <T>(v: unknown): T => (typeof v === "string" ? JSON.parse(v) : v) as T;
function failure(): never { throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "倉庫作業commit未確認，請保存原operationKey查收據，不自動重送" }); }
function only(rows: Row[]): Row { if (rows.length !== 1) failure(); return rows[0]; }
export function createPostgresWarehouseOperationsStore(getDatabase: () => Promise<NodePgDatabase<any> | null>): WarehouseOperationsStore {
 return { async transaction(shipmentId, run) {
  const db = await getDatabase(); if (!db) failure();
  try { return await db.transaction(async tx => {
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
    subject = { shipment, packages: source, warehouseSnapshot: warehouse ? publicWarehouse(warehouse) : null, canEdit: !blocked, blockedReason: blocked ? "已有付款／憑證／核款／開票／出貨證據或倉庫不可用；請走受控帳務覆核，不直接改價" : null };
   }
   const ops: WarehouseOperationsTx = {
    subject,
    async authenticate(actor, warehouseId, permission) {
     const [user] = await tx.select().from(users).where(eq(users.id, actor.id)).for("share");
     if (!user?.isActive || actor.role === "ADMIN" && user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN", message: "帳號／管理權限已變更" });
     if (actor.role !== "MEMBER") {
      const roles = await q(sql`SELECT r.permissions FROM admin_role_assignments a JOIN admin_roles r ON r.id=a."roleId" WHERE a."userId"=${actor.id} AND r."isActive"=true`);
      const perms = new Set<string>([...user.permissions ?? [], ...roles.flatMap(r => parse<string[]>(r.permissions) ?? [])]);
      if (user.role !== "admin" && (!permission || !perms.has(permission) || warehouseId !== undefined && warehouseId !== null && !perms.has(`warehouse_scope:${warehouseId}`))) throw new TRPCError({ code: "FORBIDDEN", message: "缺作業權限或原倉庫範圍" });
     }
    },
    async ready() { const row = only(await q(sql`SELECT to_regclass('warehouse_operations_schema') marker, to_regclass('warehouse_operation_receipts') receipts, to_regclass('warehouse_inspection_snapshots') inspections, to_regclass('warehouse_inspection_tasks') tasks, to_regclass('warehouse_sea_quotes') quotes, to_regclass('warehouse_operation_photos') photos`)); if (Object.values(row).some(v => !v)) return false; return (await q(sql`SELECT version FROM warehouse_operations_schema WHERE id=1`))[0]?.version === 1; },
    async config() { const row = (await q(sql`SELECT dto FROM warehouse_operations_config WHERE id=1 FOR UPDATE`))[0]; return row ? D.warehouseConfigSchema.parse(parse(row.dto)) : D.defaultWarehouseConfig(); },
    async saveConfig(c, previous) { const row = only(await q(sql`INSERT INTO warehouse_operations_config(id,revision,dto) VALUES(1,${c.revision},${JSON.stringify(c)}::jsonb) ON CONFLICT(id) DO UPDATE SET revision=excluded.revision,dto=excluded.dto WHERE warehouse_operations_config.revision=${previous} RETURNING dto`)); if (warehouseStable(row.dto) !== warehouseStable(c)) failure(); },
    async receipt(actor, kind, key) { const row = (await q(sql`SELECT request_hash, dto FROM warehouse_operation_receipts WHERE actor_id=${actor.id} AND actor_role=${actor.role} AND kind=${kind} AND operation_key=${key}`))[0]; return row ? { hash: String(row.request_hash), receipt: parse(row.dto) } : null; },
    async saveReceipt(actor, row) { const saved = only(await q(sql`INSERT INTO warehouse_operation_receipts(actor_id,actor_role,kind,operation_key,request_hash,dto) VALUES(${actor.id},${actor.role},${row.receipt.kind},${row.receipt.operationKey},${row.hash},${JSON.stringify(row.receipt)}::jsonb) RETURNING dto`)); if (warehouseStable(saved.dto) !== warehouseStable(row.receipt)) failure(); },
    async inspection(id) { const row = (await q(sql`SELECT dto FROM warehouse_inspection_snapshots WHERE shipment_id=${id}`))[0]; return row ? parse<D.InspectionSnapshot>(row.dto) : null; },
    async saveInspection(id, snapshot) { only(await q(sql`INSERT INTO warehouse_inspection_snapshots(shipment_id,owner_id,dto) VALUES(${id},${snapshot.authorizedBy},${JSON.stringify(snapshot)}::jsonb) RETURNING shipment_id`)); },
    async tasks(id) { return (await q(sql`SELECT dto FROM warehouse_inspection_tasks WHERE shipment_id=${id} ORDER BY package_id FOR UPDATE`)).map(r => D.inspectionTaskSchema.parse(parse(r.dto))); },
    async saveTask(t, previous) { if (previous === null) only(await q(sql`INSERT INTO warehouse_inspection_tasks(shipment_id,package_id,revision,status,dto) VALUES(${t.shipmentId},${t.packageId},${t.revision},${t.status},${JSON.stringify(t)}::jsonb) RETURNING package_id`)); else only(await q(sql`UPDATE warehouse_inspection_tasks SET revision=${t.revision},status=${t.status},dto=${JSON.stringify(t)}::jsonb WHERE shipment_id=${t.shipmentId} AND package_id=${t.packageId} AND revision=${previous} RETURNING package_id`)); },
    async verifyPhotos(refs, packageId, warehouseId) { for (const ref of refs) { const row = (await q(sql`SELECT ref FROM warehouse_operation_photos WHERE ref=${ref} AND package_id=${packageId} AND warehouse_id=${warehouseId} AND provider_verified=true AND deleted_at IS NULL`))[0]; if (!row) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "照片缺可信provider metadata或不是本包／本倉，不能假完工" }); } },
    async savePhoto(fact) { await appendVerifiedWarehousePhoto(tx,fact); },
    async readPhoto(ref) { const row=(await q(sql`SELECT object_key,sha256,package_id,warehouse_id FROM warehouse_operation_photos WHERE ref=${ref} AND provider_verified=true AND deleted_at IS NULL`))[0];return row?{objectKey:String(row.object_key),sha256:String(row.sha256),packageId:Number(row.package_id),warehouseId:Number(row.warehouse_id)}:null; },
    async quote(id) { const row = (await q(sql`SELECT snapshot FROM warehouse_sea_quotes WHERE shipment_id=${id} ORDER BY quote_revision DESC LIMIT 1 FOR UPDATE`))[0]; return row ? parse<StoredWarehouseQuote>(row.snapshot) : null; },
    async saveQuote(row, previous) {
     if (row.dto.state === "ACCEPTED") { only(await q(sql`UPDATE warehouse_sea_quotes SET state='ACCEPTED',snapshot=${JSON.stringify(row)}::jsonb WHERE shipment_id=${row.dto.shipmentId} AND quote_revision=${previous} AND state='AWAITING_ACCEPTANCE' AND digest=${row.dto.digest} RETURNING shipment_id`)); }
     else { if (previous) await q(sql`UPDATE warehouse_sea_quotes SET state='SUPERSEDED',snapshot=jsonb_set(snapshot,'{dto,state}','"SUPERSEDED"'::jsonb) WHERE shipment_id=${row.dto.shipmentId} AND quote_revision=${previous} AND state='AWAITING_ACCEPTANCE'`); only(await q(sql`INSERT INTO warehouse_sea_quotes(shipment_id,quote_revision,state,digest,expires_at,snapshot) VALUES(${row.dto.shipmentId},${row.dto.quoteRevision},${row.dto.state},${row.dto.digest},${row.dto.expiresAt}::timestamptz,${JSON.stringify(row)}::jsonb) RETURNING shipment_id`)); }
    },
    async stageQuote(s, row) { const write = await updateShipmentLocked(tx, s.shipment.id, { totalCost: null, breakdownJson: { ...s.shipment.breakdownJson, warehouseQuote: { quoteRevision: row.dto.quoteRevision, state: "AWAITING_ACCEPTANCE", digest: row.dto.digest }, measurementStatus: "packing_required", requiresFinalPackingMeasurement: true } }, { expectedRevision: s.shipment.revision, expectedStatus: "PENDING_PAYMENT", actorUserId: row.measuredBy, source: "warehouse_quote_published", reason: row.dto.reason }); return write.after.revision; },
    async activateQuote(s, row, actor) {
     const r = row.settlement;
     const prior = s.shipment.breakdownJson as Record<string,unknown> | null;
     const remote = prior?.remoteDeliverySnapshot && typeof prior.remoteDeliverySnapshot==='object' ? prior.remoteDeliverySnapshot as Record<string,unknown> : {};
     const breakdown = { ...r.breakdown, remoteDeliverySnapshot:{...remote,customerQuote:r.breakdown.remoteFee,quoteStatus:'confirmed',quoteRevision:row.dto.quoteRevision}, warehouseSnapshot: row.warehouseSnapshot, warehouseQuote: { quoteRevision: row.dto.quoteRevision, state: "ACCEPTED", digest: row.dto.digest, acceptedBy: actor.id, acceptedAt: new Date().toISOString() }, packingVerification: { source: "warehouse_admin", actorUserId: row.measuredBy, warehouseId: s.shipment.warehouseId, measuredAt: row.dto.createdAt, note: row.dto.reason, confirmedRevision: s.shipment.revision + 1 } };
     const write = await updateShipmentLocked(tx, s.shipment.id, { totalCost: r.totalCost, totalWeight: r.totalActualWeight, totalCbm: r.totalCbm, totalCai: r.totalVolumetricCai, paymentMethod: "TRANSFER", paymentSurcharge: "0", breakdownJson: breakdown }, { expectedRevision: s.shipment.revision, expectedStatus: "PENDING_PAYMENT", actorUserId: actor.id, source: "warehouse_quote_accepted", reason: `本人接受報價v${row.dto.quoteRevision}` });
     const [payment] = await tx.insert(payments).values({ merchantTradeNo: `TRANSFER-${s.shipment.shipmentNo}`, userId: s.shipment.userId, relatedType: "shipment", relatedId: s.shipment.id, amount: String(r.totalCost), paymentMethod: "transfer", status: "pending" }).returning({ id: payments.id }); if (!payment) failure();
     return { revision: write.after.revision, paymentId: payment.id };
    },
    async notifyQuote(row, ownerId) {
     const key = `sea_quote:${row.dto.shipmentId}:${row.dto.quoteRevision}:${ownerId}`;
     only(await q(sql`INSERT INTO warehouse_quote_notification_keys(dedupe_key,shipment_id,quote_revision,owner_id) VALUES(${key},${row.dto.shipmentId},${row.dto.quoteRevision},${ownerId}) RETURNING dedupe_key`));
     const link = `/dashboard/sea-express-quote?shipmentId=${row.dto.shipmentId}`;
     const message = `海快報價第${row.dto.quoteRevision}版已備妥，請登入核對規格與費用並明示接受；通知不是已讀／已同意。`;
     const [notice] = await tx.insert(notifications).values({ userId: ownerId, title: "海快報價待確認", message, type: "shipment", link }).returning({ id: notifications.id }); if (!notice) failure();
     const [user] = await tx.select().from(users).where(eq(users.id, ownerId)).for("share");
     // Durable LINE outbox only, not existing dispatcher: explicit event unsupported until reviewed.
     only(await q(sql`INSERT INTO warehouse_quote_line_outbox(dedupe_key,notification_id,owner_id,line_user_id,message,web_link,app_link,status,retry_key) VALUES(${key},${notice.id},${ownerId},${user?.lineUserId ?? null},${message},${link},${`/sea-express-quote?shipmentId=${row.dto.shipmentId}`},'PENDING_CONFIGURATION',${row.dto.digest}) RETURNING dedupe_key`));
    },
    async audit(actor, subjectId, action, evidence) { only(await q(sql`INSERT INTO warehouse_operation_audit(actor_id,shipment_id,action,evidence) VALUES(${actor.id},${subjectId},${action},${JSON.stringify(evidence)}::jsonb) RETURNING id`)); },
   };
   return run(ops);
  }); } catch (error) { if (error instanceof TRPCError) throw error; failure(); }
 } };
}
/** Provider metadata bridge only. Ref is never accepted as photo proof merely because the client supplied it.
 * Call in an authorized warehouse upload TX AFTER a configured object provider confirms immutable upload.
 * This module neither sends provider requests nor reads provider credentials. */
export async function appendVerifiedWarehousePhoto(tx: Pick<NodePgDatabase<any>, "execute">, fact: { ref: string; packageId: number; warehouseId: number; objectKey: string; sha256: string; actorId: number; providerEvidence: string }) {
 if (!/^warehouse-photo:[A-Za-z0-9_-]{16,128}$/.test(fact.ref) || !/^[a-f0-9]{64}$/.test(fact.sha256) || !fact.objectKey || !fact.providerEvidence) throw new TRPCError({ code: "BAD_REQUEST", message: "可信照片證據不足" });
 const result = await tx.execute(sql`INSERT INTO warehouse_operation_photos(ref,package_id,warehouse_id,object_key,sha256,actor_id,provider_verified,provider_evidence) VALUES(${fact.ref},${fact.packageId},${fact.warehouseId},${fact.objectKey},${fact.sha256},${fact.actorId},true,${fact.providerEvidence}) RETURNING ref`); if (result.rows.length !== 1) failure();
}

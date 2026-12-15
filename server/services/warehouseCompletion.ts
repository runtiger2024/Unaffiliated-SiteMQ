import { TRPCError } from "@trpc/server";
import { and, asc, count, desc, eq, inArray, sql } from "drizzle-orm";
import { users, adminRoles, adminRoleAssignments, warehouses, packages, packageBoxes, shipmentBoxes, shipmentStatusEvents, shipments, activityLogs, type Shipment } from "../../drizzle/schema";
import { withTransaction } from "../db";
import { escapeLiteralLike } from "../../shared/packageSupplement";
import { pickingSubjectInput, pickingReceiptInput, pickingWriteInput, warehousePackageSearchInput, type PickingTask, type PickingWriteInput, type PickingReceipt } from "../../shared/warehouseCompletion";
import { lockShipmentRow, validateShipmentStatusSources, hasFullManualShipmentPayment } from "./shipmentCompletion";
import { readProofFinancialRows } from "./v414ProofEligibility";
import { readProofHistory, proofPayloadHash, appendProofEvent } from "./paymentProofHistory";
import { assertNoUnresolvedPaymentRefund } from "./paymentRefund";
import { decimalUnits, unitsDecimal } from "../../shared/mallV397Pricing";
import { lockSeaExpressFinancialContext } from "./seaExpressFinancialGuard";
import { hasOriginalReviewedShipmentPayment } from "./shipmentDeparturePayment";
import { z } from "zod";
import { warehouseShelfLocationSchema } from "./warehouseIntake";
export const warehouseShelfSearchInput = warehousePackageSearchInput.extend({
  keyword: z.string().trim().max(128).default(""),
  shelfKeyword: z.string().refine(v => !new RegExp("[\\p{Cc}\\p{Cf}\\u2028\\u2029]", "u").test(v), "貨架關鍵字不可含控制字元").transform(v => v.trim()).refine(v => Array.from(v).length <= 80, "貨架關鍵字最多 80 個字元").default(""),
  shelfFilter: z.enum(["all", "filled", "empty"]).default("all"),
  shelfExact: warehouseShelfLocationSchema.optional(),
  after: z.object({ createdAt: z.string().datetime(), id: z.number().int().positive() }).strict().optional(),
}).strict().refine(v => !!v.keyword || !!v.shelfKeyword || !!v.shelfExact || v.shelfFilter !== "all", "請輸入查詢字詞或選擇貨架篩選");
function fail(message: string, code: "FORBIDDEN" | "CONFLICT" | "PRECONDITION_FAILED" | "NOT_FOUND" | "SERVICE_UNAVAILABLE" = "PRECONDITION_FAILED"): never { throw new TRPCError({ code, message }); }
const parse = <T>(v: unknown): T => (typeof v === "string" ? JSON.parse(v) : v) as T;
const digest = (v: unknown) => proofPayloadHash(v);
type Tx = any;
export interface WarehousePackageSearchRow {
 id: number; warehouseId: number; trackingNumber: string; productName: string | null; quantity: number; status: string; userId: number; shipmentId: number | null;
 shipmentNo: string | null;
 shelfLocation?: string | null; warehouseRemark: string | null; warehouseImages: string[]; warehouseThumbnails: string[]; productImages: string[]; arrivedBoxesJson: unknown;
 billingCategory: string | null; modelNumber: string | null; spec: string | null; productUrl: string | null; note: string | null;
 createdAt: Date; updatedAt: Date; userName: string; userMemberNo: string; userEmail: string; userPhone: string;
 boxes: { id: number; boxNumber: number; length: number | null; width: number | null; height: number | null; weight: number | null; cbm: number | null; type: string; remark: string | null }[];
}
export interface WarehouseCompletionDependencies { transaction<T>(run: (tx: Tx) => Promise<T>): Promise<T> }
/** Always reads persisted active user, active assigned roles and exact warehouse scope.
 * Shared locks serialize concurrent revocation; no role/owner/verified assertion comes from body. */
export async function authorizeWarehouseCompletion(tx: Tx, actorId: number, warehouseId: number, write = false) {
  const [user] = await tx.select().from(users).where(eq(users.id, actorId)).for("share");
  if (!user?.isActive) fail("此帳號已停用，請聯絡管理員", "FORBIDDEN");
  const roles = await tx.select({ permissions: adminRoles.permissions }).from(adminRoleAssignments).innerJoin(adminRoles, eq(adminRoles.id, adminRoleAssignments.roleId)).where(and(eq(adminRoleAssignments.userId, actorId), eq(adminRoles.isActive, true))).for("share");
  const permissions = new Set<string>([...(user.permissions ?? []), ...roles.flatMap((r: {permissions: string[] | null}) => r.permissions ?? [])]);
  const full = user.role === "admin" || permissions.has("super_admin");
  const moduleAllowed = write ? permissions.has("warehouse_scan") || permissions.has("shipments") : ["warehouse_find", "warehouse_scan", "packages"].some(p => permissions.has(p));
  if (!full && (!moduleAllowed || !permissions.has(`warehouse_scope:${warehouseId}`))) fail("您目前沒有此倉的查件或作業權限，請重新確認職務", "FORBIDDEN");
  const [warehouse] = await tx.select().from(warehouses).where(eq(warehouses.id, warehouseId)).for("share");
  if (!warehouse?.isActive) fail("此倉已停用，請重新選擇作業倉");
  return { user, full, permissions, warehouse };
}
/** Literal %, _ and backslash remain search text, never wildcard syntax. */
export function warehousePackageSearchWhere(input: ReturnType<typeof warehousePackageSearchInput.parse> & { shelfKeyword?: string; shelfFilter?: "all" | "filled" | "empty"; shelfExact?: string }) {
  const p = `%${escapeLiteralLike(input.keyword)}%`;
  const tracking = sql`${packages.trackingNumber} ILIKE ${p} ESCAPE '\\'`;
  const member = sql`${users.memberNo} ILIKE ${p} ESCAPE '\\'`;
  const name = sql`${users.name} ILIKE ${p} ESCAPE '\\'`;
  const filled = sql`NULLIF(BTRIM(${packages.shelfLocation}), '') IS NOT NULL`;
  return and(eq(packages.warehouseId, input.warehouseId), input.keyword ? input.field === "tracking" ? tracking : input.field === "memberNo" ? member : input.field === "name" ? name : sql`(${tracking} OR ${member} OR ${name})` : undefined,
    input.shelfKeyword ? sql`${packages.shelfLocation} ILIKE ${`%${escapeLiteralLike(input.shelfKeyword)}%`} ESCAPE '\\'` : undefined,
    input.shelfFilter === "filled" ? filled : input.shelfFilter === "empty" ? sql`NULLIF(BTRIM(${packages.shelfLocation}), '') IS NULL` : undefined,
    input.shelfExact === undefined ? undefined : eq(packages.shelfLocation, input.shelfExact));
}
async function queryPackages(tx: Tx, actorId: number, raw: unknown) {
  const input = warehouseShelfSearchInput.parse(raw);
  const actor = await authorizeWarehouseCompletion(tx, actorId, input.warehouseId);
  const where = warehousePackageSearchWhere(input);
  const selection = { id: packages.id, warehouseId: packages.warehouseId, trackingNumber: packages.trackingNumber, productName: packages.productName, quantity: packages.quantity, status: packages.status, userId: packages.userId, shipmentId: packages.shipmentId, warehouseRemark: packages.warehouseRemark, shelfLocation: packages.shelfLocation, warehouseImages: packages.warehouseImages, warehouseThumbnails: packages.warehouseThumbnails, productImages: packages.productImages, arrivedBoxesJson: packages.arrivedBoxesJson, billingCategory: packages.billingCategory, modelNumber: packages.modelNumber, spec: packages.spec, productUrl: packages.productUrl, note: packages.note, createdAt: packages.createdAt, updatedAt: packages.updatedAt, userName: users.name, userMemberNo: users.memberNo };
  const pageWhere = input.after ? and(where, sql`(${packages.createdAt} < ${new Date(input.after.createdAt)} OR (${packages.createdAt} = ${new Date(input.after.createdAt)} AND ${packages.id} > ${input.after.id}))`) : where;
  const data = await tx.select({ ...selection, shipmentNo: shipments.shipmentNo }).from(packages).leftJoin(users, eq(packages.userId, users.id)).leftJoin(shipments, and(eq(packages.shipmentId, shipments.id), eq(packages.warehouseId, shipments.warehouseId))).where(pageWhere).orderBy(desc(packages.createdAt), asc(packages.id)).limit(input.limit).offset(input.after ? 0 : (input.page - 1) * input.limit);
  const totals = await tx.select({ count: count() }).from(packages).leftJoin(users, eq(packages.userId, users.id)).where(where);
  const suggestions = await tx.selectDistinct({ location: packages.shelfLocation }).from(packages).leftJoin(users, eq(packages.userId, users.id)).where(and(where, sql`NULLIF(BTRIM(${packages.shelfLocation}), '') IS NOT NULL`)).orderBy(asc(packages.shelfLocation)).limit(20);
  const boxes = data.length ? await tx.select().from(packageBoxes).where(inArray(packageBoxes.packageId, data.map((r: {id: number}) => r.id))).orderBy(asc(packageBoxes.packageId), asc(packageBoxes.boxNumber), asc(packageBoxes.id)) : [];
  // Transaction-time scope already locked. No lookup by member returning a different warehouse.
  const total = Number(totals[0]?.count ?? 0);
  const rows: WarehousePackageSearchRow[] = data.map((r: any) => ({ ...r, userName: r.userName ?? "待會員認領", userMemberNo: r.userMemberNo ?? "", userEmail: "", userPhone: "", warehouseImages: r.warehouseImages ?? [], warehouseThumbnails: r.warehouseThumbnails ?? [], productImages: r.productImages ?? [], boxes: boxes.filter((b: any) => b.packageId === r.id) }));
  return { data: rows, total, page: input.page, limit: input.limit, hasMore: input.page * input.limit < total, shelfSuggestions: suggestions.map((r: { location: string }) => r.location), nextCursor: data.length ? { createdAt: data.at(-1).createdAt.toISOString(), id: data.at(-1).id } : null, warehouse: { id: Number(actor.warehouse.id), code: String(actor.warehouse.code), name: String(actor.warehouse.name) } };
}
async function q(tx: Tx, statement: ReturnType<typeof sql>): Promise<any[]> { return (await tx.execute(statement)).rows; }
async function ready(tx: Tx) {
  const [r] = await q(tx, sql`SELECT to_regclass('warehouse_picking_tasks') tasks, to_regclass('warehouse_picking_receipts') receipts, to_regclass('warehouse_picking_audit') audit`);
  if (!r || !r.tasks || !r.receipts || !r.audit) fail("揀貨紀錄尚未完成資料庫準備，請聯絡管理員");
}
async function task(tx: Tx, shipmentId: number): Promise<PickingTask | null> {
  const [r] = await q(tx, sql`SELECT dto FROM warehouse_picking_tasks WHERE shipment_id=${shipmentId} FOR UPDATE`);
  return r ? parse<PickingTask>(r.dto) : null;
}
async function receipt(tx: Tx, actorId: number, warehouseId: number, shipmentId: number, operationKey: string) {
  const [r] = await q(tx, sql`SELECT request_hash,dto FROM warehouse_picking_receipts WHERE actor_id=${actorId} AND warehouse_id=${warehouseId} AND shipment_id=${shipmentId} AND operation_key=${operationKey}`);
  return r ? { hash: String(r.request_hash), value: parse<PickingReceipt>(r.dto) } : null;
}
function single(rows: any[]) { if (rows.length !== 1) fail("作業結果未確認，請查詢上次操作結果，不要重送", "SERVICE_UNAVAILABLE"); return rows[0]; }
/** Parent shipment -> payments ASC -> invoices ASC -> transfers ASC -> original sources.
 * Validate actual original APPROVED proof/manual audit, exact cents and refund journal, not status alone. */
async function subject(tx: Tx, shipment: Shipment, warehouseId: number, dispatch = false) {
  if (shipment.warehouseId !== warehouseId) fail("找不到此倉的集運單", "NOT_FOUND");
  if (!["PENDING", "OCEAN_EXPRESS"].includes(shipment.status) || !dispatch && (shipment.loadingDate || shipment.containerDate) || shipment.completedAt || shipment.deliveredAt) fail("此單已出庫、裝櫃或尚未核款，不能建立或更新揀貨");
  const sea = await lockSeaExpressFinancialContext(tx, shipment.id, { role: "MEMBER", id: shipment.userId });
  const financial = sea ? { payments: sea.payments, invoices: sea.invoices, transfers: sea.transfers, intents: [] } : await readProofFinancialRows(tx, shipment, true);
  financial.payments.forEach(assertNoUnresolvedPaymentRefund);
  const history = await readProofHistory(tx, { kind: "SHIPMENT", id: shipment.id });
  const latest = history.at(-1);
  const { assertOriginalCashPaidTx } = await import("./cashFundingIntegration");
  const cashFunding = await assertOriginalCashPaidTx(tx,shipment,financial.payments,financial.transfers,history);
  const coinPaid=await (await import("./shipmentCoinZeroFunding")).readShipmentZeroCoinPaidTx(tx,shipment,financial.payments);
  const couponPaid=coinPaid?null:await (await import("./shipmentCouponFunding")).readShipmentZeroCouponPaidTx(tx,shipment,financial.payments);
  const proof = latest?.eventType === "APPROVED" && latest.createdAt <= new Date() && /^[a-f0-9]{64}$/.test(latest.requestHash) && !!latest.operationKey ? latest : null;
  const cents = (v: unknown) => decimalUnits(String(v), 2, 10);
  let approved = false;
  try {
    const due = cents(shipment.totalCost) + cents(shipment.paymentSurcharge ?? "0");
    const paid = financial.payments;
    const audits = paid.length ? await tx.select().from(activityLogs).where(and(eq(activityLogs.action, "UPDATE_PAYMENT_STATUS"), inArray(activityLogs.targetId, paid.map(p => String(p.id))))).for("share") : [];
    if (due <= BigInt(0)&&!couponPaid&&!coinPaid || paid.some(p => p.userId !== shipment.userId || p.relatedId !== shipment.id || p.relatedType !== "shipment" || p.status !== "paid" || !p.paymentDate || !Number.isFinite(p.paymentDate.getTime()) || p.paymentDate > new Date() || cents(p.refundAmount ?? "0") !== BigInt(0))) fail("尚未取得完整核款紀錄，請回原核款流程確認");
    if (paid.length) {
      if (paid.reduce((n, p) => n + cents(p.amount), BigInt(0)) !== due) fail("本單核款金額尚未完整，不能揀貨");
      approved = !!coinPaid || !!couponPaid || cashFunding.kind !== "NONE" || hasFullManualShipmentPayment(shipment, paid, financial.transfers, audits);
      if (!approved && proof && paid.length === 1 && proof.createdAt.getTime() === paid[0].paymentDate!.getTime()) {
        const p = paid[0];
        if (p.paymentMethod === "transfer") approved = !!sea && !!proof.actorUserId && proof.actorUserId > 0;
        else {
          const gateway = p.paymentGateway, trade = gateway === "ecpay" ? p.ecpayTradeNo : gateway === "newebpay" ? p.newebpayTradeNo : gateway === "sinopac" ? p.sinopacPayToken : null;
          approved = proof.actorUserId === null && !!trade && proof.operationKey === `service:provider_paid:${p.id}` && proof.requestHash === proofPayloadHash({ type: "APPROVED", paymentId: p.id, evidence: { kind: "verified_provider", providerTradeNo: trade, amount: unitsDecimal(cents(p.amount), 2) } });
        }
      }
      if (!approved && !sea) {
        const reviews = await tx.select().from(shipmentStatusEvents).where(and(eq(shipmentStatusEvents.shipmentId, shipment.id), eq(shipmentStatusEvents.source, "admin_payment_review"), eq(shipmentStatusEvents.action, "STATUS_CHANGE"))).orderBy(asc(shipmentStatusEvents.id)).for("share");
        approved = hasOriginalReviewedShipmentPayment(shipment, paid, history, reviews);
      }
    } else approved = !dispatch && shipment.paymentMethod === "TRANSFER" && !!proof?.actorUserId && !!proof.proofUrl && proof.proofUrl === shipment.paymentProof;
  } catch (e) { if (e instanceof TRPCError) throw e; approved = false; }
  if (!approved) fail("尚未取得原核款證據，請回集運單核款流程確認");
  if (!sea) await validateShipmentStatusSources(tx, shipment);
  const parcels = await tx.select().from(packages).where(eq(packages.shipmentId, shipment.id)).orderBy(asc(packages.id)).for("update");
  const boxes = await tx.select().from(shipmentBoxes).where(eq(shipmentBoxes.shipmentId, shipment.id)).orderBy(asc(shipmentBoxes.id)).for("share");
  // The original create route reserves parcels as SHIPPED before payment;
  // this is membership compatibility, never physical picking evidence.
  if (!parcels.length || parcels.length !== shipment.packageCount || parcels.some((p: any) => p.userId !== shipment.userId || p.warehouseId !== warehouseId || !["IN_SHIPMENT", "SHIPPED"].includes(p.status) || ["pending_info", "pending_review", "rejected"].includes(p.claimReviewStatus ?? "")) || !boxes.length || boxes.some((b: any) => !parcels.some((p: any) => p.id === b.packageId) || b.sourceBoxNumber < 1 || !b.shipmentBoxNo?.trim()) || parcels.some((p: any) => !boxes.some((b: any) => b.packageId === p.id)) || new Set(boxes.map((b: any) => b.shipmentBoxNo)).size !== boxes.length) fail("原箱或包裹資料不完整，請先核對，不會自動補箱");
  return { parcels, boxes, hash: digest({ ownerId: shipment.userId, warehouseId, parcels: parcels.map((p: any) => ({ id: p.id, trackingNumber: p.trackingNumber })), boxes: boxes.map((b: any) => ({ id: b.id, packageId: b.packageId, sourceBoxNumber: b.sourceBoxNumber, label: b.shipmentBoxNo })) }) };
}
function assertSnapshot(t: PickingTask, shipment: Shipment, original: Awaited<ReturnType<typeof subject>>) {
  if (t.ownerId !== shipment.userId || t.warehouseId !== shipment.warehouseId || t.snapshotHash !== original.hash || !Number.isSafeInteger(t.parentRevision) || t.parentRevision < 1 || t.parentRevision > shipment.revision) fail("原單或原箱資料已更新，請重新核對並由管理員處理", "CONFLICT");
  if (!Array.isArray(t.boxes) || t.boxes.length !== original.boxes.length || new Set(t.boxes.map(b => b.boxId)).size !== t.boxes.length || t.boxes.some(b => {
    const originalBox = original.boxes.find((v: any) => v.id === b.boxId);
    const parcel = original.parcels.find((v: any) => v.id === b.packageId);
    return !originalBox || !parcel || originalBox.packageId !== b.packageId || originalBox.sourceBoxNumber !== b.sourceBoxNumber || originalBox.shipmentBoxNo !== b.label || parcel.trackingNumber !== b.trackingNumber;
  })) fail("揀貨清單與原箱對照不一致，請由管理員核對", "CONFLICT");
}
function physicalEvidence(b: PickingTask["boxes"][number]) {
  return b.state === "CONFIRMED" && ["SCAN", "MANUAL"].includes(b.method ?? "") && Number.isSafeInteger(b.actorId) && b.actorId! > 0 && !!b.checkedAt && Number.isFinite(Date.parse(b.checkedAt)) && Date.parse(b.checkedAt) <= Date.now() && (b.method !== "MANUAL" || (b.reason?.trim().length ?? 0) >= 4);
}
export function applyPickingAction(t: PickingTask, input: PickingWriteInput, actorId: number, at: string): PickingTask {
  const next: PickingTask = structuredClone(t);
  if (t.state !== "OPEN") fail("揀貨已完成，不能改寫紀錄", "CONFLICT");
  if (input.action === "COMPLETE") {
    if (!t.boxes.length || t.boxes.some(b => !physicalEvidence(b))) fail("還有未核對或缺件的箱子，不能完成揀貨");
    next.state = "COMPLETED"; next.completedAt = at; next.completedBy = actorId;
  } else {
    const box = next.boxes.find(b => b.boxId === input.boxId);
    if (!box) fail("此箱不屬於本單，請重新選擇", "NOT_FOUND");
    if (input.action === "SCAN" && input.scannedCode !== box.label) fail("掃描結果與所選原箱不符，請重新核對");
    if (input.action === "MANUAL_CONFIRM" && (!input.physicallyChecked || !input.reason)) fail("請明確核對實物並留下說明");
    if (input.action === "MISSING" && !input.reason) fail("請填寫缺件情況");
    box.state = input.action === "MISSING" ? "MISSING" : "CONFIRMED";
    box.method = input.action === "SCAN" ? "SCAN" : input.action === "MANUAL_CONFIRM" ? "MANUAL" : null;
    box.actorId = actorId; box.checkedAt = at; box.reason = input.reason ?? null;
  }
  next.revision++; return next;
}
export async function assertWarehousePickingCompletedTx(tx: Tx, shipment: Shipment, actorId: number): Promise<void> {
  if (shipment.warehouseId === null) fail("此單尚未確認原倉，不能放行出庫");
  await authorizeWarehouseCompletion(tx, actorId, shipment.warehouseId, true);
  await ready(tx); const original = await subject(tx, shipment, shipment.warehouseId); const t = await task(tx, shipment.id);
  if (!t) fail("請先建立逐箱揀貨並核對全部實物");
  assertSnapshot(t, shipment, original);
  if (t.state !== "COMPLETED" || !t.completedAt || !t.completedBy || t.boxes.some(b => !physicalEvidence(b))) fail("揀貨尚未全部完成，請先確認每一箱");
  // No shipment/package/logistics update. Caller retains the original status writer in THIS transaction.
}
/** Existing logistics workflow does not manufacture or mandate a new picking task.
 * Still validates original payment/source/warehouse and all existing physical work.
 * Caller holds the parent lock, serializing task CREATE with this absence check. */
export async function assertWarehouseShipmentDepartureTx(tx: Tx, shipment: Shipment, actorId: number): Promise<void> {
  if (shipment.warehouseId === null) fail("此單尚未確認原倉，不能放行出庫");
  await authorizeWarehouseCompletion(tx, actorId, shipment.warehouseId, true);
  await ready(tx);
  const original = await subject(tx, shipment, shipment.warehouseId, true);
  const existing = await task(tx, shipment.id);
  if (!existing) return;
  assertSnapshot(existing, shipment, original);
  if (existing.state !== "COMPLETED" || !existing.completedAt || !existing.completedBy || existing.boxes.some(b => !physicalEvidence(b))) fail("揀貨尚未全部完成，請先確認每一箱");
}
/** SERVER ONLY original callback/query hook. Integrator invokes only after existing
 * authenticated provider adapter has validated the original trade+exact amount.
 * No public route, verified boolean, client proof or actor override exists. Caller holds
 * shipment -> payments locks and has just saved paid/paymentDate in the SAME transaction. */
export async function captureWarehouseOriginalProviderPaidTx(tx: Tx, shipment: Shipment, payment: typeof import("../../drizzle/schema").payments.$inferSelect, original: { gateway: "ecpay" | "newebpay" | "sinopac"; merchantTradeNo: string; providerTradeNo: string; amount: string | number }) {
  const storedTrade = original.gateway === "ecpay" ? payment.ecpayTradeNo : original.gateway === "newebpay" ? payment.newebpayTradeNo : payment.sinopacPayToken;
  if (payment.relatedType !== "shipment" || payment.relatedId !== shipment.id || payment.userId !== shipment.userId || payment.status !== "paid" || !payment.paymentDate || payment.paymentDate > new Date() || payment.paymentGateway !== original.gateway || payment.merchantTradeNo !== original.merchantTradeNo || !original.providerTradeNo || storedTrade !== original.providerTradeNo || decimalUnits(String(original.amount), 2, 10) !== decimalUnits(payment.amount, 2, 10)) fail("原線上核款來源與本單不一致");
  const amount = unitsDecimal(decimalUnits(payment.amount, 2, 10), 2);
  const operationKey = `service:provider_paid:${payment.id}`;
  const requestHash = proofPayloadHash({ type: "APPROVED", paymentId: payment.id, evidence: { kind: "verified_provider", providerTradeNo: original.providerTradeNo, amount } });
  const history = await readProofHistory(tx, { kind: "SHIPMENT", id: shipment.id });
  const prior = history.find(e => e.operationKey === operationKey);
  if (prior) { if (prior.eventType !== "APPROVED" || prior.actorUserId !== null || prior.requestHash !== requestHash || prior.createdAt.getTime() !== payment.paymentDate.getTime()) fail("原核款收據不一致", "CONFLICT"); return { created: false, originalApproval: false, proofEvent: prior }; }
  const proofEvent = await appendProofEvent(tx, { kind: "SHIPMENT", id: shipment.id }, { eventType: "APPROVED", actorUserId: null, operationKey, requestHash, createdAt: payment.paymentDate });
  return { created: true, originalApproval: !history.some(e => e.eventType === "APPROVED"), proofEvent };
}
export function createWarehouseCompletionService(deps: WarehouseCompletionDependencies = { transaction: run => withTransaction(run) }) {
  return {
    searchPackages: (actorId: number, input: unknown) => deps.transaction(tx => queryPackages(tx, actorId, input)),
    findPickingShipment: (actorId: number, input: { warehouseId: number; shipmentNo: string }) => deps.transaction(async tx => {
      await authorizeWarehouseCompletion(tx, actorId, input.warehouseId, true);
      const rows = await tx.select({ id: shipments.id, shipmentNo: shipments.shipmentNo }).from(shipments).where(and(eq(shipments.warehouseId, input.warehouseId), eq(shipments.shipmentNo, input.shipmentNo.trim()))).limit(2);
      if (rows.length !== 1) fail("找不到此倉的集運單，請核對單號", "NOT_FOUND");
      return { shipmentId: Number(rows[0].id), shipmentNo: String(rows[0].shipmentNo) };
    }),
    warehouses: (actorId: number) => deps.transaction(async tx => {
      const rows = await tx.select().from(warehouses).where(eq(warehouses.isActive, true)).orderBy(asc(warehouses.code));
      const output = [];
      for (const w of rows) {
        try { await authorizeWarehouseCompletion(tx, actorId, w.id); output.push({ id: w.id, name: w.name, code: w.code }); }
        catch (e) {
          if (!(e instanceof TRPCError) || e.code !== "FORBIDDEN") throw e;
          try { await authorizeWarehouseCompletion(tx, actorId, w.id, true); output.push({ id: w.id, name: w.name, code: w.code }); }
          catch (writeError) { if (!(writeError instanceof TRPCError) || writeError.code !== "FORBIDDEN") throw writeError; }
        }
      }
      return output;
    }),
    detail: (actorId: number, raw: unknown) => deps.transaction(async tx => {
      const input = pickingSubjectInput.parse(raw); const s = await lockShipmentRow(tx, input.shipmentId);
      await authorizeWarehouseCompletion(tx, actorId, input.warehouseId, true);
      if (s.warehouseId !== input.warehouseId) fail("找不到此倉的集運單", "NOT_FOUND");
      await ready(tx);
      const original = await subject(tx, s, input.warehouseId); const t = await task(tx, s.id); if (t) assertSnapshot(t, s, original);
      return { shipmentId: s.id, shipmentNo: s.shipmentNo ?? "", warehouseId: s.warehouseId, shipmentRevision: s.revision, task: t, boxCount: original.boxes.length, packages: original.parcels.map((p: any) => ({ packageId: p.id, trackingNumber: p.trackingNumber, shelfLocation: p.shelfLocation ?? null })) };
    }),
    receipt: (actorId: number, raw: unknown) => deps.transaction(async tx => {
      const input = pickingReceiptInput.parse(raw); const s = await lockShipmentRow(tx, input.shipmentId);
      await authorizeWarehouseCompletion(tx, actorId, input.warehouseId, true);
      if (s.warehouseId !== input.warehouseId) fail("找不到此倉的集運單", "NOT_FOUND");
      await ready(tx); const prior = await receipt(tx, actorId, input.warehouseId, s.id, input.operationKey);
      return prior ? { state: "CONFIRMED" as const, receipt: { ...prior.value, replayed: true } } : { state: "UNKNOWN" as const, receipt: null };
    }),
    write: (actorId: number, raw: unknown) => deps.transaction(async tx => {
      const input = pickingWriteInput.parse(raw); const s = await lockShipmentRow(tx, input.shipmentId);
      await authorizeWarehouseCompletion(tx, actorId, input.warehouseId, true);
      if (s.warehouseId !== input.warehouseId) fail("找不到此倉的集運單", "NOT_FOUND");
      await ready(tx); const requestHash = digest(input); const prior = await receipt(tx, actorId, input.warehouseId, s.id, input.operationKey);
      // Receipt recovery remains possible after dispatch; never mutates or resends physical work.
      if (prior) { if (prior.hash !== requestHash) fail("同一筆操作內容不同，請查詢原結果", "CONFLICT"); return { ...prior.value, replayed: true }; }
      const original = await subject(tx, s, input.warehouseId);
      if (s.revision !== input.expectedRevision) fail("集運單已更新，請重新讀取", "CONFLICT");
      const before = await task(tx, s.id); if ((before?.revision ?? 0) !== input.expectedTaskRevision) fail("揀貨資料已更新，請重新讀取", "CONFLICT");
      const at = new Date().toISOString(); let after: PickingTask;
      if (input.action === "CREATE") {
        if (before) fail("本單已有揀貨任務，請重新讀取", "CONFLICT");
        after = { shipmentId: s.id, shipmentNo: s.shipmentNo ?? "", ownerId: s.userId, warehouseId: input.warehouseId, parentRevision: s.revision, revision: 1, snapshotHash: original.hash, state: "OPEN", boxes: original.boxes.map((b: any) => ({ boxId: b.id, packageId: b.packageId, trackingNumber: original.parcels.find((p: any) => p.id === b.packageId).trackingNumber, sourceBoxNumber: b.sourceBoxNumber, label: b.shipmentBoxNo, state: "PENDING", method: null, actorId: null, checkedAt: null, reason: null })), createdBy: actorId, createdAt: at, completedAt: null, completedBy: null };
        single(await q(tx, sql`INSERT INTO warehouse_picking_tasks(shipment_id,owner_id,warehouse_id,parent_revision,revision,state,dto) VALUES(${s.id},${s.userId},${input.warehouseId},${s.revision},1,'OPEN',${JSON.stringify(after)}::jsonb) RETURNING shipment_id`));
      } else {
        if (!before) fail("請先建立逐箱揀貨任務");
        assertSnapshot(before, s, original); after = applyPickingAction(before, input, actorId, at); after.parentRevision = s.revision;
        single(await q(tx, sql`UPDATE warehouse_picking_tasks SET parent_revision=${s.revision},revision=${after.revision},state=${after.state},dto=${JSON.stringify(after)}::jsonb WHERE shipment_id=${s.id} AND owner_id=${s.userId} AND warehouse_id=${input.warehouseId} AND revision=${before.revision} RETURNING shipment_id`));
      }
      const result: PickingReceipt = { state: "CONFIRMED", task: after, committedAt: at, replayed: false };
      single(await q(tx, sql`INSERT INTO warehouse_picking_audit(actor_id,shipment_id,owner_id,warehouse_id,operation_key,action,revision,evidence) VALUES(${actorId},${s.id},${s.userId},${input.warehouseId},${input.operationKey},${input.action},${after.revision},${JSON.stringify({ requestHash, before, after })}::jsonb) RETURNING id`));
      single(await q(tx, sql`INSERT INTO warehouse_picking_receipts(actor_id,warehouse_id,shipment_id,operation_key,request_hash,dto) VALUES(${actorId},${input.warehouseId},${s.id},${input.operationKey},${requestHash},${JSON.stringify(result)}::jsonb) RETURNING shipment_id`));
      return result;
    }),
  };
}
export const warehouseCompletionService = createWarehouseCompletionService();
// No environment, schema bootstrap, provider dispatch, timer or native call in this module.

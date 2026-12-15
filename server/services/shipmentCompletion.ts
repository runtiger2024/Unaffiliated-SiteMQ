import { TRPCError } from "@trpc/server";
import { createHash } from "node:crypto";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { activityLogs, bankTransfers, notificationOutbox, notifications, packages, payments, shipmentBoxes, shipmentStatusEvents, shipments, users, warehouses, type Shipment, type Package, type Payment, type BankTransfer, type ActivityLog, type ShipmentBox } from "../../drizzle/schema";
import { getDb, getUserPermissions, withTransaction } from "../db";
import { assertLockedPackageSource, lockPackageSourceParents } from "./packageSourceSafety";
import { assertShipmentCompletionEligible } from "../../shared/mallV397Lifecycle";
import { shipmentCompletionInputSchema, type ShipmentCompletionInput, type ShipmentCompletionView, type ShipmentCompletionReason, type ShipmentCompletionResultDTO } from "../../shared/shipmentCompletion";
import { decimalUnits, unitsDecimal } from "../../shared/mallV397Pricing";
import { captureShipmentAgentRewardDelivery } from "./agentRewardBusinessBridge";
import { releaseShipmentOrdinaryReferralReward } from "./ordinaryReferralRewardBusinessBridge";
import { readProofHistory, proofPayloadHash, type ProofEvent } from "./paymentProofHistory";
export type ShipmentTx = Pick<NonNullable<Awaited<ReturnType<typeof getDb>>>, "select" | "insert" | "update" | "execute">;
export interface ShipmentActor { id: number; role: "MEMBER" | "STAFF" }
const conflict = (message: string) => new TRPCError({ code: "CONFLICT", message });
export async function authorizeShipmentActor(actor: ShipmentActor): Promise<void> {
  if (!Number.isSafeInteger(actor.id) || actor.id <= 0) throw new TRPCError({ code: "UNAUTHORIZED" });
  if (actor.role === "STAFF") {
    const grants = await getUserPermissions(actor.id);
    if (!grants.includes("shipments") && !grants.includes("super_admin")) throw new TRPCError({ code: "FORBIDDEN", message: "SHIPMENT_COMPLETION_FORBIDDEN" });
  }
}
function owns(row: Shipment, actor: ShipmentActor) {
  if (actor.role === "MEMBER" && row.userId !== actor.id) throw new TRPCError({ code: "NOT_FOUND", message: "集運單不存在" });
}
/** Existing totalCost is real. Accept only its ordinary exact cent representation; never round historical data or use floating arithmetic. */
function cents(value: string | number | null): bigint {
  if (value === null) throw new Error("MISSING_AMOUNT");
  return decimalUnits(String(value), 2);
}
export function hasFullManualShipmentPayment(row: Pick<Shipment, "id" | "userId" | "totalCost" | "paymentMethod" | "paymentSurcharge">, paid: readonly Payment[], transfers: readonly BankTransfer[], audits: readonly ActivityLog[]): boolean {
  try {
    if (row.paymentMethod !== "TRANSFER") return false;
    const due = cents(row.totalCost) + cents(row.paymentSurcharge ?? "0");
    if (due <= BigInt(0)) return false; // No manufactured zero-charge/manual historical approval.
    const accepted = paid.filter(p => p.relatedType === "shipment" && p.relatedId === row.id && p.userId === row.userId && p.paymentMethod === "transfer" && p.status === "paid" && p.paymentDate && cents(p.refundAmount ?? "0") === BigInt(0));
    if (!accepted.length) return false;
    let total = BigInt(0);
    for (const p of accepted) {
      const amount = cents(p.amount);
      if (amount <= BigInt(0)) return false;
      const reviewedTransfer = transfers.some(t => t.paymentId === p.id && t.userId === row.userId && t.status === "approved" && t.reviewedBy !== null && t.reviewedBy > 0 && t.reviewedAt && t.reviewedAt <= p.paymentDate! && cents(t.amount) === amount);
      const manualAudit = audits.some(a => a.action === "UPDATE_PAYMENT_STATUS" && a.targetId === String(p.id) && a.details === "status:paid" && a.userId > 0 && a.createdAt >= p.paymentDate!);
      if (!reviewedTransfer && !manualAudit) return false;
      total += amount;
    }
    return total === due;
  } catch { return false; }
}
/** Original locked APPROVED evidence for sea/non-sea manual or verified online payment.
 * No historical paid-only or arbitrary client proof bypasses full exact order payment. */
export function hasFullOriginalShipmentPayment(row: Shipment, paid: readonly Payment[], proofs: readonly ProofEvent[]): boolean {
  try {
    if (paid.length !== 1) return false;
    const p = paid[0], due = cents(row.totalCost) + cents(row.paymentSurcharge ?? "0");
    if (due <= BigInt(0) || p.relatedType !== "shipment" || p.relatedId !== row.id || p.userId !== row.userId || p.status !== "paid" || !p.paymentDate || !Number.isFinite(p.paymentDate.getTime()) || p.paymentDate > new Date() || cents(p.refundAmount ?? "0") !== BigInt(0) || cents(p.amount) !== due) return false;
    return proofs.some(proof => {
      if (proof.shipmentId !== row.id || proof.eventType !== "APPROVED" || proof.createdAt.getTime() !== p.paymentDate!.getTime() || !proof.operationKey || !/^[a-f0-9]{64}$/.test(proof.requestHash)) return false;
      if (p.paymentMethod === "transfer") return Number.isSafeInteger(proof.actorUserId) && proof.actorUserId! > 0;
      const gateway = p.paymentGateway, trade = gateway === "ecpay" ? p.ecpayTradeNo : gateway === "newebpay" ? p.newebpayTradeNo : gateway === "sinopac" ? p.sinopacPayToken : null;
      return !!trade && proof.actorUserId === null && proof.operationKey === `service:provider_paid:${p.id}` && proof.requestHash === proofPayloadHash({ type: "APPROVED", paymentId: p.id, evidence: { kind: "verified_provider", providerTradeNo: trade, amount: unitsDecimal(cents(p.amount), 2) } });
    });
  } catch { return false; }
}
export function isTaiwanShipmentLastMile(row: Pick<Shipment, "carrierType" | "shippingAddress">): boolean {
  return ["專車派送", "宅配"].includes(row.carrierType ?? "") && Boolean(row.shippingAddress.trim());
}
export function hasShipmentWarehouseEvidence(row: Shipment, parcels: readonly Package[], boxes: readonly ShipmentBox[]): boolean {
  if (row.warehouseId === null || !parcels.length || parcels.length !== row.packageCount || !boxes.length) return false;
  if (parcels.some(p => p.shipmentId !== row.id || p.userId !== row.userId || p.warehouseId !== row.warehouseId || !["SHIPPED", "IN_SHIPMENT", "DELIVERED"].includes(p.status))) return false;
  if (boxes.some(b => b.shipmentId !== row.id || !parcels.some(p => p.id === b.packageId) || b.sourceBoxNumber < 1 || !(b.length !== null && b.length > 0 && b.width !== null && b.width > 0 && b.height !== null && b.height > 0 && b.weight !== null && b.weight > 0))) return false;
  if (parcels.some(p => !boxes.some(b => b.packageId === p.id))) return false;
  if ((row.sourceOrderId !== null || row.sourceOrderItemId !== null) && !parcels.some(p => p.sourceOrderId === row.sourceOrderId && p.sourceOrderItemId === row.sourceOrderItemId && p.sourceOrderId !== null && p.sourceOrderItemId !== null)) return false;
  return true;
}
export async function lockShipmentRow(tx: ShipmentTx, id: number): Promise<Shipment> {
  const [row] = await tx.select().from(shipments).where(eq(shipments.id, id)).for("update");
  if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "集運單不存在" });
  return row;
}
/** Pure metadata projection: no guessed dates and no idempotency key exposed to clients. */
export function shipmentCompletionView(row: Shipment, reason: ShipmentCompletionReason | null): ShipmentCompletionView {
  return { completedAt: row.completedAt?.toISOString() ?? null, completedBy: row.completedBy, completedByRole: row.completedByRole, deliveredAt: row.deliveredAt?.toISOString() ?? null, revision: row.revision, canComplete: reason === null && row.completedAt === null, ineligibleReason: reason };
}
async function evidenceReason(tx: ShipmentTx, row: Shipment): Promise<ShipmentCompletionReason | null> {
  if (row.completedAt) return "SHIPMENT_ALREADY_COMPLETED";
  if (!Number.isSafeInteger(row.revision) || row.revision < 1) return "REVISION_CONFLICT";
  if (row.status !== "DELIVERED" || !row.deliveredAt || !Number.isFinite(row.deliveredAt.getTime()) || row.deliveredAt > new Date()) return "DELIVERY_EVIDENCE_REQUIRED";
  if (!isTaiwanShipmentLastMile(row)) return "TAIWAN_LAST_MILE_REQUIRED";
  const paid = await tx.select().from(payments).where(and(eq(payments.relatedType, "shipment"), eq(payments.relatedId, row.id))).orderBy(asc(payments.id)).for("update");
  const { assertNoUnresolvedPaymentRefund } = await import("./paymentRefund");
  paid.forEach(assertNoUnresolvedPaymentRefund);
  const paymentIds = paid.map(p => p.id);
  const transfers = paymentIds.length ? await tx.select().from(bankTransfers).where(inArray(bankTransfers.paymentId, paymentIds)).orderBy(asc(bankTransfers.id)).for("update") : [];
  const audits = paymentIds.length ? await tx.select().from(activityLogs).where(and(eq(activityLogs.action, "UPDATE_PAYMENT_STATUS"), inArray(activityLogs.targetId, paymentIds.map(String)))).orderBy(asc(activityLogs.id)).for("share") : [];
  const proofs = await readProofHistory(tx,{kind:"SHIPMENT",id:row.id});
  const { assertOriginalCashPaidTx } = await import("./cashFundingIntegration");
  const cashFunding = await assertOriginalCashPaidTx(tx,row,paid,transfers,proofs);
  const couponPaid=await (await import("./shipmentCouponFunding")).readShipmentZeroCouponPaidTx(tx,row,paid);
  const coinPaid=await (await import("./shipmentCoinZeroFunding")).readShipmentZeroCoinPaidTx(tx,row,paid);
  if (!couponPaid && !coinPaid && cashFunding.kind === "NONE" && !hasFullManualShipmentPayment(row, paid, transfers, audits) && !hasFullOriginalShipmentPayment(row,paid,proofs)) return "PAYMENT_EVIDENCE_REQUIRED";
  const discovered = await tx.select().from(packages).where(eq(packages.shipmentId, row.id)).orderBy(asc(packages.id));
  const source = await lockPackageSourceParents(tx, discovered);
  const [warehouse] = row.warehouseId === null ? [] : await tx.select().from(warehouses).where(eq(warehouses.id, row.warehouseId)).for("share");
  const parcels = await tx.select().from(packages).where(eq(packages.shipmentId, row.id)).orderBy(asc(packages.id)).for("update");
  const boxes = await tx.select().from(shipmentBoxes).where(eq(shipmentBoxes.shipmentId, row.id)).orderBy(asc(shipmentBoxes.id)).for("share");
  if (!warehouse || !hasShipmentWarehouseEvidence(row, parcels, boxes)) return "SOURCE_EVIDENCE_REQUIRED";
  try { for (const p of parcels) assertLockedPackageSource(source, p); } catch { return "SOURCE_EVIDENCE_REQUIRED"; }
  return null;
}
/** Same-tx persistent in-app notification/outbox only; never dispatches LINE/provider here. */
export async function persistShipmentNotification(tx: ShipmentTx, row: Shipment, title: string, message: string, event: string): Promise<void> {
  const link = `/dashboard/shipments?shipmentId=${row.id}`;
  const [notification] = await tx.insert(notifications).values({ userId: row.userId, title, message, type: "SHIPMENT", link }).returning({ id: notifications.id });
  if (!notification) throw conflict("NOTIFICATION_WRITE_FAILED");
  const [recipient] = await tx.select({ lineUserId: users.lineUserId }).from(users).where(eq(users.id, row.userId)).limit(1);
  if (recipient?.lineUserId) {
    const inserted = await tx.insert(notificationOutbox).values({ notificationId: notification.id, userId: row.userId, lineUserId: recipient.lineUserId, event, message: `【小跑豬家具專線】${title}\n\n${message}`, actionUrl: link }).returning({ id: notificationOutbox.id });
    if (inserted.length !== 1) throw conflict("NOTIFICATION_OUTBOX_WRITE_FAILED");
  }
}
function result(row: Shipment, replayed: boolean): ShipmentCompletionResultDTO {
  if (row.status !== "DELIVERED" || !row.completedAt || !row.completedBy || !row.completedByRole || !row.completionRequestKey) throw conflict("COMPLETION_RECORD_INVALID");
  return { shipmentId: row.id, status: "DELIVERED", completion: shipmentCompletionView(row, "SHIPMENT_ALREADY_COMPLETED"), replayed };
}
export async function confirmShipmentComplete(input: ShipmentCompletionInput, actor: ShipmentActor): Promise<ShipmentCompletionResultDTO> {
  const parsed = shipmentCompletionInputSchema.parse(input);
  await authorizeShipmentActor(actor);
  return withTransaction(async (tx: ShipmentTx) => {
    const before = await lockShipmentRow(tx, parsed.shipmentId);
    owns(before, actor);
    // First committed result wins for same-key and competing actors/keys; never re-award/re-invoice.
    if (before.completedAt) return result(before, true);
    if (before.revision !== parsed.expectedRevision) throw conflict("REVISION_CONFLICT");
    const reason = await evidenceReason(tx, before);
    if (reason) throw new TRPCError({ code: "PRECONDITION_FAILED", message: reason });
    assertShipmentCompletionEligible({ status: before.status, taiwanLastMile: true, deliveredAt: before.deliveredAt!.toISOString(), fullPaymentApproved: true, sourceConsistent: true, ownsShipment: actor.role === "MEMBER" && before.userId === actor.id, staffAuthorized: actor.role === "STAFF", completedAt: null, revision: before.revision, expectedRevision: parsed.expectedRevision });
    const now = new Date();
    const [after] = await tx.update(shipments).set({ completedAt: now, completedBy: actor.id, completedByRole: actor.role, completionRequestKey: parsed.requestKey, revision: before.revision + 1, updatedAt: now }).where(and(eq(shipments.id, before.id), eq(shipments.revision, parsed.expectedRevision), eq(shipments.status, "DELIVERED"), isNull(shipments.completedAt))).returning();
    if (!after) throw conflict("REVISION_CONFLICT");
    const [completionEvent] = await tx.insert(shipmentStatusEvents).values({ shipmentId: before.id, userId: before.userId, previousStatus: "DELIVERED", status: "DELIVERED", source: "shipment_completion", actorUserId: actor.id, action: "CONFIRM_COMPLETE", dedupeKey: `complete_${createHash("sha256").update(parsed.requestKey).digest("hex")}`, shipmentRevision: after.revision, createdAt: now, metadata: { actorRole: actor.role, deliveredAt: before.deliveredAt!.toISOString(), completedAt: now.toISOString() } }).returning({id:shipmentStatusEvents.id});
    if (!completionEvent) throw conflict("COMPLETION_EVENT_WRITE_FAILED");
    await captureShipmentAgentRewardDelivery(tx as Parameters<typeof captureShipmentAgentRewardDelivery>[0],after,{completionEventId:completionEvent.id,actorId:actor.id,at:now});
    await releaseShipmentOrdinaryReferralReward(tx as Parameters<typeof releaseShipmentOrdinaryReferralReward>[0],after,{completionEventId:completionEvent.id,actorId:actor.id,at:now});
    await (await import("./piggyCoinsDailySettlement")).releaseDailySelfRewardTx(tx, after, {completionEventId:completionEvent.id,actorId:actor.id,at:now});
    await persistShipmentNotification(tx, after, "集運單已確認收貨完成", `您的集運單 ${before.shipmentNo ?? before.id} 已確認收貨完成。`, "shipment_completed");
    return result(after, false);
  });
}
export async function getShipmentCompletion(input: { shipmentId: number }, actor: ShipmentActor): Promise<ShipmentCompletionView> {
  await authorizeShipmentActor(actor);
  return withTransaction(async (tx: ShipmentTx) => {
    const row = await lockShipmentRow(tx, input.shipmentId);
    owns(row, actor);
    try { return shipmentCompletionView(row, await evidenceReason(tx, row)); }
    catch (e) { if (e instanceof TRPCError) return shipmentCompletionView(row, "SOURCE_EVIDENCE_REQUIRED"); throw e; }
  });
}

/** Legacy paid/fulfillment workflow keeps all-null historical warehouse binding, but never accepts missing parcels or mismatched mall sources. */
export async function validateShipmentStatusSources(tx: ShipmentTx, row: Shipment): Promise<void> {
  const discovered = await tx.select().from(packages).where(eq(packages.shipmentId, row.id)).orderBy(asc(packages.id));
  const context = await lockPackageSourceParents(tx, discovered);
  if (row.warehouseId !== null) {
    const [warehouse] = await tx.select().from(warehouses).where(eq(warehouses.id, row.warehouseId)).for("share");
    if (!warehouse?.isActive) throw conflict("SHIPMENT_WAREHOUSE_UNAVAILABLE");
  }
  const rows = await tx.select().from(packages).where(eq(packages.shipmentId, row.id)).orderBy(asc(packages.id)).for("update");
  if (!rows.length || rows.length !== discovered.length || rows.some(p => p.userId !== row.userId || p.warehouseId !== row.warehouseId)) throw conflict("SOURCE_EVIDENCE_REQUIRED");
  for (const p of rows) assertLockedPackageSource(context, p);
}

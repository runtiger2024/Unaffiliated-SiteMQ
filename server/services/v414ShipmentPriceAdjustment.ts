import { TRPCError } from "@trpc/server";
import { and, eq } from "drizzle-orm";
import { activityLogs, payments, shipmentStatusEvents, type InsertShipment, type Shipment } from "../../drizzle/schema";
import { lockShipmentRow, persistShipmentNotification, type ShipmentTx } from "./shipmentCompletion";
import { updateShipmentLocked, type ShipmentWriteOptions } from "./shipmentLifecycle";
import { isV398SeaExpressSnapshot, assertSeaSettlementReady } from "./seaExpressSettlement";
import { readProofHistory } from "./paymentProofHistory";
import { exactShipmentAmount, readProofFinancialRows, shipmentProofEligibility } from "./v414ProofEligibility";

const reject = (message: string, code: "BAD_REQUEST" | "CONFLICT" = "CONFLICT"): never => { throw new TRPCError({ code, message }); };
/** No epsilon/fround. Detect whether an exact cent amount can survive the existing
 * PostgreSQL real column unchanged, using IEEE754 bytes, not a tolerant equality.
 * Until a money schema change is authorized, non-representable inputs fail closed. */
export function assertPriceSurvivesReal(value: unknown): string {
  let amount: string;
  try { amount = exactShipmentAmount(value); } catch { return reject("費用須為有限金額，最多兩位小數且不可超出金額上限", "BAD_REQUEST"); }
  if (amount === "0.00") return reject("調整後費用須大於零", "BAD_REQUEST");
  const n = Number(amount), bytes = new DataView(new ArrayBuffer(4));
  bytes.setFloat32(0, n);
  if (bytes.getFloat32(0) !== n) return reject("目前金額欄位無法精確保存此費用，請聯絡客服核對", "BAD_REQUEST");
  return amount;
}
export type PriceAdjustmentDependencies = {
  lock: typeof lockShipmentRow;
  financial: typeof readProofFinancialRows;
  history: typeof readProofHistory;
  update: typeof updateShipmentLocked;
  notify: typeof persistShipmentNotification;
};
const defaults: PriceAdjustmentDependencies = { lock: lockShipmentRow, financial: readProofFinancialRows, history: readProofHistory, update: updateShipmentLocked, notify: persistShipmentNotification };
const allowedPricePatch = new Set(["totalCost", "feeAdjustNote", "adminNote", "totalWeight", "totalCbm", "trackingNumberTW", "status"]);
export interface PriceAdjustmentWriteOptions extends ShipmentWriteOptions { actorEmail?: string }
/** The caller supplies ONE real transaction; no nested tx, provider IO, new payment,
 * formal repair or repricing from live rates. All concurrent writers must use the
 * same shipment-first mutex. Throw on any late failure so caller rolls back. */
export async function adjustShipmentPriceLocked(tx: ShipmentTx, id: number, data: Partial<InsertShipment>, options: PriceAdjustmentWriteOptions = {}, dependencies: PriceAdjustmentDependencies = defaults): Promise<{ before: Shipment; after: Shipment; statusChanged: boolean }> {
  const amount = assertPriceSurvivesReal(data.totalCost);
  const before = await dependencies.lock(tx, id);
  if (!Number.isSafeInteger(options.actorUserId) || !options.actorUserId || options.actorUserId < 1 || !Number.isSafeInteger(options.expectedRevision) || options.expectedRevision !== before.revision || options.expectedStatus !== undefined && options.expectedStatus !== before.status) return reject("資料已更新，請重新確認改價資料");
  const oldAmount = exactShipmentAmount(before.totalCost);
  // An unchanged total is not a manual adjustment: preserve existing lifecycle semantics.
  if (amount === oldAmount) return dependencies.update(tx, id, data, options);
  if (Object.entries(data).some(([k, v]) => v !== undefined && !allowedPricePatch.has(k)) || data.status !== undefined && data.status !== before.status || options.publicReasonCode !== undefined) return reject("費用調整與物流或核款操作請分開處理", "BAD_REQUEST");
  if (before.breakdownJson && typeof before.breakdownJson === "object" && "transportProtectionService" in before.breakdownJson) return reject("本單含運輸保障，請先核對基本運費與保障費，不可直接覆寫總額", "BAD_REQUEST");
  // Frozen V398 settlement/payment intents cannot be rewritten by manual price.
  if (isV398SeaExpressSnapshot(before.breakdownJson)) return reject("海快凍結結算費用不可人工覆寫，請使用終包覆核", "BAD_REQUEST");
  assertSeaSettlementReady(before);
  const rows = await dependencies.financial(tx, before, true);
  const history = await dependencies.history(tx, { kind: "SHIPMENT", id });
  if (!shipmentProofEligibility(before, rows, history).allowed || rows.transfers.length || before.paymentProof || before.paymentProofUploadedAt) return reject("本單已有付款、憑證、發票或外部金流紀錄，無法直接調價");
  try {
    for (const value of [before.paymentSurcharge, before.pointsUsed, before.pointsDiscount]) if (exactShipmentAmount(value ?? "0") !== "0.00") return reject("本單已有手續費或積分折抵，須另行核對完整付款金額");
  } catch { return reject("本單手續費或積分資料無法精確確認"); }
  // A mismatch is not silently repaired by ordinary manual price adjustment.
  // Eligibility requires the exact old payment amount to match the locked parent.
  const changed = amount !== oldAmount;
  const reason = data.feeAdjustNote?.trim();
  if (changed && (!reason || reason.length > 2000)) return reject("請填寫費用調整原因（最多2000字）", "BAD_REQUEST");
  const patch: Partial<InsertShipment> = { ...data, totalCost: Number(amount) };
  if (changed) {
    patch.feeAdjustNote = reason;
    // Null only: a legitimate original zero must never be overwritten.
    patch.originalFee = before.originalFee ?? before.totalCost;
  }
  const write = await dependencies.update(tx, id, patch, { ...options, expectedRevision: before.revision, expectedStatus: before.status, source: options.source ?? "admin_fee_adjustment", reason: changed ? reason! : options.reason });
  if (!changed) return write;
  const p = rows.payments[0];
  if (p) {
    const updated = await tx.update(payments).set({ amount, updatedAt: new Date() }).where(and(eq(payments.id, p.id), eq(payments.userId, before.userId), eq(payments.relatedType, "shipment"), eq(payments.relatedId, id), eq(payments.status, "pending"), eq(payments.amount, p.amount))).returning();
    if (updated.length !== 1 || updated[0].id !== p.id || exactShipmentAmount(updated[0].amount) !== amount) return reject("付款金額同步失敗");
  }
  if (write.after.totalCost !== Number(amount)) return reject("費用保存結果無法精確確認");
  const metadata = { oldFee: oldAmount, newFee: amount, paymentId: p?.id ?? null, note: reason!, originalFee: before.originalFee ?? before.totalCost };
  const events = await tx.insert(shipmentStatusEvents).values({ shipmentId: id, userId: before.userId, previousStatus: before.status, status: before.status, source: options.source ?? "admin_fee_adjustment", actorUserId: options.actorUserId, reason: reason!, action: "FEE_ADJUSTED", shipmentRevision: write.after.revision, dedupeKey: `fee_revision_${write.after.revision}`, metadata }).returning();
  if (events.length !== 1) return reject("費用調整歷史保存失敗");
  const audits = await tx.insert(activityLogs).values({ userId: options.actorUserId!, userEmail: options.actorEmail ?? "", action: "ADJUST_SHIPMENT_FEE", targetId: String(id), details: JSON.stringify({ shipmentNo: before.shipmentNo, ...metadata }) }).returning();
  if (audits.length !== 1) return reject("費用調整稽核保存失敗");
  const noteText = `（備註：${reason}）`;
  await dependencies.notify(tx, write.after, "集運單費用已調整", `您的集運單 ${before.shipmentNo} 費用已由 NT$${Number(oldAmount).toLocaleString()} 調整為 NT$${Number(amount).toLocaleString()}${noteText}`, "fee_adjusted");
  return write;
}

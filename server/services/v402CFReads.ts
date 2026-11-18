import { z } from "zod";
import { and, asc, eq, inArray } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { activityLogs, packages, shipments, payments, bankTransfers } from "../../drizzle/schema";
import { database } from "./mallCore";
import { readProofHistoryBatch, projectProofReview } from "./paymentProofHistory";
import { paymentProofReceipt } from "./paymentProofReceipt";
import { readSeaSettlementContext } from "./seaExpressSettlement";
import { requireFullActor } from "./adminPermissionMatrix";
import { claimRequestIdSchema } from "../../shared/packageSupplement";
import { proofKeySchema } from "../../shared/paymentProof";
import type { BankTransfer } from "../../drizzle/schema";

/** Authorized admin rows only. Batch identity reads, no raw provider/payment payload. */
export async function enrichTransferReviews(rows: readonly BankTransfer[]) {
  if (rows.length > 100) throw new TRPCError({ code: "BAD_REQUEST", message: "請分頁讀取轉帳資料" });
  const db = await database();
  const paymentIds = Array.from(new Set(rows.flatMap(t => t.paymentId ? [t.paymentId] : [])));
  const linked = paymentIds.length ? await db.select({ id:payments.id, userId:payments.userId, relatedType:payments.relatedType, relatedId:payments.relatedId })
    .from(payments).where(inArray(payments.id,paymentIds)) : [];
  const ids = Array.from(new Set(linked.flatMap(p => p.relatedType === "shipment" && p.relatedId ? [p.relatedId] : [])));
  const parents = ids.length ? await db.select({ id:shipments.id, userId:shipments.userId, revision:shipments.revision, status:shipments.status, breakdownJson:shipments.breakdownJson, paymentProofUploadedAt:shipments.paymentProofUploadedAt })
    .from(shipments).where(inArray(shipments.id,ids)) : [];
  const bankHistory = await readProofHistoryBatch(db, rows.map(t => ({ kind: "BANK_TRANSFER" as const, id: t.id })));
  const shipmentHistory = await readProofHistoryBatch(db, parents.map(s => ({kind:"SHIPMENT" as const,id:s.id})));
  return rows.map(t => {
    const p=linked.find(p=>p.id===t.paymentId);
    const parent = p?.relatedType === "shipment" ? parents.find(s => s.id === p.relatedId && s.userId === t.userId && p.userId === t.userId) : undefined;
    const sea = parent && readSeaSettlementContext(parent.breakdownJson);
    const seaEvents=parent ? shipmentHistory.get(`SHIPMENT:${parent.id}`) ?? [] : [];
    const proofReview = sea ? projectProofReview(seaEvents, {
      status:parent.status === "AWAITING_REVIEW" ? "waiting_review" : parent.status === "PENDING_PAYMENT" ? "awaiting_proof" : seaEvents.some(e=>e.eventType === "APPROVED") ? "approved" : "unknown",canSubmit:false,
      ...(parent.status === "AWAITING_REVIEW" ? {submittedAt:parent.paymentProofUploadedAt} : {}),
    }) : projectProofReview(bankHistory.get(`BANK_TRANSFER:${t.id}`) ?? [], {
      status: t.status === "approved" ? "approved" : t.status === "reviewing" ? "waiting_review" : ["pending", "rejected"].includes(t.status) ? "awaiting_proof" : "unknown",
      canSubmit: t.status === "pending", reviewedAt: t.reviewedAt,
    });
    return { ...t, revision: parent?.revision ?? null, shipmentId: parent?.id ?? null,
      expectedTransfer: { status: t.status, receiptImageUrl: t.receiptImageUrl, reviewedAt: t.reviewedAt?.toISOString() ?? null, updatedAt: t.updatedAt.toISOString() },
      proofReview, proofScope: sea ? "SHIPMENT" as const : "BANK_TRANSFER" as const,
      reviewEntry: t.paymentId && !parent ? "UNAVAILABLE" as const : sea ? "SHIPMENT_CANONICAL" as const : "TRANSFER_CAS" as const };
  });
}
export const transferReceiptInput=z.object({id:z.number().int().positive(),key:proofKeySchema}).strict();
/** Resolve original immutable event scope from true linked identity. Never infer approval from status. */
export async function readTransferReceipt(actorId:number,input:z.infer<typeof transferReceiptInput>){
  transferReceiptInput.parse(input);const db=await database();
  const [t]=await db.select().from(bankTransfers).where(eq(bankTransfers.id,input.id));
  if(!t)throw new TRPCError({code:"NOT_FOUND"});
  const [row]=await enrichTransferReviews([t]);
  return paymentProofReceipt(actorId,row.proofScope === "SHIPMENT" && row.shipmentId ? {kind:"SHIPMENT",id:row.shipmentId} : {kind:"BANK_TRANSFER",id:input.id},input.key,true);
}

export const claimUpdateReceiptInput = z.object({ packageId: z.number().int().positive(), requestId: claimRequestIdSchema }).strict();
/** UPDATE_CLAIM_PACKAGE is not in getClaimHistory's action allowlist.
 * Query only its original transactional audit, scoped to current full actor + exact subject/key.
 * No LINE/provider log or generic operation-results kind is read or synthesized.
 */
export async function claimUpdateReceipt(actorId: number, input: z.infer<typeof claimUpdateReceiptInput>) {
  claimUpdateReceiptInput.parse(input);
  const db = await database();
  await requireFullActor(db, actorId);
  const [pkg] = await db.select({ id: packages.id }).from(packages).where(eq(packages.id, input.packageId));
  if (!pkg) throw new TRPCError({ code: "NOT_FOUND", message: "包裹不存在" });
  const audits = await db.select({ id: activityLogs.id, details: activityLogs.details, createdAt: activityLogs.createdAt })
    .from(activityLogs).where(and(eq(activityLogs.targetId, String(input.packageId)), eq(activityLogs.userId, actorId), eq(activityLogs.action, "UPDATE_CLAIM_PACKAGE")))
    .orderBy(asc(activityLogs.createdAt), asc(activityLogs.id));
  for (const audit of audits) {
    let value: unknown; try { value = JSON.parse(audit.details ?? ""); } catch { continue; }
    const parsed = claimAuditReceipt.safeParse(value);
    if (!parsed.success || parsed.data.requestId !== input.requestId || parsed.data.result.packageId !== input.packageId) continue;
    if (!(audit.createdAt instanceof Date) || !Number.isFinite(audit.createdAt.getTime()) || audit.createdAt.toISOString() !== parsed.data.result.committedAt) continue;
    return { state: "confirmed" as const, packageId: input.packageId, revision: parsed.data.result.revision, confirmedAt: parsed.data.result.committedAt, activityId: audit.id };
  }
  return { state: "unconfirmed" as const };
}
const claimAuditReceipt = z.object({ requestId: claimRequestIdSchema, requestHash: z.string().regex(/^[a-f0-9]{64}$/), result: z.object({ packageId: z.number().int().positive(), revision: z.number().int().positive(), committedAt: z.string().datetime() }) });

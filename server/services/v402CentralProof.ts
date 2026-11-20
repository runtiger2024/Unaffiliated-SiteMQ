import { createHash } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { proofKeySchema, proofConditions } from "../../shared/paymentProof";
import { getShipmentById } from "../db";
import { storagePut, toCloudinaryPublicId } from "../storage";
import { database } from "./mallCore";
import { readProofHistory, checkProofAttempt, currentProofEvent, proofConflict } from "./paymentProofHistory";
import type { ShipmentProofInput } from "./shipmentPaymentProof";
import { assertSeaSettlementReady } from "./seaExpressSettlement";
import { shipmentProofReview } from "./shipmentPaymentProof";

export const v402CentralProofBodySchema = z.object({
  mimeType: z.enum(["image/jpeg", "image/png", "image/heic"]),
  base64: z.string().min(1).max(7_000_000).regex(/^[A-Za-z0-9+/]+={0,2}$/),
  submissionKey: proofKeySchema, ...proofConditions,
}).strip();
export type CentralProofBody = z.infer<typeof v402CentralProofBodySchema>;
const extensions = { "image/jpeg": "jpg", "image/png": "png", "image/heic": "heic" } as const;
// Bounded process-local transport reservation, not a business receipt. An unknown
// upload is never retried automatically; committed events remain DB-authoritative.
const reservations = new Map<string, { fingerprint: string; url: string | null; busy: boolean }>();
export async function submitV402CentralProof(id: number, userId: number, body: CentralProofBody, submit: (input: ShipmentProofInput) => Promise<unknown>) {
  const buffer = Buffer.from(body.base64, "base64");
  if (!buffer.length || buffer.length > 5 * 1024 * 1024 || buffer.toString("base64") !== body.base64) throw new TRPCError({ code: "BAD_REQUEST", message: "付款憑證檔案格式或大小無效" });
  const shipment = await getShipmentById(id);
  if (!shipment || shipment.userId !== userId) throw new TRPCError({ code: "NOT_FOUND", message: "集運單不存在" });
  const history = await readProofHistory(await database(), { kind: "SHIPMENT", id });
  const digest = createHash("sha256").update(body.mimeType).update("\0").update(buffer).digest("hex");
  const keyDigest = createHash("sha256").update(body.submissionKey).digest("hex");
  const fileKey = `shipment-proofs/${userId}/${id}/${keyDigest}/${digest}.${extensions[body.mimeType]}`;
  const prior = history.find(event => event.operationKey === body.submissionKey);
  if (prior) {
    const publicId = toCloudinaryPublicId(fileKey);
    let path: string;
    try { path = decodeURIComponent(new URL(prior.proofUrl ?? "").pathname); } catch { return proofConflict(); }
    const suffix = body.mimeType === "image/heic" ? "jpg" : extensions[body.mimeType];
    if (prior.eventType !== "SUBMITTED" || prior.actorUserId !== userId || !path.endsWith(`/${publicId}.${suffix}`)) return proofConflict();
    // Exact payload/actor/original key is verified again by the canonical writer,
    // including its financial context; neither REST nor receipt query bypasses it.
    return submit({ id, proofUrl: prior.proofUrl!, submissionKey: body.submissionKey, expectedRevision: body.expectedRevision, expectedProofEventId: body.expectedProofEventId });
  }
  // Preflight is not final authorization. Canonical writer rechecks all locks/CAS.
  checkProofAttempt(history, body.submissionKey, {}, userId, shipment.revision, body.expectedRevision, body.expectedProofEventId);
  if (shipment.status !== "PENDING_PAYMENT" || shipment.paymentMethod !== "TRANSFER" || shipment.completedAt || shipment.invoiceStatus || shipment.invoiceNumber) return proofConflict();
  assertSeaSettlementReady(shipment);
  const eligibility = await shipmentProofReview(id, userId);
  const reservationKey = `${userId}:${id}:${body.submissionKey}`;
  if (!eligibility.canSubmitProof || eligibility.proofEventId !== body.expectedProofEventId) {
    // An unlocked no-prior observation cannot exclude a concurrent original-key
    // commit. Keep this conservative conflict/unknown, not sideEffects:none.
    // Parent may add exact locked preupload rejection only after rollback proof.
    return proofConflict();
  }
  const fingerprint = createHash("sha256").update(JSON.stringify([digest, body.expectedRevision, body.expectedProofEventId, currentProofEvent(history)?.id ?? null])).digest("hex");
  let reservation = reservations.get(reservationKey);
  if (reservation && (reservation.fingerprint !== fingerprint || reservation.busy)) return proofConflict();
  if (reservation && !reservation.url) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "尚未確認送出結果，請先查詢原送出紀錄，勿重新上傳。" });
  if (!reservation) {
    if (reservations.size >= 1000) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "暫時無法上傳，請稍後重試。" });
    reservation = { fingerprint, url: null, busy: true }; reservations.set(reservationKey, reservation);
    try { reservation.url = (await storagePut(fileKey, buffer, body.mimeType)).url; }
    finally { reservation.busy = false; }
  }
  reservation.busy = true;
  try {
    const result = await submit({ id, proofUrl: reservation.url!, submissionKey: body.submissionKey, expectedRevision: body.expectedRevision, expectedProofEventId: body.expectedProofEventId });
    reservations.delete(reservationKey);
    return result;
  } finally { reservation.busy = false; }
}

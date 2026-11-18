import { createHash } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { asc, eq, inArray, or } from "drizzle-orm";
import { paymentProofEvents } from "../../drizzle/schema";
import { isTrustedHttpsUrl } from "../../shared/mall";
import { proofKeySchema, proofReasonSchema, type ProofScope, type PublicProofEvent, type PaymentProofReview } from "../../shared/paymentProof";
import type { Reader } from "./mallCore";
import type { ShipmentTx } from "./shipmentCompletion";
export type ProofEvent = typeof paymentProofEvents.$inferSelect;
export function proofScopeWhere(scope: ProofScope) {
  if (!Number.isSafeInteger(scope.id) || scope.id < 1) throw new TRPCError({ code: "BAD_REQUEST", message: "資料識別無效" });
  return eq(paymentProofEvents[scope.kind === "SHIPMENT" ? "shipmentId" : scope.kind === "MALL_PAYMENT" ? "mallPaymentId" : "bankTransferId"], scope.id);
}
function stable(value: unknown): string {
  if (value === undefined) return "null";
  if (value instanceof Date) return JSON.stringify(value.toISOString());
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value !== null && typeof value === "object") return `{${Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([k,v]) => `${JSON.stringify(k)}:${stable(v)}`).join(",")}}`;
  return JSON.stringify(value);
}
export const proofPayloadHash = (payload: unknown) => createHash("sha256").update(stable(payload)).digest("hex");
export const proofConflict = (): never => { throw new TRPCError({ code: "CONFLICT", message: "資料已更新，請重新確認" }); };
export async function readProofHistory(db: Reader, scope: ProofScope): Promise<ProofEvent[]> {
  return db.select().from(paymentProofEvents).where(proofScopeWhere(scope)).orderBy(asc(paymentProofEvents.id));
}
/** Internal helper: caller must authorize EVERY target parent before passing scopes.
 * Keys include business kind; same numeric IDs never cross shipment/mall/transfer.
 * Exactly one read and no error-to-empty fallback. Never use frontend supplied owner IDs. */
export async function readProofHistoryBatch(db:Reader,authorizedScopes:readonly ProofScope[]) {
  const grouped=new Map<string,ProofEvent[]>();
  for(const scope of authorizedScopes){proofScopeWhere(scope);grouped.set(`${scope.kind}:${scope.id}`,[]);}
  if(!grouped.size)return grouped;
  if(grouped.size > 100)throw new TRPCError({code:"BAD_REQUEST",message:"一次最多讀取100筆付款資料"});
  const conditions=(["SHIPMENT","MALL_PAYMENT","BANK_TRANSFER"] as const).map(kind=>{const ids=authorizedScopes.filter(s=>s.kind === kind).map(s=>s.id);return ids.length ? inArray(paymentProofEvents[kind === "SHIPMENT" ? "shipmentId" : kind === "MALL_PAYMENT" ? "mallPaymentId" : "bankTransferId"],ids) : undefined;});
  const events=await db.select().from(paymentProofEvents).where(or(...conditions)).orderBy(asc(paymentProofEvents.id));
  for(const event of events){const key=event.shipmentId !== null ? `SHIPMENT:${event.shipmentId}` : event.mallPaymentId !== null ? `MALL_PAYMENT:${event.mallPaymentId}` : `BANK_TRANSFER:${event.bankTransferId}`;grouped.get(key)?.push(event);}
  return grouped;
}
export const currentProofEvent = (events: readonly ProofEvent[]) => [...events].reverse().find(e => ["SUBMITTED", "LEGACY_CAPTURE"].includes(e.eventType)) ?? null;
/** Caller MUST hold the canonical parent/payment/transfer locks. No nested transaction. */
export function checkProofAttempt(events: readonly ProofEvent[], key: string, payload: unknown, actorId: number, revision: number, expectedRevision: number | undefined, expectedProofEventId: number | null | undefined) {
  if (!proofKeySchema.safeParse(key).success || expectedRevision === undefined || expectedProofEventId === undefined) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "請更新應用程式並重新讀取資料後操作" });
  const hash = proofPayloadHash({ actorId, payload });
  const prior = events.find(e => e.operationKey === key);
  if (prior) {
    if (prior.requestHash !== hash || prior.actorUserId !== actorId) proofConflict();
    return { prior, hash };
  }
  if (revision !== expectedRevision || (currentProofEvent(events)?.id ?? null) !== expectedProofEventId) proofConflict();
  return { prior: null, hash };
}
export async function appendProofEvent(tx: ShipmentTx, scope: ProofScope, values: Omit<typeof paymentProofEvents.$inferInsert, "shipmentId" | "mallPaymentId" | "bankTransferId">) {
  const target = scope.kind === "SHIPMENT" ? { shipmentId: scope.id } : scope.kind === "MALL_PAYMENT" ? { mallPaymentId: scope.id } : { bankTransferId: scope.id };
  const [event] = await tx.insert(paymentProofEvents).values({ ...target, ...values }).returning();
  if (!event) proofConflict();
  return event;
}
export async function captureLegacyProof(tx: ShipmentTx, scope: ProofScope, events: ProofEvent[], proofUrl: string | null, submittedAt: Date | null) {
  if (events.length || !proofUrl || !isTrustedHttpsUrl(proofUrl)) return;
  const event = await appendProofEvent(tx, scope, { eventType: "LEGACY_CAPTURE", proofUrl, originalSubmittedAt: submittedAt, actorUserId: null, operationKey: "legacy_capture_v402", requestHash: proofPayloadHash({ proofUrl, submittedAt }) });
  events.push(event);
}
export function reliableProofTime(value: unknown, asOf: Date): string | null {
  if (typeof value === "string" && !/(Z|[+-]\d{2}:\d{2})$/.test(value)) return null;
  if (!(value instanceof Date) && typeof value !== "string") return null;
  const d = new Date(value);
  return Number.isFinite(d.getTime()) && d.getTime() <= asOf.getTime() + 60000 ? d.toISOString() : null;
}
export function publicProofEvent(event: ProofEvent, asOf: Date): PublicProofEvent {
  const reason = proofReasonSchema.safeParse(event.reasonCode);
  return { id: event.id, eventType: event.eventType, proofUrl: event.proofUrl && isTrustedHttpsUrl(event.proofUrl) ? event.proofUrl : null, originalSubmittedAt: reliableProofTime(event.originalSubmittedAt, asOf), reasonCode: reason.success ? reason.data : null, customerReason: event.eventType === "REJECTED" && reason.success ? event.customerReason : null, createdAt: reliableProofTime(event.createdAt, asOf) };
}
/** Legacy reviewReason/adminNote never become customer text; GET never seals legacy rows. */
export function projectProofReview(events: readonly ProofEvent[], input: { status: "awaiting_proof" | "waiting_review" | "approved" | "unknown"; canSubmit: boolean; notPayable?: boolean; submittedAt?: Date | null; reviewedAt?: Date | null }, asOf = new Date()): PaymentProofReview {
  const history = events.map(e => publicProofEvent(e, asOf));
  const current = currentProofEvent(events);
  const round = current ? events.filter(e => e.id >= current.id) : [];
  const rejected = [...round].reverse().find(e => e.eventType === "REJECTED");
  const approved = [...round].reverse().find(e => e.eventType === "APPROVED");
  const reason = proofReasonSchema.safeParse(rejected?.reasonCode);
  const state = input.notPayable ? "NOT_PAYABLE" : input.status === "approved" && (approved || input.reviewedAt) ? "APPROVED" : input.status === "waiting_review" ? round.some(e => e.eventType === "REVIEW_STARTED") ? "REVIEWING" : "WAITING_REVIEW" : input.status === "awaiting_proof" ? rejected ? reason.success && reason.data !== "OTHER" ? reason.data : "REJECTED" : "AWAITING_PROOF" : "UNKNOWN";
  const submittedAt = reliableProofTime(current?.originalSubmittedAt ?? input.submittedAt, asOf);
  const reviewedAt = reliableProofTime(approved?.createdAt ?? rejected?.createdAt ?? input.reviewedAt, asOf);
  const waitingSince = ["WAITING_REVIEW", "REVIEWING"].includes(state) ? submittedAt : null;
  const times = history.map(e => e.createdAt).filter((v): v is string => v !== null);
  if (!times.length) { if (submittedAt) times.push(submittedAt); if (reviewedAt) times.push(reviewedAt); }
  return { displayState: state, proofEventId: current?.id ?? null, reasonCode: state === "REJECTED" || state === "UNREADABLE" || state === "DETAIL_MISMATCH" ? reason.success ? reason.data : null : null, customerReason: rejected && reason.success && ["REJECTED", "UNREADABLE", "DETAIL_MISMATCH"].includes(state) ? rejected.customerReason : null, canSubmitProof: input.canSubmit && !input.notPayable, nextAction: input.canSubmit && !input.notPayable ? "UPLOAD_EXISTING_FLOW" : ["WAITING_REVIEW", "REVIEWING"].includes(state) ? "WAIT" : state === "APPROVED" || state === "NOT_PAYABLE" ? "NONE" : "CONTACT_SUPPORT", submittedAt, reviewedAt, waitingSince, waitingAgeSeconds: waitingSince && new Date(waitingSince) <= asOf ? Math.floor((asOf.getTime() - new Date(waitingSince).getTime()) / 1000) : null, lastUpdatedAt: times.sort().at(-1) ?? null, asOf: asOf.toISOString(), history };
}

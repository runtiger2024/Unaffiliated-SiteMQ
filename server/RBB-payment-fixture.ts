import { createHash } from "node:crypto";
type Row = Record<string, unknown>;
/** Legacy cases now act as a freshly-read caller. Never changes DB state or bypasses a guard. */
export function rbbPaymentConditions(rows: Record<string, Row[]>, input: { orderId?: number; paymentId?: number; [key: string]: unknown }, action: "SUBMITTED" | "APPROVED" | "REJECTED") {
  const payment = rows.mall_payments.find(p => input.paymentId ? p.id === input.paymentId : p.orderId === input.orderId && p.purpose === "BASE");
  if (!payment) throw new Error("RBB_PAYMENT_FIXTURE_MISSING");
  const order = rows.mall_orders.find(o => o.id === payment.orderId);
  if (!order) throw new Error("RBB_ORDER_FIXTURE_MISSING");
  const events = rows.payment_proof_events.filter(e => e.mallPaymentId === payment.id);
  const current = [...events].reverse().find(e => ["SUBMITTED", "LEGACY_CAPTURE"].includes(String(e.eventType)));
  const revision = Number(order.revision);
  const digest = createHash("sha256").update(JSON.stringify({ input, action, revision, proofEventId: current?.id ?? null })).digest("hex");
  return { operationKey: `RBB_${digest}`, expectedOrderRevision: revision, expectedProofEventId: current ? Number(current.id) : null };
}

import { getRemoteDeliveryOptions } from "../shared/remoteDeliveryConfig";
import { remoteConfigFromRows, remoteSettingsRevision } from "./services/remoteDeliverySettings";
import type { RemoteDeliverySelection } from "./services/remoteDeliverySelection";
import type { MallInputs, MallAdminInputs } from "../shared/mall";

type Row = Record<string, unknown>;
/** Historical finance fixtures use the canonical empty-settings fallback, not a mocked resolver. */
export function rbfRemoteSelection(fee: number): RemoteDeliverySelection {
  const option = getRemoteDeliveryOptions(remoteConfigFromRows([])).find(row => row.fee === fee && !row.requiresConfirmation);
  if (!option) throw new Error(`RBF_CANONICAL_DELIVERY_OPTION_MISSING:${fee}`);
  return { source: "manual", optionId: option.id, expectedRevision: remoteSettingsRevision([]) };
}
/** Only the real advisory lock statement is supported; unrelated raw SQL remains forbidden. */
export function rbfAdvisoryLock(query: { sql: string; params: unknown[] }, active: boolean, calls: string[]) {
  if (!active || query.sql !== "SELECT pg_advisory_xact_lock(hashtext('runpiggy.remote-delivery-settings.v389'))" || query.params.length) throw new Error(`RBF_UNSUPPORTED_TRANSACTION_SQL:${query.sql}`);
  calls.push("advisory:remote-delivery-settings");
  return { rows: [], rowCount: 0 };
}
export function rbfProofConditions(rows: Record<string, Row[]>, scope: "mallPaymentId" | "shipmentId", id: number, revision: number, key: string) {
  const history = rows.payment_proof_events.filter(row => row[scope] === id).sort((a, b) => Number(a.id) - Number(b.id));
  const current = history.findLast(row => ["SUBMITTED", "LEGACY_CAPTURE"].includes(String(row.eventType)));
  return { operationKey: key, expectedRevision: revision, expectedProofEventId: current ? Number(current.id) : null };
}
/** DTO enrichment is a caller fixture only: the actual service still validates identity/CAS/hash. */
export function rbfMallProofInput(rows: Record<string, Row[]>, input: MallInputs["submitPaymentProof"]): MallInputs["submitPaymentProof"] {
  const order = rows.mall_orders.find(row => row.id === input.orderId);
  const payment = rows.mall_payments.find(row => row.orderId === input.orderId && (input.paymentId ? row.id === input.paymentId : row.purpose === "BASE"));
  if (!order || !payment) throw new Error("RBF_MALL_PROOF_FIXTURE_TARGET_MISSING");
  const { operationKey, expectedRevision, expectedProofEventId } = rbfProofConditions(rows, "mallPaymentId", Number(payment.id), Number(order.revision), `rbf_submit_${payment.id}_${rows.payment_proof_events.length}`);
  return { ...input, submissionKey: operationKey, expectedOrderRevision: expectedRevision, expectedProofEventId };
}
export function rbfMallReviewInput(rows: Record<string, Row[]>, input: MallAdminInputs["reviewPayment"]): MallAdminInputs["reviewPayment"] {
  const payment = rows.mall_payments.find(row => row.id === input.paymentId);
  const order = rows.mall_orders.find(row => row.id === payment?.orderId);
  if (!payment || !order) throw new Error("RBF_MALL_REVIEW_FIXTURE_TARGET_MISSING");
  const { operationKey, expectedRevision, expectedProofEventId } = rbfProofConditions(rows, "mallPaymentId", input.paymentId, Number(order.revision), `rbf_review_${payment.id}_${rows.payment_proof_events.length}`);
  return { ...input, operationKey, expectedOrderRevision: expectedRevision, expectedProofEventId };
}
/** Per-memory client state retains original request conditions on exact retries. */
export function rbfMallCallerFixtures() {
  const attempts = new WeakMap<object, Map<string, unknown>>();
  return function enrich<T extends MallInputs["submitPaymentProof"] | MallAdminInputs["reviewPayment"]>(rows: Record<string, Row[]>, input: T): T {
    let cache = attempts.get(rows); if (!cache) { cache = new Map(); attempts.set(rows, cache); }
    const key = JSON.stringify(input);
    if (!cache.has(key)) cache.set(key, "approved" in input ? rbfMallReviewInput(rows, input) : rbfMallProofInput(rows, input));
    return structuredClone(cache.get(key)) as T;
  };
}

export function rbfShipmentCaller<T extends object>(api: T, rows: () => Record<string, Row[]>): T {
  const attempts = new Map<string, Record<string, unknown>>();
  const enrich = (input: Record<string, unknown>, action: string) => {
    const data = rows(); const shipment = data.shipments.find(row => row.id === input.id);
    if (!shipment) throw new Error("RBF_SHIPMENT_FIXTURE_TARGET_MISSING");
    return rbfProofConditions(data, "shipmentId", Number(input.id), Number(shipment.revision), `rbf_${action}_${input.id}_${data.payment_proof_events.length}`);
  };
  const wrap = (target: object, path: string[]): object => new Proxy(target, {
    get(value, key) { const child = Reflect.get(value, key); return typeof key === "string" && (typeof child === "function" || child && typeof child === "object") ? wrap(child, [...path, key]) : child; },
    apply(value, receiver, args: [Record<string, unknown>]) {
      const route = path.join("."); const input = args[0]; let next = input;
      const cacheKey = `${route}:${JSON.stringify(input)}`;
      if (attempts.has(cacheKey)) return Reflect.apply(value as (...args: unknown[]) => unknown, receiver, [structuredClone(attempts.get(cacheKey))]);
      if (route === "shipments.submitProof" && input.submissionKey === undefined) { const { operationKey, ...conditions } = enrich(input, "submit"); next = { ...input, ...conditions, submissionKey: operationKey }; }
      if (route === "admin.shipments.updateStatus" && input.proofReview === undefined && ["PENDING", "PENDING_PAYMENT"].includes(String(input.status))) next = { ...input, proofReview: { ...enrich(input, "review"), ...(input.status === "PENDING_PAYMENT" ? { reasonCode: "OTHER", customerReason: "核款資料不符，請核對後補傳。" } : {}) } };
      if (route === "admin.shipments.batchApprove" && input.proofs === undefined) next = { ...input, proofs: (input.ids as number[]).map(id => ({ id, ...enrich({ id }, "batch") })) };
      if (["admin.transfers.approve", "admin.transfers.reject"].includes(route) && input.operationKey === undefined) {
        next = { ...rbfTransferReviewInput(rows(), Number(input.id), route.endsWith("reject") ? "reject" : "approve"), ...(route.endsWith("reject") ? { reasonCode: "OTHER", customerReason: String(input.reason ?? "核款資料不符，請核對後補傳。") } : {}) };
      }
      if (next !== input) attempts.set(cacheKey, structuredClone(next));
      return Reflect.apply(value as (...args: unknown[]) => unknown, receiver, [next]);
    },
  });
  return wrap(api, []) as T;
}

/** Synthetic public URL matches the actual cloudinary_cloud_name fixture; no whitelist guard is mocked. */
export const rbfProofUrl = "https://res.cloudinary.com/rbf-fixture/image/upload/v1/shipment-proofs/fixture.jpg";
export function rbfTransferReviewInput(rows: Record<string, Row[]>, id: number, action = "approve") {
  const transfer = rows.bank_transfers.find(row => row.id === id);
  if (!transfer) throw new Error("RBF_TRANSFER_FIXTURE_TARGET_MISSING");
  const payment = rows.payments.find(row => row.id === transfer.paymentId);
  const shipment = payment?.relatedType === "shipment" ? rows.shipments.find(row => row.id === payment.relatedId) : undefined;
  const conditions = rbfProofConditions(rows, "shipmentId", Number(shipment?.id ?? 0), Number(shipment?.revision ?? 1), `rbf_transfer_${action}_${id}_${rows.payment_proof_events.length}`);
  return { id, ...conditions, expectedTransfer: { status: String(transfer.status) as "pending" | "reviewing" | "approved" | "rejected", receiptImageUrl: transfer.receiptImageUrl == null ? null : String(transfer.receiptImageUrl), reviewedAt: transfer.reviewedAt instanceof Date ? transfer.reviewedAt.toISOString() : null, updatedAt: transfer.updatedAt instanceof Date ? transfer.updatedAt.toISOString() : "2026-11-17T00:00:00.000Z" } };
}

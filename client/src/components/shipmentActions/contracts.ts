import type { WebSession } from "@/lib/v402W0/session";

export type Gateway = "ecpay" | "newebpay";
export type CheckoutResult = {
  shipmentId: number;
  paymentId: number;
  revision: number;
  method: "transfer" | Gateway;
  baseCents: string;
  feeCents: string;
  totalCents: string;
  operationKey: string;
  state: "ready" | "paid" | "unknown";
  appPaymentHandoff?: { gateway: Gateway; url: string };
  replayed: boolean;
};
export type SeaFundingInput = { inventoryId?: string; coins?: number; cashCents?: string };
export type SeaFundingPreview = {
  input: SeaFundingInput;
  requestedItems: Array<{ inventoryId: string; title: string }>;
  itemDiscountCents: string; coinDiscountCents: string; cashCents: string; netCents: string;
};
export type CheckoutOptions = {
  shipmentId: number;
  revision: number;
  baseCents: string | null;
  payable: boolean;
  reason: string | null;
  transferEnabled: boolean;
  walletEnabled: boolean;
  pointsEnabled: boolean;
  confirmationToken: string | null;
  options: Array<{
    id: "transfer" | Gateway;
    label: string;
    baseCents: string;
    feeCents: string;
    totalCents: string;
  }>;
  seaPreview?: SeaFundingPreview;
  // Discovery is metadata only. Never navigate using this field.
  operation?: Omit<CheckoutResult, "appPaymentHandoff"> | null;
};
export type CheckoutInput = {
  id: number;
  method: "transfer" | Gateway;
  seaFunding?: SeaFundingInput;
  expectedRevision: number;
  confirmationToken: string;
  operationKey: string;
};
export type PaymentAPI = {
  options(input: { id: number; seaFunding?: SeaFundingInput }): Promise<CheckoutOptions>;
  receipt(input: {
    id: number;
    key: string;
  }): Promise<CheckoutResult | { state: "unconfirmed" }>;
  checkout(input: CheckoutInput): Promise<CheckoutResult>;
};
export type CancellationView = {
  shipmentId: number;
  shipmentNo?: string | null;
  revision: number;
  state:
    | "NONE"
    | "PENDING_REVIEW"
    | "PAYMENT_CHECK_REQUIRED"
    | "VOID_PENDING"
    | "CANCELLED"
    | "REJECTED";
  requestKey: string | null;
  canCancelDirect: boolean;
  canRequestReview: boolean;
  blockReason: string | null;
  reason: string | null;
  customerReason?: string | null;
  reviewReason?: string | null;
  paid: boolean;
  invoiceStatus: "NONE" | "ISSUED" | "VOID_PENDING" | "VOIDED" | "UNKNOWN";
  refundStatus: "NOT_REQUIRED" | "MANUAL_REVIEW";
};
export type CancellationInput = {
  shipmentId: number;
  expectedRevision: number;
  operationKey: string;
  reason: string;
};
export type ReviewInput = CancellationInput & {
  requestKey: string;
  decision: "APPROVE" | "REJECT" | "CHECK";
};
export type CancellationAPI = {
  status(input: { id: number }): Promise<CancellationView>;
  request(input: CancellationInput): Promise<CancellationView>;
};
export type CancellationAdminAPI = CancellationAPI & {
  queue(input: { limit: 50 }): Promise<CancellationView[]>;
  review(input: ReviewInput): Promise<CancellationView>;
};
export type ActionScope = WebSession;
export const actionButtonClass =
  "min-h-11 h-auto max-w-full whitespace-normal break-words py-2";
export const actionPanelClass =
  "min-w-0 rounded-xl border border-primary/35 bg-primary/5 p-[12px] sm:p-4 space-y-3 [overflow-wrap:anywhere] [&>*]:min-w-0";
const keyPattern = /^[A-Za-z0-9_-]{16,128}$/;
export const validActionKey = (key: unknown): key is string =>
  typeof key === "string" && keyPattern.test(key);
export const newActionKey = () =>
  `web_${globalThis.crypto.randomUUID().replace(/-/g, "")}`;
export const actionStorageKey = (kind: string, owner: number, id: number) =>
  `runpiggy:shipment-actions:v1:${kind}:${owner}:${id}`;
export function readActionKey(storageKey: string): string | null {
  const raw = window.localStorage.getItem(storageKey);
  if (raw === null) return null;
  if (!validActionKey(raw)) throw new Error("invalid operation index");
  return raw;
}
/** Persist before any POST. Failure means not sent, never a speculative write. */
export function saveActionKey(storageKey: string, key: string) {
  try {
    if (!validActionKey(key)) return false;
    window.localStorage.setItem(storageKey, key);
    return window.localStorage.getItem(storageKey) === key;
  } catch {
    return false;
  }
}
export function clearActionKey(storageKey: string) {
  try {
    window.localStorage.removeItem(storageKey);
    return window.localStorage.getItem(storageKey) === null;
  } catch {
    return false;
  }
}
export function isDefiniteRejection(error: unknown) {
  const e = error as {
    data?: { code?: string; httpStatus?: number };
    shape?: { data?: { code?: string; httpStatus?: number } };
  };
  const d = e?.data ?? e?.shape?.data;
  return (
    [
      "BAD_REQUEST",
      "UNAUTHORIZED",
      "FORBIDDEN",
      "NOT_FOUND",
      "CONFLICT",
      "PRECONDITION_FAILED",
      "UNPROCESSABLE_CONTENT",
    ].includes(d?.code ?? "") ||
    [400, 401, 403, 404, 409, 412, 422].includes(d?.httpStatus ?? 0)
  );
}
/** Only the official same-origin handoff or the exact production API origin. */
export function safePaymentHandoff(value: unknown): string | null {
  if (
    typeof value !== "string" ||
    !value ||
    value.includes("\\") ||
    /[\u0000-\u0020]/.test(value)
  )
    return null;
  try {
    const url = new URL(value, window.location.origin);
    const originAllowed =
      url.origin === window.location.origin ||
      url.origin === "https://runpiggy-api.onrender.com";
    if (
      !originAllowed ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      !/^\/api\/app-payment-handoff\/[^/]+$/.test(url.pathname)
    )
      return null;
    if (url.origin !== window.location.origin && url.protocol !== "https:")
      return null;
    return url.href;
  } catch {
    return null;
  }
}

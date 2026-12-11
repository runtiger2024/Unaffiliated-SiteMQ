import {
  isCurrentWebSession,
  getWebSessionCleanupStatus,
  type WebSession,
} from "@/lib/v402W0/session";

import type {
  CashBalanceResult,
  CashOperationView,
  CashOperationsResult,
  CashShipmentPreview,
  CashApplyShipmentInput,
  CashApplyResult,
  CashOperationReceipt,
} from "@shared/cashWallet";
export type CashBalance1211 = CashBalanceResult;
export type CashOperation1211 = CashOperationView;
export type CashOperations1211 = CashOperationsResult;
export type CashCursor1211 = NonNullable<CashOperationsResult["nextCursor"]>;
export type CashPreview1211 = CashShipmentPreview;
export type CashApplyInput1211 = CashApplyShipmentInput;
export type CashResult1211 = CashApplyResult;
export type CashReceipt1211 = CashOperationReceipt;
export interface CashWalletAPI1211 {
  balance: (input: Record<string, never>) => Promise<CashBalance1211>;
  operations: (input: {
    limit: number;
    cursor?: CashCursor1211;
  }) => Promise<CashOperations1211>;
}
export interface CashShipmentAPI1211 {
  previewShipment: (input: {
    shipmentId: number;
    cashCents: string;
  }) => Promise<CashPreview1211>;
  applyShipment: (input: CashApplyInput1211) => Promise<CashResult1211>;
  operationReceipt: (input: {
    operationKey: string;
  }) => Promise<CashReceipt1211>;
}
export const validCashCents1211 = (value: string): boolean =>
  /^(0|[1-9][0-9]{0,11})$/.test(value);
export function cashMoney1211(value: string | null | undefined): string {
  if (value == null || !validCashCents1211(value)) return "尚未取得金額";
  const cents = BigInt(value);
  return `NT$ ${(cents / BigInt(100)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${(cents % BigInt(100)).toString().padStart(2, "0")}`;
}
export function cashInputCents1211(value: string): string | null {
  if (!/^(0|[1-9][0-9]{0,9})(\.[0-9]{1,2})?$/.test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  const cents = (
    BigInt(whole) * BigInt(100) +
    BigInt(fraction.padEnd(2, "0"))
  ).toString();
  return validCashCents1211(cents) ? cents : null;
}
export const CASH_LOOKUP_PREFIX1211 = "runpiggy_cash_1211_v1:";
export interface CashLookup1211 {
  version: 1;
  ownerId: number;
  shipmentId: number;
  operationKey: string;
}
export interface CashLookupIO1211 {
  read: () => string | null;
  save: (value: string) => void;
}
export function cashLookupIO1211(
  ownerId: number,
  shipmentId: number
): CashLookupIO1211 {
  const key = `${CASH_LOOKUP_PREFIX1211}${ownerId}:${shipmentId}`;
  return {
    read: () => window.localStorage.getItem(key),
    save: value => window.localStorage.setItem(key, value),
  };
}
export function cashScopeCurrent1211(scope: WebSession): boolean {
  return (
    scope.accountId !== null &&
    isCurrentWebSession(scope) &&
    ["idle", "completed"].includes(getWebSessionCleanupStatus())
  );
}
export type CashPhase1211 =
  | "idle"
  | "previewing"
  | "preview"
  | "applying"
  | "unknown"
  | "confirmed"
  | "blocked";
export interface CashPaymentState1211 {
  phase: CashPhase1211;
  preview: CashPreview1211 | null;
  result: CashResult1211 | null;
  receipt: CashReceipt1211 | null;
  operationKey: string | null;
  error: string | null;
  checkingReceipt: boolean;
}
const lanes = new Set<string>();
const validKey = (value: string) => /^[A-Za-z0-9_-]{8,128}$/.test(value);
function newKey(): string {
  const bytes = new Uint8Array(24);
  globalThis.crypto.getRandomValues(bytes);
  return `cash_${Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("")}`;
}
function validPreview(
  p: CashPreview1211,
  id: number,
  revision: number,
  cents: string
): boolean {
  if (
    p.shipmentId !== id ||
    p.revision !== revision ||
    p.requestedCashCents !== cents ||
    !validCashCents1211(p.requestedCashCents) ||
    (p.feeCents !== null && !validCashCents1211(p.feeCents)) ||
    (p.availableCashCents !== null && !validCashCents1211(p.availableCashCents))
  )
    return false;
  // Ineligible snapshots can legitimately lack a canonical payment or T.
  if (!p.eligible)
    return (
      p.confirmationToken === null &&
      (p.remainingTransferCents === null ||
        validCashCents1211(p.remainingTransferCents))
    );
  return (
    p.feeCents !== null &&
    validCashCents1211(p.feeCents) &&
    p.paymentId !== null &&
    Number.isSafeInteger(p.paymentId) &&
    p.paymentId > 0 &&
    p.remainingTransferCents !== null &&
    validCashCents1211(p.remainingTransferCents) &&
    BigInt(p.requestedCashCents) + BigInt(p.remainingTransferCents) ===
      BigInt(p.feeCents) &&
    (p.mode === "CASH_FULL"
      ? p.remainingTransferCents === "0" && cents !== "0"
      : p.mode === "MIXED"
        ? p.remainingTransferCents !== "0" && cents !== "0"
        : p.mode === "TRANSFER_ONLY" && cents === "0")
  );
}
function validResult(
  r: CashResult1211,
  id: number,
  key: string,
  preview?: CashPreview1211
): boolean {
  return (
    /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(
      r.operationId
    ) &&
    Number.isSafeInteger(r.eventId) &&
    r.eventId > 0 &&
    Number.isSafeInteger(r.revision) &&
    r.revision > 0 &&
    r.shipmentId === id &&
    r.operationKey === key &&
    Number.isSafeInteger(r.paymentId) &&
    r.paymentId > 0 &&
    [
      r.feeCents,
      r.cashAppliedCents,
      r.remainingTransferCents,
      r.balanceAfterCents,
    ].every(validCashCents1211) &&
    BigInt(r.cashAppliedCents) > BigInt(0) &&
    BigInt(r.cashAppliedCents) + BigInt(r.remainingTransferCents) ===
      BigInt(r.feeCents) &&
    (r.mode === "CASH_FULL"
      ? r.paymentState === "PAID" &&
        r.shipmentStatus === "PENDING" &&
        r.remainingTransferCents === "0" &&
        typeof r.paidAt === "string" &&
        Number.isFinite(Date.parse(r.paidAt)) &&
        Date.parse(r.paidAt) <= Date.now()
      : r.mode === "MIXED" &&
        r.paymentState === "PENDING_TRANSFER" &&
        r.shipmentStatus === "PENDING_PAYMENT" &&
        r.remainingTransferCents !== "0" &&
        r.paidAt === null) &&
    (!preview ||
      (r.paymentId === preview.paymentId &&
        r.revision === preview.revision + 1 &&
        r.feeCents === preview.feeCents &&
        r.cashAppliedCents === preview.requestedCashCents &&
        r.remainingTransferCents === preview.remainingTransferCents))
  );
}
const UNKNOWN_TEXT =
  "付款結果尚待確認，請勿再次抵用或重複轉帳。只能查詢原付款結果。";

/** A disposed or stale owner cannot publish data/callbacks. A saved lookup is never cleared by unknown/confirmed. */
export function createCashPayment1211(input: {
  scope: WebSession;
  shipmentId: number;
  revision: number;
  api: CashShipmentAPI1211;
  io: CashLookupIO1211;
  isCurrent?: () => boolean;
  makeKey?: () => string;
  canApply?: () => boolean;
  onLock?: (locked: boolean) => void;
  onApplied?: (result: CashResult1211) => void;
  onReceipt?: (receipt: CashReceipt1211) => void;
}) {
  let alive = true,
    generation = 0,
    busy = false;
  const lane = `${input.scope.accountId}:${input.shipmentId}`;
  const listeners = new Set<() => void>();
  let state: CashPaymentState1211 = {
    phase: "idle",
    preview: null,
    result: null,
    receipt: null,
    operationKey: null,
    error: null,
    checkingReceipt: false,
  };
  const current = () =>
    alive && (input.isCurrent?.() ?? cashScopeCurrent1211(input.scope));
  const publish = (patch: Partial<CashPaymentState1211>) => {
    if (current()) {
      state = { ...state, ...patch };
      listeners.forEach(fn => fn());
    }
  };
  try {
    const raw = input.io.read();
    if (raw !== null) {
      const row: unknown = JSON.parse(raw);
      if (
        !row ||
        typeof row !== "object" ||
        !("version" in row) ||
        row.version !== 1 ||
        !("ownerId" in row) ||
        row.ownerId !== input.scope.accountId ||
        !("shipmentId" in row) ||
        row.shipmentId !== input.shipmentId ||
        !("operationKey" in row) ||
        typeof row.operationKey !== "string" ||
        !validKey(row.operationKey) ||
        Object.keys(row).length !== 4
      )
        throw Error("invalid lookup");
      state = {
        ...state,
        phase: "unknown",
        operationKey: row.operationKey,
        error: UNKNOWN_TEXT,
      };
    }
  } catch {
    state = {
      ...state,
      phase: "blocked",
      error: "原現金操作保存無法讀取，請先核對原集運單；不得再次抵用。",
    };
  }
  const irreversible = () => !!state.operationKey || state.phase === "blocked";
  return {
    getSnapshot: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    dispose: () => {
      alive = false;
      generation++;
      listeners.clear();
    },
    invalidatePreview: () => {
      if (!current() || irreversible()) return;
      generation++;
      publish({ phase: "idle", preview: null, error: null });
    },
    async preview(cashCents: string) {
      if (
        !current() ||
        irreversible() ||
        busy ||
        !validCashCents1211(cashCents)
      )
        return;
      const ticket = ++generation;
      publish({ phase: "previewing", preview: null, error: null });
      try {
        const result = await input.api.previewShipment({
          shipmentId: input.shipmentId,
          cashCents,
        });
        if (!current() || ticket !== generation) return;
        if (!validPreview(result, input.shipmentId, input.revision, cashCents))
          throw Error("invalid preview");
        publish({ phase: "preview", preview: result });
      } catch {
        if (current() && ticket === generation)
          publish({
            phase: "idle",
            preview: null,
            error: "未取得有效試算，尚未扣款。請重新讀取本單資格。",
          });
      }
    },
    async apply() {
      const p = state.preview;
      if (
        !current() ||
        input.canApply?.() === false ||
        irreversible() ||
        busy ||
        lanes.has(lane) ||
        state.phase !== "preview" ||
        !p ||
        !p.eligible ||
        p.requestedCashCents === "0" ||
        !p.confirmationToken ||
        !/^[a-f0-9]{64}$/.test(p.confirmationToken) ||
        p.availableCashCents === null ||
        BigInt(p.requestedCashCents) > BigInt(p.availableCashCents)
      )
        return;
      busy = true;
      lanes.add(lane);
      generation++;
      let key: string;
      try {
        key = (input.makeKey ?? newKey)();
        if (!validKey(key)) throw Error("invalid key");
        if (input.io.read() !== null) throw Error("lookup already exists");
        const row: CashLookup1211 = {
          version: 1,
          ownerId: input.scope.accountId!,
          shipmentId: input.shipmentId,
          operationKey: key,
        };
        const encoded = JSON.stringify(row);
        input.io.save(encoded);
        if (input.io.read() !== encoded || !current())
          throw Error("lookup not durable");
      } catch {
        busy = false;
        lanes.delete(lane);
        publish({
          phase: "blocked",
          preview: null,
          error: "無法安全保存原付款查詢資料，未送出抵用。請核對原單後再處理。",
        });
        return;
      }
      publish({ phase: "applying", operationKey: key, error: null });
      if (current()) input.onLock?.(true);
      try {
        if (!current() || input.canApply?.() === false) {
          publish({ phase: "unknown", preview: null, error: UNKNOWN_TEXT });
          return;
        }
        const result = await input.api.applyShipment({
          shipmentId: input.shipmentId,
          cashCents: p.requestedCashCents,
          expectedRevision: p.revision,
          operationKey: key,
          confirmationToken: p.confirmationToken!,
        });
        if (!current()) return;
        if (!validResult(result, input.shipmentId, key, p))
          throw Error("invalid result");
        publish({ phase: "confirmed", result, preview: null });
        input.onApplied?.(result);
      } catch {
        publish({ phase: "unknown", preview: null, error: UNKNOWN_TEXT });
      } finally {
        busy = false;
        lanes.delete(lane);
      }
    },
    async receipt() {
      const key = state.operationKey;
      if (
        !current() ||
        !key ||
        busy ||
        state.checkingReceipt ||
        state.phase === "applying"
      )
        return;
      busy = true;
      publish({ checkingReceipt: true });
      input.onLock?.(true);
      try {
        const receipt = await input.api.operationReceipt({ operationKey: key });
        if (!current()) return;
        if (
          (receipt.state === "UNKNOWN" && receipt.result !== null) ||
          receipt.retryAllowed !== false ||
          (receipt.state !== "UNKNOWN" && receipt.state !== "CONFIRMED") ||
          (receipt.authoritative.shipment &&
            receipt.authoritative.shipment.id !== input.shipmentId)
        )
          throw Error("invalid receipt");
        if (receipt.state === "CONFIRMED") {
          if (
            !receipt.result ||
            !("cashAppliedCents" in receipt.result) ||
            !validResult(receipt.result, input.shipmentId, key)
          )
            throw Error("invalid receipt identity");
          publish({
            phase: "confirmed",
            result: receipt.result,
            receipt,
            error: null,
          });
          input.onApplied?.(receipt.result);
        } else publish({ phase: "unknown", receipt, error: UNKNOWN_TEXT });
        input.onReceipt?.(receipt);
      } catch {
        publish({ error: "原付款結果暫時無法讀取；請勿再次抵用或重複轉帳。" });
      } finally {
        busy = false;
        publish({ checkingReceipt: false });
      }
    },
  };
}

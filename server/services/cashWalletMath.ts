import { createHash } from "node:crypto";
import { TRPCError } from "@trpc/server";
import type { Shipment } from "../../drizzle/schema";
export const MAX_CENTS = BigInt(999999999999);
export function cashError(
  message: string,
  code:
    | "CONFLICT"
    | "PRECONDITION_FAILED"
    | "FORBIDDEN"
    | "NOT_FOUND"
    | "BAD_REQUEST" = "CONFLICT"
): never {
  throw new TRPCError({ code, message });
}
export function cashObject(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}
export function cashStable(value: unknown): string {
  if (value === undefined) return "null";
  if (typeof value === "bigint") return JSON.stringify(value.toString());
  if (value instanceof Date) return JSON.stringify(value.toISOString());
  if (Array.isArray(value)) return `[${value.map(cashStable).join(",")}]`;
  if (value !== null && typeof value === "object")
    return `{${Object.entries(cashObject(value))
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([k, v]) => `${JSON.stringify(k)}:${cashStable(v)}`)
      .join(",")}}`;
  return JSON.stringify(value);
}
export function cashHash(value: unknown): string {
  return createHash("sha256").update(cashStable(value)).digest("hex");
}
/** No exponent, rounding, float arithmetic, tolerance or numeric null coercion. */
export function decimalToCashCents(value: unknown): bigint {
  if (
    typeof value !== "string" &&
    (typeof value !== "number" || !Number.isFinite(value))
  )
    return cashError("CASH_AMOUNT_INVALID");
  const m = /^(0|[1-9][0-9]*)(?:\.([0-9]{1,2}))?$/.exec(String(value));
  if (!m) return cashError("CASH_AMOUNT_INVALID");
  const cents =
    BigInt(m[1]) * BigInt(100) + BigInt((m[2] ?? "").padEnd(2, "0"));
  if (cents > MAX_CENTS) return cashError("CASH_AMOUNT_OUT_OF_RANGE");
  return cents;
}
export function centsToCashDecimal(cents: bigint): string {
  const sign = cents < BigInt(0) ? "-" : "";
  const n = cents < BigInt(0) ? -cents : cents;
  if (n > MAX_CENTS) cashError("CASH_AMOUNT_OUT_OF_RANGE");
  return `${sign}${n / BigInt(100)}.${(n % BigInt(100)).toString().padStart(2, "0")}`;
}
export function cashSourceKey(source: {
  kind: string;
  bankAccountScope: string;
  receiptReference: string;
}): string {
  return cashHash([
    source.kind,
    source.bankAccountScope.trim(),
    source.receiptReference.trim(),
  ]);
}
export function cashShipmentFingerprint(s: Shipment): string {
  return cashHash({
    id: s.id,
    userId: s.userId,
    shipmentNo: s.shipmentNo,
    totalCost: s.totalCost,
    paymentSurcharge: s.paymentSurcharge,
    paymentMethod: s.paymentMethod,
    transactionId: s.transactionId,
    pointsUsed: s.pointsUsed,
    pointsDiscount: s.pointsDiscount,
    breakdownJson: s.breakdownJson,
    warehouseId: s.warehouseId,
    sourceOrderId: s.sourceOrderId,
    sourceOrderItemId: s.sourceOrderItemId,
    packageCount: s.packageCount,
    totalWeight: s.totalWeight,
    totalCbm: s.totalCbm,
    totalCai: s.totalCai,
  });
}
/** Only exact binary32 values may be projected to historical transactions.amount real. */
export function cashLegacyReal(cents: bigint): number | null {
  const decimal = centsToCashDecimal(cents),
    value = Number(decimal);
  if (!Number.isFinite(value) || Math.fround(value) !== value) return null;
  const readback = String(value),
    negative = readback.startsWith("-");
  try {
    const exact = decimalToCashCents(negative ? readback.slice(1) : readback);
    return (negative ? -exact : exact) === cents ? value : null;
  } catch {
    return null;
  }
}
export function cashInstant(
  v: Date | string | null | undefined
): string | null {
  if (!v) return null;
  const d = v instanceof Date ? v : new Date(v);
  return Number.isFinite(d.getTime()) ? d.toISOString() : null;
}

import { TRPCError } from "@trpc/server";
import { createHash } from "node:crypto";
import { decimalUnits, unitsDecimal } from "../../shared/mallV397Pricing";
import { exactShipmentAmount } from "./v414ProofEligibility";

const fail = (message: string): never => { throw new TRPCError({ code: "PRECONDITION_FAILED", message }); };
export const pointsObject = (v: unknown): Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : {};
export function pointsStable(v: unknown): string {
  if (v === undefined) return "null";
  if (Array.isArray(v)) return `[${v.map(pointsStable).join(",")}]`;
  if (v !== null && typeof v === "object") return `{${Object.entries(pointsObject(v)).sort(([a], [b]) => a.localeCompare(b)).map(([k, val]) => `${JSON.stringify(k)}:${pointsStable(val)}`).join(",")}}`;
  return JSON.stringify(v);
}
export const pointsHash = (v: unknown): string => createHash("sha256").update(pointsStable(v)).digest("hex");
export function exactPoints(value: unknown): string {
  try { return exactShipmentAmount(value); } catch { return fail("POINTS_DECIMAL_INVALID"); }
}
/** DB numeric may retain finer historic residue. Never round or parse via Number. */
export function exactPointsBalance(value: unknown): string {
  try {
    if (typeof value !== "string" && (typeof value !== "number" || !Number.isFinite(value))) throw new Error();
    return unitsDecimal(decimalUnits(String(value), 12, 10), 12);
  } catch { return fail("POINTS_DECIMAL_INVALID"); }
}
/** Compatibility wire format; its numeric value is always a nonnegative integer. */
export function integerPoints(value: unknown): string {
  return unitsDecimal(decimalUnits(exactPointsBalance(value), 12, 10) / BigInt(1000000000000) * BigInt(100), 2);
}
/** Validate the full residue after an integer-only SQL debit, without binary math. */
export function pointsBalanceAfterDebit(balance: unknown, pointsUsed: string): string {
  const before = decimalUnits(exactPointsBalance(balance), 12, 10);
  const debit = decimalUnits(pointsUsed, 2, 10);
  if (debit % BigInt(100) !== BigInt(0) || debit * BigInt(10000000000) > before) return fail("POINTS_BALANCE_READBACK_INVALID");
  return unitsDecimal(before - debit * BigInt(10000000000), 12);
}
export interface PointsConfig { pointsToCashRate: string; maxRedeemPercent: string }
export function validatePointsConfig(value: unknown): PointsConfig {
  let raw = value;
  if (typeof raw === "string") { try { raw = JSON.parse(raw); } catch { return fail("POINTS_CONFIG_INVALID"); } }
  const row = pointsObject(raw);
  try {
    const parse = (v: unknown) => {
      if (typeof v !== "string" && (typeof v !== "number" || !Number.isFinite(v))) throw new Error();
      return decimalUnits(String(v), 6, 6);
    };
    const rate = parse(row.points_to_cash_rate), cap = parse(row.max_redeem_percent);
    // cap=0 explicitly disables redemption. No fallback for missing/zero/invalid values.
    if (rate <= BigInt(0) || cap < BigInt(0) || cap > BigInt(1000000)) throw new Error();
    return { pointsToCashRate: unitsDecimal(rate, 6), maxRedeemPercent: unitsDecimal(cap, 6) };
  } catch { return fail("POINTS_CONFIG_INVALID"); }
}
/** Existing PG real money/ledger is not an exact decimal column. Until approved
 * numeric migration, refuse amounts whose exact JS value cannot survive float32. */
export function assertPointsRealSafe(value: string): void {
  const n = Number(value);
  if (!Number.isFinite(n) || Math.fround(n) !== n) fail("POINTS_STORAGE_PRECISION_UNSUPPORTED");
}
export interface PointsAmounts { pointsUsed: string; pointsDiscount: string; netAmount: string; grossAmount: string }
/** Frozen v1 arithmetic: only historical snapshot validation may call this. */
function calculatePointsRedemptionV1(gross: unknown, requested: unknown, available: unknown, config: PointsConfig): PointsAmounts {
  const grossAmount = exactPoints(gross), request = exactPoints(requested), balance = exactPoints(available);
  const g = decimalUnits(grossAmount, 2, 10), u = decimalUnits(request, 2, 10), a = decimalUnits(balance, 2, 10);
  const r = decimalUnits(config.pointsToCashRate, 6, 6), m = decimalUnits(config.maxRedeemPercent, 6, 6);
  if (g <= BigInt(0) || r <= BigInt(0) || m > BigInt(1000000)) return fail("POINTS_AMOUNT_NOT_PAYABLE");
  const limit = [u * r, a * r, g * m].reduce((x, y) => x < y ? x : y);
  // Same whole-TWD discount semantics as legacy; division must fit cent points EXACTLY.
  const discountWhole = limit / BigInt(100000000);
  const numerator = discountWhole * BigInt(100000000);
  if (numerator % r !== BigInt(0)) return fail("POINTS_DECIMAL_UNREPRESENTABLE");
  const p = numerator / r, d = discountWhole * BigInt(100), net = g - d;
  if (net <= BigInt(0) || p > u || p > a) return fail("POINTS_AMOUNT_NOT_PAYABLE");
  const result = { grossAmount, pointsUsed: unitsDecimal(p, 2), pointsDiscount: unitsDecimal(d, 2), netAmount: unitsDecimal(net, 2) };
  assertPointsRealSafe(result.netAmount); assertPointsRealSafe(result.pointsUsed);
  return result;
}
/** v2: integer-only points and whole-TWD discount, dynamic rate/cap, exact BigInt.
 * Gross/net keep their existing cent precision; never reprice the shipment. */
export function calculatePointsRedemption(gross: unknown, requested: unknown, available: unknown, config: PointsConfig): PointsAmounts {
  const grossAmount = exactPoints(gross), g = decimalUnits(grossAmount, 2, 10);
  const u = decimalUnits(integerPoints(requested), 2, 10) / BigInt(100);
  const a = decimalUnits(integerPoints(available), 2, 10) / BigInt(100);
  const r = decimalUnits(config.pointsToCashRate, 6, 6), m = decimalUnits(config.maxRedeemPercent, 6, 6);
  if (g <= BigInt(0) || r <= BigInt(0) || m > BigInt(1000000)) return fail("POINTS_AMOUNT_NOT_PAYABLE");
  const discountCap = g * m / BigInt(100000000);
  const pointsCap = discountCap * BigInt(1000000) / r;
  let p = [u, a, pointsCap].reduce((x, y) => x < y ? x : y);
  const discountWhole = p * r / BigInt(1000000);
  if (discountWhole === BigInt(0)) p = BigInt(0); // Never debit for zero discount.
  const d = discountWhole * BigInt(100), net = g - d;
  if (net <= BigInt(0) || p > u || p > a || discountWhole > discountCap) return fail("POINTS_AMOUNT_NOT_PAYABLE");
  const result = { grossAmount, pointsUsed: unitsDecimal(p * BigInt(100), 2), pointsDiscount: unitsDecimal(d, 2), netAmount: unitsDecimal(net, 2) };
  assertPointsRealSafe(result.netAmount); assertPointsRealSafe(result.pointsUsed);
  return result;
}
export interface PointsSavedResult extends PointsAmounts { shipmentId: number; revision: number; operationKey: string; paymentId: number; replayed: boolean }
export interface PointsSnapshot extends PointsAmounts, PointsConfig { version: 1 | 2; shipmentId: number; userId: number; operationKey: string; requestHash: string; result: PointsSavedResult }
/** This validates saved arithmetic only. Never reprices a historical shipment,
 * consults live reward config, or deducts any wallet points. */
export function savedPointsSnapshot(row: { id?: number; userId?: number; revision?: number; breakdownJson: unknown; totalCost?: unknown; pointsUsed?: unknown; pointsDiscount?: unknown }): PointsSnapshot | null {
  const data = pointsObject(row.breakdownJson), raw = data.pointsRedemption;
  if (raw === undefined) return null;
  const s = pointsObject(raw), result = pointsObject(s.result);
  try {
    if (s.version !== 1 && s.version !== 2 || s.shipmentId !== row.id || s.userId !== row.userId || typeof s.operationKey !== "string" || !/^[A-Za-z0-9_-]{8,128}$/.test(s.operationKey) || typeof s.requestHash !== "string" || !/^[a-f0-9]{64}$/.test(s.requestHash) || typeof s.grossAmount !== "string" || typeof s.netAmount !== "string" || typeof s.pointsUsed !== "string" || typeof s.pointsDiscount !== "string") throw new Error();
    const config = validatePointsConfig({ points_to_cash_rate: s.pointsToCashRate, max_redeem_percent: s.maxRedeemPercent });
    const calculated = (s.version === 1 ? calculatePointsRedemptionV1 : calculatePointsRedemption)(s.grossAmount, s.pointsUsed, s.pointsUsed, config);
    for (const key of ["grossAmount", "netAmount", "pointsUsed", "pointsDiscount"] as const) if (calculated[key] !== s[key] || result[key] !== s[key]) throw new Error();
    if (s.pointsUsed === "0.00" || exactPoints(row.totalCost) !== s.netAmount || exactPoints(row.pointsUsed) !== s.pointsUsed || exactPoints(row.pointsDiscount) !== s.pointsDiscount || data.mode === "sea_express" && data.settlementVersion === 398 && exactPoints(data.finalTotal) !== s.grossAmount || result.shipmentId !== row.id || result.operationKey !== s.operationKey || !Number.isSafeInteger(result.revision) || Number(result.revision) > Number(row.revision) || Number(result.revision) < 2 || !Number.isSafeInteger(result.paymentId) || Number(result.paymentId) < 1 || result.replayed !== false) throw new Error();
    return s as unknown as PointsSnapshot;
  } catch { return fail("POINTS_SNAPSHOT_INVALID"); }
}

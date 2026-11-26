import { TRPCError } from "@trpc/server";
import type { MemberPointsDTO } from "../../shared/agentSubscription";
import type { RewardSource } from "../../shared/agentRewards";
import { validateRewardSource } from "./agentRewardsStore";
import { exactPointsBalance, integerPoints, pointsHash } from "./shipmentPointsMath";
import { decimalUnits, unitsDecimal } from "../../shared/mallV397Pricing";

export const annualPointsFail = (message: string): never => { throw new TRPCError({ code: "PRECONDITION_FAILED", message }); };
export const annualInt = (n: number): number => Number.isSafeInteger(n) && n >= 0 ? n : annualPointsFail("年費積分須為安全整數");
export function annualRequiredPoints(moneyCents: number): number {
  annualInt(moneyCents);
  if (!moneyCents || moneyCents % 100) return annualPointsFail("年費需為整數元才能全額積分折抵");
  return moneyCents / 100;
}
export const ordinaryIntegerPoints = (raw: unknown): number => annualInt(Number(integerPoints(raw)));
export function pointsBalanceAfterReturn(raw: unknown, points: number): string {
  const balance = decimalUnits(exactPointsBalance(raw), 12, 10);
  return unitsDecimal(balance + BigInt(annualInt(points)) * BigInt(1000000000000), 12);
}
/** Immutable original bucket identity, not a guessed shipping/withdrawal identity. */
export function annualSourceIdentity(s: RewardSource): string {
  return pointsHash({ id: s.id, ownerId: s.ownerId, orderKey: s.orderKey, paymentEventId: s.paymentEventId, eligibility: s.eligibility, eligiblePeriod: s.eligiblePeriod, earnedAt: s.earnedAt, pointValueMoneyCents: s.pointValueMoneyCents, policyRevision: s.policyRevision });
}
export interface AnnualPointAllocation { sourceId: string; points: number; identityHash: string }
export interface AnnualPointsReservation {
  version: 1; purchaseId: number; ownerId: number; points: number;
  walletId: number | null; ordinaryPoints: number; ordinaryLedgerId: number | null;
  allocations: AnnualPointAllocation[];
}
export function validateAnnualReservation(raw: unknown, purchaseId: number, ownerId: number, points: number): AnnualPointsReservation {
  const r = raw as AnnualPointsReservation;
  if (!r || r.version !== 1 || r.purchaseId !== purchaseId || r.ownerId !== ownerId || r.points !== points || !Array.isArray(r.allocations) ||
    annualInt(r.ordinaryPoints) > points || (r.ordinaryPoints > 0 && (!Number.isSafeInteger(r.walletId) || !Number.isSafeInteger(r.ordinaryLedgerId))) ||
    (r.ordinaryPoints === 0 && (r.walletId !== null || r.ordinaryLedgerId !== null)) || new Set(r.allocations.map(a => a.sourceId)).size !== r.allocations.length ||
    r.allocations.some(a => !a.sourceId || !a.points || annualInt(a.points) !== a.points || !/^[a-f0-9]{64}$/.test(a.identityHash)) ||
    annualInt(r.ordinaryPoints + r.allocations.reduce((n, a) => annualInt(n + a.points), 0)) !== points) annualPointsFail("年費原始預留證據無法確認");
  return r;
}
export function allocateAnnualPoints(ordinary: number, sources: RewardSource[], required: number): { ordinaryPoints: number; allocations: AnnualPointAllocation[] } {
  annualInt(ordinary); annualInt(required);
  sources.forEach(validateRewardSource);
  if (sources.some(s => s.availablePointQty > 0 && s.pointValueMoneyCents !== 100)) annualPointsFail("新來源點價不是年費一點一元，請全額銀行轉帳，不能漏算或換價");
  if (sources.some(s => s.recoveryDuePointQty)) annualPointsFail("回饋退款追償尚未清償，不能預留年費");
  let left = required;
  // A: ordinary/history points are SHIPPING_ONLY. Accepted old reservations remain valid.
  const ordinaryPoints = 0;
  const allocations: AnnualPointAllocation[] = [];
  for (const s of [...sources].sort((a, b) => a.id.localeCompare(b.id))) {
    if (s.eligibility !== "ELIGIBLE_COMMISSION" || !s.releasedAt || s.pointValueMoneyCents !== 100) continue;
    const points = Math.min(left, s.availablePointQty);
    if (points) { allocations.push({ sourceId: s.id, points, identityHash: annualSourceIdentity(s) }); left -= points; }
  }
  if (left) annualPointsFail("可用積分不足，請改為全額銀行轉帳；不做部分折抵");
  return { ordinaryPoints, allocations };
}
export function transitionAnnualSource(raw: RewardSource, allocation: AnnualPointAllocation, ownerId: number, action: "RESERVE" | "CONSUME" | "RETURN"): RewardSource {
  const s = structuredClone(validateRewardSource(raw));
  if (s.id !== allocation.sourceId || s.ownerId !== ownerId || annualSourceIdentity(s) !== allocation.identityHash || s.pointValueMoneyCents !== 100 || !s.releasedAt) annualPointsFail("年費回饋来源身分或版本不符");
  const q = annualInt(allocation.points); if (!q) annualPointsFail("年費分配不可為零");
  if (action === "RESERVE") {
    if (s.recoveryDuePointQty || s.availablePointQty < q) annualPointsFail("回饋來源可用點數已變更");
    s.availablePointQty -= q; s.reservedPointQty += q;
  } else {
    if (s.reservedPointQty < q) annualPointsFail("回饋來源預留點數已變更");
    if (action === "CONSUME" && s.recoveryDuePointQty) annualPointsFail("回饋來源退款追償中，禁止核准年費");
    s.reservedPointQty -= q;
    if (action === "CONSUME") s.consumedPointQty += q;
    else { const recovery = Math.min(q, s.recoveryDuePointQty); s.recoveryDuePointQty -= recovery; s.availablePointQty += q - recovery; }
  }
  return validateRewardSource(s);
}
export function projectAnnualMemberPoints(ordinary: number | null, ordinaryFrozen: number, sources: RewardSource[] | null): MemberPointsDTO {
  const agent = sources === null ? null : sources.filter(s => s.releasedAt).reduce((n, s) => annualInt(n + s.availablePointQty), 0);
  const groups = sources === null ? null : (["ELIGIBLE_COMMISSION", "CONSUME_ONLY"] as const).map(source => ({ source,
    availablePoints: sources.filter(s => s.eligibility === source && s.releasedAt).reduce((n, s) => annualInt(n + s.availablePointQty), 0),
    frozenPoints: sources.filter(s => s.eligibility === source).reduce((n, s) => annualInt(n + s.reservedPointQty), 0) }));
  return { ordinaryAvailablePoints: ordinary, agentRewardAvailablePoints: agent,
    availablePoints: sources === null ? null : sources.filter(s => s.eligibility === "ELIGIBLE_COMMISSION" && s.releasedAt).reduce((n, s) => annualInt(n + s.availablePointQty), 0),
    withdrawablePoints: sources === null ? null : sources.filter(s => s.eligibility === "ELIGIBLE_COMMISSION" && s.releasedAt).reduce((n, s) => annualInt(n + s.availablePointQty), 0),
    frozenPoints: groups === null ? null : annualInt(ordinaryFrozen + groups.reduce((n, g) => annualInt(n + g.frozenPoints), 0)),
    sources: ordinary === null || groups === null ? null : [{ source: "LEGACY", availablePoints: ordinary, frozenPoints: ordinaryFrozen }, ...groups] };
}

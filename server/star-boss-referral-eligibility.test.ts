import { describe, expect, it, vi } from "vitest";
import { qualifiedReferralPayment } from "./services/rewardReferralEligibility";
import { createAgentRewardsService } from "./services/agentRewards";
import { createMemoryAgentRewardsStore } from "./services/agentRewardsMemory";
import { bindDirectAgentRewardInvitation } from "./services/agentRewardsEvents";
import { validateRewardSource } from "./services/agentRewardsStore";
import type { AgentPeriod } from "../shared/agentSubscription";
import * as D from "../shared/agentRewards";
const original: AgentPeriod = { purchaseId: 101, startAt: "2026-01-01T00:00:00.000Z", endAt: "2026-02-01T00:00:00.000Z" };
const renewal: AgentPeriod = { purchaseId: 102, startAt: "2026-02-05T00:00:00.000Z", endAt: "2026-03-05T00:00:00.000Z" };
const policy = "2026-01-01T00:00:00.000Z";
const now = "2026-02-10T00:00:00.000Z";
const admin = { id: 99, role: "ADMIN" as const }, member = { id: 1, role: "MEMBER" as const };
function event(): D.TrustedPaymentEvent {
  return {
    eventId: "synthetic-new-payment", orderKey: "synthetic-new-order", kind: "MAIN_SHIPPING_CONFIRMED",
    occurredAt: "2026-01-15T00:00:00.000Z", paidMainShippingMoneyCents: 10000000,
    subscriptionEvidenceReliable: true,
    directInvitation: {
      ownerId: 1, customerId: 8, relationKey: "synthetic-original-relation", customerKey: "opaque-8",
      customerMask: "客戶***", transactionMask: "交易***",
      bindingEvidence: { ownerId: 1, customerId: 8, relationKey: "synthetic-original-relation",
        referredAt: "2026-01-10T00:00:00.000Z", evidenceReference: "synthetic-original-registration-receipt",
        newCustomer: true, eligiblePeriod: original },
    },
  };
}
function fixture(e = event(), periods = [original, renewal]) {
  const memory = createMemoryAgentRewardsStore();
  memory.configure(s => {
    s.ready = true; s.stage = { enabled: true, financialApproved: true, schemaVersion: 1 };
    Object.assign(s.stage, { masterEnabled: true, withdrawalEnabled: true, leaderboardEntryEnabled: true, subscriptionReady: true });
    s.config = { ...D.defaultRewardConfig(), policyStartsAt: policy, observationMs: 0 };
    s.periods = periods.map(p => ({ ...p, ownerId: 1 }));
  });
  const service = createAgentRewardsService(memory.store, { clock: () => new Date(now), events: {
    payment: async () => structuredClone(e), delivery: async () => ({ eventId: "synthetic-delivery", orderKey: e.orderKey, kind: "DELIVERED", occurredAt: "2026-02-06T00:00:00.000Z" }),
    refund: async () => { throw Error("NO_SYNTHETIC_REFUND"); }, assertConsume: async () => {},
  } });
  const earn = (operationKey = "synthetic-referral-operation") => service.adminRecordPayment(admin, { operationKey, eventId: e.eventId });
  return { memory, service, earn, e };
}
const denied: Array<[string, (e: D.TrustedPaymentEvent) => void, AgentPeriod[]?]> = [
  ["ordinary member with no original period", () => {}, []],
  ["expired earning event at exact end", e => { e.occurredAt = original.endAt; }],
  ["earning event in subscription gap", e => { e.occurredAt = "2026-02-04T23:59:59.999Z"; }],
  ["missing original binding", e => { delete e.directInvitation.bindingEvidence; }],
  ["missing subscription source reliability", e => { e.subscriptionEvidenceReliable = false; }],
  ["not a new customer", e => { e.directInvitation.bindingEvidence!.newCustomer = false as never; }],
  ["binding before subscription approval start", e => { e.directInvitation.bindingEvidence!.referredAt = "2025-12-31T23:59:59.999Z"; e.occurredAt = "2026-02-06T00:00:00.000Z"; }],
  ["binding at expired period end despite current renewal", e => { e.directInvitation.bindingEvidence!.referredAt = original.endAt; e.occurredAt = "2026-02-06T00:00:00.000Z"; }],
  ["binding during gap despite current renewal", e => { e.directInvitation.bindingEvidence!.referredAt = "2026-02-04T23:59:59.999Z"; e.occurredAt = "2026-02-06T00:00:00.000Z"; }],
  ["binding after payment", e => { e.directInvitation.bindingEvidence!.referredAt = "2026-01-16T00:00:00.000Z"; }],
  ["missing original receipt", e => { e.directInvitation.bindingEvidence!.evidenceReference = ""; }],
  ["binding owner mismatch", e => { e.directInvitation.bindingEvidence!.ownerId = 2; }],
  ["binding customer mismatch", e => { e.directInvitation.bindingEvidence!.customerId = 9; }],
  ["binding relation mismatch", e => { e.directInvitation.bindingEvidence!.relationKey = "new-current-referrer"; }],
  ["binding purchaseId mismatch", e => { e.directInvitation.bindingEvidence!.eligiblePeriod = { ...original, purchaseId: 999 }; }],
  ["binding period bounds mismatch", e => { e.directInvitation.bindingEvidence!.eligiblePeriod = { ...original, endAt: renewal.endAt }; }],
  ["missing period snapshot", e => { e.directInvitation.bindingEvidence!.eligiblePeriod = undefined as never; }],
  ["missing referral UTC time", e => { e.directInvitation.bindingEvidence!.referredAt = "2026-01-10"; }],
  ["nonUTC binding time", e => { e.directInvitation.bindingEvidence!.referredAt = "2026-01-10T08:00:00.000+08:00"; }],
  ["impossible normalized calendar date", e => { e.directInvitation.bindingEvidence!.referredAt = "2026-01-32T00:00:00.000Z"; }],
];
describe("star-boss original NEW referral qualification, synthetic only", () => {
  it.each(denied)("%s denies every new source/ledger/receipt, never CONSUME_ONLY", async (_name, mutate, periods) => {
    const e = event(); mutate(e); const f = fixture(e, periods ?? [original, renewal]);
    expect(qualifiedReferralPayment(e, periods ?? [original, renewal], policy)).toBeNull();
    await expect(f.earn()).rejects.toThrow();
    expect(f.memory.state().sources).toEqual([]); expect(f.memory.state().ledger).toEqual([]); expect(f.memory.state().receipts).toEqual({});
  });
  it("valid referral and confirmed freight keep both original period snapshots and exact floor", async () => {
    const e = event(); e.paidMainShippingMoneyCents = 9999999; const f = fixture(e);
    const result = await f.earn(); expect(result.result).toMatchObject({ eligibility: "ELIGIBLE_COMMISSION", issuedPointQty: 999, eligiblePeriod: original, referralBindingEvidence: e.directInvitation.bindingEvidence });
    expect(validateRewardSource(result.result)).toEqual(result.result);
    expect(await f.earn()).toEqual(result); expect(f.memory.state().ledger).toHaveLength(1);
    await expect(f.service.adminRecordPayment(admin, { operationKey: "synthetic-referral-operation", eventId: "different-event" })).rejects.toMatchObject({ code: "CONFLICT" });
  });
  it("approved start inclusive and end exclusive apply to referral AND earning", () => {
    const e = event(); e.occurredAt = original.startAt; e.directInvitation.bindingEvidence!.referredAt = original.startAt;
    expect(qualifiedReferralPayment(e, [original], policy)?.period).toEqual(original);
    e.occurredAt = original.endAt; expect(qualifiedReferralPayment(e, [original], policy)).toBeNull();
  });
  it("valid original referral can earn in a later approved renewal but cannot qualify gap referrals", async () => {
    const e = event(); e.occurredAt = "2026-02-06T00:00:00.000Z"; const f = fixture(e);
    const s = (await f.earn()).result; expect(s.eligiblePeriod).toEqual(renewal); expect(s.referralBindingEvidence?.eligiblePeriod).toEqual(original);
  });
  it("subscribing afterwards cannot retroactively supply a missing original approval/binding snapshot", async () => {
    const e = event(); delete e.directInvitation.bindingEvidence; const f = fixture(e, []);
    await expect(f.earn()).rejects.toThrow();
    f.memory.configure(s => { s.periods.push({ ...original, ownerId: 1 }, { ...renewal, ownerId: 1 }); });
    await expect(f.earn("synthetic-later-subscription-retry")).rejects.toThrow();
    expect(f.memory.state().sources).toEqual([]);
  });
  it("delayed processing after expiration preserves genuinely earned source, but cannot apply new withdrawal", async () => {
    const f = fixture(event(), [original]); const s = (await f.earn()).result;
    await f.service.adminRelease(admin, { operationKey: "synthetic-expired-release", sourceId: s.id, deliveryEventId: "synthetic-delivery" });
    const before = f.memory.state().sources;
    expect((await f.service.getMyStatus(member))).toMatchObject({ canWithdraw: false, balances: { availablePointQty: 1000, withdrawablePointQty: 1000 }, blockers: expect.arrayContaining(["NOT_ACTIVE_AGENT"]) });
    await expect(f.service.applyWithdrawal(member, { operationKey: "synthetic-expired-apply", pointQty: 1000 })).rejects.toThrow("到期");
    expect(f.memory.state().sources).toEqual(before);
  });
  it("historical CONSUME_ONLY source remains available to consume, never withdrawable or upgraded by renewal", async () => {
    const f = fixture(); const earned = (await f.earn()).result;
    f.memory.configure(s => { s.sources = [{ ...earned, id: "synthetic-historical", eligibility: "CONSUME_ONLY", eligiblePeriod: null, referralBindingEvidence: undefined, pendingPointQty: 0, availablePointQty: 1000, releasedAt: now }]; });
    const old = f.memory.state().sources;
    expect((await f.service.getMyStatus(member)).balances).toMatchObject({ consumeOnlyPointQty: 1000, withdrawablePointQty: 0 });
    await expect(f.service.applyWithdrawal(member, { operationKey: "synthetic-old-cash-deny", pointQty: 1000 })).rejects.toThrow("舊點");
    expect(f.memory.state().sources).toEqual(old);
    await f.service.consumeShipping(member, { operationKey: "synthetic-old-consume", orderKey: "synthetic-shipping", pointQty: 1000 });
    expect(f.memory.state().sources[0]).toMatchObject({ eligibility: "CONSUME_ONLY", consumedPointQty: 1000, availablePointQty: 0 });
  });
  it("payment-time binding writer refuses to infer original evidence and never queries or inserts", async () => {
    const execute = vi.fn(); await expect(bindDirectAgentRewardInvitation({ execute } as never, 8, "synthetic-order")).rejects.toThrow("原推薦時間");
    expect(execute).not.toHaveBeenCalled();
  });
});

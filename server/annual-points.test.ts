import { describe, it, expect } from "vitest";
import { createHash } from "node:crypto";
import { createAgentRewardsService } from "./services/agentRewards";
import { createMemoryAgentRewardsStore } from "./services/agentRewardsMemory";
import { defaultRewardConfig, type TrustedRewardEvents } from "../shared/agentRewards";
import { createAgentSubscriptionService } from "./services/agentSubscription";
import { createAnnualPointsMemoryStore } from "./services/annualPointsMemory";
import { transitionAnnualSource, annualSourceIdentity, annualRequiredPoints } from "./services/annualPoints";
import { pointsBalanceAfterDebit } from "./services/shipmentPointsMath";
import type { RewardSource } from "../shared/agentRewards";
import type { AgentPurchase } from "../shared/agentSubscription";
const member = { id: 1, role: "MEMBER" as const }, admin = { id: 99, role: "ADMIN" as const };
const at = "2026-11-26T04:00:00.000Z";
const create = (key = "annual-synthetic-001", paymentMethod?: "POINTS" | "BANK_TRANSFER") => ({ operationKey: key, expectedRevision: 1, planCode: "YEARLY" as const, expectedMoneyCents: 360000, acceptedTermsVersion: "annual-test-v1", ...(paymentMethod ? { paymentMethod } : {}) });
async function fixture(points = "3600.125", reward: RewardSource[] = [source(3600, "ELIGIBLE_COMMISSION")]) {
  // New B fixtures are earned and released by the actual reward service from immutable
  // original binding + original paid and delivered events, never a mocked total balance.
  const materialized: RewardSource[] = [];
  for (const input of reward) {
    if (input.eligibility !== "ELIGIBLE_COMMISSION") { materialized.push(input); continue; }
    const rewards = createMemoryAgentRewardsStore(), period = {...input.eligiblePeriod!,startAt:new Date(input.eligiblePeriod!.startAt).toISOString(),endAt:new Date(input.eligiblePeriod!.endAt).toISOString()};
    rewards.configure(d => { d.ready=true; d.stage={enabled:true,financialApproved:true,schemaVersion:1}; Object.assign(d.stage,{masterEnabled:true,subscriptionReady:true}); d.config={...defaultRewardConfig(),policyStartsAt:"2025-01-01T00:00:00.000Z",observationMs:0}; d.periods=[{...period,ownerId:1}]; });
    const paid = {eventId:input.paymentEventId,orderKey:input.orderKey,kind:"MAIN_SHIPPING_CONFIRMED" as const,occurredAt:new Date(input.earnedAt).toISOString(),paidMainShippingMoneyCents:input.paidMainShippingMoneyCents,subscriptionEvidenceReliable:true,directInvitation:{ownerId:1,customerId:8,customerKey:input.customerKey,customerMask:input.customerMask,transactionMask:input.transactionMask,relationKey:input.relationKey,bindingEvidence:{ownerId:1,customerId:8,relationKey:input.relationKey,referredAt:"2025-12-31T00:00:00.000Z",evidenceReference:"ORIGINAL_REFERRAL_BINDING:annual-synthetic",newCustomer:true,eligiblePeriod:period}}};
    const delivered = {eventId:input.deliveryEventId!,orderKey:input.orderKey,kind:"DELIVERED" as const,occurredAt:new Date(input.deliveredAt!).toISOString()};
    const events: TrustedRewardEvents = {payment:async id=>{expect(id).toBe(paid.eventId);return paid;},delivery:async id=>{expect(id).toBe(delivered.eventId);return delivered;},refund:async()=>{throw Error("UNCONFIGURED_REFUND");},assertConsume:async()=>{throw Error("UNCONFIGURED_CONSUME");}};
    const service = createAgentRewardsService(rewards.store,{events,clock:()=>new Date(input.releasedAt!)});
    const earned = (await service.adminRecordPayment(admin,{operationKey:`annual-real-paid-${input.id}`,eventId:paid.eventId})).result;
    const released = (await service.adminRelease(admin,{operationKey:`annual-real-delivery-${input.id}`,sourceId:earned.id,deliveryEventId:delivered.eventId})).result;
    expect(released.availablePointQty).toBe(input.availablePointQty);expect(rewards.state().ledger.map(l=>l.kind)).toEqual(["EARN","RELEASE"]);
    materialized.push(released);
  }
  const f = createAnnualPointsMemoryStore({ wallets: [{ id: 1, userId: 1, points, balance: "88.00" }], sources: materialized });
  const service = createAgentSubscriptionService(f.store, () => new Date(at));
  return { ...f, service };
}
async function bank(f: Awaited<ReturnType<typeof fixture>>) {
  const p = (await f.service.createPurchase(member, create())).result;
  const submitted = (await f.service.submitProof(member, { operationKey: "annual-bank-proof-001", purchaseId: p.id, expectedRevision: 0, proofRef: { kind: "PAYMENT_IMAGE", url: "https://res.cloudinary.com/synthetic/image/upload/annual.jpg" } })).result;
  return (await f.service.adminReviewPurchase(admin, { operationKey: "annual-bank-review-001", purchaseId: p.id, expectedRevision: submitted.revision, expectedProofEventId: submitted.proofEventId!, decision: "APPROVE", receivedMoneyCents: 360000, bankReference: "SYNTHETIC-ANNUAL-BANK" })).result;
}
const review = (p: AgentPurchase, key = "annual-points-review-001", decision: "APPROVE" | "REJECT" = "APPROVE") => ({ operationKey: key, purchaseId: p.id, expectedRevision: p.revision, expectedProofEventId: p.proofEventId!, paymentMethod: "POINTS" as const, decision, ...(decision === "REJECT" ? { customerReason: "取消續年並釋放原積分" } : {}) });
function source(q: number, eligibility: "ELIGIBLE_COMMISSION" | "CONSUME_ONLY" = "ELIGIBLE_COMMISSION"): RewardSource {
  return { id: `annual-source-${eligibility}`, ownerId: 1, customerKey: "customer-synthetic", customerMask: "SYNTHETIC", transactionMask: "SYNTHETIC", relationKey: "direct-B", orderKey: `source-order-${eligibility}`, paymentEventId: `paid-${eligibility}`, earnedAt: "2026-01-01T00:00:00Z", eligiblePeriod: eligibility === "ELIGIBLE_COMMISSION" ? { purchaseId: 1, startAt: "2025-01-01T00:00:00Z", endAt: "2027-01-01T00:00:00Z" } : null,
    eligibility, policyRevision: 1, commissionBps: 100, pointValueMoneyCents: 100, paidMainShippingMoneyCents: q * 10000, refundedMainShippingMoneyCents: 0, issuedPointQty: q, netEarnedPointQty: q, reversedPointQty: 0, recoveryDuePointQty: 0, pendingPointQty: 0, availablePointQty: q, reservedPointQty: 0, consumedPointQty: 0, paidPointQty: 0, deliveryEventId: "delivered-synthetic", deliveredAt: "2026-02-01T00:00:00Z", releasedAt: "2026-02-02T00:00:00Z", observationMs: 0 };
}
/** Historical accepted reservation fixture: immutable SUBMITTED event + original journals.
 * New reserve is intentionally never used to manufacture ordinary/CONSUME_ONLY acceptance. */
async function acceptedLegacy(f: Awaited<ReturnType<typeof fixture>>, key: string, ordinaryPoints: number) {
  const p = (await f.service.createPurchase(member, create(key))).result;
  const d = f.state(), allocations = d.sources.map(s => ({ sourceId: s.id, points: s.availablePointQty, identityHash: annualSourceIdentity(s) }));
  const eventId = d.events.length + 1;
  const reservation = { version: 1, purchaseId: p.id, ownerId: 1, points: 3600, walletId: ordinaryPoints ? 1 : null, ordinaryPoints, ordinaryLedgerId: ordinaryPoints ? d.journal.length + 1 : null, allocations };
  if (ordinaryPoints) { d.wallets[0].points = pointsBalanceAfterDebit(d.wallets[0].points, `${ordinaryPoints}.00`); d.journal.push({ id: reservation.ordinaryLedgerId!, walletId: 1, purchaseId: p.id, type: "POINTS_REDEEM", pointsChange: -ordinaryPoints, amount: 0, status: "PENDING" }); }
  for (const a of allocations) { const i = d.sources.findIndex(s => s.id === a.sourceId); d.sources[i] = transitionAnnualSource(d.sources[i], a, 1, "RESERVE"); d.rewardLedger.push({ sourceId: a.sourceId, purchaseId: p.id, kind: "RESERVE", points: a.points }); }
  const submitted: AgentPurchase = { ...p, revision: 1, status: "SUBMITTED", submittedAt: at, proofEventId: eventId, payment: { method: "POINTS", points: 3600, status: "RESERVED" } };
  d.purchases[d.purchases.findIndex(x => x.id === p.id)] = submitted;
  d.events.push({ id: eventId, purchaseId: p.id, userId: 1, actor: member, revision: 0, kind: "SUBMITTED", detail: { paymentMethod: "POINTS", reservation, priceSnapshot: p.snapshot }, now: at });
  // Accepted historical exact POINTS create payload remains replayable after policy changes.
  const input = create(key, "POINTS"), canonical = Object.fromEntries(Object.entries(input).sort(([a], [b]) => a.localeCompare(b)));
  d.receipts[`1:MEMBER:PURCHASE:${key}`] = { requestHash: createHash("sha256").update(JSON.stringify(canonical)).digest("hex"), result: submitted };
  return submitted;
}
describe("annual subscriptions and integer full points synthetic only", () => {
  it("default annual price and only yearly new plans; first year rejects points and requires genuine bank image", async () => {
    const f = await fixture(); expect((await f.service.getPlans(member)).plans).toEqual([{ code: "YEARLY", months: 12, moneyCents: 360000 }]);
    await expect(f.service.createPurchase(member, create("annual-first-points", "POINTS"))).rejects.toThrow("首次");
    await expect(f.service.createPurchase(member, { ...create(), planCode: "MONTHLY", expectedMoneyCents: 9900 })).rejects.toThrow("歷史");
    await expect(f.service.createPurchase(member, { ...create(), planCode: "QUARTERLY" })).rejects.toThrow("歷史");
    expect(f.state().wallets[0].points).toBe("3600.125"); const p = (await f.service.createPurchase(member, create())).result;
    await expect(f.service.adminReviewPurchase(admin, { ...review(p), paymentMethod: "BANK_TRANSFER", receivedMoneyCents: 360000, bankReference: "SYNTHETIC" })).rejects.toThrow();
    expect(f.state().periods).toHaveLength(0);
  });
  it("accepted old ordinary 3600 reservation retains exact residue, cash and approval; no fake bank image, early renew extends latest end", async () => {
    const f = await fixture("3600.125", []); const first = await bank(f); const input = create("annual-points-create-001", "POINTS");
    expect((await f.service.getPlans(member)).renewal?.canUsePoints).toBe(false);
    const p = await acceptedLegacy(f, input.operationKey, 3600); expect(p.payment).toEqual({ method: "POINTS", points: 3600, status: "RESERVED" }); expect(p.status).toBe("SUBMITTED");
    expect(f.state().wallets[0]).toMatchObject({ points: "0.125000000000", balance: "88.00" }); expect(f.state().journal[0]).toMatchObject({ status: "PENDING", amount: 0 });
    const status = await f.service.getMyStatus(member); expect(status.memberPoints).toEqual(status.rewardPoints); expect(status.memberPoints?.frozenPoints).toBe(3600);
    await expect(f.service.adminGetCurrentProof(admin, { purchaseId: p.id, expectedRevision: 1, expectedProofEventId: p.proofEventId! })).rejects.toThrow("沒有銀行圖片");
    await expect(f.service.submitProof(member, { operationKey: "annual-fake-image-001", purchaseId: p.id, expectedRevision: 1, proofRef: { kind: "PAYMENT_IMAGE", url: "https://res.cloudinary.com/synthetic/image/upload/a.jpg" } })).rejects.toThrow();
    await expect(f.service.adminReviewPurchase(admin, { ...review(p), receivedMoneyCents: 0 })).rejects.toThrow();
    const result = (await f.service.adminReviewPurchase(admin, review(p))).result;
    expect(result.payment?.status).toBe("CONSUMED"); expect(result.period?.startAt).toBe(first.period?.endAt); expect(result.period?.endAt).toBe("2028-11-26T04:00:00.000Z");
    expect(f.state().wallets[0].points).toBe("0.125000000000"); expect(f.state().journal[0].status).toBe("COMPLETED");
    expect(await f.service.createPurchase(member, input)).toMatchObject({ result: p });
  });
  it("new B3600 reserves and consumes only real released source events; ordinary/history residue and cash are untouched", async () => {
    const f = await fixture("3600.125", [source(3600)]); await bank(f);
    expect((await f.service.getPlans(member)).renewal?.canUsePoints).toBe(true);
    const b = structuredClone(f.state().sources[0]);
    const p = (await f.service.createPurchase(member, create("annual-new-B3600", "POINTS"))).result;
    expect(p.payment).toEqual({ method: "POINTS", points: 3600, status: "RESERVED" });
    expect(f.state().wallets[0]).toMatchObject({ points: "3600.125", balance: "88.00" }); expect(f.state().journal).toEqual([]);
    expect(f.state().rewardLedger).toEqual([{sourceId:b.id,purchaseId:p.id,kind:"RESERVE",points:3600}]);
    const e = f.state().events.find(e => e.id === p.proofEventId)!;
    expect(e.detail.reservation).toMatchObject({ ordinaryPoints: 0, walletId: null, ordinaryLedgerId: null, allocations: [{sourceId:b.id,points:3600,identityHash:annualSourceIdentity(b)}] });
    await f.service.adminReviewPurchase(admin, review(p)); expect(f.state().sources[0]).toMatchObject({reservedPointQty:0,consumedPointQty:3600});
    expect(f.state().wallets[0]).toMatchObject({ points: "3600.125", balance: "88.00" }); expect(f.state().journal).toEqual([]);
  });
  it.each([{reward:[]}, {reward:[source(3600,"CONSUME_ONLY")]}])("ordinary/history and CONSUME_ONLY never fund a new annual reservation %j", async ({reward}) => {
    const f = await fixture("9999.125", reward); await bank(f); const before = structuredClone(f.state());
    expect((await f.service.getPlans(member)).renewal).toMatchObject({availablePoints:0,canUsePoints:false});
    await expect(f.service.createPurchase(member,create("annual-shipping-only","POINTS"))).rejects.toThrow("不足"); expect(f.state()).toEqual(before);
  });
  it("3599 insufficient chooses full bank not partial and expired true approval can renew", async () => {
    const f = await fixture("3599.999", [source(3599)]); await bank(f); f.state().periods[0].endAt = "2026-03-01T00:00:00.000Z"; f.state().purchases[0].period!.endAt = "2026-03-01T00:00:00.000Z";
    expect((await f.service.getPlans(member)).renewal).toMatchObject({ isRenewal: true, availablePoints: 3599, requiredPoints: 3600, canUsePoints: false });
    await expect(f.service.createPurchase(member, create("annual-insufficient-01", "POINTS"))).rejects.toThrow("不足"); expect(f.state().wallets[0].points).toBe("3599.999");
    expect((await f.service.createPurchase(member, create("annual-full-bank-01"))).result.snapshot.moneyCents).toBe(360000);
  });
  it("accepted old mixed ordinary/CONSUME_ONLY/B reservation remains approvable while new availability is B-only", async () => {
    const f = await fixture("1000.25", [source(1200, "CONSUME_ONLY"), source(1400, "ELIGIBLE_COMMISSION")]); await bank(f);
    const status = await f.service.getMyStatus(member); expect(status.memberPoints).toMatchObject({ availablePoints: 1400, ordinaryAvailablePoints: 1000, agentRewardAvailablePoints: 2600, withdrawablePoints: 1400 });
    await expect(f.service.createPurchase(member, create("annual-mixed-new-rejected", "POINTS"))).rejects.toThrow("不足");
    const p = await acceptedLegacy(f, "annual-mixed-create-001", 1000); expect(f.state().sources.every(s => s.availablePointQty === 0)).toBe(true);
    expect(f.state().sources.reduce((n,s) => n+s.reservedPointQty,0)).toBe(2600);
    await f.service.adminReviewPurchase(admin, review(p)); expect(f.state().sources.reduce((n,s) => n+s.consumedPointQty,0)).toBe(2600);
    expect(f.state().wallets[0].points).toBe("0.250000000000"); expect(f.state().config.config.settlementPolicy).toBe("B_ELIGIBLE_SOURCES");
  });
  it("reject/cancel returns original buckets and cannot resubmit a points bank proof", async () => {
    const f = await fixture("1000.25", [source(2600, "CONSUME_ONLY")]); await bank(f); const p = await acceptedLegacy(f, "annual-reject-create-01", 1000);
    const rejected = (await f.service.adminReviewPurchase(admin, review(p,"annual-reject-review-01","REJECT"))).result;
    expect(rejected.payment?.status).toBe("RELEASED"); expect(f.state().wallets[0].points).toBe("1000.250000000000"); expect(f.state().sources[0]).toMatchObject({ availablePointQty: 2600, reservedPointQty: 0, consumedPointQty: 0 });
    expect(f.state().periods).toHaveLength(1); expect(f.state().journal.map(j => j.status)).toEqual(["CANCELLED","COMPLETED"]);
  });
  it("different-key double applications and approvals are serialized; identical keys replay, changed payload rejects", async () => {
    const f = await fixture("7200", [source(7200)]); await bank(f);
    const results = await Promise.allSettled([f.service.createPurchase(member,create("annual-concurrent-create-01","POINTS")),f.service.createPurchase(member,create("annual-concurrent-create-02","POINTS"))]);
    expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1); expect(f.state().wallets[0].points).toBe("7200"); expect(f.state().sources[0]).toMatchObject({availablePointQty:3600,reservedPointQty:3600}); const p = f.state().purchases[1];
    const reviews = await Promise.allSettled([f.service.adminReviewPurchase(admin,review(p)), f.service.adminReviewPurchase(admin,review(p,"annual-double-review-02"))]); expect(reviews.filter(r => r.status === "fulfilled")).toHaveLength(1); expect(f.state().periods).toHaveLength(2);
    expect(await f.service.adminReviewPurchase(admin,review(p))).toMatchObject({ result: { status: "APPROVED" } });
    await expect(f.service.adminReviewPurchase(admin,{...review(p),decision:"REJECT",customerReason:"changed"})).rejects.toThrow("內容已不同");
  });
  it.each(["receipt","notification","commit"] as const)("%s create failure rolls wallet, source, event, notification and receipt back", async failAt => {
    const f = await fixture("1000.25",[source(3600)]); await bank(f); const before = structuredClone(f.state()); f.failAt(failAt);
    await expect(f.service.createPurchase(member, create("annual-rollback-create-01","POINTS"))).rejects.toThrow(); expect(f.state()).toEqual(before);
    f.failAt(null); expect(await f.service.getOperationReceipt(member,{kind:"PURCHASE",operationKey:"annual-rollback-create-01"})).toMatchObject({state:"UNKNOWN",retryAllowed:false}); expect(f.state()).toEqual(before);
  });
  it.each(["receipt","period","commit"] as const)("%s approve failure rolls consumed points, period and receipt back", async failAt => {
    const f = await fixture("1000.25",[source(3600)]); await bank(f); const p = (await f.service.createPurchase(member,create("annual-review-rollback-01","POINTS"))).result; const before = structuredClone(f.state()); f.failAt(failAt);
    await expect(f.service.adminReviewPurchase(admin,review(p))).rejects.toThrow(); expect(f.state()).toEqual(before);
  });
  it.each(["receipt","period","commit"] as const)("%s accepted old ordinary/source approval failure retains exact original wallet journals and rolls period/receipt back", async failAt => {
    const f = await fixture("1000.25",[source(2600,"CONSUME_ONLY")]);await bank(f);const p = await acceptedLegacy(f,"annual-original-review-rollback",1000);const before=structuredClone(f.state());f.failAt(failAt);
    await expect(f.service.adminReviewPurchase(admin,review(p))).rejects.toThrow();expect(f.state()).toEqual(before);expect(f.state().wallets[0]).toMatchObject({points:"0.250000000000",balance:"88.00"});expect(f.state().journal[0].status).toBe("PENDING");
  });
  it("source refund recovery disallows approval and return first offsets recoveryDue rather than reviving refunded points", async () => {
    const f = await fixture("0",[source(3600)]); await bank(f); const p = (await f.service.createPurchase(member,create("annual-recovery-create-01","POINTS"))).result;
    Object.assign(f.state().sources[0],{netEarnedPointQty:3500,reversedPointQty:100,recoveryDuePointQty:100,refundedMainShippingMoneyCents:1000000});
    await expect(f.service.adminReviewPurchase(admin,review(p))).rejects.toThrow("recovery");
    await f.service.adminReviewPurchase(admin,review(p,"annual-recovery-return-01","REJECT")); expect(f.state().sources[0]).toMatchObject({availablePointQty:3500,reservedPointQty:0,recoveryDuePointQty:0});
  });
  it.each(["missing","ownership","identity"] as const)("source %s does not report successful release or consumption", async kind => {
    const f = await fixture("0",[source(3600)]); await bank(f); const p=(await f.service.createPurchase(member,create("annual-bad-source-01","POINTS"))).result;
    if(kind === "missing") f.state().sources=[]; if(kind === "ownership") f.state().sources[0].ownerId=2; if(kind === "identity") f.state().sources[0].policyRevision=2;
    const before=structuredClone(f.state()); await expect(f.service.adminReviewPurchase(admin,review(p))).rejects.toThrow(); expect(f.state()).toEqual(before);
  });
  it("new unknown ledger preserves ordinary read but totals unknown; stage off never writes", async () => {
    const f=await fixture(); await bank(f); f.state().rewardsKnown=false; expect((await f.service.getMyStatus(member)).memberPoints).toMatchObject({ordinaryAvailablePoints:3600,agentRewardAvailablePoints:null,availablePoints:null});
    await expect(f.service.createPurchase(member,create("annual-stage-off-001","POINTS"))).rejects.toThrow(); expect(f.state().purchases).toHaveLength(1);
    f.state().rewardsKnown=true; f.state().annualApproved=false; await expect(f.service.createPurchase(member,create("annual-stage-off-002","POINTS"))).rejects.toThrow();
    f.state().annualApproved=true; f.state().stage.financialStageApproved=false; await expect(f.service.createPurchase(member,create("annual-stage-off-003","POINTS"))).rejects.toThrow(); expect(f.state().journal).toHaveLength(0);
  });
  it("config price/terms/CAS validated at creation; approved points uses original snapshot after config changes", async () => {
    const f=await fixture(); await bank(f); await expect(f.service.createPurchase(member,{...create("annual-stale-price-01","POINTS"),expectedMoneyCents:359900})).rejects.toThrow();
    await expect(f.service.createPurchase(member,{...create("annual-stale-terms-01","POINTS"),acceptedTermsVersion:"old"})).rejects.toThrow();
    const p=(await f.service.createPurchase(member,create("annual-config-snapshot-01","POINTS"))).result;
    const config=structuredClone(f.state().config.config); config.plans.YEARLY.moneyCents=400000;
    await expect(f.service.adminSaveConfig(admin,{operationKey:"annual-config-revision-01",expectedRevision:1,config})).rejects.toThrow("新"); config.termsVersion="annual-test-v2";
    await f.service.adminSaveConfig(admin,{operationKey:"annual-config-revision-01",expectedRevision:1,config});
    const approved=(await f.service.adminReviewPurchase(admin,review(p))).result; expect(approved.snapshot.moneyCents).toBe(360000); expect(approved.payment?.points).toBe(3600);
  });
  it("old monthly bank receipt canonical replay remains compatible even with explicit BANK_TRANSFER; history proof and review retain month", async () => {
    const f=await fixture(); const old={operationKey:"old-monthly-receipt-01",expectedRevision:1,planCode:"MONTHLY" as const,expectedMoneyCents:9900,acceptedTermsVersion:"old-v1"};
    const annual=(await f.service.createPurchase(member,create())).result; const p={...annual,snapshot:{...annual.snapshot,planCode:"MONTHLY" as const,months:1 as const,moneyCents:9900},payment:undefined}; f.state().purchases[0]=p;
    const canonical=Object.fromEntries(Object.entries(old).sort(([a],[b])=>a.localeCompare(b))); const requestHash=createHash("sha256").update(JSON.stringify(canonical)).digest("hex"); f.state().receipts[`1:MEMBER:PURCHASE:${old.operationKey}`]={requestHash,result:p};
    expect((await f.service.createPurchase(member,old)).result).toEqual(p); expect((await f.service.createPurchase(member,{...old,paymentMethod:"BANK_TRANSFER"})).result).toEqual(p);
    const submitted=(await f.service.submitProof(member,{operationKey:"old-monthly-proof-01",purchaseId:p.id,expectedRevision:0,proofRef:{kind:"PAYMENT_IMAGE",url:"https://res.cloudinary.com/synthetic/image/upload/old.jpg"}})).result;
    const approved=(await f.service.adminReviewPurchase(admin,{operationKey:"old-monthly-review-01",purchaseId:p.id,expectedRevision:1,expectedProofEventId:submitted.proofEventId!,decision:"APPROVE",receivedMoneyCents:9900,bankReference:"OLD-BANK-SYNTHETIC"})).result; expect(approved.period?.endAt).toBe("2026-12-26T04:00:00.000Z");
  });
  it("admin pending count is actual and remains available with acquisition flag disabled", async () => {
    const f=await fixture(); await f.service.createPurchase(member,create()); f.state().stage.subscriptionsEnabled=false;
    expect(await f.service.adminPendingCount(admin)).toEqual({applications:1,proofs:0,total:1}); await expect(f.service.adminPendingCount(member)).rejects.toThrow();
  });
  it("pure helper rejects non-integer annual money and foreign bucket identity", () => {
    expect(()=>annualRequiredPoints(360001)).toThrow(); const s=source(100); expect(()=>transitionAnnualSource(s,{sourceId:s.id,points:100,identityHash:annualSourceIdentity(s)},2,"RESERVE")).toThrow();
  });
});

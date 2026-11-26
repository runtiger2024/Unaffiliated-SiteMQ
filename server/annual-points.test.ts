import { describe, it, expect } from "vitest";
import { createHash } from "node:crypto";
import { createAgentSubscriptionService } from "./services/agentSubscription";
import { createAnnualPointsMemoryStore } from "./services/annualPointsMemory";
import { transitionAnnualSource, annualSourceIdentity, annualRequiredPoints } from "./services/annualPoints";
import type { RewardSource } from "../shared/agentRewards";
import type { AgentPurchase } from "../shared/agentSubscription";
const member = { id: 1, role: "MEMBER" as const }, admin = { id: 99, role: "ADMIN" as const };
const at = "2026-11-26T04:00:00.000Z";
const create = (key = "annual-synthetic-001", paymentMethod?: "POINTS" | "BANK_TRANSFER") => ({ operationKey: key, expectedRevision: 1, planCode: "YEARLY" as const, expectedMoneyCents: 360000, acceptedTermsVersion: "annual-test-v1", ...(paymentMethod ? { paymentMethod } : {}) });
function fixture(points = "3600.125", reward: RewardSource[] = []) {
  const f = createAnnualPointsMemoryStore({ wallets: [{ id: 1, userId: 1, points, balance: "88.00" }], sources: reward });
  const service = createAgentSubscriptionService(f.store, () => new Date(at));
  return { ...f, service };
}
async function bank(f: ReturnType<typeof fixture>) {
  const p = (await f.service.createPurchase(member, create())).result;
  const submitted = (await f.service.submitProof(member, { operationKey: "annual-bank-proof-001", purchaseId: p.id, expectedRevision: 0, proofRef: { kind: "PAYMENT_IMAGE", url: "https://res.cloudinary.com/synthetic/image/upload/annual.jpg" } })).result;
  return (await f.service.adminReviewPurchase(admin, { operationKey: "annual-bank-review-001", purchaseId: p.id, expectedRevision: submitted.revision, expectedProofEventId: submitted.proofEventId!, decision: "APPROVE", receivedMoneyCents: 360000, bankReference: "SYNTHETIC-ANNUAL-BANK" })).result;
}
const review = (p: AgentPurchase, key = "annual-points-review-001", decision: "APPROVE" | "REJECT" = "APPROVE") => ({ operationKey: key, purchaseId: p.id, expectedRevision: p.revision, expectedProofEventId: p.proofEventId!, paymentMethod: "POINTS" as const, decision, ...(decision === "REJECT" ? { customerReason: "取消續年並釋放原積分" } : {}) });
function source(q: number, eligibility: "ELIGIBLE_COMMISSION" | "CONSUME_ONLY" = "CONSUME_ONLY"): RewardSource {
  return { id: `annual-source-${eligibility}`, ownerId: 1, customerKey: "customer-synthetic", customerMask: "SYNTHETIC", transactionMask: "SYNTHETIC", relationKey: "direct-B", orderKey: `source-order-${eligibility}`, paymentEventId: `paid-${eligibility}`, earnedAt: "2026-01-01T00:00:00Z", eligiblePeriod: eligibility === "ELIGIBLE_COMMISSION" ? { purchaseId: 1, startAt: "2025-01-01T00:00:00Z", endAt: "2027-01-01T00:00:00Z" } : null,
    eligibility, policyRevision: 1, commissionBps: 100, pointValueMoneyCents: 100, paidMainShippingMoneyCents: q * 10000, refundedMainShippingMoneyCents: 0, issuedPointQty: q, netEarnedPointQty: q, reversedPointQty: 0, recoveryDuePointQty: 0, pendingPointQty: 0, availablePointQty: q, reservedPointQty: 0, consumedPointQty: 0, paidPointQty: 0, deliveryEventId: "delivered-synthetic", deliveredAt: "2026-02-01T00:00:00Z", releasedAt: "2026-02-02T00:00:00Z", observationMs: 0 };
}
describe("annual subscriptions and integer full points synthetic only", () => {
  it("default annual price and only yearly new plans; first year rejects points and requires genuine bank image", async () => {
    const f = fixture(); expect((await f.service.getPlans(member)).plans).toEqual([{ code: "YEARLY", months: 12, moneyCents: 360000 }]);
    await expect(f.service.createPurchase(member, create("annual-first-points", "POINTS"))).rejects.toThrow("首次");
    await expect(f.service.createPurchase(member, { ...create(), planCode: "MONTHLY", expectedMoneyCents: 9900 })).rejects.toThrow("歷史");
    await expect(f.service.createPurchase(member, { ...create(), planCode: "QUARTERLY" })).rejects.toThrow("歷史");
    expect(f.state().wallets[0].points).toBe("3600.125"); const p = (await f.service.createPurchase(member, create())).result;
    await expect(f.service.adminReviewPurchase(admin, { ...review(p), paymentMethod: "BANK_TRANSFER", receivedMoneyCents: 360000, bankReference: "SYNTHETIC" })).rejects.toThrow();
    expect(f.state().periods).toHaveLength(0);
  });
  it("3600 reserves exact integer while decimal residue and cash balance remain, no fake bank image, early renew extends latest end", async () => {
    const f = fixture(); const first = await bank(f); const input = create("annual-points-create-001", "POINTS");
    expect((await f.service.getPlans(member)).renewal?.canUsePoints).toBe(true);
    const p = (await f.service.createPurchase(member, input)).result; expect(p.payment).toEqual({ method: "POINTS", points: 3600, status: "RESERVED" }); expect(p.status).toBe("SUBMITTED");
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
  it("3599 insufficient chooses full bank not partial and expired true approval can renew", async () => {
    const f = fixture("3599.999"); await bank(f); f.state().periods[0].endAt = "2026-03-01T00:00:00.000Z"; f.state().purchases[0].period!.endAt = "2026-03-01T00:00:00.000Z";
    expect((await f.service.getPlans(member)).renewal).toMatchObject({ isRenewal: true, availablePoints: 3599, requiredPoints: 3600, canUsePoints: false });
    await expect(f.service.createPurchase(member, create("annual-insufficient-01", "POINTS"))).rejects.toThrow("不足"); expect(f.state().wallets[0].points).toBe("3599.999");
    expect((await f.service.createPurchase(member, create("annual-full-bank-01"))).result.snapshot.moneyCents).toBe(360000);
  });
  it("mixes ordinary/promotional wallet and new available sources fully, keeps old nonwithdrawable and source B", async () => {
    const f = fixture("1000.25", [source(1200), source(1400, "ELIGIBLE_COMMISSION")]); await bank(f);
    const status = await f.service.getMyStatus(member); expect(status.memberPoints).toMatchObject({ availablePoints: 3600, ordinaryAvailablePoints: 1000, agentRewardAvailablePoints: 2600, withdrawablePoints: 1400 });
    const p = (await f.service.createPurchase(member, create("annual-mixed-create-001", "POINTS"))).result; expect(f.state().sources.every(s => s.availablePointQty === 0)).toBe(true);
    expect(f.state().sources.reduce((n,s) => n+s.reservedPointQty,0)).toBe(2600);
    await f.service.adminReviewPurchase(admin, review(p)); expect(f.state().sources.reduce((n,s) => n+s.consumedPointQty,0)).toBe(2600);
    expect(f.state().wallets[0].points).toBe("0.250000000000"); expect(f.state().config.config.settlementPolicy).toBe("B_ELIGIBLE_SOURCES");
  });
  it("reject/cancel returns original buckets and cannot resubmit a points bank proof", async () => {
    const f = fixture("1000.25", [source(2600)]); await bank(f); const p = (await f.service.createPurchase(member, create("annual-reject-create-01", "POINTS"))).result;
    const rejected = (await f.service.adminReviewPurchase(admin, review(p,"annual-reject-review-01","REJECT"))).result;
    expect(rejected.payment?.status).toBe("RELEASED"); expect(f.state().wallets[0].points).toBe("1000.250000000000"); expect(f.state().sources[0]).toMatchObject({ availablePointQty: 2600, reservedPointQty: 0, consumedPointQty: 0 });
    expect(f.state().periods).toHaveLength(1); expect(f.state().journal.map(j => j.status)).toEqual(["CANCELLED","COMPLETED"]);
  });
  it("different-key double applications and approvals are serialized; identical keys replay, changed payload rejects", async () => {
    const f = fixture("7200"); await bank(f);
    const results = await Promise.allSettled([f.service.createPurchase(member,create("annual-concurrent-create-01","POINTS")),f.service.createPurchase(member,create("annual-concurrent-create-02","POINTS"))]);
    expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1); expect(f.state().wallets[0].points).toBe("3600.000000000000"); const p = f.state().purchases[1];
    const reviews = await Promise.allSettled([f.service.adminReviewPurchase(admin,review(p)), f.service.adminReviewPurchase(admin,review(p,"annual-double-review-02"))]); expect(reviews.filter(r => r.status === "fulfilled")).toHaveLength(1); expect(f.state().periods).toHaveLength(2);
    expect(await f.service.adminReviewPurchase(admin,review(p))).toMatchObject({ result: { status: "APPROVED" } });
    await expect(f.service.adminReviewPurchase(admin,{...review(p),decision:"REJECT",customerReason:"changed"})).rejects.toThrow("內容已不同");
  });
  it.each(["receipt","notification","commit"] as const)("%s create failure rolls wallet, source, event, notification and receipt back", async failAt => {
    const f = fixture("1000.25",[source(2600)]); await bank(f); const before = structuredClone(f.state()); f.failAt(failAt);
    await expect(f.service.createPurchase(member, create("annual-rollback-create-01","POINTS"))).rejects.toThrow(); expect(f.state()).toEqual(before);
    f.failAt(null); expect(await f.service.getOperationReceipt(member,{kind:"PURCHASE",operationKey:"annual-rollback-create-01"})).toMatchObject({state:"UNKNOWN",retryAllowed:false}); expect(f.state()).toEqual(before);
  });
  it.each(["receipt","period","commit"] as const)("%s approve failure rolls consumed points, period and receipt back", async failAt => {
    const f = fixture("1000.25",[source(2600)]); await bank(f); const p = (await f.service.createPurchase(member,create("annual-review-rollback-01","POINTS"))).result; const before = structuredClone(f.state()); f.failAt(failAt);
    await expect(f.service.adminReviewPurchase(admin,review(p))).rejects.toThrow(); expect(f.state()).toEqual(before);
  });
  it("source refund recovery disallows approval and return first offsets recoveryDue rather than reviving refunded points", async () => {
    const f = fixture("0",[source(3600)]); await bank(f); const p = (await f.service.createPurchase(member,create("annual-recovery-create-01","POINTS"))).result;
    Object.assign(f.state().sources[0],{netEarnedPointQty:3500,reversedPointQty:100,recoveryDuePointQty:100,refundedMainShippingMoneyCents:1000000});
    await expect(f.service.adminReviewPurchase(admin,review(p))).rejects.toThrow("recovery");
    await f.service.adminReviewPurchase(admin,review(p,"annual-recovery-return-01","REJECT")); expect(f.state().sources[0]).toMatchObject({availablePointQty:3500,reservedPointQty:0,recoveryDuePointQty:0});
  });
  it.each(["missing","ownership","identity"] as const)("source %s does not report successful release or consumption", async kind => {
    const f = fixture("0",[source(3600)]); await bank(f); const p=(await f.service.createPurchase(member,create("annual-bad-source-01","POINTS"))).result;
    if(kind === "missing") f.state().sources=[]; if(kind === "ownership") f.state().sources[0].ownerId=2; if(kind === "identity") f.state().sources[0].policyRevision=2;
    const before=structuredClone(f.state()); await expect(f.service.adminReviewPurchase(admin,review(p))).rejects.toThrow(); expect(f.state()).toEqual(before);
  });
  it("new unknown ledger preserves ordinary read but totals unknown; stage off never writes", async () => {
    const f=fixture(); await bank(f); f.state().rewardsKnown=false; expect((await f.service.getMyStatus(member)).memberPoints).toMatchObject({ordinaryAvailablePoints:3600,agentRewardAvailablePoints:null,availablePoints:null});
    await expect(f.service.createPurchase(member,create("annual-stage-off-001","POINTS"))).rejects.toThrow(); expect(f.state().purchases).toHaveLength(1);
    f.state().rewardsKnown=true; f.state().annualApproved=false; await expect(f.service.createPurchase(member,create("annual-stage-off-002","POINTS"))).rejects.toThrow();
    f.state().annualApproved=true; f.state().stage.financialStageApproved=false; await expect(f.service.createPurchase(member,create("annual-stage-off-003","POINTS"))).rejects.toThrow(); expect(f.state().journal).toHaveLength(0);
  });
  it("config price/terms/CAS validated at creation; approved points uses original snapshot after config changes", async () => {
    const f=fixture(); await bank(f); await expect(f.service.createPurchase(member,{...create("annual-stale-price-01","POINTS"),expectedMoneyCents:359900})).rejects.toThrow();
    await expect(f.service.createPurchase(member,{...create("annual-stale-terms-01","POINTS"),acceptedTermsVersion:"old"})).rejects.toThrow();
    const p=(await f.service.createPurchase(member,create("annual-config-snapshot-01","POINTS"))).result;
    const config=structuredClone(f.state().config.config); config.plans.YEARLY.moneyCents=400000;
    await expect(f.service.adminSaveConfig(admin,{operationKey:"annual-config-revision-01",expectedRevision:1,config})).rejects.toThrow("新"); config.termsVersion="annual-test-v2";
    await f.service.adminSaveConfig(admin,{operationKey:"annual-config-revision-01",expectedRevision:1,config});
    const approved=(await f.service.adminReviewPurchase(admin,review(p))).result; expect(approved.snapshot.moneyCents).toBe(360000); expect(approved.payment?.points).toBe(3600);
  });
  it("old monthly bank receipt canonical replay remains compatible even with explicit BANK_TRANSFER; history proof and review retain month", async () => {
    const f=fixture(); const old={operationKey:"old-monthly-receipt-01",expectedRevision:1,planCode:"MONTHLY" as const,expectedMoneyCents:9900,acceptedTermsVersion:"old-v1"};
    const annual=(await f.service.createPurchase(member,create())).result; const p={...annual,snapshot:{...annual.snapshot,planCode:"MONTHLY" as const,months:1 as const,moneyCents:9900},payment:undefined}; f.state().purchases[0]=p;
    const canonical=Object.fromEntries(Object.entries(old).sort(([a],[b])=>a.localeCompare(b))); const requestHash=createHash("sha256").update(JSON.stringify(canonical)).digest("hex"); f.state().receipts[`1:MEMBER:PURCHASE:${old.operationKey}`]={requestHash,result:p};
    expect((await f.service.createPurchase(member,old)).result).toEqual(p); expect((await f.service.createPurchase(member,{...old,paymentMethod:"BANK_TRANSFER"})).result).toEqual(p);
    const submitted=(await f.service.submitProof(member,{operationKey:"old-monthly-proof-01",purchaseId:p.id,expectedRevision:0,proofRef:{kind:"PAYMENT_IMAGE",url:"https://res.cloudinary.com/synthetic/image/upload/old.jpg"}})).result;
    const approved=(await f.service.adminReviewPurchase(admin,{operationKey:"old-monthly-review-01",purchaseId:p.id,expectedRevision:1,expectedProofEventId:submitted.proofEventId!,decision:"APPROVE",receivedMoneyCents:9900,bankReference:"OLD-BANK-SYNTHETIC"})).result; expect(approved.period?.endAt).toBe("2026-12-26T04:00:00.000Z");
  });
  it("admin pending count is actual and remains available with acquisition flag disabled", async () => {
    const f=fixture(); await f.service.createPurchase(member,create()); f.state().stage.subscriptionsEnabled=false;
    expect(await f.service.adminPendingCount(admin)).toEqual({applications:1,proofs:0,total:1}); await expect(f.service.adminPendingCount(member)).rejects.toThrow();
  });
  it("pure helper rejects non-integer annual money and foreign bucket identity", () => {
    expect(()=>annualRequiredPoints(360001)).toThrow(); const s=source(100); expect(()=>transitionAnnualSource(s,{sourceId:s.id,points:100,identityHash:annualSourceIdentity(s)},2,"RESERVE")).toThrow();
  });
});

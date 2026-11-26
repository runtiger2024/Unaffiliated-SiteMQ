import { describe, it, expect, vi } from "vitest";
import { createHash } from "node:crypto";
import { createAgentSubscriptionService } from "./services/agentSubscription";
import { createAnnualPointsMemoryStore } from "./services/annualPointsMemory";
import { createAgentSubscriptionsRouter } from "./routers/agentSubscriptions";
import type { RewardSource } from "../shared/agentRewards";
import type { TrpcContext } from "./_core/context";
vi.mock("./services/clientFeatureFlags", () => ({ getClientFeatureFlags: async () => ({ agentSubscriptionEnabled: true }) }));
const member={id:1,role:"MEMBER" as const},admin={id:99,role:"ADMIN" as const};
const create=(key="annual-additional-create-01",paymentMethod?:"POINTS")=>({operationKey:key,expectedRevision:1,planCode:"YEARLY" as const,expectedMoneyCents:360000,acceptedTermsVersion:"annual-test-v1",...(paymentMethod?{paymentMethod}:{})});
const proof=(purchaseId:number,revision=0,key="annual-additional-proof-01")=>({operationKey:key,purchaseId,expectedRevision:revision,proofRef:{kind:"PAYMENT_IMAGE" as const,url:"https://res.cloudinary.com/synthetic/image/upload/annual.jpg"}});
const bSource: RewardSource = {id:"additional-B-source",ownerId:1,orderKey:"additional-B-order",paymentEventId:"additional-B-paid",relationKey:"B",customerKey:"synthetic",customerMask:"SYNTHETIC",transactionMask:"SYNTHETIC",eligibility:"ELIGIBLE_COMMISSION",eligiblePeriod:{purchaseId:1,startAt:"2025-01-01T00:00:00Z",endAt:"2027-01-01T00:00:00Z"},earnedAt:"2026-01-01T00:00:00Z",policyRevision:1,commissionBps:100,pointValueMoneyCents:100,paidMainShippingMoneyCents:36000000,refundedMainShippingMoneyCents:0,issuedPointQty:3600,netEarnedPointQty:3600,reversedPointQty:0,recoveryDuePointQty:0,pendingPointQty:0,availablePointQty:3600,reservedPointQty:0,consumedPointQty:0,paidPointQty:0,deliveryEventId:"additional-B-delivered",deliveredAt:"2026-02-01T00:00:00Z",releasedAt:"2026-02-02T00:00:00Z",observationMs:0};
function fixture(){const f=createAnnualPointsMemoryStore({sources:[bSource]});const service=createAgentSubscriptionService(f.store,()=>new Date("2026-11-26T04:00:00Z"));return {...f,service};}
async function approveBank(f:ReturnType<typeof fixture>){const p=(await f.service.createPurchase(member,create())).result;const submitted=(await f.service.submitProof(member,proof(p.id))).result;return (await f.service.adminReviewPurchase(admin,{operationKey:"annual-additional-bank-review",purchaseId:p.id,expectedRevision:1,expectedProofEventId:submitted.proofEventId!,decision:"APPROVE",receivedMoneyCents:360000,bankReference:"ADDITIONAL-BANK-SYNTHETIC"})).result;}
describe("annual integrity extra controls",()=>{
  it("APPLICATION and actual bank SUBMITTED notify once, replay never reenqueues; failed proof notification rolls event/revision/receipt back",async()=>{
    const f=fixture();const p=(await f.service.createPurchase(member,create())).result;await f.service.createPurchase(member,create());expect(f.state().notifications.map(n=>n.kind)).toEqual(["APPLICATION"]);
    const before=structuredClone(f.state());f.failAt("notification");await expect(f.service.submitProof(member,proof(p.id))).rejects.toThrow();expect(f.state()).toEqual(before);f.failAt(null);
    await f.service.submitProof(member,proof(p.id));await f.service.submitProof(member,proof(p.id));expect(f.state().notifications.map(n=>n.kind)).toEqual(["APPLICATION","PAYMENT_PROOF"]);expect(f.state().events).toHaveLength(1);
    expect(f.state().notifications[1]).toMatchObject({eventId:1,revision:1,paymentMethod:"BANK_TRANSFER"});expect(JSON.stringify(f.state().notifications)).not.toContain("cloudinary");
  });
  it.each(["event-owner","event-price","reserve-ledger","proof-id","revision"] as const)("%s integrity corruption prevents point approval and atomic period grant",async kind=>{
    const f=fixture();await approveBank(f);const p=(await f.service.createPurchase(member,create("annual-evidence-create-01","POINTS"))).result;
    const submitted=f.state().events.find(e=>e.id===p.proofEventId)!;
    if(kind==="event-owner")submitted.actor.id=2;if(kind==="event-price")submitted.detail.priceSnapshot={moneyCents:1};if(kind==="reserve-ledger") {
      // Original accepted wallet reservation remains protected, not recreated via new B reserve.
      f.state().wallets[0].points="0.125000000000";
      f.state().journal.push({id:1,walletId:1,purchaseId:p.id,type:"POINTS_REDEEM",pointsChange:-3599,amount:0,status:"PENDING"});
      submitted.detail.reservation={version:1,purchaseId:p.id,ownerId:1,points:3600,ordinaryPoints:3600,walletId:1,ordinaryLedgerId:1,allocations:[]};
      f.state().sources[0]={...structuredClone(bSource)};f.state().rewardLedger=[];
    }
    const before=structuredClone(f.state());await expect(f.service.adminReviewPurchase(admin,{operationKey:"annual-evidence-review-01",purchaseId:p.id,expectedRevision:kind==="revision"?0:p.revision,expectedProofEventId:kind==="proof-id"?999:p.proofEventId!,paymentMethod:"POINTS",decision:"APPROVE"})).rejects.toThrow();expect(f.state()).toEqual(before);
  });
  it("vested non-one-yuan reward points are shown, never silently omitted or repriced into annual eligibility",async()=>{
    const f=fixture();await approveBank(f);const s:RewardSource={id:"non-one-source",ownerId:1,orderKey:"non-one-order",paymentEventId:"non-one-paid",relationKey:"B",customerKey:"synthetic",customerMask:"SYNTHETIC",transactionMask:"SYNTHETIC",eligibility:"CONSUME_ONLY",eligiblePeriod:null,earnedAt:"2026-01-01T00:00:00Z",policyRevision:1,commissionBps:100,pointValueMoneyCents:50,paidMainShippingMoneyCents:10000,refundedMainShippingMoneyCents:0,issuedPointQty:10,netEarnedPointQty:10,reversedPointQty:0,recoveryDuePointQty:0,pendingPointQty:0,availablePointQty:10,reservedPointQty:0,consumedPointQty:0,paidPointQty:0,deliveryEventId:"synthetic-delivered",deliveredAt:"2026-02-01T00:00:00Z",releasedAt:"2026-02-02T00:00:00Z",observationMs:0};f.state().sources.push(s);
    expect((await f.service.getMyStatus(member)).memberPoints).toMatchObject({availablePoints:3600,ordinaryAvailablePoints:3600,agentRewardAvailablePoints:3610});expect((await f.service.getPlans(member)).renewal?.canUsePoints).toBe(false);
    await expect(f.service.createPurchase(member,create("annual-non-one-create","POINTS"))).rejects.toThrow("點價");expect(f.state().journal).toHaveLength(0);
  });
  it("history period with no genuine APPROVED event cannot establish renewal eligibility",async()=>{
    const f=fixture();await approveBank(f);f.state().events=f.state().events.filter(e=>e.kind!=="APPROVED");expect((await f.service.getPlans(member)).renewal?.isRenewal).toBe(false);await expect(f.service.createPurchase(member,create("annual-fake-history-01","POINTS"))).rejects.toThrow("首次");
  });
  it("old quarterly purchase receipt replays without changing snapshot then genuine bank proof/review grants 3 months",async()=>{
    const f=fixture();const original=(await f.service.createPurchase(member,create())).result;const p={...original,payment:undefined,snapshot:{...original.snapshot,planCode:"QUARTERLY" as const,months:3 as const,moneyCents:28000}};f.state().purchases[0]=p;
    const input={operationKey:"old-quarterly-operation-01",expectedRevision:0,planCode:"QUARTERLY" as const,expectedMoneyCents:28000,acceptedTermsVersion:"old-quarterly-v1"};const sorted=Object.fromEntries(Object.entries(input).sort(([a],[b])=>a.localeCompare(b)));f.state().receipts[`1:MEMBER:PURCHASE:${input.operationKey}`]={requestHash:createHash("sha256").update(JSON.stringify(sorted)).digest("hex"),result:p};
    expect((await f.service.createPurchase(member,input)).result).toEqual(p);const submitted=(await f.service.submitProof(member,proof(p.id))).result;const approved=(await f.service.adminReviewPurchase(admin,{operationKey:"old-quarterly-review-01",purchaseId:p.id,expectedRevision:1,expectedProofEventId:submitted.proofEventId!,decision:"APPROVE",receivedMoneyCents:28000,bankReference:"OLD-QUARTERLY-SYNTHETIC"})).result;expect(approved.snapshot).toEqual(p.snapshot);expect(approved.period?.endAt).toBe("2027-02-26T04:00:00.000Z");
  });
  it("router rewards dependency can only attach capability, never overwrite sameTX unified ordinary plus agent balances",async()=>{
    const f=fixture();const serviceStatus=await f.service.getMyStatus(member);const reward={state:"READY" as const,balances:{availablePointQty:0,withdrawablePointQty:0,reservedPointQty:0},canWithdraw:false,minimumPointQty:999,blockers:[],checkedAt:"synthetic"};
    const router=createAgentSubscriptionsRouter(f.service,{getMyStatus:async()=>reward} as never);const context={req:{},res:{},user:{id:1,role:"user",isActive:true}} as TrpcContext;const projected=await router.createCaller(context).getMyStatus();
    expect(projected.rewardPoints).toEqual(serviceStatus.rewardPoints);expect(projected.memberPoints).toEqual(serviceStatus.memberPoints);expect(projected.minimumPoints).toBe(serviceStatus.minimumPoints);expect(projected.rewardCapability).toEqual(reward);
  });
});

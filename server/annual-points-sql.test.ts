import { describe, it, expect } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import { createAnnualPointsSql } from "./services/annualPointsSql";
import { defaultAgentConfig, type AgentPurchase } from "../shared/agentSubscription";
import type { RewardSource } from "../shared/agentRewards";
import { annualSourceIdentity } from "./services/annualPoints";
const source: RewardSource = { id:"sql-synthetic-source", ownerId:1, orderKey:"sql-order", paymentEventId:"sql-paid", relationKey:"direct-B", customerKey:"sql-customer", customerMask:"SYNTHETIC", transactionMask:"SYNTHETIC", eligibility:"CONSUME_ONLY", eligiblePeriod:null, earnedAt:"2026-01-01T00:00:00Z", policyRevision:1, commissionBps:100, pointValueMoneyCents:100, paidMainShippingMoneyCents:26000000, refundedMainShippingMoneyCents:0, issuedPointQty:2600, netEarnedPointQty:2600, reversedPointQty:0, recoveryDuePointQty:0, pendingPointQty:0, availablePointQty:2600, reservedPointQty:0, consumedPointQty:0, paidPointQty:0, deliveryEventId:"sql-delivered", deliveredAt:"2026-02-01T00:00:00Z", releasedAt:"2026-02-02T00:00:00Z", observationMs:0 };
const config = defaultAgentConfig().config;
const purchase: AgentPurchase = { id:7, userId:1, revision:0, status:"AWAITING_PROOF", snapshot:{planCode:"YEARLY",months:12,moneyCents:360000,currency:"TWD",configRevision:1,termsVersion:config.termsVersion,termsText:config.termsText,minimumPoints:1000,commissionBps:100,settlementPolicy:"B_ELIGIBLE_SOURCES",cashEligibilityPolicy:"NOT_READY"},createdAt:"2026-11-26T04:00:00Z",submittedAt:null,reviewedAt:null,proofEventId:null,customerReason:null,period:null };
function fixture() {
  const dialect=new PgDialect(), statements:Array<{sql:string;params:unknown[]}>=[];
  const flags:Record<string,unknown>={pointsEnabled:true,agentRewardsEnabled:true,agentRewardFinancialStageApproved:true,agentRewardsSchemaVersion:1,agentRewardBusinessBridgeApproved:true,agentAnnualPointsApproved:true};
  let state={wallet:{id:1,userId:1,points:"1000.25",balance:"88.00"},source:structuredClone(source),journal:[] as Array<Record<string,unknown>>,ledger:[] as Array<Record<string,unknown>>,detail:{} as Record<string,unknown>};
  let noReturn=false, wrongBalance=false, missingReserve=false, check="CHECK (kind IN ('RESERVE','CONSUME','RETURN'))";
  const q=async (raw:Parameters<PgDialect["sqlToQuery"]>[0]) => {
    const query=dialect.sqlToQuery(raw),s=query.sql,p=query.params;statements.push(query);
    if(s.includes("FROM pg_constraint")) return [{definition:check}];
    if(s.includes("to_regclass")) return [{marker:"schema",sources:"sources",ledger:"ledger",facts:"facts",invitations:"invitations",spends:"spends",returns:"returns",periods:"periods"}];
    if(s.includes("SELECT version")) return [{version:1}];
    if(s.includes('SELECT id, "isActive"')) return [{id:p[0],isActive:true}];
    if(s.includes("FROM wallets")) return [structuredClone(state.wallet)];
    if(s.includes("FROM agent_reward_sources")) return [{id:state.source.id,owner_id:state.source.ownerId,dto:structuredClone(state.source)}];
    if(s.includes('SELECT "pointsChange"')) return state.journal.filter(j=>j.status==="PENDING").map(j=>({pointsChange:j.pointsChange}));
    if(s.includes("UPDATE wallets")) {
      if(noReturn)return []; if(state.wallet.points !== String(p[3]))return [];
      state.wallet.points=String(p[0]);return [{...state.wallet,balance:wrongBalance?"0.00":state.wallet.balance}];
    }
    if(s.includes("INSERT INTO transactions")) {
      const j={id:state.journal.length+1,walletId:p[0],amount:0,pointsChange:p[1],purchaseId:p[2],status:s.includes("'PENDING'")?"PENDING":"COMPLETED"};state.journal.push(j);return [j];
    }
    if(s.includes("UPDATE agent_reward_sources")) { if(noReturn)return []; const before=JSON.parse(String(p[3])); if(JSON.stringify(before)!==JSON.stringify(state.source))return [];state.source=JSON.parse(String(p[0]));return [{dto:structuredClone(state.source)}]; }
    if(s.includes("INSERT INTO agent_reward_ledger")) { const l={id:p[0],source_id:p[1],owner_id:p[2],kind:p[3],point_qty:p[4],event_ref:p[5]};state.ledger.push(l);return [{id:p[0]}]; }
    if(s.includes("SELECT detail, purchase_revision"))return [{detail:state.detail,purchase_revision:0}];
    if(s.includes("SELECT id, amount"))return state.journal.filter(j=>j.id===p[0]);
    if(s.includes("SELECT source_id, owner_id"))return missingReserve?[]:state.ledger.filter(l=>l.source_id===p[0]&&l.owner_id===p[1]&&l.kind==="RESERVE"&&l.event_ref===p[2]);
    if(s.includes("UPDATE transactions")) { const j=state.journal.find(j=>j.id===p[2]&&j.status==="PENDING");if(!j)return [];j.status=p[0];return [{id:j.id}]; }
    throw new Error(`UNEXPECTED_SQL ${s}`);
  };
  const helper=createAnnualPointsSql(q,async key=>key==="feature_config"?flags:{});
  const transact=async<T>(work:()=>Promise<T>)=>{const before=structuredClone(state);try{return await work();}catch(e){state=before;throw e;}};
  return {helper,flags,statements,state:()=>state,transact,setNoReturn(){noReturn=true;},setWrongBalance(){wrongBalance=true;},setMissingReserve(){missingReserve=true;},setCheck(v:string){check=v;}};
}
describe("annual points parameterized SQL helper, no database connection",()=>{
  it("reserves ordinary exact points then new source in same caller TX with no nested transaction or fake shipment",async()=>{
    const f=fixture();const r=await f.transact(()=>f.helper.reserve(purchase,purchase.createdAt));
    expect(r).toMatchObject({ordinaryPoints:1000,points:3600,walletId:1,ordinaryLedgerId:1,allocations:[{sourceId:source.id,points:2600,identityHash:annualSourceIdentity(source)}]});
    expect(f.state().wallet).toMatchObject({points:"0.250000000000",balance:"88.00"});expect(f.state().source).toMatchObject({availablePointQty:0,reservedPointQty:2600});
    expect(f.state().journal[0]).toMatchObject({amount:0,status:"PENDING",pointsChange:-1000});
    const locks=f.statements.filter(q=>q.sql.includes("FOR UPDATE"));expect(locks[0].sql).toContain("wallets");expect(locks[1].sql).toContain("agent_reward_sources");
    expect(f.statements.every(q=>!q.sql.includes("sql-synthetic-source")&&!q.sql.includes("sql-order"))).toBe(true);
  });
  it("approval consumes only genuine submitted reservation event and original ledger, ordinary points not deducted twice",async()=>{
    const f=fixture();const r=await f.helper.reserve(purchase,purchase.createdAt);f.state().detail={paymentMethod:"POINTS",reservation:r,priceSnapshot:purchase.snapshot};
    const p={...purchase,revision:1,status:"SUBMITTED" as const,proofEventId:3,payment:{method:"POINTS" as const,points:3600,status:"RESERVED" as const}};
    await f.helper.settle(p,"APPROVE",purchase.createdAt);expect(f.state().wallet.points).toBe("0.250000000000");expect(f.state().source).toMatchObject({reservedPointQty:0,consumedPointQty:2600});expect(f.state().journal[0].status).toBe("COMPLETED");
  });
  it("reject returns exact original wallet and source while refund recovery offsets before available",async()=>{
    const f=fixture();const r=await f.helper.reserve(purchase,purchase.createdAt);f.state().detail={paymentMethod:"POINTS",reservation:r,priceSnapshot:purchase.snapshot};Object.assign(f.state().source,{netEarnedPointQty:2500,reversedPointQty:100,recoveryDuePointQty:100,refundedMainShippingMoneyCents:1000000});
    const p={...purchase,revision:1,status:"SUBMITTED" as const,proofEventId:3,payment:{method:"POINTS" as const,points:3600,status:"RESERVED" as const}};
    await expect(f.transact(()=>f.helper.settle(p,"APPROVE",purchase.createdAt))).rejects.toThrow("追償");await f.transact(()=>f.helper.settle(p,"REJECT",purchase.createdAt));
    expect(f.state().wallet.points).toBe("1000.250000000000");expect(f.state().source).toMatchObject({availablePointQty:2500,reservedPointQty:0,recoveryDuePointQty:0});expect(f.state().journal.map(j=>j.status)).toEqual(["CANCELLED","COMPLETED"]);
  });
  it.each(["readback","missing-return"])("%s reserve fails closed and caller TX rollback restores all buckets",async mode=>{
    const f=fixture();const before=structuredClone(f.state());if(mode==="readback")f.setWrongBalance();else f.setNoReturn();await expect(f.transact(()=>f.helper.reserve(purchase,purchase.createdAt))).rejects.toThrow();expect(f.state()).toEqual(before);
  });
  it("missing original reserve ledger rejects approve and release even when source frozen numeric matches",async()=>{
    const f=fixture();const r=await f.helper.reserve(purchase,purchase.createdAt);f.state().detail={paymentMethod:"POINTS",reservation:r,priceSnapshot:purchase.snapshot};f.setMissingReserve();const before=structuredClone(f.state());
    const p={...purchase,revision:1,status:"SUBMITTED" as const,proofEventId:3,payment:{method:"POINTS" as const,points:3600,status:"RESERVED" as const}};
    await expect(f.transact(()=>f.helper.settle(p,"APPROVE",purchase.createdAt))).rejects.toThrow("保存");expect(f.state()).toEqual(before);
    await expect(f.transact(()=>f.helper.settle(p,"REJECT",purchase.createdAt))).rejects.toThrow();expect(f.state()).toEqual(before);
  });
  it("actual missing ledger CHECK or truthy flags not exacttrue disallow reserve, but read does not zero vested new balances",async()=>{
    const f=fixture();f.setCheck("CHECK (point_qty >= 0)");await expect(f.helper.reserve(purchase,purchase.createdAt)).rejects.toThrow("stage");f.flags.agentAnnualPointsApproved="true";
    expect((await f.helper.project(1)).balances).toMatchObject({ordinaryAvailablePoints:1000,agentRewardAvailablePoints:2600,availablePoints:3600});expect((await f.helper.project(1)).canSpend).toBe(false);
    expect(f.state().journal).toHaveLength(0);
  });
});

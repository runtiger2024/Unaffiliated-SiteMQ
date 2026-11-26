import { describe, it, expect, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import { getTableName } from "drizzle-orm";
import { createMemoryAgentRewardsStore } from "./services/agentRewardsMemory";
import { defaultRewardConfig } from "../shared/agentRewards";
const seam = vi.hoisted(() => ({ store: null as any, fact: null as any }));
vi.mock("./services/agentRewardsStore", async () => ({ ...await vi.importActual("./services/agentRewardsStore"), createPostgresAgentRewardsStore: () => seam.store }));
vi.mock("./services/agentRewardsEvents", async () => ({ ...await vi.importActual("./services/agentRewardsEvents"), createPostgresTrustedAgentRewardEvents: () => ({ payment: async () => ({ ...seam.fact, directInvitation: { ownerId: 1, customerId: 8, customerKey: "opaque", customerMask: "客戶***", transactionMask: "交易***", relationKey: seam.fact.bindingEvidence.relationKey, bindingEvidence: seam.fact.bindingEvidence } }) }) }));
import { captureShipmentAgentRewardPayment } from "./services/agentRewardBusinessBridge";
const at = new Date("2026-01-15T00:00:00.000Z"), start = "2026-01-01T00:00:00.000Z";
const period = { purchaseId: 1, startAt: start, endAt: "2027-01-01T00:00:00.000Z" };
function fixture(ineligible = false, badProof = false, master: unknown = true) {
  seam.fact = null;
  const memory = createMemoryAgentRewardsStore(); memory.configure(s => { s.ready=true; s.stage={enabled:true,financialApproved:true,schemaVersion:1}; Object.assign(s.stage,{masterEnabled:true,withdrawalEnabled:true,leaderboardEntryEnabled:true,subscriptionReady:true}); s.config={...defaultRewardConfig(),policyStartsAt:start,observationMs:0}; s.periods=[{...period,ownerId:1}]; }); seam.store = memory.store;
  const config={...defaultRewardConfig(),policyStartsAt:start,observationMs:0};
  const binding={ownerId:1,customerId:8,relationKey:"original-relation",referredAt:"2026-01-10T00:00:00.000Z",evidenceReference:"ORIGINAL_REFERRAL_BINDING:synthetic",newCustomer:true,eligiblePeriod:period};
  const rows: Record<string, any[]> = {system_settings:[],payments:[{id:5,userId:8,status:"paid",paymentDate:at,amount:"100000",refundAmount:null}],payment_proof_events:[{id:9,eventType:"APPROVED",actorUserId:99,operationKey:"original-operation",requestHash:badProof?null:"original-hash",createdAt:at}],users:[{referrerId:1}]};
  let table="", settingKey: unknown; const chain:any={from:(t:any)=>{table=getTableName(t);return chain;},where:(condition:any)=>{settingKey=new PgDialect().sqlToQuery(condition).params[0];return chain;},orderBy:()=>chain,for:async()=>rows[table]};
  const dialect=new PgDialect(),queries:Array<{sql:string;params:unknown[]}>=[];
  let settingsRead=0;
  const tx:any={select:()=>{ chain.for=async()=>{if(table==="system_settings"){settingsRead++;return [{value:settingKey==="feature_config"?{agentSubscriptionEnabled:master,agentSubscriptionsEnabled:true,agentSubscriptionFinancialStageApproved:true,agentSubscriptionSchemaVersion:1,agentRewardsEnabled:true,agentRewardFinancialStageApproved:true,agentRewardsSchemaVersion:1,agentRewardBusinessBridgeApproved:true}:settingKey==="member_config"?{enableReferral:true}:settingKey==="agent_rewards_draft"?config:(()=>{throw Error(`UNMODELED_SETTING:${String(settingKey)}`);})()}];}return rows[table];};return chain;},execute:async(raw:Parameters<PgDialect["sqlToQuery"]>[0])=>{
    const q=dialect.sqlToQuery(raw);queries.push(q);const s=q.sql,p=q.params;
    if(s.includes("to_regclass"))return {rows:[{marker:"marker",sources:"sources",ledger:"ledger",facts:"facts",invitations:"invitations",spends:"spends",returns:"returns",periods:"periods",bindings:"bindings"}]};
    if(s.includes("SELECT version"))return {rows:[{version:1}]};
    if(s.includes("pg_advisory"))return {rows:[]};
    if(s.includes("FROM agent_reward_referral_bindings"))return {rows:[{owner_id:1,customer_id:8,relation_key:binding.relationKey,referred_at:binding.referredAt,evidence_reference:binding.evidenceReference,state:ineligible?"INELIGIBLE":"QUALIFIED",dto:ineligible?null:binding}]};
    if(s.includes("FROM agent_subscription_periods p"))return {rows:[{purchase_id:1,start_at:period.startAt,end_at:period.endAt}]};
    if(s.includes("SELECT customer_key FROM agent_reward_invitation_links"))return {rows:[]};
    if(s.includes("SELECT owner_id,customer_id,relation_key"))return {rows:[]};
    if(s.includes("INSERT INTO agent_reward_invitation_links"))return {rows:[{order_key:p[0]}]};
    if(s.includes("INSERT INTO agent_reward_trusted_events")){seam.fact=JSON.parse(String(p[5]));return {rows:[{event_id:p[0]}]};}
    throw Error(`UNMODELED_SYNTHETIC_SQL:${s}`);
  }};
  const row:any={id:11,userId:8,revision:1,totalCost:100000,pointsUsed:0,pointsDiscount:0,paymentSurcharge:0,breakdownJson:{agentRewardFinancialSplit:{version:1,origin:"ORIGINAL_SERVER_PRICING",mainShippingMoneyCents:10000000,excludedMoneyCents:0,totalMoneyCents:10000000}}};
  return {memory,queries,capture:()=>captureShipmentAgentRewardPayment(tx,row,{paymentId:5,proofEventId:9,occurredAt:at,actorId:99,originalReceipt:"CONFIRMED"})};
}
describe("original payment bridge with synthetic SQL + real reward service, not PG",()=>{
 it.each([false, 'true', null])('master %j plus all prep flags never captures new payment',async master=>{
  const f=fixture(false,false,master); expect(await f.capture()).toEqual({state:'OFF'});
  expect(f.queries).toEqual([]); expect(f.memory.state().sources).toEqual([]); expect(f.memory.state().ledger).toEqual([]); expect(f.memory.state().receipts).toEqual({}); expect(seam.fact).toBeNull();
 });
 it("confirmed original proof plus immutable NEW binding creates exact eligible source, original binding time retained",async()=>{
  const f=fixture();const result=await f.capture();expect(result).toMatchObject({state:"CAPTURED_PENDING",source:{eligibility:"ELIGIBLE_COMMISSION",issuedPointQty:1000,earnedAt:at.toISOString(),referralBindingEvidence:{referredAt:"2026-01-10T00:00:00.000Z",eligiblePeriod:period}}});
  expect(f.memory.state().sources).toHaveLength(1);expect(f.memory.state().ledger).toHaveLength(1);expect(f.queries.some(q=>q.sql.includes("INSERT INTO agent_reward_trusted_events"))).toBe(true);
 });
 it("ordinary/ineligible original binding rejects without wallet/event/source/receipt fallback",async()=>{
  const f=fixture(true);expect(await f.capture()).toEqual({state:"REWARD_REJECTED",reason:"TRUSTED_NEW_REFERRAL_BINDING_REQUIRED"});expect(f.memory.state().sources).toEqual([]);expect(f.memory.state().receipts).toEqual({});expect(f.queries.some(q=>q.sql.includes("INSERT INTO"))).toBe(false);
 });
 it("original proof hash guard still refuses before earning even with qualified binding",async()=>{
  const f=fixture(false,true);await expect(f.capture()).rejects.toThrow("ORIGINAL_APPROVED_PROOF");expect(f.memory.state().sources).toEqual([]);expect(f.queries.some(q=>q.sql.includes("INSERT INTO"))).toBe(false);
 });
});

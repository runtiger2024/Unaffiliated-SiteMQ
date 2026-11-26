import {describe,it,expect} from "vitest";
import {getTableName} from "drizzle-orm";
import {PgDialect} from "drizzle-orm/pg-core";
import type {Shipment} from "../drizzle/schema";
import {defaultRewardConfig,type RewardSource} from "../shared/agentRewards";
import {agentRewardBusinessReady,makeShipmentRewardSplit,readShipmentRewardSplit,captureShipmentAgentRewardPayment,captureShipmentAgentRewardDelivery,captureShipmentAgentRewardRefund,previewShipmentAgentRewardSpend,consumeShipmentAgentRewardSpend,returnShipmentAgentRewardSpend,readAgentRewardSpendSnapshot,captureShipmentPrivatePurchaseAnchor,type RewardBusinessTx} from "./services/agentRewardBusinessBridge";
const at=new Date("2026-11-25T10:00:00.000Z");
const flags={agentRewardsEnabled:true,agentRewardFinancialStageApproved:true,agentRewardsSchemaVersion:1,agentRewardBusinessBridgeApproved:true};
const config={...defaultRewardConfig(),revision:1,policyStartsAt:"2026-11-01T00:00:00.000Z",observationMs:0};
const row={id:9,userId:2,revision:4,totalCost:10000,paymentSurcharge:"0",pointsUsed:"0",pointsDiscount:"0",breakdownJson:{agentRewardFinancialSplit:{version:1,origin:"ORIGINAL_SERVER_PRICING",mainShippingMoneyCents:1000000,excludedMoneyCents:0,totalMoneyCents:1000000}},completedAt:null,deliveredAt:null} as unknown as Shipment;
class Fake {
 dialect=new PgDialect();statements:string[]=[];flags:Record<string,unknown>={...flags};sources:RewardSource[]=[];facts:Record<string,unknown>[]=[];links:Record<string,unknown>[]=[];receipts:Record<string,unknown>[]=[];ledger:unknown[][]=[];spends:Record<string,unknown>[]=[];returns:string[]=[];periods=[{purchase_id:1,start_at:"2026-11-01T00:00:00.000Z",end_at:"2026-11-25T10:00:00.000Z"}];failAt="";missingSchema=false;cases:Record<string,unknown>[]=[];anchors=0;
 select=()=>{let table="";const chain:any={from:(t:any)=>{table=getTableName(t);return chain;},where:()=>chain,orderBy:()=>chain,for:()=>chain,then:(resolve:any,reject:any)=>Promise.resolve().then(()=>{
  if(table==="system_settings")return [{key:"feature_config",value:this.flags},{key:"agent_rewards_draft",value:config}];
  if(table==="payments")return [{id:8,userId:2,relatedId:9,relatedType:"shipment",status:"paid",paymentDate:at,amount:"10000",refundAmount:null}];
  if(table==="payment_proof_events")return [{id:77,shipmentId:9,eventType:"APPROVED",actorUserId:3,operationKey:"original-proof",requestHash:"a".repeat(64),createdAt:at}];
  if(table==="users")return [{referrerId:1}];throw Error(`UNEXPECTED_TABLE:${table}`);
 }).then(resolve,reject)};
 // Restrict existing settings by SQL params for original select expressions.
 chain.where=(raw:any)=>{const q=this.dialect.sqlToQuery(raw);if(table==="system_settings"){const key=q.params[0];chain.then=(resolve:any,reject:any)=>Promise.resolve(key==="feature_config"?[{value:this.flags}]:[{value:config}]).then(resolve,reject);}return chain;};return chain;};
 execute=async(raw:any)=>{const q=this.dialect.sqlToQuery(raw),s=q.sql,p=q.params;this.statements.push(s);if(this.failAt&&s.includes(this.failAt))throw Error("SYNTHETIC_WRITE_FAILURE");
  const rows=(r:any[])=>({rows:r});
  if(s.includes("pg_advisory"))return rows([]);
  if(s.includes("to_regclass"))return rows([{marker:this.missingSchema?null:"ready",sources:"ready"}]);
  if(s.includes("SELECT version"))return rows([{version:1}]);
  if(s.includes("SELECT value FROM system_settings"))return rows([{value:p[0]==="feature_config"?this.flags:config}]);
  if(s.includes('SELECT id, "referrerId"'))return rows([{id:2,referrerId:1}]);
  if(s.includes("SELECT id FROM users"))return rows([{id:1}]);
  if(s.includes("SELECT order_key FROM agent_reward_invitation_links"))return rows(this.links.map(r=>({order_key:r.order_key})));
  if(s.includes("SELECT customer_key"))return rows(this.links);
  if(s.includes("INSERT INTO agent_reward_invitation_links")){const r={order_key:p[0],owner_id:p[1],customer_id:p[2],customer_key:p[3],customer_mask:p[4],transaction_mask:p[5],relation_key:p[6]};this.links.push(r);return rows([{order_key:p[0]}]);}
  if(s.includes("FROM agent_reward_invitation_links"))return rows(this.links);
  if(s.includes("INSERT INTO agent_reward_trusted_events")){const dto=JSON.parse(String(p[5]));this.facts.push({dto,occurred_at:p[3],evidence_reference:p[4]});return rows([{event_id:p[0]}]);}
  if(s.includes("FROM agent_reward_trusted_events"))return rows(this.facts.filter(r=>(r.dto as any).eventId===p[0]));
  if(s.includes("FROM agent_subscription_periods"))return rows(this.periods);
  if(s.includes("FROM agent_reward_receipts"))return rows(this.receipts.filter(r=>r.key===p[3]));
  if(s.includes("INSERT INTO agent_reward_receipts")){const r={key:p[3],request_hash:p[4],result:JSON.parse(String(p[5]))};this.receipts.push(r);return rows([r]);}
  if(s.includes("SELECT dto FROM agent_reward_sources WHERE order_key"))return rows(this.sources.filter(r=>r.orderKey===p[0]).map(dto=>({dto})));
  if(s.includes("SELECT dto FROM agent_reward_sources WHERE id"))return rows(this.sources.filter(r=>r.id===p[0]).map(dto=>({dto})));
  if(s.includes("SELECT dto FROM agent_reward_sources"))return rows(this.sources.map(dto=>({dto})));
  if(s.includes("INSERT INTO agent_reward_sources")){const dto=JSON.parse(String(p[6]));this.sources.push(dto);return rows([{dto}]);}
  if(s.includes("UPDATE agent_reward_sources")){const dto=JSON.parse(String(p[0]));this.sources=this.sources.map(r=>r.id===p[1]?dto:r);return rows([{dto}]);}
  if(s.includes("INSERT INTO agent_reward_ledger")){this.ledger.push(p);return rows([{id:p[0]}]);}
  if(s.includes("SELECT dto FROM agent_reward_cases"))return rows(this.cases.map(dto=>({dto})));
  if(s.includes("UPDATE agent_reward_cases")){const dto=JSON.parse(String(p[3]));this.cases=this.cases.map(r=>r.id===p[4]?dto:r);return rows([{dto}]);}
  if(s.includes("INSERT INTO agent_reward_shipping_authorizations"))return rows([{order_key:p[0]}]);
  if(s.includes("INSERT INTO agent_reward_consumptions"))return rows([{order_key:p[0]}]);
  if(s.includes("INSERT INTO agent_reward_spend_allocations")){const r={reference:p[0],dto:JSON.parse(String(p[6])),allocations:JSON.parse(String(p[7]))};this.spends.push(r);return rows([]);}
  if(s.includes("FROM agent_reward_spend_allocations"))return rows(this.spends.filter(r=>r.reference===p[0]));
  if(s.includes("SELECT reference FROM agent_reward_spend_returns"))return rows(this.returns.includes(String(p[0]))?[{reference:p[0]}]:[]);
  if(s.includes("INSERT INTO agent_reward_spend_returns")){this.returns.push(String(p[0]));return rows([]);}
  if(s.includes("INSERT INTO private_verification_purchase_anchors")){this.anchors++;return rows([]);}
  throw Error(`UNEXPECTED_SQL:${s}`);
 };
 tx(){return {select:this.select,execute:this.execute} as unknown as RewardBusinessTx;}
 async transaction<T>(work:(tx:RewardBusinessTx)=>Promise<T>){const snapshot=structuredClone({sources:this.sources,facts:this.facts,links:this.links,receipts:this.receipts,ledger:this.ledger,spends:this.spends,returns:this.returns});try{return await work(this.tx());}catch(e){Object.assign(this,snapshot);throw e;}}
 async earn(){return captureShipmentAgentRewardPayment(this.tx(),row,{paymentId:8,proofEventId:77,occurredAt:at,actorId:3,originalReceipt:"CONFIRMED"});}
 async release(){return captureShipmentAgentRewardDelivery(this.tx(),{...row,completedAt:new Date("2026-11-25T10:01:00Z"),deliveredAt:new Date("2026-11-25T10:00:30Z")},{completionEventId:99,actorId:3,at:new Date("2026-11-25T10:01:00Z")});}
}
describe("10 closure original bridge same TX fakeSQL, NOT PG",()=>{
 it("OFF never touches new tables and legacy cancellation no source does no settings query",async()=>{const f=new Fake();f.flags={};expect(await agentRewardBusinessReady(f.tx())).toBe(false);expect(await f.earn()).toEqual({state:"OFF"});expect(await returnShipmentAgentRewardSpend(f.tx(),row,"cancel")).toBe(false);expect(f.statements).toEqual([]);});
 it("missing declared schema fails closed before source write",async()=>{const f=new Fake();f.missingSchema=true;expect(await f.earn()).toEqual({state:"OFF"});expect(f.sources).toEqual([]);});
 it("missing exact original price split declines reward not original payment",async()=>{const f=new Fake();const result=await captureShipmentAgentRewardPayment(f.tx(),{...row,breakdownJson:{}},{paymentId:8,proofEventId:77,occurredAt:at,actorId:3,originalReceipt:"CONFIRMED"});expect(result.state).toBe("REWARD_REJECTED");expect(f.sources).toEqual([]);});
 it("original confirmed end boundary permanently consume-only, release doesn't requalify",async()=>{const f=new Fake();await f.earn();expect(f.sources[0].eligibility).toBe("CONSUME_ONLY");await f.release();expect(f.sources[0]).toMatchObject({eligibility:"CONSUME_ONLY",earnedAt:at.toISOString(),pendingPointQty:0,availablePointQty:100});expect(f.facts).toHaveLength(2);});
 it("original confirmed before expiry keeps qualification even release after end",async()=>{const f=new Fake();f.periods[0].end_at="2026-11-25T10:00:00.001Z";await f.earn();await f.release();expect(f.sources[0].eligibility).toBe("ELIGIBLE_COMMISSION");});
 it("failure after parent business callback rolls back facts/source/ledger/receipt",async()=>{const f=new Fake();await expect(f.transaction(async()=>{await f.earn();throw Error("ORIGINAL_PARENT_FAILURE");})).rejects.toThrow("ORIGINAL_PARENT_FAILURE");expect([f.sources.length,f.facts.length,f.ledger.length,f.receipts.length]).toEqual([0,0,0,0]);});
 it("source/spend allocation returned once to same source, never wallet query",async()=>{const f=new Fake();await f.earn();await f.release();const preview=await previewShipmentAgentRewardSpend(f.tx(),row,10);const s=await consumeShipmentAgentRewardSpend(f.tx(),row,{pointQty:10,operationKey:"same-operation",requestHash:"a".repeat(64),confirmationToken:preview.confirmationToken,paymentId:8});const saved={...row,totalCost:Number(s.netAmount),pointsUsed:"10",pointsDiscount:"10",revision:s.revision,breakdownJson:{...row.breakdownJson as any,agentRewardSpend:s}};expect(readAgentRewardSpendSnapshot(saved)?.asset).toBe("AGENT_REWARD");expect(f.sources[0].consumedPointQty).toBe(10);await returnShipmentAgentRewardSpend(f.tx(),saved,"CONFIRMED:cancel");await returnShipmentAgentRewardSpend(f.tx(),saved,"CONFIRMED:retry");expect(f.sources[0]).toMatchObject({availablePointQty:100,consumedPointQty:0,eligibility:"CONSUME_ONLY"});expect(f.returns).toHaveLength(1);expect(f.statements.some(s=>s.includes("wallet"))).toBe(false);});
 it("pending or main-freight overspend rejected",async()=>{const f=new Fake();await f.earn();await expect(previewShipmentAgentRewardSpend(f.tx(),row,1)).rejects.toThrow("REWARD_AVAILABLE");await f.release();await expect(previewShipmentAgentRewardSpend(f.tx(),row,101)).rejects.toThrow("REWARD_AVAILABLE");});
 it("allocation journal failure rollback undoes source debit",async()=>{const f=new Fake();await f.earn();await f.release();const p=await previewShipmentAgentRewardSpend(f.tx(),row,10);f.failAt="INSERT INTO agent_reward_spend_allocations";await expect(f.transaction(tx=>consumeShipmentAgentRewardSpend(tx,row,{pointQty:10,operationKey:"rollback-key",requestHash:"a".repeat(64),confirmationToken:p.confirmationToken,paymentId:8}))).rejects.toThrow("SYNTHETIC_WRITE_FAILURE");expect(f.sources[0].availablePointQty).toBe(100);expect(f.sources[0].consumedPointQty).toBe(0);});
 it("sameTX cumulative refund reverses original source; decreases rejected",async()=>{const f=new Fake();await f.earn();await f.release();await captureShipmentAgentRewardRefund(f.tx(),row,{eventId:"refund_001",evidenceReference:"CONFIRMED:original-refund",originalReceipt:"CONFIRMED",occurredAt:new Date("2026-11-25T11:00:00Z"),cumulativeRefundedMainShippingMoneyCents:500000,actorId:3,returnSpend:false});expect(f.sources[0]).toMatchObject({netEarnedPointQty:50,reversedPointQty:50,availablePointQty:50,eligibility:"CONSUME_ONLY"});await expect(f.transaction(tx=>captureShipmentAgentRewardRefund(tx,row,{eventId:"refund_002",evidenceReference:"CONFIRMED:other",originalReceipt:"CONFIRMED",occurredAt:new Date("2026-11-25T11:01:00Z"),cumulativeRefundedMainShippingMoneyCents:1,actorId:3,returnSpend:false}))).rejects.toThrow("累計退款");expect(f.sources[0].netEarnedPointQty).toBe(50);});
 it("private purchase anchor OFF no new table or identity inference",async()=>{const f=new Fake();expect(await captureShipmentPrivatePurchaseAnchor(f.tx(),row,{paymentId:8,proofEventId:77,occurredAt:at})).toEqual({state:"OFF"});expect(f.anchors).toBe(0);expect(f.statements).toEqual([]);});
});
describe("exact original server price split",()=>{
 it("excludes remote/additional/product/monthly fees and reconciles original cents",()=>{expect(makeShipmentRewardSplit({mainBeforeDiscount:1000,excludedBeforeDiscount:200,discountRate:0.9,totalCost:1130,additionalServicesCost:50})).toMatchObject({mainShippingMoneyCents:90000,excludedMoneyCents:23000,totalMoneyCents:113000});});
 it("ambiguous aggregate rounding or nonexact decimal rejects reward not guessed",()=>{expect(makeShipmentRewardSplit({mainBeforeDiscount:1,excludedBeforeDiscount:0,discountRate:0.5,totalCost:1,additionalServicesCost:0})).toBeNull();expect(makeShipmentRewardSplit({mainBeforeDiscount:0.333,excludedBeforeDiscount:0,discountRate:1,totalCost:1,additionalServicesCost:0})).toBeNull();expect(readShipmentRewardSplit({...row,breakdownJson:{},updatedAt:at} as any)).toBeNull();});
});

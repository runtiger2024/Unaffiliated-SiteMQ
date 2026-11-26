import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PgDialect } from 'drizzle-orm/pg-core';
import { getTableName } from 'drizzle-orm';
const seam = vi.hoisted(() => ({ release: vi.fn(), refund: vi.fn(), append: vi.fn() }));
vi.mock('./services/agentRewards', () => ({ createAgentRewardsService: () => ({ adminRelease: seam.release, adminRecordRefund: seam.refund }) }));
vi.mock('./services/agentRewardsStore', async () => ({ ...await vi.importActual('./services/agentRewardsStore'), createPostgresAgentRewardsStore: () => ({}) }));
vi.mock('./services/agentRewardsEvents', async () => ({ ...await vi.importActual('./services/agentRewardsEvents'), appendTrustedAgentRewardFact: seam.append, createPostgresTrustedAgentRewardEvents: () => ({}) }));
import { agentRewardBusinessReady, captureShipmentAgentRewardDelivery, captureShipmentAgentRewardRefund, returnShipmentAgentRewardSpend } from './services/agentRewardBusinessBridge';
import { pointsHash } from './services/shipmentPointsMath';
import type { RewardSource } from '../shared/agentRewards';
const at = new Date('2026-02-10T00:00:00.000Z');
const source: RewardSource = { id:'original-source',ownerId:8,customerKey:'opaque',customerMask:'***',transactionMask:'***',relationKey:'original-relation',orderKey:'shipment_11',paymentEventId:'original-paid',earnedAt:'2026-01-15T00:00:00.000Z',eligiblePeriod:null,eligibility:'CONSUME_ONLY',policyRevision:1,commissionBps:100,pointValueMoneyCents:100,paidMainShippingMoneyCents:100000,refundedMainShippingMoneyCents:0,issuedPointQty:10,netEarnedPointQty:0,reversedPointQty:10,recoveryDuePointQty:4,pendingPointQty:0,availablePointQty:0,reservedPointQty:0,consumedPointQty:4,paidPointQty:0,deliveryEventId:'original-delivered',deliveredAt:'2026-02-01T00:00:00.000Z',releasedAt:'2026-02-02T00:00:00.000Z',observationMs:0 };
const snapshot = { version:1,asset:'AGENT_REWARD',allocationReference:'original-allocation',orderKey:'shipment_11',ownerId:8,shipmentId:11,operationKey:'original-spend',requestHash:'a'.repeat(64),pointQty:4,moneyCents:400,grossAmount:'100.00',netAmount:'96.00',revision:2,paymentId:5,pointValueMoneyCents:100,confirmationToken:'original-token' };
const row:any = { id:11,userId:8,revision:2,totalCost:'96.00',pointsUsed:'4.00',pointsDiscount:'4.00',breakdownJson:{agentRewardSpend:snapshot},completedAt:at,deliveredAt:new Date('2026-02-01T00:00:00.000Z') };
const prep = { agentSubscriptionEnabled:false,agentSubscriptionsEnabled:true,agentLeaderboardEnabled:true,agentWithdrawalEnabled:true,pointsEnabled:false,transferEnabled:false,walletEnabled:false,agentSubscriptionFinancialStageApproved:true,agentSubscriptionSchemaVersion:1,agentRewardsEnabled:true,agentRewardFinancialStageApproved:true,agentRewardsSchemaVersion:1,agentRewardBusinessBridgeApproved:true };
function fixture(patch:Record<string,unknown>={}) {
  const dialect=new PgDialect(),queries:Array<{sql:string;params:unknown[]}>=[];
  let stored=structuredClone(source),returned=false,table='',reads=0;
  const chain:any={from:(t:any)=>{table=getTableName(t);return chain;},where:()=>chain,orderBy:()=>chain,for:async()=>{if(table!=='system_settings')throw Error('UNEXPECTED_TABLE');reads++;return [{value:reads===1?{...prep,...patch}:{enableReferral:true}}];}};
  const tx:any={select:()=>chain,execute:async(raw:Parameters<PgDialect['sqlToQuery']>[0])=>{
    const q=dialect.sqlToQuery(raw);queries.push(q);const s=q.sql,p=q.params;
    if(s.includes('to_regclass'))return {rows:[{marker:'marker',sources:'sources',ledger:'ledger',facts:'facts',invitations:'invitations',spends:'spends',returns:'returns',periods:'periods'}]};
    if(s.includes('SELECT version'))return {rows:[{version:1}]};
    if(s.includes('pg_advisory'))return {rows:[]};
    if(s.includes('SELECT dto,allocations FROM agent_reward_spend_allocations'))return {rows:[{dto:snapshot,allocations:[{sourceId:source.id,pointQty:4}]}]};
    if(s.includes('SELECT reference FROM agent_reward_spend_returns'))return {rows:returned?[{reference:snapshot.allocationReference}]:[]};
    if(s.includes('SELECT dto FROM agent_reward_sources'))return {rows:[{dto:stored}]};
    if(s.includes('UPDATE agent_reward_sources')){stored=JSON.parse(String(p[0]));return {rows:[]};}
    if(s.includes('INSERT INTO agent_reward_ledger'))return {rows:[]};
    if(s.includes('INSERT INTO agent_reward_spend_returns')){returned=true;return {rows:[]};}
    throw Error('UNMODELED_SYNTHETIC_SQL:'+s);
  }};
  return {tx,queries,stored:()=>stored};
}
beforeEach(()=>{seam.release.mockReset().mockResolvedValue({result:{...source,releasedAt:at.toISOString()}});seam.refund.mockReset().mockResolvedValue({result:source});seam.append.mockReset();});
describe('original bridge accepted maintenance with master OFF, fakeSQL not PG',()=>{
  it('NEW fails before schema reads while maintenance retains financial/schema readiness despite legacy sharing flag',async()=>{
    const f=fixture();expect(await agentRewardBusinessReady(f.tx)).toBe(false);expect(f.queries).toEqual([]);
    const m=fixture();expect(await agentRewardBusinessReady(m.tx,'MAINTENANCE')).toBe(true);expect(m.queries.some(q=>q.sql.includes('SELECT version'))).toBe(true);
  });
  it.each(['agentRewardsEnabled','agentRewardFinancialStageApproved','agentRewardBusinessBridgeApproved'])('maintenance never waives %s',async flag=>{
    const f=fixture({[flag]:false});expect(await agentRewardBusinessReady(f.tx,'MAINTENANCE')).toBe(false);expect(f.queries).toEqual([]);
  });
  it('original captured delivery and refund still invoke original evidence/service checks with master OFF',async()=>{
    const d=fixture();expect((await captureShipmentAgentRewardDelivery(d.tx,row,{completionEventId:22,actorId:99,at})).state).toBe('RELEASED');expect(seam.release).toHaveBeenCalledTimes(1);expect(seam.append).toHaveBeenCalledWith(d.tx,expect.objectContaining({kind:'DELIVERED',occurredAt:row.deliveredAt.toISOString()}));
    const f=fixture();expect((await captureShipmentAgentRewardRefund(f.tx,row,{eventId:'original-refund',evidenceReference:'CONFIRMED:payment_refund:9',originalReceipt:'CONFIRMED',occurredAt:at,cumulativeRefundedMainShippingMoneyCents:100000,actorId:99,returnSpend:false})).state).toBe('REFUND_CAPTURED');expect(seam.refund).toHaveBeenCalledTimes(1);
  });
  it('refund original confirmed receipt guard remains mandatory even while master OFF',async()=>{
    const f=fixture();await expect(captureShipmentAgentRewardRefund(f.tx,row,{eventId:'bad',evidenceReference:'client-not-proof',originalReceipt:'CONFIRMED',occurredAt:at,cumulativeRefundedMainShippingMoneyCents:1,actorId:99,returnSpend:false})).rejects.toThrow('CONFIRMED_EVIDENCE');expect(seam.refund).not.toHaveBeenCalled();
  });
  it('exact original source RETURN absorbs recovery before restored availability and never writes legacy wallet',async()=>{
    const f=fixture();expect(pointsHash(snapshot)).toBe(pointsHash(structuredClone(snapshot)));
    expect(await returnShipmentAgentRewardSpend(f.tx,row,'CONFIRMED:cancel:11')).toBe(true);
    expect(f.stored()).toMatchObject({id:'original-source',eligibility:'CONSUME_ONLY',consumedPointQty:0,recoveryDuePointQty:0,availablePointQty:0});
    const writes=f.queries.filter(q=>/INSERT|UPDATE/.test(q.sql));expect(writes.some(q=>/wallet|users/.test(q.sql))).toBe(false);expect(writes.filter(q=>q.sql.includes('agent_reward_spend_returns'))).toHaveLength(1);
  });
  it('accepted spend return is still blocked if independent reward financial readiness is removed',async()=>{
    const f=fixture({agentRewardFinancialStageApproved:false});await expect(returnShipmentAgentRewardSpend(f.tx,row,'CONFIRMED:cancel:11')).rejects.toThrow('STAGE_NOT_READY');expect(f.queries.some(q=>/INSERT|UPDATE/.test(q.sql))).toBe(false);
  });
});

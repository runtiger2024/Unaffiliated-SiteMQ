import { describe,it,expect,vi } from 'vitest';
import { getTableName } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { Payment,Shipment } from '../drizzle/schema';
import { defaultRewardConfig } from '../shared/agentRewards';
const m=vi.hoisted(()=>({fail:()=>{throw Error('UNMOCKED_DB_FORBIDDEN');}}));
vi.mock('./db',()=>({getDb:m.fail,withTransaction:m.fail}));
vi.mock('pg',()=>({Pool:m.fail}));
import {captureShipmentAgentRewardPayment,makeShipmentRewardSplit,type RewardBusinessTx} from './services/agentRewardBusinessBridge';
import {proofPayloadHash} from './services/paymentProofHistory';
const at=new Date('2026-11-25T00:00:00.000Z');
const dialect=new PgDialect();
async function attempt(patch:Record<string,unknown>={}, actorId:number|null=null, schema=true){
 const row={id:1,userId:11,revision:3,totalCost:1100,pointsUsed:'0',pointsDiscount:'0',paymentSurcharge:'0',breakdownJson:{agentRewardFinancialSplit:makeShipmentRewardSplit({mainBeforeDiscount:1000,excludedBeforeDiscount:100,additionalServicesCost:0,discountRate:1,totalCost:1100})}} as Shipment;
 const p={id:1,userId:11,relatedType:'shipment',relatedId:1,status:'paid',paymentDate:at,amount:'1100.00',refundAmount:null,paymentGateway:'ecpay',ecpayTradeNo:'SYNTH-TRADE'} as Payment;
 const proof={id:1,shipmentId:1,eventType:'APPROVED',actorUserId:null,operationKey:'service:provider_paid:1',createdAt:at,requestHash:proofPayloadHash({type:'APPROVED',paymentId:1,evidence:{kind:'verified_provider',providerTradeNo:'SYNTH-TRADE',amount:'1100.00'}}),...patch};
 const tx={select(){let table='',where:unknown;const chain={from(t:Parameters<typeof getTableName>[0]){table=getTableName(t);return chain;},where(v:unknown){where=v;return chain;},orderBy(){return chain;},for(){return chain;},then(resolve:(v:unknown)=>unknown){let result:unknown[]=[];if(table==='system_settings'){const q=dialect.sqlToQuery(where as Parameters<typeof dialect.sqlToQuery>[0]);const key=q.params[0];result=key==='feature_config'?[{value:{agentSubscriptionEnabled:true,agentSubscriptionFinancialStageApproved:true,agentSubscriptionSchemaVersion:1,agentRewardsEnabled:true,agentRewardFinancialStageApproved:true,agentRewardsSchemaVersion:1,agentRewardBusinessBridgeApproved:true}}]:key==='member_config'?[{value:{enableReferral:false}}]:[{value:{...defaultRewardConfig(),policyStartsAt:'2026-01-01T00:00:00.000Z',observationMs:0}}];}else if(table==='payments')result=[p];else if(table==='payment_proof_events')result=[proof];else if(table==='users')result=[{referrerId:null}];else throw Error('UNSUPPORTED_SYNTHETIC_TABLE');return Promise.resolve(result).then(resolve);}};return chain;},async execute(v:Parameters<typeof dialect.sqlToQuery>[0]){const q=dialect.sqlToQuery(v);return {rows:q.sql.includes('SELECT version')?[{version:1}]:q.sql.includes('system_receipts')?[{system_receipts:schema?'agent_reward_system_receipts':null}]:[{marker:'ready',sources:'ready',ledger:'ready',facts:'ready',invitations:'ready',spends:'ready',returns:'ready',periods:'ready'}]};}} as unknown as RewardBusinessTx;
 return captureShipmentAgentRewardPayment(tx,row,{paymentId:1,proofEventId:1,occurredAt:at,actorId,originalReceipt:'CONFIRMED'});
}
describe('01 real bridge validates provider SYSTEM receipt (fake SQL evidence scope, NOT PG)',()=>{
 it('matching null actor trusted provider proof passes evidence and no direct inviter stays no source',async()=>{expect(await attempt()).toEqual({state:'NO_DIRECT_INVITATION'});});
 it.each([{actorUserId:99},{operationKey:'member_supplied_operation'},{requestHash:'a'.repeat(64)},{createdAt:new Date(0)},{eventType:'SUBMITTED'}])('tampered %j cannot masquerade as system evidence',async patch=>{await expect(attempt(patch)).rejects.toThrow();});
 it('missing SYSTEM receipt schema fails closed in ON',async()=>{await expect(attempt({},null,false)).rejects.toThrow('SYSTEM_RECEIPT_SCHEMA_REQUIRED');});
 it('nonpositive human actor not substituted',async()=>{await expect(attempt({actorUserId:0},0)).rejects.toThrow('APPROVED_ACTOR_REQUIRED');});
});

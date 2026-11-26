import { sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { TRPCError } from '@trpc/server';
import * as D from '../../shared/inviteCampaign';
export const emptyCampaignState = ():D.CampaignState => ({configs:[],orders:[],relations:[],codes:[],claims:[],ledger:[],receipts:[],batches:[],bankRefs:[],consumptions:[]});
export interface CampaignTransaction { state:D.CampaignState; stage:D.CampaignStage; sqlExecutor?:CampaignSqlExecutor; authenticate(a:D.CampaignActor):Promise<void>; skuExists(id:number):Promise<boolean>; fact(eventId:string):Promise<D.CampaignFact>; authorizeConsumption(orderKey:string,ownerId:number,moneyCents:number):Promise<void> }
export interface CampaignStore { transaction<T>(work:(tx:CampaignTransaction)=>Promise<T>):Promise<T> }
export interface CampaignSqlExecutor { execute(q:ReturnType<typeof sql>):Promise<{rows:Record<string,unknown>[]}> }
const decode = <T,>(v:unknown):T => (typeof v==='string'?JSON.parse(v):v) as T;
function fail():never { throw new TRPCError({code:'SERVICE_UNAVAILABLE',message:'活動資料或commit未確認；查詢原操作收據，不自動重送'}); }
const canonical = (x:unknown):string => JSON.stringify(x);
/** One namespace lock shared by campaign checkout, claims and receipt commits. Existing caller
 * transaction may use this adapter; never launch a nested transaction in mall checkout. */
export async function campaignTransactionOnSql(dbtx:CampaignSqlExecutor, work:(tx:CampaignTransaction)=>Promise<unknown>):Promise<unknown> {
  const q=async(s:ReturnType<typeof sql>)=>(await dbtx.execute(s)).rows;
  await q(sql`SELECT pg_advisory_xact_lock(170725, 4)`);
  const [u]=await q(sql`SELECT value FROM system_settings WHERE "settingKey" = 'feature_config' FOR SHARE`);
  const f=decode<Record<string,unknown>>(u?.value)??{};
  if(f.inviteCampaignSchemaVersion!==1){return work({state:emptyCampaignState(),stage:{enabled:false,commerceIntegrated:false,financialApproved:false,schemaVersion:0},authenticate:async a=>{const [r]=await q(sql`SELECT id,role,"isActive" FROM users WHERE id=${a.id} FOR SHARE`);if(!r||r.isActive!==true||(a.role==='ADMIN'&&r.role!=='admin'))throw new TRPCError({code:'FORBIDDEN',message:'帳號或管理權限已變更'});},skuExists:async()=>false,fact:async()=>{fail();},authorizeConsumption:async()=>{fail();}});}
  const [marker]=await q(sql`SELECT to_regclass('invite_campaign_state') AS state, to_regclass('invite_campaign_facts') AS facts`);
  if (!marker?.state || !marker?.facts) fail();
  const [row]=await q(sql`SELECT revision, dto FROM invite_campaign_state WHERE id = 1 FOR UPDATE`);
  if(!row) fail();
  const state=decode<D.CampaignState>(row.dto), before=structuredClone(state);
  const tx:CampaignTransaction={state,sqlExecutor:dbtx,stage:{enabled:f.inviteCampaignEnabled===true,commerceIntegrated:f.inviteCampaignCommerceIntegrated===true,financialApproved:f.inviteCampaignFinancialStageApproved===true,schemaVersion:f.inviteCampaignSchemaVersion===1?1:0},
    authenticate:async a=>{const [r]=await q(sql`SELECT id, role, "isActive" FROM users WHERE id = ${a.id} FOR SHARE`);if(!r||r.isActive!==true||(a.role==='ADMIN'&&r.role!=='admin'))throw new TRPCError({code:'FORBIDDEN',message:'帳號或管理權限已變更'});},
    skuExists:async id=>{const [r]=await q(sql`SELECT s.id FROM mall_skus s JOIN mall_products p ON p.id = s."productId" WHERE s.id = ${id} AND s."isActive" = true AND p."isActive" = true FOR SHARE OF s,p`);return !!r;},
    fact:async id=>{const [r]=await q(sql`SELECT dto FROM invite_campaign_facts WHERE event_id = ${id}`);if(!r)throw new TRPCError({code:'PRECONDITION_FAILED',message:'缺可信核款或海外出庫證據'});return decode<D.CampaignFact>(r.dto);},
    authorizeConsumption:async(order,owner,cents)=>{const [r]=await q(sql`SELECT order_key FROM invite_campaign_credit_authorizations WHERE order_key = ${order} AND owner_id = ${owner} AND money_cents = ${cents} FOR UPDATE`);if(!r)throw new TRPCError({code:'PRECONDITION_FAILED',message:'缺原商城同交易購物金折抵授權'});},
  };
  const result=await work(tx);
  // Immutable entities and append-only receipts/ledger, even if a caller accidentally mutates history.
  for (const name of ['relations','codes','ledger','receipts','batches','bankRefs','consumptions'] as const) for(const old of before[name]) if(!state[name].some(n=>canonical(n)===canonical(old))) fail();
  for(const o of before.orders){const n=state.orders.find(v=>v.orderKey===o.orderKey);if(!n||(o.outboundEventId&&[n.outboundAt,n.outboundEvidenceReference].join('|')!==[o.outboundAt,o.outboundEvidenceReference].join('|'))||(o.canceledAt&&n.canceledAt!==o.canceledAt))fail();}
  for(const c of before.claims){const n=state.claims.find(v=>v.id===c.id);if(!n||canonical({...c,status:null,revision:null,batchId:null,bankReference:null,reason:null})!==canonical({...n,status:null,revision:null,batchId:null,bankReference:null,reason:null}))fail();}
  for(const o of before.orders){const n=state.orders.find(v=>v.orderKey===o.orderKey);if(!n||canonical({...o,paymentEventId:null,paidMoneyCents:null,paidAt:null,paymentEvidenceReference:null,outboundEventId:null,outboundEvidenceReference:null,outboundAt:null,canceledAt:null,anomalyReason:null,risk:null})!==canonical({...n,paymentEventId:null,paidMoneyCents:null,paidAt:null,paymentEvidenceReference:null,outboundEventId:null,outboundEvidenceReference:null,outboundAt:null,canceledAt:null,anomalyReason:null,risk:null})||(o.outboundEventId&&n.outboundEventId!==o.outboundEventId)||(o.paymentEventId&&(n.paymentEventId!==o.paymentEventId||n.paidAt!==o.paidAt||n.paidMoneyCents!==o.paidMoneyCents||n.paymentEvidenceReference!==o.paymentEvidenceReference)))fail();}
  for(const c of state.configs){D.campaignConfigSchema.parse(c);await q(sql`INSERT INTO invite_campaign_configs(id,revision,dto) VALUES (${c.id},${c.revision},${JSON.stringify(c)}::jsonb) ON CONFLICT(id) DO UPDATE SET revision=excluded.revision,dto=excluded.dto`);}
  for(const o of state.orders) await q(sql`INSERT INTO invite_campaign_orders(order_key,campaign_id,owner_id,sku_id,quantity,created_day,dto) VALUES (${o.orderKey},${o.campaignId},${o.ownerId},${o.skuId},1,${o.day}::date,${JSON.stringify(o)}::jsonb) ON CONFLICT(order_key) DO UPDATE SET dto=excluded.dto`);
  for(const r of state.relations.filter(v=>!before.relations.some(o=>o.inviteeId===v.inviteeId))) await q(sql`INSERT INTO invite_campaign_relations(invitee_id,inviter_id,campaign_id,dto) VALUES (${r.inviteeId},${r.inviterId},${r.campaignId},${JSON.stringify(r)}::jsonb)`);
  for(const c of state.codes.filter(v=>!before.codes.some(o=>o.code===v.code))) await q(sql`INSERT INTO invite_campaign_codes(code,owner_id,campaign_id,dto) VALUES (${c.code},${c.ownerId},${c.campaignId},${JSON.stringify(c)}::jsonb)`);
  for(const c of state.claims) await q(sql`INSERT INTO invite_campaign_claims(id,owner_id,claim_year,subject_key,campaign_id,revision,status,dto) VALUES (${c.id},${c.ownerId},${c.year},${c.identity.subjectKey},${c.campaignId},${c.revision},${c.status},${JSON.stringify(c)}::jsonb) ON CONFLICT(id) DO UPDATE SET revision=excluded.revision,status=excluded.status,dto=excluded.dto WHERE invite_campaign_claims.owner_id=excluded.owner_id AND invite_campaign_claims.claim_year=excluded.claim_year AND invite_campaign_claims.subject_key=excluded.subject_key`);
  for(const l of state.ledger.filter(v=>!before.ledger.some(o=>o.id===v.id))) await q(sql`INSERT INTO invite_campaign_ledger(id,campaign_id,owner_id,kind,reference,money_cents,occurred_at) VALUES (${l.id},${l.campaignId},${l.ownerId},${l.kind},${l.reference},${l.moneyCents},${l.at}::timestamptz)`);
  for(const r of state.receipts.filter(v=>!before.receipts.some(o=>o.actorId===v.actorId&&o.kind===v.kind&&o.key===v.key&&o.actorRole===v.actorRole))) await q(sql`INSERT INTO invite_campaign_receipts(actor_id,actor_role,kind,operation_key,request_hash,result) VALUES (${r.actorId},${r.actorRole},${r.kind},${r.key},${r.hash},${JSON.stringify(r.result)}::jsonb)`);
  for(const b of state.batches.filter(v=>!before.batches.some(o=>o.id===v.id))) await q(sql`INSERT INTO invite_campaign_batches(id,dto) VALUES (${b.id},${JSON.stringify(b)}::jsonb)`);
  for(const b of state.bankRefs.filter(v=>!before.bankRefs.some(o=>o.reference===v.reference))) await q(sql`INSERT INTO invite_campaign_bank_refs(bank_reference,claim_id) VALUES (${b.reference},${b.claimId})`);
  for(const c of state.consumptions.filter(v=>!before.consumptions.some(o=>o.orderKey===v.orderKey)))await q(sql`INSERT INTO invite_campaign_consumptions(order_key,owner_id,money_cents) VALUES (${c.orderKey},${c.ownerId},${c.moneyCents})`);
  if(canonical(before)!==canonical(state)){const updated=await q(sql`UPDATE invite_campaign_state SET revision=revision+1,dto=${JSON.stringify(state)}::jsonb WHERE id=1 AND revision=${row.revision} RETURNING revision`);if(updated.length!==1)fail();}
  return result;
}
export function createPostgresCampaignStore(getDatabase:()=>Promise<NodePgDatabase<any>|null>):CampaignStore {return {async transaction<T>(work:(tx:CampaignTransaction)=>Promise<T>):Promise<T>{const db=await getDatabase();if(!db)fail();try{return await db.transaction(tx=>campaignTransactionOnSql(tx,work)) as T;}catch(e){if(e instanceof TRPCError)throw e;fail();}}};}
/** Synthetic-only test adapter: serialized concurrency and rollback, never default runtime. */
export function createMemoryCampaignStore(seed:Partial<D.CampaignState>={}, options:{stage?:D.CampaignStage;facts?:D.CampaignFact[];skuIds?:number[];failCommit?:boolean}={}) {
  let value:D.CampaignState={...emptyCampaignState(),...structuredClone(seed)}, tail=Promise.resolve();
  const stage=options.stage??{schemaVersion:1,enabled:true,commerceIntegrated:true,financialApproved:true};
  const store:CampaignStore={async transaction<T>(work:(tx:CampaignTransaction)=>Promise<T>){const previous=tail;let unlock!:()=>void;tail=new Promise(r=>unlock=r);await previous;const copy=structuredClone(value);try{const result=await work({state:copy,stage,authenticate:async()=>{},skuExists:async id=>options.skuIds?.includes(id)??true,fact:async id=>{const f=options.facts?.find(v=>v.eventId===id);if(!f)throw new TRPCError({code:'PRECONDITION_FAILED',message:'缺可信事件'});return f;},authorizeConsumption:async()=>{throw new TRPCError({code:'PRECONDITION_FAILED',message:'缺同交易折抵授權'});}});if(options.failCommit)fail();value=copy;return structuredClone(result);}finally{unlock();}}};
  return {...store,snapshot:()=>structuredClone(value)};
}

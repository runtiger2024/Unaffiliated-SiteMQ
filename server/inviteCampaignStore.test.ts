import { describe,it,expect } from 'vitest';
import { PgDialect } from 'drizzle-orm/pg-core';
import { createPostgresCampaignStore,campaignTransactionOnSql,emptyCampaignState,type CampaignSqlExecutor } from './services/inviteCampaignStore';
import { createInviteCampaignService,resolveCampaignHistoricProof,appendCampaignFact } from './services/inviteCampaign';
import { defaultCampaignConfig } from '../shared/inviteCampaign';
const dialect=new PgDialect();
function harness(failCommit=false){let dto=emptyCampaignState(),revision=0;const statements:Array<{sql:string;params:unknown[]}>=[];const execute:CampaignSqlExecutor['execute']=async q=>{const s=dialect.sqlToQuery(q);statements.push(s);if(s.sql.includes('pg_advisory_xact_lock'))return {rows:[]};if(s.sql.includes('FROM system_settings'))return {rows:[{value:{inviteCampaignSchemaVersion:1,inviteCampaignEnabled:false,inviteCampaignCommerceIntegrated:false,inviteCampaignFinancialStageApproved:false}}]};if(s.sql.includes('to_regclass'))return {rows:[{state:'invite_campaign_state',facts:'invite_campaign_facts'}]};if(s.sql.includes('SELECT revision, dto'))return {rows:[{revision,dto:structuredClone(dto)}]};if(s.sql.includes('FROM users'))return {rows:[{id:99,role:'admin',isActive:true}]};if(s.sql.includes('FROM mall_skus'))return {rows:[{id:10}]};if(s.sql.startsWith('UPDATE invite_campaign_state')){dto=JSON.parse(String(s.params[0]));revision++;return {rows:[{revision}]};}return {rows:[]};};const database={transaction:async(fn:(tx:CampaignSqlExecutor)=>Promise<unknown>)=>{const original=structuredClone(dto),oldRev=revision;try{const r=await fn({execute});if(failCommit)throw new Error('commit disconnected');return r;}catch(e){dto=original;revision=oldRev;throw e;}}};return {database,statements,snapshot:()=>structuredClone(dto)};}
describe('campaign persistence adapter fakeSQL (not real PG)',()=>{
 it('takes shared namespace lock then row lock and preserves config+receipt in one TX',async()=>{const h=harness();const s=createInviteCampaignService(createPostgresCampaignStore(async()=>h.database as any));const r=await s.adminSaveConfig({id:99,role:'ADMIN'},{operationKey:'config-sql-001',expectedRevision:0,config:defaultCampaignConfig('c1',[10])});expect(r.state).toBe('CONFIRMED');expect(h.statements[0].sql).toContain('pg_advisory_xact_lock(170725, 4)');expect(h.statements.find(q=>q.sql.includes('SELECT revision, dto'))?.sql).toContain('FOR UPDATE');expect(h.statements.some(q=>q.sql.includes('INSERT INTO invite_campaign_configs'))).toBe(true);expect(h.statements.some(q=>q.sql.includes('INSERT INTO invite_campaign_receipts'))).toBe(true);expect(h.snapshot().configs).toHaveLength(1);});
 it('no confirmed response on commit failure and state rolls back',async()=>{const h=harness(true);const s=createInviteCampaignService(createPostgresCampaignStore(async()=>h.database as any));await expect(s.adminSaveConfig({id:99,role:'ADMIN'},{operationKey:'config-sql-001',expectedRevision:0,config:defaultCampaignConfig('c1',[10])})).rejects.toThrow('commit');expect(h.snapshot().configs).toHaveLength(0);});
 it('no database fail closed, not fake empty success',async()=>{const s=createInviteCampaignService(createPostgresCampaignStore(async()=>null));await expect(s.getCatalog({id:1,role:'MEMBER'})).rejects.toThrow('commit');});
 it('original same-TX adapter has no nested transaction and rollback guard protects immutable ledger',async()=>{
  const statements:string[]=[];
  const ledger={id:'L1',ownerId:1,campaignId:'c1',kind:'RESERVE' as const,reference:'o1',moneyCents:19500,at:'2026-11-25T10:00:00.000Z'};
  const q:CampaignSqlExecutor={execute:async s=>{const text=dialect.sqlToQuery(s).sql;statements.push(text);
   if(text.includes('pg_advisory_xact_lock'))return {rows:[]};
   // The persisted immutable ledger guard requires an explicitly installed schema.
   // Business flags remain OFF; no flag is enabled just to reach this storage guard.
   if(text.includes('system_settings'))return {rows:[{value:{inviteCampaignSchemaVersion:1,inviteCampaignEnabled:false,inviteCampaignCommerceIntegrated:false,inviteCampaignFinancialStageApproved:false}}]};
   if(text.includes('to_regclass'))return {rows:[{state:'s',facts:'f'}]};
   if(text.includes('SELECT revision, dto'))return {rows:[{revision:0,dto:{...emptyCampaignState(),ledger:[ledger]}}]};
   throw new Error('UNSUPPORTED_CAMPAIGN_SQL:'+text);
  }};
  await campaignTransactionOnSql(q,async tx=>{expect(tx.state.ledger).toEqual([ledger]);expect(tx.stage.enabled).toBe(false);});
  expect(statements.filter(s=>s.includes('SELECT revision, dto'))).toHaveLength(1);
  expect(statements.some(s=>/^(INSERT|UPDATE|DELETE)/.test(s))).toBe(false);
  await expect(campaignTransactionOnSql(q,async tx=>{tx.state.ledger=[];})).rejects.toThrow('commit');
  expect(statements.some(s=>/^(INSERT|UPDATE|DELETE)/.test(s))).toBe(false);
 });
 it('missing schema flag stays OFF and never probes or writes campaign tables',async()=>{
  const statements:string[]=[];
  await campaignTransactionOnSql({execute:async s=>{const text=dialect.sqlToQuery(s).sql;statements.push(text);if(text.includes('pg_advisory_xact_lock'))return {rows:[]};if(text.includes('system_settings'))return {rows:[{value:{inviteCampaignEnabled:false}}]};throw new Error('OFF_TOUCHED_NEW_TABLE:'+text);}},async tx=>{
   expect(tx.stage).toEqual({enabled:false,commerceIntegrated:false,financialApproved:false,schemaVersion:0});expect(tx.state).toEqual(emptyCampaignState());
   await expect(tx.fact('untrusted')).rejects.toThrow('commit');await expect(tx.authorizeConsumption('MALL-1',1,100)).rejects.toThrow('commit');
  });
  expect(statements).toHaveLength(2);expect(statements.some(s=>s.includes('to_regclass')||s.includes('invite_campaign_state'))).toBe(false);
 });
 it('historic proof queries actual BASE approved payments excludes canceled and before timestamp',async()=>{let captured='';const proof=await resolveCampaignHistoricProof({execute:async q=>{captured=dialect.sqlToQuery(q).sql;return {rows:[{count:2}]};}},1,'2026-11-25T10:00:00.000Z');expect(proof.priorPaidOrderCount).toBe(2);expect(captured).toContain('mall_orders');expect(captured).toContain("p.status='APPROVED'");expect(captured).toContain("p.purpose='BASE'");expect(captured).toContain("o.status <> 'CANCELLED'");});
 it('append trustworthy fact parameterized no secret reads or client money parsing',async()=>{const queries:Array<{sql:string;params:unknown[]}>=[];await appendCampaignFact({execute:async q=>{queries.push(dialect.sqlToQuery(q));return {rows:[{event_id:'evt-1'}]};}},{eventId:'evt-1',orderKey:'MALL-1',occurredAt:'2026-11-25T10:00:00.000Z',evidenceReference:'bank-confirmed-proof',kind:'PAID',paidMoneyCents:60000});expect(queries[0].sql).toContain('invite_campaign_facts');expect(queries[0].params).toContain('evt-1');expect(queries[0].sql).not.toContain('60000');});
});

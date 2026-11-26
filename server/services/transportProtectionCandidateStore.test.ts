import {describe,it,expect} from 'vitest';
import {PgDialect} from 'drizzle-orm/pg-core';
import type {NodePgDatabase} from 'drizzle-orm/node-postgres';
import {createPostgresProtectionCandidateStore,protectionCandidateTransaction} from './transportProtectionCandidateStore';
import {createProtectionCandidateService} from './transportProtectionCandidate';
import {emptyProtectionCandidateState} from '../../shared/transportProtectionCandidate';
const admin={id:1,role:'ADMIN' as const},edit={rateVersion:'r1',rateBps:200,minimumFeeCents:0,maximumFeeCents:10000,maximumLossCents:100000,termsVersion:'t1',termsText:'僅主運費不含商品價值，未有書面批准不收費不補償。'};
function fake(mode:'ready'|'missing'|'commit'|'cas'|'inactive'='ready') {
  const dialect=new PgDialect(),statements:{sql:string;params:unknown[]}[]=[];let dto=emptyProtectionCandidateState(),revision=0,committed=false;
  const db={transaction:async(fn:any)=>{let local=structuredClone(dto),localRev=revision;const result=await fn({execute:async(q:any)=>{const query=dialect.sqlToQuery(q);statements.push(query);const s=query.sql,p=query.params;
    if(s.includes('pg_advisory_xact_lock'))return{rows:[]};
    if(s.includes('to_regclass'))return{rows:[{state:mode==='missing'?null:'transport_protection_candidate_state'}]};
    if(s.includes('SELECT id, role'))return{rows:[{id:1,role:'admin',isActive:mode!=='inactive'}]};
    if(s.includes('SELECT revision, dto'))return{rows:[{revision:localRev,dto:local}]};
    if(s.includes('UPDATE transport_protection_candidate_state')){if(mode==='cas')return{rows:[]};local=JSON.parse(String(p[0]));localRev++;return{rows:[{revision:localRev}]};}
    throw new Error(`unexpected fake SQL ${s}`);
  }});if(mode==='commit')throw new Error('synthetic commit unknown');dto=local;revision=localRev;committed=true;return result;}} as unknown as NodePgDatabase<any>;
  return{db,statements,get dto(){return dto;},get committed(){return committed;}};
}
describe('07 candidate SQL adapter fakeSQL only, NOT real PG',()=>{
  it('null DB reports unavailable not fake saved config',async()=>{const s=createProtectionCandidateService(createPostgresProtectionCandidateStore(async()=>null));await expect(s.getPolicy(admin)).rejects.toThrow('未配置');});
  it('missing schema stops before candidate table read/write',async()=>{const f=fake('missing'),s=createProtectionCandidateService(createPostgresProtectionCandidateStore(async()=>f.db));await expect(s.getPolicy(admin)).rejects.toThrow('未配置');expect(f.statements.some(q=>q.sql.includes('SELECT revision, dto'))).toBe(false);});
  it('same TX parameterized policy receipt/CAS after advisory lock, no settings writes',async()=>{const f=fake(),s=createProtectionCandidateService(createPostgresProtectionCandidateStore(async()=>f.db));const r=await s.adminSavePolicy(admin,{operationKey:'synthetic-policy-operation-1',expectedRevision:0,edit});expect(r.state).toBe('CONFIRMED');expect(f.committed).toBe(true);expect(f.dto.policies).toHaveLength(1);expect(f.dto.receipts).toHaveLength(1);expect(f.statements[0].sql).toContain('pg_advisory_xact_lock(181025, 107)');expect(f.statements.every(q=>!q.sql.includes('synthetic-policy-operation-1'))).toBe(true);expect(f.statements.some(q=>/INSERT INTO system_settings|UPDATE system_settings/.test(q.sql))).toBe(false);});
  it.each(['cas','commit'] as const)('%s failure never confirms or commits partial history',async mode=>{const f=fake(mode),s=createProtectionCandidateService(createPostgresProtectionCandidateStore(async()=>f.db));await expect(s.adminSavePolicy(admin,{operationKey:'synthetic-policy-operation-1',expectedRevision:0,edit})).rejects.toThrow();expect(f.committed).toBe(false);expect(f.dto.policies).toHaveLength(0);});
  it('persisted role/active flag checked inside store',async()=>{const f=fake('inactive'),s=createProtectionCandidateService(createPostgresProtectionCandidateStore(async()=>f.db));await expect(s.getPolicy(admin)).rejects.toThrow('權限已變更');});
  it('join existing transaction never calls getDb/new transaction',async()=>{const dialect=new PgDialect(),queries:string[]=[];const tx=await protectionCandidateTransaction({execute:async(q:any)=>{const s=dialect.sqlToQuery(q).sql;queries.push(s);return{rows:s.includes('to_regclass')?[{state:'present'}]:s.includes('SELECT revision')?[{revision:0,dto:emptyProtectionCandidateState()}]:[]} as any;} } as unknown as Pick<NodePgDatabase<any>,'execute'>);await tx.readState();expect(queries).toHaveLength(3);expect(queries[2]).toContain('FOR UPDATE');});
});

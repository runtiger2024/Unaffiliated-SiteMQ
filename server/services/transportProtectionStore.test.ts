import { describe,it,expect } from 'vitest';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { createPostgresProtectionDraftStore } from './transportProtectionStore';
import { createProtectionDraftService } from './transportProtectionDraft';
const admin={id:1,role:'ADMIN' as const};
const edit={status:'DRAFT',rateVersion:'r2',rateBps:null,minimumFeeCents:null,maximumFeeCents:null,maximumLossCents:null,termsVersion:'t2',termsStatus:'DRAFT',termsText:'合成條款仍未開放，不承保不收費。'};
function fake(mode:'undeclared'|'missing'|'ready'='ready', failure:'none'|'return'|'commit'='none') {
  const dialect=new PgDialect(), statements:{sql:string;params:unknown[]}[]=[];let committed=false;let saved=new Map<string,unknown>();
  const db={transaction:async<T>(fn:(tx:any)=>Promise<T>)=>{const data=new Map(saved);const result=await fn({execute:async(q:any)=>{
    const query=dialect.sqlToQuery(q);statements.push(query);const s=query.sql,p=query.params;let rows:Record<string,unknown>[]=[];
    if(s.includes('pg_advisory_xact_lock')) return {rows};
    if(s.includes('SELECT id, role'))return{rows:[{id:1,role:'admin',isActive:true}]};
    if(s.includes('SELECT value FROM system_settings'))return{rows:[{value:mode==='undeclared'?{}:{transportProtectionDraftSchemaVersion:1}}]};
    if(s.includes('to_regclass'))return{rows:[Object.fromEntries(['marker','configs','terms','rates','previews','cases','events','receipts'].map(k=>[k,mode==='missing'?null:k]))]};
    if(s.includes('SELECT version'))return{rows:[{version:1}]};
    if(s.includes('SELECT request_hash'))return{rows:data.has(`receipt:${p[0]}:${p[1]}:${p[2]}:${p[3]}`)?[data.get(`receipt:${p[0]}:${p[1]}:${p[2]}:${p[3]}`) as any]:[]};
    if(s.includes('SELECT dto FROM transport_protection_draft_configs'))return{rows:data.has('config')?[{dto:data.get('config')}]:[]};
    for(const type of ['terms','rates']) {
      if(s.includes(`INSERT INTO transport_protection_draft_${type}`)){data.set(`${type}:${p[0]}`,JSON.parse(String(p[1])));return{rows:[]};}
      if(s.includes(`SELECT dto FROM transport_protection_draft_${type}`))return{rows:[{dto:data.get(`${type}:${p[0]}`)}]};
    }
    if(s.includes('INSERT INTO transport_protection_draft_configs')){const dto=JSON.parse(String(p[1]));data.set('config',dto);return{rows:failure==='return'?[]:[{dto}]};}
    if(s.includes('INSERT INTO transport_protection_draft_receipts')){const dto=JSON.parse(String(p[5]));data.set(`receipt:${p[0]}:${p[1]}:${p[2]}:${p[3]}`,{request_hash:p[4],dto});return{rows:[{dto}]};}
    throw new Error(`Unexpected fakeSQL ${s}`);
  }});if(failure==='commit')throw new Error('synthetic commit lost');saved=data;committed=true;return result;}} as unknown as NodePgDatabase<any>;
  return{db,statements,committed:()=>committed,saved:()=>saved};
}
describe('Postgres protection store uses fakeSQL only, not real PG',()=>{
  it('null DB returns unavailable terms and UNKNOWN receipt, refuses save',async()=>{const s=createProtectionDraftService(createPostgresProtectionDraftStore(async()=>null));expect((await s.getTermsPreview(admin)).state).toBe('UNAVAILABLE');expect((await s.getOperationReceipt(admin,{kind:'CONFIG',operationKey:'synthetic-config-0001'})).state).toBe('UNKNOWN');await expect(s.adminSaveConfig(admin,{operationKey:'synthetic-config-0001',expectedRevision:0,edit})).rejects.toThrow('無法確認');});
  it.each(['undeclared','missing'] as const)('stage %s never queries absent draft tables',async mode=>{const f=fake(mode),s=createProtectionDraftService(createPostgresProtectionDraftStore(async()=>f.db));expect((await s.getTermsPreview(admin)).state).toBe('UNAVAILABLE');expect(f.statements.some(q=>/FROM transport_protection_draft_/.test(q.sql))).toBe(false);if(mode==='undeclared')expect(f.statements.some(q=>q.sql.includes('to_regclass'))).toBe(false);});
  it('writes config versions and receipt in one committed TX, all inputs parameterized',async()=>{const f=fake(),s=createProtectionDraftService(createPostgresProtectionDraftStore(async()=>f.db));const r=await s.adminSaveConfig(admin,{operationKey:'synthetic-config-0001',expectedRevision:0,edit});expect(r.state).toBe('CONFIRMED');expect(f.committed()).toBe(true);expect(f.statements.some(q=>q.sql.includes('INSERT INTO transport_protection_draft_receipts'))).toBe(true);expect(f.statements.every(q=>!q.sql.includes('synthetic-config-0001'))).toBe(true);expect(f.statements.some(q=>/INSERT INTO system_settings|UPDATE system_settings/.test(q.sql))).toBe(false);expect(f.statements[0].sql).toContain('pg_advisory_xact_lock(181025, 7)');});
  it.each(['return','commit'] as const)('%s failure never returns confirmed or persists receipt',async failure=>{const f=fake('ready',failure),s=createProtectionDraftService(createPostgresProtectionDraftStore(async()=>f.db));await expect(s.adminSaveConfig(admin,{operationKey:'synthetic-config-0001',expectedRevision:0,edit})).rejects.toThrow('無法確認');expect(f.committed()).toBe(false);expect(f.saved().size).toBe(0);});
});

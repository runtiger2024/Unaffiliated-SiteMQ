// Original 29 contracts retained from pinned old test; original test is NOT executed.
import { beforeAll, beforeEach, afterEach, afterAll, describe, expect, it } from 'vitest';
import { Client } from 'pg';
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
// @ts-ignore external prepared fixture-only helper
import { reorderUsersFixture, FORMAL_SIX, ORIGINAL_SIX } from '/home/ubuntu/reports/v414/rebuild-20261120/a-runner/retry-preparation/local-fixture.mjs';
// @ts-ignore external pure preflight only; never call retry main/apply
import { prepareRetry, verifyRetrySources, verifyPinnedFiles, validateFreshAuthorization, AUTHORIZATION_PATH, BEFORE_SHA256, PINS_SHA256, RETRY_ACTION } from '/home/ubuntu/reports/v414/rebuild-20261120/a-runner/retry-preparation/apply-retry-once.mjs';
// Reports-only portable .mjs, no application/provider imports.
// @ts-ignore external prepared runner
import { applyCore, snapshot, canonicalMetadata, rowDigests, safeError, expectedExpandedCheck, exactStatements } from '/home/ubuntu/reports/v414/rebuild-20261120/a-runner/core.mjs';
// @ts-ignore external prepared runner
import { injectedAttempt, reserveAttempt, validateTarget, main } from '/home/ubuntu/reports/v414/rebuild-20261120/a-runner/apply-once.mjs';
const BASE='/home/ubuntu/reports/v414/rebuild-20261120';
const OLDROOT=resolve(BASE,'a-runner');
const ROOT=resolve(OLDROOT,'retry-preparation');
const SCHEMA='v414_a_runner_retry_qa';
const LOCAL='postgresql://v414_qa@127.0.0.1:55414/v414_rebuild';
const sql=readFileSync(resolve(BASE,'schema-generation/after/0001_violet_menace.sql'),'utf8');
const expectedSql=readFileSync(resolve(OLDROOT,'authorized.sql'),'utf8');
const originalFixtureDDL=readFileSync(resolve(BASE,'schema-generation/before/0000_normal_mac_gargan.sql'),'utf8');
const baseline=reorderUsersFixture(originalFixtureDDL);
const baselineBytes=readFileSync(resolve(ROOT,'expected-baseline-formal-before-public.json'));
const hash=(bytes:Buffer|string)=>createHash('sha256').update(bytes).digest('hex');
const immutablePins:Record<string,string>=JSON.parse(readFileSync(resolve(ROOT,'immutable-originals-before.sha256.json'),'utf8'));
let publicCatalogBefore:string;
const metadata=JSON.parse(readFileSync(resolve(BASE,'A_SCHEMA_METADATA.json'),'utf8'));
const target=JSON.parse(readFileSync(resolve(BASE,'A_CONNECTION_TARGET_METADATA.json'),'utf8'));
let client:Client, expectedBaseline:any, initial:any, initialRows:any, testsRoot:string, n=0;
function localClient(){
  if(process.env.NODE_ENV!=='test' || process.env.V414_LOCAL_PG_TEST!=='1' || process.env.V414_TEST_DATABASE_URL!==LOCAL) throw new Error('EXACT_SAFE_LOCAL_PG_REQUIRED');
  return new Client({connectionString:LOCAL,ssl:false,options:`-c search_path=${SCHEMA},pg_catalog`});
}
function options(pgClient:any=client){return {pgClient,schema:SCHEMA,database:'v414_rebuild',user:'v414_qa',version:'17.9',sql,expectedSql,originalCheck:metadata.originalCheckDefinition,expectedIndex:metadata.uniqueIndexDefinition.replace('public.',`${SCHEMA}.`),expectedBaseline};}
function root(){const p=resolve(testsRoot,`case-${++n}`);mkdirSync(p);return p;}
function recordClient(onQuery?:(q:string)=>Promise<any>){
  const queries:string[]=[];
  const pgClient={query:async(q:string,p?:any[])=>{queries.push(q);if(onQuery){const r=await onQuery(q);if(r!==undefined)return r;}return client.query(q,p);}};
  return {queries,pgClient};
}
function phaseList(path:string){return readFileSync(resolve(path,'attempt-one','phase.jsonl'),'utf8').trim().split('\n').map(x=>JSON.parse(x));}
async function fixture(ddl:string=baseline){
  await client.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA}`);
  const parts=ddl.replaceAll('"public".',`"${SCHEMA}".`).split('--> statement-breakpoint').map(s=>s.trim()).filter(Boolean);
  const rank=(s:string)=>s.startsWith('CREATE TYPE')?0:s.startsWith('CREATE TABLE')?1:s.startsWith('CREATE UNIQUE INDEX')||s.startsWith('CREATE INDEX')?2:3;
  for(const {s} of parts.map((s,i)=>({s,i})).sort((a,b)=>rank(a.s)-rank(b.s)||a.i-b.i))await client.query(s);
  await client.query(`INSERT INTO users(id,"openId",email,"emailVerified","passwordHash",role,permissions,"notificationPrefs") VALUES(1,'synthetic_runner_1','identity1@example.test',false,'synthetic_noncredential','user','["read"]','{"email":true}'),(2,'synthetic_runner_2','identity2@example.test',true,'synthetic_noncredential2','admin','["synthetic_admin"]','{"line":false}')`);
  for(const [i,kind]of Array.from(['package_create','package_batch_create','package_update'].entries()))await client.query(`INSERT INTO operation_receipts(actor_id,operation_kind,operation_key,request_hash,resource_ids) VALUES(1,$1,$2,$3,$4::jsonb)`,[kind,`runner_history_${i}`,'a'.repeat(64),'[7,8]']);
}
// Intentionally not runIf/skip: wrong/missing safe-run opt-in is a hard failure.
describe('V414 A retry preparation ONLY; unchanged original core actual PG17.9',()=>{
  beforeAll(async()=>{
    client=localClient();await client.connect();
    const info=(await client.query(`SELECT current_database() AS db,current_user AS username,current_setting('server_version_num') AS version,host(inet_server_addr()) AS host,inet_server_port() AS port`)).rows[0];
    expect(info).toEqual({db:'v414_rebuild',username:'v414_qa',version:'170009',host:'127.0.0.1',port:55414});
    await fixture();expectedBaseline=JSON.parse(baselineBytes.toString('utf8'));
    expect(hash(baselineBytes)).toBe(BEFORE_SHA256);
    expect(readFileSync(resolve(OLDROOT,'attempt-A-20261120T125135Z/before-metadata.json'))).toEqual(baselineBytes);
    expect(canonicalMetadata(await snapshot(client,SCHEMA),SCHEMA)).toEqual(expectedBaseline);
    publicCatalogBefore=JSON.stringify((await client.query(`SELECT c.relname,c.relkind FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' ORDER BY c.relname,c.relkind`)).rows);
    expect(expectedBaseline.constraints.find((c:any)=>c.name==='v402_operation_receipt_check').definition).toBe(metadata.originalCheckDefinition);
    expect(expectedBaseline.indexes.find((i:any)=>i.name==='v402_operation_actor_kind_key_unique').definition).toBe(metadata.uniqueIndexDefinition);
    // Prepared offline baseline metadata only, contains no user row values.
    writeFileSync(resolve(ROOT,'local-rebuilt-baseline-public.json'),JSON.stringify(canonicalMetadata(await snapshot(client,SCHEMA),SCHEMA),null,2)+'\n');
    writeFileSync(resolve(ROOT,'local-only-full-fixture-formal-order.sql'),baseline);
    writeFileSync(resolve(ROOT,'validation-safety-receipt.json'),JSON.stringify({formalOperations:0,retryMainInvocations:0,authorizationFileCreated:false,original29Executed:false,original29ContractsRetained:true,schema:SCHEMA,exactLocalHost:'127.0.0.1',port:55414,baselineSourceSHA256:BEFORE_SHA256,coreSHA256:hash(readFileSync(resolve(OLDROOT,'core.mjs')))},null,2)+'\n');
    testsRoot=mkdtempSync(resolve(ROOT,'local-test-evidence-'));
    await client.end();
  },60000);
  beforeEach(async()=>{client=localClient();await client.connect();await fixture();initial=await snapshot(client,SCHEMA);initialRows=await rowDigests(client,SCHEMA);},60000);
  afterEach(async()=>{if(client)await client.end();});
  afterAll(async()=>{
    for(const [path,sha] of Object.entries(immutablePins))expect(hash(readFileSync(path)),path).toBe(sha);
    expect(existsSync(AUTHORIZATION_PATH)).toBe(false);
    expect(existsSync(resolve(ROOT,'operation-once.marker.json'))).toBe(false);
    const check=localClient();await check.connect();try{
      expect(JSON.stringify((await check.query(`SELECT c.relname,c.relkind FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' ORDER BY c.relname,c.relkind`)).rows)).toBe(publicCatalogBefore);
      await check.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
    }finally{await check.end();}
  });
  it('uses exactly the authorized three statements, no full CREATE or repair',()=>{
    expect(exactStatements(sql,expectedSql)).toHaveLength(3);
    expect(()=>exactStatements(sql+'\nSELECT 1;',expectedSql)).toThrow();
    expect(()=>exactStatements(sql.replace('ADD COLUMN','ADD COLUMN IF NOT EXISTS'),expectedSql)).toThrow();
  });
  it('happy path exact two deltas, one COMMIT acknowledgment, historical users/receipts immutable',async()=>{
    const r=recordClient();const p=root();
    const result=await injectedAttempt({root:p,name:'attempt-one',...options(r.pgClient)});
    expect(result).toMatchObject({outcome:'COMMIT_CONFIRMED',commitAcknowledged:true,automaticRetry:false});
    expect(r.queries.filter(q=>exactStatements(sql,expectedSql).includes(q))).toEqual(exactStatements(sql,expectedSql));expect(r.queries.filter(q=>q==='BEGIN')).toHaveLength(1);expect(r.queries.filter(q=>q==='COMMIT')).toHaveLength(1);expect(r.queries.filter(q=>q==='ROLLBACK')).toHaveLength(0);
    expect(r.queries).toContain(`LOCK TABLE "${SCHEMA}".users, "${SCHEMA}".operation_receipts IN ACCESS EXCLUSIVE MODE`);
    expect(r.queries).toContain("SET LOCAL lock_timeout = '3s'");expect(r.queries).toContain("SET LOCAL statement_timeout = '60s'");
    const after=await snapshot(client,SCHEMA);
    expect(after.columns.filter((c:any)=>c.name!=='invoiceEmail')).toEqual(initial.columns);
    expect(after.constraints).toEqual(initial.constraints.map((c:any)=>c.name==='v402_operation_receipt_check'?{...c,definition:expectedExpandedCheck(metadata.originalCheckDefinition)}:c));
    expect(after.indexes).toEqual(initial.indexes);expect(await rowDigests(client,SCHEMA)).toEqual(initialRows);
    expect((await client.query('SELECT count(*)::text AS n FROM users WHERE "invoiceEmail" IS NOT NULL')).rows[0].n).toBe('0');
    const files=readdirSync(resolve(p,'attempt-one'));
    expect(files).toEqual(expect.arrayContaining(['before-metadata.json','after-metadata.json','before-row-digests.json','after-row-digests.json','result.json','validated-delta.json']));
    const evidence=files.filter(x=>x.endsWith('.json')).map(x=>readFileSync(resolve(p,'attempt-one',x),'utf8')).join('\n');
    for(const secret of ['identity1@example.test','synthetic_noncredential','runner_history_0',LOCAL,'DATABASE_URL'])expect(evidence).not.toContain(secret);
    expect(phaseList(p).at(-1).phase).toBe('COMMIT_CONFIRMED');
  });
  it('before CHECK mismatch fails closed and leaves malformed local baseline untouched',async()=>{
    await client.query('ALTER TABLE operation_receipts DROP CONSTRAINT v402_operation_receipt_check');
    await client.query('ALTER TABLE operation_receipts ADD CONSTRAINT v402_operation_receipt_check CHECK(actor_id>0)');
    const before=await snapshot(client,SCHEMA), r=recordClient();const result=await applyCore(options(r.pgClient));
    expect(result).toMatchObject({outcome:'ROLLBACK_CONFIRMED',failure:{code:'CHECK_MISMATCH'}});expect(r.queries).not.toContain('COMMIT');expect(r.queries).not.toContain(exactStatements(sql,expectedSql)[0]);expect(await snapshot(client,SCHEMA)).toEqual(before);
  });
  it('before unique index definition mismatch fails closed',async()=>{
    await client.query('DROP INDEX v402_operation_actor_kind_key_unique');
    await client.query('CREATE UNIQUE INDEX v402_operation_actor_kind_key_unique ON operation_receipts(operation_kind,actor_id,operation_key)');
    const before=await snapshot(client,SCHEMA);const result=await applyCore(options());expect(result).toMatchObject({outcome:'ROLLBACK_CONFIRMED',failure:{code:'INDEX_MISMATCH'}});expect(await snapshot(client,SCHEMA)).toEqual(before);
  });
  it('before table/RLS mismatch fails closed',async()=>{
    await client.query('ALTER TABLE users ENABLE ROW LEVEL SECURITY');const before=await snapshot(client,SCHEMA);
    const result=await applyCore(options());expect(result).toMatchObject({outcome:'ROLLBACK_CONFIRMED',failure:{code:'TABLE_MISMATCH'}});expect(await snapshot(client,SCHEMA)).toEqual(before);
  });
  it('before identity email metadata mismatch fails closed',async()=>{
    await client.query('ALTER TABLE users ALTER COLUMN email TYPE varchar(319)');const before=await snapshot(client,SCHEMA);
    const result=await applyCore(options());expect(result).toMatchObject({outcome:'ROLLBACK_CONFIRMED',failure:{code:'IDENTITY_MISMATCH'}});expect(await snapshot(client,SCHEMA)).toEqual(before);
  });
  it('all original nonidentity columns/constraints/indexes are also guarded',async()=>{
    await client.query('ALTER TABLE users ADD COLUMN fixture_extra text');const before=await snapshot(client,SCHEMA);
    const result=await applyCore(options());expect(result).toMatchObject({outcome:'ROLLBACK_CONFIRMED',failure:{code:'BASELINE_MISMATCH'}});expect(await snapshot(client,SCHEMA)).toEqual(before);
  });
  it('preexisting invoiceEmail is rejected rather than IF NOT EXISTS/repaired',async()=>{
    await client.query('ALTER TABLE users ADD COLUMN "invoiceEmail" varchar(320)');const before=await snapshot(client,SCHEMA);
    expect(await applyCore(options())).toMatchObject({outcome:'ROLLBACK_CONFIRMED',failure:{code:'INVOICE_ALREADY_EXISTS'}});expect(await snapshot(client,SCHEMA)).toEqual(before);
  });
  for(const bad of [{database:'wrong_db'},{user:'wrong_user'}])it(`exact server target guard rejects ${Object.keys(bad)[0]}`,async()=>{
    const r=recordClient();expect(await applyCore({...options(r.pgClient),...bad})).toMatchObject({outcome:'NO_DDL_ATTEMPTED',failure:{code:'TARGET_MISMATCH'}});expect(r.queries).not.toContain('BEGIN');expect(await snapshot(client,SCHEMA)).toEqual(initial);
  });
  it('actual PG server 17.9 and schema existence are mandatory before BEGIN',async()=>{
    for(const override of [{server_version_num:'170008',server_version:'17.8'}, {schema_exists:false}]){
      const r=recordClient(async q=>{if(q.startsWith('SELECT current_database()')){const result=await client.query(q,[SCHEMA]);return {...result,rows:[{...result.rows[0],...override}]};}});
      expect(await applyCore(options(r.pgClient))).toMatchObject({outcome:'NO_DDL_ATTEMPTED',failure:{code:'TARGET_MISMATCH'}});expect(r.queries).not.toContain('BEGIN');
    }
    expect(await snapshot(client,SCHEMA)).toEqual(initial);
  });
  it('wrapper requires explicit action before reservation or environment read and pg import is portable',async()=>{
    await expect(main([])).rejects.toMatchObject({aCode:'CONFIG_REJECTED'});
    await expect(main(['--dry-run','--attempt','attempt-one','--workspace','/home/ubuntu/piggy-code-review'])).rejects.toMatchObject({aCode:'CONFIG_REJECTED'});
    expect(hash(readFileSync(resolve(OLDROOT,'operation-once.marker.json')))).toBe(immutablePins[resolve(OLDROOT,'operation-once.marker.json')]);
    expect(existsSync(resolve(ROOT,'operation-once.marker.json'))).toBe(false);
    const require=createRequire('/home/ubuntu/piggy-code-review/package.json');expect(require('pg').Client).toBe(Client);
  });
  it('late DDL DB failure rolls back dropped check AND new column with history intact',async()=>{
    const statements=exactStatements(sql,expectedSql);const r=recordClient(async q=>{if(q===statements[2])return client.query('SELECT v414_runner_nonexistent_function()');});
    const result=await applyCore(options(r.pgClient));expect(result).toMatchObject({outcome:'ROLLBACK_CONFIRMED',phase:'DDL_3_PENDING',failure:{sqlstate:'42883'}});expect(r.queries.filter(q=>q==='ROLLBACK')).toHaveLength(1);expect(r.queries).not.toContain('COMMIT');expect(await snapshot(client,SCHEMA)).toEqual(initial);expect(await rowDigests(client,SCHEMA)).toEqual(initialRows);
  });
  it('post-DDL original column tamper is detected and rolled back',async()=>{
    const statements=exactStatements(sql,expectedSql);const r=recordClient(async q=>{if(q===statements[2]){const ack=await client.query(q);await client.query('ALTER TABLE users ALTER COLUMN "emailVerified" DROP NOT NULL');return ack;}});
    expect(await applyCore(options(r.pgClient))).toMatchObject({outcome:'ROLLBACK_CONFIRMED',failure:{code:'COLUMN_DELTA_MISMATCH'}});expect(await snapshot(client,SCHEMA)).toEqual(initial);
  });
  it('post-DDL unrelated constraint tamper is detected and rolled back',async()=>{
    const statements=exactStatements(sql,expectedSql);const r=recordClient(async q=>{if(q===statements[2]){const ack=await client.query(q);await client.query('ALTER TABLE users ADD CONSTRAINT fixture_tamper CHECK(id>0)');return ack;}});
    expect(await applyCore(options(r.pgClient))).toMatchObject({outcome:'ROLLBACK_CONFIRMED',failure:{code:'CONSTRAINT_DELTA_MISMATCH'}});expect(await snapshot(client,SCHEMA)).toEqual(initial);
  });
  it('post-DDL index tamper is detected and rolled back',async()=>{
    const statements=exactStatements(sql,expectedSql);const r=recordClient(async q=>{if(q===statements[2]){const ack=await client.query(q);await client.query('DROP INDEX v402_operation_actor_kind_key_unique');return ack;}});
    expect(await applyCore(options(r.pgClient))).toMatchObject({outcome:'ROLLBACK_CONFIRMED',failure:{code:'INDEX_DELTA_MISMATCH'}});expect(await snapshot(client,SCHEMA)).toEqual(initial);
  });
  for(const [label,write]of [['users','UPDATE users SET email=\'synthetic_tamper@example.test\' WHERE id=1'],['receipts',"UPDATE operation_receipts SET resource_ids='[9]'::jsonb WHERE id=1"]] as const)it(`server-side full-row digest detects ${label} history mutation and rolls back`,async()=>{
    const statements=exactStatements(sql,expectedSql);const r=recordClient(async q=>{if(q===statements[2]){const ack=await client.query(q);await client.query(write);return ack;}});
    expect(await applyCore(options(r.pgClient))).toMatchObject({outcome:'ROLLBACK_CONFIRMED',failure:{code:'ROWS_CHANGED'}});expect(await snapshot(client,SCHEMA)).toEqual(initial);expect(await rowDigests(client,SCHEMA)).toEqual(initialRows);
  });
  it('invoice backfill is independently rejected and rolled back',async()=>{
    const statements=exactStatements(sql,expectedSql);const r=recordClient(async q=>{if(q===statements[2]){const ack=await client.query(q);await client.query('UPDATE users SET "invoiceEmail"=\'synthetic_invoice@example.test\'');return ack;}});
    expect(await applyCore(options(r.pgClient))).toMatchObject({outcome:'ROLLBACK_CONFIRMED',failure:{code:'INVOICE_BACKFILL'}});expect(await snapshot(client,SCHEMA)).toEqual(initial);expect(await rowDigests(client,SCHEMA)).toEqual(initialRows);
  });
  it('short ACCESS EXCLUSIVE lock timeout fails closed before DDL, confirmed rollback',async()=>{
    const blocker=localClient();await blocker.connect();await blocker.query('BEGIN');await blocker.query('LOCK TABLE users IN ACCESS SHARE MODE');
    try{const r=recordClient();expect(await applyCore(options(r.pgClient))).toMatchObject({outcome:'ROLLBACK_CONFIRMED',phase:'LOCK_PENDING',failure:{sqlstate:'55P03'}});expect(r.queries).not.toContain(exactStatements(sql,expectedSql)[0]);}finally{await blocker.query('ROLLBACK');await blocker.end();}
    expect(await snapshot(client,SCHEMA)).toEqual(initial);
  });
  it('same attempt directory refuses before any DB query',async()=>{
    const p=root();reserveAttempt(p,'attempt-one');const r=recordClient();
    await expect(injectedAttempt({root:p,name:'attempt-one',...options(r.pgClient)})).rejects.toMatchObject({aCode:'ATTEMPT_EXISTS'});expect(r.queries).toHaveLength(0);
  });
  it('global marker blocks a differently named second execution after confirmed COMMIT',async()=>{
    const p=root();expect(await injectedAttempt({root:p,name:'attempt-one',...options()})).toMatchObject({outcome:'COMMIT_CONFIRMED'});const r=recordClient();
    await expect(injectedAttempt({root:p,name:'attempt-two',...options(r.pgClient)})).rejects.toMatchObject({aCode:'OPERATION_ALREADY_ATTEMPTED'});expect(r.queries).toHaveLength(0);
  });
  it('global marker remains after confirmed rollback, no implicit reattempt',async()=>{
    const p=root();await client.query('ALTER TABLE users ADD COLUMN fixture_extra text');
    expect(await injectedAttempt({root:p,name:'attempt-one',...options()})).toMatchObject({outcome:'ROLLBACK_CONFIRMED'});const r=recordClient();
    await expect(injectedAttempt({root:p,name:'attempt-two',...options(r.pgClient)})).rejects.toMatchObject({aCode:'OPERATION_ALREADY_ATTEMPTED'});expect(r.queries).toHaveLength(0);
  });
  it('COMMIT acknowledgment loss AFTER real success records UNKNOWN, never claims rollback/retries',async()=>{
    const p=root();const r=recordClient(async q=>{if(q==='COMMIT'){await client.query(q);throw Object.assign(new Error('DO_NOT_LEAK_URI_OR_PII'),{code:'08006'});}});
    const result=await injectedAttempt({root:p,name:'attempt-one',...options(r.pgClient)});
    expect(result).toMatchObject({outcome:'COMMIT_UNKNOWN',phase:'COMMIT_PENDING',commitAcknowledged:false,failure:{name:'Error',sqlstate:'08006'}});expect(r.queries.filter(q=>q==='COMMIT')).toHaveLength(1);expect(r.queries).not.toContain('ROLLBACK');
    expect((await snapshot(client,SCHEMA)).columns.some((c:any)=>c.name==='invoiceEmail')).toBe(true);
    expect(phaseList(p).at(-1).phase).toBe('COMMIT_UNKNOWN');expect(readFileSync(resolve(p,'attempt-one','result.json'),'utf8')).not.toContain('DO_NOT_LEAK_URI_OR_PII');
    const r2=recordClient();await expect(injectedAttempt({root:p,name:'attempt-two',...options(r2.pgClient)})).rejects.toMatchObject({aCode:'OPERATION_ALREADY_ATTEMPTED'});expect(r2.queries).toHaveLength(0);
  });
  it('COMMIT rejection before transmission is ALSO conservatively UNKNOWN and never auto-ROLLBACK',async()=>{
    const r=recordClient(async q=>{if(q==='COMMIT')throw Object.assign(new Error('NO_MESSAGE'),{code:'08006'});});
    expect(await applyCore(options(r.pgClient))).toMatchObject({outcome:'COMMIT_UNKNOWN'});expect(r.queries).not.toContain('ROLLBACK');expect(r.queries.filter(q=>q==='COMMIT')).toHaveLength(1);
    await client.query('ROLLBACK');expect(await snapshot(client,SCHEMA)).toEqual(initial);
  });
  it('rollback failure is not misrepresented as rollback confirmed',async()=>{
    const statements=exactStatements(sql,expectedSql);const r=recordClient(async q=>{if(q===statements[2])return client.query('SELECT v414_runner_nonexistent_function()');if(q==='ROLLBACK')throw Object.assign(new Error('NO_MESSAGE'),{code:'08006'});});
    expect(await applyCore(options(r.pgClient))).toMatchObject({outcome:'ROLLBACK_UNKNOWN',rollbackFailure:{sqlstate:'08006'}});expect(r.queries).not.toContain('COMMIT');await client.query('ROLLBACK');expect(await snapshot(client,SCHEMA)).toEqual(initial);
  });
  it('post-ack evidence failure remains known committed, no rollback or second COMMIT',async()=>{
    const r=recordClient();const result=await applyCore({...options(r.pgClient),journal:async ({phase}:any)=>{if(phase==='COMMIT_CONFIRMED')throw new Error('DISK_MESSAGE_NOT_LEAKED');}});
    expect(result).toMatchObject({outcome:'COMMIT_CONFIRMED_EVIDENCE_FAILURE',commitAcknowledged:true});expect(r.queries.filter(q=>q==='COMMIT')).toHaveLength(1);expect(r.queries).not.toContain('ROLLBACK');expect((await snapshot(client,SCHEMA)).columns.some((c:any)=>c.name==='invoiceEmail')).toBe(true);
  });
  it('required before/after evidence save failure before COMMIT rolls back instead of proceeding',async()=>{
    const r=recordClient();const result=await applyCore({...options(r.pgClient),evidence:async(name:string)=>{if(name==='after-metadata')throw new Error('NO_IO_MESSAGE');}});
    expect(result).toMatchObject({outcome:'ROLLBACK_CONFIRMED',phase:'AFTER_VALIDATE'});expect(r.queries).not.toContain('COMMIT');expect(await snapshot(client,SCHEMA)).toEqual(initial);expect(await rowDigests(client,SCHEMA)).toEqual(initialRows);
  });
  it('target URL exact matching and explicit verified TLS without exposing any DSN',()=>{
    // Synthetic password only. This test validates configuration and never connects externally.
    const fake=`postgresql://${target.user}:SYNTHETIC_ONLY@${target.host}:5432/${target.database}?sslmode=require`;
    const config=validateTarget(fake,target);expect(config.ssl).toEqual({rejectUnauthorized:true});expect(config.connectionString).not.toContain('sslmode');
    for(const bad of [fake.replace(target.host,target.host+'.evil.test'),fake.replace('5432','5433'),fake.replace(target.database,'wrong_db'),fake.replace(target.user,'wrong_user'),fake.replace('postgresql:','postgres:'),fake+'&sslcert=unsafe'])expect(()=>validateTarget(bad,target)).toThrow();
    expect(safeError(Object.assign(new Error(fake),{code:'08006'}))).toEqual({name:'Error',sqlstate:'08006'});
    expect(safeError(Object.assign(new Error(fake),{name:fake,code:fake}))).toEqual({name:'Error'});
  });

  // Additional retry-specific contracts; only pure preflight is invoked, never retry main.
  it('fixture CREATE transformation only permutes the six original column lines, no other fullDDL changes',()=>{
    expect(reorderUsersFixture(baseline,ORIGINAL_SIX)).toBe(originalFixtureDDL);
    expect(baseline.split('--> statement-breakpoint').length).toBe(originalFixtureDDL.split('--> statement-breakpoint').length);
    const stripUsers=(s:string)=>s.replace(/CREATE TABLE "users" \([\s\S]*?\n\);/,'USERS_BLOCK');
    expect(stripUsers(baseline)).toBe(stripUsers(originalFixtureDDL));
    expect(()=>reorderUsersFixture(originalFixtureDDL,['createdAt'])).toThrow();
  });
  it('exact formal baseline includes every physical ordinal, not semantic/name-only equivalence',()=>{
    expect(canonicalMetadata(initial,SCHEMA)).toEqual(expectedBaseline);
    expect(initial.columns.filter((c:any)=>c.table_name==='users' && FORMAL_SIX.includes(c.name)).map((c:any)=>[c.name,c.attnum])).toEqual(FORMAL_SIX.map((name:string,i:number)=>[name,27+i]));
  });
  it('original wrong-order full fixture still FAILS before any exact DDL, confirmed rollback',async()=>{
    await fixture(originalFixtureDDL);
    const before=await snapshot(client,SCHEMA),r=recordClient();
    expect(await applyCore(options(r.pgClient))).toMatchObject({outcome:'ROLLBACK_CONFIRMED',phase:'BEFORE_PRECHECK',failure:{code:'BASELINE_MISMATCH'}});
    expect(r.queries.filter(q=>exactStatements(sql,expectedSql).includes(q))).toHaveLength(0);
    expect(r.queries).not.toContain('COMMIT');expect(await snapshot(client,SCHEMA)).toEqual(before);
  });
  for(const column of FORMAL_SIX as string[])it(`real CREATE order with ${column} wrong attnum fails closed`,async()=>{
    const order=(FORMAL_SIX as string[]).slice(),i=order.indexOf(column),j=(i+1)%6;
    [order[i],order[j]]=[order[j],order[i]];
    await fixture(reorderUsersFixture(originalFixtureDDL,order));
    const before=await snapshot(client,SCHEMA),r=recordClient();
    expect(before.columns.find((c:any)=>c.table_name==='users' && c.name===column).attnum).not.toBe(expectedBaseline.columns.find((c:any)=>c.table_name==='users' && c.name===column).attnum);
    expect(await applyCore(options(r.pgClient))).toMatchObject({outcome:'ROLLBACK_CONFIRMED',phase:'BEFORE_PRECHECK',failure:{code:'BASELINE_MISMATCH'}});
    expect(r.queries.filter(q=>exactStatements(sql,expectedSql).includes(q))).toHaveLength(0);
    expect(await snapshot(client,SCHEMA)).toEqual(before);
  });
  for(const [label,alter] of [
    ['type','ALTER TABLE users ALTER COLUMN "passwordResetToken" TYPE varchar(127)'],
    ['default',`ALTER TABLE users ALTER COLUMN "notificationPrefs" SET DEFAULT '{}'::json`],
    ['nullability','ALTER TABLE users ALTER COLUMN "createdAt" DROP NOT NULL'],
    ['constraint','ALTER TABLE users ADD CONSTRAINT retry_extra_check CHECK(id>0)'],
    ['index','CREATE INDEX retry_extra_index ON users("passwordResetToken")'],
    ['collation','ALTER TABLE users ALTER COLUMN "passwordResetToken" TYPE varchar(128) COLLATE "C"'],
    ['storage','ALTER TABLE users ALTER COLUMN "passwordResetToken" SET STORAGE EXTERNAL']
  ] as const)it(`before nonidentity ${label} drift is still rejected, zero DDL`,async()=>{
    await client.query(alter);const before=await snapshot(client,SCHEMA),r=recordClient();
    expect(await applyCore(options(r.pgClient))).toMatchObject({outcome:'ROLLBACK_CONFIRMED',phase:'BEFORE_PRECHECK',failure:{code:'BASELINE_MISMATCH'}});
    expect(r.queries.filter(q=>exactStatements(sql,expectedSql).includes(q))).toHaveLength(0);
    expect(await snapshot(client,SCHEMA)).toEqual(before);
  });
  it('late-DDL changes to new-column type/default/nullability independently rollback',async()=>{
    for(const alter of ['ALTER TABLE users ALTER COLUMN "invoiceEmail" TYPE varchar(319)',`ALTER TABLE users ALTER COLUMN "invoiceEmail" SET DEFAULT 'synthetic@example.test'`,'ALTER TABLE users ALTER COLUMN "invoiceEmail" SET NOT NULL']){
      // Delete synthetic rows only from local fixture so NOT NULL DDL can succeed.
      await fixture();await client.query('DELETE FROM operation_receipts');await client.query('DELETE FROM users');
      const before=await snapshot(client,SCHEMA),r=recordClient(async q=>{if(q===exactStatements(sql,expectedSql)[2]){const ack=await client.query(q);await client.query(alter);return ack;}});
      expect(await applyCore(options(r.pgClient))).toMatchObject({outcome:'ROLLBACK_CONFIRMED',failure:{code:'COLUMN_DELTA_MISMATCH'}});
      expect(r.queries).not.toContain('COMMIT');expect(await snapshot(client,SCHEMA)).toEqual(before);
    }
  });
  it('original unique constraints and indexes remain real enforced SQL constraints after COMMIT',async()=>{
    expect(await applyCore(options())).toMatchObject({outcome:'COMMIT_CONFIRMED'});
    await expect(client.query(`INSERT INTO users("openId") VALUES('synthetic_runner_1')`)).rejects.toMatchObject({code:'23505'});
    await expect(client.query(`INSERT INTO operation_receipts(actor_id,operation_kind,operation_key,request_hash,resource_ids) VALUES(1,'package_create','runner_history_0',$1,'[1]'::jsonb)`,['a'.repeat(64)])).rejects.toMatchObject({code:'23505'});
    await expect(client.query(`INSERT INTO operation_receipts(actor_id,operation_kind,operation_key,request_hash,resource_ids) VALUES(1,'unauthorized_kind','synthetic_wrong_kind',$1,'[1]'::jsonb)`,['a'.repeat(64)])).rejects.toMatchObject({code:'23514'});
    expect(await rowDigests(client,SCHEMA)).toEqual(initialRows);
  });
  it('missing fresh authorization rejects pure preflight with no env read, pg import, reservation or connect',()=>{
    expect(existsSync(AUTHORIZATION_PATH)).toBe(false);
    const savedEnv=process.env;let envReads=0;
    process.env=new Proxy(savedEnv,{get(){envReads++;throw new Error('NO_ENV_READ_ALLOWED');}});
    try{expect(()=>prepareRetry([RETRY_ACTION,'--attempt','attempt-retry-local-refusal','--workspace','/home/ubuntu/piggy-code-review'])).toThrowError();}finally{process.env=savedEnv;}
    expect(envReads).toBe(0);
    expect(existsSync(resolve(ROOT,'attempt-retry-local-refusal'))).toBe(false);
    expect(existsSync(resolve(ROOT,'operation-once.marker.json'))).toBe(false);
    const source=readFileSync(resolve(ROOT,'apply-retry-once.mjs'),'utf8');
    const start=source.indexOf('export async function main(args)');
    const body=source.slice(start);
    expect(body.indexOf('const prepared=prepareRetry(args)')).toBeLessThan(body.indexOf('reserveAttempt(HERE'));
    expect(body.indexOf('reserveAttempt(HERE')).toBeLessThan(body.indexOf('process.env.DATABASE_URL'));
    expect(body.indexOf('process.env.DATABASE_URL')).toBeLessThan(body.indexOf("require('pg')"));
    expect(body.indexOf("require('pg')")).toBeLessThan(body.indexOf('await client.connect()'));
    expect(source.slice(0,start)).not.toContain('process.env');
  });
  it('retry explicit action is mandatory; legacy apply, dry-run and missing args never reserve',()=>{
    for(const args of [[],['--apply-A-once','--attempt','attempt-new','--workspace','/home/ubuntu/piggy-code-review'],['--dry-run','--attempt','attempt-new','--workspace','/home/ubuntu/piggy-code-review']])expect(()=>prepareRetry(args)).toThrow();
    expect(existsSync(resolve(ROOT,'operation-once.marker.json'))).toBe(false);
  });
  it('pure fresh authorization contract rejects stale reply, wrong pins, scope and retry permission',()=>{
    const context={name:'attempt-synthetic-auth',workspace:'/home/ubuntu/piggy-code-review',wrapperSHA256:hash(readFileSync(resolve(ROOT,'apply-retry-once.mjs')))};
    const synthetic={operation:'V414_A_20261120',action:RETRY_ACTION,attempt:context.name,workspace:context.workspace,authorizationSource:'NEW_USER_REPLY_AFTER_OLD_ROLLBACK',parentConfirmedFreshUserReply:true,parentReviewedPreparation:true,userReplyReceivedAt:'2026-11-20T21:00:00+08:00',userReplyText:'SYNTHETIC_UNIT_TEST_ONLY_NOT_AUTHORIZATION',oldAttempt:'attempt-A-20261120T125135Z',oldOutcome:'ROLLBACK_CONFIRMED',oldNoDdlSent:true,oldBeforeSHA256:BEFORE_SHA256,expectedBaselineSHA256:BEFORE_SHA256,sourcePinsSHA256:PINS_SHA256,wrapperSHA256:context.wrapperSHA256,authorizedSqlSHA256:hash(expectedSql),formalExecutionStatus:'NOT_EXECUTED',automaticRetry:false,stopOnMismatch:true,allowFullCreateOrRepair:false};
    // Synthetic object remains memory-only; never written to AUTHORIZATION_PATH.
    expect(()=>validateFreshAuthorization(synthetic,context)).not.toThrow();
    for(const bad of [{userReplyReceivedAt:'2026-11-20T20:51:32+08:00'},{parentConfirmedFreshUserReply:false},{parentReviewedPreparation:false},{userReplyText:''},{oldNoDdlSent:false},{oldBeforeSHA256:'0'.repeat(64)},{expectedBaselineSHA256:'0'.repeat(64)},{sourcePinsSHA256:'0'.repeat(64)},{wrapperSHA256:'0'.repeat(64)},{authorizedSqlSHA256:'0'.repeat(64)},{automaticRetry:true},{stopOnMismatch:false},{allowFullCreateOrRepair:true},{action:'--apply-A-once'},{attempt:'attempt-another'}])expect(()=>validateFreshAuthorization({...synthetic,...bad},context)).toThrow();
    expect(existsSync(AUTHORIZATION_PATH)).toBe(false);
  });
  it('old formal marker/result/phase/before/core/source stay byte-exact; no fresh formal call',()=>{
    for(const [path,sha] of Object.entries(immutablePins))expect(hash(readFileSync(path)),path).toBe(sha);
    const oldResult=JSON.parse(readFileSync(resolve(OLDROOT,'attempt-A-20261120T125135Z/result.json'),'utf8'));
    expect(oldResult).toMatchObject({outcome:'ROLLBACK_CONFIRMED',phase:'BEFORE_PRECHECK',failure:{code:'BASELINE_MISMATCH'},commitAcknowledged:false});
    const phases=readFileSync(resolve(OLDROOT,'attempt-A-20261120T125135Z/phase.jsonl'),'utf8').trim().split('\n').map(x=>JSON.parse(x));
    expect(phases.some((p:any)=>/^DDL_|^COMMIT_/.test(p.phase))).toBe(false);
    expect(existsSync(AUTHORIZATION_PATH)).toBe(false);
    expect(existsSync(resolve(ROOT,'operation-once.marker.json'))).toBe(false);
  });

  it('offline old rollback/noDDL/source exact pins validate; every pinned input tamper rejects',()=>{
    const actual=verifyRetrySources();expect(actual.expectedBaseline).toEqual(expectedBaseline);
    const pinBytes=readFileSync(resolve(ROOT,'source-pins.json'));
    expect(hash(pinBytes)).toBe(PINS_SHA256);
    const pins:Record<string,string>=JSON.parse(pinBytes.toString('utf8'));
    expect(Object.keys(pins)).not.toContain('/home/ubuntu/piggy-code-review/server/v414-a-runner-pg-rebuild.test.ts');
    for(const path of Object.keys(pins))expect(()=>verifyPinnedFiles(pinBytes,(candidate:string)=>candidate===path?Buffer.from('SYNTHETIC_TAMPER_ONLY'):readFileSync(candidate))).toThrow();
    expect(()=>verifyPinnedFiles(Buffer.from('{}'))).toThrow();
  });
});

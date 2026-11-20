import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from 'pg';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
const BASE = '/home/ubuntu/reports/v414/rebuild-20261120';
const enabled = process.env.V414_LOCAL_PG_TEST === '1';
const url = process.env.V414_TEST_DATABASE_URL;
const schema = 'v414_a_migration_qa';
const baseline = readFileSync(resolve(BASE,'schema-generation/before/0000_normal_mac_gargan.sql'),'utf8');
const migration = readFileSync(resolve(BASE,'schema-generation/after/0001_violet_menace.sql'),'utf8');
const metadata = JSON.parse(readFileSync(resolve(BASE,'A_SCHEMA_METADATA.json'),'utf8'));
let client: Client;
const safeClient = () => {
  if (url !== 'postgresql://v414_qa@127.0.0.1:55414/v414_rebuild') throw new Error('LOCAL_PG17_ONLY');
  return new Client({ connectionString: url, options: `-c search_path=${schema},pg_catalog` });
};
async function snapshot() {
  const columns = (await client.query(`SELECT column_name,data_type,character_maximum_length,is_nullable,column_default FROM information_schema.columns WHERE table_schema=$1 AND table_name='users' ORDER BY ordinal_position`,[schema])).rows;
  const check = (await client.query(`SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE conrelid=$1::regclass AND conname='v402_operation_receipt_check'`,[`${schema}.operation_receipts`])).rows[0].definition;
  const index = (await client.query(`SELECT indexdef FROM pg_indexes WHERE schemaname=$1 AND indexname='v402_operation_actor_kind_key_unique'`,[schema])).rows[0].indexdef;
  const members = (await client.query(`SELECT to_jsonb(u)-'invoiceEmail' AS original FROM users u ORDER BY id`)).rows;
  const receipts = (await client.query(`SELECT to_jsonb(o) AS original FROM operation_receipts o WHERE actor_id=1 ORDER BY id`)).rows;
  return { columns, check, index, members, receipts };
}
async function insert(kind:string,key='new_receipt_001',actor=2,hash='b'.repeat(64),ids:any=[1]) {
  return client.query(`INSERT INTO operation_receipts(actor_id,operation_kind,operation_key,request_hash,resource_ids) VALUES($1,$2,$3,$4,$5::jsonb) RETURNING id`,[actor,kind,key,hash,JSON.stringify(ids)]);
}

describe.runIf(enabled)('V414 A actual PG17 exact additive migration',()=>{
  beforeAll(async()=>{
    client=safeClient(); await client.connect();
    const info=(await client.query('SELECT current_database() AS db,version() AS version,host(inet_server_addr()) AS host,inet_server_port() AS port')).rows[0];
    expect(info).toMatchObject({db:'v414_rebuild',host:'127.0.0.1',port:55414}); expect(info.version).toContain('PostgreSQL 17.9');
    await client.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE; CREATE SCHEMA ${schema}`);
    // Drizzle full CREATE emits composite unique indexes after dependent FKs.
    // Fixture-only topological load keeps every statement and constraint intact.
    const statements=baseline.replaceAll('"public".',`"${schema}".`).split('--> statement-breakpoint').map(s=>s.trim()).filter(Boolean);
    const rank=(s:string)=>s.startsWith('CREATE TYPE')?0:s.startsWith('CREATE TABLE')?1:s.startsWith('CREATE UNIQUE INDEX')||s.startsWith('CREATE INDEX')?2:3;
    for(const statement of statements.map((s,i)=>({s,i})).sort((a,b)=>rank(a.s)-rank(b.s)||a.i-b.i))await client.query(statement.s);
    await client.query(`INSERT INTO users(id,"openId",email,"emailVerified","passwordHash",role,permissions,"notificationPrefs") VALUES(1,'synthetic_a_1','identity1@example.test',false,'synthetic_noncredential','user','["read"]','{"email":true}'),(2,'synthetic_a_2','identity2@example.test',true,'synthetic_noncredential2','user','["read"]','{"line":false}')`);
    for(const [i,kind] of Array.from(['package_create','package_batch_create','package_update'].entries())) await insert(kind,`historic_key_${i}`,1,'a'.repeat(64),[7,8]);
  },30000);
  afterAll(async()=>{if(client)await client.end();});
  it('generated delta contains only authorized column and original CHECK replacement',()=>{
    const sql=migration.replaceAll('--> statement-breakpoint','').split(';').map(x=>x.trim()).filter(Boolean);
    expect(sql).toHaveLength(3);
    expect(sql[0]).toBe('ALTER TABLE "operation_receipts" DROP CONSTRAINT "v402_operation_receipt_check"');
    expect(sql[1]).toBe('ALTER TABLE "users" ADD COLUMN "invoiceEmail" varchar(320)');
    expect(sql[2]).toContain("'package_create','package_batch_create','package_update','mall_cart_add','mall_cart_update','mall_cart_remove'");
    expect(sql[2]).toContain("'^[A-Za-z0-9_-]{8,128}$'");expect(sql[2]).toContain("'^[a-f0-9]{64}$'");expect(sql[2]).toContain('2147483647');
    expect(sql.join(' ')).not.toMatch(/UPDATE |DELETE |DROP INDEX|ALTER COLUMN|emailVerified|passwordHash/);
  });
  it('before structure matches the saved formal PG17 CHECK and cart is initially rejected',async()=>{
    const before=await snapshot();expect(before.check).toBe(metadata.originalCheckDefinition);
    expect(before.columns.some(c=>c.column_name==='invoiceEmail')).toBe(false);
    await expect(insert('mall_cart_add')).rejects.toMatchObject({code:'23514'});
  });
  it('DDL failure rolls back both changes and keeps historical rows and unique index',async()=>{
    const before=await snapshot();await client.query('BEGIN');
    try{await client.query(migration);await expect(client.query('SELECT nonexistent_v414_function()')).rejects.toMatchObject({code:'42883'});}finally{await client.query('ROLLBACK');}
    expect(await snapshot()).toEqual(before);
  });
  it('successful exact migration keeps identity/history/index byte-equivalent and has no backfill',async()=>{
    const before=await snapshot();await client.query('BEGIN');await client.query(migration);await client.query('COMMIT');
    const after=await snapshot();expect(after.members).toEqual(before.members);expect(after.receipts).toEqual(before.receipts);expect(after.index).toBe(before.index);
    expect(after.columns.filter(c=>c.column_name!=='invoiceEmail')).toEqual(before.columns);
    expect(after.columns.find(c=>c.column_name==='invoiceEmail')).toMatchObject({data_type:'character varying',character_maximum_length:320,is_nullable:'YES',column_default:null});
    expect((await client.query('SELECT "invoiceEmail" FROM users')).rows.every(r=>r.invoiceEmail===null)).toBe(true);
    expect(after.check).toContain('mall_cart_add');expect(after.check).toContain('mall_cart_update');expect(after.check).toContain('mall_cart_remove');
  });
  for(const kind of ['package_create','package_batch_create','package_update','mall_cart_add','mall_cart_update','mall_cart_remove'])it(`accepts exact supported kind ${kind}`,async()=>{expect((await insert(kind,`supported_${kind}`)).rowCount).toBe(1);});
  const bad:[string,any[]][]=[['kind',['bad_kind','invalid_key_01',2,'b'.repeat(64),[1]]],['actor0',['mall_cart_add','invalid_key_02',0,'b'.repeat(64),[1]]],['keyshort',['mall_cart_add','short',2,'b'.repeat(64),[1]]],['keyspaces',['mall_cart_add','spaces key',2,'b'.repeat(64),[1]]],['hash',['mall_cart_add','invalid_key_05',2,'z'.repeat(64),[1]]],['empty',['mall_cart_add','invalid_key_06',2,'b'.repeat(64),[]]],['zero',['mall_cart_add','invalid_key_07',2,'b'.repeat(64),[0]]],['negative',['mall_cart_add','invalid_key_08',2,'b'.repeat(64),[-1]]],['fraction',['mall_cart_add','invalid_key_09',2,'b'.repeat(64),[1.5]]],['overflow',['mall_cart_add','invalid_key_10',2,'b'.repeat(64),[2147483648]]],['string',['mall_cart_add','invalid_key_11',2,'b'.repeat(64),['1']]],['mixed',['mall_cart_add','invalid_key_12',2,'b'.repeat(64),[1,null]]]];
  for(const [name,args]of bad)it(`retains CHECK guard ${name}`,async()=>{await expect(insert(args[0],args[1],args[2],args[3],args[4])).rejects.toMatchObject({code:'23514'});});
  it('retains actor-kind-key unique guard',async()=>{await expect(insert('mall_cart_add','supported_mall_cart_add')).rejects.toMatchObject({code:'23505',constraint:'v402_operation_actor_kind_key_unique'});});
  it('retains nullable max320 independent address without identity change',async()=>{
    const old=(await client.query('SELECT to_jsonb(u)-\'invoiceEmail\' AS row FROM users u WHERE id=2')).rows[0].row;
    await client.query('UPDATE users SET "invoiceEmail"=$1 WHERE id=2',['x'.repeat(320)]);
    await expect(client.query('UPDATE users SET "invoiceEmail"=$1 WHERE id=2',['x'.repeat(321)])).rejects.toMatchObject({code:'22001'});
    await client.query('UPDATE users SET "invoiceEmail"=NULL WHERE id=2');
    expect((await client.query('SELECT to_jsonb(u)-\'invoiceEmail\' AS row FROM users u WHERE id=2')).rows[0].row).toEqual(old);
  });
});

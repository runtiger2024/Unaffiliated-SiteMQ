import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Client, Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { readFileSync } from 'node:fs';
import { createAppProfileStore, createInvoiceEmailStore } from './services/v414InvoiceEmailPersistence';
import { saveInvoiceEmailPair } from './services/v414InvoiceEmail';
const BASE='/home/ubuntu/reports/v414/rebuild-20261120';
const schema='v414_email_qa';const enabled=process.env.V414_LOCAL_PG_TEST==='1';
let admin:Client;let pool:Pool;let db:ReturnType<typeof drizzle>;let store:ReturnType<typeof createAppProfileStore>;
const row=async(id=1)=>(await admin.query('SELECT * FROM users WHERE id=$1',[id])).rows[0];
const identity=(r:any)=>Object.fromEntries(['id','openId','email','emailVerified','passwordHash','permissions','role','emailVerifyToken','passwordResetToken'].map(k=>[k,r[k]]));
describe.runIf(enabled)('V414 actual PG17 invoice/profile production adapter',()=>{
  beforeAll(async()=>{
    const url=process.env.V414_TEST_DATABASE_URL;if(url!=='postgresql://v414_qa@127.0.0.1:55414/v414_rebuild')throw Error('LOCAL_PG17_ONLY');
    admin=new Client({connectionString:url,options:`-c search_path=${schema},pg_catalog`});await admin.connect();
    expect((await admin.query('SELECT version()')).rows[0].version).toContain('PostgreSQL 17.9');
    await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE; CREATE SCHEMA ${schema}`);
    const statements=readFileSync(BASE+'/schema-generation/before/0000_normal_mac_gargan.sql','utf8').replaceAll('"public".',`"${schema}".`).split('--> statement-breakpoint').map(s=>s.trim()).filter(Boolean);
    const rank=(s:string)=>s.startsWith('CREATE TYPE')?0:s.startsWith('CREATE TABLE')?1:s.startsWith('CREATE UNIQUE INDEX')||s.startsWith('CREATE INDEX')?2:3;
    for(const statement of statements.map((s,i)=>({s,i})).sort((a,b)=>rank(a.s)-rank(b.s)||a.i-b.i))await admin.query(statement.s);
    await admin.query(readFileSync(BASE+'/schema-generation/after/0001_violet_menace.sql','utf8'));
    await admin.query(`INSERT INTO users(id,"openId",email,"passwordHash","emailVerified",permissions,role,"notificationPrefs") VALUES(1,'synthetic_email_1','identity@example.test','synthetic_not_a_password',false,'["read"]','user','{"email":true,"line":false,"other":true}'),(2,'synthetic_email_2','other@example.test','synthetic_not_a_password2',true,'["read"]','user','{}')`);
    pool=new Pool({connectionString:url,options:`-c search_path=${schema},pg_catalog`,max:4});db=drizzle(pool);store=createAppProfileStore(async()=>db);
  },30000);
  beforeEach(async()=>{await admin.query('DROP TRIGGER IF EXISTS v414_reject_commit ON users');await admin.query(`UPDATE users SET "isActive"=true,"lineUserId"=NULL,"invoiceEmail"=NULL,name='before',phone='0900000000',"defaultAddress"='before address',"notificationPrefs"='{"email":true,"line":false,"other":true}',"emailVerified"=(id=2),email=CASE WHEN id=1 THEN 'identity@example.test' ELSE 'other@example.test' END`);});
  afterAll(async()=>{if(pool)await pool.end();if(admin)await admin.end();});
  it('pair writer and same-TX reader save independent email with identity unchanged',async()=>{
    const before=await row();const result=await saveInvoiceEmailPair(1,{email:' Delivery@Example.test ',confirmEmail:'delivery@example.TEST'},createInvoiceEmailStore(async()=>db));
    expect(result).toMatchObject({success:true,invoiceEmail:'delivery@example.test',effectiveInvoiceEmail:'delivery@example.test'});expect(identity(await row())).toEqual(identity(before));expect((await row()).invoiceEmail).toBe('delivery@example.test');expect((await row(2)).invoiceEmail).toBeNull();
  });
  it('mixed profile/preferences/invoice fields commit together without login verification writes',async()=>{
    const before=identity(await row());const result=await store.update(1,{name:' after ',phone:'0911111111',defaultAddress:'new address',invoiceEmail:' invoice@example.test ',confirmInvoiceEmail:'INVOICE@example.TEST',notificationPrefs:{email:false}});
    expect(result).toMatchObject({success:true,id:1,invoiceEmail:'invoice@example.test'});expect(await row()).toMatchObject({name:'after',phone:'0911111111',defaultAddress:'new address',notificationPrefs:{email:false,line:false,other:true}});expect(identity(await row())).toEqual(before);
  });
  it('legacy single email stays delivery-only and allows an address also used by another login',async()=>{const before=identity(await row());await store.update(1,{email:'other@example.test'});expect((await row()).invoiceEmail).toBe('other@example.test');expect(identity(await row())).toEqual(before);});
  it('LINE binding guard rejects all mixed fields with zero partial write',async()=>{const before=await row();await expect(store.update(1,{name:'blocked',email:'new@example.test',notificationPrefs:{email:false,line:true}})).rejects.toMatchObject({code:'BAD_REQUEST'});expect(await row()).toEqual(before);});
  it('bound LINE preference merges existing keys in same transaction',async()=>{await admin.query('UPDATE users SET "lineUserId"=$1 WHERE id=1',['synthetic_line']);await store.update(1,{notificationPrefs:{line:true},invoiceEmail:'a@example.test',confirmInvoiceEmail:'a@example.test'});expect((await row()).notificationPrefs).toEqual({email:true,line:true,other:true});});
  it('inactive member cannot write pair or mixed profile',async()=>{await admin.query('UPDATE users SET "isActive"=false WHERE id=1');const before=await row();await expect(store.update(1,{name:'blocked',email:'new@example.test'})).rejects.toMatchObject({code:'FORBIDDEN'});await expect(saveInvoiceEmailPair(1,{email:'a@example.test',confirmEmail:'a@example.test'},createInvoiceEmailStore(async()=>db))).rejects.toMatchObject({code:'FORBIDDEN'});expect(await row()).toEqual(before);});
  it('invalid pair and injected identity/actor fields validate before write',async()=>{const before=await row();for(const input of [{name:'blocked',invoiceEmail:'a@example.test',confirmInvoiceEmail:'b@example.test'},{email:'invalid'},{email:'a@example.test',emailVerified:true},{email:'a@example.test',actorId:2},{email:'a@example.test',role:'admin'},{email:'a@example.test',passwordHash:'new'},{invoiceEmail:'a@example.test',confirmInvoiceEmail:'a@example.test',email:'b@example.test'}])await expect(store.update(1,input)).rejects.toBeDefined();expect(await row()).toEqual(before);});
  it('deferred COMMIT trigger failure rolls all mixed changes back and withholds success',async()=>{
    await admin.query(`CREATE OR REPLACE FUNCTION v414_fail_commit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic commit failure'; END $$; CREATE CONSTRAINT TRIGGER v414_reject_commit AFTER UPDATE ON users DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION v414_fail_commit()`);
    const before=await row();await expect(store.update(1,{name:'blocked',invoiceEmail:'new@example.test',confirmInvoiceEmail:'new@example.test',notificationPrefs:{email:false}})).rejects.toBeDefined();expect(await row()).toEqual(before);
  });
  it('pair adapter also withholds success and rolls back on COMMIT failure',async()=>{
    await admin.query(`CREATE CONSTRAINT TRIGGER v414_reject_commit AFTER UPDATE ON users DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION v414_fail_commit()`);const before=await row();
    await expect(saveInvoiceEmailPair(1,{email:'a@example.test',confirmEmail:'a@example.test'},createInvoiceEmailStore(async()=>db))).rejects.toBeDefined();expect(await row()).toEqual(before);
  });
  it('two actual pooled connections preserve preference merges under the actor mutex',async()=>{await admin.query('UPDATE users SET "lineUserId"=$1 WHERE id=1',['synthetic_line']);await Promise.all([store.update(1,{notificationPrefs:{email:false}}),store.update(1,{notificationPrefs:{line:true}})]);expect((await row()).notificationPrefs).toEqual({email:false,line:true,other:true});});
  it('unavailable DB cannot report a successful mixed or pair save',async()=>{await expect(createAppProfileStore(async()=>null).update(1,{email:'a@example.test'})).rejects.toBeDefined();await expect(saveInvoiceEmailPair(1,{email:'a@example.test',confirmEmail:'a@example.test'},createInvoiceEmailStore(async()=>null))).rejects.toBeDefined();});
});

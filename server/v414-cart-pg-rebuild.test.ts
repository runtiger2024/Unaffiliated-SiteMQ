import { AsyncLocalStorage } from "node:async_hooks";
import { readFileSync } from "node:fs";
import { Client } from "pg";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { beforeAll, afterAll, beforeEach, describe, expect, it, vi } from "vitest";
const seam=vi.hoisted(()=>({run:null as any}));
vi.mock("./db",()=>({withTransaction:(fn:any)=>seam.run(fn),getDb:()=>{throw new Error("NO_GLOBAL_DB");},getUserPermissions:()=>{throw new Error("UNUSED");}}));
import { addCart, updateCart, removeCart } from "./services/mallCommerce";
import { cartOperationIdentity, readCartOperationReceipt } from "./services/v414CartOperationReceipt";
import { V414OperationRejectedBeforeWrite } from "./services/v414OperationRejection";
import { expectedCartLine } from "../client/src/pages/mall/useCartChanges";
const BASE="/home/ubuntu/reports/v414/rebuild-20261120/schema-generation";
const schema="v414_cart_qa";
const ddl=readFileSync(`${BASE}/before/0000_normal_mac_gargan.sql`,"utf8");
const delta=readFileSync(`${BASE}/after/0001_violet_menace.sql`,"utf8");
const tables=["users","warehouses","mall_products","mall_skus","mall_cart_items","mall_settings","mall_promotions","operation_receipts"];
const originalReceipt=ddl.match(/CREATE TABLE "operation_receipts" \([\s\S]*?\n\);/)![0];
const originalCheck=originalReceipt.match(/CONSTRAINT "v402_operation_receipt_check" CHECK \(([\s\S]*)\)\n/ )![1];
const local=(s:string)=>s.replaceAll('"public".',`"${schema}".`);
let clients:Client[]=[],dbs:NodePgDatabase<Record<string, unknown>>[]=[],pids:number[]=[];
const context=new AsyncLocalStorage<number>();
const fault={lateRead:false,inserted:false,commit:false,rollback:false};
const run=(connection:number,fn:()=>Promise<any>)=>context.run(connection,fn);
const key=(kind:string,id:number,label:string)=>`v414_${kind}_${id}_${label}`;
const add=(label:string,quantity=2)=>({skuId:11,quantity,deliveryMode:"WAREHOUSE" as const,operationKey:key("add",11,label)});
async function rows(table:string){return (await clients[0].query(`SELECT * FROM "${schema}"."${table}" ORDER BY 1`)).rows;}
async function counts(){return {cart:await rows("mall_cart_items"),receipts:await rows("operation_receipts")};}
async function restoreReceiptCheck(){await clients[0].query('ALTER TABLE operation_receipts DROP CONSTRAINT v402_operation_receipt_check');const statement=delta.split('--> statement-breakpoint').find(s=>s.includes('ADD CONSTRAINT'))!;await clients[0].query(local(statement));}
// This suite is intentionally unavailable under the non-PG runner, never a memory substitute.
describe("V414 actual mallCommerce and cart receipts PostgreSQL17 isolated",()=>{
 beforeAll(async()=>{
  if(process.env.V414_LOCAL_PG_TEST!=="1"||process.env.V414_TEST_DATABASE_URL!=="postgresql://v414_qa@127.0.0.1:55414/v414_rebuild")throw new Error("EXACT_LOCAL_PG_RUNNER_REQUIRED");
  clients=[new Client({connectionString:process.env.V414_TEST_DATABASE_URL}),new Client({connectionString:process.env.V414_TEST_DATABASE_URL})];
  await Promise.all(clients.map(c=>c.connect()));
  const version=await clients[0].query("SHOW server_version_num");expect(Number(version.rows[0].server_version_num)).toBeGreaterThanOrEqual(170000);expect(Number(version.rows[0].server_version_num)).toBeLessThan(180000);
  await clients[0].query(`CREATE SCHEMA IF NOT EXISTS "${schema}"`);
  for(const c of clients){await c.query(`SET search_path TO "${schema}"`);await c.query("SET statement_timeout TO '10s'");}
  // Dedicated schema only. Baseline exact types/defaults/CHECKs, with only authorized A delta locally.
  await clients[0].query(`DROP SCHEMA "${schema}" CASCADE; CREATE SCHEMA "${schema}"; SET search_path TO "${schema}"`);
  await clients[0].query(`CREATE TYPE "${schema}"."role" AS ENUM ('user','admin')`);
  for(const table of tables){const statement=ddl.match(new RegExp(`CREATE TABLE "${table}" \\([\\s\\S]*?\\n\\);`))?.[0];if(!statement)throw new Error(`BASELINE_MISSING:${table}`);await clients[0].query(local(statement));}
  const statements=ddl.split('--> statement-breakpoint').map(s=>s.trim());
  for(const statement of statements){
    const index=statement.match(/^CREATE (?:UNIQUE )?INDEX .* ON "([^"]+)"/);
    if(index&&tables.includes(index[1]))await clients[0].query(local(statement));
  }
  for(const statement of statements){const fk=statement.match(/^ALTER TABLE "([^"]+)" ADD CONSTRAINT .* REFERENCES "public"\."([^"]+)"/);if(fk&&tables.includes(fk[1])&&tables.includes(fk[2]))await clients[0].query(local(statement));}
  for(const statement of delta.split('--> statement-breakpoint'))if(statement.trim())await clients[0].query(local(statement));
  pids=await Promise.all(clients.map(async c=>(await c.query('SELECT pg_backend_pid() AS pid')).rows[0].pid));expect(pids[0]).not.toBe(pids[1]);
  console.log('PG17_ACTUAL_TWO_CONNECTIONS',JSON.stringify({schema,pids,version:version.rows[0].server_version_num,fixtureTables:tables,localAOnly:true}));
  for(const c of clients){const query=c.query.bind(c);(c as any).query=(...args:any[])=>{
    const text=typeof args[0]==="string"?args[0]:args[0]?.text??"";
    if(/insert into "operation_receipts"/i.test(text))fault.inserted=true;
    if(fault.lateRead&&fault.inserted&&/select .*from "mall_cart_items"/i.test(text)){fault.lateRead=false;return (query as any)("SELECT v414_cart_qa.no_such_late_read_function()");}
    if(fault.commit&&/^commit/i.test(text)){fault.commit=false;return (query as any)("SELECT v414_cart_qa.no_such_commit_probe()");}
    if(fault.rollback&&/^rollback/i.test(text)){fault.rollback=false;return Promise.resolve((query as any)(...args)).then(()=>{throw new Error("INJECTED_ROLLBACK_ACK_FAILURE");});}
    return (query as any)(...args);
  };}
  dbs=clients.map(c=>drizzle(c));seam.run=(fn:any)=>dbs[context.getStore()??0].transaction(fn);
  process.env.JWT_SECRET="synthetic_v414_cart_test_signing_key_not_a_real_secret";
 });
 beforeEach(async()=>{
  fault.lateRead=false;fault.inserted=false;fault.commit=false;fault.rollback=false;
  await clients[0].query('DROP TRIGGER IF EXISTS v414_insert_failure ON operation_receipts');
  await restoreReceiptCheck();
  await clients[0].query('TRUNCATE mall_cart_items,operation_receipts,mall_promotions,mall_skus,mall_products,warehouses,users,mall_settings RESTART IDENTITY CASCADE');
  await clients[0].query(`INSERT INTO users(id,"openId",name,"memberNo") VALUES(10,'cart-qa-10','QA','QA10'),(20,'cart-qa-20','QB','QA20'); INSERT INTO warehouses(id,code,name,recipient,phone,address) VALUES(2,'QA','隔離倉','QA','0','QA'); INSERT INTO mall_products(id,name,description,"warehouseId","isActive") VALUES(1,'隔離商品','QA',2,true); INSERT INTO mall_skus(id,"productId","skuCode","combinationKey","warehousePrice","directPrice","saleMode","stockOnHand") VALUES(11,1,'QA11','QA','100.00','150.00','IN_STOCK',20); INSERT INTO mall_settings(id,enabled) VALUES(1,true)`);
 });
 afterAll(async()=>{delete process.env.JWT_SECRET;await Promise.all(clients.map(c=>c.end()));});
 it("two backend sessions racing the same add key mutate exactly once and preserve original IDs/time",async()=>{
  const input=add("same_key_race");const [a,b]=await Promise.all([run(0,()=>addCart(10,input)),run(1,()=>addCart(10,input))]);
  expect(a.operation).toEqual(b.operation);expect(a.operation!.resourceIds).toEqual([a.items[0].id]);expect((await rows("mall_cart_items"))[0].quantity).toBe(2);expect(await rows("operation_receipts")).toHaveLength(1);
 });
 it("update race replays the original receipt before stale CAS and remove race replays deleted original ID",async()=>{
  const initial=await run(0,()=>addCart(10,add("initial")));const line=initial.items[0];const input={id:line.id,quantity:3,expectedLine:expectedCartLine(line),operationKey:key("update",line.id,"same_update")};
  const [a,b]=await Promise.all([run(0,()=>updateCart(10,input)),run(1,()=>updateCart(10,input))]);expect(a.operation).toEqual(b.operation);expect((await rows("mall_cart_items"))[0].quantity).toBe(3);
  const removed={ids:[line.id],operationKey:key("remove",line.id,"same_remove")};const [x,y]=await Promise.all([run(0,()=>removeCart(10,removed)),run(1,()=>removeCart(10,removed))]);expect(x.operation).toEqual(y.operation);expect(x.operation!.resourceIds).toEqual([line.id]);expect(await rows("mall_cart_items")).toHaveLength(0);
 });
 it("same-key hash conflict rolls back without changing original cart or receipt",async()=>{const input=add("hash_conflict");await addCart(10,input);const before=await counts();await expect(run(1,()=>addCart(10,{...input,quantity:3}))).rejects.toMatchObject({code:"CONFLICT"});expect(await counts()).toEqual(before);});
 it("V413 receipt CHECK rejects a new keyed mutation and rolls back all cart writes",async()=>{
  await clients[0].query(`ALTER TABLE operation_receipts DROP CONSTRAINT v402_operation_receipt_check; ALTER TABLE operation_receipts ADD CONSTRAINT v402_operation_receipt_check CHECK (${originalCheck})`);
  await expect(addCart(10,add("baseline_check"))).rejects.toBeDefined();expect(await counts()).toEqual({cart:[],receipts:[]});
 });
 it("malformed receipt returning hash fails the actual helper and rolls back cart plus receipt",async()=>{
  await clients[0].query(`CREATE OR REPLACE FUNCTION v414_cart_qa.fail_insert() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW.request_hash := repeat('0',64); RETURN NEW; END $$; CREATE TRIGGER v414_insert_failure BEFORE INSERT ON operation_receipts FOR EACH ROW EXECUTE FUNCTION v414_cart_qa.fail_insert()`);
  await expect(addCart(10,add("malformed_returning"))).rejects.toBeDefined();expect(await counts()).toEqual({cart:[],receipts:[]});
 });
 it("late actual promotion pricing rejection after cart and receipt writes rolls back both",async()=>{
  await clients[0].query(`INSERT INTO mall_promotions("skuId","deliveryMode",type,value,"startsAt","endsAt","isEnabled","createdBy","updatedBy",reason) VALUES(11,'WAREHOUSE','AMOUNT_OFF',150,now()-interval '1 day',now()+interval '1 day',true,10,10,'QA invalid resolved price')`);
  await expect(addCart(10,add("late_pricing"))).rejects.toBeDefined();expect(await counts()).toEqual({cart:[],receipts:[]});
 });
 it("actual PostgreSQL receipt insert failure rolls back new cart and receipt",async()=>{
  await clients[0].query(`CREATE OR REPLACE FUNCTION v414_cart_qa.fail_insert() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'QA_RECEIPT_INSERT_FAILURE'; END $$; CREATE TRIGGER v414_insert_failure BEFORE INSERT ON operation_receipts FOR EACH ROW EXECUTE FUNCTION v414_cart_qa.fail_insert()`);
  await expect(addCart(10,add("insert_failure"))).rejects.toBeDefined();expect(await counts()).toEqual({cart:[],receipts:[]});
 });
 it("real SQL failure in late readCart after receipt insertion rolls back add",async()=>{fault.lateRead=true;await expect(addCart(10,add("late_failure"))).rejects.toBeDefined();expect(await counts()).toEqual({cart:[],receipts:[]});});
 it("late read failures roll back update and remove including their receipts",async()=>{
  const initial=await addCart(10,add("initial"));const before=await counts();const id=initial.items[0].id;
  fault.inserted=false;fault.lateRead=true;await expect(updateCart(10,{id,quantity:4,expectedLine:expectedCartLine(initial.items[0]),operationKey:key("update",id,"late_update")})).rejects.toBeDefined();expect(await counts()).toEqual(before);
  fault.inserted=false;fault.lateRead=true;await expect(removeCart(10,{ids:[id],operationKey:key("remove",id,"late_remove")})).rejects.toBeDefined();expect(await counts()).toEqual(before);
 });
 it("guarded quantity and exact CAS reject without mutation or fabricated receipt",async()=>{
  await expect(addCart(10,add("stock_guard",21))).rejects.toBeInstanceOf(V414OperationRejectedBeforeWrite);expect(await counts()).toEqual({cart:[],receipts:[]});
  const initial=await addCart(10,add("initial"));const before=await counts(),line=initial.items[0];await expect(updateCart(10,{id:line.id,selected:false,expectedLine:{...expectedCartLine(line),quantity:99},operationKey:key("update",line.id,"stale_cas")})).rejects.toBeInstanceOf(V414OperationRejectedBeforeWrite);expect(await counts()).toEqual(before);
  await expect(updateCart(10,{id:line.id,quantity:21,expectedLine:expectedCartLine(line),operationKey:key("update",line.id,"stock_update")})).rejects.toBeDefined();expect(await counts()).toEqual(before);
 });
 it("actor-scoped reader and subject/key validation do not disclose or relocate original IDs",async()=>{
  const result=await addCart(10,add("actor_scope"));const identity=cartOperationIdentity(10,"mall_cart_add",11,result.operation!.key);
  expect(await readCartOperationReceipt(dbs[1] as any,{...identity,actorId:20})).toEqual({state:"unconfirmed"});expect(()=>cartOperationIdentity(10,"mall_cart_add",12,identity.key)).toThrow();expect(await readCartOperationReceipt(dbs[1] as any,identity)).toEqual(result.operation);
 });
 it("commit-probe SQL failure before COMMIT rolls back all writes; acknowledgement-failure rejection remains opaque",async()=>{
  fault.commit=true;await expect(addCart(10,add("commit_probe"))).rejects.toBeDefined();expect(await counts()).toEqual({cart:[],receipts:[]});
  fault.rollback=true;const error=await addCart(10,add("rollback_probe",21)).catch(e=>e);expect(error).not.toBeInstanceOf(V414OperationRejectedBeforeWrite);expect(await counts()).toEqual({cart:[],receipts:[]});
 });
});

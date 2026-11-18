import {createHash,randomUUID} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {AsyncLocalStorage} from 'node:async_hooks';
import {beforeAll,afterAll,describe,it,expect,vi} from 'vitest';
import {Pool,type PoolClient} from 'pg';
import {drizzle} from 'drizzle-orm/node-postgres';
import * as s from '../drizzle/schema';
import {eq} from 'drizzle-orm';

const seam=vi.hoisted(()=>({getDb:vi.fn(),loaded:{} as Record<string,string>,transactionSource:'',transactionSourceHash:''}));
// The original withTransaction function is compiled verbatim, with its ONLY dependency getDb injected.
// No guard, pricing, source, lifecycle, proof writer, SQL, or financial validator is mocked.
vi.mock('./db',async()=>{
 const fs=await import('node:fs'),crypto=await import('node:crypto'),ts=await import('typescript');
 const source=fs.readFileSync('/home/ubuntu/piggy-code-review/server/db.ts','utf8');
 seam.loaded['server/db.ts']=crypto.createHash('sha256').update(source).digest('hex');
 const match=source.match(/export async function withTransaction<T>\(fn: \(tx: any\) => Promise<T>\): Promise<T> \{[\s\S]*?\n\}/);
 if(!match)throw Error('ORIGINAL_TRANSACTION_SOURCE_NOT_FOUND');
 seam.transactionSource=match[0];seam.transactionSourceHash=crypto.createHash('sha256').update(match[0]).digest('hex');
 const js=ts.transpileModule(match[0].replace(/^export /,''),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
 const withTransaction=new Function('getDb',js+'\nreturn withTransaction;')(seam.getDb);
 return {getDb:seam.getDb,withTransaction,getUserPermissions:()=>{throw Error('PERMISSION_DB_OUTSIDE_SCOPE');}};
});
vi.mock('./services/shipmentPaymentProof',async()=>{const fs=await import('node:fs'),c=await import('node:crypto');seam.loaded['server/services/shipmentPaymentProof.ts']=c.createHash('sha256').update(fs.readFileSync('/home/ubuntu/piggy-code-review/server/services/shipmentPaymentProof.ts')).digest('hex');return vi.importActual('./services/shipmentPaymentProof');});
vi.mock('./services/shipmentProofApproval',async()=>{const fs=await import('node:fs'),c=await import('node:crypto');seam.loaded['server/services/shipmentProofApproval.ts']=c.createHash('sha256').update(fs.readFileSync('/home/ubuntu/piggy-code-review/server/services/shipmentProofApproval.ts')).digest('hex');return vi.importActual('./services/shipmentProofApproval');});
vi.mock('./services/seaExpressFinancialGuard',async()=>{const fs=await import('node:fs'),c=await import('node:crypto');seam.loaded['server/services/seaExpressFinancialGuard.ts']=c.createHash('sha256').update(fs.readFileSync('/home/ubuntu/piggy-code-review/server/services/seaExpressFinancialGuard.ts')).digest('hex');return vi.importActual('./services/seaExpressFinancialGuard');});
vi.mock('./services/seaExpressShipmentFinancial',async()=>{const fs=await import('node:fs'),c=await import('node:crypto');seam.loaded['server/services/seaExpressShipmentFinancial.ts']=c.createHash('sha256').update(fs.readFileSync('/home/ubuntu/piggy-code-review/server/services/seaExpressShipmentFinancial.ts')).digest('hex');return vi.importActual('./services/seaExpressShipmentFinancial');});
vi.mock('./services/shipmentCompletion',async()=>{const fs=await import('node:fs'),c=await import('node:crypto');seam.loaded['server/services/shipmentCompletion.ts']=c.createHash('sha256').update(fs.readFileSync('/home/ubuntu/piggy-code-review/server/services/shipmentCompletion.ts')).digest('hex');return vi.importActual('./services/shipmentCompletion');});
vi.mock('./services/shipmentLifecycle',async()=>{const fs=await import('node:fs'),c=await import('node:crypto');seam.loaded['server/services/shipmentLifecycle.ts']=c.createHash('sha256').update(fs.readFileSync('/home/ubuntu/piggy-code-review/server/services/shipmentLifecycle.ts')).digest('hex');return vi.importActual('./services/shipmentLifecycle');});
vi.mock('./services/mallCore',async()=>{const fs=await import('node:fs'),c=await import('node:crypto');seam.loaded['server/services/mallCore.ts']=c.createHash('sha256').update(fs.readFileSync('/home/ubuntu/piggy-code-review/server/services/mallCore.ts')).digest('hex');return vi.importActual('./services/mallCore');});
vi.mock('./services/paymentProofHistory',async()=>{const fs=await import('node:fs'),c=await import('node:crypto');seam.loaded['server/services/paymentProofHistory.ts']=c.createHash('sha256').update(fs.readFileSync('/home/ubuntu/piggy-code-review/server/services/paymentProofHistory.ts')).digest('hex');return vi.importActual('./services/paymentProofHistory');});
vi.mock('./services/seaExpressSettlement',async()=>{const fs=await import('node:fs'),c=await import('node:crypto');seam.loaded['server/services/seaExpressSettlement.ts']=c.createHash('sha256').update(fs.readFileSync('/home/ubuntu/piggy-code-review/server/services/seaExpressSettlement.ts')).digest('hex');return vi.importActual('./services/seaExpressSettlement');});
vi.mock('./services/packageSourceSafety',async()=>{const fs=await import('node:fs'),c=await import('node:crypto');seam.loaded['server/services/packageSourceSafety.ts']=c.createHash('sha256').update(fs.readFileSync('/home/ubuntu/piggy-code-review/server/services/packageSourceSafety.ts')).digest('hex');return vi.importActual('./services/packageSourceSafety');});
vi.mock('./services/pricing',async()=>{const fs=await import('node:fs'),c=await import('node:crypto');seam.loaded['server/services/pricing.ts']=c.createHash('sha256').update(fs.readFileSync('/home/ubuntu/piggy-code-review/server/services/pricing.ts')).digest('hex');return vi.importActual('./services/pricing');});
vi.mock('./services/operationReceipts',async()=>{const fs=await import('node:fs'),c=await import('node:crypto');seam.loaded['server/services/operationReceipts.ts']=c.createHash('sha256').update(fs.readFileSync('/home/ubuntu/piggy-code-review/server/services/operationReceipts.ts')).digest('hex');return vi.importActual('./services/operationReceipts');});
vi.mock('../drizzle/schema',async()=>{const fs=await import('node:fs'),c=await import('node:crypto');seam.loaded['drizzle/schema.ts']=c.createHash('sha256').update(fs.readFileSync('/home/ubuntu/piggy-code-review/drizzle/schema.ts')).digest('hex');return vi.importActual('../drizzle/schema');});
vi.mock('../shared/mall',async()=>{const fs=await import('node:fs'),c=await import('node:crypto');seam.loaded['shared/mall.ts']=c.createHash('sha256').update(fs.readFileSync('/home/ubuntu/piggy-code-review/shared/mall.ts')).digest('hex');return vi.importActual('../shared/mall');});
vi.mock('../shared/seaExpress',async()=>{const fs=await import('node:fs'),c=await import('node:crypto');seam.loaded['shared/seaExpress.ts']=c.createHash('sha256').update(fs.readFileSync('/home/ubuntu/piggy-code-review/shared/seaExpress.ts')).digest('hex');return vi.importActual('../shared/seaExpress');});
vi.mock('../shared/mallV397Pricing',async()=>{const fs=await import('node:fs'),c=await import('node:crypto');seam.loaded['shared/mallV397Pricing.ts']=c.createHash('sha256').update(fs.readFileSync('/home/ubuntu/piggy-code-review/shared/mallV397Pricing.ts')).digest('hex');return vi.importActual('../shared/mallV397Pricing');});
vi.mock('../shared/mallV397Bulk',async()=>{const fs=await import('node:fs'),c=await import('node:crypto');seam.loaded['shared/mallV397Bulk.ts']=c.createHash('sha256').update(fs.readFileSync('/home/ubuntu/piggy-code-review/shared/mallV397Bulk.ts')).digest('hex');return vi.importActual('../shared/mallV397Bulk');});
vi.mock('../shared/mallV397Media',async()=>{const fs=await import('node:fs'),c=await import('node:crypto');seam.loaded['shared/mallV397Media.ts']=c.createHash('sha256').update(fs.readFileSync('/home/ubuntu/piggy-code-review/shared/mallV397Media.ts')).digest('hex');return vi.importActual('../shared/mallV397Media');});
vi.mock('../shared/mallV397Lifecycle',async()=>{const fs=await import('node:fs'),c=await import('node:crypto');seam.loaded['shared/mallV397Lifecycle.ts']=c.createHash('sha256').update(fs.readFileSync('/home/ubuntu/piggy-code-review/shared/mallV397Lifecycle.ts')).digest('hex');return vi.importActual('../shared/mallV397Lifecycle');});
vi.mock('../shared/mallSkuVisuals',async()=>{const fs=await import('node:fs'),c=await import('node:crypto');seam.loaded['shared/mallSkuVisuals.ts']=c.createHash('sha256').update(fs.readFileSync('/home/ubuntu/piggy-code-review/shared/mallSkuVisuals.ts')).digest('hex');return vi.importActual('../shared/mallSkuVisuals');});
vi.mock('../shared/shipmentCustomerGuidance',async()=>{const fs=await import('node:fs'),c=await import('node:crypto');seam.loaded['shared/shipmentCustomerGuidance.ts']=c.createHash('sha256').update(fs.readFileSync('/home/ubuntu/piggy-code-review/shared/shipmentCustomerGuidance.ts')).digest('hex');return vi.importActual('../shared/shipmentCustomerGuidance');});
vi.mock('../shared/shipmentCompletion',async()=>{const fs=await import('node:fs'),c=await import('node:crypto');seam.loaded['shared/shipmentCompletion.ts']=c.createHash('sha256').update(fs.readFileSync('/home/ubuntu/piggy-code-review/shared/shipmentCompletion.ts')).digest('hex');return vi.importActual('../shared/shipmentCompletion');});
vi.mock('../shared/paymentProof',async()=>{const fs=await import('node:fs'),c=await import('node:crypto');seam.loaded['shared/paymentProof.ts']=c.createHash('sha256').update(fs.readFileSync('/home/ubuntu/piggy-code-review/shared/paymentProof.ts')).digest('hex');return vi.importActual('../shared/paymentProof');});
import {writeShipmentProof} from './services/shipmentPaymentProof';
import {approveShipmentProof} from './services/shipmentProofApproval';
import {reserveSeaExpressPayment,approveSeaExpressPayment,lockSeaExpressFinancialContext} from './services/seaExpressFinancialGuard';
import {assertSeaSettlementReady,createSeaSettlementContext,calculateConfirmedSeaSettlement} from './services/seaExpressSettlement';
import {normalizeRateConfig,DEFAULT_RATE_CONFIG} from './services/pricing';
import {saveOperationReceipt} from './services/operationReceipts';
import {proofKeySchema} from '../shared/paymentProof';

const R='/home/ubuntu/reports/v402',OUT=R+'/pg-financial',REPO='/home/ubuntu/piggy-code-review';
const hash=(x:string)=>createHash('sha256').update(x).digest('hex');
const q=(x:string)=>'"'+x.replaceAll('"','""')+'"';
const enabled=process.env.V402_POSTGRES_QA==='1';
const ns='v402_pg_financial_'+randomUUID().replaceAll('-','').slice(0,16);
const sources=JSON.parse(readFileSync(R+'/pg-migration/sources.json','utf8'));
const ddlSource=readFileSync(R+'/pg-migration/empty-to-head.sql','utf8');
const head=JSON.parse(readFileSync(R+'/pg-migration/head-schema.json','utf8'));
const result:any={success:false,total:3,passed:0,failed:0,scenarios:[],target:{host:'127.0.0.1',port:5432,database:'v394_qa',schema:ns},safety:{localOnly:true,externalProviderCalls:0,formalMigration:false,productionConnection:false,productSourceModified:false,gitCommit:false},limitations:['Local synthetic real PostgreSQL evidence only; no production/API/provider/UI/release validation.','submitShipmentPaymentProofTx is absent from current source; scenario 1 uses its existing original outer writeShipmentProof service.','Only getDb is injected. Original withTransaction function is compiled verbatim from frozen server/db.ts; whole DB module is not imported to avoid _core/env or generic DATABASE_URL.','Non-mall source fixtures use null sourceOrderId/sourceOrderItemId, accepted by the original historical source guard; mall purchase-chain branch is not claimed.','Provider evidence is local synthetic verified-provider input; authentication/signature/real provider HTTP are not tested.']};
let pool:Pool,c:PoolClient,db:any,created=false,globalLock=false,ownerLock=false;
let member:number,staff:number,warehouse:number,main:any;
const context=new AsyncLocalStorage<any>();
const statements:any[]=[];
const fixtures:Record<string,number[]>={};
const ids=(t:string)=>fixtures[t]??[];
const sqlState=(e:any):string|undefined=>e?.code&&/^\d{5}$/.test(e.code)?e.code:e?.cause?sqlState(e.cause):undefined;
const err=(e:any)=>({message:String(e?.message??e).replace(/postgres(?:ql)?:\/\/[^\s"\)]+/g,'[REDACTED_DSN]'),code:e?.code,sqlstate:sqlState(e),constraint:e?.cause?.constraint??e?.constraint});
function safeQuery(client:PoolClient){const original=client.query.bind(client) as any;(client as any).query=(input:any,...args:any[])=>{const text=typeof input==='string'?input:input?.text;if(typeof text==='string'){if(/\bpublic\s*\.|"public"\s*\./i.test(text)||/\b(DROP|TRUNCATE)\b/i.test(text)||/\bDELETE\s+FROM\b/i.test(text)&&!/\bWHERE\b/i.test(text))throw Error('QA_FORBIDDEN_SQL');statements.push({text,params:typeof input==='string'?args[0]:input.values});}return original(input,...args);};}
async function connect(){const x=await pool.connect();safeQuery(x);await x.query(`SET search_path TO ${q(ns)},pg_catalog`);return x;}
async function insert(table:string,data:Record<string,unknown>,client=c){const keys=Object.keys(data),row=(await client.query(`INSERT INTO ${q(table)} (${keys.map(q).join(',')}) VALUES (${keys.map((_,i)=>'$'+(i+1)).join(',')}) RETURNING *`,Object.values(data))).rows[0];if(row.id!==undefined)(fixtures[table]??=[]).push(row.id);return row;}
async function runOn(client:PoolClient,fn:()=>Promise<any>,fault?:any){return context.run({db:drizzle(client,{schema:s}),client,fault},fn);}
async function scenario(name:string,fn:()=>Promise<void>){const start=new Date().toISOString();try{if(!created)throw Error('OWN_SCHEMA_NOT_READY');await fn();result.passed++;result.scenarios.push({name,passed:true,start,completed:new Date().toISOString()});}catch(e){result.failed++;result.scenarios.push({name,passed:false,start,error:err(e)});throw e;}}
async function snapshot(shipmentId:number,client=c){const row=(await client.query('SELECT * FROM shipments WHERE id=$1',[shipmentId])).rows;const payments=(await client.query('SELECT * FROM payments WHERE "relatedType"=\'shipment\' AND "relatedId"=$1 ORDER BY id',[shipmentId])).rows;const paymentIds=payments.map(r=>r.id);return {shipments:row,payments,transfers:(await client.query('SELECT * FROM bank_transfers WHERE "paymentId"=ANY($1::int[]) ORDER BY id',[paymentIds])).rows,proofs:(await client.query('SELECT * FROM payment_proof_events WHERE "shipmentId"=$1 ORDER BY id',[shipmentId])).rows,intentsAndStatus:(await client.query('SELECT * FROM shipment_status_events WHERE "shipmentId"=$1 ORDER BY id',[shipmentId])).rows,audits:(await client.query('SELECT * FROM activity_logs WHERE "targetId"=ANY($1::text[]) ORDER BY id',[paymentIds.map(String)])).rows,operations:(await client.query('SELECT * FROM operation_receipts WHERE actor_id=$1 ORDER BY id',[staff])).rows,notifications:(await client.query('SELECT * FROM notifications WHERE "userId"=$1 ORDER BY id',[member])).rows};}
async function seed(label:string){
 const shipment=await insert('shipments',{shipmentNo:'QA_'+ns.slice(-12)+'_'+label,userId:member,warehouseId:warehouse,recipientName:'Synthetic QA',phone:'QA_NOT_PHONE',shippingAddress:'Not a real address',idNumber:'QA_NOT_ID',status:'PENDING_PAYMENT',revision:2,paymentMethod:'TRANSFER'});
 const pkgs=[];for(let i=0;i<2;i++)pkgs.push(await insert('packages',{trackingNumber:'QA_'+ns+'_'+label+'_'+i,productName:'Synthetic source',userId:member,warehouseId:warehouse,shipmentId:shipment.id,status:'IN_SHIPMENT',billingCategory:'express',arrivedBoxesJson:JSON.stringify([{boxNumber:1,type:'express',weight:4}])}));
 const rates=normalizeRateConfig({...DEFAULT_RATE_CONFIG,categories:{...DEFAULT_RATE_CONFIG.categories,express:{name:'海快',description:'Synthetic QA frozen rate fixture',pricingMode:'sea_express',weightRate:52,volumeRate:52}},seaExpress:{...DEFAULT_RATE_CONFIG.seaExpress,minimumCharge:0}});
 const sc=createSeaSettlementContext(pkgs as any,rates,0,1)!;
 const calc=calculateConfirmedSeaSettlement(sc,[{id:'FINAL_QA',packingUnit:'final_packed_unit',measurementStatus:'measured',length:30,width:30,height:30,weight:8,sources:pkgs.map(p=>({packageId:p.id,sourceBoxNumber:1}))}]);
 const snapshot={...calc.breakdown,warehouseSnapshot:{id:warehouse,code:'QA',name:'Synthetic QA',recipient:'Synthetic QA',phone:'QA_NOT_PHONE',postalCode:'',address:'Not a real address'},packingVerification:{source:'warehouse_admin',actorUserId:staff,warehouseId:warehouse,measuredAt:'2026-11-17T00:00:00.000Z',note:'Local synthetic warehouse final packed measurement',confirmedRevision:2}};
 await c.query('UPDATE shipments SET "totalCost"=$1,"totalWeight"=$2,"totalCbm"=$3,"totalCai"=$4,"packageCount"=2,"breakdownJson"=$5 WHERE id=$6',[calc.totalCost,calc.totalActualWeight,calc.totalCbm,calc.totalVolumetricCai,JSON.stringify(snapshot),shipment.id]);
 const persisted=(await c.query('SELECT * FROM shipments WHERE id=$1',[shipment.id])).rows[0];expect(assertSeaSettlementReady(persisted)?.finalTotal).toBe(calc.totalCost);
 result.fixtureEvidence??=[];result.fixtureEvidence.push({label,shipmentId:shipment.id,packageIds:pkgs.map(p=>p.id),amount:calc.totalCost,aggregates:{weight:persisted.totalWeight,cbm:persisted.totalCbm,cai:persisted.totalCai},packingVerification:snapshot.packingVerification,snapshotHash:hash(JSON.stringify(snapshot)),originalSettlementValidated:true});
 return {id:shipment.id,amount:calc.totalCost,pkgs};
}
async function reserve(f:any,gateway:'transfer'|'ecpay'='transfer'){const r=await reserveSeaExpressPayment({relatedType:'shipment',relatedId:f.id,amount:f.amount,merchantTradeNo:'QA_'+ns.slice(-12)+'_'+f.id,paymentMethod:gateway==='transfer'?'transfer':'credit_card',gateway},{role:'MEMBER',id:member});if(!r.handled)throw Error('SEA_NOT_HANDLED');(fixtures.payments??=[]).push(r.value.payment.id);if(r.value.transfer)(fixtures.bank_transfers??=[]).push(r.value.transfer.id);f.reservation=r.value;return r.value;}
function ref(f:any){const r=f.reservation;return {...r.identity,paymentId:r.payment.id,merchantTradeNo:r.payment.merchantTradeNo,gateway:r.payment.paymentMethod==='transfer'?'transfer':'ecpay'};}
const proof='https://res.cloudinary.com/v402-local-synthetic/image/upload/proof.jpg';
const memberActor=()=>({role:'MEMBER' as const,id:member});
const staffActor=()=>({role:'STAFF' as const,id:staff,userId:member});
async function submit(f:any,key='submit_'+ns){const input={id:f.id,proofUrl:proof,submissionKey:key,expectedRevision:2,expectedProofEventId:null};const x=await writeShipmentProof(input,memberActor(),'SUBMITTED');return {input,result:x};}

describe.skipIf(!enabled)('V402 bounded real PostgreSQL financial acceptance',()=>{
 beforeAll(async()=>{
  const value=process.env.V394_TEST_DATABASE_URL;if(!value)throw Error('DEDICATED_QA_REQUIRED');const u=new URL(value);if(!['postgres:','postgresql:'].includes(u.protocol)||u.hostname!=='127.0.0.1'||u.port!=='5432'||u.pathname!=='/v394_qa'||u.search||u.hash)throw Error('UNAUTHORIZED_QA_TARGET');
  expect(hash(ddlSource)).toBe(sources.hashes.emptyToHeadDDL);expect(hash(readFileSync(REPO+'/drizzle/schema.ts','utf8'))).toBe(sources.hashes.currentSchema);expect(hash(readFileSync(REPO+'/drizzle/0027_v402_integrated_additive.sql','utf8'))).toBe(sources.hashes.migration0027);
  const exceptions=JSON.parse(readFileSync(R+'/finance-additive-exceptions.json','utf8'));for(const [file,x] of Object.entries(exceptions.exceptions) as any)expect(seam.loaded[file]).toBe(x.testedSha256);
  for(const [file,h] of Object.entries(seam.loaded))expect(hash(readFileSync(REPO+'/'+file,'utf8'))).toBe(h);
  for(const fn of [writeShipmentProof,approveShipmentProof,reserveSeaExpressPayment,approveSeaExpressPayment,assertSeaSettlementReady,lockSeaExpressFinancialContext,calculateConfirmedSeaSettlement])expect(vi.isMockFunction(fn)).toBe(false);
  pool=new Pool({connectionString:value,ssl:false,max:5,connectionTimeoutMillis:5000,options:'-c statement_timeout=20000 -c lock_timeout=10000'});c=await connect();
  await c.query("SELECT pg_advisory_lock(hashtext('v394:test-global'))");globalLock=true;await c.query("SELECT pg_advisory_lock(hashtext('v402:pg-financial-owner'))");ownerLock=true;
  result.locks={global:'v394:test-global',owner:'v402:pg-financial-owner',sessionLocksAcquired:true};
  result.target.actual=(await c.query("SELECT current_database() AS database,host(inet_server_addr()) AS host,inet_server_port() AS port,current_user AS role,current_setting('server_version') AS version,pg_backend_pid() AS pid")).rows[0];expect(result.target.actual).toMatchObject({database:'v394_qa',host:'127.0.0.1',port:5432});
  await c.query('BEGIN');try{await c.query(`CREATE SCHEMA ${q(ns)}`);const raw=ddlSource.replaceAll('"public".',q(ns)+'.').split('--> statement-breakpoint').map(x=>x.trim()).filter(Boolean);const fk=(x:string)=>/^ALTER TABLE .* ADD CONSTRAINT .* FOREIGN KEY /s.test(x);for(const text of [...raw.filter(x=>!fk(x)),...raw.filter(fk)])await c.query(text);await c.query('COMMIT');created=true;result.ddl={sourceHash:hash(ddlSource),schemaHash:sources.hashes.currentSchema,migration0027Hash:sources.hashes.migration0027,onlyPublicSchemaMapping:true,originalStatementsUnchanged:true,onlyExistingForeignKeysDeferredUntilIndexes:true,formalMigrationApplied:false};}catch(e){await c.query('ROLLBACK');throw e;}
  db=drizzle(c,{schema:s});
  seam.getDb.mockImplementation(async()=>{
   const state=context.getStore();const base=state?.db??db;
   if(!state?.fault)return base;
   return {transaction:(fn:any)=>base.transaction(async(tx:any)=>{
    const value=await fn(tx);const f=state.fault;
    // End-of-operation append fault is inside the SAME original transaction, before COMMIT.
    const paid=await tx.select().from(s.payments).where(eq(s.payments.id,f.paymentId));const sh=await tx.select().from(s.shipments).where(eq(s.shipments.id,f.shipmentId));const events=await tx.select().from(s.shipmentStatusEvents).where(eq(s.shipmentStatusEvents.shipmentId,f.shipmentId));const proofs=await tx.select().from(s.paymentProofEvents).where(eq(s.paymentProofEvents.shipmentId,f.shipmentId));const transfers=await tx.select().from(s.bankTransfers).where(eq(s.bankTransfers.id,f.transferId));const audit=await tx.select().from(s.activityLogs).where(eq(s.activityLogs.targetId,String(f.paymentId)));
    // approveSeaExpressShipment first opens a read-only routing/reference transaction.
    // Never inject into that transaction: only the later paid write has all canonical state.
    if(paid[0].status!=='paid'){result.rollbackReadOnlyProbeSkipped=true;return value;}
    result.rollbackInflight={payment:paid[0].status,shipment:sh[0].status,revision:sh[0].revision,transfer:transfers[0].status,approvedProofs:proofs.filter((e:any)=>e.eventType==='APPROVED').length,intentState:events.find((e:any)=>e.action==='SEA_FINANCIAL_INTENT')?.metadata?.state,auditCount:audit.length};
    expect(result.rollbackInflight).toMatchObject({payment:'paid',shipment:'PENDING',revision:4,transfer:'approved',approvedProofs:1,intentState:'PAID',auditCount:1});
    await saveOperationReceipt(tx,staff,'package_update',f.validKey,'a'.repeat(64),[f.shipmentId]);await tx.insert(s.activityLogs).values({userId:staff,userEmail:'',action:'V402_QA_OPERATION_APPEND',targetId:String(f.paymentId),details:'Synthetic operation append must roll back'});
    await saveOperationReceipt(tx,staff,'package_update',f.invalidKey,'a'.repeat(64),[0]);return value;
   })};
  });
  member=(await insert('users',{openId:'qa_member_'+ns,name:'Synthetic QA member'})).id;staff=(await insert('users',{openId:'qa_staff_'+ns,name:'Synthetic QA staff'})).id;warehouse=(await insert('warehouses',{code:'QA_'+ns.slice(-12),name:'Synthetic QA warehouse',recipient:'Synthetic QA',phone:'QA_NOT_PHONE',address:'Not a real address'})).id;
  await insert('system_settings',{settingKey:'cloudinary_cloud_name',value:JSON.stringify('v402-local-synthetic')});
  main=await seed('main');await reserve(main);
 },90000);

 it('01 original proof service same-key exact replay emits one SUBMITTED; changed payload conflicts',()=>scenario('01 submit exact replay and changed-payload conflict',async()=>{
  main.submitted=await submit(main);const before=await snapshot(main.id);const replay=await writeShipmentProof(main.submitted.input,memberActor(),'SUBMITTED');expect(replay.operation.outcome).toBe('REPLAYED');expect(await snapshot(main.id)).toEqual(before);
  await expect(writeShipmentProof({...main.submitted.input,proofUrl:proof.replace('proof.jpg','different.jpg')},memberActor(),'SUBMITTED')).rejects.toMatchObject({code:'CONFLICT'});expect(await snapshot(main.id)).toEqual(before);
  expect(before.proofs.filter(r=>r.eventType==='SUBMITTED')).toHaveLength(1);expect(before.shipments[0]).toMatchObject({status:'AWAITING_REVIEW',revision:3});result.submission={service:'writeShipmentProof',originalTransaction:true,getDbSeamRealPG:true,key:main.submitted.input.submissionKey,proofEventId:main.submitted.result.proofEventId,submittedCount:1,exactReplayReadOnly:true,changedPayload:'CONFLICT'};
 }),45000);

 it('02 distinct real backend connections canonical approve captured proof/revision: one winner one CONFLICT; read-only replay; server namespace',()=>scenario('02 two-connection manual CAS and server provider namespace',async()=>{
  if(!main.submitted)throw Error('SCENARIO_1_DEPENDENCY');
  const a=await connect(),b=await connect(),blocker=await connect();const pids=[(await a.query('SELECT pg_backend_pid() pid')).rows[0].pid,(await b.query('SELECT pg_backend_pid() pid')).rows[0].pid];expect(pids[0]).not.toBe(pids[1]);const input={id:main.id,expectedRevision:3,expectedProofEventId:main.submitted.result.proofEventId};
  try{
   await blocker.query('BEGIN');await blocker.query('SELECT id FROM shipments WHERE id=$1 FOR UPDATE',[main.id]);
   const pending=[a,b].map((client,i)=>runOn(client,()=>approveShipmentProof({...input,operationKey:'approve_'+ns+'_'+i},staffActor())).then(value=>({ok:true,value,index:i}),e=>({ok:false,error:err(e),index:i})));
   let waiting=false;for(let i=0;i<150;i++){const rows=(await c.query('SELECT pid,wait_event_type FROM pg_stat_activity WHERE pid=ANY($1::int[])',[pids])).rows;if(rows.length===2&&rows.every(r=>r.wait_event_type==='Lock')){waiting=true;break;}await new Promise(r=>setTimeout(r,20));}expect(waiting).toBe(true);await blocker.query('COMMIT');const outcomes=await Promise.all(pending);expect(outcomes.filter(r=>r.ok)).toHaveLength(1);expect(outcomes.filter(r=>!r.ok).map((r:any)=>r.error.code)).toEqual(['CONFLICT']);
   const winner=outcomes.find(r=>r.ok)!;const after=await snapshot(main.id);expect(after.proofs.filter(r=>r.eventType==='APPROVED')).toHaveLength(1);expect(after.payments[0].status).toBe('paid');expect(after.transfers[0].status).toBe('approved');expect(after.shipments[0]).toMatchObject({status:'PENDING',revision:4});expect(after.intentsAndStatus.find(r=>r.action==='SEA_FINANCIAL_INTENT')?.metadata.state).toBe('PAID');expect(after.audits).toHaveLength(1);
   const replay=await approveShipmentProof({...input,operationKey:'approve_'+ns+'_'+winner.index},staffActor());expect(replay.operation.outcome).toBe('REPLAYED');expect(await snapshot(main.id)).toEqual(after);
   result.twoConnectionCAS={backendPids:pids,bothObservedWaitingOnParentLock:true,outcomes,winners:1,conflicts:1,capturedRevision:3,capturedProofEventId:input.expectedProofEventId,approvedCount:1,exactReplayReadOnly:true,amountSourceMeasurementInvoiceGuards:'original unmocked services and actual own-schema SQL'};
  }finally{await blocker.query('ROLLBACK');blocker.release();a.release();b.release();}
  // Attached original-key namespace assertion, not a fourth scenario.
  const f=await seed('namespace');const p=await insert('payments',{merchantTradeNo:'TRANSFER-QA_'+ns.slice(-12)+'_namespace',userId:member,relatedType:'shipment',relatedId:f.id,amount:String(f.amount),paymentMethod:'transfer'});const oldKey='provider_paid_1';expect(proofKeySchema.safeParse(oldKey).success).toBe(true);const old=await submit(f,oldKey);await writeShipmentProof({id:f.id,operationKey:'reject_'+ns,expectedRevision:3,expectedProofEventId:old.result.proofEventId,reasonCode:'UNREADABLE',customerReason:'Synthetic QA needs a clear proof'},staffActor(),'REJECTED');
  const r=await reserveSeaExpressPayment({relatedType:'shipment',relatedId:f.id,amount:f.amount,merchantTradeNo:'QA_CALLBACK_'+ns.slice(-12),paymentMethod:'credit_card',gateway:'ecpay',existingPaymentId:p.id},memberActor());if(!r.handled)throw Error('SEA_NOT_HANDLED');f.reservation=r.value;
  const beforeServerAttempt=await snapshot(f.id);await expect(writeShipmentProof({id:f.id,submissionKey:'service:provider_paid:'+p.id,proofUrl:proof,expectedRevision:4,expectedProofEventId:old.result.proofEventId},memberActor(),'SUBMITTED')).rejects.toMatchObject({code:'PRECONDITION_FAILED'});expect(await snapshot(f.id)).toEqual(beforeServerAttempt);
  const serverKey='service:provider_paid:'+p.id;expect(proofKeySchema.safeParse(serverKey).success).toBe(false);const evidence={kind:'verified_provider' as const,providerTradeNo:'SYNTHETIC_QA_TRADE_'+ns.slice(-12),amount:f.amount};const callback=await approveSeaExpressPayment(ref(f),{role:'VERIFIED_PROVIDER',userId:member},evidence);expect(callback.handled&&callback.value.replayed).toBe(false);const after=await snapshot(f.id);const serverReceipt=after.proofs.find(r=>r.operationKey===serverKey);expect(serverReceipt).toMatchObject({eventType:'APPROVED',actorUserId:null});expect(after.proofs.find(r=>r.operationKey===oldKey)?.eventType).toBe('SUBMITTED');const again=await approveSeaExpressPayment(ref(f),{role:'VERIFIED_PROVIDER',userId:member},evidence);expect(again.handled&&again.value.replayed).toBe(true);expect(await snapshot(f.id)).toEqual(after);
  result.providerNamespace={oldMemberKey:oldKey,serverKey,memberKeyAccepted:true,serverKeyRejectedByMemberSchema:true,memberActualServiceServerKeyAttempt:'PRECONDITION_FAILED',memberDeniedAttemptReadOnly:true,receiptActor:null,approvedCount:after.proofs.filter(r=>r.eventType==='APPROVED').length,syntheticCallbackOnly:true,exactCallbackReplayReadOnly:true};
 }),60000);

 it('03 late operation append real PG CHECK failure rolls back all canonical financial writes in the same transaction',()=>scenario('03 constraint failure atomic financial rollback',async()=>{
  const f=await seed('rollback');const r=await reserve(f);const sub=await submit(f,'submit_rollback_'+ns);const before=await snapshot(f.id);const fault={shipmentId:f.id,paymentId:r.payment.id,transferId:r.transfer!.id,validKey:'valid_rollback_'+ns,invalidKey:'invalid_rollback_'+ns};let caught:any;
  try{await runOn(c,()=>approveShipmentProof({id:f.id,operationKey:'approve_rollback_'+ns,expectedRevision:3,expectedProofEventId:sub.result.proofEventId},staffActor()),fault);}catch(e){caught=e;}
  result.injectedFailure=err(caught);expect(sqlState(caught)).toBe('23514');expect(await snapshot(f.id)).toEqual(before);result.rollback={failure:err(caught),failureStage:'original service completed inside real tx; operation append violates existing v402_operation_receipt_check before COMMIT',originalCanonicalWritesObservedBeforeFailure:result.rollbackInflight,shipment:true,payment:true,transfer:true,proof:true,intent:true,audit:true,operationReceipt:true,notifications:true,wholeRowsExactlyEqualBeforeAfter:true};
  const after=await snapshot(f.id);writeFileSync(OUT+'/rollback-whole-row-evidence.json',JSON.stringify({schema:ns,before,after},null,2)+'\n');result.rollback.beforeHash=hash(JSON.stringify(before));result.rollback.afterHash=hash(JSON.stringify(after));
 }),45000);

 afterAll(async()=>{
  try{if(c){await c.query('ROLLBACK');if(created){
   const deletions:any[]=[];const del=async(table:string,where:string,values:any[])=>{const r=await c.query(`DELETE FROM ${q(table)} WHERE ${where}`,values);deletions.push({table,where,exactSyntheticIds:values,deleted:r.rowCount});};
   await c.query('BEGIN');try{
    // Parent IDs are recorded only from this nonce schema's inserted synthetic fixtures.
    const users=[member,staff].filter(Boolean),shipments=ids('shipments'),paymentIds=ids('payments');
    await del('notification_outbox','"userId"=ANY($1::int[])',[users]);await del('notifications','"userId"=ANY($1::int[])',[users]);await del('payment_proof_events','"shipmentId"=ANY($1::int[])',[shipments]);await del('shipment_status_events','"shipmentId"=ANY($1::int[])',[shipments]);await del('activity_logs','"userId"=ANY($1::int[])',[users]);await del('operation_receipts','actor_id=ANY($1::int[])',[users]);
    for(const table of ['bank_transfers','payments','packages','shipments','system_settings','warehouses','users'])await del(table,'id=ANY($1::int[])',[ids(table)]);
    const remaining:any={};const counts:any={};for(const table of Object.values(head.tables) as any){const n=(await c.query(`SELECT count(*)::int n FROM ${q(table.name)}`)).rows[0].n;counts[table.name]=n;if(n)remaining[table.name]=n;}expect(remaining).toEqual({});await c.query('COMMIT');result.cleanup={success:true,deletions,tableCounts:counts,remainingFixtureRows:remaining,retainedEmptySchema:ns,tables:Object.keys(counts).length,drop:false,truncate:false,publicAccess:false};
   }catch(e){await c.query('ROLLBACK');throw e;}
  }else result.cleanup={success:true,noCommittedSchema:true};}}
  catch(e){result.cleanup={success:false,error:err(e),retainedSchema:ns};result.failed++;}
  finally{
   if(c){if(ownerLock){result.ownerLockReleased=(await c.query("SELECT pg_advisory_unlock(hashtext('v402:pg-financial-owner')) AS unlocked")).rows[0].unlocked;}if(globalLock){result.globalLockReleased=(await c.query("SELECT pg_advisory_unlock(hashtext('v394:test-global')) AS unlocked")).rows[0].unlocked;}c.release();}if(pool)await pool.end();
   result.runtimeLoadedSourceHashes=seam.loaded;result.originalWithTransaction={verbatimSource:seam.transactionSource,sha256:seam.transactionSourceHash,getDbOnlySeam:true};result.runtimeSourceIntegrity=Object.entries(seam.loaded).map(([file,h])=>({file,sha256:h,unchangedAfter:hash(readFileSync(REPO+'/'+file,'utf8'))===h}));result.sourceHashes={schema:hash(readFileSync(REPO+'/drizzle/schema.ts','utf8')),migration0027:hash(readFileSync(REPO+'/drizzle/0027_v402_integrated_additive.sql','utf8')),test:hash(readFileSync(REPO+'/server/v402-pg-financial-postgres.test.ts','utf8')),runner:hash(readFileSync(R+'/run_isolated_postgres.py','utf8')),preload:hash(readFileSync(R+'/isolated-postgres.preload.cjs','utf8'))};
   result.sqlEvidence={statements:statements.length,publicQualified:statements.filter(x=>/\bpublic\s*\.|"public"\s*\./i.test(x.text)).length,dropTruncate:statements.filter(x=>/\b(DROP|TRUNCATE)\b/i.test(x.text)).length,unconditionalDelete:statements.filter(x=>/\bDELETE\s+FROM\b/i.test(x.text)&&!/\bWHERE\b/i.test(x.text)).length};result.success=result.passed===3&&result.failed===0&&result.cleanup?.success===true&&result.globalLockReleased===true&&result.ownerLockReleased===true&&result.runtimeSourceIntegrity.every((x:any)=>x.unchangedAfter);
   writeFileSync(OUT+'/executed-statements.json',JSON.stringify(statements,null,2)+'\n');writeFileSync(R+'/pg-financial-result.json',JSON.stringify(result,null,2)+'\n');console.log('V402_POSTGRES_FINANCIAL_RESULT '+JSON.stringify({success:result.success,passed:result.passed,total:3,cleanup:result.cleanup?.success,schema:ns}));
  }
 },90000);
});

import * as tutorialRules from '../shared/logisticsTutorial';
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { z } from "zod";
import * as proof from "../shared/paymentProof";
import * as mallShared from "../shared/mall";
import { mallAdminInputs, wishlistInputs } from "../shared/mall";
import * as history from "./services/paymentProofHistory";
import * as guidance from '../shared/shipmentCustomerGuidance';
import * as freshnessRules from '../shared/shipmentFreshness';
import * as pointsMath from './services/shipmentPointsMath';
import * as cashMath from './services/cashWalletMath';
import * as protectionRules from '../shared/transportProtectionService';
import * as cancellationFence from './services/shipmentCancellationFence';
import * as refundGuard from './services/paymentRefund';
import * as cashFunding from './services/cashWalletFunding';
import * as integerPricing from './services/integerCheckoutPricing';
import * as schema from "../drizzle/schema";
import { cashWalletOperations } from '../drizzle/cashWalletSchema';
import * as orm from "drizzle-orm";
import { BFSqlite } from "./v402-bf-sqlite-adapter";
import { readShipmentFreshness } from "./services/shipmentFreshness";
const io = vi.hoisted(() => ({ getDb: vi.fn(), getUserPermissions: vi.fn(), getPaymentById:vi.fn(), getShipmentsByIds:vi.fn() }));
vi.mock("./db", () => new Proxy(io,{get:(target,key)=>key==='then'?undefined:Reflect.get(target,key)??(()=>{throw Error('CF_REAL_DB_FORBIDDEN:'+String(key));})}));
vi.mock("./_core/env",()=>({ENV:{}}));
import * as core from "./_core/trpc";
const require = createRequire(import.meta.url);
const fail = (..._args:unknown[]):never => { throw Error("CF_EXTERNAL_OR_UNMOCKED_IO_FORBIDDEN"); };
const inert = new Proxy({}, {get:(_target,key)=>key==='then'?undefined:fail});
// Load unmodified schema declarations from candidate source; no provider module or schema stub.
function actualSchema(path: string, name: string) {
  const source=ts.createSourceFile(path,readFileSync(new URL(path,import.meta.url),'utf8'),ts.ScriptTarget.ES2022,true);
  const declarations=source.statements.filter(ts.isVariableStatement).filter(statement => statement.declarationList.declarations.some(d=>ts.isIdentifier(d.name)&&[name,'id','key','qty'].includes(d.name.text)));
  const text=declarations.map(statement=>statement.getFullText(source)).join('\n')+'\nmodule.exports='+name+';';
  const module={exports:{} as any};
  runInNewContext(ts.transpileModule(text,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText,{module,exports:module.exports,z});
  return module.exports;
}
function load(path:string,imports:Record<string,unknown>) {
  const module={exports:{} as any};
  const pure: Record<string, unknown> = {'../../shared/shipmentFreshness':freshnessRules,'./shipmentPointsMath':pointsMath,'./cashWalletMath':cashMath,'./cashWalletFunding':cashFunding,'./integerCheckoutPricing':integerPricing,'./shipmentCancellationFence':cancellationFence,'./paymentRefund':refundGuard};
  const mountOnly = ['../../services/adminShipmentRefund','../services/mallPurchaseDetail','../services/mallDeductions','../services/mallDeductionRead','../services/mallCheckoutPayment','../services/mallCampaignReceipt','../services/mallCheckoutRefund','./cashWalletFunding','./seaExpressFunding','./shipmentCancellationFence','./paymentRefund','./shipmentCouponFunding','./warehouseCompletion','./transportProtectionOriginalBridge'];
  for (const [id,value] of Object.entries(pure)) if (!Object.hasOwn(imports,id)) imports[id]=value;
  for (const id of mountOnly) if (!Object.hasOwn(imports,id)) imports[id]=inert;
  if (path==='server/routers/mall.ts') { imports['../services/mallCheckoutPayment']={mallCheckoutPayments:inert,mallPaymentInputs:actualSchema('./services/mallCheckoutPayment.ts','mallPaymentInputs')}; imports['../services/mallDeductions']={mallDeductions:inert,mallDeductionInputs:actualSchema('./services/mallDeductions.ts','mallDeductionInputs')}; }
  if (path==='server/routers/mallAdmin.ts') imports['../services/mallCheckoutRefund']={mallRefundInputs:actualSchema('./services/mallCheckoutRefund.ts','mallRefundInputs')};
  if (path==='server/routers/admin/index.ts') {
    imports['./starBossFeatures']=load('server/routers/admin/starBossFeatures.ts',{zod:{z},'@trpc/server':require('@trpc/server'),'../../_core/trpc':core,'../../services/adminStarBossFeatures':inert});
    imports['../../services/transportProtectionAdminItems']=load('server/services/transportProtectionAdminItems.ts',{'@trpc/server':require('@trpc/server'),'../db':imports['../../db'],'../../shared/transportProtectionService':protectionRules});
  }
  const code=ts.transpileModule(readFileSync(new URL('./'+path.replace(/^server\//,''),import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true}}).outputText;
  runInNewContext(code,{module,exports:module.exports,console,Date,URL,Set,Map,Error,JSON,process:{env:{}},fetch:fail,require:(id:string)=>{if(Object.hasOwn(imports,id))return imports[id];throw Error('CF_UNMOCKED_IMPORT:'+id);}});
  return module.exports;
}
function fixture(actorRole='admin') {
  // Independently seeded persistent actor rows; caller context never writes this DB.
  // This uses the existing bounded SQLite SQL adapter, not PostgreSQL evidence.
  const actorDb=new BFSqlite();
  actorDb.rows.users=[{id:90,role:actorRole,isActive:true,email:null,permissions:[]},{id:91,role:'admin',isActive:true,email:null,permissions:[]},{id:12,role:'user',isActive:true,email:null,permissions:[]}];
  io.getDb.mockResolvedValue(actorDb.db);
  const empty=core.router({});
  const read=vi.fn(async()=>({data:[],total:0}));
  const list=vi.fn(async(_input:unknown)=>({data:[{id:8,userId:2,status:'SHIPPED',revision:4}],total:31,page:2,limit:20}));
  const detail=vi.fn(async(_input:unknown)=>({id:8,userId:2,status:'SHIPPED',revision:4,packages:[],proofReview:{displayState:'UNKNOWN'}}));
  const reject=vi.fn(async(_input:unknown)=>({success:true})),cancel=vi.fn(async(_input:unknown)=>({cancelled:[8],skipped:[]})),updateStatus=vi.fn(async(_input:unknown)=>({success:true}));
  const original=core.router({list:core.adminProcedure.input(z.any()).query(({input})=>list(input)),getById:core.adminProcedure.input(z.any()).query(({input})=>detail(input)),reject:core.adminProcedure.input(z.any()).mutation(({input})=>reject(input)),batchCancel:core.adminProcedure.input(z.any()).mutation(({input})=>cancel(input)),updateStatus:core.adminProcedure.input(z.any()).mutation(({input})=>updateStatus(input))});
  const transfer=vi.fn(async(..._args:unknown[])=>({success:true,operation:proof.paymentOperation('REPLAYED')}));
  const receipt=vi.fn(async(..._args:unknown[])=>({state:'unconfirmed'}));
  const enrich=vi.fn(async(rows:unknown[])=>rows.map(row=>({...row as object,revision:4,proofReview:{proofEventId:18}})));
  const fresh=vi.fn(async(_db:unknown,rows:unknown[])=>({data:rows.map(row=>({...row as object,logisticsLastChangedAt:null,dataReadAt:'2026-11-17T00:00:00.000Z'})),dataReadAt:'2026-11-17T00:00:00.000Z'}));
  const claim=vi.fn(async()=>({state:'unconfirmed'}));
  const bank=vi.fn(async()=>({id:7,userId:2,status:'reviewing'}));
  const db=new Proxy({listBankTransfers:vi.fn(async()=>({data:[{id:7}],total:61,page:3})),getBankTransferById:bank,getUserPermissions:io.getUserPermissions},{get:(target,key)=>key==='then'?undefined:Reflect.get(target,key)??fail});
  const admin=load('server/routers/admin/index.ts',{
    '../../services/logisticsTutorial':load('server/services/logisticsTutorial.ts',{'@trpc/server':require('@trpc/server'),'drizzle-orm':orm,'../../drizzle/schema':schema,'../db':db,'../../shared/logisticsTutorial':tutorialRules}),'../../../shared/logisticsTutorial':tutorialRules,
    zod:{z},'@trpc/server':require('@trpc/server'),'../../_core/trpc':core,'../../db':db,
    './users':{usersRouter:empty},'./packages':{packagesRouter:empty},'./shipments':{shipmentsRouter:original},'./line':{lineBroadcastRouter:empty},'./dataOps':{dataOpsRouter:empty},'./finance':{financeRouter:{invoices:empty},updateSeaFinancePayment:fail,autoInvoiceSeaFinancePayment:fail},'../adminReconciliation':{adminReconciliationRouter:empty},'../warehouses':{warehouseExceptionsRouter:empty},
    '../../../shared/paymentProof':proof,'../../services/seaExpressFinancialGuard':inert,'../../services/clientFeatureFlags':inert,'../../services/remoteDeliverySettings':inert,'../../services/homeAnnouncement':inert,
    '../../services/transferProofOperations':{transferProofOperation:transfer},'../../services/paymentProofReceipt':{paymentProofReceipt:receipt},'../../services/lineDiagnostics':{lineLogInput:z.object({page:z.number().default(1)}),lineOutboxInput:z.object({page:z.number().default(1)}),listSafeLinePushLogs:read,listSafeLineOutbox:read},'../../services/shipmentFreshness':{readShipmentFreshness:fresh},'../../services/mallCore':{database:async()=>({})},'../../services/v402CFReads':{enrichTransferReviews:enrich,readTransferReceipt:(id:number,input:unknown)=>receipt(id,input),transferReceiptInput:z.object({id:z.number().int().positive(),key:proof.proofKeySchema}).strict(),claimUpdateReceipt:claim,claimUpdateReceiptInput:z.object({packageId:z.number().positive(),requestId:z.string().min(8)}).strict()},
    '../../db/content':inert,'../../linePush':inert,'../../services/email':inert,'../../storage':inert,'../../services/autoInvoice':inert,'../../services/amego':inert,'../../utils/logger':inert,'./shared':{DEFAULT_DISCLAIMER_CLAUSES:[],FURNITURE_STATUS_LABELS:{},SHIPMENT_STATUS_MESSAGES:{},SHIPMENT_STATUS_LABELS:{}},
  }).adminRouter;
  const wish=vi.fn(async()=>null);
  // Actual pure receipt helpers: no connection/transaction opener; unknown imports remain denied.
  const cartReceipt=load('server/services/v414CartOperationReceipt.ts',{'node:crypto':require('node:crypto'),'drizzle-orm':orm,'@trpc/server':require('@trpc/server'),'../../drizzle/schema':schema,'../../shared/mall':mallShared});
  const mall=load('server/routers/mall.ts',{'../_core/trpc':core,'../../shared/mall':mallShared,'../../shared/warehouse':inert,'drizzle-orm':orm,'../../drizzle/schema':schema,'../services/mallCore':inert,'../services/mallQueries':inert,'../services/mallCommerce':inert,'../services/mallPayments':inert,'../services/mallReturns':inert,'../services/mallProcurementPolicy':inert,'../services/mallWishlist':{wishlistInputs,getWishlistEntry:wish},zod:{z},'../../shared/paymentProof':proof,'../services/paymentProofReceipt':{paymentProofReceipt:receipt},'../services/v414CartOperationReceipt':cartReceipt}).mallRouter;
  // Unrelated read service is mount-only here; any invocation must still fail closed.
  const mallAdmin=load('server/routers/mallAdmin.ts',{'../_core/trpc':core,'../../shared/mall':{mallAdminInputs},'../services/mallCore':inert,'../services/mallQueries':inert,'../services/mallCommerce':inert,'../services/mallPayments':inert,'../services/mallFulfillment':inert,'../services/mallReturns':inert,'../services/mallProcurementPolicy':inert,'../services/mallInvoice':inert,'./mallProductAdmin':{mallProductAdminProcedures:{}},'../services/mallPricing':inert,'../services/mallProcurementProgress':inert,'../services/mallItemProgressResult':{itemProgressResult:fail},zod:{z},'../../shared/paymentProof':proof,'../services/paymentProofReceipt':{paymentProofReceipt:receipt}}).mallAdminRouter;
  const root=core.router({admin,mall,mallAdmin});
  const caller=(role='admin',id=90):any=>root.createCaller({user:{id,role,email:null},req:{} as any,res:{} as any} as any);
  return {actorDb,caller,read,list,detail,reject,cancel,updateStatus,transfer,receipt,enrich,fresh,claim,wish,bank};
}
const conditions={id:7,operationKey:'cf_review_001',expectedRevision:4,expectedProofEventId:18,expectedTransfer:{status:'reviewing' as const,receiptImageUrl:'https://fixture.test/proof.jpg',reviewedAt:null,updatedAt:'2026-11-17T00:00:00.000Z'}};
beforeEach(()=>{vi.clearAllMocks();io.getUserPermissions.mockResolvedValue([]);});
describe('CF actual current caller mount',()=>{
 it('approve and reject forward full original CAS/key exactly to existing transfer service with authenticated actor',async()=>{const f=fixture();const r=await f.caller().admin.transfers.approve(conditions);expect(r.operation).toEqual(proof.paymentOperation('REPLAYED'));expect(f.transfer).toHaveBeenCalledWith(conditions,{id:90,role:'STAFF'},'APPROVED');const reject={...conditions,reasonCode:'UNREADABLE',customerReason:'請補清楚憑證'};await f.caller().admin.transfers.reject(reject);expect(f.transfer).toHaveBeenLastCalledWith(reject,{id:90,role:'STAFF'},'REJECTED');expect(f.transfer).toHaveBeenCalledTimes(2);});
 it.each(['operationKey','expectedProofEventId','expectedTransfer'])('old approve missing %s fails before financial service',async(key)=>{const f=fixture(),input:any={...conditions};delete input[key];await expect(f.caller().admin.transfers.approve(input)).rejects.toMatchObject({code:'BAD_REQUEST'});expect(f.transfer).not.toHaveBeenCalled();});
 it('reject old reason or mixed proof upload/actor keys fails closed',async()=>{const f=fixture();for(const input of [{id:7,reason:'old'},{...conditions,reasonCode:'OTHER'},{...conditions,proofUrl:'https://fixture.test/new.jpg'},{...conditions,userId:11}])await expect(f.caller().admin.transfers.reject(input)).rejects.toMatchObject({code:'BAD_REQUEST'});expect(f.transfer).not.toHaveBeenCalled();});
 it.each(['pending','paid','failed','refunded','expired'])('generic payment %s cannot dispatch any writer/provider',async(status)=>{const f=fixture();await expect(f.caller().admin.payments.updateStatus({...conditions,status})).rejects.toMatchObject({code:'PRECONDITION_FAILED'});expect(f.transfer).not.toHaveBeenCalled();expect(f.receipt).not.toHaveBeenCalled();});
 it('transfer list preserves complete filtered total/page and uses true enrich; absent detail NOT_FOUND',async()=>{const f=fixture();expect(await f.caller().admin.transfers.list({page:3,limit:20,status:'reviewing',search:'CF'})).toEqual({data:[{id:7,revision:4,proofReview:{proofEventId:18}}],total:61,page:3});await f.caller().admin.transfers.getById({id:7});expect(f.enrich).toHaveBeenLastCalledWith([{id:7,userId:2,status:'reviewing'}]);f.bank.mockResolvedValueOnce(null as any);await expect(f.caller().admin.transfers.getById({id:8})).rejects.toMatchObject({code:'NOT_FOUND'});});
 it('original transfer receipt is actor/subject/key scoped and returns unconfirmed unchanged',async()=>{const f=fixture();expect(await f.caller().admin.transfers.transferReceipt({id:7,key:'cf_review_001'})).toEqual({state:'unconfirmed'});expect(f.receipt).toHaveBeenCalledWith(90,{id:7,key:'cf_review_001'});expect(f.transfer).not.toHaveBeenCalled();});
 it.each([['user',[]],['user',['line_broadcast']],['user',['packages']],['user',['logs']]])('safe LINE/outbox remains unavailable to scoped role %s %j',async(role,permissions)=>{const f=fixture(role);io.getUserPermissions.mockResolvedValue(permissions);for(const method of ['list','outbox'])await expect(f.caller(role).admin.linePushLogs[method]({})).rejects.toMatchObject({code:'FORBIDDEN'});expect(f.read).not.toHaveBeenCalled();});
 it.each([['admin',[]],['user',['super_admin']]])('safe LINE/outbox preserves existing full access %s %j',async(role,permissions)=>{const f=fixture(role);io.getUserPermissions.mockResolvedValue(permissions);for(const method of ['list','outbox'])expect(await f.caller(role).admin.linePushLogs[method]({})).toEqual({data:[],total:0});expect(f.read).toHaveBeenCalledTimes(2);});
 it('shipments wrapper keeps original permission path/pagination and adds reliable reader projection only',async()=>{const f=fixture('user');io.getUserPermissions.mockResolvedValue(['shipments']);const c=f.caller('user');const r=await c.admin.shipments.list({page:2,limit:20,sort:'waiting_oldest'});expect(r.total).toBe(31);expect(r.page).toBe(2);expect(f.list).toHaveBeenCalledWith({page:2,limit:20,sort:'waiting_oldest'});expect(r.data[0].logisticsLastChangedAt).toBeNull();expect((await c.admin.shipments.getById({id:8})).proofReview.displayState).toBe('UNKNOWN');expect(f.fresh).toHaveBeenCalledTimes(2);});
 it('specialized public reasons delegate only GX original procedures; unselected input, original failure and permission remain unchanged',async()=>{
  const f=fixture(),returned={id:8,returnReason:'內部說明',publicReasonCode:'REVIEW_RETURNED'},cancelled={ids:[8],reason:'原因',publicReasonCode:'CUSTOMER_REQUEST_CANCEL'};
  expect(await f.caller().admin.shipments.reject(returned)).toEqual({success:true});expect(f.reject).toHaveBeenLastCalledWith(returned);
  expect(await f.caller().admin.shipments.batchCancel(cancelled)).toEqual({cancelled:[8],skipped:[]});expect(f.cancel).toHaveBeenLastCalledWith(cancelled);
  await f.caller().admin.shipments.reject({id:8,returnReason:'原因'});await f.caller().admin.shipments.batchCancel({ids:[8],reason:'原因'});
  expect(f.reject).toHaveBeenLastCalledWith({id:8,returnReason:'原因'});expect(f.cancel).toHaveBeenLastCalledWith({ids:[8],reason:'原因'});
  expect(f.reject).toHaveBeenCalledTimes(2);expect(f.cancel).toHaveBeenCalledTimes(2);
  for(const [method,input] of [['reject',{...returned,publicReasonCode:'CUSTOMER_REQUEST_CANCEL'}],['batchCancel',{...cancelled,publicReasonCode:'REVIEW_RETURNED'}]] as const)await expect(f.caller().admin.shipments[method](input)).rejects.toMatchObject({code:'BAD_REQUEST'});
  const {TRPCError}=require('@trpc/server');f.reject.mockRejectedValueOnce(new TRPCError({code:'PRECONDITION_FAILED',message:'original financial guard'}));f.cancel.mockRejectedValueOnce(new TRPCError({code:'CONFLICT',message:'original revision guard'}));
  await expect(f.caller().admin.shipments.reject(returned)).rejects.toMatchObject({code:'PRECONDITION_FAILED',message:'original financial guard'});await expect(f.caller().admin.shipments.batchCancel(cancelled)).rejects.toMatchObject({code:'CONFLICT',message:'original revision guard'});
  f.actorDb.rows.users.find(row=>row.id===90)!.role='user';
  await expect(f.caller('user').admin.shipments.reject(returned)).rejects.toMatchObject({code:'FORBIDDEN'});await expect(f.caller('user').admin.shipments.batchCancel(cancelled)).rejects.toMatchObject({code:'FORBIDDEN'});
  expect(f.reject).toHaveBeenCalledTimes(3);expect(f.cancel).toHaveBeenCalledTimes(3);expect(f.updateStatus).not.toHaveBeenCalled();
 });
 it('claim updateReceipt delegates exact request key and auth actor with no fake operation kind',async()=>{const f=fixture();io.getUserPermissions.mockResolvedValue(['packages']);expect(await f.caller('user',12).admin.packages.updateReceipt({packageId:5,requestId:'cf_claim_001'})).toEqual({state:'unconfirmed'});expect(f.claim).toHaveBeenCalledWith(12,{packageId:5,requestId:'cf_claim_001'});});
 it('mall proof receipt/wishlist use本人; mallAdmin receipt uses unchanged mall_orders permission',async()=>{const f=fixture();expect(await f.caller('user',12).mall.proofReceipt({paymentId:5,key:'cf_mall_001'})).toEqual({state:'unconfirmed'});expect(f.receipt).toHaveBeenCalledWith(12,{kind:'MALL_PAYMENT',id:5},'cf_mall_001');expect(await f.caller('user',12).mall.wishlistEntry({productId:3})).toBeNull();expect(f.wish).toHaveBeenCalledWith(12,{productId:3});io.getUserPermissions.mockResolvedValue(['mall_orders']);await f.caller('user',12).mallAdmin.reviewReceipt({paymentId:5,key:'cf_mall_001'});expect(f.receipt).toHaveBeenLastCalledWith(12,{kind:'MALL_PAYMENT',id:5},'cf_mall_001',true);io.getUserPermissions.mockResolvedValue(['mall_products']);await expect(f.caller('user',12).mallAdmin.reviewReceipt({paymentId:5,key:'cf_mall_001'})).rejects.toMatchObject({code:'FORBIDDEN'});});
 it('new read input rejects foreign owner or arbitrary operation kind before service',async()=>{const f=fixture();for(const input of [{paymentId:5,key:'cf_mall_001',userId:99},{paymentId:5,key:'cf_mall_001',kind:'APPLIED'}])await expect(f.caller('user').mall.proofReceipt(input)).rejects.toMatchObject({code:'BAD_REQUEST'});expect(f.receipt).not.toHaveBeenCalled();});
});

function trueTransfer(db:BFSqlite,sea=false){
 const canonical=vi.fn(async()=>({success:true,id:8,operation:proof.paymentOperation('REPLAYED')}));
 const lifecycle=load('server/services/shipmentLifecycle.ts',{'@trpc/server':require('@trpc/server'),'drizzle-orm':orm,'../../drizzle/schema':schema,'./shipmentCompletion':{validateShipmentStatusSources:async()=>{},persistShipmentNotification:async()=>{}},'../../shared/shipmentCustomerGuidance':guidance});
 const result=load('server/services/transferProofOperations.ts',{'@trpc/server':require('@trpc/server'),'drizzle-orm':orm,'../../drizzle/schema':schema,'./mallCore':{database:async()=>db.db,withTransaction:(fn:any)=>db.transaction(fn),assertUploadUrls:fail},'./shipmentCompletion':{lockShipmentRow:async(tx:any,id:number)=>(await tx.select().from(schema.shipments).where(orm.eq(schema.shipments.id,id)).for('update'))[0]},'./seaExpressFinancialGuard':{lockSeaExpressFinancialContext:async()=>sea?{payments:[{id:1}],transfers:[{id:7}]}:null},'./shipmentLifecycle':lifecycle,'./shipmentProofApproval':{approveShipmentProof:canonical},'./paymentProofHistory':history,'../../shared/paymentProof':proof});
 return {run:result.transferProofOperation as (input:unknown,actor:unknown,action:string)=>Promise<any>,canonical};
}
async function seeded(){const db=new BFSqlite();db.rows[orm.getTableName(cashWalletOperations)]=[];db.columns[orm.getTableName(cashWalletOperations)]=Object.values(orm.getTableColumns(cashWalletOperations)).map(column=>column.name);db.rows.bank_transfers=[{id:7,userId:2,paymentId:null,amount:'400.00',status:'reviewing',receiptImageUrl:conditions.expectedTransfer.receiptImageUrl,reviewedAt:null,updatedAt:conditions.expectedTransfer.updatedAt}];db.rows.payment_proof_events=[{id:18,bankTransferId:7,shipmentId:null,mallPaymentId:null,eventType:'SUBMITTED',proofUrl:conditions.expectedTransfer.receiptImageUrl,originalSubmittedAt:'2026-11-17T00:00:00Z',actorUserId:2,operationKey:'submit_cf_001',requestHash:'a'.repeat(64),createdAt:'2026-11-17T00:00:00Z'}];await db.db.select().from(schema.bankTransfers);await db.db.select().from(schema.paymentProofEvents);return db;}
describe('CF delegates true frozen transfer operation; SQLite bounded SQL not PostgreSQL evidence',()=>{
 it('nonsea unlinked original lawful branch locks transfer, CAS commits once, exact original replay is read-only',async()=>{const db=await seeded(),s=trueTransfer(db);const a=await s.run(conditions,{id:90,role:'STAFF'},'APPROVED');expect(a.operation.outcome).toBe('APPLIED');const count=db.rows.payment_proof_events.length;const n=db.calls.length;const b=await s.run(conditions,{id:90,role:'STAFF'},'APPROVED');expect(b.operation.outcome).toBe('REPLAYED');expect(db.rows.payment_proof_events).toHaveLength(count);expect(db.calls.slice(n).every(c=>/^select/i.test(c.sql))).toBe(true);expect(db.calls.some(c=>/bank_transfers.*for update/i.test(c.sql))).toBe(true);expect(db.calls.some(c=>/update "bank_transfers".*"updatedAt" =/i.test(c.sql))).toBe(true);});
 it.each(['status','receiptImageUrl','reviewedAt','updatedAt'])('stale transfer %s conflicts without altering histories or status',async(key)=>{const db=await seeded(),s=trueTransfer(db),before=structuredClone(db.rows);const input={...conditions,expectedTransfer:{...conditions.expectedTransfer,[key]:key==='status'?'pending':key==='receiptImageUrl'?null:'2026-11-16T00:00:00.000Z'}};await expect(s.run(input,{id:90,role:'STAFF'},'APPROVED')).rejects.toMatchObject({code:'CONFLICT'});expect(db.rows).toEqual(before);});
 it('two different original review keys cannot both mutate approved row',async()=>{const db=await seeded(),s=trueTransfer(db);const results=await Promise.allSettled([s.run(conditions,{id:90,role:'STAFF'},'APPROVED'),s.run({...conditions,operationKey:'cf_review_002'},{id:91,role:'STAFF'},'REJECTED')]);expect(results.filter(r=>r.status==='fulfilled')).toHaveLength(1);expect(db.rows.payment_proof_events.filter(r=>r.eventType==='APPROVED')).toHaveLength(1);expect(db.rows.bank_transfers[0].status).toBe('approved');});
 it('append failure rolls back transfer and original proof; no invented receipt',async()=>{const db=await seeded(),s=trueTransfer(db),before=structuredClone(db.rows);db.failTable='payment_proof_events';await expect(s.run(conditions,{id:90,role:'STAFF'},'APPROVED')).rejects.toThrow();expect(db.rows).toEqual(before);});
 it('sea true service forwards original revision/proof/key into sole canonical approval and keeps old reject closed',async()=>{const db=await seeded();db.rows.bank_transfers[0].paymentId=1;db.rows.payments=[{id:1,userId:2,relatedType:'shipment',relatedId:8}];const s=trueTransfer(db,true);await s.run(conditions,{id:90,role:'STAFF'},'APPROVED');expect(s.canonical).toHaveBeenCalledWith({...conditions,id:8},{role:'STAFF',id:90,userId:2});await expect(s.run({...conditions,reasonCode:'OTHER',customerReason:'原因'},{id:90,role:'STAFF'},'REJECTED')).rejects.toMatchObject({code:'PRECONDITION_FAILED'});expect(s.canonical).toHaveBeenCalledOnce();expect(db.calls.every(c=>/^select/i.test(c.sql))).toBe(true);});
});

describe('CF mounted caller to true nonsea linked writer',()=>{
 it('requires shipment revision, rolls late mismatch back, and valid round updates payment/transfer/shipment atomically in bounded transaction',async()=>{
  const db=await seeded();db.rows.bank_transfers[0].paymentId=1;db.rows.payments=[{id:1,userId:2,relatedType:'shipment',relatedId:8,paymentMethod:'transfer',amount:'400.00',status:'pending',paymentDate:null,refundAmount:null}];db.rows.shipments=[{id:8,userId:2,status:'PENDING_PAYMENT',revision:4,totalCost:400,completedAt:null,deliveredAt:null,invoiceStatus:null,invoiceNumber:null,shipmentNo:'CF-008'}];
  await db.db.select().from(schema.payments);await db.db.select().from(schema.shipments);
  const svc=trueTransfer(db),f=fixture();f.transfer.mockImplementation(svc.run as any);const before=structuredClone(db.rows);
  await expect(f.caller().admin.transfers.approve({...conditions,expectedRevision:3})).rejects.toMatchObject({code:'CONFLICT'});expect(db.rows).toEqual(before);
  const result=await f.caller().admin.transfers.approve(conditions);expect(result.operation.outcome).toBe('APPLIED');expect(db.rows.payments[0].status).toBe('paid');expect(db.rows.bank_transfers[0].status).toBe('approved');expect(db.rows.shipments[0]).toMatchObject({status:'PENDING',revision:5});
  expect(db.rows.payment_proof_events.filter(e=>e.eventType==='APPROVED')).toHaveLength(1);const n=db.calls.length;expect((await f.caller().admin.transfers.approve(conditions)).operation.outcome).toBe('REPLAYED');expect(db.calls.slice(n).every(c=>/^select/i.test(c.sql))).toBe(true);expect(svc.canonical).not.toHaveBeenCalled();
 });
});

describe('CF additional exact bank review receipts and permission regressions',()=>{
 it('true nonsea REJECTED keeps original proof and public reason once; changed same key or actor cannot replay',async()=>{const db=await seeded(),svc=trueTransfer(db),f=fixture();f.transfer.mockImplementation(svc.run as any);const input={...conditions,reasonCode:'UNREADABLE',customerReason:'請補清楚憑證'};const a=await f.caller().admin.transfers.reject(input);expect(a.operation.outcome).toBe('APPLIED');expect(db.rows.bank_transfers[0]).toMatchObject({status:'rejected',receiptImageUrl:conditions.expectedTransfer.receiptImageUrl,rejectReason:input.customerReason});expect(db.rows.payment_proof_events.map(e=>e.eventType)).toEqual(['SUBMITTED','REJECTED']);const n=db.calls.length;expect((await f.caller().admin.transfers.reject(input)).operation.outcome).toBe('REPLAYED');expect(db.calls.slice(n).every(c=>/^select/i.test(c.sql))).toBe(true);await expect(f.caller().admin.transfers.reject({...input,customerReason:'不同原因'})).rejects.toMatchObject({code:'CONFLICT'});await expect(f.caller('admin',91).admin.transfers.reject(input)).rejects.toMatchObject({code:'CONFLICT'});expect(db.rows.payment_proof_events).toHaveLength(2);});
 it('actual appended proof insert occurs before failing transfer update and transaction restores all persisted rows',async()=>{const db=await seeded(),svc=trueTransfer(db),before=structuredClone(db.rows),native=db.db.update.bind(db.db);db.db.update=((table:any)=>{if(orm.getTableName(table)==='bank_transfers')throw Error('CF_TRANSFER_UPDATE_FAILURE');return native(table);}) as typeof db.db.update;await expect(svc.run(conditions,{id:90,role:'STAFF'},'APPROVED')).rejects.toThrow('CF_TRANSFER_UPDATE_FAILURE');expect(db.calls.some(c=>/^insert into "payment_proof_events"/i.test(c.sql))).toBe(true);expect(db.rows).toEqual(before);expect(db.rollbacks).toBe(1);});
 it.each(['payments','packages','logs','mall_orders'])('transfers original permission does not inherit %s',async(permission)=>{const f=fixture('user');io.getUserPermissions.mockResolvedValue([permission]);await expect(f.caller('user').admin.transfers.approve(conditions)).rejects.toMatchObject({code:'FORBIDDEN'});await expect(f.caller('user').admin.transfers.transferReceipt({id:7,key:'cf_proof_001'})).rejects.toMatchObject({code:'FORBIDDEN'});expect(f.transfer).not.toHaveBeenCalled();expect(f.receipt).not.toHaveBeenCalled();});
});

describe('CF persistent actor DB transport regression',()=>{
 it.each(['revoked','disabled'])('captured admin context cannot bypass persistent %s actor',async(state)=>{
  const f=fixture(),captured=f.caller();
  if(state==='revoked')f.actorDb.rows.users.find(row=>row.id===90)!.role='user';
  else f.actorDb.rows.users.find(row=>row.id===90)!.isActive=false;
  await expect(captured.admin.transfers.approve(conditions)).rejects.toMatchObject({code:'FORBIDDEN'});
  expect(f.transfer).not.toHaveBeenCalled();expect(f.receipt).not.toHaveBeenCalled();
  expect(f.actorDb.calls.some(call=>/from "users"/.test(call.sql))).toBe(true);
 });
});

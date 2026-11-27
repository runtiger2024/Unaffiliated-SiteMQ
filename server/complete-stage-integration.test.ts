import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import express from 'express';
import { createServer, type Server } from 'node:http';
import { TRPCError } from '@trpc/server';
import { PgDialect } from 'drizzle-orm/pg-core';
import { registerCompleteStageAppRoutes } from './routers/completeStageApp';
import { appendOriginalInspectionService, originalInspectionSnapshot } from './services/completeStageInspection';
import { defaultWarehouseConfig } from '../shared/warehouseOperations';
const calls: {user:number;method:string;input:unknown}[]=[];
const actor = {id:7,isActive:true,role:'user'};
const spy = (name:string,input:unknown) => { calls.push({user:actor.id,method:name,input}); return Promise.resolve({state:'CONFIRMED',result:input}); };
let server:Server,base:string;
beforeAll(async()=>{
 const app=express();app.use(express.json({limit:'8mb'}));app.use((req,res,next)=>{if(req.headers.authorization==='Bearer synthetic')Object.assign(req,{appUser:actor});next();});
 registerCompleteStageAppRoutes(app,{ok:(res,value)=>res.json({data:value,error:null,meta:{}}),callerError:(res,e)=>{const code=e instanceof TRPCError?e.code:'INTERNAL_SERVER_ERROR';return res.status({UNAUTHORIZED:401,BAD_REQUEST:400,FORBIDDEN:403,PRECONDITION_FAILED:412}[code as 'BAD_REQUEST']??500).json({data:null,error:{code},meta:{}});}},async ctx=>{
  expect(ctx.user.id).toBe(7);
  return {agentRewards:{getMyStatus:()=>spy('status',null),applyWithdrawal:(v:unknown)=>spy('withdraw',v),getOperationReceipt:(v:unknown)=>spy('receipt',v)},warehouseOperations:{acceptQuote:(v:unknown)=>spy('accept',v)},privateVerification:{createApplication:()=>Promise.reject(new TRPCError({code:'PRECONDITION_FAILED',message:'provider absent'}))}} as never;
 });
 server=createServer(app);await new Promise<void>(r=>server.listen(0,'127.0.0.1',r));base=`http://127.0.0.1:${(server.address() as {port:number}).port}`;
});
afterAll(async()=>{await new Promise<void>(r=>server.close(()=>r()));});
const req=(path:string,body?:unknown,auth=true)=>fetch(base+path,{method:body===undefined?'GET':'POST',headers:{...(auth?{Authorization:'Bearer synthetic'}:{}),...(body===undefined?{}:{'Content-Type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})});
describe('complete stage true isolated Express authenticated adapters (not native)',()=>{
 it('anonymous拒絕before caller, no-store/private',async()=>{calls.length=0;const r=await req('/api/v1/agent-rewards/status',undefined,false);expect(r.status).toBe(401);expect(r.headers.get('cache-control')).toBe('no-store, private');expect(calls).toEqual([]);});
 it('server-resolved original user才可query',async()=>{calls.length=0;const r=await req('/api/v1/agent-rewards/status');expect(r.status).toBe(200);expect(calls).toEqual([{user:7,method:'status',input:null}]);});
 it('提款body actor/money/資格不能注入strict真schema',async()=>{calls.length=0;const r=await req('/api/v1/agent-rewards/withdrawals',{operationKey:'synthetic_operation_1',pointQty:1000,ownerId:99,eligibility:'ELIGIBLE_COMMISSION'});expect(r.status).toBe(400);expect(calls).toEqual([]);});
 it('提款只原key+integer量過caller, no extra generated key',async()=>{calls.length=0;const input={operationKey:'synthetic_operation_2',pointQty:1000};const r=await req('/api/v1/agent-rewards/withdrawals',input);expect(r.status).toBe(200);expect(calls[0]).toEqual({user:7,method:'withdraw',input});});
 it('會員REST不開admin金融receipt',async()=>{calls.length=0;const r=await req('/api/v1/agent-rewards/operation-receipt?operationKey=synthetic_operation_3&kind=PAYMENT');expect(r.status).toBe(400);expect(calls).toEqual([]);});
 it('路徑單號與body不同拒絕before write',async()=>{calls.length=0;const r=await req('/api/v1/shipments/8/quote-accept',{operationKey:'synthetic_operation_4',shipmentId:9,expectedRevision:2,quoteRevision:1,digest:'a'.repeat(64),explicitlyAccepted:true});expect(r.status).toBe(400);expect(calls).toEqual([]);});
 it('最新quote接受只透傳真CAS和本人明示',async()=>{calls.length=0;const input={operationKey:'synthetic_operation_5',shipmentId:8,expectedRevision:2,quoteRevision:1,digest:'b'.repeat(64),explicitlyAccepted:true};const r=await req('/api/v1/shipments/8/quote-accept',input);expect(r.status).toBe(200);expect(calls[0]).toEqual({user:7,method:'accept',input});});
 it('非安全單號或query actor拒絕',async()=>{expect((await req('/api/v1/shipments/9007199254740992/quote-accept',{})).status).toBe(400);expect((await req('/api/v1/agent-rewards/operation-receipt?operationKey=synthetic_operation_6&kind=WITHDRAW&actor=99')).status).toBe(400);});
 it('缺provider仍412不是success/fallback',async()=>{const r=await req('/api/v1/private-verification/applications',{operationKey:'synthetic_operation_7',claimReference:'CLAIM_SYNTHETIC',purchaseReference:'MALL-1',termsVersion:'privacy-1',identity:{country:'TW',identityNumber:'SYNTHETIC-NO-REAL-ID',fullName:'合成人'},bank:{bankCode:'000',accountNumber:'00000000',accountHolderName:'合成人'}});expect(r.status).toBe(412);expect((await r.json()).data).toBeNull();});
});
describe('original package inspection one snapshot for original preview/create',()=>{
 const dialect=new PgDialect();
 const executor=(cfg:unknown)=>({execute:vi.fn(async(q:Parameters<PgDialect['sqlToQuery']>[0])=>{const text=dialect.sqlToQuery(q).sql;return {rows:text.includes('to_regclass')?[{operations:'public.warehouse_operations',notices:'public.notifications',outbox:'public.notification_outbox'}]:text.includes('information_schema.columns')?[{count:12}]:[{dto:cfg}]};})});
 it('no explicit selection leaves legacy path untouched and zero queries',async()=>{const db=executor(null);expect(await originalInspectionSnapshot(db as never,undefined,[1,2],7)).toBeNull();expect(db.execute).not.toHaveBeenCalled();});
 it('50TWD per unique original package, duplicate id no second charge; persisted config terms',async()=>{const config={...defaultWarehouseConfig(),inspectionEnabled:true};const db=executor(config);const snapshot=await originalInspectionSnapshot(db as never,{packageIds:[3,3,5],expectedConfigRevision:1,termsVersion:config.inspectionTermsVersion,authorized:true},[3,5],7);expect(snapshot).toMatchObject({quantity:2,unitMoneyCents:5000,totalMoneyCents:10000,packageIds:[3,5],authorizedBy:7});expect(appendOriginalInspectionService([],snapshot)[0].price).toBe(100);});
 it('foreign package/stale price reject, cannot use whole-order duplicate service',async()=>{const config={...defaultWarehouseConfig(),inspectionEnabled:true};const db=executor(config);await expect(originalInspectionSnapshot(db as never,{packageIds:[3,99],expectedConfigRevision:1,termsVersion:config.inspectionTermsVersion,authorized:true},[3,5],7)).rejects.toThrow();await expect(originalInspectionSnapshot(db as never,{packageIds:[3,5],expectedConfigRevision:2,termsVersion:config.inspectionTermsVersion,authorized:true},[3,5],7)).rejects.toThrow();expect(()=>appendOriginalInspectionService([{id:'warehouse-inspection',name:'duplicate',price:50}],null)).toThrow();});
 it('missing provider does not invent configuration/pricing',async()=>{await expect(originalInspectionSnapshot(executor(null) as never,{packageIds:[3],expectedConfigRevision:1,termsVersion:'x',authorized:true},[3],7)).rejects.toThrow();});
});

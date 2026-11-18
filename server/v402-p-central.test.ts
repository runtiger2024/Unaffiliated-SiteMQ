import { describe, expect, it, vi } from 'vitest';
import { initTRPC, TRPCError } from '@trpc/server';
import { z } from 'zod';
import superjson from 'superjson';
import ts from 'typescript';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import * as schema from '../drizzle/schema';
import * as supplement from '../shared/packageSupplement';
import * as warehouse from '../shared/warehouse';
import * as receipts from './services/operationReceipts';
function load(path:string,imports:Record<string,unknown>){
 const module={exports:{} as any}; const code=ts.transpileModule(readFileSync('/home/ubuntu/piggy-code-review'+path,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true}}).outputText;
 runInNewContext(code,{module,exports:module.exports,console:{log(){},error(){},warn(){}},process:{env:{}},URL,Set,Map,Date,Number,Error,require:(id:string)=>{if(!Object.hasOwn(imports,id))throw Error('V402_P_CENTRAL_UNMOCKED:'+id);return imports[id];}});return module.exports;
}
function claimFixture(){
 const blocked=vi.fn(()=>{throw Error('V402_TRUE_PROVIDER_OR_DB_FORBIDDEN');});
 const core=load('/server/_core/trpc.ts',{'@shared/const':{NOT_ADMIN_ERR_MSG:'NOT_ADMIN',UNAUTHED_ERR_MSG:'UNAUTHORIZED'},'@trpc/server':{initTRPC,TRPCError},superjson,'./env':{ENV:{}},'./rateLimiter':{checkRateLimit:blocked,getClientIp:blocked}});
 const pkg={id:7,userId:0,trackingNumber:'OFFLINE-TRACK',productName:'測試商品',claimInfoRevision:3};
 const claim=vi.fn(async()=>({success:true,replayed:false,activityId:91,packageId:7,revision:4,status:'PENDING_INFO'}));
 const submit=vi.fn(async()=>({success:true,replayed:false,activityId:92,packageId:7,revision:4,status:'PENDING_REVIEW',submittedAt:new Date('2026-11-18T00:00:00Z')}));
 const push=vi.fn(async()=>true);
 const getPackage=vi.fn(async()=>pkg);
 const db=new Proxy({getPackageById:getPackage,getAdminUsersWithLine:vi.fn(async()=>[{id:19,lineUserId:'OFFLINE_LINE_TARGET'}])},{get:(target,key)=>Object.hasOwn(target,key)?target[key as keyof typeof target]:blocked});
 const module=load('/server/routers/packages.ts',{'zod':{z},'@trpc/server':{TRPCError},'../_core/trpc':core,'../db':db,nanoid:{nanoid:blocked},'../linePush':{sendLinePush:push,getSiteUrl:vi.fn(async()=>'https://offline.invalid')},'../services/warehouses':{createPackagesWithWarehouse:blocked},'../../shared/warehouse':warehouse,'../services/packageSourceSafety':{deletePackageSourceSafe:blocked,hasPackageSource:()=>false,updateMemberClaimInfoSourceSafe:blocked,updateMemberPackageSourceSafe:blocked},'../../shared/packageSupplement':supplement,'../services/operationReceipts':{canonicalRequestHash:receipts.canonicalRequestHash,getOperationResult:blocked},'../services/memberOnboarding':{recordFirstPrealert:blocked},'../services/claimQueue':{requestMemberClaim:claim,submitMemberClaim:submit}});
 return {caller:module.packagesRouter.createCaller({user:{id:37,openId:'offline:37',isActive:true,role:'user',name:'測試會員'},req:{headers:{}},res:{}}),pkg,claim,submit,push,blocked};
}
describe('V402 member claim uses the real protected router and exact committed activity',()=>{
 it('missing frozen request cannot call claim writer',async()=>{const f=claimFixture();await expect(f.caller.claim({packageId:7})).rejects.toMatchObject({code:'PRECONDITION_REQUIRED'});expect(f.claim).not.toHaveBeenCalled();expect(f.push).not.toHaveBeenCalled();});
 it('binds actor and exact revision, logs only committed activity, no old direct writer',async()=>{const f=claimFixture();const out=await f.caller.claim({packageId:7,requestId:'claim_key_123',expectedRevision:3,userId:999});expect(f.claim).toHaveBeenCalledWith(37,{packageId:7,requestId:'claim_key_123',expectedRevision:3});expect(out.revision).toBe(4);expect(f.push).toHaveBeenCalledWith(expect.objectContaining({packageId:7,claimActivityId:91,userId:19,actionUrl:'https://offline.invalid/admin/unclaimed'}));expect(f.blocked).not.toHaveBeenCalled();});
 it('replay returns original claim without a second notification',async()=>{const f=claimFixture();f.claim.mockResolvedValueOnce({success:true,replayed:true,activityId:91,packageId:7,revision:4,status:'PENDING_INFO'});expect((await f.caller.claim({packageId:7,requestId:'claim_key_123',expectedRevision:3})).replayed).toBe(true);expect(f.push).not.toHaveBeenCalled();});
 it('claim conflict never dispatches notification',async()=>{const f=claimFixture();f.claim.mockRejectedValueOnce(new TRPCError({code:'CONFLICT'}));await expect(f.caller.claim({packageId:7,requestId:'claim_key_123',expectedRevision:3})).rejects.toMatchObject({code:'CONFLICT'});expect(f.push).not.toHaveBeenCalled();});
 it('info is member scoped and same-lock service owns status and revision',async()=>{const f=claimFixture();f.pkg.userId=37;const out=await f.caller.submitClaimInfo({packageId:7,requestId:'info_key_123',expectedRevision:3,productName:'桌子',quantity:1,productUrl:'https://offline.invalid/product',billingCategory:'general'});expect(out.status).toBe('PENDING_REVIEW');expect(f.submit).toHaveBeenCalledWith(7,37,expect.objectContaining({productName:'桌子',status:'PENDING_REVIEW'}),expect.objectContaining({requestId:'info_key_123',expectedRevision:3,hash:expect.stringMatching(/^[a-f0-9]{64}$/)}));expect(f.push).toHaveBeenCalledWith(expect.objectContaining({packageId:7,claimActivityId:92}));});
 it('another member cannot submit claim evidence or dispatch notification',async()=>{const f=claimFixture();f.pkg.userId=99;await expect(f.caller.submitClaimInfo({packageId:7,requestId:'info_key_123',expectedRevision:3,productName:'桌子',quantity:1,productUrl:'https://offline.invalid/product',billingCategory:'general'})).rejects.toMatchObject({code:'FORBIDDEN'});expect(f.submit).not.toHaveBeenCalled();expect(f.push).not.toHaveBeenCalled();});
});
function lineFixture(mode:'staging'|'template_off'|'missing_token'|'event_off'|'failed'|'sent'|'throw'){
 const values:any[]=[];const transport=vi.fn(async()=>{if(mode==='throw')throw Error('OFFLINE_PROVIDER_FAILURE');return {ok:mode==='sent',status:mode==='sent'?200:503,text:async()=>'offline failure'};});
 const getSetting=vi.fn(async(key:string)=>({value:key==='line_push_settings'?{claim_request_admin:mode!=='event_off'}:mode==='missing_token'?'':'OFFLINE_PROVIDER_TOKEN'}));
 const db={insert:()=>({values:async(value:unknown)=>{values.push(value);}})};
 const mod=load('/server/linePush.ts',{'./db':{getSettingByKey:getSetting,getDb:async()=>db,getLinePushTemplateByEvent:async()=>mode==='template_off'?{isEnabled:false}:null},'../drizzle/schema':schema,'./_core/env':{ENV:{isStaging:mode==='staging',appUrl:'https://offline.invalid'}},'./_core/staging':{externalEffectBlockedMessage:()=> 'offline staging policy'},'./linePushTransport':{requestLinePush:transport}});
 return {send:mod.sendLinePush,values,transport};
}
describe('V402 all existing LINE provider branches persist only exact supplied metadata',()=>{
 it.each(['staging','template_off','missing_token','event_off','failed','sent','throw'] as const)('%s branch carries package/activity identity without real IO',async mode=>{const f=lineFixture(mode);await f.send({lineUserId:'OFFLINE_LINE_TARGET',userId:19,event:'claim_request_admin',message:'測試訊息',packageId:7,claimActivityId:91});expect(f.values).toHaveLength(1);expect(f.values[0]).toMatchObject({packageId:7,claimActivityId:91,userId:19,event:'claim_request_admin'});expect(f.values[0].status).toBe(mode==='sent'?'sent':['staging','template_off','event_off'].includes(mode)?'disabled':'failed');if(['staging','template_off','missing_token','event_off'].includes(mode))expect(f.transport).not.toHaveBeenCalled();});
 it('legacy non-claim notification does not fabricate claim linkage',async()=>{const f=lineFixture('sent');await f.send({lineUserId:'OFFLINE_LINE_TARGET',userId:19,event:'status_pending',message:'測試訊息'});expect(f.values).toHaveLength(1);expect(f.values[0]).not.toHaveProperty('packageId');expect(f.values[0]).not.toHaveProperty('claimActivityId');});
});

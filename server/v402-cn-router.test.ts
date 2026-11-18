import {describe,expect,it,vi} from 'vitest';
import {initTRPC,TRPCError} from '@trpc/server';
import superjson from 'superjson';
import {z} from 'zod';
import ts from 'typescript';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
function load(path:string,imports:Record<string,unknown>){const module={exports:{} as any};const code=ts.transpileModule(readFileSync('/home/ubuntu/piggy-code-review'+path,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true}}).outputText;runInNewContext(code,{module,exports:module.exports,console,Error,Set,Map,require:(id:string)=>{if(!Object.hasOwn(imports,id))throw Error('CN_UNMOCKED_IMPORT:'+id);return imports[id];}});return module.exports;}
function fixture(role='user',permissions:string[]=[],authenticated=true){
 const core=load('/server/_core/trpc.ts',{'@shared/const':{NOT_ADMIN_ERR_MSG:'NOT_ADMIN',UNAUTHED_ERR_MSG:'UNAUTHORIZED'},'@trpc/server':{initTRPC,TRPCError},superjson,'./env':{ENV:{}},'./rateLimiter':{},'../db':{getUserPermissions:async()=>permissions}});
 const save=vi.fn(async()=>({line:{preference:{stored:false}}})),hide=vi.fn(),restore=vi.fn();
 const router=load('/server/routers/notifications.ts',{zod:{z},'../_core/trpc':core,'../db':{markNotificationRead:vi.fn(),getUserBadgeCounts:vi.fn()},'../services/notificationSummary':{},'../services/v402Notifications':{listVisibleNotifications:vi.fn(),hideNotification:hide,restoreNotification:restore,notificationVisibilityStatus:vi.fn(),markAllVisibleRead:vi.fn()},'../services/notificationChannels':{getNotificationChannels:vi.fn(),updateNotificationChannels:save,updateLinePreference:save}}).notificationsRouter;
 const user=authenticated?{id:37,role,openId:'offline:37',email:null}:null;
 const caller=router.createCaller({user});
 // The actual existing admin middleware lazily imports db. Use a real trpc caller
 // around it, with its dynamic import bound to the existing scoped mocked module.
 return {core,caller,save,hide,restore,user,permissions};
}
describe('CN actual protected notifications router',()=>{
 it('CAS API uses ctx user and requires literal expectedStored null/boolean',async()=>{const f=fixture();await f.caller.updateLinePreference({enabled:false,expectedStored:null});expect(f.save).toHaveBeenCalledWith(37,{enabled:false,expectedStored:null});for(const input of [{enabled:false},{enabled:'false',expectedStored:null},{enabled:false,expectedStored:null,userId:99},{enabled:false,expectedStored:null,email:true}])await expect(f.caller.updateLinePreference(input as any)).rejects.toMatchObject({code:'BAD_REQUEST'});expect(f.save).toHaveBeenCalledTimes(1);});
 it('unauthenticated preference read/write is denied with no service call',async()=>{const f=fixture('user',[],false);await expect(f.caller.channels()).rejects.toMatchObject({code:'UNAUTHORIZED'});await expect(f.caller.updateLinePreference({enabled:false,expectedStored:null})).rejects.toMatchObject({code:'UNAUTHORIZED'});expect(f.save).not.toHaveBeenCalled();});
 it('legacy channels input remains compatible and optional CAS is accepted without native keys',async()=>{const f=fixture();await f.caller.updateChannels({email:false,line:false});expect(f.save).toHaveBeenCalledWith(37,{email:false,line:false});await f.caller.updateChannels({line:true,expectedStored:false});expect(f.save).toHaveBeenCalledWith(37,{line:true,expectedStored:false});await expect(f.caller.updateChannels({push:true} as any)).rejects.toMatchObject({code:'BAD_REQUEST'});});
 it('visibility revision additions are strict and original no-revision calls retain existing arity',async()=>{const f=fixture(),operationId='12345678-1234-4234-8234-123456789012';await f.caller.hide({id:1,operationId});expect(f.hide).toHaveBeenCalledWith(37,1,operationId);await f.caller.hide({id:1,operationId,expectedVisibilityRevision:2});expect(f.hide).toHaveBeenCalledWith(37,1,operationId,2);await f.caller.restore({id:1,operationId,hiddenRevision:3});expect(f.restore).toHaveBeenCalledWith(37,1,operationId,3);await expect(f.caller.hide({id:1,operationId,userId:99} as any)).rejects.toMatchObject({code:'BAD_REQUEST'});await expect(f.caller.restore({id:1,operationId,hiddenRevision:-1})).rejects.toMatchObject({code:'BAD_REQUEST'});});
});
describe('CN proposed CF mount uses unchanged actual adminProcedure',()=>{
 it.each([['user',[]],['user',['line_broadcast']],['user',['packages']],['user',['logs']]])('rejects scoped role %s/%j',async(role,permissions)=>{
  const f=fixture(role as string,permissions as string[]),read=vi.fn();
  const mounted=f.core.router({admin:f.core.router({linePushLogs:f.core.router({outbox:f.core.adminProcedure.query(read)})})}).createCaller({user:f.user});
  await expect(mounted.admin.linePushLogs.outbox()).rejects.toMatchObject({code:'FORBIDDEN'});expect(read).not.toHaveBeenCalled();
 });
 it.each([['admin',[]],['user',['super_admin']]])('preserves full admin access %s/%j',async(role,permissions)=>{
  const f=fixture(role as string,permissions as string[]),read=vi.fn(async()=>({data:[],total:0}));
  const mounted=f.core.router({admin:f.core.router({linePushLogs:f.core.router({outbox:f.core.adminProcedure.query(read)})})}).createCaller({user:f.user});
  expect(await mounted.admin.linePushLogs.outbox()).toEqual({data:[],total:0});expect(read).toHaveBeenCalledTimes(1);
 });
});

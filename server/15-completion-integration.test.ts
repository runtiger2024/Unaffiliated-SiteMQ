import {describe,it,expect,vi,beforeEach} from 'vitest';
import {registerCompleteStageAppRoutes} from './routers/completeStageApp';
import {createApplicationRouter,configureApplicationRouter} from './routers';
import {completeStageRuntime} from './services/completeStageSelection';
import {createPrivacyCrypto} from './services/privateVerificationObjects';
import {protectionAllocationFreezeInput} from '../shared/transportProtectionOperations';
import {validTaiwanIdentityNumber} from './services/privateManualIdentity';
import {sql} from 'drizzle-orm';
import {PgDialect} from 'drizzle-orm/pg-core';
import {readFileSync} from 'node:fs';
const key='synthetic_completion_original_key_15';
function rest(){const handlers=new Map<string,any>(),fn=vi.fn(async()=>({state:'CONFIRMED'})),caller:any={paymentRefundCompletion:{adminApprovePartial:fn,adminQueryUnknown:fn,adminConfirmAccepted:fn,adminOperationReceipt:fn},warehouseCompletion:{warehouses:fn,searchPackages:fn,pickingDetail:fn,pickingWrite:fn,pickingReceipt:fn},privateIdentitySource:{adminRecordManualSource:fn,adminGetManualSourceReceipt:fn},transportProtectionOperations:{list:fn,adminFreezeAllocation:fn}},res:any={setHeader:vi.fn()},error=vi.fn(),ok=vi.fn();registerCompleteStageAppRoutes({get:(p:any,f:any)=>handlers.set('GET '+p,f),post:(p:any,f:any)=>handlers.set('POST '+p,f)} as any,{ok,callerError:error},async()=>caller);return{handlers,fn,res,error,ok};}
describe('15 central actual API and controlled singleton, no server/native/remote',()=>{
 it('application root mounts finance, scoped warehouse, identity and independent operations namespaces',()=>{const r=createApplicationRouter();for(const name of ['paymentRefundCompletion','warehouseCompletion','privateIdentitySource','transportProtectionOperations','transportProtectionCandidate'])expect(r._def.record).toHaveProperty(name);expect(completeStageRuntime.protection.enabled).toBe(false);});
 it('approved central runtime selected once and same objects feed APIs and cleanup, default remains OFF',()=>{const objects={providerName:'SYNTHETIC',readiness:()=>[],configurationReadiness:()=>[],assertPrivate:async()=>{},put:async()=>{},get:async()=>Buffer.alloc(0),delete:async()=>{},inspect:async()=>({state:'ABSENT' as const})};const crypto=createPrivacyCrypto({encryptionKey:Buffer.alloc(32,1),fingerprintKey:Buffer.alloc(32,2),keyVersion:'synthetic_aes',fingerprintVersion:'synthetic_hmac'});const r=configureApplicationRouter({approvalReference:'synthetic_bootstrap_15',configuration:{privacy:{objects,crypto}},identity:{mode:'MANUAL_REGISTRY'}});expect(r.runtime).toBe(completeStageRuntime);expect(r.runtime.objects).toBe(objects);expect(r.runtime.privateRuntime.objects).toBe(objects);expect(r.router._def.procedures["privateIdentitySource.adminRecordManualSource"]).toBe(r.runtime.privateRuntime.identitySourceRouter._def.procedures.adminRecordManualSource);expect(r.runtime.cleanup).toBe(r.runtime.privateRuntime.cleanup);expect(r.runtime.protection.enabled).toBe(false);expect(()=>configureApplicationRouter()).toThrow('ALREADY_SELECTED');});
 it('refund query uses original operation key, no-store and strict body; never raw provider outcome',async()=>{const h=rest(),body={paymentId:1,refundOperationKey:key,operationKey:key};await h.handlers.get('POST /api/v1/payment-refund-completion/query-original')({appUser:{id:99,isActive:true},body,headers:{'idempotency-key':key}},h.res);expect(h.fn).toHaveBeenCalledWith(body);expect(h.res.setHeader).toHaveBeenCalledWith('Cache-Control','no-store, private');for(const bad of [{...body,verified:true},{...body,providerOutcome:'SUCCESS'}])await h.handlers.get('POST /api/v1/payment-refund-completion/query-original')({appUser:{id:99,isActive:true},body:bad,headers:{'idempotency-key':key}},h.res);expect(h.fn).toHaveBeenCalledTimes(1);expect(h.error).toHaveBeenCalledTimes(2);});
 it('REST idempotency key mismatch and anonymous reject before mutation',async()=>{const h=rest(),body={paymentId:1,refundOperationKey:key,operationKey:key};for(const req of [{appUser:{id:99,isActive:true},body,headers:{'idempotency-key':'other'}},{body,headers:{'idempotency-key':key}}])await h.handlers.get('POST /api/v1/payment-refund-completion/query-original')(req,h.res);expect(h.fn).not.toHaveBeenCalled();expect(h.error).toHaveBeenCalledTimes(2);});
 it('warehouse search literal pagination goes through scoped namespace, no client actor override',async()=>{const h=rest();await h.handlers.get('GET /api/v1/warehouse-completion/packages')({appUser:{id:88,isActive:true},query:{warehouseId:'2',keyword:'RP000011',page:'2',limit:'10'}},h.res);expect(h.fn).toHaveBeenCalledWith({warehouseId:2,keyword:'RP000011',field:'all',page:2,limit:10});await h.handlers.get('GET /api/v1/warehouse-completion/packages')({appUser:{id:88,isActive:true},query:{warehouseId:'2',keyword:'RP000011',actorId:'99'}},h.res);expect(h.fn).toHaveBeenCalledTimes(1);});
 it('freeze REST only original version key and reason, not handfilled snapshot/financiallyApplied',async()=>{const h=rest(),body={shipmentId:1,expectedRevision:2,allocationVersion:1,reason:'核對原終包分配',operationKey:key};await h.handlers.get('POST /api/v1/transport-protection-operations/admin/allocation-freeze')({appUser:{id:99,isActive:true},headers:{'idempotency-key':key},body},h.res);expect(h.fn).toHaveBeenCalledWith(body);expect(()=>protectionAllocationFreezeInput.parse({...body,snapshot:{},financiallyApplied:true})).toThrow();});
 it('true SQL array encoding uses ARRAY not record ::text[]; Taiwan check syntax does not claim authenticity',()=>{const input=['front','back','bank'],d=new PgDialect().sqlToQuery(sql`id=ANY(ARRAY[${sql.join(input.map(id=>sql`${id}`),sql`, `)}]::text[])`);expect(d.sql).toContain('ARRAY[$1, $2, $3]::text[]');expect(d.params).toEqual(input);expect(validTaiwanIdentityNumber('A123456789')).toBe(true);});
 it('startup is explicit configured runtime, no automatic new schema or second singleton',()=>{
  const source=readFileSync(new URL('./_core/index.ts',import.meta.url),'utf8'),runtime=readFileSync(new URL('./services/completeStageRuntime.ts',import.meta.url),'utf8');
  const loader=readFileSync(new URL('./services/privateStarBossRuntime.ts',import.meta.url),'utf8'),selection=readFileSync(new URL('./services/completeStageSelection.ts',import.meta.url),'utf8'),bootstrap=readFileSync(new URL('./services/completeStageBootstrap.ts',import.meta.url),'utf8'),privateBootstrap=readFileSync(new URL('./services/privateStarBossBootstrap.ts',import.meta.url),'utf8'),catalog=readFileSync(new URL('./services/productionStartupCatalog.ts',import.meta.url),'utf8');
  // 唯一相容變更：啟動先讀真 Render loader，只有受信候選可供原 central selector；不是自動啟用。
  expect(source).toContain('from "../services/privateStarBossRuntime"');
  expect(source).toMatch(/let selectedBootstrap=approvedBootstrap;\s*if\(!selectedBootstrap\)\{\s*const controlled=await loadStarBossRuntimeFromRender\(process.env\);\s*if\(controlled.state==='CONFIGURED_CANDIDATE'\)selectedBootstrap=controlled.bootstrap;/);
  expect(source).toContain('configureApplicationRouter(selectedBootstrap)');
  expect(source.match(/configureApplicationRouter\(/g)).toHaveLength(1);
  expect(source.indexOf('await loadStarBossRuntimeFromRender(process.env)')).toBeLessThan(source.indexOf('configureApplicationRouter(selectedBootstrap)'));
  expect(source.indexOf('configureApplicationRouter(selectedBootstrap)')).toBeLessThan(source.indexOf('await assertProductionStartupCatalog()'));
  // 原 cleanup／無第二 singleton／不得執行 allocation migration 的安全斷言原樣保留。
  expect(source).toContain('completeStageRuntime.cleanup.handler');
  expect(runtime).not.toContain('export const completeStageRuntime=');
  expect(source).not.toMatch(/15-completion-allocation-freeze.*execute/);
  expect(selection).toContain('export let completeStageRuntime=createCompleteStageBootstrap()');
  expect(selection).toContain("if(selected)throw new Error('COMPLETE_STAGE_BOOTSTRAP_ALREADY_SELECTED')");
  expect(selection).toContain('const runtime=input?createCompleteStageBootstrap(input):completeStageRuntime');
  expect(bootstrap).toContain('if(!input)return createCompleteStageRuntime()');
  expect(runtime).toContain('enabled:configuration.protectionOperations?.enabled===true');
  expect(privateBootstrap).not.toMatch(/agentSubscriptionEnabled|protectionOperations\s*:/);
  // Canonical manifest 要核 MAC、Render release 與讀取期間同一授權，不能以 ENV boolean 代替。
  expect(loader).toContain("export const STAR_BOSS_RUNTIME_MANIFEST_ENV = 'PRIVATE_STAR_BOSS_RUNTIME_MANIFEST_JSON'");
  expect(loader).toContain('Object.keys(r).sort().map(k => JSON.stringify(k)');
  expect(loader).toContain("const MANIFEST_MAC_DOMAIN = 'SERVER_DEPLOYMENT_MANIFEST_STAR_BOSS_V1'");
  expect(loader).toContain('!crypto.matchesBankToken(signature, MANIFEST_MAC_DOMAIN, canonical(payload))');
  expect(loader).toContain("environment.NODE_ENV !== 'production' || environment.RENDER !== 'true'");
  expect(loader).toContain('environment.RENDER_GIT_COMMIT !== manifest.releaseGitCommit');
  expect(loader).toContain('r.sourceSha256 !== manifest.releaseSourceSha256');
  expect(loader).toContain('canonical(current) === canonical(manifest)');
  expect(loader).toContain("if (!raw) return unavailable('PRIVATE_SERVER_DEPLOYMENT_MANIFEST_MISSING')");
  expect(loader).toContain("if (!manifest) return unavailable('PRIVATE_SERVER_DEPLOYMENT_MANIFEST_UNTRUSTED')");
  expect(loader.indexOf('if (!manifest) return unavailable(')).toBeLessThan(loader.indexOf('const database = await getDatabase()'));
  expect(loader).toContain("state: 'UNAVAILABLE' as const, bootstrap: null");
  expect(loader).toContain("catch { return unavailable('PRIVATE_RUNTIME_CATALOG_OR_CONFIGURATION_UNAVAILABLE'); }");
  expect(loader).toContain('await assertStarBossRuntimeCatalog(database)');
  expect(loader).toContain("blockers: ['PRIVATE_PROVIDER_LIVE_VERIFICATION_REQUIRED']");
  for(const input of [source,runtime,loader,selection,bootstrap,privateBootstrap,catalog])expect(input).not.toMatch(/\b(?:execute|query)\s*\(\s*(?:sql`|['"`])\s*(?:CREATE|ALTER|DROP|GRANT|TRUNCATE)\b/i);
 });
});

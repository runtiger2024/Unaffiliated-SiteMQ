import {describe,it,expect,vi} from 'vitest';
import {registerCompleteStageAppRoutes} from './routers/completeStageApp';

function harness(){
 const paths=new Map<string,(req:any,res:any)=>Promise<unknown>>();
 const context=vi.fn(async()=>({state:'READY',canCreate:true,externalIdentityVerified:false}));
 const create=vi.fn(async()=>({id:'application_01',status:'DRAFT',revision:0}));
 const errors:any[]=[];const headers:Record<string,string>={};
 registerCompleteStageAppRoutes({get:(p:string,f:any)=>{paths.set('GET '+p,f);return undefined;},post:(p:string,f:any)=>{paths.set('POST '+p,f);return undefined;}} as any,{ok:(_r,v)=>v,callerError:(_r,e,f)=>{errors.push({code:(e as any).code,fallback:f});return {error:true};}},async()=>({privateVerification:{getStarBossOnboardingContext:context,createStarBossApplication:create}} as any));
 const request=(method:string,path:string,overrides:any={})=>paths.get(method+' /api/v1/private-verification/'+path)!({appUser:{id:3,isActive:true},query:{},params:{},headers:{},...overrides},{setHeader:(k:string,v:string)=>{headers[k]=v;}});
 return {request,context,create,errors,headers};
}
const body={operationKey:'star_boss_private_012345',identity:{country:'TW',identityNumber:'SYNTHETIC9999',fullName:'合成姓名'},bank:{bankCode:'004',accountNumber:'1234567890',accountHolderName:'合成姓名'},consent:{accepted:true,policyVersion:'private_documents_approved_01',noticeDigest:'a'.repeat(64)}};
describe('star boss private REST exact annual onboarding, synthetic transport only',()=>{
 it('reads server context once without member supplied references and uses private no-store headers',async()=>{const h=harness();await h.request('GET','star-boss-onboarding-context');expect(h.context).toHaveBeenCalledTimes(1);expect(h.context).toHaveBeenCalledWith();expect(h.headers['Cache-Control']).toBe('no-store, private');expect(h.headers.Pragma).toBe('no-cache');expect(h.create).not.toHaveBeenCalled();});
 it.each([{appUser:undefined},{appUser:{id:3,isActive:false}},{appUser:{id:0,isActive:true}}])('rejects missing/inactive/invalid member before context or mutation: %j',async(overrides)=>{const h=harness();await h.request('GET','star-boss-onboarding-context',overrides);expect(h.errors[0].code).toBe('UNAUTHORIZED');expect(h.context).not.toHaveBeenCalled();expect(h.create).not.toHaveBeenCalled();});
 it('rejects forged context query rather than trusting references',async()=>{const h=harness();await h.request('GET','star-boss-onboarding-context',{query:{annualPurchaseId:'1'}});expect(h.errors[0].code).toBe('BAD_REQUEST');expect(h.context).not.toHaveBeenCalled();});
 it('creates exactly once with original key and no internal references',async()=>{const h=harness();await h.request('POST','star-boss-applications',{body,headers:{'idempotency-key':body.operationKey}});expect(h.create).toHaveBeenCalledTimes(1);expect(h.create).toHaveBeenCalledWith(body);expect(h.errors).toEqual([]);});
 it.each(['claimReference','purchaseReference','termsVersion'])('strictly refuses client supplied %s',async(k)=>{const h=harness();await h.request('POST','star-boss-applications',{body:{...body,[k]:'AGENT_SUBSCRIPTION_1'},headers:{'idempotency-key':body.operationKey}});expect(h.errors[0].code).toBe('BAD_REQUEST');expect(h.create).not.toHaveBeenCalled();});
 it.each([{}, {'idempotency-key':'another_operation_0123'}])('refuses absent or different original operation header: %j',async(headers)=>{const h=harness();await h.request('POST','star-boss-applications',{body,headers});expect(h.errors[0].code).toBe('BAD_REQUEST');expect(h.create).not.toHaveBeenCalled();});
});

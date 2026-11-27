import { beforeEach, describe, expect, it, vi } from 'vitest';
const h=vi.hoisted(()=>({ login:vi.fn(), createCaller:vi.fn() }));
vi.mock('./routers/public',()=>({publicRouter:{createCaller:h.createCaller}}));
import {appApiRouter} from './appApiRoute';
import {TRPCError} from '@trpc/server';
beforeEach(()=>{vi.clearAllMocks();h.createCaller.mockReturnValue({memberPasswordLogin:h.login});});
async function call(body:unknown){
 const layer=(appApiRouter as any).stack.find((l:any)=>l.route?.path==='/api/auth/native/login'&&l.route.methods.post);
 if(!layer)throw new Error('NATIVE_ROUTE_MISSING');
 const req:any={body,headers:{},ip:'offline-rest'},res:any={headers:{},statusCode:200,setHeader(k:string,v:string){this.headers[k]=v;},status(n:number){this.statusCode=n;return this;},json(value:unknown){this.body=value;return this;}};
 for(const handler of layer.route.stack)await handler.handle(req,res,()=>{});
 return {req,res};
}
describe('actual registered REST native credentials entry',()=>{
 it('public POST delegates to same member password caller, no cookie/LINE/new identity',async()=>{h.login.mockResolvedValue({appTokens:{tokenType:'Bearer'},needsLineBinding:false});const body={identifier:'RP1079311',password:'synthetic-only'};const {req,res}=await call(body);expect(h.createCaller).toHaveBeenCalledWith({user:null,req,res});expect(h.login).toHaveBeenCalledWith(body);expect(res.body).toEqual({data:{appTokens:{tokenType:'Bearer'},needsLineBinding:false},error:null,meta:{}});expect(res.headers['Cache-Control']).toContain('no-store');});
 it.each([['UNAUTHORIZED',401],['FORBIDDEN',403],['TOO_MANY_REQUESTS',429],['BAD_REQUEST',400],['PRECONDITION_FAILED',412]] as const)('forwards %s as explicit %s envelope without fake success',async(code,status)=>{h.login.mockRejectedValue(new TRPCError({code,message:'synthetic-safe-denial'}));const {res}=await call({});expect(res.statusCode).toBe(status);expect(res.body).toEqual({data:null,error:{code,message:'synthetic-safe-denial'},meta:{}});});
 it('unknown server failure returns safe generic 500, never raw error credentials',async()=>{h.login.mockRejectedValue(new Error('DO_NOT_EXPOSE_INTERNAL_ERROR'));const {res}=await call({});expect(res.statusCode).toBe(500);expect(res.body.error.code).toBe('INTERNAL_SERVER_ERROR');expect(JSON.stringify(res.body)).not.toContain('DO_NOT_EXPOSE_INTERNAL_ERROR');});
});

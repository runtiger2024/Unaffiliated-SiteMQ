import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import type { Server } from 'node:http';
const h=vi.hoisted(()=>({cookie:vi.fn(),verify:vi.fn(),user:vi.fn(),storage:vi.fn()}));
vi.mock('./_core/sdk',()=>({sdk:{authenticateRequest:(...args:any[])=>h.cookie(...args)}}));
vi.mock('./_core/appJwt',()=>({verifyAppAccessToken:(...args:any[])=>h.verify(...args)}));
vi.mock('./db',()=>({getUserByOpenId:(...args:any[])=>h.user(...args)}));
vi.mock('./storage',()=>({storagePut:(...args:any[])=>h.storage(...args)}));
import { uploadRouter } from './uploadRoute';
let server:Server|null=null;
const member={id:143296,openId:'synthetic-member-1130',isActive:true,role:'user'};
async function request(headers:Record<string,string>={},field='file'){
 const app=express();app.use(uploadRouter);server=await new Promise<Server>(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));});
 const port=(server.address() as any).port,form=new FormData();form.append(field,new Blob([new Uint8Array([255,216,255])],{type:'image/jpeg'}),'synthetic.jpg');
 const response=await fetch(`http://127.0.0.1:${port}/api/upload`,{method:'POST',headers,body:form});return{status:response.status,body:await response.json()};
}
beforeEach(()=>{h.cookie.mockReset().mockRejectedValue(Error('synthetic no cookie'));h.verify.mockReset().mockResolvedValue(null);h.user.mockReset().mockResolvedValue(null);h.storage.mockReset().mockResolvedValue({url:'https://example.invalid/synthetic.jpg'});});
afterEach(async()=>{if(server)await new Promise<void>((resolve,reject)=>server!.close(e=>e?reject(e):resolve()));server=null;});
describe('1130 real local HTTP Express + multer authenticated upload, mocked provider only',()=>{
 it('member cookie role user accepted with exact file field and url/key envelope, not admin-only',async()=>{h.cookie.mockResolvedValue(member);const r=await request({Cookie:'synthetic-cookie-only'});expect(r.status).toBe(200);expect(r.body.url).toBe('https://example.invalid/synthetic.jpg');expect(r.body.key).toContain('uploads/synthetic-member-1130/');expect(h.storage).toHaveBeenCalledTimes(1);expect(h.storage.mock.calls[0][1]).toEqual(Buffer.from([255,216,255]));expect(h.storage.mock.calls[0][2]).toBe('image/jpeg');expect(h.verify).not.toHaveBeenCalled();});
 it('native Bearer role user accepted only exact persistent active identity',async()=>{h.verify.mockResolvedValue({openId:member.openId,userId:member.id});h.user.mockResolvedValue(member);const r=await request({Authorization:'Bearer SYNTHETIC_NOT_REAL'});expect(r.status).toBe(200);expect(h.verify).toHaveBeenCalledWith('SYNTHETIC_NOT_REAL');expect(h.user).toHaveBeenCalledWith(member.openId);expect(h.storage).toHaveBeenCalledOnce();});
 it.each(['missing','invalid','foreign','inactive'])('%s authentication returns401 without provider call',async state=>{if(state!=='missing')h.verify.mockResolvedValue(state==='invalid'?null:{openId:member.openId,userId:member.id});if(state==='foreign')h.user.mockResolvedValue({...member,id:999});if(state==='inactive')h.user.mockResolvedValue({...member,isActive:false});const r=await request(state==='missing'?{}:{Authorization:'Bearer SYNTHETIC_ONLY'});expect(r.status).toBe(401);expect(r.body).toEqual({error:'請先登入'});expect(h.storage).not.toHaveBeenCalled();});
 it('missing file returns400 after identity and no provider, not false supplement success',async()=>{h.cookie.mockResolvedValue(member);const app=express();app.use(uploadRouter);server=await new Promise<Server>(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));});const p=(server.address() as any).port;const r=await fetch(`http://127.0.0.1:${p}/api/upload`,{method:'POST'});expect(r.status).toBe(400);expect(await r.json()).toEqual({error:'請選擇檔案'});expect(h.storage).not.toHaveBeenCalled();});
});

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import type { Server } from "node:http";
const h = vi.hoisted(() => ({ auth: vi.fn(), getDb: vi.fn(), actor: vi.fn(), put: vi.fn(), ordinary: vi.fn() }));
vi.mock("./_core/sdk", () => ({ sdk: { authenticateRequest: h.auth } }));
vi.mock("./db", () => ({ getDb: h.getDb, getUserByOpenId: vi.fn() }));
vi.mock("./services/adminPermissionMatrix", () => ({ requireWarehouseActor: h.actor }));
vi.mock("./storage", () => ({ storagePutWarehouseIcon: h.put, storagePut: h.ordinary }));
import { uploadRouter } from "./uploadRoute";
import { ENV } from "./_core/env";
import { TRPCError } from "@trpc/server";
import { verifyWarehouseIconReceipt } from "./services/warehouseIcons";
let server: Server, endpoint: string;
const url = "https://res.cloudinary.com/test/image/upload/v1/warehouse-icons/30/abcdef.png";
function png(w = 32, h = 32) { const b = Buffer.alloc(33); Buffer.from([137,80,78,71,13,10,26,10]).copy(b); b.write("IHDR",12); b.writeUInt32BE(w,16); b.writeUInt32BE(h,20); return b; }
async function send(bytes: Buffer, mime = "image/png", filename = "icon.png") { const f = new FormData(); f.append("file", new Blob([new Uint8Array(bytes)],{type:mime}),filename); f.append("purpose","warehouse-icon"); const r = await fetch(endpoint,{method:"POST",body:f}); return { status:r.status, body:await r.json() }; }
beforeAll(async () => { ENV.cookieSecret="synthetic-upload-test-only"; const app=express(); app.use(uploadRouter); server=app.listen(0,"127.0.0.1"); await new Promise<void>(resolve=>server.once("listening",resolve)); endpoint=`http://127.0.0.1:${(server.address() as any).port}/api/upload`; });
afterAll(async()=>{await new Promise<void>((resolve,reject)=>server.close(e=>e?reject(e):resolve()));});
beforeEach(()=>{vi.clearAllMocks();h.auth.mockResolvedValue({id:30,openId:"synthetic-admin",isActive:true});h.getDb.mockResolvedValue({synthetic:true});h.actor.mockResolvedValue({user:{id:30}});h.put.mockResolvedValue({url,key:"synthetic"});});
describe("warehouse icon original HTTP upload, provider mocked only",()=>{
 it("sends only bytes through original Cloudinary function and returns actor-bound receipt after confirmed success",async()=>{const r=await send(png());expect(r.status).toBe(200);expect(r.body.url).toBe(url);expect(()=>verifyWarehouseIconReceipt(30,url,r.body.iconUploadToken)).not.toThrow();expect(()=>verifyWarehouseIconReceipt(31,url,r.body.iconUploadToken)).toThrow();expect(h.actor).toHaveBeenCalledWith({synthetic:true},30);expect(h.put).toHaveBeenCalledOnce();expect(Buffer.isBuffer(h.put.mock.calls[0][1])).toBe(true);expect(h.put.mock.calls[0][0]).toMatch(/^warehouse-icons\/30\/[a-f0-9-]+\.png$/);expect(h.ordinary).not.toHaveBeenCalled();});
 it("rejects SVG, fake MIME, wrong extension, oversized dimensions and oversized payload before provider",async()=>{for(const args of [[Buffer.from('<svg/>'),"image/png","fake.png"],[png(),"image/jpeg","fake.jpg"],[png(),"image/png","fake.jpg"],[png(4096,4096),"image/png","bomb.png"],[Buffer.alloc(2*1024*1024+1),"image/png","large.png"]] as const){const r=await send(args[0],args[1],args[2]);expect(r.status).toBe(400);expect(r.body).not.toHaveProperty("iconUploadToken");}expect(h.put).not.toHaveBeenCalled();});
 it("persistent permission denial blocks provider and stale session does not confer authority",async()=>{h.actor.mockRejectedValue(new TRPCError({code:"FORBIDDEN",message:"需要既有倉庫管理權限"}));const r=await send(png());expect(r.status).toBe(403);expect(h.put).not.toHaveBeenCalled();expect(r.body).not.toHaveProperty("url");});
 it("unknown Cloudinary result, arbitrary URL response and missing configured DB never become success",async()=>{h.put.mockRejectedValue(Error("UNKNOWN_SECRET_INTERNAL"));let r=await send(png());expect(r.status).toBe(502);expect(r.body).not.toHaveProperty("iconUploadToken");expect(JSON.stringify(r.body)).not.toContain("SECRET");h.put.mockResolvedValue({url:"http://127.0.0.1/private"});r=await send(png());expect(r.status).toBe(502);expect(r.body).not.toHaveProperty("iconUploadToken");h.getDb.mockResolvedValue(null);r=await send(png());expect(r.status).toBe(503);});
});

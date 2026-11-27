import { beforeEach, describe, expect, it, vi } from 'vitest';
import crypto from 'node:crypto';
import { SignJWT } from 'jose';
import { COOKIE_NAME } from '../shared/const';
const h=vi.hoisted(()=>({lookup:vi.fn(),upsert:vi.fn(),permissions:vi.fn(),secret:'offline-'+ 'x'.repeat(48)}));
vi.mock('./_core/env',()=>({ENV:{cookieSecret:h.secret,adminEmail:''}}));
vi.mock('./db',()=>({getUserByOpenId:h.lookup,upsertUser:h.upsert,getUserPermissions:h.permissions}));
import {sdk} from './_core/sdk';
import {router,adminProcedure,warehouseFindProcedure} from './_core/trpc';
const probe=router({admin:router({users:router({list:adminProcedure.query(()=>true)}),shipments:router({list:adminProcedure.query(()=>true)})}),find:warehouseFindProcedure.query(()=>true)});
beforeEach(()=>{vi.clearAllMocks();h.upsert.mockResolvedValue(undefined);});
describe('existing web identity session and unmodified backend permission guards',()=>{
 it.each([false,true])('session active=%s re-reads active status before identity access',async isActive=>{const openId='synthetic-session-original';h.lookup.mockResolvedValue({id:41,openId,isActive,role:'user'});const token=await new SignJWT({openId,name:'synthetic'}).setProtectedHeader({alg:'HS256'}).setExpirationTime('5m').sign(new TextEncoder().encode(h.secret));const run=()=>sdk.authenticateRequest({headers:{cookie:`${COOKIE_NAME}=${token}`}} as any);if(isActive){await expect(run()).resolves.toMatchObject({id:41,openId});expect(h.upsert).toHaveBeenCalledTimes(1);}else{await expect(run()).rejects.toThrow('User not found');expect(h.upsert).not.toHaveBeenCalled();}});
 it('wrong/unknown session cannot read a user',async()=>{await expect(sdk.authenticateRequest({headers:{cookie:`${COOKIE_NAME}=${crypto.randomUUID()}`}} as any)).rejects.toThrow();expect(h.lookup).not.toHaveBeenCalled();});
 it('permission-based role=user staff can use warehouse finder and assigned shipments, not users',async()=>{h.permissions.mockResolvedValue(['warehouse_scan','warehouse_find','shipments','warehouse_scope:3']);const caller=probe.createCaller({user:{id:41,role:'user',isActive:true,email:null},req:{},res:{}} as any);await expect(caller.find()).resolves.toBe(true);await expect(caller.admin.shipments.list()).resolves.toBe(true);await expect(caller.admin.users.list()).rejects.toMatchObject({code:'FORBIDDEN'});});
 it('ordinary role=user cannot enter either management or warehouse API',async()=>{h.permissions.mockResolvedValue([]);const caller=probe.createCaller({user:{id:41,role:'user',isActive:true,email:null},req:{},res:{}} as any);await expect(caller.find()).rejects.toMatchObject({code:'FORBIDDEN'});await expect(caller.admin.shipments.list()).rejects.toMatchObject({code:'FORBIDDEN'});});
});

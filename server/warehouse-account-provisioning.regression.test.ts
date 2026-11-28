import { beforeEach, describe, expect, it, vi } from 'vitest';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { users, activityLogs } from '../drizzle/schema';
const h = vi.hoisted(() => ({ db: vi.fn(), permissions: vi.fn() }));
vi.mock('./db', async original => ({ ...await original<typeof import('./db')>(), getDb: h.db, getUserPermissions: h.permissions }));
import { provisionWarehouseAccount, warehouseAccountInput } from './services/warehouseAccountProvisioning';
import { appRouter } from './routers';
const manager = { id: 1, role: 'admin', isActive: true, email: null, permissions: [] };
const member = { id: 9, role: 'user', isActive: true, email: 'same@example.test', permissions: ['warehouse_find'], openId: 'original-line:synthetic9', memberNo: 'RP1079249', lineUserId: null };
function fakeDb(selects: any[][]) {
  const insertUsers = vi.fn(), updateUsers = vi.fn(), audit = vi.fn();
  let row: any = structuredClone(member);
  const tx = {
    select: vi.fn(() => { const data = selects.shift(); if (!data) throw new Error('UNEXPECTED_SELECT'); const q: any = { from: () => q, where: () => q, for: () => q, innerJoin: () => q, then: (yes: any, no: any) => Promise.resolve(structuredClone(data)).then(yes, no) }; return q; }),
    execute: vi.fn(async () => ({})),
    insert: (table: any) => ({ values: (data: any) => { if (table === activityLogs) { audit(data); return Promise.resolve(); } if (table !== users) throw new Error('UNEXPECTED_INSERT'); insertUsers(data); const result = { id: 20, ...data }; return { returning: async () => [result] }; } }),
    update: (table: any) => { if (table !== users) throw new Error('UNEXPECTED_UPDATE'); return { set: (data: any) => ({ where: () => ({ returning: async () => { updateUsers(data); row = { ...row, ...data }; return [row]; } }) }) }; },
  };
  const transaction = vi.fn(async (fn: any) => fn(tx));
  h.db.mockResolvedValue({ transaction });
  return { transaction, tx, insertUsers, updateUsers, audit, row: () => row };
}
const input = () => ({ account: 'synthetic-staff', name: 'Synthetic staff', password: crypto.randomBytes(24).toString('base64url'), warehouseIds: [3] });
beforeEach(() => vi.clearAllMocks());
describe('authorized warehouse account creation/reuse transaction', () => {
  it('new no-LINE account uses bcrypt only, no default password or admin/super-admin grant', async () => {
    const f = fakeDb([[manager], [], [{id:3,isActive:true}], [], [{value:1079412}]]), value = input();
    const result = await provisionWarehouseAccount(1,value);
    expect(result).toMatchObject({id:20,memberNo:'RP1079412',reusedIdentity:false}); expect(f.insertUsers).toHaveBeenCalledTimes(1);
    const saved = f.insertUsers.mock.calls[0][0]; expect(saved.role).toBe('user'); expect(saved.permissions).toEqual(['warehouse_scan','warehouse_find','warehouse_scope:3']); expect(saved.permissions).not.toContain('packages'); expect(saved.permissions).not.toContain('shipments'); expect(saved.permissions).not.toContain('super_admin'); expect(saved.email).toBeUndefined(); expect(saved.lineUserId).toBeUndefined(); expect(await bcrypt.compare(value.password,saved.passwordHash)).toBe(true);
    expect(JSON.stringify(result)).not.toContain(value.password); expect(JSON.stringify(f.audit.mock.calls)).not.toContain(value.password); expect(JSON.stringify(f.audit.mock.calls)).not.toContain(saved.passwordHash);
  });
  it('newstaffprobe: provisioned minimum staff is denied by unchanged real appRouter global shipment payment/list/detail and package guards', async () => {
    const f=fakeDb([[manager],[],[{id:3,isActive:true}],[],[{value:1079412}]]);
    await provisionWarehouseAccount(1,input());
    const saved=f.insertUsers.mock.calls[0][0]; h.permissions.mockResolvedValue(saved.permissions);
    const caller=appRouter.createCaller({user:{id:20,...saved,email:null},req:{headers:{}},res:{}} as any);
    const proof={operationKey:'newstaff_finance_probe_0001',expectedRevision:1,expectedProofEventId:null};
    h.db.mockClear();
    for(const call of [
      ()=>caller.admin.shipments.list({}),()=>caller.admin.shipments.getById({id:100}),
      ()=>caller.admin.shipments.getByIds({ids:[100]}),()=>caller.admin.shipments.startProofReview({id:100,...proof}),
      ()=>caller.admin.shipments.updateStatus({id:100,status:'PENDING',expectedRevision:1,proofReview:proof}),
      ()=>caller.admin.shipments.batchApprove({ids:[100],proofs:[{id:100,...proof}]}),
      ()=>caller.admin.packages.list({}),()=>caller.admin.packages.getById({id:1}),
      ()=>caller.admin.serviceItems.list(),
    ]) await expect(call()).rejects.toMatchObject({code:'FORBIDDEN'});
    expect(h.permissions).toHaveBeenCalledWith(20);
    expect(h.db).not.toHaveBeenCalled(); expect(f.tx.select).toHaveBeenCalledTimes(5);
    expect(f.insertUsers).toHaveBeenCalledTimes(1); expect(f.updateUsers).not.toHaveBeenCalled();
  });
  it('existing member gets password/account but preserves id/openId/memberNo/Email/LINE identity', async () => {
    const f=fakeDb([[manager],[],[{id:3,isActive:true}],[],[member],[member],[]]); const result=await provisionWarehouseAccount(1,{...input(),existingUserId:9});
    expect(result).toMatchObject({id:9,memberNo:member.memberNo,reusedIdentity:true}); expect(f.insertUsers).not.toHaveBeenCalled(); expect(f.updateUsers).toHaveBeenCalledTimes(1);
    expect(f.row()).toMatchObject({id:9,openId:member.openId,memberNo:member.memberNo,email:member.email,lineUserId:null,role:'user'});
    const patch=f.updateUsers.mock.calls[0][0]; expect(patch).not.toHaveProperty('role'); expect(patch).not.toHaveProperty('openId'); expect(patch).not.toHaveProperty('memberNo'); expect(patch).not.toHaveProperty('email');
  });
  it('reuse is additive, not least-privilege migration: preserves other duties and previous scopes', async () => {
    const prior={...member,permissions:['shipments','packages','payments','warehouse_scope:8','warehouse_force_password_change']};
    const f=fakeDb([[manager],[],[{id:3,isActive:true}],[],[prior],[prior],[{permissions:['invoices']}]]);
    await provisionWarehouseAccount(1,{...input(),existingUserId:9});
    expect(f.updateUsers.mock.calls[0][0].permissions).toEqual(['shipments','packages','payments','warehouse_scope:8','warehouse_scan','warehouse_find','warehouse_scope:3']);
    expect(f.updateUsers.mock.calls[0][0]).not.toHaveProperty('role');
    expect(f.insertUsers).not.toHaveBeenCalled();
  });
  it.each(['ordinary','delegated-users','inactive-manager'])('rejects %s before account/credential writes',async kind=>{const actor={...manager,role:kind==='inactive-manager'?'admin':'user',isActive:kind!=='inactive-manager',permissions:kind==='delegated-users'?['users','roles']:[]};const f=fakeDb(kind==='inactive-manager'?[[actor]]:[[actor],[]]);await expect(provisionWarehouseAccount(1,input())).rejects.toMatchObject({code:'FORBIDDEN'});expect(f.insertUsers).not.toHaveBeenCalled();expect(f.updateUsers).not.toHaveBeenCalled();expect(f.audit).not.toHaveBeenCalled();});
  it('rejects account alias collision without creating a duplicate identity',async()=>{const f=fakeDb([[manager],[],[{id:3,isActive:true}],[{id:77}]]);await expect(provisionWarehouseAccount(1,input())).rejects.toMatchObject({code:'CONFLICT'});expect(f.insertUsers).not.toHaveBeenCalled();expect(f.updateUsers).not.toHaveBeenCalled();});
  it('inactive/missing warehouse fails closed',async()=>{const f=fakeDb([[manager],[],[]]);await expect(provisionWarehouseAccount(1,input())).rejects.toMatchObject({code:'BAD_REQUEST'});expect(f.insertUsers).not.toHaveBeenCalled();});
  it('rejects extra client role/super_admin fields before transaction',async()=>{const f=fakeDb([]);await expect(provisionWarehouseAccount(1,{...input(),role:'admin',permissions:['super_admin']} as any)).rejects.toThrow();expect(f.transaction).not.toHaveBeenCalled();});
  it('rejects weak password and empty warehouse scope before transaction',async()=>{const f=fakeDb([]);await expect(provisionWarehouseAccount(1,{...input(),password:'x',warehouseIds:[]})).rejects.toThrow();expect(f.transaction).not.toHaveBeenCalled();});
});

describe('authorized minimum eight-character warehouse passwords', () => {
  it.each([[7,false],[8,true],[9,true],[12,true],[128,true],[129,false]])('validates %i characters with accepted=%s', (length, accepted) => {
    const parsed = warehouseAccountInput.safeParse({...input(), password:'x'.repeat(length as number)});
    expect(parsed.success).toBe(accepted); expect(h.db).not.toHaveBeenCalled();
  });
  it('rejects seven characters before database access', async () => {
    await expect(provisionWarehouseAccount(1,{...input(),password:'QA!2345'})).rejects.toThrow(); expect(h.db).not.toHaveBeenCalled();
  });
  it.each(['new','reuse'])('eight-character %s password persists bcrypt and no plaintext response/audit',async mode=>{
    const f=fakeDb(mode==='new'?[[manager],[],[{id:3,isActive:true}],[],[{value:1079412}]]:[[manager],[],[{id:3,isActive:true}],[],[member],[member],[]]);
    const result=await provisionWarehouseAccount(1,{...input(),password:'QA!23456',...(mode==='reuse'?{existingUserId:9}:{})});
    const saved=(mode==='new'?f.insertUsers:f.updateUsers).mock.calls[0][0];
    expect(await bcrypt.compare('QA!23456',saved.passwordHash)).toBe(true); expect(bcrypt.getRounds(saved.passwordHash)).toBe(12);
    expect(JSON.stringify(result)).not.toContain('QA!23456'); expect(JSON.stringify(f.audit.mock.calls)).not.toContain('QA!23456'); expect(JSON.stringify(f.audit.mock.calls)).not.toContain(saved.passwordHash);
    expect(result.reusedIdentity).toBe(mode==='reuse'); expect(saved.permissions).not.toContain('super_admin');
  });
});

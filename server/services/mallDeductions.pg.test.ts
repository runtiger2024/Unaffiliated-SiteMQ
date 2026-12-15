import { createCashWalletService } from './cashWallet';
import { createPiggyCoinsRouter } from '../routers/piggyCoins';
import { createMallAvailabilityApi } from '../../../app/src/lib/mall/checkoutFunding';
import { createMallDeductionsController } from '../../../app/src/lib/mall/deductionsController';
import { beforeAll, afterAll, describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { createHTTPServer } from '@trpc/server/adapters/standalone';
import { router } from '../_core/trpc';
import { createTransport } from '../../../app/src/api/transport';
import { createMallDeductionsApi } from '../../../app/src/lib/mall/deductionsApi';
import { createSessionManager } from '../../../app/src/auth/session';
import { getTableConfig, PgDialect } from 'drizzle-orm/pg-core';
import { eq, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { mallDeductionOperations as ops } from '../../drizzle/extensions/mall-deductions';
import { cashHash } from './cashWalletMath';
import { mallWalletTx, changeMallCashTx } from './mallDeductionFunding';
import { orderLock } from './mallCore';
import { invoicePayloadHash } from './mallInvoiceSnapshot';
import { reviewPayment } from './mallPayments';
import { prepareMallInvoiceInTransaction, dispatchPreparedMallInvoice } from './mallInvoice';
import * as s from '../../drizzle/schema';
const seams = vi.hoisted(() => ({ getDb: vi.fn(), withTransaction: vi.fn() }));
vi.mock('../db', () => seams);
import { createMallDeductionService, releaseMallDeductionsTx } from './mallDeductions';
import { configureMallDeductionFunding } from './mallDeductionFunding';
import { mallPiggyCoinFunding } from './mallDeductionCoins';
import { postPiggyCoinLedgerTx } from './piggyCoinsFunding';
import { buildMallPaidInvoiceTx } from './mallDeductionInvoice';
import { mallRouter } from '../routers/mall';
import { cancel, recordRefund } from './mallReturns';
import { consumePiggyCoinItemTx } from './piggyCoinsItems';
import { installMallDeductionFunding } from './mallDeductionPolicy';
const url = 'postgresql://ubuntu@127.0.0.1:55474/postgres';
const pool = new Pool({ connectionString: url, max: 6, options: '-c statement_timeout=15000 -c lock_timeout=8000' });
const db = drizzle(pool); const service = createMallDeductionService(db as any);
const tableNames = ['adminRoles','adminRoleAssignments','users','wallets','transactions','mallOrders','mallPayments','mallOrderItems','mallFulfillmentGroups','mallExtraChargeQuotes','mallReturns','mallOrderEvents','mallSkus','mallProducts','notifications','notificationOutbox','systemSettings','invoices','shipments','payments','packages','mallInvoiceIntents','activityLogs','paymentProofEvents'];
const root = new URL('../../../', import.meta.url).pathname;
function fixtureDDL() {
  const dialect = new PgDialect(), names = new Map<string,string[]>(); let text = '';
  for (const name of tableNames) for (const c of getTableConfig((s as any)[name]).columns) { const e = (c as any).enum; if (e) names.set(e.enumName, e.enumValues); }
  for (const [name, values] of names) text += `CREATE TYPE "${name}" AS ENUM (${values.map(v => `'${v}'`).join(',')});\n`;
  for (const name of tableNames) { const cfg = getTableConfig((s as any)[name]); text += `CREATE TABLE "${cfg.name}" (${cfg.columns.map(c => { let def = ''; if (c.default !== undefined) { const d = c.default; def = ' DEFAULT ' + (d && typeof d === 'object' && 'queryChunks' in d ? dialect.sqlToQuery(d as any).sql : typeof d === 'string' ? `'${d.replaceAll("'", "''")}'` : typeof d === 'object' ? `'${JSON.stringify(d)}'` : JSON.stringify(d)); } return `"${c.name}" ${c.getSQLType()}${c.primary ? ' PRIMARY KEY' : ''}${c.notNull ? ' NOT NULL' : ''}${def}`; }).join(',')});\n`; }
  return text;
}
let sequence = 0;
async function order(ownerId = 1, amount = '100.00') {
  const [o] = await db.insert(s.mallOrders).values({ userId: ownerId, orderNo: `MALL-SYNTHETIC-${++sequence}`, idempotencyKey: `synthetic_${sequence}`, requestHash: 'a'.repeat(64), amount, invoiceSnapshot: { type: 'PERSONAL', buyerName: 'Synthetic', email: null } as any }).returning();
  const [p] = await db.insert(s.mallPayments).values({ orderId: o.id, userId: ownerId, purpose: 'BASE', amount }).returning();
  const [g] = await db.insert(s.mallFulfillmentGroups).values({ orderId: o.id, warehouseId: 1, deliveryMode: 'WAREHOUSE', saleMode: 'IN_STOCK', warehouseSnapshot: {} as any, extraChargeStatus: 'NOT_REQUIRED' }).returning();
  const [item] = await db.insert(s.mallOrderItems).values({ orderId: o.id, groupId: g.id, productId: 1, skuId: 1, quantity: 1, warehouseId: 1, deliveryMode: 'WAREHOUSE', saleMode: 'IN_STOCK', unitPrice: amount, lineTotal: amount, snapshot: { productName: 'Synthetic Product', unitPrice: amount } as any }).returning();
  return { o, p, g, item };
}
const guards = { assertEnabledTx: async () => ({ fingerprint: 'synthetic-approved-policy-v1', maxCoinDiscountBps: 10000 }) };
async function ready() { configureMallDeductionFunding({ guards, coins: mallPiggyCoinFunding }); await db.update(s.wallets).set({ balance: '1000.00', points: '123.45' }).where(eq(s.wallets.userId,1)); await pool.query('UPDATE piggy_coin_accounts SET balance_coins=10000 WHERE user_id=1'); }
async function quoted(id: number, cashCents = '2000', coins = '100') { const q = await service.quote(1, { orderId:id, cashCents, coins }); expect(q.eligible).toBe(true); return { orderId:id, cashCents, coins, expectedRevision:q.revision, confirmationToken:q.confirmationToken!, operationKey:`synthetic_original_${id}` }; }
const caller = (id:number) => mallRouter.createCaller({ user: { id, isActive:true }, req:{}, res:{} } as any);
const enabled = process.env.MALL_DEDUCTIONS_PG17 === '1';
beforeAll(async () => {
  if (!enabled) return;
  const dir = (await pool.query('SHOW data_directory')).rows[0].data_directory;
  expect(dir).toBe(`${root}tests/mall-deductions/pgdata`);
  expect(process.env.DATABASE_URL ?? '').toBe('');
  const version = (await pool.query('SHOW server_version')).rows[0].server_version; expect(version.startsWith('17.12')).toBe(true);
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public'); await pool.query(fixtureDDL());
  await pool.query('ALTER TABLE mall_payments ADD CONSTRAINT "mallPayments_amount_check" CHECK(amount > 0)');
  await pool.query(readFileSync(`${root}/drafts/mall-deductions.sql`,'utf8'));
  await pool.query(readFileSync(`${root}/drafts/piggy-coins.sql`,'utf8'));
  await db.insert(s.users).values([{ id:1, openId:'mall-synthetic-1', isActive:true }, { id:2, openId:'mall-synthetic-2', isActive:true }]);
  await db.insert(s.wallets).values({ userId:1, balance:'1000.00', points:'123.45' });
  await db.insert(s.mallSkus).values({ id:1, productId:1, skuCode:'synthetic', combinationKey:'synthetic', warehousePrice:'100.00', directPrice:'100.00', saleMode:'IN_STOCK', stockOnHand:100, stockReserved:100, warehouseId:1 } as any);
  await db.transaction(tx => postPiggyCoinLedgerTx(tx as any, { userId:1, deltaCoins:10000, kind:'SYNTHETIC_TEST_GRANT', businessKey:'synthetic:mall:grant' }));
  await db.insert(s.systemSettings).values({key:'amego_company_ban',value:'12345678'});
  seams.getDb.mockResolvedValue(db); seams.withTransaction.mockImplementation((f:any) => db.transaction(f));
});
afterAll(async () => { await pool.end(); });
describe.skipIf(!enabled)('mall actual service + router on PG17 synthetic only', () => {
  it('missing persisted guard blocks quote without debiting; router requires session; no cross owner', async () => {
    const {o}=await order(); installMallDeductionFunding();
    const q=await caller(1).deductionQuote({orderId:o.id,cashCents:'100',coins:'10'}); expect(q.eligible).toBe(false);
    await expect(caller(2).deductionQuote({orderId:o.id,cashCents:'100',coins:'10'})).rejects.toThrow('MALL_ORDER_NOT_FOUND');
    await expect(mallRouter.createCaller({user:null} as any).deductionQuote({orderId:o.id,cashCents:'100',coins:'10'})).rejects.toThrow();
    const [w]=await db.select().from(s.wallets); expect(w.points).toBe('123.45'); expect(w.balance).toBe('1000.00');
  });
  it('real persisted policy gates quote, approved effective core policy opens exact server cap only', async () => {
    await ready(); const {o}=await order();
    await db.insert(s.systemSettings).values({key:'mall_deductions_policy',value:{version:1,enabled:true,maxCoinDiscountBps:5000}});
    await pool.query("UPDATE piggy_coin_policy SET enabled=true,effective_at=now()-interval '1 minute' WHERE id=1");
    installMallDeductionFunding();
    const persistedQuote=await service.quote(1,{orderId:o.id,cashCents:'2000',coins:'100'}); expect(persistedQuote, JSON.stringify(persistedQuote)).toMatchObject({eligible:true});
    expect((await service.quote(1,{orderId:o.id,cashCents:'0',coins:'501'})).eligible).toBe(false);
    await pool.query("UPDATE piggy_coin_policy SET effective_at=now()+interval '1 day' WHERE id=1");
    expect((await service.quote(1,{orderId:o.id,cashCents:'2000',coins:'100'})).eligible).toBe(false);
    await db.delete(s.systemSettings).where(eq(s.systemSettings.key,'mall_deductions_policy'));
    await pool.query('UPDATE piggy_coin_policy SET enabled=false,effective_at=null WHERE id=1');
  });
  it('atomic double deduction, exact router receipt replay and changed key payload conflict', async () => {
    await ready(); const {o}=await order(), input=await quoted(o.id);
    const r=await caller(1).deductionConfirm(input); expect(r).toMatchObject({unit:'COIN_V1',cashCents:'2000',coins:'100',coinDiscountCents:'1000',bankDueCents:'7000',invoiceBasisVersion:2,invoiceBasisCents:'7000'});
    expect(await caller(1).deductionConfirm(input)).toEqual(r);
    expect((await caller(1).deductionState({orderId:o.id})).active).toEqual(r);
    await expect(caller(2).deductionState({orderId:o.id})).rejects.toThrow();
    expect(await caller(1).deductionReceipt({orderId:o.id,operationKey:input.operationKey})).toEqual({state:'COMMITTED',result:r});
    await expect(caller(1).deductionConfirm({...input,coins:'101'})).rejects.toThrow('MALL_OPERATION_KEY_REUSED');
    const [w]=await db.select().from(s.wallets); expect(w.balance).toBe('980.00'); expect(w.points).toBe('123.45');
    expect((await pool.query('SELECT balance_coins FROM piggy_coin_accounts WHERE user_id=1')).rows[0].balance_coins).toBe('9900');
    expect((await db.select().from(s.mallOrders).where(eq(s.mallOrders.id,o.id)))[0].amount).toBe('100.00');
  });
  it('over limit/balance blocks; stale wallet and revision reconfirm; absence receipt stays UNKNOWN', async () => {
    await ready(); const {o}=await order();
    expect((await service.quote(1,{orderId:o.id,cashCents:'999999',coins:'0'})).eligible).toBe(false);
    expect((await service.quote(1,{orderId:o.id,cashCents:'10000',coins:'1'})).eligible).toBe(false);
    const input=await quoted(o.id); await db.update(s.wallets).set({balance:'999.00'}).where(eq(s.wallets.userId,1));
    await expect(service.confirm(1,input)).rejects.toThrow('MALL_RECONFIRM_REQUIRED');
    expect(await service.receipt(1,{orderId:o.id,operationKey:input.operationKey})).toEqual({state:'UNKNOWN',result:null});
  });
  it('parallel same key replays exact receipt; competing order keys cannot double-debit', async () => {
    await ready(); const {o}=await order(), input=await quoted(o.id); const r=await Promise.all([service.confirm(1,input),service.confirm(1,input)]); expect(r[0]).toEqual(r[1]);
    const next=await order(), other=await quoted(next.o.id); const competing=await Promise.allSettled([service.confirm(1,other),service.confirm(1,{...other,operationKey:`different_original_${next.o.id}`})]); expect(competing.filter(x=>x.status==='fulfilled')).toHaveLength(1);
  });
  it('canonical cancellation restores cash/coins once in same TX and leaves exact release receipt', async () => {
    await ready(); const {o}=await order(), input=await quoted(o.id); const r=await service.confirm(1,input);
    const cancelled=await cancel(1,{orderId:o.id,reason:'synthetic cancel'}); expect(cancelled.outcome).toBe('CANCELLED');
    expect((await db.select().from(s.wallets))[0].balance).toBe('1000.00'); expect((await pool.query('SELECT balance_coins FROM piggy_coin_accounts WHERE user_id=1')).rows[0].balance_coins).toBe('10000');
    expect((await service.receipt(1,{orderId:o.id,operationKey:`release_${r.operationId}`})).state).toBe('COMMITTED');
    await cancel(1,{orderId:o.id,reason:'synthetic cancel'}); expect((await db.select().from(s.wallets))[0].balance).toBe('1000.00');
    expect((await db.select().from(s.wallets))[0].points).toBe('123.45');
  });
  it('coin debit rolls back when cash adapter/CAS fails; no orphan ledger or receipt', async () => {
    await ready(); const {o}=await order(), input=await quoted(o.id);
    await pool.query(`CREATE FUNCTION mall_synthetic_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic cash failure'; END $$; CREATE TRIGGER mall_synthetic_failure BEFORE UPDATE ON wallets FOR EACH ROW EXECUTE FUNCTION mall_synthetic_fail()`);
    try { await expect(service.confirm(1,input)).rejects.toThrow(); } finally { await pool.query('DROP TRIGGER mall_synthetic_failure ON wallets; DROP FUNCTION mall_synthetic_fail()'); }
    expect((await pool.query("SELECT count(*)::int n FROM piggy_coin_ledger WHERE business_key=$1",[`fund:mall:${o.id}`])).rows[0].n).toBe(0);
    expect((await service.receipt(1,{orderId:o.id,operationKey:input.operationKey})).state).toBe('UNKNOWN');
  });
  it('actual paid invoice excludes both cash and coins; exact bank-paid basis', async () => {
    await ready(); const f=await order(); await service.confirm(1,await quoted(f.o.id));
    await db.update(s.mallPayments).set({status:'APPROVED',reviewedAt:new Date(),reviewedBy:2}).where(eq(s.mallPayments.id,f.p.id));
    const pay=await db.select().from(s.mallPayments).where(eq(s.mallPayments.orderId,f.o.id));
    const payload=await db.transaction(tx=>buildMallPaidInvoiceTx(tx as any,f.o,[f.item],pay,[f.g],[],'AMEGO:12345678:f0401-v397'));
    expect(payload.totalAmount).toBe('70.00'); expect(payload.items.reduce((sum,i)=>sum+Number(i.amount),0)).toBe(70);
  });
  it('full internal funding permits zero bank due under exact DB exception, cancels once without fake proof', async () => {
    await ready(); const {o}=await order(); const r=await service.confirm(1,await quoted(o.id,'9000','100')); expect(r.bankDueCents).toBe('0');
    const payment=(await db.select().from(s.mallPayments).where(eq(s.mallPayments.id,r.paymentId)))[0]; expect(payment.proofUrl).toBeNull(); expect(payment.status).toBe('APPROVED');
    expect((await cancel(1,{orderId:o.id,reason:'synthetic internal cancellation'})).outcome).toBe('CANCELLED');
    expect((await db.select().from(s.wallets))[0].balance).toBe('1000.00');
    await cancel(1,{orderId:o.id,reason:'synthetic internal cancellation'}); expect((await db.select().from(s.wallets))[0].balance).toBe('1000.00');
  });
  it('confirmed full bank refund restores exact original internal funding; partial bank refund is blocked', async () => {
    await ready(); const f=await order(); await service.confirm(1,await quoted(f.o.id));
    await db.update(s.mallOrders).set({status:'RETURN_REQUESTED',paymentStatus:'APPROVED'}).where(eq(s.mallOrders.id,f.o.id));
    await db.update(s.mallPayments).set({status:'APPROVED',reviewedAt:new Date(),reviewedBy:2}).where(eq(s.mallPayments.id,f.p.id));
    const [ret]=await db.insert(s.mallReturns).values({orderId:f.o.id,userId:1,reason:'synthetic full refund',status:'APPROVED'}).returning();
    const refund={returnId:ret.id,amount:'70.00',bankReference:'synthetic-bank-refund',refundedAt:new Date().toISOString()};
    await expect(recordRefund(2,{...refund,amount:'69.00'})).rejects.toThrow('商城有內部扣抵');
    const r=await recordRefund(2,refund); expect(r.status).toBe('REFUNDED'); expect((await db.select().from(s.wallets))[0].balance).toBe('1000.00');
    expect((await pool.query('SELECT balance_coins FROM piggy_coin_accounts WHERE user_id=1')).rows[0].balance_coins).toBe('10000');
    await recordRefund(2,refund); expect((await db.select().from(s.wallets))[0].balance).toBe('1000.00');
  });
  it('1304 actual availability API and original durable controller over HTTP read own balances before one confirm', async () => {
    await ready(); const f=await order(); const rpc=router({mall:mallRouter,piggyCoins:createPiggyCoinsRouter(db as any)});
    const server=createHTTPServer({router:rpc,basePath:'/api/trpc/',createContext:({req,res})=>({req,res,user:req.headers.authorization==='Bearer synthetic-mall-token'?{id:1,isActive:true}:null} as any)});
    const originalHandler=server.listeners('request')[0] as Function; server.removeAllListeners('request');
    server.on('request',(req,res)=>{if(req.url==='/api/v1/cash-wallet') {if(req.headers.authorization!=='Bearer synthetic-mall-token'){res.statusCode=401;res.end('{}');return;}void createCashWalletService(db as any).balance(1).then(v=>{res.setHeader('content-type','application/json');res.end(JSON.stringify({data:v,error:null,meta:{}}));}).catch(()=>{res.statusCode=500;res.end('{}');});} else originalHandler(req,res);});
    await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
    try {
      const addr=server.address();if(!addr||typeof addr==='string')throw Error('HTTP address required');const owner=createSessionManager();owner.observeAccount(1,owner.current());const scope=owner.current();
      const transport=createTransport({baseUrl:`http://127.0.0.1:${addr.port}`,session:owner,tokens:{access:async()=> 'synthetic-mall-token'} as any});
      expect(await createMallAvailabilityApi(transport).read({scope})).toEqual({cashCents:'100000',coins:'10000'});
      const values=new Map<string,string>(),storage={getItemAsync:async(k:string)=>values.get(k)??null,setItemAsync:async(k:string,v:string)=>{values.set(k,v);},deleteItemAsync:async(k:string)=>{values.delete(k);}};
      const c=createMallDeductionsController({api:createMallDeductionsApi(transport),storage,owner,scope,orderId:f.o.id,nonce:()=>`mall_short_1304_original_${f.o.id}`});
      const q=await c.preview('1000','100');expect(q.invoiceBasisCents).toBe('8000');const r=await c.confirm(q);expect(r.bankDueCents).toBe('8000');expect(c.snapshot()?.invoiceBasisVersion).toBe(2);
      const restored=createMallDeductionsController({api:createMallDeductionsApi(transport),storage,owner,scope,orderId:f.o.id,nonce:()=>{throw Error('must not create new key');}});await restored.resume();expect(await restored.checkReceipt()).toEqual(r);await expect(restored.confirm(q)).rejects.toThrow('原操作已送出');
      expect(await createMallAvailabilityApi(transport).read({scope})).toEqual({cashCents:'99000',coins:'9900'});expect((await db.select().from(s.wallets))[0].points).toBe('123.45');
    } finally {await new Promise<void>((resolve,reject)=>server.close(e=>e?reject(e):resolve()));}
  });
  it('real App client over loopback HTTP reaches protected mall router and exact PG17 receipt', async () => {
    await ready(); const f=await order(); const rpc=router({mall:mallRouter});
    const server=createHTTPServer({router:rpc,basePath:'/api/trpc/',createContext:({req,res})=>({req,res,user:req.headers.authorization==='Bearer synthetic-mall-token'?{id:1,isActive:true}:null} as any)});
    await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
    try {
      const addr=server.address(); if (!addr || typeof addr==='string') throw Error('local HTTP address required');
      const owner=createSessionManager(); owner.observeAccount(1,owner.current());
      const client=createMallDeductionsApi(createTransport({baseUrl:`http://127.0.0.1:${addr.port}`,session:owner,tokens:{access:async()=> 'synthetic-mall-token'} as any}));
      const scope=owner.current(),q=await client.quote({orderId:f.o.id,cashCents:'2000',coins:'100'},{scope});expect(q.eligible).toBe(true);
      const r=await client.confirm({orderId:f.o.id,cashCents:'2000',coins:'100',expectedRevision:q.revision,confirmationToken:q.confirmationToken!,operationKey:`http_original_key_${f.o.id}`},{scope});
      expect(r.bankDueCents).toBe('7000');expect(r.invoiceBasisCents).toBe('7000');expect((await client.receipt({orderId:f.o.id,operationKey:r.operationKey},{scope})).result).toEqual(r);
      expect((await client.state(f.o.id,{scope})).active).toEqual(r);
    } finally { await new Promise<void>((resolve,reject)=>server.close(e=>e?reject(e):resolve())); }
  });
  it('shipment-only newcomer coupon cannot fulfill mall; pending item request never changes money', async () => {
    await ready(); const {o}=await order();
    await pool.query(`INSERT INTO piggy_coin_inventory(id,user_id,title,kind,benefit,business_key) VALUES('22222222-2222-4222-8222-222222222222',1,'synthetic newcomer voucher','VOUCHER','{"scope":"shipment","moneyCents":10000}'::jsonb,'synthetic:scope:only')`);
    await expect(db.transaction(tx=>consumePiggyCoinItemTx(tx as any,{userId:1,inventoryId:'22222222-2222-4222-8222-222222222222',orderKind:'mall',orderId:o.id,eligibleMoneyCents:10000,existingDiscountCents:0,businessKey:'synthetic:mall:coupon'}))).rejects.toThrow('COIN_ITEM_SCOPE_MISMATCH');
    expect((await pool.query(`SELECT status FROM piggy_coin_inventory WHERE id='22222222-2222-4222-8222-222222222222'`)).rows[0].status).toBe('AVAILABLE');
    expect((await db.select().from(s.mallPayments).where(eq(s.mallPayments.orderId,o.id)))[0].amount).toBe('100.00');
  });

  it('requested 20000 gross / 1000 wallet / 100 coins yields 18000 quote, receipt, paid guard and issued invoice', async () => {
    await ready(); const f=await order(1,'200.00');
    const q=await service.quote(1,{orderId:f.o.id,cashCents:'1000',coins:'100'});
    expect(q).toMatchObject({eligible:true,grossCents:'20000',coinDiscountCents:'1000',bankDueCents:'18000',invoiceBasisCents:'18000'});
    const input=await quoted(f.o.id,'1000','100'),r=await service.confirm(1,input);
    expect(r).toMatchObject({invoiceBasisVersion:2,invoiceBasisCents:'18000',bankDueCents:'18000'});
    await db.update(s.mallPayments).set({status:'REVIEWING',proofUrl:'https://fixture.invalid/proof.jpg',submittedAt:new Date()}).where(eq(s.mallPayments.id,f.p.id));
    const adapter={issue:vi.fn(async(payload:any)=>{expect(payload.totalAmount).toBe('180.00');return {code:0,invoice_number:'AB12345678',invoice_date:'20261214'};}),lookup:vi.fn()};
    await reviewPayment(2,{paymentId:f.p.id,approved:true,operationKey:`review_original_${f.o.id}`,expectedOrderRevision:r.revision,expectedProofEventId:null},adapter);
    const [intent]=await db.select().from(s.mallInvoiceIntents).where(eq(s.mallInvoiceIntents.orderId,f.o.id));
    expect(intent.state).toBe('CONFIRMED');expect(intent.payload.totalAmount).toBe('180.00');
    expect(intent.payload.items.reduce((n,i)=>n+Number(i.amount),0)).toBe(180);
    expect(adapter.issue).toHaveBeenCalledTimes(1);expect(adapter.lookup).not.toHaveBeenCalled();
    const frozen=structuredClone(intent),payments=await db.select().from(s.mallPayments).where(eq(s.mallPayments.orderId,f.o.id));
    expect(payments[0].amount).toBe('180.00');expect(payments[0].status).toBe('APPROVED');
    const ticket=await db.transaction(async tx=>prepareMallInvoiceInTransaction(tx as any,await orderLock(tx as any,f.o.id),2));
    await dispatchPreparedMallInvoice(2,ticket!,adapter);
    expect((await db.select().from(s.mallInvoiceIntents).where(eq(s.mallInvoiceIntents.id,intent.id)))[0]).toEqual(frozen);
    expect(await service.confirm(1,input)).toEqual(r);expect(adapter.issue).toHaveBeenCalledTimes(1);
  });
  it('wrong paid amount fails closed and preserves reviewing payment, original funding and no invoice', async () => {
    await ready(); const f=await order(),input=await quoted(f.o.id),r=await service.confirm(1,input);
    await db.update(s.mallPayments).set({amount:'90.00',status:'REVIEWING',proofUrl:'https://fixture.invalid/proof.jpg',submittedAt:new Date()}).where(eq(s.mallPayments.id,f.p.id));
    const adapter={issue:vi.fn(),lookup:vi.fn()};
    await expect(reviewPayment(2,{paymentId:f.p.id,approved:true,operationKey:`review_wrong_${f.o.id}`,expectedOrderRevision:r.revision,expectedProofEventId:null},adapter)).rejects.toThrow('訂單金額與付款金額不一致');
    expect((await db.select().from(s.mallPayments).where(eq(s.mallPayments.id,f.p.id)))[0].status).toBe('REVIEWING');
    expect(await service.confirm(1,input)).toEqual(r);expect(adapter.issue).not.toHaveBeenCalled();
    expect(await db.select().from(s.mallInvoiceIntents).where(eq(s.mallInvoiceIntents.orderId,f.o.id))).toHaveLength(0);
  });
  it('invoice UNKNOWN never reissues: lookup only original key, merchant and frozen paid amounts', async () => {
    await ready(); const f=await order();await service.confirm(1,await quoted(f.o.id));
    await db.update(s.mallPayments).set({status:'APPROVED',reviewedAt:new Date(),reviewedBy:2}).where(eq(s.mallPayments.id,f.p.id));
    const ticket=await db.transaction(async tx=>prepareMallInvoiceInTransaction(tx as any,await orderLock(tx as any,f.o.id),2));
    const adapter={issue:vi.fn(async()=>{throw new Error('synthetic invoice timeout');}),lookup:vi.fn(async()=>({code:71}))};
    await dispatchPreparedMallInvoice(2,ticket!,adapter);
    const [before]=await db.select().from(s.mallInvoiceIntents).where(eq(s.mallInvoiceIntents.orderId,f.o.id));expect(before.state).toBe('UNKNOWN');
    await dispatchPreparedMallInvoice(2,ticket!,adapter);expect(adapter.issue).toHaveBeenCalledTimes(1);
    expect(adapter.lookup).toHaveBeenCalledWith(`MALL-${f.o.id}`,'AMEGO:12345678:f0401-v397');
    const [after]=await db.select().from(s.mallInvoiceIntents).where(eq(s.mallInvoiceIntents.orderId,f.o.id));
    expect(after.payload).toEqual(before.payload);expect(after.payloadHash).toBe(before.payloadHash);expect(after.state).toBe('UNKNOWN');
    expect((await db.select().from(s.mallPayments).where(eq(s.mallPayments.id,f.p.id)))[0].status).toBe('APPROVED');
  });
  it.each([['10000','0'],['9000','100'],['0','1000']])('zero invoice for cash=%s coins=%s is FINANCE_REQUIRED before dispatch; never 0-value issue',async(cash,coins)=>{
    await ready();const f=await order(),r=await service.confirm(1,await quoted(f.o.id,cash,coins));
    expect(r.bankDueCents).toBe('0');expect(r.invoiceBasisCents).toBe('0');
    const ticket=await db.transaction(async tx=>prepareMallInvoiceInTransaction(tx as any,await orderLock(tx as any,f.o.id),2));
    expect(ticket?.state).toBe('FINANCE_REQUIRED');const adapter={issue:vi.fn(),lookup:vi.fn()};await dispatchPreparedMallInvoice(2,ticket!,adapter);
    const [invoice]=await db.select().from(s.invoices).where(eq(s.invoices.id,ticket!.invoiceId));
    expect(invoice.totalAmount).toBe('0.00');expect(invoice.errorMessage).toContain('零元發票');expect(adapter.issue).not.toHaveBeenCalled();expect(adapter.lookup).not.toHaveBeenCalled();
    // A frozen finance result is retained, and cannot silently free/reprice the original funding.
    const before=await service.receipt(1,{orderId:f.o.id,operationKey:r.operationKey});
    expect((await cancel(1,{orderId:f.o.id,reason:'synthetic frozen zero invoice'})).outcome).toBe('REQUESTED');
    expect((await caller(1).deductionState({orderId:f.o.id})).release).toBeNull();
    expect(await service.receipt(1,{orderId:f.o.id,operationKey:r.operationKey})).toEqual(before);
  });
  it('cash-only zero bank funding cancels once using original cash with no coin refund or repricing',async()=>{
    await ready();const f=await order(),input=await quoted(f.o.id,'10000','0'),r=await service.confirm(1,input);
    expect(r.invoiceBasisCents).toBe('0');await cancel(1,{orderId:f.o.id,reason:'synthetic cash-only cancel'});await cancel(1,{orderId:f.o.id,reason:'synthetic cash-only cancel'});
    expect((await db.select().from(s.wallets))[0].balance).toBe('1000.00');expect((await pool.query('SELECT balance_coins FROM piggy_coin_accounts WHERE user_id=1')).rows[0].balance_coins).toBe('10000');
    expect(await service.confirm(1,input)).toEqual(r);
  });
  it.each(['cancel','saved-failure','issued'])('legacy unversioned immutable receipt retains original 9000 basis and %s result',async(mode)=>{
    await ready();const f=await order(),input=await quoted(f.o.id),id=randomUUID(),at=new Date();
    // Construct an original v1 fixture, never rewrite an existing committed receipt to v2.
    const legacy=await db.transaction(async tx=>{
      await mallPiggyCoinFunding.snapshotTx(tx as any,1,true);
      const coin=await mallPiggyCoinFunding.debitTx(tx as any,{ownerId:1,coins:'100',orderId:f.o.id,operationId:id,at});
      const wallet=await mallWalletTx(tx as any,1,true),cash=await changeMallCashTx(tx as any,wallet,-2000n,f.o.id,at);
      const result={operationId:id,operationKey:input.operationKey,orderId:f.o.id,ownerId:1,paymentId:f.p.id,revision:2,unit:'COIN_V1',coins:'100',coinDiscountCents:'1000',cashCents:'2000',grossCents:'10000',bankDueCents:'7000',invoiceBasisCents:'9000',balanceAfterCents:'98000',kind:'APPLY',originalOperationId:null};
      await tx.update(s.mallPayments).set({amount:'70.00'}).where(eq(s.mallPayments.id,f.p.id));await tx.update(s.mallOrders).set({revision:2}).where(eq(s.mallOrders.id,f.o.id));
      await tx.insert(ops).values({id,ownerId:1,orderId:f.o.id,kind:'APPLY',operationKey:input.operationKey,requestHash:cashHash({v:1,ownerId:1,data:input}),evidence:{version:1,walletId:wallet.id,cashLedgerId:cash.transactionId,coinReceiptId:coin.receiptId},result});return result;
    });
    expect(await service.confirm(1,input)).toEqual(legacy);expect((await caller(1).deductionState({orderId:f.o.id})).active).toEqual(legacy);
    const pay=await db.select().from(s.mallPayments).where(eq(s.mallPayments.orderId,f.o.id));
    const payload=await db.transaction(tx=>buildMallPaidInvoiceTx(tx as any,f.o,[f.item],pay.map(p=>({...p,status:'APPROVED',reviewedAt:at,reviewedBy:2})),[f.g],[],'AMEGO:12345678:f0401-v397'));
    expect(payload.totalAmount).toBe('90.00');
    if(mode!=='cancel'){
      const [invoice]=await db.insert(s.invoices).values({orderId:payload.orderKey,userId:1,shipmentId:null,buyerIdentifier:payload.buyerIdentifier,buyerName:payload.buyerName,buyerEmail:payload.buyerEmail,totalAmount:payload.totalAmount,salesAmount:payload.salesAmount,taxAmount:payload.taxAmount,items:[],status:mode==='issued'?'issued':'error',invoiceNumber:mode==='issued'?'CD87654321':null,errorMessage:mode==='issued'?null:'original saved financial failure'}).returning();
      const [intent]=await db.insert(s.mallInvoiceIntents).values({orderId:f.o.id,invoiceId:invoice.id,orderKey:payload.orderKey,merchantIdentity:payload.merchantIdentity,payload,payloadHash:invoicePayloadHash(payload),state:mode==='issued'?'CONFIRMED':'FINANCE_REQUIRED',lastError:mode==='issued'?null:'original saved financial failure',preparedBy:2}).returning();
      await db.update(s.mallOrders).set({invoiceId:invoice.id,invoiceRequestKey:payload.orderKey,invoiceStatus:mode==='issued'?'ISSUED':'ERROR',invoiceNumber:invoice.invoiceNumber}).where(eq(s.mallOrders.id,f.o.id));
      const ticket=await db.transaction(async tx=>prepareMallInvoiceInTransaction(tx as any,await orderLock(tx as any,f.o.id),2));
      const adapter={issue:vi.fn(),lookup:vi.fn()};await dispatchPreparedMallInvoice(2,ticket!,adapter);
      expect((await db.select().from(s.mallInvoiceIntents).where(eq(s.mallInvoiceIntents.id,intent.id)))[0]).toEqual(intent);
      expect((await db.select().from(s.invoices).where(eq(s.invoices.id,invoice.id)))[0]).toEqual(invoice);
      expect(await service.confirm(1,input)).toEqual(legacy);expect(adapter.issue).not.toHaveBeenCalled();expect(adapter.lookup).not.toHaveBeenCalled();return;
    }
    await cancel(1,{orderId:f.o.id,reason:'synthetic legacy cancellation'});expect(await service.confirm(1,input)).toEqual(legacy);
    expect((await db.select().from(s.wallets))[0].balance).toBe('1000.00');
    const release=(await service.receipt(1,{orderId:f.o.id,operationKey:`release_${id}`})).result;
    expect(release).toMatchObject({cashCents:'2000',coins:'100',invoiceBasisCents:'9000',originalOperationId:id});
  });
  it('largest-remainder allocation across source items excludes both deductions exactly',async()=>{
    await ready();const f=await order(1,'3.00');
    const lines=[{...f.item,id:100001,unitPrice:'1.00',lineTotal:'1.00',snapshot:{...f.item.snapshot,unitPrice:'1.00'}},{...f.item,id:100002,unitPrice:'2.00',lineTotal:'2.00',snapshot:{...f.item.snapshot,unitPrice:'2.00'}}];
    const r=await service.confirm(1,await quoted(f.o.id,'1','1'));
    const pay=(await db.select().from(s.mallPayments).where(eq(s.mallPayments.id,r.paymentId))).map(p=>({...p,status:'APPROVED' as const,reviewedAt:new Date(),reviewedBy:2}));
    const payload=await db.transaction(tx=>buildMallPaidInvoiceTx(tx as any,f.o,lines,pay,[f.g],[],'AMEGO:12345678:f0401-v397'));
    expect(payload.totalAmount).toBe('2.89');expect(payload.items.map(i=>i.amount)).toEqual(['0.96','1.93']);
  });

  it('cancel cash failure rolls back original coin refund and release; retry restores only original deductions',async()=>{
    await ready();const f=await order(),input=await quoted(f.o.id),r=await service.confirm(1,input);
    await pool.query(`CREATE FUNCTION mall_synthetic_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic cancel cash failure'; END $$; CREATE TRIGGER mall_synthetic_failure BEFORE UPDATE ON wallets FOR EACH ROW EXECUTE FUNCTION mall_synthetic_fail()`);
    try{await expect(cancel(1,{orderId:f.o.id,reason:'synthetic cancel rollback'})).rejects.toThrow('Failed query: update "wallets"');}finally{await pool.query('DROP TRIGGER mall_synthetic_failure ON wallets; DROP FUNCTION mall_synthetic_fail()');}
    expect((await caller(1).deductionState({orderId:f.o.id})).release).toBeNull();
    expect((await db.select().from(s.wallets))[0].balance).toBe('980.00');expect((await pool.query('SELECT balance_coins FROM piggy_coin_accounts WHERE user_id=1')).rows[0].balance_coins).toBe('9900');
    expect(await service.confirm(1,input)).toEqual(r);expect((await cancel(1,{orderId:f.o.id,reason:'synthetic cancel rollback'})).outcome).toBe('CANCELLED');
    expect((await db.select().from(s.wallets))[0].balance).toBe('1000.00');expect((await pool.query('SELECT balance_coins FROM piggy_coin_accounts WHERE user_id=1')).rows[0].balance_coins).toBe('10000');
  });
  it.each([['2000','0','80.00'],['0','100','90.00']])('cash=%s coins=%s partial invoice equals actual paid %s',async(cash,coins,total)=>{
    await ready();const f=await order(),r=await service.confirm(1,await quoted(f.o.id,cash,coins));
    const pay=(await db.select().from(s.mallPayments).where(eq(s.mallPayments.id,r.paymentId))).map(p=>({...p,status:'APPROVED' as const,reviewedAt:new Date(),reviewedBy:2}));
    const payload=await db.transaction(tx=>buildMallPaidInvoiceTx(tx as any,f.o,[f.item],pay,[f.g],[],'AMEGO:12345678:f0401-v397'));
    expect(payload.totalAmount).toBe(total);expect(Number(r.invoiceBasisCents)).toBe(Number(total)*100);
  });

});

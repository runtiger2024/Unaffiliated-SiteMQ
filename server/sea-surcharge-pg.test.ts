import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { eq } from 'drizzle-orm';
import express from 'express';
import type { Server } from 'node:http';
import { readFileSync } from 'node:fs';
import { TRPCError } from '@trpc/server';
const io = vi.hoisted(() => ({ db: null as any, provider: vi.fn(() => { throw Error('PROVIDER_FORBIDDEN'); }), dispatch: vi.fn() }));
vi.mock('./db', () => ({ getDb: async () => io.db, withTransaction: (fn: any) => io.db.transaction(fn), getUserPermissions: () => { throw Error('UNEXPECTED_PERMISSION_IO'); }, getSettingByKey: async (key:string) => { if(key!=='feature_config') throw Error('UNEXPECTED_SETTING_READ'); return (await io.db.select().from(systemSettings).where(eq(systemSettings.key,key)))[0]; } }));
vi.mock('./_core/env', () => ({ ENV: {} }));
vi.mock('./services/amego', () => ({ issueInvoice: io.provider }));
vi.mock('./services/ecpay',()=>({createPaymentOrder:io.dispatch,verifyCallback:()=>{throw Error('UNEXPECTED_CALLBACK_VERIFY');}}));
vi.mock('./services/newebpay',()=>({createNewebpayFormHtml:io.dispatch}));
vi.mock('./services/sinopac',()=>({createSinopacOrder:io.dispatch,querySinopacPayment:()=>{throw Error('UNEXPECTED_PROVIDER_QUERY');},getSinopacConfig:()=>{throw Error('UNEXPECTED_PROVIDER_CONFIG');}}));
vi.mock('./storage',()=>({storagePut:()=>{throw Error('UNEXPECTED_STORAGE_IO');}}));
import {paymentRouter} from './routers/payment';
import { users, warehouses, shipments, packages, payments, invoices, shipmentStatusEvents, bankTransfers, paymentProofEvents, systemSettings } from '../drizzle/schema';
import { cashWalletOperations } from '../drizzle/cashWalletSchema';
import { DEFAULT_RATE_CONFIG, normalizeRateConfig } from './services/pricing';
import { createSeaSettlementContext, calculateConfirmedSeaSettlement } from './services/seaExpressSettlement';
import { warehouseDigest } from './services/warehouseOperations';
import { seedSeaFinancialCashFixture } from './services/seaFinancialCashFixture.test-adapter';
import { readSeaExpressInvoiceAppProjection } from './services/seaExpressInvoiceApp';
import { reserveSeaExpressPayment, finishSeaExpressPaymentIntent, readSeaExpressPaymentReference, approveSeaExpressPayment, readSeaExpressInvoiceCheckoutProjection, reserveSeaExpressInvoice, finishSeaExpressInvoiceIntent, recordSeaFullCashPaidIntentTx, lockSeaExpressFinancialContext } from './services/seaExpressFinancialGuard';
import { assertSeaInvoiceDispatchPrecision } from './services/seaExpressInvoiceAmounts';
import { registerSeaExpressInvoiceAppRoutes } from './routers/seaExpressInvoiceApp';
import { createSeaExpressApi } from '../../app/src/lib/shipping/seaExpressApi';
import { createTransport } from '../../app/src/api/transport';
import { createSessionManager } from '../../app/src/auth/session';
import { createTokenVault } from '../../app/src/auth/tokenVault';
let pool: Pool, db: ReturnType<typeof drizzle>, server: Server, origin: string, calculated: ReturnType<typeof calculateConfirmedSeaSettlement>, quote: any;
const target = { relatedType: 'shipment' as const, relatedId: 1 }, member = { role: 'MEMBER' as const, id: 10 };
const tables = ['wallets','activity_logs','users','warehouses','shipments','packages','payments','invoices','bank_transfers','payment_proof_events','shipment_status_events','cash_wallet_operations','warehouse_operations','system_settings'];
const status: Record<string, number> = { UNAUTHORIZED:401, FORBIDDEN:403, BAD_REQUEST:400, CONFLICT:409, PRECONDITION_FAILED:412, NOT_FOUND:404 };
async function raw(path = '', token = 'OWNER') { return fetch(`${origin}/api/v1/shipments/1/sea-express/invoice-checkout${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} }); }
async function state() { const out: Record<string,unknown> = {}; for (const t of tables) out[t] = (await pool.query(`SELECT to_jsonb(t) v FROM "${t}" t ORDER BY to_jsonb(t)::text`)).rows; return out; }
async function noWrite(fn: () => Promise<unknown>) { const before = await state(); const value = await fn(); expect(await state()).toEqual(before); expect(io.provider).not.toHaveBeenCalled(); return value; }
async function cash(mode: 'MIXED'|'CASH_FULL', points = false) {
  const [s] = await db.select().from(shipments).where(eq(shipments.id, 1));
  const rows: Record<string, any[]> = { shipments:[s] };
  seedSeaFinancialCashFixture(rows, mode === 'CASH_FULL');
  if (points) { rows.payments[0].amount = '466.00'; }
  await db.update(shipments).set(rows.shipments[0]).where(eq(shipments.id, 1));
  await db.insert(payments).values(rows.payments);
  await db.insert(cashWalletOperations).values(rows.cash_wallet_operations);
  await db.insert(shipmentStatusEvents).values(rows.shipment_status_events);
  await pool.query("SELECT setval('shipment_status_events_id_seq',1,true)");
  if (mode === 'CASH_FULL') await db.transaction(async tx => { const c = await lockSeaExpressFinancialContext(tx, 1, member); await recordSeaFullCashPaidIntentTx(tx, c!.shipment, c!.payments[0], c!.cashFunding); });
}
async function client(token = 'OWNER') {
  const owner = createSessionManager(), scope = owner.observeAccount(token === 'OTHER' ? 20 : 10, owner.current()), values = new Map<string,string>();
  const vault = createTokenVault({ getItemAsync:async k=>values.get(k)??null, setItemAsync:async(k,v)=>{values.set(k,v);}, deleteItemAsync:async k=>{values.delete(k);} }, owner);
  await vault.save(token, 'LOCAL_REFRESH', scope);
  return { scope, owner, api:createSeaExpressApi(createTransport({ baseUrl:origin, tokens:vault, session:owner })) };
}

function val<T>(r:{handled:false}|{handled:true;value:T}):T {if(!r.handled)throw Error('SEA_REQUIRED');return r.value;}
function request(extra:Record<string,unknown>={}) {return {...target,merchantTradeNo:'SEA-FEE-ORIGINAL-KEY',paymentMethod:'credit_card' as const,gateway:'ecpay' as const,canonicalSurcharge:{operationKey:'SEA_SURCHARGE_REQUEST_1',expectedRevision:2,expectedQuoteRevision:1,expectedQuoteDigest:quote.digest},...extra};}
async function reserve(extra:Record<string,unknown>={}) {return val(await reserveSeaExpressPayment(request(extra),member));}
function ref(r:Awaited<ReturnType<typeof reserve>>) {return {...r.identity,paymentId:r.payment.id,merchantTradeNo:r.payment.merchantTradeNo,gateway:r.payment.paymentGateway as 'ecpay'|'newebpay'|'sinopac'|'transfer'};}
async function approved(r:Awaited<ReturnType<typeof reserve>>, amount:unknown=r.payment.amount) {
  return val(await approveSeaExpressPayment(ref(r),{role:'VERIFIED_PROVIDER',userId:10},{kind:'verified_provider',providerTradeNo:'SYNTHETIC-VERIFIED-TRADE',amount}));
}
async function receipt() {return (await pool.query(`SELECT metadata FROM shipment_status_events WHERE "dedupeKey"='sea_canonical_surcharge_v2'`)).rows[0]?.metadata;}
async function savedPoints() {
  const [s]=await db.select().from(shipments).where(eq(shipments.id,1));const amounts={grossAmount:'516.00',netAmount:'466.00',pointsUsed:'50.00',pointsDiscount:'50.00'};
  await db.update(shipments).set({totalCost:466,pointsUsed:'50',pointsDiscount:'50',revision:3,breakdownJson:{...s.breakdownJson,pointsRedemption:{...amounts,version:2,shipmentId:1,userId:10,operationKey:'SEA_HISTORICAL_POINTS',requestHash:'c'.repeat(64),pointsToCashRate:'1.000000',maxRedeemPercent:'1.000000',result:{...amounts,shipmentId:1,revision:3,operationKey:'SEA_HISTORICAL_POINTS',paymentId:1,replayed:false}}}}).where(eq(shipments.id,1));
}

describe('sea canonical surcharge writer + PG17.12 + original paid + protected projection + reserve', () => {
  beforeAll(async () => {
    if (process.env.DATABASE_URL || process.env.SEA_SURCHARGE_PG_QA !== '1') throw Error('OWN_SYNTHETIC_PG_REQUIRED');
    // Constant own endpoint; never read a generic env/provider connection.
    pool = new Pool({ connectionString:'postgresql://ubuntu@127.0.0.1:55436/sea_surcharge_synthetic', max:4, options:'-c timezone=UTC -c statement_timeout=5000 -c lock_timeout=2000' });
    const info=(await pool.query("select current_database() db,current_user usr,current_setting('server_version_num')::int version,inet_server_port() port")).rows[0];
    expect(info).toEqual({db:'sea_surcharge_synthetic',usr:'ubuntu',version:170012,port:55436}); console.info('SEA_INVOICE_PG17_ADMITTED',JSON.stringify(info));
    const fixture=readFileSync(new URL('./fixtures/shipment-dispatch-synthetic.sql',import.meta.url),'utf8');
    await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
    await pool.query([...fixture.matchAll(/CREATE TYPE[^;]+;/g)].map(m=>m[0]).join('\n'));
    await pool.query([...fixture.matchAll(/CREATE TABLE "[\s\S]*?\n\);/g)].map(m=>m[0]).join('\n'));
    await pool.query('ALTER TABLE "users" ADD COLUMN "invoiceEmail" varchar(320)');
    const cashDDL=readFileSync(new URL('./fixtures/cash-wallet-public-qualified-20261211.sql',import.meta.url),'utf8').match(/CREATE TABLE public\.cash_wallet_operations \([\s\S]*?\n\);/)![0];
    await pool.query(cashDDL);
    await pool.query(readFileSync(new URL('../../drafts/sea-invoice.sql',import.meta.url),'utf8'));
    db=drizzle(pool); io.db=db;
    const app=express(); app.use(express.json()); app.use('/api/v1',(req,_res,next)=>{ const token=req.headers.authorization; if(token==='Bearer OWNER'||token==='Bearer OTHER') (req as any).appUser={id:token==='Bearer OWNER'?10:20,isActive:true}; next(); });
    registerSeaExpressInvoiceAppRoutes(app,{ok:(res,data)=>res.json({data,error:null,meta:{}}),callerError:(res,e)=>{const error=e as TRPCError;return res.status(status[error.code]??500).json({data:null,error:{code:error.code??'INTERNAL_SERVER_ERROR',message:error.message},meta:{}});}});
    server=app.listen(0,'127.0.0.1'); await new Promise<void>(r=>server.once('listening',r)); origin=`http://127.0.0.1:${(server.address() as any).port}`;
  });
  beforeEach(async () => {
    io.provider.mockClear(); io.dispatch.mockReset().mockImplementation(()=>{throw Error('UNEXPECTED_DISPATCH');}); await pool.query('DROP TRIGGER IF EXISTS sea_surcharge_fail ON shipment_status_events; DROP TRIGGER IF EXISTS sea_surcharge_paid_fail ON payment_proof_events'); await pool.query(`TRUNCATE ${tables.map(t=>`"${t}"`).join(',')} RESTART IDENTITY CASCADE`);
    await db.insert(systemSettings).values({key:'feature_config',value:{onlinePaymentsEnabled:true,ecpayEnabled:true,newebpayEnabled:true,sinopacEnabled:true,ecpayFeeRate:0.03,newebpayFeeRate:0.02,sinopacFeeRate:0.02}});
    await db.insert(users).values([{id:10,openId:'SEA-SYNTHETIC-OWNER',isActive:true},{id:20,openId:'SEA-SYNTHETIC-OTHER',isActive:true}]);
    await pool.query('TRUNCATE wallets RESTART IDENTITY CASCADE; INSERT INTO wallets(id,"userId") VALUES(1,10)');
    await db.insert(warehouses).values({id:1,code:'TEST',name:'Synthetic',recipient:'Synthetic',phone:'0',address:'Synthetic',isActive:true});
    const source=[1,2].map(id=>({id,userId:10,warehouseId:1,shipmentId:1,status:'IN_SHIPMENT',trackingNumber:`TEST-${id}`,productName:'TEST',billingCategory:'express',sourceOrderId:null,sourceOrderItemId:null,arrivedBoxesJson:[{boxNumber:1,type:'express',weight:4}]}));
    const rates=normalizeRateConfig({...DEFAULT_RATE_CONFIG,categories:{...DEFAULT_RATE_CONFIG.categories,express:{name:'海快',description:'',pricingMode:'sea_express',weightRate:52,volumeRate:52}},seaExpress:{...DEFAULT_RATE_CONFIG.seaExpress,minimumCharge:0}});
    const context=createSeaSettlementContext(source as any,rates,0,1);
    if(!context)throw Error('SYNTHETIC_CONTEXT_REQUIRED');
    calculated=calculateConfirmedSeaSettlement(context,[{id:'A',packingUnit:'final_packed_unit',measurementStatus:'measured',length:30,width:30,height:30,weight:8,sources:[{packageId:1,sourceBoxNumber:1},{packageId:2,sourceBoxNumber:1}]}]);
    quote={shipmentId:1,quoteRevision:1,shipmentRevision:1,state:'AWAITING_ACCEPTANCE',createdAt:'2026-12-01T00:00:00.000Z',expiresAt:'2026-12-30T00:00:00.000Z',acceptedAt:null,totalMoneyCents:51600,packedUnits:[],feeRows:[],reason:'Synthetic quote',remote:{},inspection:null,digest:''};
    quote.digest=warehouseDigest({...quote,digest:undefined,settlement:calculated}); quote.state='ACCEPTED';quote.acceptedAt='2026-12-01T00:01:00.000Z';
    const breakdown={...calculated.breakdown,warehouseSnapshot:{id:1,code:'TEST',name:'Synthetic',recipient:'Synthetic',phone:'0',postalCode:'',address:'Synthetic'},warehouseQuote:{quoteRevision:1,state:'ACCEPTED',digest:quote.digest,acceptedBy:10,acceptedAt:quote.acceptedAt},packingVerification:{source:'warehouse_admin',actorUserId:90,warehouseId:1,measuredAt:'2026-12-01T00:00:00.000Z',note:'Synthetic measured',confirmedRevision:2}};
    await db.insert(shipments).values({id:1,shipmentNo:'SEA-SYNTHETIC',userId:10,warehouseId:1,recipientName:'Synthetic',phone:'0',shippingAddress:'Synthetic',idNumber:'SYNTHETIC',status:'PENDING_PAYMENT',revision:2,packageCount:2,totalCost:calculated.totalCost,totalWeight:calculated.totalActualWeight,totalCbm:calculated.totalCbm,totalCai:calculated.totalVolumetricCai,breakdownJson:breakdown,paymentSurcharge:'0',pointsUsed:'0',pointsDiscount:'0'});
    await db.insert(packages).values(source as any);
    await pool.query("INSERT INTO warehouse_operations(kind,shipment_id,owner_id,dto) VALUES('QUOTE',1,10,$1)",[JSON.stringify({dto:quote,settlement:calculated,measuredBy:90,warehouseSnapshot:breakdown.warehouseSnapshot})]);
  });
  afterAll(async()=>{if(server)await new Promise<void>((r,j)=>server.close(e=>e?j(e):r()));await pool?.end();});

  it('actual protected paymentRouter checkout commits v2 before isolated provider boundary and dispatches authoritative total once',async()=>{
    const [user]=await db.select().from(users).where(eq(users.id,10));
    const caller=paymentRouter.createCaller({user,req:{headers:{}} as any,res:{} as any});
    io.dispatch.mockImplementation(async (order:any)=>{
      expect(order.totalAmount).toBe(531);expect(order.itemName).toBe('海快理貨費');
      const rec=await receipt();expect(rec).toMatchObject({handlingFeeCents:'1500',totalPaidCents:'53100'});
      const rows=await pool.query(`SELECT amount,status FROM payments WHERE id=$1`,[rec.paymentId]);expect(rows.rows[0]).toMatchObject({amount:'531.00',status:'pending'});
      // A separate real PG connection sees committed receipt/payment. This function
      // is a synthetic provider boundary, NOT a provider connection or response.
      return {actionUrl:'https://SYNTHETIC.invalid',params:{MerchantTradeNo:order.merchantTradeNo,TotalAmount:'531'}};
    });
    const input={...target,amount:531,paymentMethod:'credit_card' as const,itemName:'CLIENT_IGNORED',returnUrl:'https://SYNTHETIC.invalid',seaOperationKey:'SEA_ACTUAL_CALLER_REQUEST',seaExpectedRevision:2};
    const out=await caller.createEcpayOrder(input);expect(out.paymentId).toBe(1);expect(io.dispatch).toHaveBeenCalledTimes(1);
    const before=await state();await expect(caller.createEcpayOrder(input)).rejects.toThrow('ALREADY_RESERVED');expect(await state()).toEqual(before);expect(io.dispatch).toHaveBeenCalledTimes(1);
    const r=val(await readSeaExpressPaymentReference(target,member,{paymentId:1,merchantTradeNo:out.merchantTradeNo,gateway:'ecpay'}));expect(r.amount).toBe('531.00');
    val(await approveSeaExpressPayment(r,{role:'VERIFIED_PROVIDER',userId:10},{kind:'verified_provider',providerTradeNo:'SYNTHETIC-VERIFIED-TRADE',amount:531}));expect(val(await reserveSeaExpressInvoice(target,member)).invoice.totalAmount).toBe('531.00');
  });
  it('actual checkout bridge UNKNOWN requires original reference; retry cannot dispatch provider',async()=>{
    const [user]=await db.select().from(users).where(eq(users.id,10));const caller=paymentRouter.createCaller({user,req:{headers:{}} as any,res:{} as any});
    io.dispatch.mockRejectedValue(Error('SYNTHETIC_AMBIGUOUS_TIMEOUT'));
    const input={...target,amount:531,paymentMethod:'credit_card' as const,itemName:'IGNORED',returnUrl:'https://SYNTHETIC.invalid',seaOperationKey:'SEA_ACTUAL_CALLER_UNKNOWN',seaExpectedRevision:2};
    await expect(caller.createEcpayOrder(input)).rejects.toThrow('RECONCILIATION');expect(io.dispatch).toHaveBeenCalledTimes(1);const before=await state();await expect(caller.createEcpayOrder(input)).rejects.toThrow('RECONCILIATION');expect(await state()).toEqual(before);expect(io.dispatch).toHaveBeenCalledTimes(1);
    const rec=await receipt();expect(val(await readSeaExpressPaymentReference(target,member,{paymentId:rec.paymentId,merchantTradeNo:rec.merchantTradeNo,gateway:'ecpay'})).surchargeReceiptHash).toBe(rec.receiptHash);
  });
  it('real writer commits fee receipt, total payment + provider intent before IO; paid proof -> HTTP/App projection -> v2 invoice reserve',async()=>{
    const r=await reserve({amount:531});expect(r.payment.amount).toBe('531.00');expect(r.identity).toMatchObject({amount:'531.00',paymentIdentityVersion:2});expect(r.mayDispatch).toBe(true);
    const rec=await receipt();expect(rec).toMatchObject({baseNetCents:'51600',handlingFeeCents:'1500',totalPaidCents:'53100',revision:3,quoteRevision:1,originalIdentity:{amount:'516.00'}});
    const intent=(await pool.query(`SELECT metadata FROM shipment_status_events WHERE "dedupeKey"='sea_fin_payment_1'`)).rows[0].metadata;expect(intent).toMatchObject({amount:'531.00',surchargeReceiptHash:rec.receiptHash,state:'DISPATCHING'});
    const beforePaid=await raw();expect(beforePaid.status).toBe(200);expect((await beforePaid.json()).data).toMatchObject({invoiceAmount:'531.00',paymentIdentityAmount:'516.00',paymentState:'NOT_CONFIRMED',totals:{handlingFeeCents:'1500'}});
    await finishSeaExpressPaymentIntent(ref(r),member,{outcome:'ready',fields:{ecpayTradeNo:'SYNTHETIC-VERIFIED-TRADE'}});
    const done=await approved(r);expect(done.replayed).toBe(false);expect(done.payment.amount).toBe('531.00');
    const c=await client();const p=await noWrite(()=>c.api.invoiceCheckout({shipmentId:1},{scope:c.scope}));expect(p).toMatchObject({invoiceAmount:'531.00',paymentState:'PAID_VERIFIED',totals:{amountCents:'51600',payableCents:'53100'}});
    const inv=val(await reserveSeaExpressInvoice(target,member));expect(inv.invoice.totalAmount).toBe('531.00');expect(inv.payload.items[0].amount).toBe(531);
    const basis=(await pool.query(`SELECT metadata->'invoiceAmountBasis' AS b FROM shipment_status_events WHERE "dedupeKey"=$1`,[`sea_fin_invoice_${inv.invoice.id}`])).rows[0].b;expect(basis).toMatchObject({version:2,paymentAmount:'531.00',invoiceAmount:'531.00',surchargeReceiptHash:rec.receiptHash});expect(io.provider).not.toHaveBeenCalled();
  });
  it('saved historical discount + fee is not deducted twice; no coin/cash ledger write through writer/paid/reserve',async()=>{
    await savedPoints();const walletBefore=(await pool.query('SELECT to_jsonb(w) v FROM wallets w')).rows;
    const r=await reserve({amount:480,canonicalSurcharge:{operationKey:'SEA_SURCHARGE_REQUEST_1',expectedRevision:3}});expect(r.payment.amount).toBe('480.00');expect(await receipt()).toMatchObject({baseNetCents:'46600',handlingFeeCents:'1400',totalPaidCents:'48000'});
    await approved(r);const c=await client();const p=await noWrite(()=>c.api.invoiceCheckout({shipmentId:1},{scope:c.scope}));expect(p).toMatchObject({invoiceAmount:'480.00',totals:{amountCents:'46600',includedDiscountCents:'5000',handlingFeeCents:'1400',payableCents:'48000'}});
    expect(val(await reserveSeaExpressInvoice(target,member)).invoice.totalAmount).toBe('480.00');expect((await pool.query('SELECT to_jsonb(w) v FROM wallets w')).rows).toEqual(walletBefore);expect((await pool.query('SELECT * FROM cash_wallet_operations')).rows).toHaveLength(0);
  });
  it.each(['newebpay','sinopac'] as const)('server %s rate supplies same receipt/payment/callback total',async gateway=>{
    const r=await reserve({gateway,paymentMethod:gateway==='sinopac'?'sinopac_credit':'credit_card',amount:526});expect(r.payment.amount).toBe('526.00');await approved(r);expect(val(await reserveSeaExpressInvoice(target,member)).invoice.totalAmount).toBe('526.00');
  });
  it('bank transfer v2 uses zero fee regardless online server rate and paid manual receipt',async()=>{
    const r=await reserve({gateway:'transfer',paymentMethod:'transfer',amount:516});expect(r.mayDispatch).toBe(false);expect(await receipt()).toMatchObject({handlingFeeCents:'0',totalPaidCents:'51600',rate:'0.000000'});
    const done=val(await approveSeaExpressPayment(ref(r),{role:'STAFF',id:90,userId:10},{kind:'manual_review',reason:'SYNTHETIC local bank evidence',transferId:r.transfer!.id,operationKey:'SEA_BANK_APPROVE_1',expectedRevision:2,expectedProofEventId:null}));expect(done.replayed).toBe(false);expect(val(await reserveSeaExpressInvoice(target,member)).invoice.totalAmount).toBe('516.00');
  });
  it('same operation ready replay never dispatches or rewrites; server config changes cannot reprice it',async()=>{
    const r=await reserve();await finishSeaExpressPaymentIntent(ref(r),member,{outcome:'ready'});await db.update(systemSettings).set({value:{ecpayFeeRate:1}});
    const before=await state(), again=await reserve({existingPaymentId:r.payment.id});expect(again.mayDispatch).toBe(false);expect(again.payment.id).toBe(r.payment.id);expect(await state()).toEqual(before);
    await expect(reserve({canonicalSurcharge:{operationKey:'SEA_OTHER_REQUEST'}})).rejects.toThrow('REPLAY_MISMATCH');
  });
  it('UNKNOWN original reference only can be recovered; create never redispatches; provider paid replay has one proof',async()=>{
    const r=await reserve();await finishSeaExpressPaymentIntent(ref(r),member,{outcome:'unknown'});const before=await state();await expect(reserve()).rejects.toThrow('RECONCILIATION');expect(await state()).toEqual(before);
    const recovered=val(await readSeaExpressPaymentReference(target,member,{paymentId:r.payment.id,merchantTradeNo:r.payment.merchantTradeNo,gateway:'ecpay'}));expect(recovered).toEqual(ref(r));await approved(r);const b=await state();expect((await approved(r)).replayed).toBe(true);expect(await state()).toEqual(b);expect((await pool.query(`SELECT * FROM payment_proof_events WHERE "eventType"='APPROVED'`)).rows).toHaveLength(1);
  });
  it('concurrent same create has one reservation and no second dispatch',async()=>{
    const results=await Promise.allSettled([reserve(),reserve()]);expect(results.filter(r=>r.status==='fulfilled')).toHaveLength(1);expect((await pool.query('SELECT * FROM payments')).rows).toHaveLength(1);expect(await receipt()).toBeTruthy();
  });
  it('receipt insert failure rolls back parent fee/revision, payment and intent',async()=>{
    await pool.query(`CREATE OR REPLACE FUNCTION sea_surcharge_fail_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action='SEA_CANONICAL_SURCHARGE' THEN RAISE EXCEPTION 'SYNTHETIC_RECEIPT_INSERT_FAILURE'; END IF; RETURN NEW; END $$; CREATE TRIGGER sea_surcharge_fail BEFORE INSERT ON shipment_status_events FOR EACH ROW EXECUTE FUNCTION sea_surcharge_fail_fn()`);
    const before=await state();await expect(reserve()).rejects.toThrow();expect(await state()).toEqual(before);expect(io.provider).not.toHaveBeenCalled();
  });
  it.each(['fee','amount','config','member','owner','revision','quote','clientFee'])('spoof/stale %s rejects with full rollback',async kind=>{
    if(kind==='fee')await db.update(shipments).set({paymentSurcharge:'15'}).where(eq(shipments.id,1));
    if(kind==='config')await db.update(systemSettings).set({value:{onlinePaymentsEnabled:true,ecpayEnabled:true,ecpayFeeRate:'NaN'}});
    if(kind==='member')await db.update(users).set({isActive:false}).where(eq(users.id,10));
    if(kind==='owner')await db.update(shipments).set({userId:20}).where(eq(shipments.id,1));
    const extra=kind==='amount'?{amount:516}:kind==='revision'?{canonicalSurcharge:{operationKey:'SEA_SURCHARGE_REQUEST_1',expectedRevision:999}}:kind==='quote'?{canonicalSurcharge:{operationKey:'SEA_SURCHARGE_REQUEST_1',expectedQuoteDigest:'a'.repeat(64)}}:kind==='clientFee'?{feeCents:'0'}:{};
    const before=await state();await expect(reserve(extra)).rejects.toThrow();expect(await state()).toEqual(before);
  });
  it.each(['receipt','payment','intent','proof','providerAmount'])('tampered %s never verifies paid projection or reserves invoice',async kind=>{
    const r=await reserve();if(kind==='providerAmount'){const before=await state();await expect(approved(r,516)).rejects.toThrow('MISMATCH');expect(await state()).toEqual(before);return;}
    await approved(r);
    if(kind==='receipt')await pool.query(`UPDATE shipment_status_events SET metadata=jsonb_set(metadata::jsonb,'{handlingFeeCents}','"0"')::json WHERE "dedupeKey"='sea_canonical_surcharge_v2'`);
    if(kind==='payment')await db.update(payments).set({amount:'516.00'}).where(eq(payments.id,r.payment.id));
    if(kind==='intent')await pool.query(`UPDATE shipment_status_events SET metadata=jsonb_set(metadata::jsonb,'{surchargeReceiptHash}','"${'a'.repeat(64)}"')::json WHERE "dedupeKey"='sea_fin_payment_1'`);
    if(kind==='proof')await db.delete(paymentProofEvents);
    const before=await state();expect((await raw()).status).not.toBe(200);await expect(reserveSeaExpressInvoice(target,member)).rejects.toThrow();expect(await state()).toEqual(before);expect((await db.select().from(invoices))).toHaveLength(0);
  });
  it('approval proof failure rolls back paid status, proof, intent and revision; retry uses original receipt once',async()=>{
    const r=await reserve();const before=await state();
    await pool.query(`CREATE OR REPLACE FUNCTION sea_surcharge_paid_fail_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'SYNTHETIC_PAID_PROOF_FAILURE'; END $$; CREATE TRIGGER sea_surcharge_paid_fail BEFORE INSERT ON payment_proof_events FOR EACH ROW EXECUTE FUNCTION sea_surcharge_paid_fail_fn()`);
    await expect(approved(r)).rejects.toThrow();expect(await state()).toEqual(before);await pool.query('DROP TRIGGER sea_surcharge_paid_fail ON payment_proof_events');
    await approved(r);expect((await approved(r)).replayed).toBe(true);expect((await pool.query('SELECT * FROM payment_proof_events')).rows).toHaveLength(1);
  });
  it('invoice intent failure rolls back invoice insert; original fee receipt/payment remain unchanged',async()=>{
    const r=await reserve();await approved(r);const before=await state();
    await pool.query(`CREATE OR REPLACE FUNCTION sea_surcharge_fail_fn() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action='SEA_FINANCIAL_INTENT' AND NEW.metadata->>'kind'='invoice' THEN RAISE EXCEPTION 'SYNTHETIC_INVOICE_INTENT_FAILURE'; END IF; RETURN NEW; END $$; CREATE TRIGGER sea_surcharge_fail BEFORE INSERT ON shipment_status_events FOR EACH ROW EXECUTE FUNCTION sea_surcharge_fail_fn()`);
    await expect(reserveSeaExpressInvoice(target,member)).rejects.toThrow();expect(await state()).toEqual(before);expect((await pool.query('SELECT * FROM invoices')).rows).toHaveLength(0);
  });
  it('new identity cannot downgrade to v1 reference or replay changed quote preconditions',async()=>{
    const r=await reserve();const before=await state();const downgraded={...ref(r)};delete downgraded.paymentIdentityVersion;delete downgraded.surchargeReceiptHash;
    await expect(finishSeaExpressPaymentIntent(downgraded,member,{outcome:'ready'})).rejects.toThrow('REFERENCE_STALE');expect(await state()).toEqual(before);
    await finishSeaExpressPaymentIntent(ref(r),member,{outcome:'ready'});await expect(reserve({canonicalSurcharge:{operationKey:'SEA_SURCHARGE_REQUEST_1',expectedRevision:2}})).rejects.toThrow('REPLAY_MISMATCH');
  });
  it('unknown COIN_V1 saved snapshot is blocked explicitly and never re-debits a coin or cash wallet',async()=>{
    const [s]=await db.select().from(shipments).where(eq(shipments.id,1));await db.update(shipments).set({breakdownJson:{...s.breakdownJson,piggyCoinRedemption:{version:99,result:{unit:'COIN_V1'}}}}).where(eq(shipments.id,1));const before=await state();await expect(reserve()).rejects.toThrow('SAVED_FUNDING_VERSION_UNSUPPORTED');expect(await state()).toEqual(before);
  });
  it('historical v1 intent amount remains immutable; explicit new fee request cannot reprice',async()=>{
    const r=val(await reserveSeaExpressPayment({...target,merchantTradeNo:'LEGACY_ORIGINAL',paymentMethod:'credit_card',gateway:'ecpay'},member));expect(r.identity.paymentIdentityVersion).toBeUndefined();const before=await state();await expect(reserve()).rejects.toThrow('LEGACY_IDENTITY_IMMUTABLE');expect(await state()).toEqual(before);expect(await receipt()).toBeUndefined();
  });
  it('warehouse pending row and merchant key retained in same v2 writer',async()=>{
    await db.insert(payments).values({id:1,userId:10,relatedType:'shipment',relatedId:1,merchantTradeNo:'TRANSFER-SEA-SYNTHETIC',amount:'516',paymentMethod:'transfer',paymentGateway:'ecpay',status:'pending'});
    const r=await reserve({merchantTradeNo:'TRANSFER-SEA-SYNTHETIC',existingPaymentId:1});expect(r.payment.id).toBe(1);expect(r.payment.merchantTradeNo).toBe('TRANSFER-SEA-SYNTHETIC');expect(r.payment.amount).toBe('531.00');await approved(r);expect(val(await reserveSeaExpressInvoice(target,member)).invoice.totalAmount).toBe('531.00');
  });
  it('cash v1 funding cannot be upgraded to nonzero provider fee; wallet/operations remain unchanged',async()=>{
    await cash('MIXED');const before=await state();await expect(reserve()).rejects.toThrow();expect(await state()).toEqual(before);expect(await receipt()).toBeUndefined();
  });
  it('invoice UNKNOWN preserves original v2 receipt and is never redispatched',async()=>{
    const r=await reserve();await approved(r);const inv=val(await reserveSeaExpressInvoice(target,member));await finishSeaExpressInvoiceIntent({...inv.identity,invoiceId:inv.invoice.id,orderId:inv.invoice.orderId,paymentId:r.payment.id},member,{outcome:'unknown'});const before=await state();await expect(reserveSeaExpressInvoice({...target,existingInvoiceId:inv.invoice.id},member)).rejects.toThrow('RECONCILIATION');expect(await state()).toEqual(before);expect((await raw()).status).toBe(200);
  });
  it('fractional provider capability blocks before fee/payment receipt insert, without rounding',async()=>{
    const source=await db.select().from(packages);const rates=normalizeRateConfig({...DEFAULT_RATE_CONFIG,categories:{...DEFAULT_RATE_CONFIG.categories,express:{name:'海快',description:'',pricingMode:'sea_express',weightRate:52,volumeRate:52}},seaExpress:{...DEFAULT_RATE_CONFIG.seaExpress,minimumCharge:0}});
    const ctx=createSeaSettlementContext(source,rates,0,1);if(!ctx)throw Error('SYNTHETIC_CONTEXT_REQUIRED');ctx.additionalServiceItems.push({id:'CENT',name:'SYNTHETIC',price:0.75});const result=calculateConfirmedSeaSettlement(ctx,[{id:'A',packingUnit:'final_packed_unit',measurementStatus:'measured',length:30,width:30,height:30,weight:8,sources:[{packageId:1,sourceBoxNumber:1},{packageId:2,sourceBoxNumber:1}]}]);const [s]=await db.select().from(shipments).where(eq(shipments.id,1));const b=s.breakdownJson as any;
    await db.update(shipments).set({totalCost:result.totalCost,breakdownJson:{...result.breakdown,warehouseSnapshot:b.warehouseSnapshot,packingVerification:b.packingVerification}}).where(eq(shipments.id,1));await pool.query('DELETE FROM warehouse_operations');const before=await state();await expect(reserve({canonicalSurcharge:{operationKey:'SEA_SURCHARGE_REQUEST_1'}})).rejects.toThrow('WHOLE_TWD_REQUIRED');expect(await state()).toEqual(before);expect(io.provider).not.toHaveBeenCalled();
  });

});

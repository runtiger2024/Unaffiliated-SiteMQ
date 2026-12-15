import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { eq } from 'drizzle-orm';
import express from 'express';
import type { Server } from 'node:http';
import { readFileSync } from 'node:fs';
import { TRPCError } from '@trpc/server';
const io = vi.hoisted(() => ({ db: null as any, provider: vi.fn(() => { throw Error('PROVIDER_FORBIDDEN'); }) }));
vi.mock('./db', () => ({ getDb: async () => io.db, withTransaction: (fn: any) => io.db.transaction(fn), getUserPermissions: () => { throw Error('UNEXPECTED_PERMISSION_IO'); } }));
vi.mock('./_core/env', () => ({ ENV: {} }));
vi.mock('./services/amego', () => ({ issueInvoice: io.provider }));
import { users, warehouses, shipments, packages, payments, invoices, shipmentStatusEvents, bankTransfers, paymentProofEvents } from '../drizzle/schema';
import { cashWalletOperations } from '../drizzle/cashWalletSchema';
import { DEFAULT_RATE_CONFIG, normalizeRateConfig } from './services/pricing';
import { createSeaSettlementContext, calculateConfirmedSeaSettlement } from './services/seaExpressSettlement';
import { warehouseDigest } from './services/warehouseOperations';
import { seedSeaFinancialCashFixture } from './services/seaFinancialCashFixture.test-adapter';
import { readSeaExpressInvoiceAppProjection } from './services/seaExpressInvoiceApp';
import { readSeaExpressInvoiceCheckoutProjection, reserveSeaExpressInvoice, finishSeaExpressInvoiceIntent, recordSeaFullCashPaidIntentTx, lockSeaExpressFinancialContext } from './services/seaExpressFinancialGuard';
import { assertSeaInvoiceDispatchPrecision } from './services/seaExpressInvoiceAmounts';
import { registerSeaExpressInvoiceAppRoutes } from './routers/seaExpressInvoiceApp';
import { createSeaExpressApi } from '../../app/src/lib/shipping/seaExpressApi';
import { createTransport } from '../../app/src/api/transport';
import { createSessionManager } from '../../app/src/auth/session';
import { createTokenVault } from '../../app/src/auth/tokenVault';
let pool: Pool, db: ReturnType<typeof drizzle>, server: Server, origin: string, calculated: ReturnType<typeof calculateConfirmedSeaSettlement>, quote: any;
const target = { relatedType: 'shipment' as const, relatedId: 1 }, member = { role: 'MEMBER' as const, id: 10 };
const tables = ['wallets','activity_logs','users','warehouses','shipments','packages','payments','invoices','bank_transfers','payment_proof_events','shipment_status_events','cash_wallet_operations','warehouse_operations'];
const status: Record<string, number> = { UNAUTHORIZED:401, FORBIDDEN:403, BAD_REQUEST:400, CONFLICT:409, PRECONDITION_FAILED:412, NOT_FOUND:404 };
async function raw(path = '', token = 'OWNER') { return fetch(`${origin}/api/v1/shipments/1/sea-express/invoice-checkout${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} }); }
async function state() { const out: Record<string,unknown> = {}; for (const t of tables) out[t] = (await pool.query(`SELECT to_jsonb(t) v FROM "${t}" t ORDER BY to_jsonb(t)::text`)).rows; return out; }
async function noWrite<T>(fn: () => Promise<T>) { const before = await state(); const value = await fn(); expect(await state()).toEqual(before); expect(io.provider).not.toHaveBeenCalled(); return value; }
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
describe('sea invoice actual protected router + PG17 + actual App client', () => {
  beforeAll(async () => {
    if (process.env.DATABASE_URL || process.env.SEA_FUNDING_1304_PG_QA !== '1') throw Error('OWN_SYNTHETIC_PG_REQUIRED');
    // Constant own endpoint; never read a generic env/provider connection.
    pool = new Pool({ connectionString:'postgresql://ubuntu@127.0.0.1:56461/sea_funding_1304_synthetic', max:4, options:'-c timezone=UTC -c statement_timeout=5000 -c lock_timeout=2000' });
    const info=(await pool.query("select current_database() db,current_user usr,current_setting('server_version_num')::int version,inet_server_port() port")).rows[0];
    expect(info).toEqual({db:'sea_funding_1304_synthetic',usr:'ubuntu',version:170012,port:56461}); console.info('SEA_INVOICE_PG17_ADMITTED',JSON.stringify(info));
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
    io.provider.mockClear(); await pool.query(`TRUNCATE ${tables.map(t=>`"${t}"`).join(',')} RESTART IDENTITY CASCADE`);
    await db.insert(users).values([{id:10,openId:'SEA-SYNTHETIC-OWNER',isActive:true},{id:20,openId:'SEA-SYNTHETIC-OTHER',isActive:true}]);
    await pool.query('TRUNCATE wallets RESTART IDENTITY CASCADE; INSERT INTO wallets(id,"userId") VALUES(1,10)');
    await db.insert(warehouses).values({id:1,code:'TEST',name:'Synthetic',recipient:'Synthetic',phone:'0',address:'Synthetic',isActive:true});
    const source=[1,2].map(id=>({id,userId:10,warehouseId:1,shipmentId:1,status:'IN_SHIPMENT',trackingNumber:`TEST-${id}`,productName:'TEST',billingCategory:'express',sourceOrderId:null,sourceOrderItemId:null,arrivedBoxesJson:[{boxNumber:1,type:'express',weight:4}]}));
    const rates=normalizeRateConfig({...DEFAULT_RATE_CONFIG,categories:{...DEFAULT_RATE_CONFIG.categories,express:{name:'海快',description:'',pricingMode:'sea_express',weightRate:52,volumeRate:52}},seaExpress:{...DEFAULT_RATE_CONFIG.seaExpress,minimumCharge:0}});
    const context=createSeaSettlementContext(source as any,rates,0,1);
    if(!context)throw Error("SYNTHETIC_CONTEXT_REQUIRED");
    calculated=calculateConfirmedSeaSettlement(context,[{id:'A',packingUnit:'final_packed_unit',measurementStatus:'measured',length:30,width:30,height:30,weight:8,sources:[{packageId:1,sourceBoxNumber:1},{packageId:2,sourceBoxNumber:1}]}]);
    quote={shipmentId:1,quoteRevision:1,shipmentRevision:1,state:'AWAITING_ACCEPTANCE',createdAt:'2026-12-01T00:00:00.000Z',expiresAt:'2026-12-30T00:00:00.000Z',acceptedAt:null,totalMoneyCents:51600,packedUnits:[],feeRows:[],reason:'Synthetic quote',remote:{},inspection:null,digest:''};
    quote.digest=warehouseDigest({...quote,digest:undefined,settlement:calculated}); quote.state='ACCEPTED';quote.acceptedAt='2026-12-01T00:01:00.000Z';
    const breakdown={...calculated.breakdown,warehouseSnapshot:{id:1,code:'TEST',name:'Synthetic',recipient:'Synthetic',phone:'0',postalCode:'',address:'Synthetic'},warehouseQuote:{quoteRevision:1,state:'ACCEPTED',digest:quote.digest,acceptedBy:10,acceptedAt:quote.acceptedAt},packingVerification:{source:'warehouse_admin',actorUserId:90,warehouseId:1,measuredAt:'2026-12-01T00:00:00.000Z',note:'Synthetic measured',confirmedRevision:2}};
    await db.insert(shipments).values({id:1,shipmentNo:'SEA-SYNTHETIC',userId:10,warehouseId:1,recipientName:'Synthetic',phone:'0',shippingAddress:'Synthetic',idNumber:'SYNTHETIC',status:'PENDING_PAYMENT',revision:2,packageCount:2,totalCost:calculated.totalCost,totalWeight:calculated.totalActualWeight,totalCbm:calculated.totalCbm,totalCai:calculated.totalVolumetricCai,breakdownJson:breakdown,paymentSurcharge:'0',pointsUsed:'0',pointsDiscount:'0'});
    await db.insert(packages).values(source as any);
    await pool.query("INSERT INTO warehouse_operations(kind,shipment_id,owner_id,dto) VALUES('QUOTE',1,10,$1)",[JSON.stringify({dto:quote,settlement:calculated,measuredBy:90,warehouseSnapshot:breakdown.warehouseSnapshot})]);
  });
  afterAll(async()=>{if(server)await new Promise<void>((r,j)=>server.close(e=>e?j(e):r()));await pool?.end();});
  it('actual App client GET calls actual protected router + service + PG; same as existing projection',async()=>{
    const c=await client(); const result=await noWrite(()=>c.api.invoiceCheckout({shipmentId:1,expectedRevision:2,expectedQuoteRevision:1,expectedQuoteDigest:quote.digest},{scope:c.scope}));
    expect(result).toMatchObject({invoiceAmount:'516.00',paymentIdentityAmount:'516.00',provider:{dispatchAllowed:false},quote:{quoteRevision:1}});
    const old=await readSeaExpressInvoiceCheckoutProjection(target,member);expect(old.handled&&old.value.totals).toEqual((result as any).totals);
    const http=await raw();expect(http.headers.get('cache-control')).toBe('no-store, private');
  });
  it('missing bearer and other member blocked; no read-owner parameter accepted',async()=>{
    expect((await raw('','')).status).toBe(401);expect((await raw('','OTHER')).status).toBe(403);expect((await raw('?userId=20')).status).toBe(400);
    const c=await client('OTHER');await expect(c.api.invoiceCheckout({shipmentId:1},{scope:c.scope})).rejects.toMatchObject({status:403});
  });
  it('revoked persistent membership blocked despite old valid bearer',async()=>{await db.update(users).set({isActive:false}).where(eq(users.id,10));expect((await raw()).status).toBe(401);});
  it.each(['?expectedRevision=99','?expectedQuoteRevision=99&expectedQuoteDigest='+ 'a'.repeat(64),'?expectedQuoteRevision=1','?expectedQuoteDigest='+ 'a'.repeat(64)])('stale/partial preconditions fail closed %s',async query=>{const r=await noWrite(()=>raw(query));expect((r as Response).status).toBe(query.includes('99')?409:400);});
  it('latest quote supersedes accepted snapshot and blocks projected payment',async()=>{await pool.query("INSERT INTO warehouse_operations(kind,shipment_id,owner_id,dto) VALUES('QUOTE',1,10,$1)",[JSON.stringify({dto:{...quote,quoteRevision:2,state:'AWAITING_ACCEPTANCE'},settlement:calculated})]);expect((await raw()).status).toBe(409);});
  it.each(['digest','owner','amount','confirmedRevision'])('quote %s tampering rejected',async field=>{
    if(field==='owner')await pool.query('UPDATE warehouse_operations SET owner_id=20');
    else if(field==='confirmedRevision'){const [s]=await db.select().from(shipments).where(eq(shipments.id,1));await db.update(shipments).set({breakdownJson:{...s.breakdownJson,packingVerification:{...(s.breakdownJson as any).packingVerification,confirmedRevision:1}}}).where(eq(shipments.id,1));}
    else {const changed=structuredClone(quote); if(field==='digest')changed.digest='a'.repeat(64);else changed.totalMoneyCents=1;await pool.query('UPDATE warehouse_operations SET dto=$1',[JSON.stringify({dto:changed,settlement:calculated})]);}
    const r=await raw();expect([409,412]).toContain(r.status);
  });
  it('mixed cash excludes only verified offset once, keeps original payment identity',async()=>{await cash('MIXED');const c=await client();const p=await noWrite(()=>c.api.invoiceCheckout({shipmentId:1,expectedRevision:3},{scope:c.scope}));expect(p).toMatchObject({paymentIdentityAmount:'516.00',invoiceAmount:'316.00',totals:{additionalDiscountCents:'20000',handlingFeeCents:'0'}});expect(JSON.stringify(p)).not.toContain('requestHash');expect(JSON.stringify(p)).not.toContain('operationId');});
  it('full cash produces NO_AMOUNT and no fake invoice or dispatch',async()=>{await cash('CASH_FULL');const c=await client();const p=await noWrite(()=>c.api.invoiceCheckout({shipmentId:1},{scope:c.scope}));expect(p).toMatchObject({invoiceDisposition:'NO_AMOUNT',invoiceAmount:'0.00',existingInvoice:null});await expect(reserveSeaExpressInvoice(target,member)).rejects.toThrow('ZERO_ACTUAL_PAYMENT');expect((await db.select().from(invoices))).toHaveLength(0);});
  it('saved historical POINTS + verified cash both excluded without revaluing 1:10 policy',async()=>{
    const [s]=await db.select().from(shipments).where(eq(shipments.id,1));const amounts={grossAmount:'516.00',netAmount:'466.00',pointsUsed:'50.00',pointsDiscount:'50.00'};
    await db.update(shipments).set({totalCost:466,pointsUsed:'50',pointsDiscount:'50',revision:3,breakdownJson:{...s.breakdownJson,pointsRedemption:{...amounts,version:2,shipmentId:1,userId:10,operationKey:'SEA_HISTORICAL_POINTS',requestHash:'c'.repeat(64),pointsToCashRate:'1.000000',maxRedeemPercent:'1.000000',result:{...amounts,shipmentId:1,revision:3,operationKey:'SEA_HISTORICAL_POINTS',paymentId:1,replayed:false}}}}).where(eq(shipments.id,1));
    await cash('MIXED',true);const c=await client();const p=await noWrite(()=>c.api.invoiceCheckout({shipmentId:1},{scope:c.scope}));expect(p).toMatchObject({paymentIdentityAmount:'466.00',invoiceAmount:'266.00',pointsUnit:'HISTORICAL_SNAPSHOT',totals:{includedDiscountCents:'5000',additionalDiscountCents:'20000'}});
  });
  it('verified original paid receipt + original intent projects PAID_VERIFIED and UNKNOWN cannot redispatch',async()=>{
    await cash('MIXED');const at=new Date('2026-12-02T00:00:00Z');
    await db.update(payments).set({status:'paid',paymentDate:at,paymentGateway:'transfer'}).where(eq(payments.id,1));
    await db.update(shipments).set({status:'PENDING',revision:4}).where(eq(shipments.id,1));
    await db.insert(bankTransfers).values({id:1,userId:10,paymentId:1,amount:'316.00',status:'approved',reviewedBy:90,reviewedAt:at});
    await db.insert(paymentProofEvents).values({shipmentId:1,eventType:'APPROVED',actorUserId:90,createdAt:at,operationKey:'SEA_SYNTHETIC_APPROVED',requestHash:'b'.repeat(64)});
    await db.transaction(async tx=>{const c=await lockSeaExpressFinancialContext(tx,1,member);await tx.insert(shipmentStatusEvents).values({shipmentId:1,userId:10,status:'PENDING',source:'sea_financial_guard',action:'SEA_FINANCIAL_INTENT',dedupeKey:'sea_fin_payment_1',shipmentRevision:4,metadata:{...c!.identity,version:398,kind:'payment',recordId:1,key:'TRANSFER-SEA-SYNTHETIC',gateway:'transfer',state:'PAID'}});});
    const r=await reserveSeaExpressInvoice(target,member);if(!r.handled)throw Error('EXPECTED_SEA');
    await finishSeaExpressInvoiceIntent({...r.value.identity,invoiceId:r.value.invoice.id,orderId:r.value.invoice.orderId,paymentId:1},member,{outcome:'unknown'});
    const c=await client();const p=await noWrite(()=>c.api.invoiceCheckout({shipmentId:1},{scope:c.scope}));expect(p).toMatchObject({paymentState:'PAID_VERIFIED',invoiceAmount:'316.00',existingInvoice:{intentState:'UNKNOWN',amountPolicy:'ACTUAL_PAID_AFTER_OFFSETS'}});
    await expect(reserveSeaExpressInvoice({...target,existingInvoiceId:r.value.invoice.id},member)).rejects.toThrow('RECONCILIATION');expect((await db.select().from(invoices))).toHaveLength(1);
    await db.delete(paymentProofEvents);expect((await raw()).status).toBe(412);
  });
  it('removing saved quote marker cannot downgrade current quote to historical',async()=>{const [s]=await db.select().from(shipments).where(eq(shipments.id,1));const breakdown={...s.breakdownJson} as any;delete breakdown.warehouseQuote;await db.update(shipments).set({breakdownJson:breakdown}).where(eq(shipments.id,1));expect((await raw()).status).toBe(409);});
  it('historical measured row without any quote remains readable without migration',async()=>{const [s]=await db.select().from(shipments).where(eq(shipments.id,1));const breakdown={...s.breakdownJson} as any;delete breakdown.warehouseQuote;await db.update(shipments).set({breakdownJson:breakdown}).where(eq(shipments.id,1));await pool.query('DELETE FROM warehouse_operations');const c=await client();const p=await noWrite(()=>c.api.invoiceCheckout({shipmentId:1},{scope:c.scope}));expect(p.quote).toBeNull();});
  it('source/funding/payment tamper rejects instead of zero or NONE fallback',async()=>{await cash('MIXED');await db.update(payments).set({amount:'1.00'}).where(eq(payments.id,1));expect((await raw()).status).toBe(409);});
  it('paid state without original receipt/intent is blocked rather than marked verified',async()=>{await cash('MIXED');await db.update(payments).set({status:'paid',paymentDate:new Date()}).where(eq(payments.id,1));expect((await raw()).status).toBe(412);});
  it('changed source package blocks current invoice projection',async()=>{await db.update(packages).set({arrivedBoxesJson:[{boxNumber:1,type:'express',weight:99}]}).where(eq(packages.id,1));expect((await raw()).status).toBe(409);});
  it('noncanonical fee is blocked until original same-TX surcharge writer exists',async()=>{await db.update(shipments).set({paymentSurcharge:'1.25'}).where(eq(shipments.id,1));expect((await raw()).status).toBe(412);});
  it('historical issued original face is retained; projection does not rewrite or redispatch',async()=>{
    await cash('MIXED');await db.insert(invoices).values({id:1,orderId:'SH-SEA-SYNTHETIC',shipmentId:1,userId:10,buyerIdentifier:'0000000000',buyerName:'Synthetic',totalAmount:'516.00',salesAmount:'516.00',taxAmount:'0.00',items:[{description:'海快理貨費',quantity:1,unitPrice:516,amount:516}],status:'issued',invoiceNumber:'OLD1234567'});
    const c=await client();const p=await noWrite(()=>c.api.invoiceCheckout({shipmentId:1},{scope:c.scope}));expect(p).toMatchObject({invoiceAmount:'316.00',existingInvoice:{totalAmount:'516.00',invoiceNumber:'OLD1234567'}});
  });
  it('unknown original retained with no new dispatch route; fractional provider guard blocks cents',async()=>{
    await cash('MIXED');await db.insert(invoices).values({id:1,orderId:'SH-SEA-SYNTHETIC',shipmentId:1,userId:10,buyerIdentifier:'0000000000',buyerName:'Synthetic',totalAmount:'516.00',salesAmount:'516.00',taxAmount:'0.00',items:[{description:'海快理貨費',quantity:1,unitPrice:516,amount:516}],status:'error'});
    const p=await noWrite(()=>readSeaExpressInvoiceAppProjection({shipmentId:1},10));expect(p).toMatchObject({provider:{dispatchAllowed:false},existingInvoice:{status:'error'}});expect(()=>assertSeaInvoiceDispatchPrecision('315.99')).toThrow('FRACTIONAL_PRECISION_REQUIRED');
  });
  it('fractional measured source keeps exact cents through real client but reserve blocks before insert/provider',async()=>{
    const source=await db.select().from(packages);const rates=normalizeRateConfig({...DEFAULT_RATE_CONFIG,categories:{...DEFAULT_RATE_CONFIG.categories,express:{name:'海快',description:'',pricingMode:'sea_express',weightRate:52,volumeRate:52}},seaExpress:{...DEFAULT_RATE_CONFIG.seaExpress,minimumCharge:0}});
    const ctx=createSeaSettlementContext(source,rates,0,1);if(!ctx)throw Error("SYNTHETIC_CONTEXT_REQUIRED");ctx.additionalServiceItems.push({id:'SYNTHETIC-CENT-SERVICE',name:'Synthetic cent service',price:0.75});const result=calculateConfirmedSeaSettlement(ctx,[{id:'A',packingUnit:'final_packed_unit',measurementStatus:'measured',length:30,width:30,height:30,weight:8,sources:[{packageId:1,sourceBoxNumber:1},{packageId:2,sourceBoxNumber:1}]}]);expect(result.totalCost).toBe(516.75);
    const [s]=await db.select().from(shipments).where(eq(shipments.id,1));const old=s.breakdownJson as any;const breakdown={...result.breakdown,warehouseSnapshot:old.warehouseSnapshot,packingVerification:old.packingVerification};await pool.query('DELETE FROM warehouse_operations');
    await db.update(shipments).set({totalCost:result.totalCost,breakdownJson:breakdown,status:'PENDING',revision:3}).where(eq(shipments.id,1));
    const at=new Date('2026-12-02T00:00:00Z');await db.insert(payments).values({id:1,userId:10,relatedType:'shipment',relatedId:1,merchantTradeNo:'TRANSFER-SEA-SYNTHETIC',amount:'516.75',paymentMethod:'transfer',paymentGateway:'transfer',status:'paid',paymentDate:at});
    await db.transaction(async tx=>{const c=await lockSeaExpressFinancialContext(tx,1,member);await tx.insert(shipmentStatusEvents).values({shipmentId:1,userId:10,status:'PENDING',source:'sea_financial_guard',action:'SEA_FINANCIAL_INTENT',dedupeKey:'sea_fin_payment_1',shipmentRevision:3,metadata:{...c!.identity,version:398,kind:'payment',recordId:1,key:'TRANSFER-SEA-SYNTHETIC',gateway:'transfer',state:'PAID'}});});
    const c=await client();const p=await noWrite(()=>c.api.invoiceCheckout({shipmentId:1},{scope:c.scope}));expect(p).toMatchObject({invoiceAmount:'516.75',totals:{invoiceAmountCents:'51675'},provider:{dispatchAllowed:false,reason:'SEA_INVOICE_FRACTIONAL_PRECISION_REQUIRED'}});
    const before=await state();await expect(reserveSeaExpressInvoice(target,member)).rejects.toThrow('FRACTIONAL_PRECISION_REQUIRED');expect(await state()).toEqual(before);expect(io.provider).not.toHaveBeenCalled();
  });
  it('App session rotation prevents stale read dispatch',async()=>{const c=await client();c.owner.reset();await expect(c.api.invoiceCheckout({shipmentId:1},{scope:c.scope})).rejects.toThrow('登入狀態已變更');});
});

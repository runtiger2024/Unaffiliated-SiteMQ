import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { eq } from 'drizzle-orm';
import { readFileSync } from 'node:fs';
import express from 'express';
import { createExpressMiddleware } from '@trpc/server/adapters/express';
type Server = ReturnType<ReturnType<typeof express>['listen']>;
const io = vi.hoisted(() => ({ db: null as any }));
vi.mock('./db', () => ({ getDb: async () => io.db, withTransaction: (run: any) => io.db.transaction(run) }));
vi.mock('./_core/env', () => ({ ENV: { cookieSecret: 'SYNTHETIC-PROOF-TRACKING-ONLY-NOT-A-PROVIDER', isProduction: false, isStaging: true } }));
import { users, warehouses, shipments, packages, payments, bankTransfers, systemSettings, shipmentStatusEvents, paymentProofEvents } from '../drizzle/schema';
import { proofTracking } from '../drizzle/extensions/proofTracking';
import { markProofTracking, listPendingProofTracking } from './services/proofTracking';
import { shipmentCheckoutOptions } from './services/shipmentCashier';
import { proofTrackingRouter } from './routers/proofTracking';
import { router } from './_core/trpc';
import { createSessionManager } from '../../app/src/auth/session';
import { createTokenVault } from '../../app/src/auth/tokenVault';
import { createTransport } from '../../app/src/api/transport';
import { createPendingProofApi, proofTrackingKey } from '../../app/src/lib/majorRevision/pendingProofApi';
import { createDurableProofTracking } from '../../app/src/lib/majorRevision/pendingProofDurable';
const SCHEMA = 'proof_tracking_synthetic_1214';
const tables = ['users','warehouses','shipments','packages','payments','bank_transfers','system_settings','shipment_status_events','payment_proof_events','cash_wallet_operations','shipment_proof_tracking'];
let pool: Pool, db: ReturnType<typeof drizzle>, http: Server, base: string;
const root = router({ proofTracking: proofTrackingRouter });
function memory() { const values = new Map<string,string>(); return { values, getItemAsync: async (k: string) => values.get(k) ?? null, setItemAsync: async (k: string, v: string) => { values.set(k,v); }, deleteItemAsync: async (k: string) => { values.delete(k); } }; }
async function client(token = 'synthetic-owner-device-A') {
  const manager = createSessionManager(), storage = memory(), cache = memory();
  manager.observeAccount(token.includes('foreign') ? 12 : 11, manager.current());
  const vault = createTokenVault(storage, manager);
  await vault.save(token, `${token}-refresh`, manager.current());
  const calls: {url: string; method: string}[] = [];
  const transport = createTransport({ baseUrl: base, session: manager, tokens: vault, fetch: async (url, options) => { calls.push({ url, method: options?.method ?? 'GET' }); return fetch(url, options); } });
  const api = createPendingProofApi(transport);
  return { manager, scope: manager.current(), storage, cache, api, calls, durable: createDurableProofTracking(api, cache, manager.isCurrent) };
}
async function snapshotFinance() {
  const out: Record<string, unknown[]> = {};
  for (const table of ['shipments','packages','payments','bank_transfers','cash_wallet_operations','shipment_status_events','payment_proof_events']) out[table] = (await pool.query(`SELECT * FROM "${SCHEMA}"."${table}" t ORDER BY to_jsonb(t)::text`)).rows;
  return out;
}
async function quote() { return shipmentCheckoutOptions(1, 11); }
async function mark() { const q = await quote(); return markProofTracking({ shipmentId: 1, expectedRevision: q.revision, confirmationToken: q.confirmationToken!, operationKey: proofTrackingKey(1) }, 11); }
async function cancelEvent(state: string, id = 400) {
  await db.insert(shipmentStatusEvents).values({ id, shipmentId: 1, userId: 11, actorUserId: 11, status: 'PENDING_PAYMENT', source: 'synthetic', action: 'SHIPMENT_CANCEL_V1', metadata: { shipmentCancellationV1: { version: 1, requestKey: `synthetic_cancel_${id}`, state, paid: false } } });
}
describe('proof tracking actual PG17 + protected tRPC + App HTTP client', () => {
  beforeAll(async () => {
    if (process.env.DATABASE_URL) throw Error('DATABASE_URL_MUST_BE_EMPTY');
    const value = process.env.PROOF_TRACKING_TEST_DATABASE_URL; if (!value) throw Error('OWNED_SYNTHETIC_PG_REQUIRED');
    const u = new URL(value);
    if (u.hostname !== '127.0.0.1' || u.username !== 'ubuntu' || u.password || u.pathname !== '/proof_tracking_synthetic' || u.port !== '56414' || u.search || u.hash) throw Error('OWNED_SYNTHETIC_PG_REQUIRED');
    pool = new Pool({ connectionString: value, ssl: false, max: 4, options: `-c search_path=${SCHEMA} -c statement_timeout=10000 -c lock_timeout=4000` });
    const info = (await pool.query("SELECT current_database() AS db, current_setting('server_version_num')::int AS version, host(inet_server_addr()) AS host, inet_server_port() AS port")).rows[0];
    expect(info).toEqual({ db: 'proof_tracking_synthetic', version: 170012, host: '127.0.0.1', port: 56414 });
    console.info('PROOF_TRACKING_OWNED_PG17_ADMITTED', JSON.stringify(info));
    await pool.query(`CREATE SCHEMA "${SCHEMA}"`);
    await pool.query(readFileSync(new URL('./fixtures/shipment-dispatch-synthetic.sql', import.meta.url), 'utf8'));
    const cash = readFileSync(new URL('./fixtures/cash-wallet-public-qualified-20261211.sql', import.meta.url), 'utf8');
    const match = [...cash.matchAll(/CREATE TABLE public\.cash_wallet_operations \([\s\S]*?\n\);/g)]; expect(match).toHaveLength(1);
    await pool.query(match[0][0].replaceAll('public.', `"${SCHEMA}".`));
    await pool.query(readFileSync(new URL('../../drafts/proof-tracking.sql', import.meta.url), 'utf8'));
    db = drizzle(pool); io.db = db;
    const app = express(); app.use(express.json()); app.use('/api/trpc', (_req, res, next) => { res.set('Cache-Control','no-store'); next(); }, createExpressMiddleware({ router: root, createContext: async ({req,res}) => {
      const auth = req.headers.authorization, owner = auth === 'Bearer synthetic-owner-device-A' || auth === 'Bearer synthetic-owner-device-B';
      const foreign = auth === 'Bearer synthetic-foreign';
      return { req, res, user: owner || foreign ? { id: owner ? 11 : 12, isActive: true, role: 'user' } as any : null };
    } }));
    http = await new Promise<Server>(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
    base = `http://127.0.0.1:${(http.address() as any).port}`;
  }, 30000);
  beforeEach(async () => {
    await pool.query(`TRUNCATE ${tables.join(',')} RESTART IDENTITY CASCADE`);
    await db.insert(users).values([{ id: 11, openId: 'SYNTHETIC-PROOF-OWNER', isActive: true }, { id: 12, openId: 'SYNTHETIC-FOREIGN', isActive: true }]);
    await db.insert(warehouses).values({ id: 1, code: 'SYNTHETIC-PROOF', name: 'Synthetic', recipient: 'Synthetic', phone: '0', address: 'Synthetic', isActive: true });
    await db.insert(shipments).values({ id: 1, shipmentNo: 'SYNTHETIC-PROOF-1', userId: 11, warehouseId: 1, recipientName: 'Synthetic', phone: '0', shippingAddress: 'Synthetic', idNumber: 'Synthetic', status: 'PENDING_PAYMENT', revision: 3, totalCost: 200, paymentMethod: 'TRANSFER', packageCount: 1, breakdownJson: { synthetic: true } });
    await db.insert(packages).values({ id: 1, trackingNumber: 'SYNTHETIC-PROOF-PKG', productName: 'Synthetic', userId: 11, warehouseId: 1, shipmentId: 1, status: 'SHIPPED' });
    await db.insert(payments).values({ id: 101, merchantTradeNo: 'TRANSFER-SYNTHETIC-PROOF-1', userId: 11, relatedType: 'shipment', relatedId: 1, amount: '200.00', paymentMethod: 'transfer', paymentGateway: 'transfer', status: 'pending' });
    await db.insert(systemSettings).values({ key: 'feature_config', value: { transferEnabled: true, walletEnabled: false, pointsEnabled: false } as any });
  });
  afterAll(async () => {
    if (http) await new Promise<void>((resolve,reject) => http.close(e => e ? reject(e) : resolve()));
    io.db = null;
    if (pool) { await pool.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`); await pool.end(); }
  });
  it('two independent sessions and cleared cache recover same server receipt through real App client HTTP', async () => {
    const a = await client(), b = await client('synthetic-owner-device-B'), before = await snapshotFinance();
    expect(await b.api.pending(0, { scope: b.scope })).toEqual({ items: [], nextAfterId: null });
    const q = await quote(); expect(q.options.find(o => o.id === 'transfer')).toMatchObject({ totalCents: '20000' });
    const first = await a.durable.confirm(a.scope, q);
    expect(first).toMatchObject({ state: 'confirmed', shipmentId: 1, paymentId: 101, transferCents: '20000', replayed: false });
    a.cache.values.clear(); b.cache.values.clear();
    const rows = await b.api.pending(0, { scope: b.scope });
    expect(rows.items).toEqual([{ kind: 'shipment', key: 'shipment:1', orderId: 1, orderNo: 'SYNTHETIC-PROOF-1', paymentId: 101, revision: 3, amountCents: '20000', purpose: '集運付款憑證' }]);
    const recovered = await b.durable.confirm(b.scope, q); expect(recovered).toMatchObject({ ...first, replayed: true });
    expect(b.calls.filter(c => c.method === 'POST')).toHaveLength(0);
    expect((await db.select().from(proofTracking))).toHaveLength(1);
    expect(await snapshotFinance()).toEqual(before);
  });
  it('concurrent marks are idempotent under parent lock and cannot double-book finance', async () => {
    const before = await snapshotFinance(), q = await quote();
    const input = { shipmentId: 1, expectedRevision: 3, confirmationToken: q.confirmationToken!, operationKey: proofTrackingKey(1) };
    const [a,b] = await Promise.all([markProofTracking(input,11), markProofTracking(input,11)]);
    expect([a.replayed,b.replayed].sort()).toEqual([false,true]);
    expect((await db.select().from(proofTracking))).toHaveLength(1); expect(await snapshotFinance()).toEqual(before);
    await expect(markProofTracking({ ...input, operationKey: 'different_operation_1234' },11)).rejects.toThrow();
    await expect(markProofTracking({ ...input, confirmationToken: 'b'.repeat(64) },11)).rejects.toMatchObject({code:'CONFLICT'});
    expect(await snapshotFinance()).toEqual(before);
  });
  it('CAS rechecks revision under parent lock after bank quote and writes no tracking on race', async () => {
    const q = await quote();
    const input = { shipmentId:1, expectedRevision:3, confirmationToken:q.confirmationToken!, operationKey:proofTrackingKey(1) };
    const adapter = { options: async () => { await db.update(shipments).set({revision:4}).where(eq(shipments.id,1)); return q; } };
    await expect(markProofTracking(input,11,adapter)).rejects.toMatchObject({code:'CONFLICT'});
    expect(await db.select().from(proofTracking)).toEqual([]);
  });
  it('protected router rejects anonymous, foreign owner, forged owner/kind, stale revision and token', async () => {
    const q = await quote(), input = { shipmentId: 1, expectedRevision: 3, confirmationToken: q.confirmationToken!, operationKey: proofTrackingKey(1) };
    const anonymous = root.createCaller({ user: null, req: {} as any, res: {} as any });
    await expect(anonymous.proofTracking.pending()).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    const foreign = await client('synthetic-foreign'); await expect(foreign.api.mark(q,{scope: foreign.scope})).rejects.toMatchObject({ code: 'NOT_FOUND' });
    const owner = root.createCaller({ user: { id: 11 } as any, req: {} as any, res: {} as any });
    await expect(owner.proofTracking.mark({ ...input, ownerId: 12 } as any)).rejects.toThrow();
    await expect(owner.proofTracking.mark({ ...input, kind: 'mall' } as any)).rejects.toThrow();
    await expect(owner.proofTracking.mark({ ...input, expectedRevision: 2 })).rejects.toThrow();
    await expect(owner.proofTracking.mark({ ...input, confirmationToken: 'b'.repeat(64) })).rejects.toThrow();
    expect(await db.select().from(proofTracking)).toEqual([]);
  });
  it.each(['PAID','ONLINE_UNKNOWN','CANCEL_PENDING','CANCEL_UNKNOWN','PROOF_WAITING','PROOF_REVIEWING','METHOD_ONLINE','DISABLED','NULL_AMOUNT','AMOUNT_MISMATCH','MALL_PAYMENT'])('server suppresses %s and never trusts tracking as payment fact', async state => {
    await mark();
    if (state === 'PAID') await db.update(payments).set({ status: 'paid', paymentDate: new Date() }).where(eq(payments.id,101));
    if (state === 'ONLINE_UNKNOWN') await db.insert(shipmentStatusEvents).values({ shipmentId:1,userId:11,status:'PENDING_PAYMENT',source:'synthetic',action:'APP_CASHIER_INTENT',dedupeKey:'app_cashier_v1_original_payment',metadata:{state:'UNKNOWN'} });
    if (state === 'CANCEL_PENDING') await cancelEvent('PENDING_REVIEW');
    if (state === 'CANCEL_UNKNOWN') await cancelEvent('UNKNOWN');
    if (state === 'PROOF_WAITING') await db.update(shipments).set({ paymentProof: 'https://example.invalid/proof', paymentProofUploadedAt: new Date() }).where(eq(shipments.id,1));
    if (state === 'PROOF_REVIEWING') await db.insert(paymentProofEvents).values({ shipmentId:1,eventType:'SUBMITTED',proofUrl:'https://example.invalid/proof',originalSubmittedAt:new Date(),operationKey:'synthetic_proof_123456',requestHash:'a'.repeat(64) });
    if (state === 'METHOD_ONLINE') await db.update(shipments).set({ paymentMethod:'NEWEBPAY_CREDIT' }).where(eq(shipments.id,1));
    if (state === 'DISABLED') await db.update(systemSettings).set({ value:{transferEnabled:false} as any });
    if (state === 'NULL_AMOUNT') await db.update(shipments).set({totalCost:null}).where(eq(shipments.id,1));
    if (state === 'AMOUNT_MISMATCH') await db.update(payments).set({amount:'201.00'}).where(eq(payments.id,101));
    if (state === 'MALL_PAYMENT') await pool.query('UPDATE payments SET "relatedType"=\'furniture\' WHERE id=101');
    const before = await snapshotFinance(); expect((await listPendingProofTracking(11)).items).toEqual([]); expect(await snapshotFinance()).toEqual(before);
  });
  it('latest rejected cancellation permits old tracking again, not an earlier pending event', async () => {
    await mark(); await cancelEvent('PENDING_REVIEW',400); await cancelEvent('REJECTED',401);
    expect((await listPendingProofTracking(11)).items).toHaveLength(1);
    await db.insert(shipmentStatusEvents).values({ id:402, shipmentId:1,userId:11,status:'PENDING_PAYMENT',source:'synthetic',action:'SHIPMENT_CANCEL_V1',metadata:{broken:true} });
    expect((await listPendingProofTracking(11)).items).toEqual([]);
  });
  it('cursor covers ineligible rows, unknown transfer query is read-only', async () => {
    await mark();
    const c = await client(); const before = await snapshotFinance();
    expect(await c.api.receipt(1,{scope:c.scope})).toMatchObject({state:'confirmed'});
    expect((await c.api.pending(1,{scope:c.scope})).items).toEqual([]);
    expect(await snapshotFinance()).toEqual(before);
  });
});

import { beforeAll, beforeEach, afterAll, describe, it, expect, vi } from 'vitest';
import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { eq } from 'drizzle-orm';
import { readFileSync } from 'node:fs';
const h = vi.hoisted(() => ({ db: null as any }));
vi.mock('./db', async original => ({ ...await original<any>(), getDb: async () => h.db, withTransaction: async (fn: any) => h.db.transaction(fn) }));
vi.mock('./_core/env', () => ({ ENV: { cookieSecret: 'synthetic-pricing-coupon-secret', isProduction: false } }));
import { users, warehouses, shipments, packages, payments, shipmentStatusEvents, wallets, systemSettings, shipmentBoxes } from '../drizzle/schema';
import { calculateShipmentCost } from './routers/shipments';
import { DEFAULT_RATE_CONFIG, normalizeRateConfig, makeCheckoutBenefitBasis, type MembershipFreightPricing } from './services/pricing';
import { shipmentItemQuote, shipmentItemConfirm, shipmentItemReceipt, shipmentCoinQuote, shipmentCoinConfirm, shipmentCoinReceipt } from './services/shipmentCashier';
import { updateShipmentLocked, assertShipmentPatchAllowed } from './services/shipmentLifecycle';
import { postPiggyCoinLedgerTx, piggyCoinFundingTx } from './services/piggyCoinsFunding';
import { cancelShipments } from './services/shipmentCancellation';
const SCHEMA = 'pricing_coupon_synthetic';
const ID = '00000000-0000-4000-8000-000000000081';
const KEY = 'pricing_coupon_original_0001';
const rates = normalizeRateConfig({ ...DEFAULT_RATE_CONFIG, categories: { ...DEFAULT_RATE_CONFIG.categories, general: { ...DEFAULT_RATE_CONFIG.categories.general, weightRate: 20, volumeRate: 100 } }, constants: { ...DEFAULT_RATE_CONFIG.constants, MINIMUM_CHARGE: 2000 } });
const source = [{ id: 1, billingCategory: 'general', trackingNumber: 'SYNTHETIC', productName: 'Synthetic', arrivedBoxesJson: [{ type: 'general', boxNumber: 1, length: 30, width: 30, height: 30, weight: 10 }] }];
const benefit = { membershipId: '11111111-1111-4111-8111-111111111111', configRevision: 'original-frozen', startsAt: '2026-12-01T00:00:00.000Z', endsAt: '2027-12-01T00:00:00.000Z', discountBps: 2000, referralMultiplierBps: 10000, evidenceReference: 'synthetic', snapshotHash: 'a'.repeat(64) };
let pool: Pool, db: ReturnType<typeof drizzle>;
async function snapshot() { const result: any = {}; for (const table of ['users', 'wallets', 'shipments', 'packages', 'payments', 'shipment_status_events', 'piggy_coin_accounts', 'piggy_coin_ledger', 'piggy_coin_receipts', 'piggy_coin_inventory', 'piggy_coin_item_uses']) result[table] = (await pool.query(`select * from ${table} order by to_jsonb(${table})::text`)).rows; return result; }
async function noWrite(fn: () => Promise<unknown>, message?: string) { const before = await snapshot(); if (message) await expect(fn()).rejects.toThrow(message); else await expect(fn()).rejects.toThrow(); expect(await snapshot()).toEqual(before); }
async function price(discountRate = 1, pricing?: MembershipFreightPricing, pkgs = source) {
  const result = calculateShipmentCost(pkgs, rates, 353, discountRate, 'Synthetic remote', [{ id: '8', name: 'Synthetic service', price: 50 }], pricing);
  await db.update(shipments).set({ totalCost: result.totalCost!, breakdownJson: result.breakdown }).where(eq(shipments.id, 1));
  await db.update(payments).set({ amount: result.totalCost!.toFixed(2) }).where(eq(payments.id, 101));
  return result;
}
async function coupon() { const q = await shipmentItemQuote(1, 11, ID); const input = { inventoryId: ID, expectedRevision: q.revision, confirmationToken: q.confirmationToken, operationKey: KEY }; return { q, input, result: await shipmentItemConfirm(1, 11, input) }; }
async function coin() { const q = await shipmentCoinQuote(1, 11, 100); const input = { coins: 100, expectedRevision: q.revision, confirmationToken: q.confirmationToken, operationKey: 'pricing_coin_original_0001' }; return { q, input, result: await shipmentCoinConfirm(1, 11, input) }; }
async function row() { return (await db.select().from(shipments))[0]; }
async function patch(data: any, options = {}) { return db.transaction(tx => updateShipmentLocked(tx, 1, data, { expectedRevision: 3, actorUserId: 11, source: 'admin_status', ...options })); }
describe('original server general pricing -> real PG coupon cashier -> immutable writers', () => {
  beforeAll(async () => {
    const url = process.env.CASHIER1213_TEST_DATABASE_URL;
    if (process.env.CASHIER_LOCAL_PG_QA !== '1' || process.env.DATABASE_URL || !url) throw Error('LOCAL_PG_REQUIRED');
    const u = new URL(url);
    if (u.hostname !== '127.0.0.1' || u.port !== '55448' || u.pathname !== '/cashier_identity_synthetic' || u.username !== 'ubuntu' || u.password) throw Error('OWNED_LOCAL_PG_REQUIRED');
    pool = new Pool({ connectionString: url, max: 4, options: `-c search_path=${SCHEMA} -c timezone=UTC -c statement_timeout=10000 -c lock_timeout=3000` });
    expect((await pool.query('show server_version')).rows[0].server_version).toMatch(/^17\.12/);
    await pool.query(`create schema ${SCHEMA}`);
    await pool.query(readFileSync(new URL('./fixtures/shipment-dispatch-synthetic.sql', import.meta.url), 'utf8'));
    const cash = readFileSync(new URL('./fixtures/cash-wallet-public-qualified-20261211.sql', import.meta.url), 'utf8').match(/CREATE TABLE public\.cash_wallet_operations \([\s\S]*?\n\);/)![0].replaceAll('public.', `${SCHEMA}.`);
    await pool.query(cash);
    await pool.query(readFileSync(new URL('../../drafts/piggy-coins.sql', import.meta.url), 'utf8').replace(/\bBEGIN;/, '').replace(/\bCOMMIT;/, ''));
    // Precision owner requires candidate numeric storage. Apply ONLY to this
    // owned private synthetic schema; no formal schema or environment is used.
    await pool.query(readFileSync(new URL('../../drafts/coin-precision-numeric.sql', import.meta.url), 'utf8'));
    db = drizzle(pool); h.db = db;
  });
  beforeEach(async () => {
    await pool.query('truncate users,warehouses,shipments,packages,payments,shipment_status_events,wallets,system_settings,piggy_coin_accounts,piggy_coin_receipts,piggy_coin_ledger,piggy_coin_inventory,piggy_coin_item_uses,transactions,shipment_boxes,cash_wallet_operations restart identity cascade');
    await db.insert(users).values([{ id: 11, openId: 'SYNTHETIC', isActive: true }, { id: 12, openId: 'OTHER', isActive: true }]);
    await db.insert(warehouses).values({ id: 1, code: 'SYNTHETIC', name: 'Synthetic', recipient: 'Synthetic', phone: '0', address: 'Synthetic' });
    await db.insert(shipments).values({ id: 1, shipmentNo: 'LH-SYNTHETIC', userId: 11, warehouseId: 1, recipientName: 'Synthetic', phone: '0', shippingAddress: 'Synthetic', idNumber: 'Synthetic', status: 'PENDING_PAYMENT', revision: 3, totalCost: 1000, paymentMethod: 'TRANSFER', packageCount: 1, breakdownJson: {} });
    await db.insert(packages).values({ id: 1, trackingNumber: 'SYNTHETIC', productName: 'Synthetic', userId: 11, warehouseId: 1, shipmentId: 1, status: 'SHIPPED' });
    await db.insert(shipmentBoxes).values({ shipmentId: 1, packageId: 1, sourceBoxNumber: 1, displaySequence: 1, shipmentBoxNo: 'SYNTHETIC-BOX', length: 30, width: 30, height: 30, weight: 10 });
    await db.insert(payments).values({ id: 101, merchantTradeNo: 'TRANSFER-LH-SYNTHETIC', userId: 11, relatedType: 'shipment', relatedId: 1, amount: '1000.00', paymentMethod: 'transfer', status: 'pending' });
    await db.insert(wallets).values({ id: 1, userId: 11, points: '123.50', balance: '400.00' });
    await db.insert(systemSettings).values({ key: 'feature_config', value: { transferEnabled: true, pointsEnabled: true, walletEnabled: true } });
    await db.insert(shipmentStatusEvents).values({ shipmentId: 1, userId: 11, status: 'PENDING_PAYMENT', source: 'shipment_create', action: 'STATUS_CHANGE', shipmentRevision: 3 });
    await db.transaction(tx => postPiggyCoinLedgerTx(tx, { userId: 11, deltaCoins: 1000, kind: 'TEST', businessKey: 'synthetic:pricing:fund' }));
    await pool.query(`insert into piggy_coin_inventory(id,user_id,title,kind,benefit,business_key) values($1,11,'新人100元券','VOUCHER','{"scope":"shipment","moneyCents":10000}', 'synthetic:pricing:coupon')`, [ID]);
    await price();
  });
  afterAll(async () => { h.db = null; if (pool) { await pool.query(`drop schema ${SCHEMA} cascade`); await pool.end(); } });
  it('ordinary newcomer pricing saves pure original main, excludes minimum/remote/services; actual cashier consumes and replays once', async () => {
    const original = await row(), b: any = original.breakdownJson;
    expect(b.checkoutBenefitBasis).toEqual({ version: 1, unit: 'TWD_CENTS', origin: 'ORIGINAL_SERVER_PRICING', eligibleMainCents: 20000, existingMainDiscountCents: 0, totalCents: original.totalCost! * 100 });
    expect(b.businessMembershipPricing).toBeUndefined(); expect(b.minChargeDiff).toBe(1800);
    const before = await snapshot(); const q = await shipmentItemQuote(1, 11, ID); expect(await snapshot()).toEqual(before);
    expect(q).toMatchObject({ eligibleMainCents: 20000, existingMainDiscountCents: 0, incrementalDiscountCents: 10000 });
    const { input, result } = await coupon(); expect((await row()).totalCost).toBe(original.totalCost! - 100);
    const after = await snapshot(); expect(await shipmentItemConfirm(1, 11, input)).toMatchObject({ useId: result.useId, replayed: true }); expect(await snapshot()).toEqual(after);
    expect((await pool.query('select * from piggy_coin_item_uses')).rows).toHaveLength(1);
    expect((await db.select().from(wallets))[0]).toMatchObject({ points: '123.50', balance: '400.00' });
    expect((await row()).breakdownJson).toMatchObject({ checkoutBenefitBasis: b.checkoutBenefitBasis, finalTotal: b.finalTotal });
  });
  it('ordinary and paid membership choose one better main discount and freeze original benefit', async () => {
    const ordinary = await price(0.9), paid = await price(0.9, { version: 1, unit: 'TWD_CENTS', ordinaryDiscountBps: 1000, benefit });
    expect(paid.totalCost).toBe(ordinary.totalCost! - 20);
    expect(paid.breakdown.checkoutBenefitBasis).toMatchObject({ eligibleMainCents: 20000, existingMainDiscountCents: 4000 });
    expect(paid.breakdown.businessMembershipPricing).toMatchObject({ additionalDiscountCents: 2000, effectiveMainDiscountCents: 4000, benefit });
    const original = paid.breakdown.businessMembershipPricing; const { q } = await coupon(); expect(q.incrementalDiscountCents).toBe(6000);
    expect((await row()).breakdownJson).toMatchObject({ businessMembershipPricing: original, checkoutBenefitBasis: paid.breakdown.checkoutBenefitBasis });
  });
  it('business main discount already better than voucher is zero-write and never consumes it', async () => {
    const bigger = [{ ...source[0], arrivedBoxesJson: [{ ...source[0].arrivedBoxesJson[0], weight: 90 }] }];
    await price(0.9, { version: 1, unit: 'TWD_CENTS', ordinaryDiscountBps: 1000, benefit }, bigger);
    expect((await row()).breakdownJson).toMatchObject({ checkoutBenefitBasis: { eligibleMainCents: 180000, existingMainDiscountCents: 36000 } });
    await noWrite(() => shipmentItemQuote(1, 11, ID), '原優惠已較優');
    expect((await pool.query('select status from piggy_coin_inventory')).rows[0].status).toBe('AVAILABLE');
  });
  it('unknown legacy main and ambiguous aggregate rounding stay null, cashier rejects without guessing total', async () => {
    const result = await price(1, undefined, [{ ...source[0], arrivedBoxesJson: [], totalCalculatedFee: 800 } as any]);
    expect(result.breakdown.checkoutBenefitBasis).toBeNull(); await noWrite(() => shipmentItemQuote(1, 11, ID));
    expect(makeCheckoutBenefitBasis({ mainKnown: true, mainBeforeDiscount: 1, excludedBeforeDiscount: 1, ordinaryDiscountRate: 0.3333, legacyDiscountedShipping: 1, additionalServicesCost: 0, totalCost: 1, membershipQuote: null })).toBeNull();
  });
  it('coupon parallel same-key CAS commits one consumption and one replay; stale revision is zero-write', async () => {
    const q = await shipmentItemQuote(1, 11, ID), input = { inventoryId: ID, expectedRevision: q.revision, confirmationToken: q.confirmationToken, operationKey: KEY };
    await noWrite(() => shipmentItemConfirm(1, 11, { ...input, expectedRevision: 2 }));
    const results = await Promise.all([shipmentItemConfirm(1, 11, input), shipmentItemConfirm(1, 11, input)]);
    expect(results.map(r => r.replayed).sort()).toEqual([false, true]); expect(results[0].useId).toBe(results[1].useId);
    expect((await pool.query('select * from piggy_coin_item_uses')).rows).toHaveLength(1);
  });
  it('late payment error rolls back consumption, inventory, price, event and receipt', async () => {
    const q = await shipmentItemQuote(1, 11, ID);
    await pool.query(`create function fail_coupon_pay() returns trigger language plpgsql as $$begin raise exception 'SYNTHETIC_COUPON_FAIL';end$$;create trigger fail_coupon_pay before update on payments for each row execute function fail_coupon_pay()`);
    try { await noWrite(() => shipmentItemConfirm(1, 11, { inventoryId: ID, expectedRevision: 3, confirmationToken: q.confirmationToken, operationKey: KEY })); }
    finally { await pool.query('drop trigger fail_coupon_pay on payments;drop function fail_coupon_pay()'); }
  });
  it.each(['coupon', 'coin', 'both'])('%s snapshot rejects all general writer fee/source/identity overwrite and deletion even with cancellation status', async mode => {
    if (mode !== 'coin') await coupon(); if (mode !== 'coupon') await coin(); const original = await row(), b: any = original.breakdownJson;
    const malformed = { ...b }; delete malformed.piggyCoinRedemption; delete malformed.piggyCoinItemRedemption;
    for (const data of [{ totalCost: 1 }, { pointsUsed: '1.00' }, { pointsDiscount: '0.00' }, { userId: 12 }, { paymentMethod: 'WALLET' }, { paymentSurcharge: '1.00' }, { shipmentNo: 'FAKE' }, { breakdownJson: null }, { breakdownJson: malformed }, { breakdownJson: { ...b, finalTotal: 1 } }, { breakdownJson: { ...b, checkoutBenefitBasis: null } }, { status: 'CANCELLED', breakdownJson: {} }]) {
      await noWrite(() => patch(data, { expectedRevision: original.revision }), 'COIN_FINANCIAL_SNAPSHOT_IMMUTABLE');
    }
    await db.transaction(tx => updateShipmentLocked(tx, 1, { adminNote: 'Safe note' }, { expectedRevision: original.revision, source: 'admin_note' }));
    expect((await row()).breakdownJson).toEqual(b); expect((await row()).totalCost).toBe(original.totalCost);
    if (mode !== 'coin') expect(await shipmentItemReceipt(1, 11, KEY)).toMatchObject({ state: 'CONFIRMED' });
    if (mode !== 'coupon') expect(await shipmentCoinReceipt(1, 11)).toMatchObject({ state: 'CONFIRMED' });
  });
  it('source-name spoof and forged initial snapshot cannot authorize general writer additions', async () => {
    const q = await shipmentItemQuote(1, 11, ID), b: any = (await row()).breakdownJson;
    const forged = { version: 1, userId: 11, requestHash: 'a'.repeat(64), result: { ...q, revision: 4, useId: '00000000-0000-4000-8000-000000000099', operationKey: KEY, replayed: false } };
    for (const source of ['admin_status', 'shipment_coin_item_save']) await noWrite(() => patch({ totalCost: Number(q.netCents) / 100, pointsDiscount: '100.00', breakdownJson: { ...b, piggyCoinItemRedemption: forged } }, { source, expectedStatus: 'PENDING_PAYMENT' }), 'COIN_FINANCIAL_SNAPSHOT_IMMUTABLE');
    const original = await row();
    expect(() => assertShipmentPatchAllowed(original, { breakdownJson: { ...b, piggyCoinItemRedemption: forged } })).toThrow('COIN_FINANCIAL_SNAPSHOT_IMMUTABLE');
  });
  it('malformed stored snapshot blocks even innocuous status-only update, never repairs it', async () => {
    const s = await row(); await db.update(shipments).set({ breakdownJson: { ...(s.breakdownJson as any), piggyCoinRedemption: null } }).where(eq(shipments.id, 1));
    await noWrite(() => patch({ adminNote: 'Cannot conceal invalid original' }), 'COIN_FINANCIAL_SNAPSHOT_IMMUTABLE');
  });
  it('coupon then coin canonical cancellation refunds only original new coins, preserves snapshots and legacy rights, never resurrects voucher', async () => {
    await coupon(); await coin(); const before = await row();
    const result = await cancelShipments({ ids: [1], single: true, expectedRevision: 5, source: 'customer_cancel', publicReasonCode: 'CUSTOMER_REQUEST_CANCEL' }, { role: 'MEMBER', id: 11 });
    expect(result.cancelled).toEqual([1]); expect((await row()).breakdownJson).toEqual(before.breakdownJson); expect((await row()).totalCost).toBe(before.totalCost);
    expect((await piggyCoinFundingTx(db).read(11)).balanceCoins).toBe(1000);
    expect((await pool.query('select status from piggy_coin_inventory')).rows[0].status).toBe('USED');
    expect((await db.select().from(wallets))[0]).toMatchObject({ points: '123.50', balance: '400.00' });
    await noWrite(() => cancelShipments({ ids: [1], single: true, source: 'customer_cancel' }, { role: 'MEMBER', id: 11 }));
  });
});

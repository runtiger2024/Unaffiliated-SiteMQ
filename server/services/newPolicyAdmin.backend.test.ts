import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PgDialect } from 'drizzle-orm/pg-core';
import { coinHash } from './piggyCoinsFunding';
import { readPiggyCoinRulesTx, saveCoinRulesSchema } from './piggyCoinsRules';
import { piggyCoinsMutationTx } from './piggyCoins';
import { createPiggyCoinsRouter } from '../routers/piggyCoins';
import { dailyPolicyTx, dailyShipmentAppliesTx, reserveDailyCostTx, reserveDailyShipmentQuoteTx, reviseDailyShipmentQuoteTx } from './piggyCoinsDailyBudget';
import { dailyRewards, readDailyPaidMain } from './piggyCoinsDailyMath';
import { captureDailySelfPaymentTx, releaseDailySelfRewardTx } from './piggyCoinsDailySettlement';
import { grantNewcomerVouchersTx, isNewVoucherAccount, isRegistrationVoucherCohort, newcomerVoucherPolicyTx } from './piggyCoinsNewcomer';
import { capturePiggyCoinReferralPaymentTx } from './piggyCoinsReferral';
import { createBusinessMembershipService } from './businessMembership';
import { createBusinessMembershipRouter } from '../routers/businessMembership';
import { emptyMembershipConfig, membershipConfigSchema, membershipNotice, type MembershipConfig } from '../../shared/businessMembership';
import { quoteMembershipReferral, quoteMembershipShipping } from './businessMembershipBenefits';

const at = '2026-12-15T06:00:00.000Z', future = '2026-12-16T06:00:00.000Z', past = '2026-12-14T06:00:00.000Z';
const dialect = new PgDialect();
const compile = (q: any) => dialect.sqlToQuery(q);
class CoinStore {
  policy: any = { revision: 1, enabled: false, effective_at: null, config: {} };
  role = 'admin'; active = true;
  receipts = new Map<string, any>(); inventory: any[] = []; statements: string[] = [];
  shipment: any = null; binding: any = null; source: any = null;
  select(fields?: unknown) {
    const result = fields ? [] : [{ id: 9, role: this.role, isActive: this.active, permissions: [] }];
    const chain: any = { from: () => chain, innerJoin: () => chain, where: async () => result };
    return chain;
  }
  async transaction(work: (tx: any) => any) {
    const snapshot = structuredClone({ policy: this.policy, receipts: [...this.receipts], inventory: this.inventory });
    try { return await work(this); } catch (e) { this.policy = snapshot.policy; this.receipts = new Map(snapshot.receipts); this.inventory = snapshot.inventory; throw e; }
  }
  async execute(q: any) {
    const { sql: s, params: p } = compile(q); this.statements.push(s);
    let rows: any[] = [];
    if (s.includes('to_regclass')) rows = [{ ready: true, policy: true, p: true, b: true }];
    else if (s.startsWith('SELECT * FROM piggy_coin_policy')) rows = [this.policy];
    else if (s.startsWith('SELECT config FROM piggy_coin_policy')) rows = [{ config: this.policy.config }];
    else if (s.startsWith("SELECT config->'newcomerVouchers'")) rows = [{ policy: this.policy.config.newcomerVouchers }];
    else if (s.startsWith('UPDATE piggy_coin_policy')) { this.policy = { ...this.policy, revision: this.policy.revision + 1, enabled: p[0], effective_at: p[1], config: { ...this.policy.config, ...JSON.parse(p[2] as string) } }; }
    else if (s.startsWith('SELECT * FROM piggy_coin_receipts WHERE actor_id=')) rows = [this.receipts.get(`${p[0]}:${p[1]}`)].filter(Boolean);
    else if (s.startsWith('INSERT INTO piggy_coin_receipts')) this.receipts.set(`${p[1]}:${p[2]}`, { id: p[0], actor_id: p[1], request_id: p[2], operation: p[3], request_hash: p[4], result: {} });
    else if (s.startsWith('UPDATE piggy_coin_receipts SET result=')) { const r = [...this.receipts.values()].find(r => r.id === p[1]); r.result = JSON.parse(p[0] as string); }
    else if (s.startsWith('SELECT id FROM piggy_coin_receipts WHERE actor_id=')) rows = [this.receipts.get(`${p[0]}:${p[1]}`)].filter(Boolean);
    else if (s.startsWith('SELECT result FROM piggy_coin_receipts WHERE actor_id=') && s.includes("operation='daily.quote'")) rows = [this.receipts.get(`${p[0]}:daily:quote:shipment:${p[1]}`)].filter(Boolean);
    else if (s.startsWith('SELECT result FROM piggy_coin_receipts WHERE actor_id=')) rows = [this.receipts.get(`${p[0]}:${p[1]}`)].filter(Boolean);
    else if (s.startsWith('SELECT * FROM shipments')) rows = this.shipment ? [this.shipment] : [];
    else if (s.startsWith('SELECT * FROM piggy_coin_bindings')) rows = this.binding ? [this.binding] : [];
    else if (s.startsWith('SELECT "referrerId" FROM users')) rows = [{ referrerId: this.binding?.owner_id }];
    else if (s.startsWith('SELECT * FROM piggy_coin_referral_sources')) rows = this.source ? [this.source] : [];
    else if (s.startsWith('SELECT "createdAt" FROM users')) rows = [{ createdAt: at }];
    else if (s.startsWith('SELECT id FROM piggy_coin_inventory')) rows = this.inventory;
    else if (s.startsWith('INSERT INTO piggy_coin_inventory')) this.inventory.push({ id: p[0], userId: p[1], benefit: JSON.parse(p[2] as string), key: p[3] });
    else if (s.includes('pg_advisory_xact_lock') || s.startsWith('SELECT actor_id,request_id FROM piggy_coin_receipts') || s.startsWith('SELECT id FROM payments') || s.startsWith('SELECT id FROM payment_proof_events') || s.startsWith('SELECT result FROM piggy_coin_receipts WHERE actor_id=')) rows = [];
    else throw new Error(`Unexpected SQL: ${s}`);
    return { rows };
  }
}
const coinInput = (extra: any = {}) => ({ requestId: 'admin_policy_save_0001', expectedRevision: 1, enabled: false, effectiveAt: null, ...extra });
const saveCoin = (db: CoinStore, input: any) => db.transaction(tx => piggyCoinsMutationTx(tx, 9, 'adminSaveRules', input));
const caller = (db: CoinStore, user: any = { id: 9, role: 'admin' }) => createPiggyCoinsRouter(db as any).createCaller({ user, req: { headers: {} }, res: {} } as any);
const dailyConfig = (enabled?: boolean) => ({ version: 2, effectiveAt: past, ...(enabled === undefined ? {} : { enabled }) });
const voucherConfig = (enabled?: boolean) => ({ version: 1, voucherCount: 5, moneyCents: 10000, effectiveAt: past, ...(enabled === undefined ? {} : { enabled }) });
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date(at)); });
afterEach(() => vi.useRealTimers());

describe('policy admin backend schema and persisted service behavior', () => {
  it('accepts only activation fields and preserves old input shape', () => {
    expect(saveCoinRulesSchema.parse(coinInput())).not.toHaveProperty('dailyRewards');
    expect(saveCoinRulesSchema.parse(coinInput({ dailyRewards: { enabled: false, effectiveAt: null } })).dailyRewards).toEqual({ enabled: false, effectiveAt: null });
    for (const extra of [{ version: 9 }, { businessSelfBps: 500 }, { voucherCount: 8 }]) expect(() => saveCoinRulesSchema.parse(coinInput({ dailyRewards: { enabled: true, effectiveAt: future, ...extra } }))).toThrow();
    expect(() => saveCoinRulesSchema.parse(coinInput({ newcomerVouchers: { enabled: true, effectiveAt: 'invalid' } }))).toThrow();
  });
  it('router saves independent policies with fixed values and no financial mutation', async () => {
    const db = new CoinStore();
    const input = coinInput({ dailyRewards: { enabled: true, effectiveAt: future }, newcomerVouchers: { enabled: false, effectiveAt: null } });
    expect(await caller(db).adminSaveRules(input)).toMatchObject({ state: 'CONFIRMED', revision: 2 });
    const rules = await caller(db).rules();
    expect(rules).toMatchObject({ enabled: false, effectiveAt: null, dailyRewards: { version: 2, enabled: true, effectiveAt: future, generalSelfBps: 0, businessSelfBps: 50, ordinaryReferralBps: 50, highReferralBps: 100, budgetBps: 300 }, newcomer: { registrationVouchers: { version: 1, enabled: false, effectiveAt: null, voucherCount: 5, moneyCents: 10000 } } });
    expect(db.inventory).toHaveLength(0);
    expect(db.statements.filter(s => /^(INSERT|UPDATE|DELETE)/.test(s)).every(s => /piggy_coin_(policy|receipts)/.test(s))).toBe(true);
  });
  it('old save omits both policies without deleting their config or unrelated keys', async () => {
    const db = new CoinStore(); db.policy.config = { dailyRewards: dailyConfig(), newcomerVouchers: voucherConfig(), custom: 'keep' };
    await saveCoin(db, coinInput());
    expect(db.policy.config).toMatchObject({ dailyRewards: dailyConfig(), newcomerVouchers: voucherConfig(), custom: 'keep' });
    const r = await readPiggyCoinRulesTx(db); expect(r.dailyRewards?.enabled).toBe(true); expect(r.newcomer.registrationVouchers.enabled).toBe(true);
  });
  it('internal tx save cannot bypass persisted full admin and router session cannot confer rights', async () => {
    const db = new CoinStore(); db.role = 'user';
    await expect(saveCoin(db, coinInput())).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(caller(db).adminSaveRules(coinInput())).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(db.policy.revision).toBe(1); expect(db.receipts.size).toBe(0);
    db.role = 'admin'; db.active = false; await expect(saveCoin(db, coinInput())).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
  it('router rejects malformed activation and unauthenticated actor', async () => {
    const db = new CoinStore();
    await expect(caller(db).adminSaveRules(coinInput({ dailyRewards: { enabled: true, effectiveAt: future, budgetBps: 999 } }))).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(caller(db, null).adminSaveRules(coinInput())).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    expect(db.policy.revision).toBe(1);
  });
  it.each(['dailyRewards', 'newcomerVouchers'])('%s requires date on ON; no first retroactive date', async field => {
    for (const effectiveAt of [null, past]) {
      const db = new CoinStore(); await expect(saveCoin(db, coinInput({ [field]: { enabled: true, effectiveAt } }))).rejects.toThrow(effectiveAt ? 'NO_RETROACTIVE_EFFECT' : 'EFFECTIVE_AT_REQUIRED');
      expect(db.receipts.size).toBe(0); expect(db.policy.revision).toBe(1);
    }
  });
  it.each(['dailyRewards', 'newcomerVouchers'])('%s date remains immutable on disable; equivalent ISO preserves original', async field => {
    const db = new CoinStore(); db.policy.config[field] = field === 'dailyRewards' ? dailyConfig() : voucherConfig();
    for (const effectiveAt of [null, future]) await expect(saveCoin(db, coinInput({ [field]: { enabled: false, effectiveAt } }))).rejects.toThrow('EFFECTIVE_AT_IMMUTABLE');
    await saveCoin(db, coinInput({ [field]: { enabled: false, effectiveAt: '2026-12-14T14:00:00+08:00' } }));
    expect(db.policy.config[field].effectiveAt).toBe(past); expect(db.policy.config[field].enabled).toBe(false);
  });
  it('CAS and original request replay remain authoritative after changed live state', async () => {
    const db = new CoinStore(), input = coinInput({ dailyRewards: { enabled: true, effectiveAt: future } });
    const result = await saveCoin(db, input); db.policy.revision = 99;
    expect(await saveCoin(db, input)).toEqual(result); expect(db.policy.revision).toBe(99);
    await expect(saveCoin(db, { ...input, dailyRewards: { enabled: false, effectiveAt: future } })).rejects.toThrow('COIN_REQUEST_ID_PAYLOAD_MISMATCH');
    await expect(saveCoin(db, { ...input, requestId: 'admin_policy_save_0002' })).rejects.toThrow('COIN_RULE_REVISION_CONFLICT');
  });
  it('UNKNOWN receipt query performs no write; querying original confirmed request remains read-only', async () => {
    const db = new CoinStore(); expect(await caller(db).task({ requestId: 'admin_unknown_0001' })).toEqual({ state: 'UNKNOWN' });
    expect(db.policy.revision).toBe(1); expect(db.receipts.size).toBe(0);
    const input = coinInput(); const result = await saveCoin(db,input); const before = db.statements.filter(s => /^(INSERT|UPDATE)/.test(s)).length;
    expect(await caller(db).task({ requestId: input.requestId })).toEqual({ state: 'CONFIRMED', receipt: result });
    expect(db.statements.filter(s => /^(INSERT|UPDATE)/.test(s))).toHaveLength(before);
  });
  it('independent gates ignore master and legacy missing enabled remains active', async () => {
    const db = new CoinStore(); db.policy.config = { dailyRewards: dailyConfig(), newcomerVouchers: voucherConfig(false) };
    expect(await dailyPolicyTx(db)).toMatchObject({ version: 2 }); expect(isNewVoucherAccount(at, await newcomerVoucherPolicyTx(db))).toBe(false);
    db.policy.config = { dailyRewards: dailyConfig(false), newcomerVouchers: voucherConfig() };
    expect(await dailyPolicyTx(db)).toBeNull(); expect(isNewVoucherAccount(at, await newcomerVoucherPolicyTx(db))).toBe(true);
    db.policy.config.dailyRewards = { ...dailyConfig(), effectiveAt: future }; expect(await dailyPolicyTx(db)).toBeNull();
  });
  it('new registration grants five free vouchers once and OFF still replays original receipt', async () => {
    const db = new CoinStore(); db.policy.config.newcomerVouchers = voucherConfig();
    const first = await db.transaction(tx => grantNewcomerVouchersTx(tx, 10));
    expect(first).toMatchObject({ voucherCount: 5, moneyCents: 10000, state: 'CONFIRMED' }); expect(db.inventory).toHaveLength(5);
    expect(db.inventory.every(v => v.benefit.maxPerOrder === 1 && v.benefit.moneyCents === 10000 && !v.benefit.expiresAt && !v.benefit.scope)).toBe(true);
    db.policy.config.newcomerVouchers.enabled = false;
    expect(await db.transaction(tx => grantNewcomerVouchersTx(tx, 10))).toEqual(first);
    expect(await db.transaction(tx => grantNewcomerVouchersTx(tx, 11))).toBeNull(); expect(db.inventory).toHaveLength(5);
  });
  it('historical and future accounts do not qualify; OFF cohort never becomes a historical card cohort', async () => {
    const p = voucherConfig(false) as any;
    expect(isNewVoucherAccount(at, p)).toBe(false); expect(isRegistrationVoucherCohort(at, p)).toBe(true);
    expect(isRegistrationVoucherCohort('2026-01-01', p)).toBe(false);
    expect(isNewVoucherAccount(at, { ...p, enabled: true, effectiveAt: future })).toBe(false);
    const db = new CoinStore(); db.policy.config.newcomerVouchers = { ...p, effectiveAt: null };
    expect(await grantNewcomerVouchersTx(db, 10)).toBeNull(); expect(db.inventory).toHaveLength(0);
  });
  it('OFF creates no quote or new social commitment while existing quote still applies', async () => {
    const db = new CoinStore(); db.policy.config.dailyRewards = dailyConfig(false);
    const row = { id: 1, userId: 10, createdAt: at }; db.shipment = row;
    expect(await reserveDailyShipmentQuoteTx(db, row)).toBeNull();
    await expect(db.transaction(tx => piggyCoinsMutationTx(tx, 10, 'submit', { requestId: 'social_new_00001', activityId: 'threads_post' }))).rejects.toThrow('COIN_DAILY_POLICY_REQUIRED');
    db.receipts.set('10:daily:quote:shipment:1', { id: 'quote', operation: 'daily.quote' });
    expect(await dailyShipmentAppliesTx(db, row, new Date(at))).toBe(true);
  });
  it('OFF keeps identical existing quote and rejects quote revision', async () => {
    const db = new CoinStore(); db.policy.config.dailyRewards = dailyConfig(false);
    const row = { id: 1, userId: 10, createdAt: at, totalCost: 1000, pointsDiscount: 0, breakdownJson: { checkoutBenefitBasis: { version: 1, unit: 'TWD_CENTS', origin: 'ORIGINAL_SERVER_PRICING', eligibleMainCents: 100000, existingMainDiscountCents: 0, totalCents: 100000 } } };
    db.shipment = row; const prior = { version: 'DAILY_3PCT_V2', quote: { basis: readDailyPaidMain(row) } };
    db.receipts.set('10:daily:quote:shipment:1', { result: prior });
    expect(await reserveDailyShipmentQuoteTx(db, row)).toEqual(prior);
    db.shipment = { ...row, pointsDiscount: 10, totalCost: 990 };
    await expect(reviseDailyShipmentQuoteTx(db, db.shipment, { reason: 'CASHIER_COIN_SELECTION' })).rejects.toThrow('COIN_DAILY_POLICY_REQUIRED');
  });
  it('OFF blocks new reservation inside receipt callback; original receipt still replays', async () => {
    const db = new CoinStore(); db.policy.config.dailyRewards = dailyConfig(false);
    const input = { actorId: 10, sourceKey: 'activity:original001', basisReceiptId: '11111111-1111-4111-8111-111111111111', costCents: 100, purpose: 'SOCIAL_ACTIVITY' as const, snapshot: {} };
    await expect(db.transaction(tx => reserveDailyCostTx(tx, input))).rejects.toThrow('COIN_DAILY_POLICY_REQUIRED');
    const result = { state: 'CONFIRMED', receiptId: 'old', costCents: 100 };
    db.receipts.set(`10:daily:reserve:${input.sourceKey}`, { operation: 'daily.reserve', request_hash: coinHash({ operation: 'daily.reserve', payload: input }), result });
    expect(await reserveDailyCostTx(db, input)).toEqual(result);
  });
  it('original quote capture and completion settle after all switches OFF without a new promise', async () => {
    const db = new CoinStore(); db.policy.config = { dailyRewards: dailyConfig(false), newcomerVouchers: voucherConfig(false) };
    const row = { id: 1, userId: 10, revision: 2, status: 'DELIVERED', createdAt: past, totalCost: 1000, pointsDiscount: 0, completedAt: at, deliveredAt: at, breakdownJson: { checkoutBenefitBasis: { version: 1, unit: 'TWD_CENTS', origin: 'ORIGINAL_SERVER_PRICING', eligibleMainCents: 100000, existingMainDiscountCents: 0, totalCents: 100000 } } };
    db.shipment = row;
    const quote = { version: 'DAILY_3PCT_V2', revision: 1, shipmentId: 1, at: past, basis: readDailyPaidMain(row), rewards: { selfCoins: 0 }, costCents: 0 };
    const saved = { version: 'DAILY_3PCT_V2', quote, quoteHash: coinHash(quote), reservationId: 'reserve', receiptId: 'original-quote' };
    db.receipts.set('10:daily:quote:shipment:1', { id: 'original-quote', result: saved });
    const execute = db.execute.bind(db);
    const payment = { id: 2, userId: 10, status: 'paid', paymentDate: at, amount: 1000, refundAmount: 0 };
    db.execute = async (q: any) => {
      const { sql: s } = compile(q);
      if (s.startsWith('SELECT * FROM payments')) return { rows: [payment] };
      if (s.startsWith('SELECT * FROM payment_proof_events')) return { rows: [{ eventType: 'APPROVED', actorUserId: 9, operationKey: 'original_proof_0001', requestHash: 'a'.repeat(64), createdAt: at }] };
      if (s.startsWith('SELECT result FROM piggy_coin_receipts WHERE id=')) return { rows: [{ result: { sourceKey: 'quote:shipment:1', costCents: 0, snapshot: quote } }] };
      if (s.startsWith('SELECT id FROM piggy_coin_receipts WHERE operation=\'daily.reserve.void\'')) return { rows: [] };
      if (s.startsWith('SELECT * FROM shipment_status_events')) return { rows: [{ action: 'CONFIRM_COMPLETE', source: 'shipment_completion', userId: 10, actorUserId: 9, shipmentRevision: 2, createdAt: at }] };
      return execute(q);
    };
    const captured = await db.transaction(tx => captureDailySelfPaymentTx(tx, row, { paymentId: 2, proofEventId: 3, actorId: 9, occurredAt: new Date(at), originalReceipt: 'CONFIRMED' }));
    expect(captured).toMatchObject({ state: 'CONFIRMED', quoteHash: saved.quoteHash });
    const released = await db.transaction(tx => releaseDailySelfRewardTx(tx, row, { completionEventId: 4, actorId: 9, at: new Date(at) }));
    expect(released).toMatchObject({ state: 'CONFIRMED', coins: 0, reason: 'ORDINARY_SELF_ZERO' });
    payment.refundAmount = 1;
    await expect(releaseDailySelfRewardTx(db, row, { completionEventId: 4, actorId: 9, at: new Date(at) })).rejects.toThrow('COIN_CANONICAL_UNREFUNDED_PAID_REQUIRED');
  });
  it('daily OFF never falls back to legacy referral grant; historical order retains legacy branch gate', async () => {
    const db = new CoinStore(); db.policy = { ...db.policy, enabled: true, effective_at: past, config: { dailyRewards: dailyConfig(false) } };
    db.binding = { owner_id: 11, referred_at: past, mode: 'ORDINARY' }; db.shipment = { id: 1, userId: 10, createdAt: at };
    expect(await capturePiggyCoinReferralPaymentTx(db, db.shipment, { paymentId: 1, occurredAt: new Date(at) }, 'origin')).toBe(true);
    expect(db.statements.some(s => s.startsWith('INSERT INTO piggy_coin_referral_sources'))).toBe(false);
    db.source = { origin_identity_hash: 'origin' }; db.policy.enabled = false;
    await expect(capturePiggyCoinReferralPaymentTx(db, db.shipment, { paymentId: 1, occurredAt: new Date(at) }, 'changed')).rejects.toThrow('COIN_REFERRAL_ORIGIN_MISMATCH');
  });
  it('fixed daily math uses high qualification once and exact original basic3% budget', () => {
    expect(dailyRewards({ paidMainCents: 100000, budgetMainCents: 110000, businessSelf: false, businessReferrer: false, ambassador: false })).toMatchObject({ selfCoins: 0, referralBps: 50, referralCoins: [50, 50, 50], referralCaps: [200, 300, 500], budgetCapCents: 3300 });
    expect(dailyRewards({ paidMainCents: 10000000, budgetMainCents: 10000000, businessSelf: true, businessReferrer: true, ambassador: true })).toMatchObject({ selfBps: 50, selfCoins: 5000, referralBps: 100, referralCoins: [400, 600, 1000] });
  });
});

const config = (extra: Partial<MembershipConfig> = {}): MembershipConfig => ({ schemaVersion: 1, revision: 'plan-v1', enabled: true, annualFeeCents: 15000, spendingThresholdCents: 10000, discountBps: 1000, referralMultiplierBps: 25000, validityDays: 365, termsText: '商業會員服務條款', spendingLookbackDays: 30, spendingBasis: 'DELIVERED_SHIPMENT_PAID_TOTAL_V1', ...extra });
function membershipHarness(initial = config()) {
  let current = structuredClone(initial), version = 1; const statements: string[] = [], receipts = new Map<string, any>(), apps: any[] = []; let role = 'admin';
  const execute = async (q: any) => {
    const { sql: s, params: p } = compile(q); statements.push(s); let rows: any[] = [];
    if (s.includes('pg_advisory_xact_lock')) rows = [];
    else if (s.startsWith('SELECT id,role,email')) rows = [{ id: p[0], role, isActive: true }];
    else if (s.startsWith('SELECT version,dto')) rows = [{ version, dto: current }];
    else if (s.startsWith('SELECT value FROM system_settings')) rows = [{ value: { bankName: '測試銀行', account: '123', holder: '公司' } }];
    else if (s.startsWith('SELECT request_hash,dto')) rows = [receipts.get(`${p[0]}:${p[1]}:${p[2]}`)].filter(Boolean);
    else if (s.startsWith('SELECT revision FROM business_membership_versions')) rows = [];
    else if (s.startsWith('UPDATE business_membership_config')) { version = p[0] as number; current = JSON.parse(p[1] as string); rows = [{ version }]; }
    else if (s.startsWith('INSERT INTO business_membership_versions')) rows = [];
    else if (s.startsWith('INSERT INTO business_membership_receipts')) receipts.set(`${p[0]}:${p[1]}:${p[2]}`, { request_hash: p[3], dto: JSON.parse(p[4] as string) });
    else if (s.startsWith('SELECT dto FROM business_membership_applications')) rows = apps.map(dto => ({ dto }));
    else if (s.startsWith('SELECT s.id,s."totalCost"')) rows = [{ id: 1, total: '200', paid: '200' }];
    else if (s.startsWith('INSERT INTO business_membership_applications')) apps.push(JSON.parse(p[4] as string));
    else throw new Error(`Unexpected membership SQL: ${s}`);
    return { rows };
  };
  const service = createBusinessMembershipService({ getDatabase: async () => ({ transaction: async (work: any) => work({ execute }) } as any), uploadProof: vi.fn(), now: () => new Date(at) });
  const router = createBusinessMembershipRouter(service).createCaller({ user: { id: 9, role: 'admin' }, req: { headers: {} }, res: {} } as any);
  return { service, router, statements, apps, receipts, setRole: (value: string) => { role = value; }, current: () => current };
}
const apply = { operationKey: 'membership_apply_0001', configRevision: 'plan-v1', acceptedTerms: true as const, acknowledgedNotice: true as const, noticeVersion: membershipNotice.version };
describe('business membership optional activation and actual configurable benefits', () => {
  it('legacy and null effectiveAt are compatible; invalid ISO is rejected', () => {
    expect(membershipConfigSchema.parse(config())).not.toHaveProperty('effectiveAt');
    expect(membershipConfigSchema.parse(config({ effectiveAt: null })).enabled).toBe(true);
    expect(() => membershipConfigSchema.parse(config({ effectiveAt: 'invalid' }))).toThrow();
    expect(membershipConfigSchema.parse(emptyMembershipConfig).enabled).toBe(false);
  });
  it('future date rejects new applications with no application/receipt insert; exact date allows', async () => {
    const h = membershipHarness(config({ effectiveAt: future }));
    await expect(h.router.createApplication(apply)).rejects.toThrow('MEMBERSHIP_PLAN_NOT_EFFECTIVE'); expect(h.apps).toHaveLength(0); expect(h.receipts.size).toBe(0);
    const h2 = membershipHarness(config({ effectiveAt: at })); const r = await h2.router.createApplication(apply);
    expect(r.result?.application?.snapshot.annualFeeCents).toBe(15000); expect(r.result?.application?.spending.amountCents).toBe(20000);
  });
  it('legacy no date permits apply; configured threshold and enabled actually deny', async () => {
    expect((await membershipHarness().service.apply({ id: 9 }, apply)).state).toBe('CONFIRMED');
    await expect(membershipHarness(config({ spendingThresholdCents: 20001 })).service.apply({ id: 9 }, apply)).rejects.toThrow('MEMBERSHIP_SPENDING_NOT_ELIGIBLE');
    await expect(membershipHarness(config({ enabled: false })).service.apply({ id: 9 }, apply)).rejects.toThrow('MEMBERSHIP_PLAN_NOT_AVAILABLE');
  });
  it('new enabled saves require a date while old undated catalog remains readable', async () => {
    for (const extra of [{}, { effectiveAt: null }]) {
      const h = membershipHarness();
      await expect(h.router.saveConfig({ operationKey: 'membership_save_no_date', expectedVersion: 1, config: config({ revision: 'plan-v2', ...extra }) })).rejects.toThrow('MEMBERSHIP_EFFECTIVE_AT_REQUIRED');
      expect(h.current().revision).toBe('plan-v1');
      expect(h.receipts.size).toBe(0);
      expect((await h.service.publicConfig()).config.revision).toBe('plan-v1');
    }
  });
  it('save persists optional date, preserves omitted existing date and never creates an application', async () => {
    const h = membershipHarness(); const r = await h.router.saveConfig({ operationKey: 'membership_save_0001', expectedVersion: 1, config: config({ revision: 'plan-v2', effectiveAt: future, annualFeeCents: 30000 }) });
    expect(r.result?.config).toMatchObject({ effectiveAt: future, annualFeeCents: 30000 }); expect(h.apps).toHaveLength(0);
    await h.router.saveConfig({ operationKey: 'membership_save_0002', expectedVersion: 2, config: config({ revision: 'plan-v3', enabled: false }) });
    expect(h.current().effectiveAt).toBe(future);
    expect(h.statements.filter(s => /^(INSERT|UPDATE)/.test(s)).every(s => /business_membership_(config|versions|receipts)/.test(s))).toBe(true);
  });
  it('save date no retroactive/rewrite, CAS, request identity and persisted admin survive', async () => {
    await expect(membershipHarness().service.saveConfig({ id: 9 }, { operationKey: 'membership_save_0001', expectedVersion: 1, config: config({ revision: 'plan-v2', effectiveAt: past }) })).rejects.toThrow('MEMBERSHIP_NO_RETROACTIVE_EFFECT');
    const h = membershipHarness(config({ effectiveAt: future }));
    await expect(h.router.saveConfig({ operationKey: 'membership_save_0001', expectedVersion: 1, config: config({ revision: 'plan-v2', effectiveAt: null }) })).rejects.toThrow('MEMBERSHIP_EFFECTIVE_AT_IMMUTABLE');
    const input = { operationKey: 'membership_save_0002', expectedVersion: 1, config: config({ revision: 'plan-v2', effectiveAt: future }) };
    const r = await h.router.saveConfig(input); expect(await h.router.saveConfig(input)).toEqual(r);
    await expect(h.router.saveConfig({ ...input, config: { ...input.config, annualFeeCents: 1 } })).rejects.toThrow('MEMBERSHIP_IDEMPOTENCY_CONFLICT');
    await expect(h.router.saveConfig({ ...input, operationKey: 'membership_save_0003' })).rejects.toThrow('MEMBERSHIP_CONFIG_CAS_CONFLICT');
    h.setRole('user'); await expect(h.router.saveConfig(input)).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
  it('existing application replay bypasses later future-date catalog without repricing', async () => {
    const h = membershipHarness(); const first = await h.service.apply({ id: 9 }, apply);
    await h.router.saveConfig({ operationKey: 'membership_save_0001', expectedVersion: 1, config: config({ revision: 'plan-v2', effectiveAt: future, enabled: false, annualFeeCents: 90000 }) });
    expect(await h.service.apply({ id: 9 }, apply)).toEqual(first); expect(h.apps).toHaveLength(1); expect(h.apps[0].snapshot.annualFeeCents).toBe(15000);
  });
  it('actual shipping and legacy coin referral use stored discount/multiplier, max not multiply', async () => {
    const a = { id: 'membership', accountId: 9, version: 1, startsAt: past, endsAt: future, review: { adminId: 1 }, snapshot: config(), status: 'APPROVED' };
    const tx = { execute: async (q: any) => ({ rows: compile(q).sql.includes('to_regclass') ? [{ ready: true }] : [{ dto: a }] }) } as any;
    expect(await quoteMembershipShipping(tx, { ownerId: 9, at: new Date(at), eligibleMainShippingCents: 100000, ordinaryDiscountBps: 500 })).toMatchObject({ discountBps: 1000, discountCents: 10000 });
    expect(await quoteMembershipReferral(tx, { ownerId: 9, at: new Date(at), unit: 'COIN_V1', baseCoins: 200, ordinaryMultiplierBps: 20000 })).toMatchObject({ coins: 500, multiplierBps: 25000 });
    a.snapshot.discountBps = 2000; a.snapshot.referralMultiplierBps = 30000;
    expect(await quoteMembershipShipping(tx, { ownerId: 9, at: new Date(at), eligibleMainShippingCents: 100000, ordinaryDiscountBps: 500 })).toMatchObject({ discountCents: 20000 });
    expect(await quoteMembershipReferral(tx, { ownerId: 9, at: new Date(at), unit: 'COIN_V1', baseCoins: 200, ordinaryMultiplierBps: 20000 })).toMatchObject({ coins: 600 });
  });
});

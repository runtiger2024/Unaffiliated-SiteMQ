import { randomInt } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { eq, SQL, sql } from 'drizzle-orm';
import { getTableConfig, PgDialect } from 'drizzle-orm/pg-core';
import * as s from '../drizzle/schema';

// All application helpers resolve only this fresh socket DB. No .env, URL or provider fallback.
const h = vi.hoisted(() => ({ db: null as any, forbidden: () => { throw Error('PRICING1210_UNCONFIGURED_IO_FORBIDDEN'); } }));
vi.mock('./db', () => new Proxy({
  getDb: async () => h.db ?? h.forbidden(),
  withTransaction: async (fn: any) => h.db ? h.db.transaction(fn) : h.forbidden(),
  getPackageById: async (id: number) => (await h.db.select().from(s.packages).where(eq(s.packages.id, id)))[0],
}, { get(t, key) { if (key in t) return Reflect.get(t, key); if (key === 'then') return undefined; return h.forbidden; } }));
vi.mock('./db/core', () => ({ getDb: async () => h.db ?? h.forbidden() }));
vi.mock('./_core/env', () => ({ ENV: {} }));
import { createBoxMeasurements, updateBoxMeasurement, deleteBoxMeasurement, setPackageBillingCategory, setPackageBillingCategoryInput, boxMeasurementUpdateInput } from './services/pkg-box-1130-measurements';
import { assertPackagePricingSelection, canEditBoxBillingCategory } from './services/pkg-pricing-1210-selection';
import { adminIntakeInput, createAdminIntake } from './services/pkg-intake-1203';
import { reviewClaimTx } from './services/claimQueue';
import { updatePackageAtWarehouse } from './services/warehouses';
import { isShippablePackageStatus } from '../shared/packageStatus';

const tools = '/home/ubuntu/reports/warehouse-fix-20261127-1452/tests/pg17-toolchain/installed';
const safeEnv = { HOME: '/home/ubuntu', PATH: '/usr/bin:/bin', LD_LIBRARY_PATH: `${tools}/lib`, LANG: 'C.UTF-8' };
const pg = (cmd: string, args: string[]) => execFileSync(`${tools}/bin/${cmd}`, args, { env: safeEnv, encoding: 'utf8' });
let pool: Pool | undefined, db: ReturnType<typeof drizzle>, root: string, socket: string, started = false;
const trace: string[] = [];
const tables = [s.users, s.warehouses, s.packages, s.packageBoxes, s.activityLogs, s.adminRoles, s.adminRoleAssignments,
  s.mallOrders, s.mallOrderItems, s.mallFulfillmentGroups, s.systemSettings, s.packageClaimSubmissionReceipts];
const quote = (v: string) => `'${v.replaceAll("'", "''")}'`;
const dialect = new PgDialect();
function ddl(table: any) {
  const c = getTableConfig(table);
  return `CREATE TABLE "${c.name}" (${c.columns.map(col => {
    const t = col.getSQLType(), type = (col as any).enum ? 'text' : t;
    let def = '';
    if (col.default !== undefined && t !== 'serial') {
      const value = col.default;
      if (value instanceof SQL) { const q = dialect.sqlToQuery(value); if (q.params.length) throw Error('DDL_DEFAULT_PARAMS_NOT_ALLOWED'); def = q.sql; }
      else if (typeof value === 'number' || typeof value === 'boolean') def = String(value);
      else def = quote(typeof value === 'string' ? value : JSON.stringify(value));
    }
    return `"${col.name}" ${type}${col.primary ? ' PRIMARY KEY' : ''}${col.notNull ? ' NOT NULL' : ''}${def ? ` DEFAULT ${def}` : ''}`;
  }).join(',')})`;
}
const actor = (id = 30) => ({ id, email: 'synthetic-pricing@invalid.test' });
const measurements = { length: 10, width: 20, height: 30, weight: 7 };
const rateConfig = { categories: { real_config_1210: { name: 'SYNTHETIC configured category', weightRate: 42, volumeRate: 200 } }, categoryOrder: ['real_config_1210'] };
async function fixture(tx: any, patch: any = {}) {
  await tx.insert(s.users).values([
    { id: 10, openId: 'SYNTHETIC-PRICING-OWNER', role: 'user', isActive: true },
    { id: 30, openId: 'SYNTHETIC-PRICING-ADMIN', role: 'admin', isActive: true },
    { id: 31, openId: 'SYNTHETIC-PRICING-SCAN', role: 'user', isActive: true, permissions: ['warehouse_scan', 'warehouse_scope:1'] },
    { id: 32, openId: 'SYNTHETIC-PRICING-PACKAGES', role: 'user', isActive: true, permissions: ['packages', 'warehouse_scope:1'] },
    { id: 33, openId: 'SYNTHETIC-PRICING-WRONG-SCOPE', role: 'user', isActive: true, permissions: ['packages', 'warehouse_scope:2'] },
    { id: 34, openId: 'SYNTHETIC-PRICING-FIND', role: 'user', isActive: true, permissions: ['warehouse_find', 'warehouse_scope:1'] },
  ]);
  await tx.insert(s.warehouses).values([
    { id: 1, code: 'SYNTHETIC1', name: 'Synthetic original warehouse', recipient: 'Synthetic', phone: '0', address: 'local only', isActive: true },
    { id: 2, code: 'SYNTHETIC2', name: 'Synthetic other warehouse', recipient: 'Synthetic', phone: '0', address: 'local only', isActive: true },
  ]);
  await tx.insert(s.systemSettings).values({ key: 'rates_config', value: JSON.stringify(rateConfig) });
  await tx.insert(s.packages).values({ id: 1491, trackingNumber: 'SYNTHETIC-PRICING-800234921880', productName: 'SYNTHETIC NOT PRODUCTION', userId: 10, warehouseId: 1,
    status: 'PENDING_REVIEW', claimReviewStatus: 'pending_review', claimInfoRevision: 4, billingCategory: null,
    warehouseImages: ['synthetic-before'], totalCalculatedFee: 123.5, claimProof: 'synthetic-proof',
    claimRequestedAt: new Date('2026-11-01Z'), claimInfoSubmittedAt: new Date('2026-11-02Z'), ...patch });
}
async function snapshot() {
  const out: any = {};
  for (const table of tables) { const c = getTableConfig(table), order = c.columns.find(col => col.primary) ?? c.columns[0]; out[c.name] = await h.db.select().from(table).orderBy(order); }
  return out;
}
async function unchanged(fn: () => Promise<any>, code?: string) {
  const before = await snapshot();
  if (code) await expect(fn()).rejects.toMatchObject({ code }); else await expect(fn()).rejects.toThrow();
  expect(await snapshot()).toEqual(before);
}
async function zeroCounts() {
  const result = await pool!.query('SELECT (SELECT count(*) FROM packages)::int AS packages, (SELECT count(*) FROM package_boxes)::int AS boxes, (SELECT count(*) FROM activity_logs)::int AS audits, (SELECT count(*) FROM package_claim_submission_receipts)::int AS receipts');
  expect(result.rows[0]).toEqual({ packages: 0, boxes: 0, audits: 0, receipts: 0 });
}
const rollback = new Error('PRICING1210_EXPECTED_OUTER_ROLLBACK');
async function localTest(fn: (tx: any) => Promise<void>, patch: any = {}) {
  try { await db.transaction(async tx => { h.db = tx; await fixture(tx, patch); await fn(tx); throw rollback; }); }
  catch (e) { if (e !== rollback) throw e; } finally { h.db = null; }
  await zeroCounts();
}
async function pkg(tx: any) { return (await tx.select().from(s.packages).where(eq(s.packages.id, 1491)))[0]; }
async function boxes(tx: any) { return tx.select().from(s.packageBoxes).where(eq(s.packageBoxes.packageId, 1491)).orderBy(s.packageBoxes.boxNumber); }
async function committedTest(fn: () => Promise<void>) {
  try { await db.transaction(tx => fixture(tx)); h.db = db; await fn(); }
  finally { h.db = null; await pool!.query(`TRUNCATE ${tables.map(t => `"${getTableConfig(t).name}"`).join(',')} RESTART IDENTITY CASCADE`); }
  await zeroCounts();
}
const setCategory = (billingCategory = 'real_config_1210', expectedRevision = 4, id = 30) => setPackageBillingCategory({ packageId: 1491, billingCategory, expectedRevision, warehouseId: 1 }, actor(id));

describe('pkg-pricing-1210 explicit category contracts', () => {
  it('accepts only bounded category keys and required revision; rejects status/fee extras', () => {
    expect(setPackageBillingCategoryInput.safeParse({ packageId: 1, billingCategory: 'real_config_1210', expectedRevision: 0 }).success).toBe(true);
    for (const patch of [{ status: 'RECEIVED' }, { totalCalculatedFee: 0 }, { expectedRevision: undefined }, { billingCategory: 'x'.repeat(33) }]) {
      expect(setPackageBillingCategoryInput.safeParse({ packageId: 1, billingCategory: 'general', expectedRevision: 0, ...patch }).success).toBe(false);
    }
    expect(boxMeasurementUpdateInput.parse({ id: 1, packageId: 1, expectedRevision: 4 }).expectedRevision).toBe(4);
  });
  it('full/packages accept configured custom type, scan-only cannot price, unknown config rejects', () => {
    expect(() => assertPackagePricingSelection({ full: false, permissions: ['packages'] }, rateConfig, 'real_config_1210')).not.toThrow();
    expect(() => assertPackagePricingSelection({ full: true, permissions: [] }, rateConfig, 'invented_1210')).toThrow(/計價類別不存在/);
    expect(() => assertPackagePricingSelection({ full: false, permissions: ['warehouse_scan'] }, rateConfig, 'real_config_1210')).toThrow(/計價權限/);
    expect(() => assertPackagePricingSelection({ full: false, permissions: ['warehouse_scan'] }, rateConfig, 'pending_review')).not.toThrow();
  });
});

describe.skipIf(process.env.PRICING1210_LOCAL_PG_QA !== '1')('pkg-pricing-1210 service / Drizzle / owned PostgreSQL 17.9', () => {
  beforeAll(async () => {
    root = mkdtempSync('/tmp/pkg-pricing1210-db-'); socket = mkdtempSync('/tmp/pp1210-');
    expect(pg('postgres', ['--version']).trim()).toBe('postgres (PostgreSQL) 17.9');
    const port = randomInt(20000, 60000);
    pg('initdb', ['-D', `${root}/data`, '-U', 'ubuntu', '-A', 'trust', '--no-locale', '--encoding=UTF8']);
    pg('pg_ctl', ['-D', `${root}/data`, '-l', `${root}/postgres.log`, '-o', `-k ${socket} -p ${port} -c listen_addresses=''`, '-w', 'start']); started = true;
    pool = new Pool({ host: socket, port, user: 'ubuntu', database: 'postgres', ssl: false, max: 4, options: '-c statement_timeout=10000 -c lock_timeout=3000', connectionTimeoutMillis: 3000 });
    expect((await pool.query('SHOW listen_addresses')).rows[0].listen_addresses).toBe('');
    expect((await pool.query("SELECT current_setting('server_version_num')::int AS version")).rows[0].version).toBe(170009);
    for (const table of tables) await pool.query(ddl(table));
    db = drizzle(pool, { logger: { logQuery(query) { trace.push(query); } } });
    console.log('PRICING1210_OWNED_PG179_SOCKET_ONLY_NO_PRODUCTION_NO_PROVIDERS');
  }, 30000);
  afterAll(async () => {
    h.db = null;
    try { await pool?.end(); } finally {
      if (started) { pg('pg_ctl', ['-D', `${root}/data`, '-m', 'fast', '-w', 'stop']); started = false; }
      if (socket) rmSync(socket, { recursive: true, force: true }); if (root) rmSync(root, { recursive: true, force: true });
      console.log('PRICING1210_PG179_STOPPED_CLEANED');
    }
  });
  it.each([30, 32])('admin/packages %s can create 45 configured boxes without lifecycle/fee changes', async id => localTest(async tx => {
    const before = await pkg(tx); trace.length = 0;
    const result = await createBoxMeasurements({ packageId: 1491, quantity: 45, expectedRevision: 4, type: 'real_config_1210', ...measurements,
      warehouseImages: ['synthetic-before', 'synthetic-after', 'synthetic-after'] }, actor(id));
    expect(result.count).toBe(45); expect(new Set(result.ids).size).toBe(45);
    const rows = await boxes(tx), current = await pkg(tx);
    expect(rows.every((b: any) => b.type === 'real_config_1210' && b.weight === 7 && Math.abs(b.cbm - 0.006) < 0.000001)).toBe(true);
    expect(current).toMatchObject({ ...before, claimInfoRevision: 5, updatedAt: expect.any(Date), arrivedBoxesJson: expect.any(Array), warehouseImages: ['synthetic-before', 'synthetic-after'] });
    expect(current.arrivedBoxesJson.map((b: any) => b.type)).toEqual(Array(45).fill('real_config_1210'));
    expect(isShippablePackageStatus(current)).toBe(false);
    expect((await tx.select().from(s.activityLogs))).toHaveLength(1);
    const packageLock = trace.findIndex(q => q.includes('from "packages"') && q.includes('for update'));
    expect(trace.findIndex(q => q.includes('from "system_settings"') && q.includes('for share'))).toBeGreaterThan(packageLock);
  }));
  it('scan omitted/pending type remains pending and explicit configured/unknown type fails rather than disappearing', async () => localTest(async tx => {
    await createBoxMeasurements({ packageId: 1491, quantity: 2 }, actor(31));
    await createBoxMeasurements({ packageId: 1491, type: 'pending_review' }, actor(31));
    expect((await boxes(tx)).map((b: any) => b.type)).toEqual(Array(3).fill('pending_review'));
    for (const type of ['general', 'real_config_1210', 'invented_1210']) await unchanged(() => createBoxMeasurements({ packageId: 1491, type, warehouseImages: ['not-retained'] }, actor(31)), 'FORBIDDEN');
    await unchanged(() => setCategory('pending_review', 6, 31), 'FORBIDDEN');
  }));
  it('unknown category rejects all create/update/set writes and revoked configuration is reread', async () => localTest(async tx => {
    await unchanged(() => createBoxMeasurements({ packageId: 1491, type: 'invented_1210' }, actor()), 'BAD_REQUEST');
    const result = await createBoxMeasurements({ packageId: 1491, type: 'general' }, actor());
    await unchanged(() => updateBoxMeasurement({ packageId: 1491, id: result.id, type: 'invented_1210' }, actor()), 'BAD_REQUEST');
    await unchanged(() => setCategory('invented_1210', 5), 'BAD_REQUEST');
    await tx.update(s.systemSettings).set({ value: JSON.stringify({ categories: {} }) }).where(eq(s.systemSettings.key, 'rates_config'));
    await unchanged(() => setCategory('real_config_1210', 5), 'BAD_REQUEST');
  }));
  it('single-box change and scan evidence-only update/delete preserve all other category selections', async () => localTest(async tx => {
    const result = await createBoxMeasurements({ packageId: 1491, quantity: 3, type: 'real_config_1210' }, actor());
    const before = await boxes(tx);
    await updateBoxMeasurement({ packageId: 1491, id: result.ids[1], type: 'special_a', expectedRevision: 5 }, actor());
    let rows = await boxes(tx); expect(rows[1].type).toBe('special_a'); expect(rows[0]).toEqual(before[0]); expect(rows[2]).toEqual(before[2]);
    await updateBoxMeasurement({ packageId: 1491, id: result.id, weight: 9, expectedRevision: 6 }, actor(31));
    rows = await boxes(tx); expect(rows[0]).toMatchObject({ type: 'real_config_1210', weight: 9 }); expect(rows[1].type).toBe('special_a');
    await unchanged(() => updateBoxMeasurement({ packageId: 1491, id: result.id, type: 'pending_review' }, actor(31)), 'FORBIDDEN');
    await unchanged(() => updateBoxMeasurement({ packageId: 1491, id: result.id, type: 'real_config_1210' }, actor(31)), 'FORBIDDEN');
    await deleteBoxMeasurement({ packageId: 1491, id: result.ids[2] }, actor(31));
    expect((await boxes(tx)).map((b: any) => b.type)).toEqual(['real_config_1210', 'special_a']);
    expect((await pkg(tx)).claimInfoRevision).toBe(8);
  }));
  it.each([['PENDING_INFO', 'pending_info'], ['PENDING_INFO', 'rejected'], ['PENDING_REVIEW', 'pending_review'], ['RECEIVED', 'approved'], ['ARRIVED', null]])('atomic set %s/%s preserves review/owner/fees/evidence and advances CAS', async (status, claimReviewStatus) => localTest(async tx => {
    await tx.insert(s.packageBoxes).values([{ packageId: 1491, boxNumber: 1, type: 'pending_review', ...measurements }, { packageId: 1491, boxNumber: 2, type: 'special_a', weight: 4 }]);
    const before = await pkg(tx); const beforeBoxes = await boxes(tx);
    expect(await setCategory()).toMatchObject({ packageId: 1491, billingCategory: 'real_config_1210', claimInfoRevision: 5 });
    const current = await pkg(tx), rows = await boxes(tx);
    expect(current).toMatchObject({ ...before, billingCategory: 'real_config_1210', claimInfoRevision: 5, arrivedBoxesJson: expect.any(Array), updatedAt: expect.any(Date) });
    rows.forEach((b: any, i: number) => expect(b).toMatchObject({ ...beforeBoxes[i], type: 'real_config_1210', updatedAt: expect.any(Date) }));
    expect(current.arrivedBoxesJson.map((b: any) => b.type)).toEqual(['real_config_1210', 'real_config_1210']);
    if (status.startsWith('PENDING')) { expect(isShippablePackageStatus(current)).toBe(false); await unchanged(() => updatePackageAtWarehouse(1491, 1, { status: 'RECEIVED' }), 'PRECONDITION_FAILED'); }
    await unchanged(() => setCategory('general', 4), 'CONFLICT');
    const logs = await tx.select().from(s.activityLogs); expect(logs).toHaveLength(1); expect(JSON.parse(logs[0].details)).toMatchObject({ pricingSelectionOnly: true, fromStatus: status, toStatus: status, previousRevision: 4, revision: 5 });
  }, { status, claimReviewStatus }));
  it('category-only no-box package records category/snapshot and pending sentinel remains unpriced', async () => localTest(async tx => {
    await setCategory(); expect((await pkg(tx)).arrivedBoxesJson).toEqual([]);
    await setCategory('pending_review', 5); expect((await pkg(tx)).billingCategory).toBe('pending_review'); expect(isShippablePackageStatus(await pkg(tx))).toBe(false);
  }));
  it('scan omission on received package never inherits billable type; full actor may inherit validated category', async () => localTest(async tx => {
    await createBoxMeasurements({ packageId: 1491 }, actor(31)); await createBoxMeasurements({ packageId: 1491 }, actor());
    expect((await boxes(tx)).map((b: any) => b.type)).toEqual(['pending_review', 'real_config_1210']);
  }, { status: 'RECEIVED', claimReviewStatus: 'approved', billingCategory: 'real_config_1210' }));
  it.each([10, 33, 34])('member/wrong scope/find-only actor %s cannot select without any writes', async id => localTest(async () => {
    await unchanged(() => setCategory('real_config_1210', 4, id), 'FORBIDDEN');
    await unchanged(() => createBoxMeasurements({ packageId: 1491, type: 'real_config_1210' }, actor(id)), 'FORBIDDEN');
  }));
  it('summary permission reflects persistent active full/packages + actual warehouse scope', async () => localTest(async tx => {
    expect(await canEditBoxBillingCategory(30, 1)).toBe(true); expect(await canEditBoxBillingCategory(32, 1)).toBe(true);
    for (const id of [10, 31, 33, 34]) expect(await canEditBoxBillingCategory(id, 1)).toBe(false);
    await tx.update(s.users).set({ isActive: false }).where(eq(s.users.id, 30)); expect(await canEditBoxBillingCategory(30, 1)).toBe(false);
    await unchanged(() => setCategory(), 'FORBIDDEN');
    await tx.update(s.users).set({ isActive: true, role: 'user', permissions: [] }).where(eq(s.users.id, 30)); await unchanged(() => setCategory(), 'FORBIDDEN');
  }));
  it.each([{ shipmentId: 888 }, { status: 'SHIPPED' }, { status: 'UNCLAIMED', userId: 0 }, { warehouseId: null }, { claimInfoRevision: 2147483647 }, { sourceOrderId: 123, sourceOrderItemId: null }])('shipment/source/status/warehouse/revision guard %# stays fail closed', async patch => localTest(async () => {
    await unchanged(() => setCategory());
  }, patch));
  it('inactive warehouse, wrong requested warehouse, stale update and foreign box fail without writes', async () => localTest(async tx => {
    await unchanged(() => setPackageBillingCategory({ packageId: 1491, billingCategory: 'general', expectedRevision: 4, warehouseId: 2 }, actor()), 'BAD_REQUEST');
    const result = await createBoxMeasurements({ packageId: 1491 }, actor());
    await unchanged(() => updateBoxMeasurement({ packageId: 1491, id: result.id, type: 'general', expectedRevision: 4 }, actor()), 'CONFLICT');
    await tx.insert(s.packages).values({ id: 1492, trackingNumber: 'SYNTHETIC-OTHER', productName: 'other', userId: 10, warehouseId: 1 });
    const [foreign] = await tx.insert(s.packageBoxes).values({ packageId: 1492, boxNumber: 1 }).returning();
    await unchanged(() => updateBoxMeasurement({ packageId: 1491, id: foreign.id, type: 'general' }, actor()), 'CONFLICT');
    await tx.update(s.warehouses).set({ isActive: false }).where(eq(s.warehouses.id, 1)); await unchanged(() => setCategory('general', 5), 'BAD_REQUEST');
  }));
  it('200 boxes preserve distinct ids/photos; 201st fails wholly', async () => localTest(async tx => {
    const result = await createBoxMeasurements({ packageId: 1491, quantity: 200, expectedRevision: 4, type: 'real_config_1210', warehouseImages: ['synthetic-new'] }, actor());
    expect(result.count).toBe(200); expect(new Set(result.ids).size).toBe(200);
    await unchanged(() => createBoxMeasurements({ packageId: 1491, type: 'general', expectedRevision: 5, warehouseImages: ['overflow'] }, actor()), 'BAD_REQUEST');
    expect((await pkg(tx)).warehouseImages).toEqual(['synthetic-before', 'synthetic-new']);
  }));
  it('two same-revision category changes serialize into one success and one conflict', async () => committedTest(async () => {
    const results = await Promise.allSettled([setCategory(), setCategory('special_a')]);
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1); expect((results.find(r => r.status === 'rejected') as PromiseRejectedResult).reason.code).toBe('CONFLICT');
    expect((await pkg(db)).claimInfoRevision).toBe(5); expect((await db.select().from(s.activityLogs))).toHaveLength(1);
  }));
  it('selection invalidates old review CAS but never approves the pending review', async () => localTest(async tx => {
    await setCategory();
    await unchanged(() => tx.transaction(inner => reviewClaimTx(inner, 30, { packageId: 1491, action: 'approve', billingCategory: 'general', expectedRevision: 4, requestId: 'synthetic-1210-stale-review' })), 'CONFLICT');
    expect((await pkg(tx)).status).toBe('PENDING_REVIEW'); expect((await pkg(tx)).claimReviewStatus).toBe('pending_review');
  }));
  it('valid mall category edit locks original source parents before warehouse/package and preserves purchase snapshots', async () => localTest(async tx => {
    await tx.insert(s.mallOrders).values({ id: 71, orderNo: 'SYNTHETIC-PRICING-MALL', userId: 10, idempotencyKey: 'synthetic-pricing-key', requestHash: 'a'.repeat(64), status: 'OPEN', paymentStatus: 'APPROVED', amount: '10', invoiceSnapshot: {} });
    await tx.insert(s.mallFulfillmentGroups).values({ id: 72, orderId: 71, deliveryMode: 'WAREHOUSE', warehouseId: 1, saleMode: 'IN_STOCK', warehouseSnapshot: { id: 1 }, status: 'FULFILLED', extraChargeStatus: 'NOT_REQUIRED' });
    await tx.insert(s.mallOrderItems).values({ id: 73, orderId: 71, groupId: 72, productId: 1, skuId: 1, quantity: 1, deliveryMode: 'WAREHOUSE', warehouseId: 1, saleMode: 'IN_STOCK', unitPrice: '10', lineTotal: '10',
      snapshot: { warehouse: { id: 1 }, productName: 'SYNTHETIC NOT PRODUCTION', skuCode: 'SYNTHETICSKU' }, fulfilledAt: new Date('2026-11-01Z'), packageId: 1491, trackingNumber: 'SYNTHETIC-PRICING-800234921880' });
    const before = { order: await tx.select().from(s.mallOrders), group: await tx.select().from(s.mallFulfillmentGroups), item: await tx.select().from(s.mallOrderItems) };
    trace.length = 0; await setCategory();
    const index = (fragment: string) => trace.findIndex(q => q.includes(fragment) && q.includes('for update'));
    expect(index('from "mall_orders"')).toBeGreaterThanOrEqual(0);
    expect(index('from "mall_fulfillment_groups"')).toBeGreaterThan(index('from "mall_orders"'));
    expect(index('from "mall_order_items"')).toBeGreaterThan(index('from "mall_fulfillment_groups"'));
    expect(index('from "warehouses"')).toBeGreaterThan(index('from "mall_order_items"'));
    expect(index('from "packages"')).toBeGreaterThan(index('from "warehouses"'));
    expect({ order: await tx.select().from(s.mallOrders), group: await tx.select().from(s.mallFulfillmentGroups), item: await tx.select().from(s.mallOrderItems) }).toEqual(before);
    await tx.update(s.mallOrders).set({ userId: 999 }).where(eq(s.mallOrders.id, 71)); await unchanged(() => setCategory('general', 5), 'CONFLICT');
  }, { status: 'RECEIVED', claimReviewStatus: 'approved', sourceOrderId: 71, sourceOrderItemId: 73, modelNumber: 'SYNTHETICSKU' }));
  it('late same-TX audit failure rolls category/boxes/snapshot/revision/photos back', async () => localTest(async tx => {
    await tx.insert(s.packageBoxes).values({ packageId: 1491, boxNumber: 1, type: 'pending_review' });
    await tx.execute(sql.raw(`CREATE FUNCTION pricing1210_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'SYNTHETIC_AUDIT_FAILURE'; END $$; CREATE TRIGGER pricing1210_fail BEFORE INSERT ON activity_logs FOR EACH ROW EXECUTE FUNCTION pricing1210_fail()`));
    await unchanged(() => setCategory());
    await unchanged(() => createBoxMeasurements({ packageId: 1491, quantity: 45, type: 'real_config_1210', warehouseImages: ['not-retained'] }, actor()));
  }));
  it('admin new intake persists top-level configured choice to package and default boxes; invalid choice rejects entirely', async () => localTest(async tx => {
    const input = adminIntakeInput.parse({ userId: 10, warehouseId: 1, trackingNumber: 'SYNTHETIC-NEW-1210', productName: 'synthetic new', billingCategory: 'real_config_1210', boxes: [{}, { type: 'special_a', weight: 3 }], status: 'PENDING_REVIEW' });
    const result = await createAdminIntake(input, actor());
    const [created] = await tx.select().from(s.packages).where(eq(s.packages.id, result.id));
    expect(created).toMatchObject({ billingCategory: 'real_config_1210', status: 'PENDING_REVIEW', claimReviewStatus: null, totalCalculatedFee: null });
    expect(created.arrivedBoxesJson.map((b: any) => b.type)).toEqual(['real_config_1210', 'special_a']); expect(isShippablePackageStatus(created)).toBe(false);
    await unchanged(() => createAdminIntake({ ...input, trackingNumber: 'SYNTHETIC-INVALID-1210', billingCategory: 'invented_1210' }, actor()), 'BAD_REQUEST');
    await unchanged(() => createAdminIntake({ ...input, trackingNumber: 'SYNTHETIC-SCAN-1210' }, actor(31)), 'FORBIDDEN');
  }));
  it('new intake with omitted category is unpriced while per-box configured selection persists', async () => localTest(async tx => {
    const input = adminIntakeInput.parse({ userId: 10, warehouseId: 1, trackingNumber: 'SYNTHETIC-DEFAULT-1210', productName: 'synthetic default', boxes: [{}, { type: 'real_config_1210' }] });
    const result = await createAdminIntake(input, actor());
    const [created] = await tx.select().from(s.packages).where(eq(s.packages.id, result.id));
    expect(created.billingCategory).toBeNull(); expect(created.arrivedBoxesJson.map((b: any) => b.type)).toEqual(['pending_review', 'real_config_1210']); expect(isShippablePackageStatus(created)).toBe(false);
    await unchanged(() => createAdminIntake({ ...input, trackingNumber: 'SYNTHETIC-INVALID-BOX-1210', boxes: [{ type: 'invented_1210' }] }, actor()), 'BAD_REQUEST');
  }));
  it('matched intake preserves owner/source evidence and selected category without fees or claim approval', async () => localTest(async tx => {
    const before = await pkg(tx);
    const input = adminIntakeInput.parse({ userId: 10, warehouseId: 1, trackingNumber: before.trackingNumber, productName: 'ignored name', matchForecastedId: 1491, billingCategory: 'real_config_1210', boxes: [{ weight: 3 }], warehouseImages: ['synthetic-after'] });
    const result = await createAdminIntake(input, actor(32)); expect(result).toEqual({ id: 1491, isMatchedForecast: true });
    expect(await pkg(tx)).toMatchObject({ ...before, billingCategory: 'real_config_1210', status: 'RECEIVED', arrivedBoxesJson: expect.any(Array), updatedAt: expect.any(Date), warehouseImages: ['synthetic-before', 'synthetic-after'] });
    expect((await boxes(tx))[0].type).toBe('real_config_1210');
  }, { status: 'PENDING', claimReviewStatus: null }));
});

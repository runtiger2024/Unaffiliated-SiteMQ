import { randomInt } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, copyFileSync, rmSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { eq, SQL, sql } from 'drizzle-orm';
import { getTableConfig, PgDialect } from 'drizzle-orm/pg-core';
import * as s from '../drizzle/schema';
const h = vi.hoisted(() => ({ db: null as any, forbidden: () => { throw Error('UNCONFIGURED_OR_PROVIDER_IO_FORBIDDEN'); } }));
vi.mock('./db', () => new Proxy({
  getDb: async () => h.db ?? h.forbidden(),
  withTransaction: async (fn: any) => h.db ? h.db.transaction(fn) : h.forbidden(),
  getPackageById: async (id: number) => (await h.db.select().from(s.packages).where(eq(s.packages.id, id)))[0],
  listPackageBoxes: async (id: number) => h.db.select().from(s.packageBoxes).where(eq(s.packageBoxes.packageId, id)),
  getPackageBoxesSummary: h.forbidden, getUserAdminRoles: async () => [],
}, { get(t, key) { if (key in t) return Reflect.get(t, key); if (key === 'then') return undefined; return h.forbidden; } }));
vi.mock('./_core/env', () => ({ ENV: {} }));
import { packageBoxesRouter } from './routers/packageBoxes';
import { router } from './_core/trpc';
import { updatePackageAtWarehouse } from './services/warehouses';
import { reviewClaimTx } from './services/claimQueue';
import { assertBoxMeasurementsEditable, boxMeasurementCbm, boxMeasurementUpdateInput } from './services/pkg-box-1130-measurements';
const routes = router({ packageBoxes: packageBoxesRouter });
const base = '/home/ubuntu/reports/pkg-fix-20261130/tests/box-fix-01';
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
const ctx = (id = 30, role = 'admin') => ({ user: { id, role, email: 'synthetic@invalid.test' }, req: { headers: {} }, res: {} } as any);
const caller = (id = 30, role = 'admin') => routes.createCaller(ctx(id, role)).packageBoxes;
async function fixture(tx: any, patch: any = {}) {
  await tx.insert(s.users).values([
    { id: 10, openId: 'SYNTHETIC-BOX-OWNER', role: 'user', isActive: true },
    { id: 30, openId: 'SYNTHETIC-BOX-ADMIN', role: 'admin', isActive: true },
    { id: 31, openId: 'SYNTHETIC-BOX-SCAN', role: 'user', isActive: true, permissions: ['warehouse_scan', 'warehouse_scope:1'] },
    { id: 32, openId: 'SYNTHETIC-BOX-PACKAGES', role: 'user', isActive: true, permissions: ['packages', 'warehouse_scope:1'] },
    { id: 33, openId: 'SYNTHETIC-BOX-WRONG-SCOPE', role: 'user', isActive: true, permissions: ['packages', 'warehouse_scope:2'] },
    { id: 34, openId: 'SYNTHETIC-BOX-FIND', role: 'user', isActive: true, permissions: ['warehouse_find', 'warehouse_scope:1'] },
  ]);
  await tx.insert(s.warehouses).values([{ id: 1, code: 'SYNTHETIC1', name: 'Synthetic original warehouse', recipient: 'Synthetic', phone: '0', address: 'local only', isActive: true },
    { id: 2, code: 'SYNTHETIC2', name: 'Synthetic other warehouse', recipient: 'Synthetic', phone: '0', address: 'local only', isActive: true }]);
  await tx.insert(s.packages).values([{ id: 1491, trackingNumber: 'SYNTHETIC-800234921880', productName: 'SYNTHETIC NOT PRODUCTION', userId: 10, warehouseId: 1,
    status: 'PENDING_REVIEW', claimReviewStatus: 'pending_review', claimInfoRevision: 4, billingCategory: null,
    warehouseImages: ['synthetic-before'], totalCalculatedFee: 123.5, claimProof: 'synthetic-proof', claimRequestedAt: new Date('2026-11-01Z'),
    claimInfoSubmittedAt: new Date('2026-11-02Z'), ...patch },
    { id: 1492, trackingNumber: 'SYNTHETIC-OTHER', productName: 'SYNTHETIC OTHER', userId: 10, warehouseId: 1, status: 'RECEIVED', billingCategory: 'special_a' }]);
}
async function snapshot() { const out: any = {}; for (const table of tables) out[getTableConfig(table).name] = await h.db.select().from(table); return out; }
async function unchanged(fn: () => Promise<any>, code?: string) { const before = await snapshot(); if (code) await expect(fn()).rejects.toMatchObject({ code }); else await expect(fn()).rejects.toThrow(); expect(await snapshot()).toEqual(before); }
const rollback = new Error('BOX_EXPECTED_OUTER_ROLLBACK');
async function localTest(fn: (tx: any) => Promise<void>, patch: any = {}) {
  try { await db.transaction(async tx => { h.db = tx; await fixture(tx, patch); await fn(tx); throw rollback; }); }
  catch (e) { if (e !== rollback) throw e; }
  finally { h.db = null; }
  expect((await pool!.query('SELECT count(*)::int AS n FROM packages')).rows[0].n).toBe(0);
  expect((await pool!.query('SELECT count(*)::int AS n FROM activity_logs')).rows[0].n).toBe(0);
}
async function pkg(tx: any) { return (await tx.select().from(s.packages).where(eq(s.packages.id, 1491)))[0]; }

describe('pkg-box-1130 pure evidence schemas', () => {
  it('permits claimed pending evidence but not unclaimed or terminal and complete positive dimensions only', () => {
    assertBoxMeasurementsEditable({ userId: 10, status: 'PENDING_REVIEW', claimReviewStatus: 'pending_review', shipmentId: null });
    expect(() => assertBoxMeasurementsEditable({ userId: 0, status: 'UNCLAIMED', claimReviewStatus: null, shipmentId: null })).toThrow();
    expect(boxMeasurementCbm({})).toBeNull(); expect(boxMeasurementCbm({ length: null, width: null, height: null })).toBeNull();
    expect(boxMeasurementCbm({ length: 10, width: 20, height: 30 })).toBe(0.006);
    expect(() => boxMeasurementCbm({ length: 1 })).toThrow();
    expect(() => boxMeasurementCbm({ length: 1, width: 0, height: 1 })).toThrow();
    expect(() => boxMeasurementCbm({ length: 1e200, width: 1e200, height: 1e200 })).toThrow();
    expect(boxMeasurementUpdateInput.parse({ id: 1, packageId: 1, weight: null }).weight).toBeNull();
  });
});
describe.skipIf(process.env.BOX1130_LOCAL_PG_QA !== '1')('pkg-box-1130 actual tRPC / Drizzle / isolated PostgreSQL 17', () => {
  beforeAll(async () => {
    if (process.env.DATABASE_URL) throw Error('GENERIC_DATABASE_URL_FORBIDDEN');
    mkdirSync(base, { recursive: true }); root = mkdtempSync(`${base}/pg17-owned-`); socket = mkdtempSync('/tmp/pkgbox1130-');
    const version = pg('postgres', ['--version']).trim(); expect(version).toMatch(/^postgres \(PostgreSQL\) 17\./);
    const port = randomInt(20000, 60000);
    pg('initdb', ['-D', `${root}/data`, '-U', 'ubuntu', '-A', 'trust', '--no-locale', '--encoding=UTF8']);
    pg('pg_ctl', ['-D', `${root}/data`, '-l', `${root}/postgres.log`, '-o', `-k ${socket} -p ${port} -c listen_addresses=''`, '-w', 'start']); started = true;
    pool = new Pool({ host: socket, port, user: 'ubuntu', database: 'postgres', ssl: false, max: 4, options: '-c statement_timeout=10000 -c lock_timeout=3000', connectionTimeoutMillis: 3000 });
    expect((await pool.query('SHOW listen_addresses')).rows[0].listen_addresses).toBe('');
    expect((await pool.query("SELECT current_setting('server_version_num')::int AS version")).rows[0].version).toBeGreaterThanOrEqual(170000);
    for (const table of tables) await pool.query(ddl(table)); db = drizzle(pool, { logger: { logQuery(query) { trace.push(query); } } });
    console.log('BOX1130_OWNED_PG17', JSON.stringify({ version, socket, port, listenAddresses: '', productionAccess: false, realProviderCalls: 0 }));
  }, 30000);
  afterAll(async () => {
    h.db = null;
    try { await pool?.end(); } finally {
      if (started) { pg('pg_ctl', ['-D', `${root}/data`, '-m', 'fast', '-w', 'stop']); started = false; copyFileSync(`${root}/postgres.log`, `${base}/postgres-last.log`); }
      if (socket) rmSync(socket, { recursive: true, force: true }); if (root) rmSync(root, { recursive: true, force: true });
      console.log('BOX1130_PG17_STOPPED_CLEANED');
    }
  });
  it.each([['PENDING_REVIEW', 'pending_review'], ['PENDING_INFO', 'pending_info'], ['PENDING_INFO', 'rejected']])('CRUD %s preserves lifecycle/fees/ownership, pending-only types, same-TX audit + review CAS invalidation', async (status, claimReviewStatus) => localTest(async tx => {
    const before = await pkg(tx);
    const { id } = await caller().create({ packageId: 1491, length: 10, width: 20, height: 30, weight: 7, type: 'general', warehouseImages: ['synthetic-after'] });
    let current = await pkg(tx); expect(current).toMatchObject({ ...before, arrivedBoxesJson: expect.any(Array), updatedAt: expect.any(Date), claimInfoRevision: 5, warehouseImages: ['synthetic-before', 'synthetic-after'] });
    expect(current.updatedAt.getTime()).toBeGreaterThan(before.updatedAt.getTime());
    expect(current.arrivedBoxesJson).toEqual([{ boxNumber: 1, length: 10, width: 20, height: 30, weight: 7, cbm: expect.closeTo(0.006, 6), type: 'pending_review' }]);
    await caller().update({ id, packageId: 1491, length: 20, width: 20, height: 30, weight: 8, type: 'special_a' });
    current = await pkg(tx); expect(current.claimInfoRevision).toBe(6); expect(current.arrivedBoxesJson[0]).toMatchObject({ type: 'pending_review', weight: 8, cbm: expect.closeTo(0.012, 6) });
    await unchanged(() => tx.transaction(inner => reviewClaimTx(inner, 30, { packageId: 1491, action: 'approve', billingCategory: 'general', requestId: 'box1130-stale-review-0001', expectedRevision: 4 })), 'CONFLICT');
    await caller().update({ id, packageId: 1491, length: null, width: null, height: null, weight: null });
    expect((await pkg(tx)).arrivedBoxesJson[0]).toMatchObject({ length: null, width: null, height: null, cbm: null, weight: null });
    await caller().delete({ id, packageId: 1491 }); current = await pkg(tx); expect(current.claimInfoRevision).toBe(8); expect(current.arrivedBoxesJson).toEqual([]);
    const logs = await tx.select().from(s.activityLogs); expect(logs.map((x: any) => x.action)).toEqual(['CREATE_PACKAGE_BOX', 'UPDATE_PACKAGE_BOX', 'UPDATE_PACKAGE_BOX', 'DELETE_PACKAGE_BOX']);
    expect(logs.every((x: any) => JSON.parse(x.details).evidenceOnly && JSON.parse(x.details).fromStatus === status && JSON.parse(x.details).toStatus === status)).toBe(true);
    expect(current).toMatchObject({ status, claimReviewStatus, userId: before.userId, billingCategory: null, totalCalculatedFee: 123.5, shipmentId: null,
      claimProof: before.claimProof, claimRequestedAt: before.claimRequestedAt, claimInfoSubmittedAt: before.claimInfoSubmittedAt, claimInfoReviewedAt: null, claimReviewedBy: null });
  }, { status, claimReviewStatus }));
  it.each([31, 32])('allows persistent full or packages/scan plus original warehouse scope actor %s', async id => localTest(async () => {
    expect(await caller(id, 'user').create({ packageId: 1491 })).toHaveProperty('id');
  }));
  it.each([10, 33, 34])('denies member/wrong warehouse/find-only actor %s without writes', async id => localTest(async () => {
    await unchanged(() => caller(id, 'user').create({ packageId: 1491 }), 'FORBIDDEN');
  }));
  it('does not trust stale request admin role for inactive/revoked persistent actors', async () => localTest(async tx => {
    await tx.update(s.users).set({ isActive: false }).where(eq(s.users.id, 30));
    await unchanged(() => caller().create({ packageId: 1491 }), 'FORBIDDEN');
    await tx.update(s.users).set({ isActive: true, role: 'user', permissions: [] }).where(eq(s.users.id, 30));
    await unchanged(() => caller().create({ packageId: 1491 }), 'FORBIDDEN');
  }));
  it.each(['UNCLAIMED', 'IN_SHIPMENT', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'LOST', 'BOGUS'])('terminal/unclaimed %s stays immutable', async status => localTest(async () => {
    await unchanged(() => caller().create({ packageId: 1491 }));
  }, { status }));
  it.each([{ shipmentId: 888 }, { warehouseId: null }, { claimInfoRevision: 2147483647 }, { sourceOrderId: 123, sourceOrderItemId: null }, { sourceOrderId: 123, sourceOrderItemId: 456 }])('shipment/legacy/overflow/broken source guard %# stays fail closed', async patch => localTest(async () => {
    await unchanged(() => caller().create({ packageId: 1491 }));
  }, patch));
  it('active warehouse guard remains fail closed', async () => localTest(async tx => {
    await tx.update(s.warehouses).set({ isActive: false }).where(eq(s.warehouses.id, 1));
    await unchanged(() => caller().create({ packageId: 1491 }), 'BAD_REQUEST');
  }));
  it('cross-package box id mismatch rejects update/delete without touching either package', async () => localTest(async tx => {
    const [other] = await tx.insert(s.packageBoxes).values({ packageId: 1492, boxNumber: 1, type: 'special_a', weight: 4 }).returning();
    await unchanged(() => caller().update({ id: other.id, packageId: 1491, weight: 9 }), 'CONFLICT');
    await unchanged(() => caller().delete({ id: other.id, packageId: 1491 }), 'CONFLICT');
  }));
  it('rejects duplicate/over 200 boxes and incomplete/invalid dimensions with transaction rollback', async () => localTest(async tx => {
    const { id } = await caller().create({ packageId: 1491, boxNumber: 1 });
    await unchanged(() => caller().create({ packageId: 1491, boxNumber: 1 }), 'BAD_REQUEST');
    await unchanged(() => caller().create({ packageId: 1491, length: 10 }), 'BAD_REQUEST');
    await unchanged(() => caller().create({ packageId: 1491, length: 10, width: 0, height: 1 }), 'BAD_REQUEST');
    await unchanged(() => caller().update({ id, packageId: 1491, width: 10 }), 'BAD_REQUEST');
    await tx.insert(s.packageBoxes).values(Array.from({ length: 199 }, (_, i) => ({ packageId: 1491, boxNumber: i + 2, type: 'pending_review' })));
    await unchanged(() => caller().create({ packageId: 1491, boxNumber: 201 }), 'BAD_REQUEST');
  }));
  it('default numbering survives gaps and received category/defaults remain non-pending', async () => localTest(async tx => {
    const { id } = await caller().create({ packageId: 1491, boxNumber: 2 });
    await caller().create({ packageId: 1491, boxNumber: 5 }); await caller().delete({ id, packageId: 1491 });
    await caller().create({ packageId: 1491 }); expect((await pkg(tx)).arrivedBoxesJson.map((b: any) => b.boxNumber)).toEqual([5, 6]);
    const r = await caller().create({ packageId: 1492 }); const [box] = await tx.select().from(s.packageBoxes).where(eq(s.packageBoxes.id, r.id)); expect(box.type).toBe('special_a');
  }));
  it('pending status overrides a legacy general billing category without mutating the package fee/category', async () => localTest(async tx => {
    await tx.insert(s.packageBoxes).values({ packageId: 1491, boxNumber: 7, type: 'general' });
    await caller().create({ packageId: 1491, type: 'special_a' });
    expect((await pkg(tx)).billingCategory).toBe('general');
    expect((await pkg(tx)).arrivedBoxesJson.map((b: any) => b.type)).toEqual(['pending_review', 'pending_review']);
    expect((await pkg(tx)).totalCalculatedFee).toBe(123.5);
  }, { billingCategory: 'general' }));
  it('valid mall source locks order/group/item before warehouse/package, remains unchanged, and changed owner/reverse linkage fails closed', async () => localTest(async tx => {
    await tx.insert(s.mallOrders).values({ id: 71, orderNo: 'SYNTHETIC-MALL-BOX', userId: 10, idempotencyKey: 'local-box-key', requestHash: 'a'.repeat(64), status: 'OPEN', paymentStatus: 'APPROVED', amount: '10', invoiceSnapshot: {} });
    await tx.insert(s.mallFulfillmentGroups).values({ id: 72, orderId: 71, deliveryMode: 'WAREHOUSE', warehouseId: 1, saleMode: 'IN_STOCK', warehouseSnapshot: { id: 1 }, status: 'FULFILLED', extraChargeStatus: 'NOT_REQUIRED' });
    await tx.insert(s.mallOrderItems).values({ id: 73, orderId: 71, groupId: 72, productId: 1, skuId: 1, quantity: 1, deliveryMode: 'WAREHOUSE', warehouseId: 1, saleMode: 'IN_STOCK', unitPrice: '10', lineTotal: '10',
      snapshot: { warehouse: { id: 1 }, productName: 'SYNTHETIC NOT PRODUCTION', skuCode: 'SYNTHETICSKU' }, fulfilledAt: new Date('2026-11-01Z'), packageId: 1491, trackingNumber: 'SYNTHETIC-800234921880' });
    const before = { order: await tx.select().from(s.mallOrders), group: await tx.select().from(s.mallFulfillmentGroups), item: await tx.select().from(s.mallOrderItems) };
    trace.length = 0;
    await caller().create({ packageId: 1491 });
    const index = (fragment: string) => trace.findIndex(q => q.includes(fragment) && q.includes('for update'));
    expect(index('from "mall_orders"')).toBeGreaterThanOrEqual(0);
    expect(index('from "mall_fulfillment_groups"')).toBeGreaterThan(index('from "mall_orders"'));
    expect(index('from "mall_order_items"')).toBeGreaterThan(index('from "mall_fulfillment_groups"'));
    expect(index('from "warehouses"')).toBeGreaterThan(index('from "mall_order_items"'));
    expect(index('from "packages"')).toBeGreaterThan(index('from "warehouses"'));
    expect({ order: await tx.select().from(s.mallOrders), group: await tx.select().from(s.mallFulfillmentGroups), item: await tx.select().from(s.mallOrderItems) }).toEqual(before);
    await tx.update(s.mallOrders).set({ userId: 99 }).where(eq(s.mallOrders.id, 71));
    await unchanged(() => caller().create({ packageId: 1491 }), 'CONFLICT');
    await tx.update(s.mallOrders).set({ userId: 10 }).where(eq(s.mallOrders.id, 71));
    await tx.update(s.mallOrderItems).set({ packageId: 1492 }).where(eq(s.mallOrderItems.id, 73));
    await unchanged(() => caller().create({ packageId: 1491 }), 'CONFLICT');
  }, { status: 'RECEIVED', claimReviewStatus: 'approved', billingCategory: 'general', sourceOrderId: 71, sourceOrderItemId: 73, modelNumber: 'SYNTHETICSKU' }));
  it('two real concurrent transactions serialize default box numbers and evidence revision increments', async () => {
    try {
      await db.transaction(tx => fixture(tx)); h.db = db;
      const results = await Promise.all([caller().create({ packageId: 1491 }), caller().create({ packageId: 1491 })]);
      expect(new Set(results.map(r => r.id)).size).toBe(2);
      const current = await pkg(db); expect(current.claimInfoRevision).toBe(6); expect(current.arrivedBoxesJson.map((b: any) => b.boxNumber)).toEqual([1, 2]);
      expect((await db.select().from(s.activityLogs)).map(row => JSON.parse(row.details!).revision).sort()).toEqual([5, 6]);
    } finally {
      h.db = null; await pool!.query(`TRUNCATE ${tables.map(t => `"${getTableConfig(t).name}"`).join(',')} RESTART IDENTITY CASCADE`);
    }
    expect((await pool!.query('SELECT count(*)::int AS n FROM packages')).rows[0].n).toBe(0);
  });
  it('empty patch supports pending measurements but actual RECEIVE patch still rejects pending', async () => localTest(async tx => {
    await unchanged(() => updatePackageAtWarehouse(1491, 1, { status: 'RECEIVED' }), 'PRECONDITION_FAILED');
    expect((await pkg(tx)).status).toBe('PENDING_REVIEW');
  }));
  it('late SQL audit failure rolls box/image/snapshot/revision writes back together', async () => localTest(async () => {
    await h.db.execute(sql.raw(`CREATE FUNCTION box1130_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'SYNTHETIC_BOX_AUDIT_FAILURE'; END $$; CREATE TRIGGER box1130_fail BEFORE INSERT ON activity_logs FOR EACH ROW EXECUTE FUNCTION box1130_fail()`));
    await unchanged(() => caller().create({ packageId: 1491, weight: 5, warehouseImages: ['synthetic-failed'] }));
  }));
});

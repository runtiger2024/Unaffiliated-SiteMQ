import { randomInt } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, copyFileSync, rmSync, existsSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { eq, inArray, SQL, sql } from 'drizzle-orm';
import { getTableConfig, PgDialect } from 'drizzle-orm/pg-core';
import * as s from '../drizzle/schema';
const h = vi.hoisted(() => ({ db: null as any, forbidden: () => { throw Error('UNCONFIGURED_OR_PROVIDER_IO_FORBIDDEN'); } }));
vi.mock('./db', async original => {
  const real = await original<typeof import('./db')>();
  return { ...real, getDb: async () => h.db ?? h.forbidden(), withTransaction: async (fn: any) => h.db ? h.db.transaction(fn) : h.forbidden(),
    getPackageById: async (id: number) => (await h.db.select().from(s.packages).where(eq(s.packages.id, id)))[0],
    getPackagesByIds: async (ids: number[]) => h.db.select().from(s.packages).where(inArray(s.packages.id, ids)),
    getUserAdminRoles: async () => [],
  };
});
vi.mock('./_core/env', () => ({ ENV: {} }));
vi.mock('./linePush', () => ({ sendLinePush: h.forbidden, writePushLog: h.forbidden, getSiteUrl: h.forbidden }));
import { packageListTestHelpers } from './db';
import { assignClaimTx, requestMemberClaimTx, reviewClaimTx, submitMemberClaimTx } from './services/claimQueue';
import { createPackagesWithWarehouse, lockShipmentWarehousePackages, updatePackageAtWarehouse, updatePackagesAtWarehouse } from './services/warehouses';
import { shippablePackagePredicate } from './services/packageStatus';
import { isShippablePackageStatus } from '../shared/packageStatus';
import { calculateShipmentCost, shipmentsRouter } from './routers/shipments';
import { notifyClaimResult } from './services/claimNotifications';
// Same real-DDL, socket-only, outer-rollback fixture pattern as pkg-box-1130-postgres.test.ts.
const base = '/home/ubuntu/reports/pkg-received-20261130-1510/tests/received-pg';
const tools = process.env.PIGGY_LOCAL_PG17_BIN ?? '/home/ubuntu/reports/warehouse-fix-20261127-1452/tests/pg17-toolchain/installed/bin';
const safeEnv = { HOME: '/home/ubuntu', PATH: '/usr/bin:/bin', LD_LIBRARY_PATH: `${tools}/../lib`, LANG: 'C.UTF-8' };
const pg = (cmd: string, args: string[]) => execFileSync(`${tools}/${cmd}`, args, { env: safeEnv, encoding: 'utf8', timeout: 30000 });
let pool: Pool | undefined, db: ReturnType<typeof drizzle>, root = '', socket = '', started = false;
const trace: string[] = [];
const tables = [s.users, s.warehouses, s.packages, s.packageBoxes, s.activityLogs, s.adminRoles, s.adminRoleAssignments,
  s.mallOrders, s.mallOrderItems, s.mallFulfillmentGroups, s.systemSettings, s.packageClaimSubmissionReceipts, s.linePushLogs];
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
const rates = { categories: { general: { name: 'Synthetic general', weightRate: 1, volumeRate: 1 }, configured_desk: { name: 'Synthetic desk', weightRate: 2, volumeRate: 2 } }, categoryOrder: ['general', 'configured_desk'] };
async function fixture(tx: any, patch: any = {}) {
  await tx.insert(s.users).values([{ id: 10, openId: 'SYNTHETIC-RECEIVED-OWNER', role: 'user', isActive: true },
    { id: 30, openId: 'SYNTHETIC-RECEIVED-ADMIN', role: 'admin', isActive: true },
    { id: 31, openId: 'SYNTHETIC-RECEIVED-ADMIN2', role: 'admin', isActive: true }]);
  await tx.insert(s.warehouses).values([{ id: 1, code: 'SYNTHETIC', name: 'Synthetic original warehouse', recipient: 'Synthetic', phone: '0', address: 'local only', isActive: true }]);
  await tx.insert(s.systemSettings).values({ key: 'rates_config', value: rates });
  await tx.insert(s.packages).values({ id: 1491, trackingNumber: 'SYNTHETIC-RECEIVED-1491', productName: 'SYNTHETIC NOT PRODUCTION', userId: 10, warehouseId: 1,
    status: 'PENDING_REVIEW', claimReviewStatus: 'pending_review', claimInfoRevision: 4, billingCategory: null,
    productImages: ['https://synthetic.invalid/product'], warehouseImages: ['https://synthetic.invalid/warehouse'], claimRequestedAt: new Date('2026-11-01Z'), claimInfoSubmittedAt: new Date('2026-11-02Z'), ...patch });
  await tx.insert(s.packageBoxes).values([1, 2].map(boxNumber => ({ packageId: 1491, boxNumber, type: 'pending_review', length: 10, width: 20, height: 30, weight: boxNumber, cbm: 0.006 })));
}
const approveInput = (extra: any = {}) => ({ packageId: 1491, action: 'approve', billingCategory: 'configured_desk', requestId: 'received_approve_0001', expectedRevision: 4, ...extra });
async function pkg(tx: any = h.db) { return (await tx.select().from(s.packages).where(eq(s.packages.id, 1491)))[0]; }
async function snapshot() { const out: any = {}; for (const table of tables) out[getTableConfig(table).name] = await h.db.select().from(table); return out; }
async function unchanged(fn: () => Promise<any>, code?: string) { const before = await snapshot(); if (code) await expect(fn()).rejects.toMatchObject({ code }); else await expect(fn()).rejects.toThrow(); expect(await snapshot()).toEqual(before); }
const rollback = new Error('RECEIVED_EXPECTED_OUTER_ROLLBACK');
async function localTest(fn: (tx: any) => Promise<void>, patch: any = {}) {
  try { await db.transaction(async tx => { h.db = tx; await fixture(tx, patch); await fn(tx); throw rollback; }); }
  catch (e) { if (e !== rollback) throw e; }
  finally { h.db = null; }
  expect((await pool!.query('SELECT count(*)::int AS n FROM packages')).rows[0].n).toBe(0);
  expect((await pool!.query('SELECT count(*)::int AS n FROM activity_logs')).rows[0].n).toBe(0);
}
const kernel = (tx: any, owner = 10, warehouse = 1) => lockShipmentWarehousePackages(tx, [1491], owner, warehouse, warehouse);
async function cleanup() {
  h.db = null;
  try { await pool?.end(); } finally {
    if (started) { pg('pg_ctl', ['-D', `${root}/data`, '-m', 'fast', '-w', 'stop']); started = false; copyFileSync(`${root}/postgres.log`, `${base}/postgres-last.log`); }
    if (root && existsSync(`${root}/data/postmaster.pid`)) throw Error('OWNED_RECEIVED_PG17_STILL_RUNNING');
    if (socket) rmSync(socket, { recursive: true, force: true }); if (root) rmSync(root, { recursive: true, force: true });
    console.log('RECEIVED_PG17_STOPPED_CLEANED');
  }
}
describe.skipIf(process.env.BOX1130_LOCAL_PG_QA !== '1')('pkg received actual Drizzle / isolated PostgreSQL 17.9 / real shipping kernel', () => {
  beforeAll(async () => {
    if (process.env.DATABASE_URL) throw Error('GENERIC_DATABASE_URL_FORBIDDEN');
    mkdirSync(base, { recursive: true }); root = mkdtempSync(`${base}/pg17-owned-`); socket = mkdtempSync('/tmp/pkgreceived-');
    const version = pg('postgres', ['--version']).trim(); expect(version).toBe('postgres (PostgreSQL) 17.9');
    let port = randomInt(20000, 55000); if (port === 55627) port = 55001;
    try {
      pg('initdb', ['-D', `${root}/data`, '-U', 'ubuntu', '-A', 'trust', '--no-locale', '--encoding=UTF8']);
      pg('pg_ctl', ['-D', `${root}/data`, '-l', `${root}/postgres.log`, '-o', `-k ${socket} -p ${port} -c listen_addresses=''`, '-w', 'start']); started = true;
      pool = new Pool({ host: socket, port, user: 'ubuntu', database: 'postgres', ssl: false, max: 4, options: '-c statement_timeout=10000 -c lock_timeout=3000', connectionTimeoutMillis: 3000 });
      expect((await pool.query('SHOW listen_addresses')).rows[0].listen_addresses).toBe('');
      expect((await pool.query('SHOW server_version')).rows[0].server_version).toBe('17.9');
      for (const table of tables) await pool.query(ddl(table)); db = drizzle(pool, { logger: { logQuery(query) { trace.push(query); } } });
      console.log('RECEIVED_OWNED_PG17', JSON.stringify({ version, socket, port, listenAddresses: '', productionAccess: false, realProviderCalls: 0 }));
    } catch (error) { await cleanup(); throw error; }
  }, 30000);
  afterAll(cleanup, 30000);
  it('approve commits RECEIVED, approved, all-box category and snapshot, exact same-TX audit; immediately shippable without ARRIVED manual step', async () => localTest(async tx => {
    const before = await pkg(tx); const result = await tx.transaction(inner => reviewClaimTx(inner, 30, approveInput()));
    expect(result).toMatchObject({ status: 'RECEIVED', revision: 5, replayed: false });
    const current = await pkg(tx); expect(current).toMatchObject({ status: 'RECEIVED', claimReviewStatus: 'approved', billingCategory: 'configured_desk', userId: before.userId, warehouseId: before.warehouseId, productImages: before.productImages, warehouseImages: before.warehouseImages });
    expect(current.claimInfoReviewedAt).toBeInstanceOf(Date); expect(current.claimReviewedBy).toBe(30);
    expect((await tx.select().from(s.packageBoxes)).map((b: any) => b.type)).toEqual(['configured_desk', 'configured_desk']);
    expect(current.arrivedBoxesJson.map((b: any) => b.type)).toEqual(['configured_desk', 'configured_desk']);
    expect((await kernel(tx))[0].status).toBe('RECEIVED'); expect(isShippablePackageStatus(current)).toBe(true);
    expect(calculateShipmentCost([current], rates, 0, 1).totalCost).toBeGreaterThan(0);
    const events = await tx.select().from(s.activityLogs); expect(events).toHaveLength(1);
    expect(JSON.parse(events[0].details)).toMatchObject({ fromStatus: 'PENDING_REVIEW', toStatus: 'RECEIVED', revision: 5, toUserId: 10, warehouseId: 1, result: { status: 'RECEIVED' } });
    const committedSnapshot = await snapshot();
    const replay = await tx.transaction(inner => reviewClaimTx(inner, 30, approveInput())); expect(replay).toMatchObject({ replayed: true, status: 'RECEIVED', revision: 5 });
    expect(await notifyClaimResult(replay, 'approve')).toBe(replay); // no provider/config call on replay
    expect(await snapshot()).toEqual(committedSnapshot); expect(await tx.select().from(s.activityLogs)).toHaveLength(1);
    await unchanged(() => tx.transaction(inner => reviewClaimTx(inner, 30, approveInput({ billingCategory: 'general' }))), 'CONFLICT');
    await unchanged(() => tx.transaction(inner => reviewClaimTx(inner, 31, approveInput({ requestId: 'received_stale_0002' }))), 'CONFLICT');
  }));
  it('late real SQL audit failure rolls package/category/snapshot/all boxes/revision back atomically', async () => localTest(async tx => {
    await tx.execute(sql.raw(`CREATE FUNCTION received_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'SYNTHETIC_RECEIVED_AUDIT_FAILURE'; END $$; CREATE TRIGGER received_fail BEFORE INSERT ON activity_logs FOR EACH ROW EXECUTE FUNCTION received_fail()`));
    await unchanged(() => tx.transaction(inner => reviewClaimTx(inner, 30, approveInput())));
    expect((await pkg(tx)).status).toBe('PENDING_REVIEW'); expect((await tx.select().from(s.packageBoxes)).every((b: any) => b.type === 'pending_review')).toBe(true);
  }));
  it('reject then member resubmit then reapprove goes directly RECEIVED with stale forms denied', async () => localTest(async tx => {
    await tx.transaction(inner => reviewClaimTx(inner, 30, { packageId: 1491, action: 'reject', rejectReason: 'synthetic supplement', requestId: 'received_reject_0001', expectedRevision: 4 }));
    expect(await pkg(tx)).toMatchObject({ status: 'PENDING_INFO', claimReviewStatus: 'rejected', claimInfoRevision: 5 });
    await unchanged(() => kernel(tx), 'CONFLICT');
    await tx.transaction(inner => submitMemberClaimTx(inner, 1491, 10, { productName: 'Synthetic supplemented', quantity: 1, productImages: ['synthetic'] }, { requestId: 'received_submit_0001', hash: 'a'.repeat(64), expectedRevision: 5 }));
    expect(await pkg(tx)).toMatchObject({ status: 'PENDING_REVIEW', claimInfoRevision: 6 }); await unchanged(() => kernel(tx), 'CONFLICT');
    await unchanged(() => tx.transaction(inner => reviewClaimTx(inner, 30, approveInput())), 'CONFLICT');
    await tx.transaction(inner => reviewClaimTx(inner, 30, approveInput({ expectedRevision: 6, requestId: 'received_reapprove_0002' })));
    expect(await pkg(tx)).toMatchObject({ status: 'RECEIVED', claimReviewStatus: 'approved', claimInfoRevision: 7 }); expect(await kernel(tx)).toHaveLength(1);
  }));
  it.each(['pending_info', 'pending_review', 'rejected', 'unknown', null])('legacy ARRIVED review=%s never bypasses transaction or preview guards', async claimReviewStatus => localTest(async tx => {
    await unchanged(() => kernel(tx), 'CONFLICT');
    const caller = shipmentsRouter.createCaller({ user: { id: 10, role: 'user', isActive: true }, req: { headers: {} }, res: {} } as any);
    await unchanged(() => caller.preview({ packageIds: [1491] } as any), 'BAD_REQUEST');
  }, { status: 'ARRIVED', claimReviewStatus, billingCategory: 'general' }));
  it.each(['pending_info', 'pending_review', 'rejected', 'unknown'])('RECEIVED active/unknown review=%s is also denied, not only legacy', async claimReviewStatus => localTest(async tx => {
    await unchanged(() => kernel(tx), 'CONFLICT');
  }, { status: 'RECEIVED', claimReviewStatus, billingCategory: 'general' }));
  it('approved legacy ARRIVED ships without rewriting raw status or audit; received filters/count/search include it', async () => localTest(async tx => {
    await tx.update(s.packages).set({ arrivedBoxesJson: [{ type: 'general', length: 10, width: 20, height: 30, weight: 1 }] }).where(eq(s.packages.id, 1491));
    expect((await kernel(tx))[0].status).toBe('ARRIVED');
    expect((await packageListTestHelpers.query(tx, 10, { status: 'RECEIVED', search: 'RECEIVED-1491', limit: 1 })).total).toBe(1);
    expect((await packageListTestHelpers.query(tx, 10, { quickFilter: 'ready_to_ship' })).data.map(p => p.id)).toEqual([1491]);
    expect((await pkg(tx)).status).toBe('ARRIVED'); expect(await tx.select().from(s.activityLogs)).toHaveLength(0);
    await unchanged(() => kernel(tx, 30), 'CONFLICT'); await unchanged(() => kernel(tx, 10, 2));
    await tx.update(s.warehouses).set({ isActive: false }).where(eq(s.warehouses.id, 1)); await unchanged(() => kernel(tx), 'BAD_REQUEST');
  }, { status: 'ARRIVED', claimReviewStatus: 'approved', billingCategory: 'general' }));
  it('shared and SQL guards agree on all-box category authority, active claims, null category and malformed JSON', async () => localTest(async tx => {
    const cases = [
      { status: 'ARRIVED', claimReviewStatus: 'approved', billingCategory: null, arrivedBoxesJson: [{ type: 'general' }, { type: 'configured_desk' }] },
      { status: 'RECEIVED', claimReviewStatus: null, billingCategory: 'general', arrivedBoxesJson: [{ type: 'pending_review' }] },
      { status: 'RECEIVED', claimReviewStatus: null, billingCategory: null, arrivedBoxesJson: [{ type: 'general' }] },
      { status: 'RECEIVED', claimReviewStatus: 'pending_review', billingCategory: 'general', arrivedBoxesJson: [{ type: 'general' }] },
      { status: 'ARRIVED', claimReviewStatus: null, billingCategory: 'general', arrivedBoxesJson: [] },
      { status: 'RETURNED', claimReviewStatus: null, billingCategory: 'general', arrivedBoxesJson: [] },
      { status: 'RECEIVED', claimReviewStatus: null, billingCategory: 'general', arrivedBoxesJson: {} },
      { status: 'RECEIVED', claimReviewStatus: null, billingCategory: 'general', arrivedBoxesJson: [null] },
      { status: 'RECEIVED', claimReviewStatus: null, billingCategory: null, arrivedBoxesJson: null },
      { status: 'ARRIVED', claimReviewStatus: 'approved', billingCategory: null, arrivedBoxesJson: JSON.stringify([{ type: 'general' }]) },
      { status: 'ARRIVED', claimReviewStatus: 'approved', billingCategory: 'general', arrivedBoxesJson: '[invalid' },
      { status: 'ARRIVED', claimReviewStatus: 'approved', billingCategory: 'general', arrivedBoxesJson: [[]] },
    ];
    for (const patch of cases) {
      await tx.update(s.packages).set(patch as any).where(eq(s.packages.id, 1491)); const row = await pkg(tx), expected = isShippablePackageStatus(row);
      expect((await tx.select().from(s.packages).where(shippablePackagePredicate())).length > 0).toBe(expected);
      expect((await packageListTestHelpers.query(tx, 10, { quickFilter: 'ready_to_ship' })).total > 0).toBe(expected);
      if (expected) expect(await kernel(tx)).toHaveLength(1); else await unchanged(() => kernel(tx), 'CONFLICT');
    }
  }));
  it('new single/batch/create package writers accept ARRIVED but persist RECEIVED; active claims cannot receive through alias', async () => localTest(async tx => {
    await unchanged(() => updatePackageAtWarehouse(1491, 1, { status: 'ARRIVED' }), 'PRECONDITION_FAILED');
    await tx.transaction(inner => reviewClaimTx(inner, 30, approveInput()));
    await updatePackageAtWarehouse(1491, 1, { status: 'ARRIVED' }); expect((await pkg(tx)).status).toBe('RECEIVED');
    await updatePackagesAtWarehouse([1491], 1, { status: 'ARRIVED' }, { id: 30 }); expect((await pkg(tx)).status).toBe('RECEIVED');
    const [id] = await createPackagesWithWarehouse([{ trackingNumber: 'SYNTHETIC-NEW-ARRIVED', productName: 'Synthetic', userId: 10, warehouseId: 1, status: 'ARRIVED' }]);
    expect((await tx.select().from(s.packages).where(eq(s.packages.id, id)))[0].status).toBe('RECEIVED');
  }));
  it('assign still commits RECEIVED but unpriced assigned package is not ready; member claim races keep revision CAS', async () => localTest(async tx => {
    const result = await tx.transaction(inner => assignClaimTx(inner, 30, { packageId: 1491, userId: 10, warehouseId: 1, reason: 'synthetic member verified', expectedRevision: 4, requestId: 'received_assign_0001' }));
    expect(result.status).toBe('RECEIVED'); expect((await pkg(tx)).claimInfoRevision).toBe(5); await unchanged(() => kernel(tx), 'CONFLICT');
    await unchanged(() => tx.transaction(inner => requestMemberClaimTx(inner, 10, { packageId: 1491, requestId: 'received_member_0001', expectedRevision: 4 })), 'CONFLICT');
  }, { status: 'UNCLAIMED', userId: 0 }));
  it('unknown rate, source, owner, linked shipment, inactive warehouse retain zero-write guards', async () => localTest(async tx => {
    await unchanged(() => tx.transaction(inner => reviewClaimTx(inner, 30, approveInput({ billingCategory: 'not_configured' }))), 'BAD_REQUEST');
    for (const patch of [{ userId: 0 }, { shipmentId: 7 }, { sourceOrderId: 71, sourceOrderItemId: 72 }]) {
      await tx.update(s.packages).set(patch).where(eq(s.packages.id, 1491)); await unchanged(() => tx.transaction(inner => reviewClaimTx(inner, 30, approveInput())));
      await tx.update(s.packages).set({ userId: 10, shipmentId: null, sourceOrderId: null, sourceOrderItemId: null }).where(eq(s.packages.id, 1491));
    }
    await tx.update(s.warehouses).set({ isActive: false }).where(eq(s.warehouses.id, 1)); await unchanged(() => tx.transaction(inner => reviewClaimTx(inner, 30, approveInput())), 'BAD_REQUEST');
  }));
  it('real concurrent reviewers serialize; exactly one CAS approval/audit/category set commits', async () => {
    try {
      await db.transaction(tx => fixture(tx)); h.db = db;
      const results = await Promise.allSettled([30, 31].map(actor => db.transaction(tx => reviewClaimTx(tx, actor, approveInput({ requestId: `received_race_${actor}_0001` })))));
      expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
      expect(await pkg(db)).toMatchObject({ status: 'RECEIVED', claimInfoRevision: 5, claimReviewStatus: 'approved' });
      expect(await db.select().from(s.activityLogs)).toHaveLength(1); expect(await db.transaction(tx => kernel(tx))).toHaveLength(1);
    } finally { h.db = null; await pool!.query(`TRUNCATE ${tables.map(t => `"${getTableConfig(t).name}"`).join(',')} RESTART IDENTITY CASCADE`); }
  });
});

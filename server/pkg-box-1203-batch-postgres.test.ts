import { randomInt } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { eq, SQL, sql } from 'drizzle-orm';
import { getTableConfig, PgDialect } from 'drizzle-orm/pg-core';
import * as s from '../drizzle/schema';

// Only this owned socket database is reachable through application helpers; providers fail closed.
const h = vi.hoisted(() => ({ db: null as any, forbidden: () => { throw Error('BOX1203_UNCONFIGURED_OR_PROVIDER_IO_FORBIDDEN'); } }));
vi.mock('./db', () => new Proxy({
  getDb: async () => h.db ?? h.forbidden(),
  withTransaction: async (fn: any) => h.db ? h.db.transaction(fn) : h.forbidden(),
  getPackageById: async (id: number) => (await h.db.select().from(s.packages).where(eq(s.packages.id, id)))[0],
  listPackageBoxes: async (id: number) => h.db.select().from(s.packageBoxes).where(eq(s.packageBoxes.packageId, id)),
  getPackageBoxesSummary: async (id: number) => ({ totalBoxes: (await h.db.select().from(s.packageBoxes).where(eq(s.packageBoxes.packageId, id))).length }),
  getUserAdminRoles: async () => [],
}, { get(t, key) { if (key in t) return Reflect.get(t, key); if (key === 'then') return undefined; return h.forbidden; } }));
vi.mock('./_core/env', () => ({ ENV: {} }));
import { packageBoxesRouter } from './routers/packageBoxes';
import { boxMeasurementCreateInput, createBoxMeasurement } from './services/pkg-box-1130-measurements';

const tools = '/home/ubuntu/reports/warehouse-fix-20261127-1452/tests/pg17-toolchain/installed';
const safeEnv = { HOME: '/home/ubuntu', PATH: '/usr/bin:/bin', LD_LIBRARY_PATH: `${tools}/lib`, LANG: 'C.UTF-8' };
const pg = (cmd: string, args: string[]) => execFileSync(`${tools}/bin/${cmd}`, args, { env: safeEnv, encoding: 'utf8' });
let pool: Pool | undefined, db: ReturnType<typeof drizzle>, root: string, socket: string, started = false;
const trace: string[] = [];
const tables = [s.users, s.warehouses, s.packages, s.packageBoxes, s.activityLogs, s.adminRoles, s.adminRoleAssignments,
  s.mallOrders, s.mallOrderItems, s.mallFulfillmentGroups, s.systemSettings, s.packageClaimSubmissionReceipts];
const quote = (v: string) => `'${v.replaceAll("'", "''")}'`;
const dialect = new PgDialect();
// Test-only table DDL generated from existing columns/defaults; no application schema/migration changes.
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
const ctx = (id = 30, role = 'admin') => ({ user: { id, role, email: 'synthetic-batch@invalid.test' }, req: { headers: {} }, res: {} } as any);
const caller = (id = 30, role = 'admin') => packageBoxesRouter.createCaller(ctx(id, role));
const measurements = { length: 10, width: 20, height: 30, weight: 7, remark: 'SYNTHETIC SAME PER-BOX MEASUREMENT' };
async function fixture(tx: any, patch: any = {}) {
  await tx.insert(s.users).values([
    { id: 10, openId: 'SYNTHETIC-BATCH-OWNER', role: 'user', isActive: true },
    { id: 30, openId: 'SYNTHETIC-BATCH-ADMIN', role: 'admin', isActive: true },
    { id: 31, openId: 'SYNTHETIC-BATCH-SCAN', role: 'user', isActive: true, permissions: ['warehouse_scan', 'warehouse_scope:1'] },
    { id: 32, openId: 'SYNTHETIC-BATCH-PACKAGES', role: 'user', isActive: true, permissions: ['packages', 'warehouse_scope:1'] },
    { id: 33, openId: 'SYNTHETIC-BATCH-WRONG-SCOPE', role: 'user', isActive: true, permissions: ['packages', 'warehouse_scope:2'] },
    { id: 34, openId: 'SYNTHETIC-BATCH-FIND', role: 'user', isActive: true, permissions: ['warehouse_find', 'warehouse_scope:1'] },
  ]);
  await tx.insert(s.warehouses).values([
    { id: 1, code: 'SYNTHETIC1', name: 'Synthetic original warehouse', recipient: 'Synthetic', phone: '0', address: 'local only', isActive: true },
    { id: 2, code: 'SYNTHETIC2', name: 'Synthetic other warehouse', recipient: 'Synthetic', phone: '0', address: 'local only', isActive: true },
  ]);
  await tx.insert(s.packages).values([
    { id: 1491, trackingNumber: 'SYNTHETIC-BATCH-800234921880', productName: 'SYNTHETIC NOT PRODUCTION', userId: 10, warehouseId: 1,
      status: 'PENDING_REVIEW', claimReviewStatus: 'pending_review', claimInfoRevision: 4, billingCategory: null,
      warehouseImages: ['synthetic-before'], totalCalculatedFee: 123.5, claimProof: 'synthetic-proof',
      claimRequestedAt: new Date('2026-11-01Z'), claimInfoSubmittedAt: new Date('2026-11-02Z'), ...patch },
    { id: 1492, trackingNumber: 'SYNTHETIC-BATCH-OTHER', productName: 'SYNTHETIC OTHER', userId: 10, warehouseId: 1, status: 'RECEIVED', claimReviewStatus: 'approved', billingCategory: 'special_a' },
  ]);
}
async function snapshot() {
  const out: any = {};
  for (const table of tables) {
    const c = getTableConfig(table), order = c.columns.find(col => col.primary) ?? c.columns[0];
    out[c.name] = await h.db.select().from(table).orderBy(order);
  }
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
const rollback = new Error('BOX1203_EXPECTED_OUTER_ROLLBACK');
async function localTest(fn: (tx: any) => Promise<void>, patch: any = {}) {
  try { await db.transaction(async tx => { h.db = tx; await fixture(tx, patch); await fn(tx); throw rollback; }); }
  catch (e) { if (e !== rollback) throw e; }
  finally { h.db = null; }
  await zeroCounts();
}
async function pkg(tx: any) { return (await tx.select().from(s.packages).where(eq(s.packages.id, 1491)))[0]; }
async function boxes(tx: any) { return tx.select().from(s.packageBoxes).where(eq(s.packageBoxes.packageId, 1491)).orderBy(s.packageBoxes.boxNumber); }
async function seedBoxes(tx: any, numbers: number[]) {
  await tx.insert(s.packageBoxes).values(numbers.map(boxNumber => ({ packageId: 1491, boxNumber, type: 'general', weight: 2 })));
}
async function committedTest(fn: () => Promise<void>) {
  try { await db.transaction(tx => fixture(tx)); h.db = db; await fn(); }
  finally { h.db = null; await pool!.query(`TRUNCATE ${tables.map(t => `"${getTableConfig(t).name}"`).join(',')} RESTART IDENTITY CASCADE`); }
  await zeroCounts();
}

// Every failure remains a failure: no quarantine, retries, production URL or provider fallback.
describe('pkg-box-1203 create contract', () => {
  it('defaults to one and accepts only integer quantities 1..200 with optional non-negative revision', () => {
    expect(boxMeasurementCreateInput.parse({ packageId: 1491 }).quantity).toBe(1);
    expect(boxMeasurementCreateInput.parse({ packageId: 1491, quantity: 200, expectedRevision: 0 })).toMatchObject({ quantity: 200, expectedRevision: 0 });
    for (const quantity of [0, -1, 1.5, 201, NaN, Infinity]) expect(boxMeasurementCreateInput.safeParse({ packageId: 1491, quantity }).success).toBe(false);
    for (const expectedRevision of [-1, 0.5, 2147483648, NaN, Infinity]) expect(boxMeasurementCreateInput.safeParse({ packageId: 1491, expectedRevision }).success).toBe(false);
  });
});

describe.skipIf(process.env.BOX1203_LOCAL_PG_QA !== '1')('pkg-box-1203 actual tRPC / Drizzle / owned PostgreSQL 17.9 batch', () => {
  beforeAll(async () => {
    if (process.env.DATABASE_URL || Object.keys(process.env).some(key => key.startsWith('PG') && key !== 'PGTZ')) throw Error('GENERIC_DATABASE_ENV_FORBIDDEN');
    root = mkdtempSync('/tmp/pkgbox1203-db-'); socket = mkdtempSync('/tmp/pb1203-');
    const version = pg('postgres', ['--version']).trim(); expect(version).toBe('postgres (PostgreSQL) 17.9');
    const port = randomInt(20000, 60000);
    pg('initdb', ['-D', `${root}/data`, '-U', 'ubuntu', '-A', 'trust', '--no-locale', '--encoding=UTF8']);
    pg('pg_ctl', ['-D', `${root}/data`, '-l', `${root}/postgres.log`, '-o', `-k ${socket} -p ${port} -c listen_addresses=''`, '-w', 'start']); started = true;
    pool = new Pool({ host: socket, port, user: 'ubuntu', database: 'postgres', ssl: false, max: 4,
      options: '-c statement_timeout=10000 -c lock_timeout=3000', connectionTimeoutMillis: 3000 });
    expect((await pool.query('SHOW listen_addresses')).rows[0].listen_addresses).toBe('');
    expect((await pool.query("SELECT current_setting('server_version_num')::int AS version")).rows[0].version).toBe(170009);
    for (const table of tables) await pool.query(ddl(table));
    db = drizzle(pool, { logger: { logQuery(query) { trace.push(query); } } });
    console.log('BOX1203_OWNED_PG179', JSON.stringify({ version, socket, port, listenAddresses: '', productionAccess: false, realProviderCalls: 0 }));
  }, 30000);
  afterAll(async () => {
    h.db = null;
    try { await pool?.end(); }
    finally {
      if (started) { pg('pg_ctl', ['-D', `${root}/data`, '-m', 'fast', '-w', 'stop']); started = false; }
      if (socket) rmSync(socket, { recursive: true, force: true });
      if (root) rmSync(root, { recursive: true, force: true });
      console.log('BOX1203_PG179_STOPPED_CLEANED');
    }
  });

  it('creates 45 independent rows with one snapshot/revision/audit and appends deduped photos only once', async () => localTest(async tx => {
    const before = await pkg(tx);
    const summary = await caller().summary({ packageId: 1491 }); expect(summary.claimInfoRevision).toBe(4);
    trace.length = 0;
    const result = await caller().create({ packageId: 1491, quantity: 45, expectedRevision: summary.claimInfoRevision, ...measurements,
      type: 'general', warehouseImages: ['synthetic-before', 'synthetic-after', 'synthetic-after', 'synthetic-final'] });
    expect(result).toMatchObject({ id: expect.any(Number), ids: expect.any(Array), count: 45, claimInfoRevision: 5 });
    expect(result.id).toBe(result.ids[0]); expect(new Set(result.ids).size).toBe(45);
    const rows = await boxes(tx), current = await pkg(tx);
    expect(rows.map((b: any) => b.id)).toEqual(result.ids);
    expect(rows.map((b: any) => b.boxNumber)).toEqual(Array.from({ length: 45 }, (_, i) => i + 1));
    expect(rows.every((b: any) => b.length === 10 && b.width === 20 && b.height === 30 && b.weight === 7 && b.type === 'general' && b.remark === measurements.remark)).toBe(true);
    expect(rows.every((b: any) => Math.abs(b.cbm - 0.006) < 0.000001)).toBe(true);
    expect(current).toMatchObject({ ...before, arrivedBoxesJson: expect.any(Array), updatedAt: expect.any(Date), claimInfoRevision: 5,
      warehouseImages: ['synthetic-before', 'synthetic-after', 'synthetic-final'] });
    expect(current.updatedAt.getTime()).toBeGreaterThan(before.updatedAt.getTime());
    expect(current.arrivedBoxesJson).toHaveLength(45);
    expect(current.arrivedBoxesJson[44]).toMatchObject({ boxNumber: 45, length: 10, width: 20, height: 30, weight: 7, type: 'general' });
    const logs = await tx.select().from(s.activityLogs); expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ action: 'CREATE_PACKAGE_BOX', targetId: '1491', userId: 30 });
    expect(JSON.parse(logs[0].details)).toMatchObject({ boxes: 45, previousRevision: 4, revision: 5, evidenceOnly: true, fromStatus: 'PENDING_REVIEW', toStatus: 'PENDING_REVIEW' });
    expect(trace.filter(q => q.startsWith('insert into "package_boxes"'))).toHaveLength(1);
    expect(trace.filter(q => q.startsWith('update "packages"') && q.includes('"warehouseImages"'))).toHaveLength(1);
    expect(trace.filter(q => q.startsWith('update "packages"') && q.includes('"arrivedBoxesJson"'))).toHaveLength(1);
    expect(trace.filter(q => q.startsWith('insert into "activity_logs"'))).toHaveLength(1);
    const lockIndex = trace.findIndex(q => q.includes('from "packages"') && q.includes('for update'));
    expect(lockIndex).toBeGreaterThanOrEqual(0);
    expect(trace.findIndex(q => q.includes('from "package_boxes"') && q.includes('for update'))).toBeGreaterThan(lockIndex);
  }));

  it('supports exact 200-box maximum and rejects a 201st box without any changes', async () => localTest(async tx => {
    const result = await caller().create({ packageId: 1491, quantity: 200, expectedRevision: 4, ...measurements });
    expect(result.count).toBe(200); expect(new Set(result.ids).size).toBe(200);
    expect((await boxes(tx)).map((b: any) => b.boxNumber)).toEqual(Array.from({ length: 200 }, (_, i) => i + 1));
    expect((await pkg(tx)).claimInfoRevision).toBe(5);
    await unchanged(() => caller().create({ packageId: 1491, expectedRevision: 5 }), 'BAD_REQUEST');
  }));
  it.each([0, -1, 1.5, 201])('rejects quantity %s before SQL and retains all rows/audits/revision/photos', async quantity => localTest(async () => {
    await unchanged(() => caller().create({ packageId: 1491, quantity, expectedRevision: 4, warehouseImages: ['synthetic-forbidden'] }), 'BAD_REQUEST');
  }));
  it('48 existing + 45 preserves prior general and saves selected special_a without changing lifecycle', async () => localTest(async tx => {
    await seedBoxes(tx, Array.from({ length: 48 }, (_, i) => i + 1));
    const result = await caller().create({ packageId: 1491, quantity: 45, expectedRevision: 4, ...measurements, type: 'special_a' });
    expect(result.count).toBe(45); expect(result.claimInfoRevision).toBe(5);
    const rows = await boxes(tx); expect(rows).toHaveLength(93);
    expect(rows.map((b: any) => b.boxNumber)).toEqual(Array.from({ length: 93 }, (_, i) => i + 1));
    expect(rows.slice(0, 48).every((b: any) => b.type === 'general')).toBe(true); expect(rows.slice(48).every((b: any) => b.type === 'special_a')).toBe(true);
    expect(rows.slice(48).map((b: any) => b.id)).toEqual(result.ids);
    expect((await pkg(tx)).arrivedBoxesJson).toHaveLength(93);
    expect((await tx.select().from(s.activityLogs))).toHaveLength(1);
  }, { billingCategory: 'general' }));
  it('48 existing + 153 rejects before insert; +152 then reaches exactly 200', async () => localTest(async tx => {
    await seedBoxes(tx, Array.from({ length: 48 }, (_, i) => i + 1));
    trace.length = 0;
    await unchanged(() => caller().create({ packageId: 1491, quantity: 153, expectedRevision: 4, warehouseImages: ['synthetic-overflow'] }), 'BAD_REQUEST');
    expect(trace.some(q => q.startsWith('insert into "package_boxes"'))).toBe(false);
    const result = await caller().create({ packageId: 1491, quantity: 152, expectedRevision: 4 });
    expect(result.count).toBe(152); expect((await boxes(tx))).toHaveLength(200);
  }));
  it('defaults to max+1 despite gaps; explicit quantity reserves a consecutive free range', async () => localTest(async tx => {
    await seedBoxes(tx, [2, 5, 9]);
    const automatic = await caller().create({ packageId: 1491, quantity: 3, expectedRevision: 4 });
    expect((await boxes(tx)).filter((b: any) => automatic.ids.includes(b.id)).map((b: any) => b.boxNumber)).toEqual([10, 11, 12]);
    const explicit = await caller().create({ packageId: 1491, quantity: 2, boxNumber: 6, expectedRevision: 5 });
    expect((await boxes(tx)).filter((b: any) => explicit.ids.includes(b.id)).map((b: any) => b.boxNumber)).toEqual([6, 7]);
    expect((await pkg(tx)).arrivedBoxesJson.map((b: any) => b.boxNumber)).toEqual([2, 5, 6, 7, 9, 10, 11, 12]);
  }));
  it('a collision at the end of an explicit range rejects the entire batch before inserting its free first half', async () => localTest(async tx => {
    await seedBoxes(tx, [2, 9]); trace.length = 0;
    await unchanged(() => caller().create({ packageId: 1491, quantity: 4, boxNumber: 6, expectedRevision: 4, ...measurements, warehouseImages: ['synthetic-collision'] }), 'BAD_REQUEST');
    expect(trace.some(q => q.startsWith('insert into "package_boxes"'))).toBe(false);
    expect((await boxes(tx)).map((b: any) => b.boxNumber)).toEqual([2, 9]);
    await unchanged(() => caller().create({ packageId: 1491, quantity: 2, boxNumber: 2147483647, expectedRevision: 4 }), 'BAD_REQUEST');
  }));
  it('rejects stale revision and same-version replay inside the locked transaction without writes', async () => localTest(async tx => {
    trace.length = 0;
    await unchanged(() => caller().create({ packageId: 1491, quantity: 45, expectedRevision: 3, warehouseImages: ['synthetic-stale'] }), 'CONFLICT');
    expect(trace.some(q => q.startsWith('update "packages"') || q.startsWith('insert into "package_boxes"'))).toBe(false);
    await caller().create({ packageId: 1491, quantity: 45, expectedRevision: 4, ...measurements });
    await unchanged(() => caller().create({ packageId: 1491, quantity: 45, expectedRevision: 4, ...measurements }), 'CONFLICT');
    expect((await boxes(tx))).toHaveLength(45); expect((await pkg(tx)).claimInfoRevision).toBe(5);
  }));
  it('two real same-revision transactions produce exactly one batch success and one CONFLICT', async () => committedTest(async () => {
    const request = { packageId: 1491, quantity: 45, expectedRevision: 4, ...measurements, warehouseImages: ['synthetic-once'] };
    const results = await Promise.allSettled([caller().create(request), caller().create(request)]);
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
    const failed = results.find(r => r.status === 'rejected') as PromiseRejectedResult;
    expect(failed.reason).toMatchObject({ code: 'CONFLICT' });
    const current = await pkg(db); expect(current.claimInfoRevision).toBe(5); expect(current.arrivedBoxesJson).toHaveLength(45);
    expect(current.warehouseImages).toEqual(['synthetic-before', 'synthetic-once']);
    expect((await db.select().from(s.activityLogs))).toHaveLength(1);
  }));
  it('legacy no-revision concurrent batches serialize max+1 and cannot exceed the aggregate 200 limit', async () => committedTest(async () => {
    const first = await Promise.all([caller().create({ packageId: 1491, quantity: 45 }), caller().create({ packageId: 1491, quantity: 45 })]);
    expect(new Set(first.flatMap(r => r.ids)).size).toBe(90);
    expect((await boxes(db)).map((b: any) => b.boxNumber)).toEqual(Array.from({ length: 90 }, (_, i) => i + 1));
    expect((await pkg(db)).claimInfoRevision).toBe(6);
    const second = await Promise.allSettled([caller().create({ packageId: 1491, quantity: 100 }), caller().create({ packageId: 1491, quantity: 100 })]);
    expect(second.filter(r => r.status === 'fulfilled')).toHaveLength(1);
    expect((second.find(r => r.status === 'rejected') as PromiseRejectedResult).reason).toMatchObject({ code: 'BAD_REQUEST' });
    expect((await boxes(db))).toHaveLength(190); expect((await pkg(db)).claimInfoRevision).toBe(7);
    expect((await db.select().from(s.activityLogs))).toHaveLength(3);
  }));
  it('omitted quantity retains main id compatibility and legacy service returns a numeric id', async () => localTest(async tx => {
    const first = await caller().create({ packageId: 1491 });
    expect(first).toEqual({ id: first.id, ids: [first.id], count: 1, claimInfoRevision: 5 });
    const legacyId = await createBoxMeasurement({ packageId: 1491 }, ctx().user);
    expect(typeof legacyId).toBe('number'); expect((await boxes(tx)).map((b: any) => b.id)).toEqual([first.id, legacyId]);
    expect((await pkg(tx)).claimInfoRevision).toBe(6);
    await caller().create({ packageId: 1492, quantity: 2 });
    expect((await tx.select().from(s.packageBoxes).where(eq(s.packageBoxes.packageId, 1492))).every((b: any) => b.type === 'special_a')).toBe(true);
  }));
  it('update and delete after batch each retain all other evidence and advance one revision/audit', async () => localTest(async tx => {
    const result = await caller().create({ packageId: 1491, quantity: 45, expectedRevision: 4, ...measurements });
    const before = await boxes(tx);
    await caller().update({ id: result.ids[20], packageId: 1491, weight: 9, type: 'special_a' });
    const updated = await boxes(tx); expect(updated.filter((b: any) => b.id !== result.ids[20])).toEqual(before.filter((b: any) => b.id !== result.ids[20]));
    expect(updated[20]).toMatchObject({ weight: 9, type: 'special_a' }); expect((await pkg(tx)).claimInfoRevision).toBe(6);
    await caller().delete({ id: result.ids[20], packageId: 1491 });
    expect(await boxes(tx)).toEqual(updated.filter((b: any) => b.id !== result.ids[20]));
    const current = await pkg(tx); expect(current.claimInfoRevision).toBe(7); expect(current.arrivedBoxesJson).toHaveLength(44);
    expect((await tx.select().from(s.activityLogs)).map((row: any) => row.action)).toEqual(['CREATE_PACKAGE_BOX', 'UPDATE_PACKAGE_BOX', 'DELETE_PACKAGE_BOX']);
  }));
  it.each([['PENDING_INFO', 'pending_info'], ['PENDING_INFO', 'rejected'], ['PENDING_REVIEW', 'pending_review']])('pending %s/%s preserves prior general and explicit special_a without lifecycle/fee changes', async (status, claimReviewStatus) => localTest(async tx => {
    await seedBoxes(tx, [1, 4]); const before = await pkg(tx);
    await caller().create({ packageId: 1491, quantity: 45, expectedRevision: 4, ...measurements, type: 'special_a' });
    const selected = await boxes(tx); expect(selected.slice(0, 2).every((b: any) => b.type === 'general')).toBe(true); expect(selected.slice(2).every((b: any) => b.type === 'special_a')).toBe(true);
    expect(await pkg(tx)).toMatchObject({ ...before, arrivedBoxesJson: expect.any(Array), claimInfoRevision: 5, updatedAt: expect.any(Date) });
  }, { status, claimReviewStatus, billingCategory: 'general' }));
  it.each([31, 32])('persistent packages/scan + warehouse scope actor %s can batch create', async id => localTest(async () => {
    expect((await caller(id, 'user').create({ packageId: 1491, quantity: 45, expectedRevision: 4 })).count).toBe(45);
  }));
  it.each([10, 33, 34])('member/wrong warehouse/find-only actor %s cannot batch create', async id => localTest(async () => {
    await unchanged(() => caller(id, 'user').create({ packageId: 1491, quantity: 45, expectedRevision: 4 }), 'FORBIDDEN');
  }));
  it('inactive/revoked persistent actor cannot use a stale request admin role', async () => localTest(async tx => {
    await tx.update(s.users).set({ isActive: false }).where(eq(s.users.id, 30));
    await unchanged(() => caller().create({ packageId: 1491, quantity: 45 }), 'FORBIDDEN');
    await tx.update(s.users).set({ isActive: true, role: 'user', permissions: [] }).where(eq(s.users.id, 30));
    await unchanged(() => caller().create({ packageId: 1491, quantity: 45 }), 'FORBIDDEN');
  }));
  it.each([{ status: 'UNCLAIMED', userId: 0 }, { userId: 0 }, { status: 'SHIPPED' }, { shipmentId: 888 }, { warehouseId: null },
    { claimInfoRevision: 2147483647 }, { sourceOrderId: 123, sourceOrderItemId: null }, { sourceOrderId: 123, sourceOrderItemId: 456 }])('claimed/shipment/source/warehouse/revision guard %# stays fail closed', async patch => localTest(async () => {
    await unchanged(() => caller().create({ packageId: 1491, quantity: 45 }));
  }, patch));
  it('inactive warehouse stays fail closed', async () => localTest(async tx => {
    await tx.update(s.warehouses).set({ isActive: false }).where(eq(s.warehouses.id, 1));
    await unchanged(() => caller().create({ packageId: 1491, quantity: 45 }), 'BAD_REQUEST');
  }));
  it('incomplete dimensions reject entire batch/photos/revision/audit', async () => localTest(async () => {
    await unchanged(() => caller().create({ packageId: 1491, quantity: 45, expectedRevision: 4, length: 10, warehouseImages: ['synthetic-invalid-dimensions'] }), 'BAD_REQUEST');
  }));
  it('a SQL failure on the 23rd box rolls back the entire multi-row insert with zero retained counts', async () => localTest(async () => {
    await h.db.execute(sql.raw(`CREATE FUNCTION box1203_mid_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW."boxNumber" = 23 THEN RAISE EXCEPTION 'SYNTHETIC_BATCH_MID_INSERT_FAILURE'; END IF; RETURN NEW; END $$; CREATE TRIGGER box1203_mid_fail BEFORE INSERT ON package_boxes FOR EACH ROW EXECUTE FUNCTION box1203_mid_fail()`));
    await unchanged(() => caller().create({ packageId: 1491, quantity: 45, expectedRevision: 4, ...measurements, warehouseImages: ['synthetic-mid-failed'] }));
    expect((await h.db.select().from(s.packageBoxes))).toHaveLength(0);
    expect((await h.db.select().from(s.activityLogs))).toHaveLength(0);
    expect((await pkg(h.db)).claimInfoRevision).toBe(4);
  }));
  it('a late audit SQL failure rolls all 45 boxes/photos/snapshot/revision back together with zero retained counts', async () => localTest(async () => {
    await h.db.execute(sql.raw(`CREATE FUNCTION box1203_audit_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'SYNTHETIC_BATCH_AUDIT_FAILURE'; END $$; CREATE TRIGGER box1203_audit_fail BEFORE INSERT ON activity_logs FOR EACH ROW EXECUTE FUNCTION box1203_audit_fail()`));
    trace.length = 0;
    await unchanged(() => caller().create({ packageId: 1491, quantity: 45, expectedRevision: 4, ...measurements, warehouseImages: ['synthetic-audit-failed'] }));
    expect(trace.some(q => q.startsWith('insert into "package_boxes"'))).toBe(true);
    expect(trace.some(q => q.startsWith('update "packages"') && q.includes('"warehouseImages"'))).toBe(true);
    expect(trace.some(q => q.startsWith('update "packages"') && q.includes('"arrivedBoxesJson"'))).toBe(true);
    expect(trace.some(q => q.startsWith('insert into "activity_logs"'))).toBe(true);
    expect((await h.db.select().from(s.packageBoxes))).toHaveLength(0);
    expect((await h.db.select().from(s.activityLogs))).toHaveLength(0);
    expect(await pkg(h.db)).toMatchObject({ claimInfoRevision: 4, arrivedBoxesJson: null, warehouseImages: ['synthetic-before'] });
  }));
});

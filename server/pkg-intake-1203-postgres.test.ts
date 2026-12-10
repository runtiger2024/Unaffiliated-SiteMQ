import { randomInt } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, copyFileSync, rmSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { eq, SQL, sql } from 'drizzle-orm';
import { getTableConfig, PgDialect } from 'drizzle-orm/pg-core';
import * as s from '../drizzle/schema';
const h = vi.hoisted(() => ({ db: null as any, providerCalls: 0, forbidden: () => { throw Error('UNCONFIGURED_OR_PROVIDER_IO_FORBIDDEN'); } }));
vi.mock('./db', () => new Proxy({
  getDb: async () => h.db ?? h.forbidden(), withTransaction: async (fn: any) => h.db ? h.db.transaction(fn) : h.forbidden(),
  getPackageById: async (id: number) => (await h.db.select().from(s.packages).where(eq(s.packages.id, id)))[0],
  getUserById: async (id: number) => (await h.db.select().from(s.users).where(eq(s.users.id, id)))[0],
  getUserAdminRoles: async () => [],
}, { get(t, key) { if (key in t) return Reflect.get(t, key); if (key === 'then') return undefined; return h.forbidden; } }));
vi.mock('./db/core', () => ({ getDb: async () => h.db ?? h.forbidden(), withTransaction: async (fn: any) => h.db ? h.db.transaction(fn) : h.forbidden() }));
vi.mock('./_core/env', () => ({ ENV: {} }));
vi.mock('./linePush', () => ({ sendLinePush: async () => { h.providerCalls++; h.forbidden(); }, getSiteUrl: h.forbidden }));
import { packagesRouter } from './routers/admin/packages';
import { router } from './_core/trpc';
import { canonicalTrackingNumber, selectTrackingCandidate } from '../shared/trackingMatch';
import { adminIntakeInput, intakeBoxes } from './services/pkg-intake-1203';
const routes = router({ admin: router({ packages: packagesRouter }) });
const base = '/home/ubuntu/reports/package-pricing-20261210-1113/tests/intake1203-local';
const pgBin = process.env.PIGGY_LOCAL_PG17_BIN ?? '/home/ubuntu/reports/warehouse-fix-20261127-1452/tests/pg17-toolchain/installed/bin';
const safeEnv = { HOME: '/home/ubuntu', PATH: '/usr/bin:/bin', LD_LIBRARY_PATH: `${pgBin}/../lib`, LANG: 'C.UTF-8' };
const pg = (cmd: string, args: string[]) => execFileSync(`${pgBin}/${cmd}`, args, { env: safeEnv, encoding: 'utf8' });
let pool: Pool | undefined, db: ReturnType<typeof drizzle>, root: string, socket: string, started = false;
const trace: string[] = [];
const tables = [s.users, s.warehouses, s.packages, s.packageBoxes, s.activityLogs, s.adminRoles, s.adminRoleAssignments, s.mallOrders, s.mallOrderItems, s.mallFulfillmentGroups, s.systemSettings];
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
const ctx = (id = 30) => ({ user: { id, role: 'admin', email: 'synthetic@invalid.test' }, req: { headers: {} }, res: {} } as any);
const caller = (id = 30) => routes.createCaller(ctx(id)).admin.packages;
const input = (patch: any = {}) => ({ userId: 10, warehouseId: 1, trackingNumber: 'SF5165080151171', productName: 'Admin auto-filled placeholder', quantity: 1, matchForecastedId: 1509, ...patch });
async function fixture(tx: any, patch: any = {}) {
  await tx.insert(s.users).values([{ id: 10, openId: 'SYNTHETIC-INTAKE-OWNER', role: 'user', isActive: true, memberNo: 'SYN-RP6008767' },
    { id: 11, openId: 'SYNTHETIC-OTHER-OWNER', role: 'user', isActive: true },
    { id: 30, openId: 'SYNTHETIC-INTAKE-ADMIN', role: 'admin', isActive: true },
    { id: 31, openId: 'SYNTHETIC-PACKAGES', role: 'user', isActive: true, permissions: ['packages', 'warehouse_scope:1'] },
    { id: 32, openId: 'SYNTHETIC-WRONG-SCOPE', role: 'user', isActive: true, permissions: ['packages', 'warehouse_scope:2'] }]);
  await tx.insert(s.warehouses).values([{ id: 1, code: 'SYNTHETIC1', name: 'Synthetic original warehouse', recipient: 'Synthetic', phone: '0', address: 'local only', isActive: true },
    { id: 2, code: 'SYNTHETIC2', name: 'Synthetic other warehouse', recipient: 'Synthetic', phone: '0', address: 'local only', isActive: true }]);
  await tx.insert(s.packages).values({ id: 1509, trackingNumber: '顺丰速运 SF5165080151171', productName: 'SYNTHETIC FORECAST NAME', quantity: 5, note: 'original member note',
    productUrl: 'https://synthetic.invalid/item', modelNumber: 'SYNTHETIC-MODEL', spec: 'original spec', productImages: ['https://synthetic.invalid/forecast.jpg'],
    warehouseImages: ['synthetic-before'], userId: 10, warehouseId: 1, status: 'PENDING', createdAt: new Date('2026-12-02T00:00:00Z'), updatedAt: new Date('2026-12-02T00:00:00Z'), ...patch });
}
async function snapshot() { const out: any = {}; for (const table of tables) out[getTableConfig(table).name] = await h.db.select().from(table); return out; }
async function unchanged(fn: () => Promise<any>, code?: string) { const before = await snapshot(); if (code) await expect(fn()).rejects.toMatchObject({ code }); else await expect(fn()).rejects.toThrow(); expect(await snapshot()).toEqual(before); }
const rollback = new Error('INTAKE_EXPECTED_OUTER_ROLLBACK');
async function localTest(fn: (tx: any) => Promise<void>, patch: any = {}) {
  try { await db.transaction(async tx => { h.db = tx; await fixture(tx, patch); await fn(tx); throw rollback; }); }
  catch (e) { if (e !== rollback) throw e; }
  finally { h.db = null; }
  expect((await pool!.query('SELECT count(*)::int AS n FROM packages')).rows[0].n).toBe(0);
  expect(h.providerCalls).toBe(0);
}
async function pkg(tx: any) { return (await tx.select().from(s.packages).where(eq(s.packages.id, 1509)))[0]; }

describe('intake-1203 conservative canonical and box schema', () => {
  it.each(['顺丰速运 SF5165080151171', '順豐速運　SF5165080151171', '順豐：sf5165080151171', 'SF EXPRESS SF5165080151171', '　SF5165080151171　'])('matches full known label %s', value => {
    expect(canonicalTrackingNumber(value)).toBe('SF5165080151171');
  });
  it.each(['5165080151171', 'SF5165080151171-1', 'SF5165080151171/2', 'SF5165080151171_A', 'prefix SF5165080151171', 'unknown SF5165080151171', '顺丰速运SF5165080151171', 'SF 5165080151171', 'SF51650801511710'])('does not match a partial/unknown/suffixed identifier %s', trackingNumber => {
    expect(selectTrackingCandidate([{ trackingNumber }], 'SF5165080151171')).toBeNull();
  });
  it('prefers exact and refuses same-level ambiguity across owners instead of first row', () => {
    const rows = [{ id: 1, trackingNumber: '顺丰速运 SF5165080151171' }, { id: 2, trackingNumber: 'SF5165080151171' }];
    expect(selectTrackingCandidate(rows, 'SF5165080151171')?.id).toBe(2);
    expect(() => selectTrackingCandidate(rows, 'sf5165080151171')).toThrow(/多筆/);
    expect(() => selectTrackingCandidate([{ trackingNumber: 'A' }, { trackingNumber: 'A' }], 'A')).toThrow(/多筆/);
  });
  it('permits zero through 200 ordered boxes including unmeasured, but rejects partial/overflow/legacy plus array', () => {
    expect(intakeBoxes({ boxes: [] })).toEqual([]);
    expect(intakeBoxes({ boxes: [{}, { weight: 4 }, { length: 10, width: 20, height: 30 }] }).map(b => b.boxNumber)).toEqual([1, 2, 3]);
    expect(intakeBoxes({ boxes: Array.from({ length: 200 }, () => ({})) })).toHaveLength(200);
    expect(() => intakeBoxes({ boxes: Array.from({ length: 201 }, () => ({})) })).toThrow();
    expect(() => intakeBoxes({ boxes: [{ length: 10 }] })).toThrow();
    expect(() => intakeBoxes({ boxes: [{ length: 1e200, width: 1e200, height: 1e200 }] })).toThrow();
    expect(() => intakeBoxes({ boxLength: 10 })).toThrow();
    expect(() => intakeBoxes({ boxes: [], boxWeight: 2 })).toThrow();
    expect(adminIntakeInput.parse(input()).updateMatchedProductName).toBeUndefined();
  });
});

describe.skipIf(process.env.INTAKE1203_LOCAL_PG_QA !== '1')('intake-1203 real tRPC / Drizzle / owned PostgreSQL 17.9', () => {
  beforeAll(async () => {
    if (process.env.DATABASE_URL) throw Error('GENERIC_DATABASE_URL_FORBIDDEN');
    mkdirSync(base, { recursive: true }); root = mkdtempSync(`${base}/pg17-owned-`); socket = mkdtempSync('/tmp/pgi1203-');
    const version = pg('postgres', ['--version']).trim(); expect(version).toMatch(/^postgres \(PostgreSQL\) 17\.9/);
    const port = randomInt(20000, 60000);
    pg('initdb', ['-D', `${root}/data`, '-U', 'ubuntu', '-A', 'trust', '--no-locale', '--encoding=UTF8']);
    pg('pg_ctl', ['-D', `${root}/data`, '-l', `${root}/postgres.log`, '-o', `-k ${socket} -p ${port} -c listen_addresses=''`, '-w', 'start']); started = true;
    pool = new Pool({ host: socket, port, user: 'ubuntu', database: 'postgres', ssl: false, max: 4, options: '-c statement_timeout=10000 -c lock_timeout=3000', connectionTimeoutMillis: 3000 });
    expect((await pool.query('SHOW listen_addresses')).rows[0].listen_addresses).toBe('');
    for (const table of tables) await pool.query(ddl(table));
    await pool.query('CREATE UNIQUE INDEX intake_tracking_unique ON packages ("trackingNumber")');
    db = drizzle(pool, { logger: { logQuery(query) { trace.push(query); } } });
    console.log('INTAKE1203_OWNED_PG17', JSON.stringify({ version, socket, port, listenAddresses: '', productionAccess: false, realProviderCalls: 0 }));
  }, 30000);
  afterAll(async () => {
    h.db = null;
    try { await pool?.end(); } finally {
      if (started) { pg('pg_ctl', ['-D', `${root}/data`, '-m', 'fast', '-w', 'stop']); started = false; copyFileSync(`${root}/postgres.log`, `${base}/postgres-last.log`); }
      if (socket) rmSync(socket, { recursive: true, force: true }); if (root) rmSync(root, { recursive: true, force: true });
      console.log('INTAKE1203_PG17_STOPPED_CLEANED');
    }
  });
  it.each([
    { userId: 10, trackingNumber: 'SF5165080151171', status: 'RECEIVED' },
    { userId: 11, trackingNumber: 'SF5165080151171', status: 'RECEIVED' },
    { userId: 10, trackingNumber: '　SF EXPRESS sf5165080151171　', status: 'RECEIVED' },
    { userId: 11, trackingNumber: '順豐：sf5165080151171', status: 'SHIPPED' },
    { userId: 10, trackingNumber: 'sf5165080151171', status: 'DELIVERED' },
  ])('known 1509/1510 collision %# retains lookup/photos but refuses all receive writes across owners/canonical/progress', async duplicate => localTest(async tx => {
    await tx.insert(s.packages).values({ id: 1510, productName: 'SYNTHETIC OLD DUPLICATE', warehouseId: 1, warehouseImages: ['w1', 'w2', 'w3'],
      sourceOrderId: 998, sourceOrderItemId: 999, ...duplicate });
    await tx.insert(s.packageBoxes).values({ packageId: 1510, boxNumber: 1, weight: 7 });
    await tx.insert(s.activityLogs).values({ action: 'CREATE_PACKAGE', targetId: '1510', userId: 30, userEmail: 'synthetic@invalid.test', details: 'synthetic existing intake audit' });
    const forecast = await caller().lookupForecasted({ trackingNumber: 'SF5165080151171' });
    expect(forecast).toMatchObject({ id: 1509, userId: 10, warehouseId: 1, quantity: 5, productImages: ['https://synthetic.invalid/forecast.jpg'], trackingNumber: '顺丰速运 SF5165080151171' });
    const before = await snapshot();
    await expect(caller().create(input({ matchForecastedUpdatedAt: forecast!.updatedAt.toISOString(), boxes: Array.from({ length: 48 }, () => ({ weight: 2 })), warehouseImages: ['synthetic-must-not-append'], note: 'must not change' })))
      .rejects.toMatchObject({ code: 'CONFLICT', message: '同物流已有入庫紀錄，請先核對原預報與已入庫包裹，不可再次入庫' });
    expect(await snapshot()).toEqual(before);
    expect(await tx.select().from(s.packages)).toHaveLength(2);
    expect(await tx.select().from(s.packageBoxes)).toHaveLength(1);
    expect(await tx.select().from(s.activityLogs)).toHaveLength(1);
  }));
  it('single forecast without collision retains original id/owner/details with 48 ordered boxes', async () => localTest(async tx => {
    const before = await pkg(tx);
    const result = await caller().create(input({ boxes: Array.from({ length: 48 }, (_, i) => ({ weight: i + 1 })), warehouseImages: ['synthetic-before', 'synthetic-after', 'synthetic-after'], note: 'warehouse note' }));
    expect(result).toEqual({ success: true, id: 1509 });
    const after = await pkg(tx);
    expect(after).toMatchObject({ ...before, status: 'RECEIVED', updatedAt: expect.any(Date), warehouseRemark: 'warehouse note', warehouseImages: ['synthetic-before', 'synthetic-after'], arrivedBoxesJson: expect.any(Array) });
    expect((await tx.select().from(s.packageBoxes)).map((b: any) => b.boxNumber)).toEqual(Array.from({ length: 48 }, (_, i) => i + 1));
    expect(after.arrivedBoxesJson).toHaveLength(48); expect((await tx.select().from(s.packages))).toHaveLength(1);
    expect((await tx.select().from(s.activityLogs))).toHaveLength(1);
    await unchanged(() => caller().create(input({ boxes: [{ weight: 9 }] })), 'CONFLICT');
  }));
  it.each(['-1', '/2', '_A', '0'])('allows fresh receive beside an existing distinct canonical suffix %s without changing that row', async suffix => localTest(async tx => {
    await tx.insert(s.packages).values({ id: 1510, trackingNumber: `順豐 SF5165080151171${suffix}`, productName: 'SYNTHETIC DISTINCT SUFFIX', userId: 11, warehouseId: 1, status: 'RECEIVED' });
    const [before] = await tx.select().from(s.packages).where(eq(s.packages.id, 1510));
    expect(await caller().create(input({ boxes: [{ weight: 2 }] }))).toEqual({ success: true, id: 1509 });
    expect((await tx.select().from(s.packages).where(eq(s.packages.id, 1510)))[0]).toEqual(before);
    expect(await tx.select().from(s.packageBoxes)).toHaveLength(1);
    expect(await tx.select().from(s.activityLogs)).toHaveLength(1);
  }));
  it.each([undefined, []])('omitted or empty warehouseImages %# preserves existing evidence, even an auto-filled different product name', async images => localTest(async tx => {
    await caller().create(input({ warehouseImages: images, boxes: [] }));
    expect(await pkg(tx)).toMatchObject({ warehouseImages: ['synthetic-before'], productName: 'SYNTHETIC FORECAST NAME', productImages: ['https://synthetic.invalid/forecast.jpg'], quantity: 5, productUrl: 'https://synthetic.invalid/item', modelNumber: 'SYNTHETIC-MODEL', spec: 'original spec' });
  }));
  it('only explicit managed name edit changes non-source name', async () => localTest(async tx => {
    await caller().create(input({ productName: 'Explicit reviewed name', updateMatchedProductName: true }));
    expect((await pkg(tx)).productName).toBe('Explicit reviewed name');
  }));
  it.each([{ matchForecastedId: undefined }, { userId: 11 }, { matchForecastedId: 999 }, { warehouseId: 2 }, { trackingNumber: 'SF5165080151171-1' }, { matchForecastedUpdatedAt: '2026-12-01T00:00:00Z' }])('fresh lookup forbids bypass/wrong owner/id/warehouse/tracking/stale %# without writes', async patch => localTest(async () => {
    await unchanged(() => caller().create(input(patch)));
  }));
  it.each([{ status: 'RECEIVED' }, { shipmentId: 888 }, { warehouseId: null }, { userId: 0 }, { sourceOrderId: 123, sourceOrderItemId: null }])('locked lifecycle/source/legacy %# fails closed without writes', async patch => localTest(async () => {
    await unchanged(() => caller().create(input()));
  }, patch));
  it('rejects ambiguous canonical across owners; exact lookup priority remains valid but duplicate create is still refused', async () => localTest(async tx => {
    await tx.insert(s.packages).values({ id: 1511, trackingNumber: '順豐 SF5165080151171', productName: 'SYNTHETIC OTHER MEMBER', userId: 11, warehouseId: 1, status: 'PENDING' });
    await unchanged(() => caller().lookupForecasted({ trackingNumber: 'SF5165080151171' }), 'CONFLICT');
    await unchanged(() => caller().create(input()), 'CONFLICT');
    expect((await caller().lookupForecasted({ trackingNumber: '顺丰速运 SF5165080151171' }))?.id).toBe(1509);
    const before = await snapshot();
    await expect(caller().create(input({ trackingNumber: '顺丰速运 SF5165080151171', boxes: [{ weight: 3 }] })))
      .rejects.toMatchObject({ code: 'CONFLICT', message: '同物流已有入庫紀錄，請先核對原預報與已入庫包裹，不可再次入庫' });
    expect(await snapshot()).toEqual(before);
  }));
  it('stale owner/status/tracking change after lookup cannot be used for receive', async () => localTest(async tx => {
    const original = await caller().lookupForecasted({ trackingNumber: 'SF5165080151171' });
    await tx.update(s.packages).set({ userId: 11, updatedAt: new Date() }).where(eq(s.packages.id, 1509));
    await unchanged(() => caller().create(input({ matchForecastedUpdatedAt: original!.updatedAt.toISOString() })), 'CONFLICT');
    await tx.update(s.packages).set({ userId: 10, status: 'RECEIVED' }).where(eq(s.packages.id, 1509));
    await unchanged(() => caller().create(input()), 'CONFLICT');
    await tx.update(s.packages).set({ status: 'PENDING', trackingNumber: 'SF-CHANGED' }).where(eq(s.packages.id, 1509));
    await unchanged(() => caller().create(input()), 'CONFLICT');
  }));
  it('persistent scope/inactive/revoked actors are checked, not request role=admin', async () => localTest(async tx => {
    await unchanged(() => caller(32).create(input()), 'FORBIDDEN');
    await tx.update(s.users).set({ isActive: false }).where(eq(s.users.id, 30));
    await unchanged(() => caller().create(input()), 'FORBIDDEN');
    await tx.update(s.users).set({ isActive: true, role: 'user', permissions: [] }).where(eq(s.users.id, 30));
    await unchanged(() => caller().create(input()), 'FORBIDDEN');
    expect(await caller(31).create(input())).toMatchObject({ id: 1509 });
  }));
  it('no silent partial box set: rejects existing boxes, incomplete and over-limit payloads atomically', async () => localTest(async tx => {
    await unchanged(() => caller().create(input({ boxes: [{ weight: 1 }, { length: 10 }] })), 'BAD_REQUEST');
    await unchanged(() => caller().create(input({ boxLength: 10 })), 'BAD_REQUEST');
    await unchanged(() => caller().create(input({ boxes: [], boxWeight: 2 })), 'BAD_REQUEST');
    await unchanged(() => caller().create(input({ boxes: Array.from({ length: 201 }, () => ({})) })), 'BAD_REQUEST');
    await tx.insert(s.packageBoxes).values({ packageId: 1509, boxNumber: 1, weight: 3 });
    await unchanged(() => caller().create(input({ boxes: [{ weight: 4 }] })), 'CONFLICT');
  }));
  it('new unmatched create handles zero/empty measurements and prevents canonical-equivalent replays', async () => localTest(async tx => {
    const result = await caller().create(input({ matchForecastedId: undefined, trackingNumber: 'SYNTHETIC-NEW-1', boxes: [{}, { length: 10, width: 20, height: 30 }] }));
    const [created] = await tx.select().from(s.packages).where(eq(s.packages.id, result.id));
    expect(created.arrivedBoxesJson).toEqual([{ boxNumber: 1, length: null, width: null, height: null, weight: null, cbm: null, type: 'pending_review' }, { boxNumber: 2, length: 10, width: 20, height: 30, weight: null, cbm: expect.closeTo(0.006, 6), type: 'pending_review' }]);
    await unchanged(() => caller().create(input({ matchForecastedId: undefined, trackingNumber: '順豐 SYNTHETIC-NEW-1', boxes: [{}] })), 'CONFLICT');
  }));
  it('allows a new unmatched suffixed package beside base forecast/received rows and preserves both', async () => localTest(async tx => {
    await tx.insert(s.packages).values({ id: 1510, trackingNumber: 'SF5165080151171', productName: 'SYNTHETIC BASE RECEIVED', userId: 11, warehouseId: 1, status: 'RECEIVED' });
    const before = await tx.select().from(s.packages).orderBy(s.packages.id);
    const result = await caller().create(input({ matchForecastedId: undefined, trackingNumber: 'SF5165080151171-1', boxes: [{ weight: 2 }] }));
    expect(result.id).not.toBe(1509); expect(result.id).not.toBe(1510);
    const after: s.Package[] = await tx.select().from(s.packages).orderBy(s.packages.id);
    expect(after.filter(row => row.id === 1509 || row.id === 1510)).toEqual(before);
    expect(after).toHaveLength(3);
    expect(await tx.select().from(s.packageBoxes)).toHaveLength(1);
    expect(await tx.select().from(s.activityLogs)).toHaveLength(1);
  }));
  it.each([0, 200])('accepts exactly %s boxes with contiguous numbers and one audit', async count => localTest(async tx => {
    await caller().create(input({ boxes: Array.from({ length: count }, () => ({ weight: 2 })) }));
    const rows = await tx.select().from(s.packageBoxes).orderBy(s.packageBoxes.boxNumber);
    expect(rows).toHaveLength(count);
    expect(rows.map((row: any) => row.boxNumber)).toEqual(Array.from({ length: count }, (_, i) => i + 1));
    expect((await pkg(tx)).arrivedBoxesJson).toEqual(count ? rows.map(({ packageId: _p, id: _id, remark: _r, createdAt: _c, updatedAt: _u, ...row }: any) => row) : null);
    expect(await tx.select().from(s.activityLogs)).toHaveLength(1);
  }));
  it.each([true, false])('middle box SQL failure rolls matched=%s package/images/partial boxes back', async matched => localTest(async tx => {
    await tx.execute(sql.raw(`CREATE FUNCTION intake1203_box_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW."boxNumber" = 23 THEN RAISE EXCEPTION 'SYNTHETIC_INTAKE_BOX_23_FAILURE'; END IF; RETURN NEW; END $$; CREATE TRIGGER intake1203_box_fail BEFORE INSERT ON package_boxes FOR EACH ROW EXECUTE FUNCTION intake1203_box_fail()`));
    await unchanged(() => caller().create(input({ matchForecastedId: matched ? 1509 : undefined, trackingNumber: matched ? 'SF5165080151171' : 'SYNTHETIC-BOX-MIDDLE-FAIL',
      warehouseImages: ['synthetic-failed'], boxes: Array.from({ length: 48 }, () => ({ weight: 2 })) })));
  }));
  it('valid source retains source name/photos/order and original parent-lock sequence; explicit rename/source reverse-link mismatch rejects', async () => localTest(async tx => {
    await tx.insert(s.mallOrders).values({ id: 71, orderNo: 'SYNTHETIC-MALL-INTAKE', userId: 10, idempotencyKey: 'local-intake-key', requestHash: 'a'.repeat(64), status: 'OPEN', paymentStatus: 'APPROVED', amount: '10', invoiceSnapshot: {} });
    await tx.insert(s.mallFulfillmentGroups).values({ id: 72, orderId: 71, deliveryMode: 'WAREHOUSE', warehouseId: 1, saleMode: 'IN_STOCK', warehouseSnapshot: { id: 1 }, status: 'FULFILLED', extraChargeStatus: 'NOT_REQUIRED' });
    await tx.insert(s.mallOrderItems).values({ id: 73, orderId: 71, groupId: 72, productId: 1, skuId: 1, quantity: 5, deliveryMode: 'WAREHOUSE', warehouseId: 1, saleMode: 'IN_STOCK', unitPrice: '10', lineTotal: '50',
      snapshot: { warehouse: { id: 1 }, productName: 'SYNTHETIC FORECAST NAME', skuCode: 'SYNTHETIC-MODEL', color: 'original spec' }, fulfilledAt: new Date('2026-11-01T00:00:00Z'), packageId: 1509, trackingNumber: '顺丰速运 SF5165080151171' });
    const before = { order: await tx.select().from(s.mallOrders), group: await tx.select().from(s.mallFulfillmentGroups), item: await tx.select().from(s.mallOrderItems) };
    await unchanged(() => caller().create(input({ updateMatchedProductName: true })), 'BAD_REQUEST');
    await tx.update(s.mallOrderItems).set({ packageId: 999 }).where(eq(s.mallOrderItems.id, 73));
    await unchanged(() => caller().create(input()), 'CONFLICT');
    await tx.update(s.mallOrderItems).set({ packageId: 1509 }).where(eq(s.mallOrderItems.id, 73));
    trace.length = 0;
    await caller().create(input({ boxes: [{ weight: 4 }] }));
    const index = (fragment: string) => trace.findIndex(q => q.includes(fragment) && q.includes('for update'));
    expect(index('from "mall_orders"')).toBeGreaterThanOrEqual(0);
    expect(index('from "mall_fulfillment_groups"')).toBeGreaterThan(index('from "mall_orders"'));
    expect(index('from "mall_order_items"')).toBeGreaterThan(index('from "mall_fulfillment_groups"'));
    expect(index('from "warehouses"')).toBeGreaterThan(index('from "mall_order_items"'));
    expect(index('from "packages"')).toBeGreaterThan(index('from "warehouses"'));
    expect({ order: await tx.select().from(s.mallOrders), group: await tx.select().from(s.mallFulfillmentGroups), item: await tx.select().from(s.mallOrderItems) }).toEqual(before);
    expect(await pkg(tx)).toMatchObject({ sourceOrderId: 71, sourceOrderItemId: 73, productName: 'SYNTHETIC FORECAST NAME', quantity: 5, productImages: ['https://synthetic.invalid/forecast.jpg'] });
  }, { sourceOrderId: 71, sourceOrderItemId: 73 }));
  it('two real concurrent matched intake transactions cannot repeat or partially append boxes', async () => {
    try {
      await db.transaction(tx => fixture(tx)); h.db = db;
      const results = await Promise.allSettled([caller().create(input({ boxes: Array.from({ length: 48 }, () => ({ weight: 3 })) })), caller().create(input({ boxes: [{ weight: 9 }] }))]);
      expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
      expect(results.filter(r => r.status === 'rejected')).toHaveLength(1);
      const current = await pkg(db), rows = await db.select().from(s.packageBoxes);
      expect([1, 48]).toContain(rows.length); expect(current.arrivedBoxesJson).toHaveLength(rows.length);
      expect(rows.map(row => row.boxNumber)).toEqual(Array.from({ length: rows.length }, (_, i) => i + 1));
      expect(await db.select().from(s.activityLogs)).toHaveLength(1);
    } finally { h.db = null; await pool!.query(`TRUNCATE ${tables.map(t => `"${getTableConfig(t).name}"`).join(',')} RESTART IDENTITY CASCADE`); }
  });
  it.each([true, false])('late SQL audit failure rolls matched=%s package/photos/boxes/snapshot back together', async matched => localTest(async tx => {
    await tx.execute(sql.raw(`CREATE FUNCTION intake1203_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'SYNTHETIC_INTAKE_AUDIT_FAILURE'; END $$; CREATE TRIGGER intake1203_fail BEFORE INSERT ON activity_logs FOR EACH ROW EXECUTE FUNCTION intake1203_fail()`));
    await unchanged(() => caller().create(input({ matchForecastedId: matched ? 1509 : undefined, trackingNumber: matched ? 'SF5165080151171' : 'SYNTHETIC-AUDIT-FAIL', boxes: [{ weight: 2 }, {}], warehouseImages: ['synthetic-failed'] })));
  }));
});

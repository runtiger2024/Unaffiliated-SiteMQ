import { randomInt } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, copyFileSync, rmSync, existsSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { eq, inArray, SQL, sql } from 'drizzle-orm';
import { getTableConfig, PgDialect } from 'drizzle-orm/pg-core';
import * as s from '../drizzle/schema';

const h = vi.hoisted(() => ({ db: null as any, staleRead: null as any, providerCalls: 0, forbidden: () => { throw Error('PENDING1207_UNCONFIGURED_OR_PROVIDER_IO_FORBIDDEN'); } }));
vi.mock('./db', async original => {
  const real = await original<typeof import('./db')>();
  return { ...real, getDb: async () => h.db ?? h.forbidden(), withTransaction: async (fn: any) => h.db ? h.db.transaction(fn) : h.forbidden(),
    getPackageById: async (id: number) => { if (h.staleRead) { const row = h.staleRead; h.staleRead = null; return row; } return (await h.db.select().from(s.packages).where(eq(s.packages.id, id)))[0]; },
    getPackagesByIds: async (ids: number[]) => h.db.select().from(s.packages).where(inArray(s.packages.id, ids)),
    getUserById: async (id: number) => (await h.db.select().from(s.users).where(eq(s.users.id, id)))[0],
    getUserPermissions: async (id: number) => (await h.db.select().from(s.users).where(eq(s.users.id, id)))[0]?.permissions ?? [],
    listPackagesByUser: (id: number, opts: any) => real.packageListTestHelpers.query(h.db, id, opts),
    getUserAdminRoles: async () => [], getAdminUsersWithLine: async () => [],
  };
});
vi.mock('./db/core', () => ({ getDb: async () => h.db ?? h.forbidden(), withTransaction: async (fn: any) => h.db ? h.db.transaction(fn) : h.forbidden() }));
vi.mock('./_core/env', () => ({ ENV: {} }));
vi.mock('./linePush', () => ({ sendLinePush: async () => { h.providerCalls++; h.forbidden(); }, writePushLog: h.forbidden, getSiteUrl: h.forbidden }));
vi.mock('./services/clientFeatureFlags', () => ({ getClientPaymentFeatureFlags: async () => ({ walletEnabled: true, ecpayEnabled: true, newebpayEnabled: true, sinopacEnabled: true }) }));
import { packagesRouter as adminPackages } from './routers/admin/packages';
import { packagesRouter as customerPackages } from './routers/packages';
import { shipmentsRouter } from './routers/shipments';
import { router } from './_core/trpc';
import { requestInformationInput, requestInformationTx, reviewClaimTx, getClaimHistory } from './services/claimQueue';
import { updateAdminPackageSourceSafe } from './services/packageSourceSafety';
import { lockShipmentWarehousePackages, updatePackageAtWarehouse, updatePackagesAtWarehouse } from './services/warehouses';
import { packageListTestHelpers } from './db';
import { shippablePackagePredicate } from './services/packageStatus';
import { isShippablePackageStatus } from '../shared/packageStatus';

const routes = router({ admin: router({ packages: adminPackages }), packages: customerPackages, shipments: shipmentsRouter });
const caller = (id = 30, role = 'admin') => routes.createCaller({ user: { id, role, isActive: true, email: 'synthetic@invalid.test' }, req: { headers: {} }, res: {} } as any);
const base = '/home/ubuntu/reports/pkg-pending-info-20261207-0946/tests/pending-info-1207-pg';
const pgBin = process.env.PIGGY_LOCAL_PG17_BIN ?? '/home/ubuntu/reports/warehouse-fix-20261127-1452/tests/pg17-toolchain/installed/bin';
const safeEnv = { HOME: '/home/ubuntu', PATH: '/usr/bin:/bin', LD_LIBRARY_PATH: `${pgBin}/../lib`, LANG: 'C.UTF-8' };
const pg = (cmd: string, args: string[]) => execFileSync(`${pgBin}/${cmd}`, args, { env: safeEnv, encoding: 'utf8', timeout: 30000 });
let pool: Pool | undefined, db: ReturnType<typeof drizzle>, root = '', socket = '', started = false;
const ownedClientClosed: Promise<void>[] = [];
const trace: string[] = [];
const tables = [s.users, s.warehouses, s.packages, s.packageBoxes, s.activityLogs, s.adminRoles, s.adminRoleAssignments, s.mallOrders, s.mallOrderItems, s.mallFulfillmentGroups,
  s.systemSettings, s.packageClaimSubmissionReceipts, s.linePushLogs, s.shipments, s.wallets, s.transactions, s.payments];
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
const at = new Date('2026-12-01T00:00:00Z');
const info = (extra: any = {}) => ({ packageId: 1207, requestId: 'pending1207_request_0001', expectedRevision: 4, ...extra });
const submission = (extra: any = {}) => ({ packageId: 1207, requestId: 'pending1207_submit_0001', expectedRevision: 5, productName: 'Synthetic completed description', quantity: 2,
  productUrl: 'synthetic.invalid/completed', billingCategory: 'general' as const, ...extra });
const approval = (extra: any = {}) => ({ packageId: 1207, requestId: 'pending1207_approve_0001', expectedRevision: 6, action: 'approve', billingCategory: 'configured_desk', ...extra });
async function fixture(tx: any, patch: any = {}) {
  await tx.insert(s.users).values([{ id: 10, openId: 'SYNTHETIC-PENDING1207-OWNER', role: 'user', isActive: true },
    { id: 11, openId: 'SYNTHETIC-PENDING1207-OTHER', role: 'user', isActive: true },
    { id: 30, openId: 'SYNTHETIC-PENDING1207-ADMIN', role: 'admin', isActive: true },
    { id: 31, openId: 'SYNTHETIC-PENDING1207-PACKAGES', role: 'user', isActive: true, permissions: ['packages', 'warehouse_scope:1'] },
    { id: 32, openId: 'SYNTHETIC-PENDING1207-ADMIN2', role: 'admin', isActive: true }]);
  await tx.insert(s.warehouses).values([{ id: 1, code: 'SYNTHETIC1207', name: 'Synthetic original warehouse', recipient: 'Synthetic', phone: '0', address: 'local only', isActive: true },
    { id: 2, code: 'SYNTHETICOTHER', name: 'Synthetic other warehouse', recipient: 'Synthetic', phone: '0', address: 'local only', isActive: true }]);
  await tx.insert(s.systemSettings).values({ key: 'rates_config', value: rates });
  const boxes = [1, 2].map(boxNumber => ({ packageId: 1207, boxNumber, type: 'general', length: 10, width: 20, height: 30, weight: boxNumber, cbm: 0.006 }));
  await tx.insert(s.packages).values({ id: 1207, trackingNumber: 'SYNTHETIC-PENDING1207-1207', productName: 'Synthetic original incomplete', quantity: 2, userId: 10, warehouseId: 1,
    status: 'RECEIVED', claimReviewStatus: 'approved', claimInfoRevision: 4, billingCategory: 'general', totalCalculatedFee: 123.5,
    productImages: ['https://synthetic.invalid/product-before'], warehouseImages: ['https://synthetic.invalid/warehouse-before'], warehouseThumbnails: ['https://synthetic.invalid/thumbnail-before'],
    note: 'original note', warehouseRemark: 'original warehouse note', claimProof: 'original proof', claimInfoReviewedAt: at, claimReviewedBy: 30,
    arrivedBoxesJson: boxes.map(({ packageId: _id, ...b }) => b), createdAt: at, updatedAt: at, ...patch });
  await tx.insert(s.packageBoxes).values(boxes);
  await tx.insert(s.wallets).values({ userId: 10, balance: '900', points: 55 });
}
async function pkg(tx: any = h.db) { return (await tx.select().from(s.packages).where(eq(s.packages.id, 1207)))[0]; }
async function snapshot() { const out: any = {}; for (const table of tables) out[getTableConfig(table).name] = await h.db.select().from(table).orderBy(sql`1`); return out; }
async function unchanged(fn: () => Promise<any>, code?: string) { const before = await snapshot(); if (code) await expect(fn()).rejects.toMatchObject({ code }); else await expect(fn()).rejects.toThrow(); expect(await snapshot()).toEqual(before); }
const rollback = new Error('PENDING1207_EXPECTED_OUTER_ROLLBACK');
async function localTest(fn: (tx: any) => Promise<void>, patch: any = {}) {
  try { await db.transaction(async tx => { h.db = tx; await fixture(tx, patch); await fn(tx); throw rollback; }); }
  catch (e) { if (e !== rollback) throw e; }
  finally { h.db = null; h.staleRead = null; }
  expect((await pool!.query('SELECT count(*)::int AS n FROM packages')).rows[0].n).toBe(0);
  expect(h.providerCalls).toBe(0);
}
const shippingKernel = (tx: any) => lockShipmentWarehousePackages(tx, [1207], 10, 1, 1);
async function blockedReady(tx: any) {
  const row = await pkg(tx); expect(isShippablePackageStatus(row)).toBe(false);
  expect(await tx.select().from(s.packages).where(shippablePackagePredicate())).toHaveLength(0);
  expect((await packageListTestHelpers.query(tx, 10, { quickFilter: 'ready_to_ship' })).total).toBe(0);
  await unchanged(() => shippingKernel(tx), 'CONFLICT');
  await unchanged(() => caller(10, 'user').shipments.preview({ packageIds: [1207] } as any), 'BAD_REQUEST');
  for (const paymentMethod of ['WALLET', 'TRANSFER', 'ECPAY_CREDIT']) await unchanged(() => caller(10, 'user').shipments.create({ packageIds: [1207], warehouseId: 1,
    recipientName: 'Synthetic', phone: '0900000000', shippingAddress: 'Synthetic address', idNumber: 'SYNTHETIC', paymentMethod, disclaimerAgreed: true } as any), 'BAD_REQUEST');
}
async function cleanup() {
  h.db = null; h.staleRead = null;
  try {
    await pool?.end();
    // pg-pool may resolve end() before the client's socket emits its actual end.
    // Do not stop PostgreSQL while any owned connection is still closing.
    await Promise.all(ownedClientClosed);
  } finally {
    if (started) { pg('pg_ctl', ['-D', `${root}/data`, '-m', 'fast', '-w', 'stop']); started = false; copyFileSync(`${root}/postgres.log`, `${base}/postgres-last.log`); }
    if (root && existsSync(`${root}/data/postmaster.pid`)) throw Error('OWNED_PENDING1207_PG17_STILL_RUNNING');
    if (socket) rmSync(socket, { recursive: true, force: true }); if (root) rmSync(root, { recursive: true, force: true });
    console.log('PENDING1207_PG17_STOPPED_CLEANED');
  }
}

describe('pending-info-1207 strict dedicated input and status eligibility', () => {
  it('dedicated input cannot carry edits, owner, warehouse, boxes or financial flags', () => {
    expect(requestInformationInput.parse(info())).toEqual(info());
    for (const patch of [{ userId: 11 }, { warehouseId: 2 }, { productImages: [] }, { totalCalculatedFee: 0 }, { billingCategory: 'general' }, { status: 'RECEIVED' }, { ids: [1207] }]) expect(() => requestInformationInput.parse(info(patch))).toThrow();
    for (const patch of [{ requestId: '' }, { expectedRevision: undefined }, { expectedRevision: 2147483647 }, { packageId: -1 }]) expect(() => requestInformationInput.parse(info(patch))).toThrow();
  });
  it.each(['PENDING_INFO', 'PENDING_REVIEW'])('approved/priced %s still cannot become payment or packing ready', status => {
    expect(isShippablePackageStatus({ status, userId: 10, billingCategory: 'general', claimReviewStatus: 'approved', arrivedBoxesJson: [{ type: 'general' }] })).toBe(false);
  });
});

describe.skipIf(process.env.PENDING1207_LOCAL_PG_QA !== '1')('pending-info-1207 real tRPC / Drizzle / owned PostgreSQL 17.9', () => {
  beforeAll(async () => {
    if (process.env.DATABASE_URL) throw Error('GENERIC_DATABASE_URL_FORBIDDEN');
    mkdirSync(base, { recursive: true }); root = mkdtempSync(`${base}/pg17-owned-`); socket = mkdtempSync('/tmp/pgpending1207-');
    const version = pg('postgres', ['--version']).trim(); expect(version).toBe('postgres (PostgreSQL) 17.9');
    let port = randomInt(20000, 55000); if (port === 55627) port = 55001;
    try {
      pg('initdb', ['-D', `${root}/data`, '-U', 'ubuntu', '-A', 'trust', '--no-locale', '--encoding=UTF8']);
      pg('pg_ctl', ['-D', `${root}/data`, '-l', `${root}/postgres.log`, '-o', `-k ${socket} -p ${port} -c listen_addresses=''`, '-w', 'start']); started = true;
      pool = new Pool({ host: socket, port, user: 'ubuntu', database: 'postgres', ssl: false, max: 4, options: '-c statement_timeout=10000 -c lock_timeout=3000', connectionTimeoutMillis: 3000 });
      pool.on('connect', client => {
        ownedClientClosed.push(new Promise<void>(resolve => client.once('end', resolve)));
      });
      expect((await pool.query('SHOW listen_addresses')).rows[0].listen_addresses).toBe('');
      for (const table of tables) await pool.query(ddl(table));
      await pool.query('CREATE UNIQUE INDEX pending1207_receipt_unique ON package_claim_submission_receipts ("packageId", "userId", "requestId")');
      db = drizzle(pool, { logger: { logQuery(query) { trace.push(query); } } });
      console.log('PENDING1207_OWNED_PG17', JSON.stringify({ version, socket, port, listenAddresses: '', productionAccess: false, realProviderCalls: 0 }));
    } catch (e) { await cleanup(); throw e; }
  }, 30000);
  afterAll(cleanup, 30000);

  it.each(['PENDING', 'RECEIVED', 'ARRIVED'])('ordinary %s -> pending info -> customer submission -> review approval retains original data and financial state', async status => localTest(async tx => {
    const before = await pkg(tx), boxes = await tx.select().from(s.packageBoxes), wallet = await tx.select().from(s.wallets); trace.length = 0;
    const result = await caller().admin.packages.requestInformation(info());
    expect(result).toMatchObject({ success: true, replayed: false, revision: 5, status: 'PENDING_INFO', packageId: 1207 });
    const pending = await pkg(tx);
    expect(pending).toMatchObject({ ...before, status: 'PENDING_INFO', claimReviewStatus: 'pending_info', claimInfoRevision: 5, claimRequestedAt: expect.any(Date),
      claimInfoSubmittedAt: null, claimInfoReviewedAt: null, claimReviewedBy: null, claimPublicRejectReason: null, updatedAt: expect.any(Date) });
    expect(await tx.select().from(s.packageBoxes)).toEqual(boxes); expect(await tx.select().from(s.wallets)).toEqual(wallet);
    expect((await caller(10, 'user').packages.list({ quickFilter: 'pending_info' })).data.map(p => p.id)).toEqual([1207]);
    const index = (part: string) => trace.findIndex(q => q.includes(part) && q.includes('for update'));
    expect(index('from "warehouses"')).toBeLessThan(index('from "packages"'));
    expect(trace.some(q => q.includes('update "packages"') && q.includes('"claimInfoRevision" =') && /where.*"id" =.*and.*"claimInfoRevision" =/.test(q))).toBe(true);
    await blockedReady(tx);
    const committed = await snapshot(); expect(await caller().admin.packages.requestInformation(info())).toMatchObject({ replayed: true, revision: 5 }); expect(await snapshot()).toEqual(committed);
    await unchanged(() => caller().admin.packages.requestInformation(info({ expectedRevision: 5 })), 'CONFLICT');
    const submit = await caller(10, 'user').packages.submitClaimInfo(submission()); expect(submit).toMatchObject({ revision: 6, replayed: false });
    expect(await pkg(tx)).toMatchObject({ status: 'PENDING_REVIEW', claimReviewStatus: 'pending_review', userId: 10, warehouseId: 1, productImages: before.productImages, warehouseImages: before.warehouseImages, totalCalculatedFee: before.totalCalculatedFee });
    await blockedReady(tx);
    await unchanged(() => caller().admin.packages.update({ id: 1207, status: 'RECEIVED', requestId: 'pending1207_bypass_0001', expectedRevision: 6 }), 'BAD_REQUEST');
    const submitted = await snapshot(); expect(await caller(10, 'user').packages.submitClaimInfo(submission())).toMatchObject({ replayed: true, revision: 6 }); expect(await snapshot()).toEqual(submitted);
    const receipt = await caller(10, 'user').packages.claimInfoReceipt({ packageId: 1207, requestId: submission().requestId }); expect(receipt).toBeTruthy();
    const approved = await tx.transaction(inner => reviewClaimTx(inner, 30, approval())); expect(approved).toMatchObject({ revision: 7, status: 'RECEIVED' });
    const final = await pkg(tx); expect(final).toMatchObject({ status: 'RECEIVED', claimReviewStatus: 'approved', billingCategory: 'configured_desk', userId: 10, warehouseId: 1, productImages: before.productImages,
      warehouseImages: before.warehouseImages, totalCalculatedFee: before.totalCalculatedFee, claimProof: before.claimProof });
    expect(await shippingKernel(tx)).toHaveLength(1); expect(isShippablePackageStatus(final)).toBe(true);
    expect((await tx.select().from(s.packageBoxes)).map(b => b.type)).toEqual(['configured_desk', 'configured_desk']);
    expect(await tx.select().from(s.wallets)).toEqual(wallet); expect(await tx.select().from(s.transactions)).toHaveLength(0); expect(await tx.select().from(s.payments)).toHaveLength(0);
    const history = await getClaimHistory(1207, 30); expect(history.events.map(e => e.action)).toEqual(['REQUEST_PACKAGE_INFORMATION', 'CLAIM_INFO_SUBMITTED', 'APPROVE_CLAIM_REVIEW']);
    expect(await tx.select().from(s.packageClaimSubmissionReceipts)).toHaveLength(1);
  }, { status }));
  it('historical null review is not automatically approved; request opens a genuine pending-info review cycle', async () => localTest(async tx => {
    expect((await pkg(tx)).claimReviewStatus).toBeNull();
    await caller().admin.packages.requestInformation(info());
    expect(await pkg(tx)).toMatchObject({ status: 'PENDING_INFO', claimReviewStatus: 'pending_info', claimInfoRevision: 5 });
    await blockedReady(tx);
  }, { claimReviewStatus: null }));
  it.each(['PENDING_INFO', 'PENDING_REVIEW'])('real DB %s with previously approved billing and priced boxes still cannot pay or pack', async status => localTest(async tx => {
    expect(await pkg(tx)).toMatchObject({ claimReviewStatus: 'approved', billingCategory: 'general', totalCalculatedFee: 123.5 });
    await blockedReady(tx);
  }, { status }));

  it.each(['UNCLAIMED', 'PENDING_INFO', 'PENDING_REVIEW', 'IN_SHIPMENT', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'LOST', 'RETURNED'])('request information cannot reset immutable active or terminal %s', async status => localTest(async () => {
    await unchanged(() => caller().admin.packages.requestInformation(info()));
  }, { status }));
  it.each([{ userId: 0 }, { userId: 999 }, { warehouseId: null }, { warehouseId: 999 }, { shipmentId: 55 }, { claimReviewStatus: 'pending_review' }, { claimReviewStatus: 'rejected' }, { claimInfoRevision: 2147483647 }, { sourceOrderId: 71, sourceOrderItemId: null }])('owner/warehouse/shipment/review/source/revision %# fail closed without writes', async patch => localTest(async () => {
    await unchanged(() => caller().admin.packages.requestInformation(info()));
  }, patch));
  it('persistent full admin, active original warehouse and active original member are mandatory, not request role', async () => localTest(async tx => {
    await unchanged(() => caller(10, 'user').admin.packages.requestInformation(info()), 'FORBIDDEN');
    await unchanged(() => caller(31, 'user').admin.packages.requestInformation(info()), 'FORBIDDEN');
    await tx.update(s.users).set({ role: 'user', permissions: [] }).where(eq(s.users.id, 30)); await unchanged(() => caller().admin.packages.requestInformation(info()), 'FORBIDDEN');
    await tx.update(s.users).set({ role: 'admin', isActive: false }).where(eq(s.users.id, 30)); await unchanged(() => caller().admin.packages.requestInformation(info()), 'FORBIDDEN');
    await tx.update(s.users).set({ isActive: true }).where(eq(s.users.id, 30));
    await tx.update(s.warehouses).set({ isActive: false }).where(eq(s.warehouses.id, 1)); await unchanged(() => caller().admin.packages.requestInformation(info()), 'BAD_REQUEST');
    await tx.update(s.warehouses).set({ isActive: true }).where(eq(s.warehouses.id, 1));
    await tx.update(s.users).set({ isActive: false }).where(eq(s.users.id, 10)); await unchanged(() => caller().admin.packages.requestInformation(info()), 'PRECONDITION_FAILED');
  }));
  it('valid source mall package stays governed by source order and cannot enter supplementation claim flow', async () => localTest(async tx => {
    await tx.insert(s.mallOrders).values({ id: 71, orderNo: 'SYNTHETIC-MALL1207', userId: 10, idempotencyKey: 'local-pending1207-key', requestHash: 'a'.repeat(64), status: 'OPEN', paymentStatus: 'APPROVED', amount: '10', invoiceSnapshot: {} });
    await tx.insert(s.mallFulfillmentGroups).values({ id: 72, orderId: 71, deliveryMode: 'WAREHOUSE', warehouseId: 1, saleMode: 'IN_STOCK', warehouseSnapshot: { id: 1 }, status: 'FULFILLED', extraChargeStatus: 'NOT_REQUIRED' });
    await tx.insert(s.mallOrderItems).values({ id: 73, orderId: 71, groupId: 72, productId: 1, skuId: 1, quantity: 2, deliveryMode: 'WAREHOUSE', warehouseId: 1, saleMode: 'IN_STOCK', unitPrice: '10', lineTotal: '20',
      snapshot: { warehouse: { id: 1 }, productName: 'Synthetic original incomplete', skuCode: 'SYN-MODEL', color: 'SYN-SPEC' }, fulfilledAt: at, packageId: 1207, trackingNumber: 'SYNTHETIC-PENDING1207-1207' });
    await unchanged(() => caller().admin.packages.requestInformation(info()), 'BAD_REQUEST');
    await unchanged(() => caller().admin.packages.update({ id: 1207, status: 'PENDING_INFO' }), 'PRECONDITION_REQUIRED');
    await unchanged(() => caller().admin.packages.batchUpdateStatus({ ids: [1207], status: 'PENDING_INFO' }), 'PRECONDITION_REQUIRED');
  }, { sourceOrderId: 71, sourceOrderItemId: 73, modelNumber: 'SYN-MODEL', spec: 'SYN-SPEC' }));
  it.each(['UNCLAIMED', 'PENDING_INFO', 'PENDING_REVIEW'])('generic and batch cannot start %s without dedicated single CAS operation', async status => localTest(async () => {
    await unchanged(() => caller().admin.packages.update({ id: 1207, status }), 'PRECONDITION_REQUIRED');
    await unchanged(() => caller().admin.packages.batchUpdateStatus({ ids: [1207], status }), 'PRECONDITION_REQUIRED');
    await unchanged(() => updateAdminPackageSourceSafe(1207, { status }), 'PRECONDITION_REQUIRED');
    await unchanged(() => updatePackageAtWarehouse(1207, 1, { status }, { id: 30 }), 'PRECONDITION_REQUIRED');
    await unchanged(() => updatePackagesAtWarehouse([1207], 1, { status }, { id: 30 }), 'PRECONDITION_REQUIRED');
  }));
  it('stale ordinary router read cannot overwrite new pending info owner/status/evidence/financial flags', async () => localTest(async tx => {
    const stale = await pkg(tx); await caller().admin.packages.requestInformation(info());
    for (const patch of [{ status: 'RECEIVED' }, { status: 'RETURNED', billingCategory: 'configured_desk', totalCalculatedFee: 0 }, { warehouseId: 1, billingCategory: 'configured_desk' }, { productName: 'stale overwrite' }]) {
      h.staleRead = stale; await unchanged(() => caller().admin.packages.update({ id: 1207, ...patch }));
    }
    await unchanged(() => updateAdminPackageSourceSafe(1207, { status: 'RETURNED', totalCalculatedFee: 0 }), 'PRECONDITION_REQUIRED');
    await unchanged(() => updatePackagesAtWarehouse([1207], 1, { billingCategory: 'configured_desk' }, { id: 30 }), 'PRECONDITION_REQUIRED');
  }));
  it('existing active edit stays evidence-only; customer submit cannot change owner/warehouse/boxes or bypass required evidence', async () => localTest(async tx => {
    await caller().admin.packages.requestInformation(info());
    for (const patch of [{ userId: 11 }, { warehouseId: 2 }, { status: 'RECEIVED' }, { billingCategory: 'configured_desk' }, { totalCalculatedFee: 0 }]) await unchanged(() => caller().admin.packages.update({ id: 1207, requestId: 'pending1207_edit_bad', expectedRevision: 5, ...patch }), 'BAD_REQUEST');
    await unchanged(() => caller(11, 'user').packages.submitClaimInfo(submission()), 'FORBIDDEN');
    await unchanged(() => caller(10, 'user').packages.submitClaimInfo(submission({ expectedRevision: 4 })), 'CONFLICT');
    await unchanged(() => caller(10, 'user').packages.submitClaimInfo(submission({ productUrl: '', productImages: [] })), 'BAD_REQUEST');
    const before = await pkg(tx); await caller().admin.packages.update({ id: 1207, requestId: 'pending1207_edit_good', expectedRevision: 5, productUrl: 'synthetic.invalid/new-evidence' });
    expect(await pkg(tx)).toMatchObject({ ...before, productUrl: 'https://synthetic.invalid/new-evidence', claimInfoRevision: 6, updatedAt: expect.any(Date) });
    await unchanged(() => caller(10, 'user').packages.submitClaimInfo(submission()), 'CONFLICT');
  }));
  it('late audit SQL failure rolls requested state, CAS and receipt back atomically', async () => localTest(async tx => {
    await tx.execute(sql.raw(`CREATE FUNCTION pending1207_audit_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action='REQUEST_PACKAGE_INFORMATION' THEN RAISE EXCEPTION 'SYNTHETIC_PENDING1207_AUDIT_FAILURE'; END IF; RETURN NEW; END $$; CREATE TRIGGER pending1207_audit_fail BEFORE INSERT ON activity_logs FOR EACH ROW EXECUTE FUNCTION pending1207_audit_fail()`));
    await unchanged(() => caller().admin.packages.requestInformation(info()));
  }));
  it('actual zero-row revision CAS cannot emit a successful request or audit', async () => localTest(async tx => {
    await tx.execute(sql.raw(`CREATE FUNCTION pending1207_cas_zero() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NULL; END $$; CREATE TRIGGER pending1207_cas_zero BEFORE UPDATE ON packages FOR EACH ROW EXECUTE FUNCTION pending1207_cas_zero()`));
    await unchanged(() => caller().admin.packages.requestInformation(info()), 'CONFLICT');
  }));
  it('existing original submission receipt and proof survive a new information cycle', async () => localTest(async tx => {
    await tx.insert(s.packageClaimSubmissionReceipts).values({ packageId: 1207, userId: 10, requestId: 'pending1207_original_receipt', payloadHash: 'a'.repeat(64), resultRevision: 2, submittedAt: at });
    const before = await tx.select().from(s.packageClaimSubmissionReceipts);
    await caller().admin.packages.requestInformation(info());
    expect(await tx.select().from(s.packageClaimSubmissionReceipts)).toEqual(before);
    expect((await pkg(tx)).claimProof).toBe('original proof');
  }));
  it('late submission receipt SQL failure rolls submitted state, CAS and audit back atomically', async () => localTest(async tx => {
    await caller().admin.packages.requestInformation(info());
    await tx.execute(sql.raw(`CREATE FUNCTION pending1207_receipt_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'SYNTHETIC_PENDING1207_RECEIPT_FAILURE'; END $$; CREATE TRIGGER pending1207_receipt_fail BEFORE INSERT ON package_claim_submission_receipts FOR EACH ROW EXECUTE FUNCTION pending1207_receipt_fail()`));
    await unchanged(() => caller(10, 'user').packages.submitClaimInfo(submission()));
  }));
  it('two concurrent real request-information writers produce one revision and one receipt/audit', async () => {
    try {
      await db.transaction(tx => fixture(tx)); h.db = db;
      const results = await Promise.allSettled([caller().admin.packages.requestInformation(info()), caller(32).admin.packages.requestInformation(info({ requestId: 'pending1207_other_0001' }))]);
      expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1); expect(results.filter(r => r.status === 'rejected')).toHaveLength(1);
      expect(await pkg(db)).toMatchObject({ status: 'PENDING_INFO', claimInfoRevision: 5, userId: 10, totalCalculatedFee: 123.5 }); expect(await db.select().from(s.activityLogs)).toHaveLength(1);
    } finally { h.db = null; await pool!.query(`TRUNCATE ${tables.map(t => `"${getTableConfig(t).name}"`).join(',')} RESTART IDENTITY CASCADE`); }
  });
  it('real locked request-information commit wins over a waiting stale ordinary write', async () => {
    let release!: () => void, locked!: () => void;
    const hold = new Promise<void>(r => { release = r; }), acquired = new Promise<void>(r => { locked = r; });
    try {
      await db.transaction(tx => fixture(tx)); h.db = db;
      const first = db.transaction(async tx => { const result = await requestInformationTx(tx, 30, info()); locked(); await hold; return result; });
      await acquired; const stale = await pkg(db); expect(stale.status).toBe('RECEIVED');
      trace.length = 0; const staleWrite = updateAdminPackageSourceSafe(1207, { status: 'RETURNED', billingCategory: 'configured_desk', totalCalculatedFee: 0 });
      const rejected = expect(staleWrite).rejects.toMatchObject({ code: 'PRECONDITION_REQUIRED' });
      await new Promise<void>((resolve, reject) => { const deadline = Date.now() + 2000; const check = () => { if (trace.some(q => q.includes('from "packages"') && q.includes('for update'))) resolve(); else if (Date.now() > deadline) reject(Error('WAITING_PACKAGE_LOCK_NOT_OBSERVED')); else setTimeout(check, 10); }; check(); });
      release(); expect(await first).toMatchObject({ revision: 5 }); await rejected;
      expect(await pkg(db)).toMatchObject({ status: 'PENDING_INFO', billingCategory: 'general', totalCalculatedFee: 123.5, claimInfoRevision: 5 }); expect(await db.select().from(s.activityLogs)).toHaveLength(1);
    } finally { release?.(); h.db = null; await pool!.query(`TRUNCATE ${tables.map(t => `"${getTableConfig(t).name}"`).join(',')} RESTART IDENTITY CASCADE`); }
  });
});

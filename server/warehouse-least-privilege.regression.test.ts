import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { eq } from 'drizzle-orm';
import { getTableConfig } from 'drizzle-orm/pg-core';
import * as s from '../drizzle/schema';

// Only the database boundary is substituted. Product router, services, local store
// authenticate, global adminProcedure and payment guards are imported unchanged.
const h = vi.hoisted(() => ({ getDb: vi.fn(), permissions: vi.fn(), transaction: vi.fn(), package: vi.fn(), user: vi.fn() }));
vi.mock('./db', async original => ({
  ...await original<typeof import('./db')>(), getDb: h.getDb,
  getUserPermissions: h.permissions, withTransaction: h.transaction,
  getPackageById: h.package, getUserById: h.user,
  listPackageBoxes: async () => [], getAdminUsersWithLine: async () => [],
  getSettingByKey: async (key: string) => key === 'feature_config' ? { value: { seaExpressQuoteEnabled: true } } : null,
}));
import { appRouter } from './routers';
import { provisionWarehouseAccount } from './services/warehouseAccountProvisioning';
import { createPostgresWarehouseOperationsStore } from './services/warehouseOperationsStore';
import { createWarehouseOperationsService } from './services/warehouseOperations';
import { createWarehouseOperationsRouter } from './routers/warehouseOperations';
import { createWarehousePhotoService } from './services/warehouseOperationsPhotos';
import { createWarehousePhotoIntent } from './services/warehouseOperationsPhotoIntent';
import { createSeaSettlementContext, pendingSeaSettlement } from './services/seaExpressSettlement';
import { normalizeRateConfig, DEFAULT_RATE_CONFIG } from './services/pricing';
import { defaultWarehouseConfig } from '../shared/warehouseOperations';

const base = '/home/ubuntu/reports/login-cash-wallet-20261211-1855/tests/legacy-cash-fixture-map-06';
const tools = '/home/ubuntu/reports/warehouse-fix-20261127-1452/tests/pg17-toolchain/installed';
let pool: Pool, db: ReturnType<typeof drizzle>, started = false, root: string, socket: string;
const pg = (cmd: string, args: string[]) => execFileSync(`${tools}/bin/${cmd}`, args, { env: { ...process.env, LD_LIBRARY_PATH: `${tools}/lib` }, encoding: 'utf8' });
function syntheticTable(table: any) {
  const c = getTableConfig(table);
  return `CREATE TABLE public."${c.name}" (${c.columns.map(col => {
    const type = col.getSQLType(), safe = type === 'serial' ? 'serial' : /^(role|payment_|bank_|invoice_|line_)/.test(type) ? 'text' : type;
    return `"${col.name}" ${safe}${col.primary ? ' PRIMARY KEY' : ''}`;
  }).join(',')})`;
}
const packed = [{ id: 'F1', packingUnit: 'final_packed_unit' as const, measurementStatus: 'measured' as const, length: 20, width: 20, height: 20, weight: 5, sources: [{ packageId: 1, sourceBoxNumber: 1 }, { packageId: 2, sourceBoxNumber: 1 }] }];
function ctx(user: any) { return { user, req: { headers: {} }, res: {} } as any; }
function warehouseCaller(user: any) {
  const store = createPostgresWarehouseOperationsStore(async () => db, async () => undefined);
  const files = new Map<string, Buffer>();
  const objects = { providerName: 'local-fakeprovider', readiness: () => [], assertPrivate: async () => {}, put: async (key: string, bytes: Uint8Array) => { files.set(key, Buffer.from(bytes)); }, get: async (key: string) => files.get(key)!, delete: async () => { throw Error('NO_PROVIDER_DELETE'); } };
  return { store, caller: createWarehouseOperationsRouter(createWarehouseOperationsService(store), createWarehousePhotoService(store, objects, createWarehousePhotoIntent(async () => db))).createCaller(ctx(user)) };
}
async function provision() {
  const result = await provisionWarehouseAccount(30, { account: 'synthetic-minimum', name: '合成最小權限員工', password: 'LOCAL_ONLY_TEST_PASSWORD_20261127', warehouseIds: [2, 2] });
  const [user] = await db.select().from(s.users).where(eq(s.users.id, result.id));
  expect(user.permissions).toEqual(['warehouse_scan', 'warehouse_find', 'warehouse_scope:2']);
  expect(user.role).toBe('user'); return user;
}
async function financialSnapshot() {
  return (await pool.query(`SELECT jsonb_build_object('shipments',(SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY id),'[]') FROM shipments x),'packages',(SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY id),'[]') FROM packages x),'payments',(SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY id),'[]') FROM payments x),'invoices',(SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY id),'[]') FROM invoices x),'transfers',(SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY id),'[]') FROM bank_transfers x),'operations',(SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY key),'[]') FROM warehouse_operations x)) AS dto`)).rows[0].dto;
}
beforeAll(async () => {
  mkdirSync(base, { recursive: true }); root = mkdtempSync(`${base}/pg17-newstaff-`); socket = mkdtempSync('/tmp/warehouse-lp-');
  expect(pg('postgres', ['--version']).trim()).toBe('postgres (PostgreSQL) 17.9');
  pg('initdb', ['-D', `${root}/data`, '-U', 'ubuntu', '-A', 'trust', '--no-locale', '--encoding=UTF8']);
  pg('pg_ctl', ['-D', `${root}/data`, '-l', `${root}/postgres.log`, '-o', `-k ${socket} -p 55806 -c listen_addresses=''`, '-w', 'start']); started = true;
  pool = new Pool({ host: socket, port: 55806, user: 'ubuntu', database: 'postgres' }); db = drizzle(pool);
  expect((await pool.query('SHOW listen_addresses')).rows[0].listen_addresses).toBe('');
  for (const table of [s.users, s.shipments, s.packages, s.packageBoxes, s.warehouses, s.payments, s.invoices, s.bankTransfers, s.notifications, s.notificationOutbox, s.shipmentStatusEvents, s.adminRoles, s.adminRoleAssignments, s.activityLogs]) await pool.query(syntheticTable(table));
  await pool.query(`ALTER TABLE public.users ALTER COLUMN "createdAt" SET DEFAULT now(), ALTER COLUMN "updatedAt" SET DEFAULT now()`);
  // These two previously-unused FK targets use the complete real migration schema,
  // not syntheticTable's nullable approximation. All five cash parent tables exist.
  const initialSchema = readFileSync(new URL('../drizzle/0000_polite_captain_stacy.sql', import.meta.url), 'utf8');
  for (const name of ['wallets', 'transactions']) {
    const ddl = initialSchema.match(new RegExp(`CREATE TABLE "${name}" \\([\\s\\S]*?\\n\\);`))?.[0];
    if (!ddl) throw new Error(`MISSING_REAL_SYNTHETIC_SCHEMA:${name}`);
    await pool.query(ddl.replace(`CREATE TABLE "${name}"`, `CREATE TABLE public."${name}"`));
  }
  for (const ddl of initialSchema.matchAll(/CREATE INDEX "transactions_[^"]+" ON "transactions"[^;]+;/g)) await pool.query(ddl[0].replace(' ON "transactions"', ' ON public."transactions"'));
  const cashDDL = readFileSync('/home/ubuntu/reports/login-cash-wallet-20261211-1855/drafts/cash-wallet-public-qualified-20261211.sql', 'utf8');
  expect(createHash('sha256').update(cashDDL).digest('hex')).toBe('66179cfed976db454ec045e7166edc03f83a422d81b2cb5e726922eea251d2d2');
  await pool.query(cashDDL); // Exact reviewed DDL, ONLY this freshly initdb'd socket cluster.
  expect((await pool.query("SELECT count(*)::integer AS count FROM pg_constraint WHERE conrelid='public.cash_wallet_operations'::regclass AND contype='f'")).rows[0].count).toBe(7);
  expect((await pool.query("SELECT count(*)::integer AS count FROM pg_trigger WHERE tgrelid='public.cash_wallet_operations'::regclass AND NOT tgisinternal")).rows[0].count).toBe(2);
  await pool.query(readFileSync(new URL('./drafts/warehouse-operations-minimal.sql', import.meta.url), 'utf8'));
  h.getDb.mockImplementation(async () => db); h.transaction.mockImplementation(async fn => db.transaction(fn));
  h.package.mockImplementation(async id => (await db.select().from(s.packages).where(eq(s.packages.id, id)))[0]);
  h.user.mockImplementation(async id => (await db.select().from(s.users).where(eq(s.users.id, id)))[0]);
  h.permissions.mockImplementation(async id => {
    const [user] = await db.select().from(s.users).where(eq(s.users.id, id));
    const roles = (await pool.query(`SELECT r.permissions FROM admin_role_assignments a JOIN admin_roles r ON r.id=a."roleId" WHERE a."userId"=$1 AND r."isActive"=true`, [id])).rows;
    return Array.from(new Set([...(user?.permissions ?? []), ...roles.flatMap(row => row.permissions ?? [])]));
  });
  console.log('LEAST_PRIVILEGE_LOCAL_PG17', JSON.stringify({ root, version: '17.9', listenAddresses: '', realProviderCalls: 0, productionAccess: false }));
}, 30000);
afterAll(async () => { if (pool) await pool.end(); if (started) { pg('pg_ctl', ['-D', `${root}/data`, '-m', 'fast', '-w', 'stop']); started = false; console.log('LEAST_PRIVILEGE_PG17_STOPPED'); } });
beforeEach(async () => {
  // NONE fixtures must remain genuinely empty. Never disable the cash immutable
  // triggers: TRUNCATE ... CASCADE would attempt to truncate the protected ledger.
  expect((await pool.query('SELECT * FROM public.cash_wallet_operations')).rowCount).toBe(0);
  await pool.query('BEGIN');
  try {
    // Preserve the original warehouse-only TRUNCATE reset; its existing DELETE
    // guard is append-only. No CASCADE, and no cash-table TRUNCATE or bypass.
    await pool.query('TRUNCATE public.warehouse_operations');
    for (const name of ['activity_logs', 'admin_role_assignments', 'admin_roles', 'shipment_status_events', 'notification_outbox', 'notifications', 'bank_transfers', 'invoices', 'payments', 'package_boxes', 'packages', 'shipments', 'warehouses', 'transactions', 'wallets', 'users']) await pool.query(`DELETE FROM public."${name}"`);
    for (const table of [s.users, s.shipments, s.packages, s.packageBoxes, s.warehouses, s.payments, s.invoices, s.bankTransfers, s.notifications, s.notificationOutbox, s.shipmentStatusEvents, s.adminRoles, s.adminRoleAssignments, s.activityLogs, s.wallets, s.transactions]) {
      const c = getTableConfig(table);
      for (const col of c.columns.filter(col => col.getSQLType() === 'serial')) await pool.query('SELECT setval(pg_get_serial_sequence($1, $2), 1, false)', [`public.${c.name}`, col.name]);
    }
    await pool.query('COMMIT');
  } catch (error) { await pool.query('ROLLBACK'); throw error; }
  await pool.query(`INSERT INTO users(id,role,"isActive","memberNo",permissions) VALUES(10,'user',true,'RP6000010','[]'),(30,'admin',true,'RP6000030','[]'),(20,'user',true,'RP6000020','["shipments","warehouse_scope:2"]');
    INSERT INTO warehouses(id,code,name,recipient,phone,address,"postalCode","isActive") VALUES(2,'LOCAL','合成原倉','合成','0000','local only','000',true),(3,'OTHER','合成別倉','合成','0000','local only','000',true);
    INSERT INTO shipments(id,"userId","warehouseId","shipmentNo",status,revision,"packageCount","pointsUsed","pointsDiscount") VALUES(100,10,2,'LH20261127001','PENDING_PAYMENT',1,2,0,0);
    INSERT INTO packages(id,"userId","warehouseId","shipmentId",status,"trackingNumber","productName","billingCategory","arrivedBoxesJson","updatedAt","sourceOrderId","sourceOrderItemId") VALUES(1,10,2,100,'IN_SHIPMENT','LOCAL-1','synthetic','express','[{"boxNumber":1,"type":"express","weight":2}]',now(),null,null),(2,10,2,100,'IN_SHIPMENT','LOCAL-2','synthetic','express','[{"boxNumber":1,"type":"express","weight":2}]',now(),null,null),(3,10,2,null,'PENDING','LOCAL-SCAN','synthetic','express',null,now(),null,null)`);
  const packages = await db.select().from(s.packages).where(eq(s.packages.shipmentId, 100));
  const rates = normalizeRateConfig({ ...DEFAULT_RATE_CONFIG, categories: { ...DEFAULT_RATE_CONFIG.categories, express: { name: '海快', description: '', pricingMode: 'sea_express', weightRate: 55, volumeRate: 55 } } });
  const context = createSeaSettlementContext(packages, rates, 0, 1)!;
  await pool.query('UPDATE shipments SET "breakdownJson"=$1 WHERE id=100', [JSON.stringify(pendingSeaSettlement(context).breakdown)]);
  await pool.query(readFileSync(new URL('./drafts/warehouse-operations-initial-config.sql', import.meta.url), 'utf8'));
});
afterEach(async () => {
  expect((await pool.query('SELECT * FROM public.cash_wallet_operations')).rowCount).toBe(0);
  expect((await pool.query('SELECT * FROM public.wallets')).rowCount).toBe(0);
  expect((await pool.query('SELECT * FROM public.transactions')).rowCount).toBe(0);
});

describe('newstaffprobe real local PG17 minimum warehouse grants with unchanged real routers', () => {
  it('new provisioned role=user scans/finds/searches original warehouse and publishes quote without global shipments/packages', async () => {
    const user = await provision(), caller = appRouter.createCaller(ctx(user));
    expect((await caller.warehouse.scanLookup({ trackingNo: 'LOCAL-SCAN' })).found).toBe(true);
    expect((await caller.warehouse.findByTracking({ trackingNo: 'LOCAL-SCAN' })).found).toBe(true);
    expect(await caller.warehouse.scanIn({ packageId: 3, warehouseId: 2 })).toMatchObject({ success: true, warehouseId: 2 });
    expect((await db.select().from(s.packages).where(eq(s.packages.id, 3)))[0].status).toBe('RECEIVED');
    expect((await caller.warehouseOperations.adminSearch({ query: 'LH20261127001' })).rows).toHaveLength(1);
    expect((await caller.warehouseOperations.adminGetDetail({ shipmentId: 100 })).canEdit).toBe(true);
    const receipt = await caller.warehouseOperations.adminPublishQuote({ operationKey: 'newstaff_quote_local_0001', shipmentId: 100, expectedRevision: 1, expectedQuoteRevision: 0, packedUnits: packed, reason: 'synthetic final packing' });
    expect(receipt).toMatchObject({ state: 'CONFIRMED', kind: 'QUOTE', result: { state: 'AWAITING_ACCEPTANCE' } });
    expect((await pool.query('SELECT * FROM payments')).rowCount).toBe(0); expect((await pool.query('SELECT * FROM invoices')).rowCount).toBe(0);
  });
  it('minimum staff performs authorized inspection photo/start/complete on original package with local fakeprovider only', async () => {
    const user = await provision(), member = appRouter.createCaller(ctx({ id: 10, role: 'user' }));
    await member.warehouseOperations.authorizeInspection({ operationKey: 'newstaff_inspection_owner_0001', shipmentId: 100, expectedRevision: 1, packageIds: [1, 2], expectedConfigRevision: 1, termsVersion: 'inspection-20261127-v1', authorized: true });
    const { caller } = warehouseCaller(user), png = Buffer.from([137,80,78,71,13,10,26,10,1]);
    const photo = await caller.adminUploadPhoto({ operationKey: 'newstaff_photo_local_0001', shipmentId: 100, packageId: 1, mimeType: 'image/png', base64: png.toString('base64') });
    await caller.adminUpdateTask({ operationKey: 'newstaff_task_start_0001', shipmentId: 100, packageId: 1, expectedTaskRevision: 1, action: 'START', beforePhotoRefs: [photo.ref] });
    const done = await caller.adminUpdateTask({ operationKey: 'newstaff_task_complete_0001', shipmentId: 100, packageId: 1, expectedTaskRevision: 2, action: 'COMPLETE', itemPhotoRefs: [photo.ref], afterPhotoRefs: [photo.ref], resealed: true });
    expect(done).toMatchObject({ state: 'CONFIRMED', result: { status: 'COMPLETED', actorId: user.id } });
    expect((await caller.adminGetDetail({ shipmentId: 100 })).tasks[0].status).toBe('COMPLETED');
  });
  it('minimum staff cannot call actual global list/getById/payment approval or whole-site packages, with no financial/domain mutations', async () => {
    const user = await provision(), caller = appRouter.createCaller(ctx(user)), before = await financialSnapshot();
    const proof = { operationKey: 'newstaff_global_denial_0001', expectedRevision: 1, expectedProofEventId: null };
    for (const call of [
      () => caller.admin.shipments.list({}), () => caller.admin.shipments.getById({ id: 100 }), () => caller.admin.shipments.getByIds({ ids: [100] }),
      () => caller.admin.shipments.startProofReview({ id: 100, ...proof }),
      () => caller.admin.shipments.updateStatus({ id: 100, status: 'PENDING', expectedRevision: 1, proofReview: proof }),
      () => caller.admin.shipments.batchApprove({ ids: [100], proofs: [{ id: 100, ...proof }] }),
      () => caller.admin.packages.list({}), () => caller.admin.packages.getById({ id: 3 }), () => caller.admin.serviceItems.list(),
    ]) await expect(call()).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(await financialSnapshot()).toEqual(before);
  });
  it('warehouse_scan alternative does not allow service_items/config or undefined staff permission', async () => {
    const user = await provision(), { store, caller } = warehouseCaller(user), before = await financialSnapshot();
    for (const permission of ['service_items', undefined] as const) await expect(store.transaction(null, tx => tx.authenticate({ id: user.id, role: 'STAFF' }, 2, permission))).rejects.toMatchObject({ code: 'FORBIDDEN' });
    const { revision, ...config } = defaultWarehouseConfig();
    await expect(caller.adminSaveConfig({ operationKey: 'newstaff_config_denied_0001', expectedRevision: revision, config })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(await financialSnapshot()).toEqual(before);
  });
  it.each(['different-scope', 'no-scope', 'inactive'])('minimum staff %s cannot read or quote original shipment', async kind => {
    const user = await provision(), caller = appRouter.createCaller(ctx(user));
    if (kind === 'inactive') await pool.query('UPDATE users SET "isActive"=false WHERE id=$1', [user.id]);
    else await pool.query('UPDATE users SET permissions=$1 WHERE id=$2', [JSON.stringify(['warehouse_scan', 'warehouse_find', ...(kind === 'different-scope' ? ['warehouse_scope:3'] : [])]), user.id]);
    const before = await financialSnapshot();
    await expect(caller.warehouseOperations.adminGetDetail({ shipmentId: 100 })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(caller.warehouseOperations.adminPublishQuote({ operationKey: 'newstaff_wrong_scope_0001', shipmentId: 100, expectedRevision: 1, expectedQuoteRevision: 0, packedUnits: packed, reason: 'denied' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    if (kind !== 'inactive') expect((await caller.warehouseOperations.adminSearch({ query: 'LH20261127001' })).rows).toHaveLength(0);
    else await expect(caller.warehouseOperations.adminSearch({ query: 'LH20261127001' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(await financialSnapshot()).toEqual(before);
  });
  it('legacy shipments staff keeps original scoped quote/search; other warehouse is still denied', async () => {
    const caller = appRouter.createCaller(ctx({ id: 20, role: 'user' }));
    expect((await caller.warehouseOperations.adminSearch({ query: 'LH20261127001' })).rows).toHaveLength(1);
    expect((await caller.warehouseOperations.adminGetDetail({ shipmentId: 100 })).canEdit).toBe(true);
    expect(await caller.warehouseOperations.adminPublishQuote({ operationKey: 'legacy_shipments_quote_0001', shipmentId: 100, expectedRevision: 1, expectedQuoteRevision: 0, packedUnits: packed, reason: 'legacy original scoped permission' })).toMatchObject({ state: 'CONFIRMED' });
    await pool.query(`UPDATE users SET permissions='["shipments","warehouse_scope:3"]' WHERE id=20`);
    await expect(caller.warehouseOperations.adminGetDetail({ shipmentId: 100 })).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
  it('active role-assigned warehouse_scan/scope works; revocation is re-read, not trusted from context', async () => {
    await pool.query(`INSERT INTO admin_roles(id,permissions,"isActive") VALUES(1,'["warehouse_scan","warehouse_scope:2"]',true); INSERT INTO admin_role_assignments("userId","roleId") VALUES(10,1)`);
    const caller = appRouter.createCaller(ctx({ id: 10, role: 'user', permissions: ['shipments', 'super_admin'] }));
    expect((await caller.warehouseOperations.adminGetDetail({ shipmentId: 100 })).canEdit).toBe(true);
    await pool.query('UPDATE admin_roles SET "isActive"=false WHERE id=1');
    await expect(caller.warehouseOperations.adminGetDetail({ shipmentId: 100 })).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});

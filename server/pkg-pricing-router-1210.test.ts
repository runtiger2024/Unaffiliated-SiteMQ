import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { packages } from '../drizzle/schema';
import { sqlFixture, seedClaimBase } from './test-support/claimSqlFixture';

const io = vi.hoisted(() => ({
  getDb: vi.fn(),
  withTransaction: vi.fn(),
  getUserPermissions: vi.fn(),
  getPackageById: vi.fn(),
  forbidden: vi.fn(() => { throw new Error('PRICING_ROUTER_PROVIDER_OR_LEGACY_IO_FORBIDDEN'); }),
}));
// Only persistence is replaced. Actual adminProcedure, router, pricing selection,
// warehouse/source/persistent actor guards, snapshot/audit and revision CAS run.
vi.mock('./db', () => new Proxy(io, {
  get(target, key) {
    if (key in target) return Reflect.get(target, key);
    if (key === 'then') return undefined;
    return io.forbidden;
  },
}));
vi.mock('./db/packages', () => ({ findForecastedByTrackingNumber: io.forbidden }));
vi.mock('./linePush', () => ({ sendLinePush: io.forbidden, getSiteUrl: io.forbidden }));
vi.mock('./_core/env', () => ({ ENV: {} }));
import { packagesRouter } from './routers/admin/packages';
import { router } from './_core/trpc';

const routes = router({ admin: router({ packages: packagesRouter }) });
const caller = (id = 1, role = 'admin') => routes.createCaller({
  user: { id, role, email: 'synthetic-pricing@invalid.test' }, req: { headers: {} }, res: {},
} as any).admin.packages;
const at = new Date('2026-01-01T00:00:00Z');
const packageId = 12101;
const otherPackageId = 12102;
const fixtures: ReturnType<typeof sqlFixture>[] = [];

function setup(patch: Record<string, unknown> = {}) {
  if (process.env.DATABASE_URL) throw new Error('GENERIC_DATABASE_URL_FORBIDDEN');
  const f = sqlFixture();
  fixtures.push(f);
  seedClaimBase(f);
  f.seed('packages', {
    id: packageId, trackingNumber: 'SYNTHETIC-PRICING-12101', productName: '合成計價包裹',
    quantity: 3, userId: 3, warehouseId: 1, status: 'PENDING_REVIEW',
    claimReviewStatus: 'pending_review', claimInfoRevision: 4, billingCategory: null,
    totalCalculatedFee: 123.5, warehouseImages: ['synthetic-before'],
    claimProof: 'synthetic-proof', claimRequestedAt: at, claimInfoSubmittedAt: at,
    arrivedBoxesJson: [{ boxNumber: 99, type: 'synthetic-stale-snapshot' }],
    createdAt: at, updatedAt: at, ...patch,
  });
  f.seed('packages', {
    id: otherPackageId, trackingNumber: 'SYNTHETIC-PRICING-12102', userId: 3,
    warehouseId: 1, status: 'RECEIVED', claimReviewStatus: null,
    billingCategory: 'general', claimInfoRevision: 8, totalCalculatedFee: 789,
    arrivedBoxesJson: [{ boxNumber: 1, type: 'general' }], createdAt: at, updatedAt: at,
  });
  // Deliberately nonconsecutive box numbers and id order: the new snapshot must
  // come from every persisted target box, sorted by boxNumber, not the old JSON.
  for (const box of [
    { id: 121, packageId, boxNumber: 7, type: 'special_a', length: 10, width: 20, height: 30, cbm: 0.006, weight: 4 },
    { id: 122, packageId, boxNumber: 2, type: 'pending_review', length: null, width: null, height: null, cbm: null, weight: 5 },
    { id: 123, packageId, boxNumber: 11, type: 'general', length: 20, width: 20, height: 30, cbm: 0.012, weight: 6 },
    { id: 124, packageId: otherPackageId, boxNumber: 1, type: 'special_a', weight: 9 },
  ]) f.seed('package_boxes', { ...box, remark: 'synthetic-evidence', createdAt: at, updatedAt: at });
  io.getDb.mockResolvedValue(f.db);
  io.withTransaction.mockImplementation(f.transaction);
  io.getPackageById.mockImplementation(async (id: number) =>
    (await f.db.select().from(packages).where(eq(packages.id, id)))[0]);
  io.getUserPermissions.mockImplementation(async (id: number) =>
    JSON.parse((f.sqlite.prepare('SELECT permissions FROM users WHERE id=?').get(id) as any)?.permissions ?? '[]'));
  return f;
}

type Fixture = ReturnType<typeof setup>;
const row = (f: Fixture, id = packageId) => f.sqlite.prepare('SELECT * FROM packages WHERE id=?').get(id) as any;
const boxes = (f: Fixture) => f.sqlite.prepare('SELECT * FROM package_boxes ORDER BY id').all() as any[];
const logs = (f: Fixture) => f.sqlite.prepare('SELECT * FROM activity_logs ORDER BY id').all() as any[];
function snapshot(f: Fixture) {
  const tables = f.sqlite.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all() as { name: string }[];
  return Object.fromEntries(tables.map(({ name }) => [name, f.sqlite.prepare(`SELECT * FROM "${name}" ORDER BY rowid`).all()]));
}
const isWrite = (sql: string) => /^\s*(?:insert\s+into|update|delete\s+from)\b/i.test(sql);
async function unchanged(f: Fixture, work: () => Promise<unknown>, code?: string, noWriteSql = false) {
  const before = snapshot(f);
  const start = f.statements.length;
  if (code) await expect(work()).rejects.toMatchObject({ code });
  else await expect(work()).rejects.toThrow();
  expect(snapshot(f)).toEqual(before);
  if (noWriteSql) expect(f.statements.slice(start).filter(s => isWrite(s.sql))).toEqual([]);
  expect(io.forbidden).not.toHaveBeenCalled();
}

beforeEach(() => vi.clearAllMocks());
afterEach(() => { for (const f of fixtures.splice(0)) f.sqlite.close(); });

const mixedKnownFields = [
  ['status (even unchanged)', { status: 'PENDING_REVIEW' }],
  ['status (receiving)', { status: 'RECEIVED' }],
  ['totalCalculatedFee (zero)', { totalCalculatedFee: 0 }],
  ['totalCalculatedFee (nonzero)', { totalCalculatedFee: 456 }],
  ['userId', { userId: 3 }],
  ['trackingNumber', { trackingNumber: 'SYNTHETIC-REPLACEMENT' }],
  ['productName', { productName: '合成修改' }],
  ['quantity', { quantity: 3 }],
  ['note (empty)', { note: '' }],
  ['productUrl', { productUrl: 'invalid.test/synthetic' }],
  ['modelNumber', { modelNumber: 'synthetic-model' }],
  ['spec', { spec: 'synthetic-spec' }],
  ['warehouseRemark', { warehouseRemark: 'synthetic-remark' }],
  ['productImages (empty)', { productImages: [] }],
  ['warehouseImages', { warehouseImages: ['synthetic-new'] }],
  ['warehouseThumbnails (empty)', { warehouseThumbnails: [] }],
  ['arrivedBoxesJson', { arrivedBoxesJson: [] }],
  ['exceptionStatus', { exceptionStatus: 'synthetic-exception' }],
  ['exceptionNote', { exceptionNote: 'synthetic-exception-note' }],
  ['requestId', { requestId: 'pricing1210_mixed_request' }],
  ['ownerChangeReason', { ownerChangeReason: 'synthetic-owner-reason' }],
] as const;

describe('1210 admin.packages.update category pre-routing / actual caller / synthetic SQLite SQL', () => {
  it('missing expectedRevision refuses category selection before any persistence read or write', async () => {
    const f = setup();
    await unchanged(f, () => caller().update({ id: packageId, billingCategory: 'general' }), 'PRECONDITION_REQUIRED', true);
    expect(io.getPackageById).not.toHaveBeenCalled();
    expect(io.getDb).not.toHaveBeenCalled();
    expect(io.withTransaction).not.toHaveBeenCalled();
    expect(f.statements).toEqual([]);
  });

  it.each(mixedKnownFields)('category plus known field %s rejects before legacy/claim/fee writes', async (_name, patch) => {
    const f = setup();
    await unchanged(f, () => caller().update({ id: packageId, billingCategory: 'general', expectedRevision: 4, ...patch }), 'BAD_REQUEST', true);
    expect(io.getPackageById).not.toHaveBeenCalled();
    expect(io.getDb).not.toHaveBeenCalled();
    expect(io.withTransaction).not.toHaveBeenCalled();
    expect(f.statements).toEqual([]);
  });

  it.each([
    ['PENDING_REVIEW', 'pending_review', 1, 'admin'],
    ['PENDING_INFO', 'rejected', 1, 'admin'],
    ['RECEIVED', null, 1, 'admin'],
    ['PENDING_REVIEW', 'pending_review', 4, 'user'],
  ] as const)('legal category-only %s/%s actor=%s atomically updates all boxes/snapshot/revision/audit without status/review/fee changes', async (status, claimReviewStatus, actorId, role) => {
    const f = setup({ status, claimReviewStatus });
    if (actorId === 4) f.sqlite.exec(`UPDATE users SET permissions='["packages","warehouse_scope:1"]' WHERE id=4`);
    const before = row(f);
    const otherBefore = row(f, otherPackageId);
    const beforeBoxes = boxes(f);
    const otherTablesBefore = snapshot(f);
    const input = { id: packageId, billingCategory: 'general', expectedRevision: 4 };
    expect(await caller(actorId, role).update(input)).toEqual({ success: true });
    expect(io.withTransaction).toHaveBeenCalledTimes(1);
    const after = row(f);
    expect(after).toEqual({ ...before, billingCategory: 'general', claimInfoRevision: 5,
      arrivedBoxesJson: expect.any(String), updatedAt: expect.any(String) });
    expect(after).toMatchObject({ status, claimReviewStatus, totalCalculatedFee: 123.5, userId: 3, warehouseId: 1 });
    expect(new Date(after.updatedAt).getTime()).toBeGreaterThan(new Date(before.updatedAt).getTime());
    const afterBoxes = boxes(f);
    expect(afterBoxes).toEqual(beforeBoxes.map(b => b.packageId === packageId
      ? { ...b, type: 'general', updatedAt: expect.any(String) } : b));
    const expectedSnapshot = afterBoxes.filter(b => b.packageId === packageId)
      .sort((a, b) => a.boxNumber - b.boxNumber)
      .map(({ boxNumber, length, width, height, weight, cbm, type }) => ({ boxNumber, length, width, height, weight, cbm, type }));
    expect(JSON.parse(after.arrivedBoxesJson)).toEqual(expectedSnapshot);
    expect(expectedSnapshot.map(b => b.boxNumber)).toEqual([2, 7, 11]);
    expect(row(f, otherPackageId)).toEqual(otherBefore);
    const events = logs(f);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ action: 'SET_PACKAGE_BILLING_CATEGORY', targetId: String(packageId),
      userId: actorId, userEmail: 'synthetic-pricing@invalid.test', createdAt: after.updatedAt });
    expect(JSON.parse(events[0].details)).toEqual({ boxes: 3, warehouseId: 1,
      fromStatus: status, toStatus: status, previousRevision: 4, revision: 5,
      evidenceOnly: false, pricingSelectionOnly: true, previousBillingCategory: null, billingCategory: 'general' });
    const afterTables = snapshot(f);
    for (const [table, data] of Object.entries(otherTablesBefore)) {
      if (!['packages', 'package_boxes', 'activity_logs', 'sqlite_sequence'].includes(table)) expect(afterTables[table]).toEqual(data);
    }
    const sql = f.statements.map(s => s.sql);
    const warehouseLock = sql.findIndex(s => s.includes('from "warehouses"') && s.includes('for update'));
    const packageLock = sql.findIndex(s => s.includes('from "packages"') && s.includes('for update'));
    const configLock = sql.findIndex(s => s.includes('from "system_settings"') && s.includes('for share'));
    const boxLock = sql.findIndex(s => s.includes('from "package_boxes"') && s.includes('for update'));
    expect(warehouseLock).toBeGreaterThanOrEqual(0);
    expect(packageLock).toBeGreaterThan(warehouseLock);
    expect(configLock).toBeGreaterThan(packageLock);
    expect(boxLock).toBeGreaterThan(configLock);
    const boxUpdate = sql.findIndex(s => /^update "package_boxes"/.test(s));
    const categoryUpdate = sql.findIndex(s => /^update "packages"/.test(s) && s.includes('"billingCategory" ='));
    const casUpdate = sql.findIndex(s => /^update "packages"/.test(s) && s.includes('"claimInfoRevision" ='));
    const auditInsert = sql.findIndex(s => /^insert into "activity_logs"/.test(s));
    expect(boxUpdate).toBeGreaterThan(boxLock);
    expect(categoryUpdate).toBeGreaterThan(boxUpdate);
    expect(casUpdate).toBeGreaterThan(categoryUpdate);
    expect(auditInsert).toBeGreaterThan(casUpdate);
    expect(sql[boxUpdate]).toMatch(/where "package_boxes"\."packageId" =/);
    expect(sql[casUpdate]).toMatch(/where.*"id" =.*and.*"claimInfoRevision" =.*returning/);
    expect(io.forbidden).not.toHaveBeenCalled();
  });

  it.each([3, 5])('stale expectedRevision=%s refuses before even the preliminary timestamp or box/category/audit SQL', async expectedRevision => {
    const f = setup();
    await unchanged(f, () => caller().update({ id: packageId, billingCategory: 'general', expectedRevision }), 'CONFLICT', true);
    expect(io.withTransaction).toHaveBeenCalledTimes(1);
    expect(f.statements.some(s => s.sql.includes('from "packages"') && s.sql.includes('for update'))).toBe(true);
  });

  it('late actual audit SQL failure rolls back category, every target box, snapshot, revision and timestamp together', async () => {
    const f = setup();
    f.sqlite.exec(`CREATE TRIGGER pricing_router_audit_fail BEFORE INSERT ON activity_logs BEGIN SELECT RAISE(ABORT, 'SYNTHETIC_PRICING_AUDIT_FAILURE'); END`);
    await unchanged(f, () => caller().update({ id: packageId, billingCategory: 'general', expectedRevision: 4 }));
    expect(io.withTransaction).toHaveBeenCalledTimes(1);
    expect(f.statements.some(s => /^update "package_boxes"/.test(s.sql))).toBe(true);
    expect(f.statements.some(s => /^update "packages"/.test(s.sql) && s.sql.includes('"claimInfoRevision" ='))).toBe(true);
    expect(f.statements.some(s => /^insert into "activity_logs"/.test(s.sql))).toBe(true);
  });

  it('actual zero-row revision CAS rolls back earlier package/category and all-box writes, with no audit insert', async () => {
    const f = setup();
    f.sqlite.exec(`CREATE TRIGGER pricing_router_cas_fail BEFORE UPDATE OF claimInfoRevision ON packages WHEN NEW.claimInfoRevision<>OLD.claimInfoRevision BEGIN SELECT RAISE(IGNORE); END`);
    await unchanged(f, () => caller().update({ id: packageId, billingCategory: 'general', expectedRevision: 4 }), 'CONFLICT');
    expect(io.withTransaction).toHaveBeenCalledTimes(1);
    expect(f.statements.some(s => /^update "package_boxes"/.test(s.sql))).toBe(true);
    expect(f.statements.some(s => /^update "packages"/.test(s.sql) && s.sql.includes('"billingCategory" ='))).toBe(true);
    expect(f.statements.some(s => /^update "packages"/.test(s.sql) && s.sql.includes('"claimInfoRevision" =') && s.sql.includes('returning'))).toBe(true);
    expect(f.statements.some(s => /^insert into "activity_logs"/.test(s.sql))).toBe(false);
  });
});

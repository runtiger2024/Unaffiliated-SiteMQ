import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { packages } from '../drizzle/schema';
import { sqlFixture, seedClaimBase } from './test-support/claimSqlFixture';

const io = vi.hoisted(() => ({ getDb: vi.fn(), withTransaction: vi.fn(), getUserPermissions: vi.fn(), getPackageById: vi.fn(), forbidden: vi.fn(() => { throw new Error('LEGACY_BOX_UNLOCKED_OR_PROVIDER_IO_FORBIDDEN'); }) }));
// Only the persistence seam is local. Router, adminProcedure, measurement service,
// warehouse/source/persistent actor guards, claim review and CAS remain unmocked.
vi.mock('./db', () => new Proxy(io, { get(target, key) { if (key in target) return Reflect.get(target, key); if (key === 'then') return undefined; return io.forbidden; } }));
vi.mock('./db/packages', () => ({ findForecastedByTrackingNumber: io.forbidden }));
vi.mock('./linePush', () => ({ sendLinePush: io.forbidden, getSiteUrl: io.forbidden }));
vi.mock('./_core/env', () => ({ ENV: {} }));
import { packagesRouter } from './routers/admin/packages';
import { router } from './_core/trpc';
import { reviewClaimTx } from './services/claimQueue';

const routes = router({ admin: router({ packages: packagesRouter }) });
const caller = (id = 1, role = 'admin') => routes.createCaller({ user: { id, role, email: 'synthetic@invalid.test' }, req: { headers: {} }, res: {} } as any).admin.packages.boxes;
const at = new Date('2026-01-01T00:00:00Z');
const fixtures: ReturnType<typeof sqlFixture>[] = [];
function setup(patch: Record<string, unknown> = {}) {
  if (process.env.DATABASE_URL) throw new Error('GENERIC_DATABASE_URL_FORBIDDEN');
  const f = sqlFixture(); fixtures.push(f); seedClaimBase(f);
  f.seed('packages', { id: 1491, trackingNumber: 'SYNTHETIC-LEGACY-1491', productName: '合成桌', quantity: 1, userId: 3, warehouseId: 1,
    status: 'PENDING_REVIEW', claimReviewStatus: 'pending_review', claimInfoRevision: 4, billingCategory: null,
    totalCalculatedFee: 123.5, warehouseImages: ['synthetic-before'], claimProof: 'synthetic-proof',
    claimRequestedAt: at, claimInfoSubmittedAt: at, createdAt: at, updatedAt: at, ...patch });
  f.seed('packages', { id: 1492, trackingNumber: 'SYNTHETIC-LEGACY-1492', productName: '合成另一包裹', quantity: 1, userId: 3, warehouseId: 1,
    status: 'RECEIVED', claimReviewStatus: null, claimInfoRevision: 0, billingCategory: 'general', createdAt: at, updatedAt: at });
  io.getDb.mockResolvedValue(f.db); io.withTransaction.mockImplementation(f.transaction);
  io.getPackageById.mockImplementation(async (id: number) => (await f.db.select().from(packages).where(eq(packages.id, id)))[0]);
  io.getUserPermissions.mockImplementation(async (id: number) => JSON.parse((f.sqlite.prepare('SELECT permissions FROM users WHERE id=?').get(id) as any)?.permissions ?? '[]'));
  return f;
}
const row = (f: ReturnType<typeof setup>, id = 1491) => f.sqlite.prepare('SELECT * FROM packages WHERE id=?').get(id) as any;
const boxes = (f: ReturnType<typeof setup>) => f.sqlite.prepare('SELECT * FROM package_boxes ORDER BY id').all() as any[];
const logs = (f: ReturnType<typeof setup>) => f.sqlite.prepare('SELECT * FROM activity_logs ORDER BY id').all() as any[];
function snapshot(f: ReturnType<typeof setup>) {
  return Object.fromEntries(['packages', 'package_boxes', 'activity_logs', 'users', 'warehouses', 'system_settings'].map(table => [table, f.sqlite.prepare(`SELECT * FROM "${table}" ORDER BY id`).all()]));
}
async function unchanged(f: ReturnType<typeof setup>, work: () => Promise<unknown>, code?: string) {
  const before = snapshot(f);
  if (code) await expect(work()).rejects.toMatchObject({ code }); else await expect(work()).rejects.toThrow();
  expect(snapshot(f)).toEqual(before); expect(io.forbidden).not.toHaveBeenCalled();
}
beforeEach(() => vi.resetAllMocks());
afterEach(() => { for (const f of fixtures.splice(0)) f.sqlite.close(); });

describe('1130 legacy admin boxes actual caller / generated SQL / synthetic SQLite transaction', () => {
  it.each([['PENDING_REVIEW', 'pending_review'], ['PENDING_INFO', 'pending_info'], ['PENDING_INFO', 'rejected']])('legal %s evidence delegates CRUD without approving, receiving, repricing or unlocked sync', async (status, claimReviewStatus) => {
    const f = setup({ status, claimReviewStatus, billingCategory: 'general' }); const before = row(f);
    f.seed('package_boxes', { id: 122, packageId: 1491, boxNumber: 7, type: 'general', weight: 4, createdAt: at, updatedAt: at });
    const c = caller();
    const created = await c.create({ packageId: 1491, length: 10, width: 20, height: 30, weight: 7, type: 'special_a' });
    expect(created).toEqual({ success: true, id: 123 });
    expect(boxes(f).map(b => b.type)).toEqual(['pending_review', 'pending_review']);
    expect(row(f)).toMatchObject({ ...before, arrivedBoxesJson: expect.any(String), updatedAt: expect.any(String), claimInfoRevision: 5 });
    expect(JSON.parse(row(f).arrivedBoxesJson)[1]).toMatchObject({ boxNumber: 8, type: 'pending_review', cbm: 0.006 });
    expect(await c.update({ id: created.id, packageId: 1491, length: 20, width: 20, height: 30, weight: 8, type: 'special_b' })).toEqual({ success: true });
    expect(row(f).claimInfoRevision).toBe(6);
    await unchanged(f, () => f.transaction(tx => reviewClaimTx(tx, 1, { packageId: 1491, action: 'approve', billingCategory: 'general', requestId: 'legacy1130_stale_review', expectedRevision: 4 })), 'CONFLICT');
    expect(await c.update({ id: created.id, packageId: 1491, length: null, width: null, height: null, weight: null })).toEqual({ success: true });
    expect(JSON.parse(row(f).arrivedBoxesJson)[1]).toMatchObject({ length: null, width: null, height: null, weight: null, cbm: null, type: 'pending_review' });
    expect(await c.delete({ id: created.id, packageId: 1491 })).toEqual({ success: true });
    expect(row(f)).toMatchObject({ ...before, arrivedBoxesJson: expect.any(String), updatedAt: expect.any(String), claimInfoRevision: 8 });
    expect(new Date(row(f).updatedAt).getTime()).toBeGreaterThan(new Date(before.updatedAt).getTime());
    expect(JSON.parse(row(f).arrivedBoxesJson)).toHaveLength(1);
    const events = logs(f); expect(events.map(e => e.action)).toEqual(['CREATE_PACKAGE_BOX', 'UPDATE_PACKAGE_BOX', 'UPDATE_PACKAGE_BOX', 'DELETE_PACKAGE_BOX']);
    expect(events.every(e => e.userId === 1 && e.targetId === '1491' && JSON.parse(e.details).evidenceOnly && JSON.parse(e.details).fromStatus === status && JSON.parse(e.details).toStatus === status)).toBe(true);
    expect(events.map(e => [JSON.parse(e.details).previousRevision, JSON.parse(e.details).revision])).toEqual([[4, 5], [5, 6], [6, 7], [7, 8]]);
    const sql = f.statements.map(s => s.sql);
    expect(sql.some(s => /update "packages"/.test(s) && /"claimInfoRevision" =/.test(s) && /where.*"id" =.*and.*"claimInfoRevision" =/.test(s))).toBe(true);
    expect(sql.some(s => /update "package_boxes"/.test(s) && /where.*"id" =.*and.*"packageId" =/.test(s))).toBe(true);
    expect(sql.some(s => /delete from "package_boxes"/.test(s) && /"id" =.*and.*"packageId" =/.test(s))).toBe(true);
    expect(sql.findIndex(s => s.includes('from "warehouses"') && s.includes('for update'))).toBeLessThan(sql.findIndex(s => s.includes('from "packages"') && s.includes('for update')));
    expect(io.forbidden).not.toHaveBeenCalled();
  });
  it.each(['update', 'delete'] as const)('wrong packageId %s rejects and rolls back both packages/box/revision/audit', async method => {
    const f = setup(); f.seed('package_boxes', { id: 123, packageId: 1492, boxNumber: 1, type: 'general', weight: 4, createdAt: at, updatedAt: at });
    await unchanged(f, () => (caller()[method] as any)({ id: 123, packageId: 1491, ...(method === 'update' ? { weight: 9 } : {}) }), 'CONFLICT');
    expect(boxes(f)[0]).toMatchObject({ packageId: 1492, weight: 4, type: 'general' });
  });
  it('missing packageId target refuses create without writes', async () => { const f = setup(); await unchanged(f, () => caller().create({ packageId: 999 }), 'NOT_FOUND'); });
  it('priced non-active legacy intake retains general and special types', async () => {
    const f = setup({ status: 'RECEIVED', claimReviewStatus: null, billingCategory: 'general' });
    const general = await caller().create({ packageId: 1491 }); const special = await caller().create({ packageId: 1491, type: 'special_a' });
    expect(boxes(f).map(b => b.type)).toEqual(['general', 'special_a']);
    await caller().update({ id: special.id, packageId: 1491, type: 'special_b' }); expect(boxes(f).map(b => b.type)).toEqual(['general', 'special_b']); expect(general.success).toBe(true);
  });
  it.each([3, 5])('unchanged adminProcedure rejects member/find-only %s before measurement persistence', async id => {
    const f = setup(); await unchanged(f, () => caller(id, 'user').create({ packageId: 1491 }), 'FORBIDDEN'); expect(io.getPackageById).not.toHaveBeenCalled();
  });
  it('packages module plus original warehouse scope remains authorized, missing/wrong scope fails closed', async () => {
    const f = setup(); await unchanged(f, () => caller(4, 'user').create({ packageId: 1491 }), 'FORBIDDEN');
    f.sqlite.exec(`UPDATE users SET permissions='["packages","warehouse_scope:2"]' WHERE id=4`);
    await unchanged(f, () => caller(4, 'user').create({ packageId: 1491 }), 'FORBIDDEN');
    f.sqlite.exec(`UPDATE users SET permissions='["packages","warehouse_scope:1"]' WHERE id=4`);
    expect(await caller(4, 'user').create({ packageId: 1491 })).toEqual({ success: true, id: 1 }); expect(logs(f)[0].userId).toBe(4);
  });
  it('scan-only service authority cannot bypass the old admin module gate', async () => {
    const f = setup(); f.sqlite.exec(`UPDATE users SET permissions='["warehouse_scan","warehouse_scope:1"]' WHERE id=5`);
    await unchanged(f, () => caller(5, 'user').create({ packageId: 1491 }), 'FORBIDDEN'); expect(io.getPackageById).not.toHaveBeenCalled();
  });
  it.each(['inactive', 'revoked'] as const)('stale admin context with persistent actor %s is rejected', async kind => {
    const f = setup(); f.sqlite.exec(kind === 'inactive' ? 'UPDATE users SET isActive=0 WHERE id=1' : `UPDATE users SET role='user', permissions='[]' WHERE id=1`);
    await unchanged(f, () => caller().create({ packageId: 1491 }), 'FORBIDDEN');
  });
  it('retains existing historical null-warehouse contract: full admin keeps null, scoped module actor cannot operate', async () => {
    const f = setup({ warehouseId: null });
    f.sqlite.exec(`UPDATE users SET permissions='["packages","warehouse_scope:1"]' WHERE id=4`);
    await unchanged(f, () => caller(4, 'user').create({ packageId: 1491 }), 'FORBIDDEN');
    expect(await caller().create({ packageId: 1491 })).toEqual({ success: true, id: 1 });
    expect(row(f)).toMatchObject({ warehouseId: null, status: 'PENDING_REVIEW', claimReviewStatus: 'pending_review', claimInfoRevision: 5 });
    expect(JSON.parse(logs(f)[0].details).warehouseId).toBeNull();
  });
  it.each([{ shipmentId: 888 }, { status: 'SHIPPED' }, { status: 'UNCLAIMED', userId: 0 }, { claimInfoRevision: 2147483647 }, { sourceOrderId: 123, sourceOrderItemId: null }, { sourceOrderId: 123, sourceOrderItemId: 456 }])('service lifecycle/source/shipment/revision guard %# remains fail closed', async patch => {
    const f = setup(patch); await unchanged(f, () => caller().create({ packageId: 1491 }));
  });
  it('inactive warehouse and invalid partial measurements roll back without revision/audit', async () => {
    const f = setup(); await unchanged(f, () => caller().create({ packageId: 1491, length: 10 }), 'BAD_REQUEST');
    f.sqlite.exec('UPDATE warehouses SET isActive=0 WHERE id=1'); await unchanged(f, () => caller().create({ packageId: 1491 }), 'BAD_REQUEST');
  });
  it('late actual SQL audit failure rolls back box, snapshot, updatedAt and CAS together', async () => {
    const f = setup(); f.sqlite.exec(`CREATE TRIGGER legacy_box_audit_fail BEFORE INSERT ON activity_logs BEGIN SELECT RAISE(ABORT, 'SYNTHETIC_LEGACY_BOX_AUDIT_FAILURE'); END`);
    await unchanged(f, () => caller().create({ packageId: 1491, weight: 7, warehouseImages: ['synthetic-failed'] }));
  });
  it('actual zero-row CAS rolls back inserted evidence and preliminary timestamp', async () => {
    const f = setup(); f.sqlite.exec(`CREATE TRIGGER legacy_box_cas_fail BEFORE UPDATE OF claimInfoRevision ON packages WHEN NEW.claimInfoRevision<>OLD.claimInfoRevision BEGIN SELECT RAISE(IGNORE); END`);
    await unchanged(f, () => caller().create({ packageId: 1491, weight: 7 }), 'CONFLICT');
  });
});

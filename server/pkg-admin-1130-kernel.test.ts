import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createRequire } from 'node:module';
import { drizzle } from 'drizzle-orm/pg-proxy';
import { getTableConfig } from 'drizzle-orm/pg-core';
import { users, adminRoles, adminRoleAssignments, warehouses, packages, packageBoxes, systemSettings, activityLogs } from '../drizzle/schema';
const io = vi.hoisted(() => ({ getDb: vi.fn(), withTransaction: vi.fn(), getUserPermissions: vi.fn() }));
vi.mock('./db', () => io);
import { editActiveClaim, reviewClaimTx } from './services/claimQueue';
const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite');
function fixture() {
  const sqlite = new DatabaseSync(':memory:');
  for (const table of [users, adminRoles, adminRoleAssignments, warehouses, packages, packageBoxes, systemSettings, activityLogs]) {
    const config = getTableConfig(table);
    sqlite.exec(`CREATE TABLE "${config.name}" (${config.columns.map(c => `"${c.name}" ${c.name === 'id' ? 'INTEGER PRIMARY KEY AUTOINCREMENT' : c.dataType === 'number' ? 'NUMERIC' : c.dataType === 'boolean' ? 'INTEGER' : 'TEXT'}`).join(',')})`);
  }
  const statements: string[] = [];
  const db = drizzle(async (sql, params) => {
    statements.push(sql); if (/pg_advisory_xact_lock/.test(sql)) return { rows: [] };
    const values: any[] = [];
    const text = sql.replace(/\$(\d+)/g, (_, n) => { const v = params[Number(n) - 1]; values.push(v instanceof Date ? v.toISOString() : typeof v === 'boolean' ? (v ? 1 : 0) : v ?? null); return '?'; }).replace(/\s+for update\b/gi, '').replace(/\bdefault\b/gi, 'null');
    const stmt = sqlite.prepare(text); stmt.setReturnArrays(true);
    return { rows: stmt.all(...values).map((r: any[]) => r.map(v => typeof v === 'string' && /^\d{4}-\d\d-\d\dT/.test(v) ? v.replace(/Z$/, '') : v)) };
  });
  function seed(table: string, data: any) { const keys = Object.keys(data); sqlite.prepare(`INSERT INTO "${table}" (${keys.map(k => `"${k}"`).join(',')}) VALUES (${keys.map(() => '?').join(',')})`).run(...keys.map(k => typeof data[k] === 'object' && data[k] !== null ? JSON.stringify(data[k]) : data[k])); }
  seed('users', { id: 11, openId: 'qa-admin', role: 'admin', isActive: 1, permissions: [] });
  seed('users', { id: 12, openId: 'qa-module', role: 'user', isActive: 1, permissions: ['packages'] });
  seed('warehouses', { id: 1, code: 'QA', name: '合成倉', isActive: 1, revision: 1 });
  seed('system_settings', { settingKey: 'rates_config', value: { categories: { configured_desk: { name: '合成正式桌類', weightRate: 1, volumeRate: 1 } }, categoryOrder: ['configured_desk'] } });
  seed('packages', { id: 1491, trackingNumber: 'SYNTHETIC-1491', productName: '合成桌', quantity: 1, status: 'PENDING_REVIEW', userId: 22, warehouseId: 1, claimInfoRevision: 4, claimReviewStatus: 'pending_review', productImages: ['https://synthetic.invalid/original.jpg'], createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' });
  const transaction = async (work: any) => { sqlite.exec('BEGIN'); try { const r = await work(db); sqlite.exec('COMMIT'); return r; } catch (e) { sqlite.exec('ROLLBACK'); throw e; } };
  io.withTransaction.mockImplementation(transaction);
  const row = () => sqlite.prepare('SELECT * FROM packages WHERE id=1491').get() as any;
  const eventCount = () => (sqlite.prepare('SELECT count(*) n FROM activity_logs').get() as any).n;
  return { sqlite, db, transaction, row, eventCount, statements };
}
const operation = { requestId: 'qa_1130_kernel_edit', expectedRevision: 4 };
const evidence = { productName: '最新合成桌', quantity: 2, spec: '最新規格', modelNumber: 'new-model', productUrl: 'https://shop.synthetic.invalid/latest', productImages: ['https://synthetic.invalid/new-product.jpg'], warehouseImages: ['https://synthetic.invalid/new-warehouse.jpg'], note: '最新備註', warehouseRemark: '入庫備註' };
beforeEach(() => vi.clearAllMocks());
describe('1130 actual generated SQL claim edit/review kernels with isolated in-memory transaction adapter', () => {
  it('evidence edit saves photos URL spec note at same revision without status/category approval; stale review rolls back', async () => {
    const f = fixture(); const result = await editActiveClaim(11, 1491, evidence, operation);
    expect(result).toMatchObject({ packageId: 1491, revision: 5, status: 'PENDING_REVIEW' });
    const row = f.row(); expect(row.productName).toBe(evidence.productName); expect(row.productUrl).toBe(evidence.productUrl); expect(JSON.parse(row.productImages)).toEqual(evidence.productImages); expect(JSON.parse(row.warehouseImages)).toEqual(evidence.warehouseImages); expect(row.claimReviewStatus).toBe('pending_review'); expect(row.billingCategory).toBeNull(); expect(f.eventCount()).toBe(1);
    await expect(f.transaction((tx: any) => reviewClaimTx(tx, 11, { packageId: 1491, action: 'approve', billingCategory: 'configured_desk', requestId: 'qa_1130_stale_review', expectedRevision: 4 }))).rejects.toMatchObject({ code: 'CONFLICT' }); expect(f.row().status).toBe('PENDING_REVIEW'); expect(f.eventCount()).toBe(1);
    await f.transaction((tx: any) => reviewClaimTx(tx, 11, { packageId: 1491, action: 'approve', billingCategory: 'configured_desk', requestId: 'qa_1130_fresh_review', expectedRevision: 5 }));
    expect(f.row()).toMatchObject({ claimInfoRevision: 6, status: 'RECEIVED', billingCategory: 'configured_desk', claimReviewStatus: 'approved' }); expect(f.row().productUrl).toBe(evidence.productUrl); expect(f.eventCount()).toBe(2); expect(f.statements.some(s => s.includes('"claimInfoRevision" ='))).toBe(true);
  });
  it('same evidence request replays once; altered same key conflicts with zero new events', async () => { const f = fixture(); await editActiveClaim(11, 1491, evidence, operation); expect(await editActiveClaim(11, 1491, evidence, operation)).toMatchObject({ replayed: true, revision: 5 }); expect(f.eventCount()).toBe(1); await expect(editActiveClaim(11, 1491, { ...evidence, productName: '不同桌' }, operation)).rejects.toMatchObject({ code: 'CONFLICT' }); expect(f.eventCount()).toBe(1); });
  it.each([{ status: 'ARRIVED' }, { billingCategory: 'configured_desk' }, { userId: 99 }, { warehouseId: 2 }])('evidence-only kernel rejects unsafe patch %j and rolls back revision/event', async patch => { const f = fixture(); await expect(editActiveClaim(11, 1491, patch as any, operation)).rejects.toMatchObject({ code: 'BAD_REQUEST' }); expect(f.row()).toMatchObject({ claimInfoRevision: 4, status: 'PENDING_REVIEW', userId: 22 }); expect(f.eventCount()).toBe(0); });
  it('packages module permission is not full admin edit authority', async () => { const f = fixture(); await expect(editActiveClaim(12, 1491, evidence, operation)).rejects.toMatchObject({ code: 'FORBIDDEN' }); expect(f.eventCount()).toBe(0); });
  it('formal config rejects unknown category without status write or fabricated approval', async () => { const f = fixture(); await expect(f.transaction((tx: any) => reviewClaimTx(tx, 11, { packageId: 1491, action: 'approve', billingCategory: 'guessed_category', expectedRevision: 4, requestId: 'qa_1130_bad_config' }))).rejects.toMatchObject({ code: 'BAD_REQUEST' }); expect(f.row().status).toBe('PENDING_REVIEW'); expect(f.eventCount()).toBe(0); });
  it('reject uses current revision and returns member-visible reason with PENDING_INFO', async () => { const f = fixture(); await f.transaction((tx: any) => reviewClaimTx(tx, 11, { packageId: 1491, action: 'reject', rejectReason: '請補照片', expectedRevision: 4, requestId: 'qa_1130_reject' })); expect(f.row()).toMatchObject({ status: 'PENDING_INFO', claimInfoRevision: 5, claimPublicRejectReason: '請補照片' }); });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PgDialect } from 'drizzle-orm/pg-core';
const state = vi.hoisted(() => ({ pkg: null as any, receipt: null as any, updated: true, patch: null as any, predicate: null as any, inserted: vi.fn(), execute: vi.fn(), rolledBack: false }));
vi.mock('./db', () => {
  const tx: any = {
    execute: state.execute,
    select: () => {
      let table: any;
      const chain: any = {
        from: (value: any) => { table = value; return chain; }, where: () => chain, orderBy: () => chain,
        limit: async () => state.pkg ? [state.pkg] : [], for: async () => state.pkg ? [state.pkg] : [],
        then: (resolve: any, reject: any) => Promise.resolve(table?.operationKind ? state.receipt ? [state.receipt] : [] : state.pkg ? [state.pkg] : []).then(resolve, reject),
      }; return chain;
    },
    update: () => { const chain: any = { set: (patch: any) => { state.patch = patch; return chain; }, where: (predicate: any) => { state.predicate = predicate; return chain; }, returning: async () => state.updated ? [{ id: state.pkg.id }] : [] }; return chain; },
    insert: () => ({ values: state.inserted }),
  };
  return { getDb: async () => tx, withTransaction: async (run: any) => { try { return await run(tx); } catch (error) { state.rolledBack = true; throw error; } } };
});
import { updateMemberPackageSourceSafe } from './services/packageSourceSafety';
const dialect = new PgDialect();
const base = new Date('2026-11-18T00:00:00Z');
const operation = { key: 'v402_fixture_update', hash: 'a'.repeat(64), expectedUpdatedAt: base.toISOString() };
beforeEach(() => { state.pkg = { id: 7, userId: 37, status: 'PENDING', shipmentId: null, sourceOrderId: null, sourceOrderItemId: null, claimInfoRevision: 0, updatedAt: base }; state.receipt = null; state.updated = true; state.patch = null; state.predicate = null; state.inserted.mockReset(); state.execute.mockReset(); state.rolledBack = false; });
describe('V402 member package CAS / atomic confirmed receipt', () => {
  it('locks and updates exact owner/id/revision then stores one confirmed result', async () => {
    expect(await updateMemberPackageSourceSafe(7, 37, { productName: '新名稱' }, operation)).toEqual({ replayed: false });
    expect(state.execute).toHaveBeenCalledTimes(1); expect(state.inserted).toHaveBeenCalledTimes(1);
    const where = dialect.sqlToQuery(state.predicate); expect(where.params).toEqual([7, 37, 0]); expect(where.sql).toContain('"claimInfoRevision"');
    const time = dialect.sqlToQuery(state.patch.updatedAt).sql; expect(time).toContain('GREATEST'); expect(time).toContain("interval '1 millisecond'");
  });
  it('revision overflow throws before any update or receipt, not fake success', async () => {
    state.pkg.claimInfoRevision = 2147483647; await expect(updateMemberPackageSourceSafe(7, 37, {}, operation)).rejects.toMatchObject({ code: 'CONFLICT' }); expect(state.patch).toBeNull(); expect(state.inserted).not.toHaveBeenCalled(); expect(state.rolledBack).toBe(true);
  });
  it('zero updated rows fail atomically and cannot store an operation receipt', async () => {
    state.updated = false; await expect(updateMemberPackageSourceSafe(7, 37, {}, operation)).rejects.toMatchObject({ code: 'CONFLICT' }); expect(state.inserted).not.toHaveBeenCalled(); expect(state.rolledBack).toBe(true);
  });
  it('changed updatedAt rejects the old frozen form before mutating', async () => {
    state.pkg.updatedAt = new Date(base.getTime() + 1); await expect(updateMemberPackageSourceSafe(7, 37, {}, operation)).rejects.toMatchObject({ code: 'CONFLICT' }); expect(state.patch).toBeNull(); expect(state.inserted).not.toHaveBeenCalled();
  });
  it('same key/hash confirmed receipt replays without edit or second write', async () => {
    state.receipt = { requestHash: operation.hash, resourceIds: [7] }; expect(await updateMemberPackageSourceSafe(7, 37, {}, operation)).toEqual({ replayed: true }); expect(state.patch).toBeNull(); expect(state.inserted).not.toHaveBeenCalled();
  });
  it('same key different payload or resource conflicts, preserving the original', async () => {
    state.receipt = { requestHash: 'b'.repeat(64), resourceIds: [7] }; await expect(updateMemberPackageSourceSafe(7, 37, {}, operation)).rejects.toMatchObject({ code: 'CONFLICT' });
    state.receipt = { requestHash: operation.hash, resourceIds: [8] }; await expect(updateMemberPackageSourceSafe(7, 37, {}, operation)).rejects.toMatchObject({ code: 'CONFLICT' }); expect(state.patch).toBeNull();
  });
  it('another owner / already shipped parcel cannot mutate or get a success receipt', async () => {
    state.pkg.userId = 38; await expect(updateMemberPackageSourceSafe(7, 37, {}, operation)).rejects.toMatchObject({ code: 'NOT_FOUND' }); expect(state.patch).toBeNull();
    state.pkg.userId = 37; state.pkg.shipmentId = 19; await expect(updateMemberPackageSourceSafe(7, 37, {}, operation)).rejects.toMatchObject({ code: 'BAD_REQUEST' }); expect(state.inserted).not.toHaveBeenCalled();
  });
});

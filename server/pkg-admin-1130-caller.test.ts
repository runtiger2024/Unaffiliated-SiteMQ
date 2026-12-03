import { beforeEach, describe, expect, it, vi } from 'vitest';
const io = vi.hoisted(() => ({ getPackageById: vi.fn(), edit: vi.fn(), getUserPermissions: vi.fn(), create: vi.fn(), update: vi.fn(), remove: vi.fn(), list: vi.fn(), notify: vi.fn(), review: vi.fn(), measureCreate: vi.fn(), measureUpdate: vi.fn(), measureDelete: vi.fn() }));
vi.mock('./db', () => ({ getPackageById: io.getPackageById, getUserPermissions: io.getUserPermissions, listPackageBoxes: io.list, createPackageBox: io.create, updatePackageBox: io.update, deletePackageBox: io.remove, listAllPackages: vi.fn(), getPackagesByIds: vi.fn(), listPendingReviewPackages: vi.fn(), listPackagesWithUrl: vi.fn(), getUserById: vi.fn(), listUsers: vi.fn(), createActivityLog: vi.fn(), getSettingByKey: vi.fn() }));
vi.mock('./db/packages', () => ({ findForecastedByTrackingNumber: vi.fn() }));
vi.mock('./linePush', () => ({ sendLinePush: vi.fn(), getSiteUrl: vi.fn() }));
vi.mock('./services/claimQueue', () => ({ editActiveClaim: io.edit, assignClaim: vi.fn(), reviewClaim: io.review, getClaimQueue: vi.fn(), getClaimHistory: vi.fn() }));
vi.mock('./services/claimNotifications', () => ({ notifyClaimResult: io.notify }));
vi.mock('./services/warehouses', () => ({ createPackagesWithWarehouse: vi.fn(), enrichPackageWarehouseIds: vi.fn(), updatePackageAtWarehouse: vi.fn(), updatePackagesAtWarehouse: vi.fn() }));
vi.mock('./services/packageSourceSafety', () => ({ assertSourcePackagePatch: vi.fn(), deletePackageSourceSafe: vi.fn(), hasPackageSource: vi.fn().mockReturnValue(false), updateAdminPackageSourceSafe: vi.fn() }));
vi.mock('./services/pkg-box-1130-measurements', async importOriginal => ({
  ...await importOriginal<typeof import('./services/pkg-box-1130-measurements')>(),
  createBoxMeasurement: io.measureCreate, updateBoxMeasurement: io.measureUpdate, deleteBoxMeasurement: io.measureDelete,
}));
import { packagesRouter } from './routers/admin/packages';
import { router } from './_core/trpc';
const routes = router({ admin: router({ packages: packagesRouter }) });
const caller = (role = 'admin', userId = 11) => routes.createCaller({ user: { id: userId, role, email: null }, req: { headers: {} }, res: {} } as any).admin.packages;
const payload = { id: 1491, requestId: 'qa_1130_evidence_001', expectedRevision: 4, productName: '合成桌', quantity: 2, productUrl: 'shop.synthetic.invalid/item', productImages: ['https://synthetic.invalid/product.jpg'], warehouseImages: ['https://synthetic.invalid/warehouse.jpg'], spec: '更新規格', note: '合成備註' };
beforeEach(() => {
  vi.clearAllMocks(); io.getPackageById.mockResolvedValue({ id: 1491, status: 'PENDING_REVIEW', userId: 22, claimInfoRevision: 4, warehouseId: 1 }); io.edit.mockResolvedValue({ success: true, packageId: 1491, revision: 5 }); io.getUserPermissions.mockResolvedValue([]);
  io.measureCreate.mockResolvedValue(123); io.measureUpdate.mockResolvedValue(undefined); io.measureDelete.mockResolvedValue(undefined);
});
function noUnlockedBoxCrud() { expect(io.create).not.toHaveBeenCalled(); expect(io.update).not.toHaveBeenCalled(); expect(io.remove).not.toHaveBeenCalled(); expect(io.list).not.toHaveBeenCalled(); }
describe('1130 real admin caller unchanged guard and controlled claim delegation', () => {
  it('URL and both photo groups reach one authorized revision kernel, productImages are not silently stripped', async () => {
    expect(await caller().update(payload)).toMatchObject({ success: true, revision: 5 });
    expect(io.edit).toHaveBeenCalledOnce(); expect(io.edit).toHaveBeenCalledWith(11, 1491, { productName: payload.productName, quantity: 2, productUrl: 'https://shop.synthetic.invalid/item', productImages: payload.productImages, warehouseImages: payload.warehouseImages, spec: payload.spec, note: payload.note }, { requestId: payload.requestId, expectedRevision: 4 });
  });
  it('active claim cannot submit a generic update without exact request key and revision', async () => { const { requestId, expectedRevision, ...generic } = payload; await expect(caller().update(generic)).rejects.toMatchObject({ code: 'PRECONDITION_REQUIRED' }); expect(io.edit).not.toHaveBeenCalled(); });
  it('photo limit validation rejects before any write', async () => { await expect(caller().update({ ...payload, productImages: Array(6).fill('https://synthetic.invalid/item.jpg') })).rejects.toMatchObject({ code: 'BAD_REQUEST' }); expect(io.edit).not.toHaveBeenCalled(); });
  it('unauthorized member fails the existing adminProcedure guard without kernel or DB write', async () => { await expect(caller('user', 22).update(payload)).rejects.toMatchObject({ code: 'FORBIDDEN' }); expect(io.edit).not.toHaveBeenCalled(); });
  // The unmocked service + actual SQL pending/mismatch/rollback regressions live
  // in pkg-admin-1130-legacy-kernel.test.ts. These assert exact adapter contracts.
  it.each(['create', 'update', 'delete'] as const)('legacy nested boxes %s delegates once and retains the old DTO without unlocked CRUD/sync', async method => {
    const input = method === 'create' ? { packageId: 1491, boxNumber: 1, weight: null } : method === 'update' ? { id: 123, packageId: 1491, length: null, width: null, height: null, weight: null } : { id: 123, packageId: 1491 };
    const service = { create: io.measureCreate, update: io.measureUpdate, delete: io.measureDelete }[method];
    expect(await (caller().boxes[method] as any)(input)).toEqual(method === 'create' ? { success: true, id: 123 } : { success: true });
    expect(service).toHaveBeenCalledOnce(); expect(service).toHaveBeenCalledWith(method === 'create' ? { ...input, quantity: 1 } : input, { id: 11, role: 'admin', email: null }); noUnlockedBoxCrud();
  });
  it.each(['create', 'update', 'delete'] as const)('legacy boxes %s retains the original adminProcedure rejection before service delegation', async method => {
    const input = method === 'create' ? { packageId: 1491 } : { id: 123, packageId: 1491 };
    await expect((caller('user', 22).boxes[method] as any)(input)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(io.measureCreate).not.toHaveBeenCalled(); expect(io.measureUpdate).not.toHaveBeenCalled(); expect(io.measureDelete).not.toHaveBeenCalled(); noUnlockedBoxCrud();
  });
  it.each(['create', 'update', 'delete'] as const)('legacy boxes %s validates packageId with the shared schema before service delegation', async method => {
    const input = method === 'create' ? { packageId: 0 } : { id: 123, packageId: 0 };
    await expect((caller().boxes[method] as any)(input)).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(io.measureCreate).not.toHaveBeenCalled(); expect(io.measureUpdate).not.toHaveBeenCalled(); expect(io.measureDelete).not.toHaveBeenCalled(); noUnlockedBoxCrud();
  });
  it('legacy boxes read contract remains array read only', async () => { io.list.mockResolvedValue([{ id: 123, packageId: 1491, boxNumber: 1 }]); expect(await caller().boxes.list({ packageId: 1491 })).toEqual([{ id: 123, packageId: 1491, boxNumber: 1 }]); });
  it('review still delegates existing exact CAS/category contract and notification service', async () => { const input = { packageId: 1491, action: 'approve' as const, billingCategory: 'configured_desk', requestId: 'qa_1130_review_001', expectedRevision: 5 }; io.review.mockResolvedValue({ success: true, packageId: 1491, revision: 6 }); io.notify.mockImplementation((value: any) => value); await caller().reviewClaim(input); expect(io.review).toHaveBeenCalledWith(11, input); expect(io.notify).toHaveBeenCalledWith({ success: true, packageId: 1491, revision: 6 }, 'approve'); });
});

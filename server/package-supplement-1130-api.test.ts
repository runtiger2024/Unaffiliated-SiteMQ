import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PgDialect } from 'drizzle-orm/pg-core';
const h = vi.hoisted(() => ({ pkg: null as any, receipt: null as any, patch: null as any, where: null as any, writes: 0, committed: 0, zero: false, claim: vi.fn(), forbidden: vi.fn(() => { throw new Error('LIVE_SIDE_EFFECT_FORBIDDEN'); }) }));
vi.mock('./db', () => {
  const tx: any = {
    execute: async () => undefined,
    select: () => { let table: any; const chain: any = { from: (t: any) => { table = t; return chain; }, where: () => chain, orderBy: () => chain, limit: async () => h.pkg ? [h.pkg] : [], for: async () => h.pkg ? [h.pkg] : [], then: (ok: any, no: any) => Promise.resolve(table?.operationKind ? h.receipt ? [h.receipt] : [] : h.pkg ? [h.pkg] : []).then(ok, no) }; return chain; },
    update: () => { const chain: any = { set: (p: any) => { h.patch = p; return chain; }, where: (w: any) => { h.where = w; return chain; }, returning: async () => { if (h.zero) return []; h.writes++; for (const [k,v] of Object.entries(h.patch)) if (!['claimInfoRevision','updatedAt'].includes(k)) h.pkg[k] = v; h.pkg.claimInfoRevision++; h.pkg.updatedAt = new Date(h.pkg.updatedAt.getTime() + 1); return [{ id: h.pkg.id }]; } }; return chain; },
    insert: () => ({ values: async (v: any) => { h.receipt = v; h.committed++; } }),
  };
  return { getDb: async () => tx, withTransaction: async (run: any) => run(tx), getPackageById: async () => h.pkg, listPackagesByUser: h.forbidden, searchUnclaimedPackages: h.forbidden, claimPackage: h.forbidden, getAdminUsersWithLine: async () => [] };
});
vi.mock('./linePush', () => ({ sendLinePush: h.forbidden, getSiteUrl: h.forbidden }));
vi.mock('./services/warehouses', () => ({ createPackagesWithWarehouse: h.forbidden }));
vi.mock('./services/memberOnboarding', () => ({ recordFirstPrealert: h.forbidden }));
vi.mock('./services/claimQueue', () => ({ requestMemberClaim: h.forbidden, submitMemberClaim: (...args: any[]) => h.claim(...args) }));
import { packagesRouter } from './routers/packages';
import { assertSourcePackagePatch, updateMemberPackageSourceSafe } from './services/packageSourceSafety';
import { packageSupplementRules } from '../shared/packageSupplement';
const at = '2026-11-30T02:17:06.000Z';
const evidence = { productUrl: 'https://example.invalid/desk', productImages: ['https://example.invalid/photo.jpg'] };
const caller = (id: number | null = 143296) => packagesRouter.createCaller({ user: id === null ? null : { id, role: 'user', isActive: true }, req: { headers: {} }, res: {} } as any);
const payload = () => ({ id: 1491, operationKey: 'supplement_1130_original', expectedUpdatedAt: at, ...evidence });
beforeEach(() => { h.pkg = { id: 1491, userId: 143296, trackingNumber: '800234921880', status: 'PENDING_REVIEW', claimReviewStatus: 'pending_review', claimRequestedAt: null, claimInfoSubmittedAt: new Date('2026-11-30T02:08:16Z'), claimInfoRevision: 4, updatedAt: new Date(at), productName: '辦公桌', quantity: 1, productImages: evidence.productImages, productUrl: null, shipmentId: null, sourceOrderId: null, sourceOrderItemId: null, warehouseId: 1, billingCategory: 'general', totalCalculatedFee: '99.00', arrivedBoxesJson: [{ weight: 12 }] }; h.receipt = null; h.patch = null; h.writes = 0; h.committed = 0; h.zero = false; h.claim.mockReset(); });
describe('1130 true protected router + source service, only mock transaction storage', () => {
  it.each(['RECEIVED', 'ARRIVED', 'PENDING_INFO', 'PENDING_REVIEW'])('%s evidence changes only photos/URL + revision/time, never ready or billing', async status => {
    h.pkg.status = status; const before = { ...h.pkg }; expect(await caller().update(payload())).toMatchObject({ success: true, replayed: false });
    expect(h.pkg.status).toBe(status); expect(h.pkg.claimReviewStatus).toBe('pending_review'); expect(h.pkg.claimRequestedAt).toBeNull(); expect(h.pkg.claimInfoSubmittedAt).toEqual(before.claimInfoSubmittedAt); expect(h.pkg.billingCategory).toBe(before.billingCategory); expect(h.pkg.arrivedBoxesJson).toBe(before.arrivedBoxesJson); expect(h.pkg.claimInfoRevision).toBe(5);
    expect(Object.keys(h.patch).sort()).toEqual(['claimInfoRevision','productImages','productUrl','updatedAt']); expect(h.writes).toBe(1); expect(h.committed).toBe(1);
    const q = new PgDialect().sqlToQuery(h.where); expect(q.params).toEqual([1491,143296,4]);
  });
  it('same key replay no second write; new key with stale revision time conflicts', async () => {
    await caller().update(payload()); await caller().update(payload()); expect(h.writes).toBe(1);
    h.receipt = null; await expect(caller().update({ ...payload(), operationKey: 'supplement_1130_new_key' })).rejects.toMatchObject({ code: 'CONFLICT' }); expect(h.writes).toBe(1);
  });
  it('zero CAS rows cannot create a receipt or report success', async () => { h.zero = true; await expect(caller().update(payload())).rejects.toMatchObject({ code: 'CONFLICT' }); expect(h.committed).toBe(0); });
  it.each(['productName','quantity','trackingNumber','modelNumber','spec','note'])('pending evidence rejects generic %s rather than changing other data', async key => { await expect(caller().update({ ...payload(), [key]: key === 'quantity' ? 2 : '不允許' })).rejects.toMatchObject({ code: 'BAD_REQUEST' }); expect(h.writes).toBe(0); });
  it.each(['status','billingCategory','weight','warehouseId','userId'])('strict API rejects physical/admin field %s', async key => { await expect(caller().update({ ...payload(), [key]: 9 } as any)).rejects.toMatchObject({ code: 'BAD_REQUEST' }); expect(h.writes).toBe(0); });
  it('owner/session/shipment guards remain; even shipmentId zero is treated linked', async () => {
    await expect(caller(null).update(payload())).rejects.toMatchObject({ code: 'UNAUTHORIZED' }); await expect(caller(999).update(payload())).rejects.toMatchObject({ code: 'NOT_FOUND' }); h.pkg.shipmentId = 0; await expect(caller().update(payload())).rejects.toMatchObject({ code: 'BAD_REQUEST' }); expect(h.writes).toBe(0);
  });
  it.each(['IN_SHIPMENT','SHIPPED','DELIVERED','CANCELLED','RETURNED'])('%s is not newly editable', async status => { h.pkg.status = status; await expect(caller().update(payload())).rejects.toMatchObject({ code: 'BAD_REQUEST' }); expect(h.writes).toBe(0); });
  it('pending-review supports URL-only evidence, received still requires photos', async () => { await caller().update({ ...payload(), productImages: [] }); expect(h.pkg.status).toBe('PENDING_REVIEW'); h.pkg.status = 'RECEIVED'; h.pkg.updatedAt = new Date(at); h.receipt = null; await expect(caller().update({ ...payload(), productImages: [] })).rejects.toMatchObject({ code: 'BAD_REQUEST' }); });
  it('direct service cannot change status or billing; mall snapshot is immutable', async () => { await expect(updateMemberPackageSourceSafe(1491,143296,{ status: 'RECEIVED' } as any,{ key:'direct_test_1130',hash:'a'.repeat(64),expectedUpdatedAt:at })).rejects.toMatchObject({ code:'BAD_REQUEST' }); expect(() => assertSourcePackagePatch({ ...h.pkg, sourceOrderId: 1 }, { productName: '覆蓋訂單' }, true)).toThrow(); });
  it('PENDING_INFO uses original dedicated claim-info once, with exact revision, not generic status patch', async () => {
    h.pkg.status = 'PENDING_INFO'; h.claim.mockResolvedValue({ success:true, revision:5, submittedAt:at, replayed:false });
    const result = await caller().submitClaimInfo({ packageId:1491,requestId:'claim_1130_original',expectedRevision:4,productName:'辦公桌',quantity:1,productUrl:evidence.productUrl,billingCategory:'general' });
    expect(result.revision).toBe(5); expect(h.claim).toHaveBeenCalledTimes(1); expect(h.claim.mock.calls[0]).toMatchObject([1491,143296,{ status:'PENDING_REVIEW',claimReviewStatus:'pending_review' },{ requestId:'claim_1130_original',expectedRevision:4 }]); expect(h.writes).toBe(0);
  });
  it('rules deny shipment and keep claim independent from unknown historical requestedAt', () => { expect(packageSupplementRules({ status:'PENDING_INFO' }).canSubmitClaim).toBe(true); expect(packageSupplementRules({ status:'PENDING_REVIEW' }).canSubmitClaim).toBe(false); expect(packageSupplementRules({ status:'RECEIVED',shipmentId:0 }).canEdit).toBe(false); });
});

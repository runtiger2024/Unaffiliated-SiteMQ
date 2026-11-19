import { describe, expect, it } from 'vitest';
import { fixtureGX } from './v402-gx-fixture';
import { customerShipmentEvent } from '../shared/shipmentCustomerGuidance';

const guards = [
  { invoiceNumber: 'LOCAL-INVOICE' }, { invoiceStatus: 'issued' }, { invoiceStatus: 'allowance' },
  { containerDate: new Date('2026-01-01') }, { loadingDate: new Date('2026-01-01') },
  { paymentProof: 'LOCAL-PROOF' }, { paymentStatus: 'paid' }, { paymentStatus: 'reviewing' }, { paymentStatus: 'approved' },
];
describe('GX actual dedicated admin caller using original db wrapper and locked lifecycle writer', () => {
  it.each([undefined, 'REVIEW_RETURNED'] as const)('reject preserves guards/writer/package release; explicit metadata only: %s', async publicReasonCode => {
    const f = fixtureGX(); f.seed();
    await expect(f.caller().admin.shipments.reject({ id: 8, returnReason: '內部說明不公開', ...(publicReasonCode ? { publicReasonCode } : {}) })).resolves.toEqual({ success: true });
    expect(f.state.shipments.get(8)).toMatchObject({ status: 'RETURNED', revision: 5, returnReason: '內部說明不公開', adminNote: '退回原因: 內部說明不公開' });
    expect(f.state.events).toHaveLength(1);
    expect(f.state.events[0]).toMatchObject({ source: 'admin_return', actorUserId: 37, previousStatus: 'PENDING', status: 'RETURNED', shipmentRevision: 5, metadata: publicReasonCode ? { publicReasonCode } : null });
    expect(f.packageWrites).toHaveBeenCalledWith(51, { shipmentId: null, status: 'RECEIVED' });
    expect(f.state.notifications).toHaveLength(1);
    expect(f.forbidden).not.toHaveBeenCalled();
    const projected = customerShipmentEvent({ id: 1, ...f.state.events[0] });
    expect(projected.publicReasonCode).toBe(publicReasonCode ?? null);
    expect(JSON.stringify(projected)).not.toContain('內部說明不公開');
  });
  it.each([undefined, 'CUSTOMER_REQUEST_CANCEL'] as const)('batchCancel preserves dedupe and original writer options: %s', async publicReasonCode => {
    const f = fixtureGX(); f.seed();
    expect(await f.caller().admin.shipments.batchCancel({ ids: [8, 8], reason: '內部取消說明', ...(publicReasonCode ? { publicReasonCode } : {}) })).toEqual({ cancelled: [8], skipped: [] });
    expect(f.state.shipments.get(8)).toMatchObject({ status: 'CANCELLED', revision: 5, adminNote: '取消原因: 內部取消說明' });
    expect(f.state.events).toHaveLength(1);
    expect(f.state.events[0]).toMatchObject({ source: 'admin_batch_cancel', actorUserId: 37, status: 'CANCELLED', shipmentRevision: 5, metadata: publicReasonCode ? { publicReasonCode } : null });
    expect(f.state.notifications).toHaveLength(1); expect(f.packageWrites).toHaveBeenCalledOnce(); expect(f.forbidden).not.toHaveBeenCalled();
  });
  it.each(guards)('reject original financial/packing guards remain: %j', async patch => {
    const f = fixtureGX(); const { paymentStatus, ...shipmentPatch } = patch as any;
    f.seed(8, shipmentPatch); if (paymentStatus) f.state.payments.set(8, { status: paymentStatus });
    await expect(f.caller().admin.shipments.reject({ id: 8, returnReason: '原因', publicReasonCode: 'REVIEW_RETURNED' })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(f.state.events).toHaveLength(0); expect(f.state.locks).toHaveLength(0); expect(f.packageWrites).not.toHaveBeenCalled(); expect(f.forbidden).not.toHaveBeenCalled();
  });
  it.each(guards)('batchCancel original financial/packing guards remain: %j', async patch => {
    const f = fixtureGX(); const { paymentStatus, ...shipmentPatch } = patch as any;
    f.seed(8, shipmentPatch); if (paymentStatus) f.state.payments.set(8, { status: paymentStatus });
    const result = await f.caller().admin.shipments.batchCancel({ ids: [8], reason: '原因', publicReasonCode: 'CUSTOMER_REQUEST_CANCEL' });
    expect(result.cancelled).toEqual([]); expect(result.skipped).toMatchObject([{ id: 8, code: 'CANCEL_BLOCKED' }]);
    expect(f.state.events).toHaveLength(0);
    expect(f.state.locks).toContainEqual({ table: 'shipments', mode: 'update', ids: [8] });
    expect(f.state.locks.every(lock => ['update', 'share'].includes(lock.mode))).toBe(true);
    expect(f.packageWrites).not.toHaveBeenCalled(); expect(f.forbidden).not.toHaveBeenCalled();
  });
  it.each(['PENDING_PAYMENT', 'OCEAN_EXPRESS', 'PROCESSING', 'CUSTOMS_INSPECTION', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'RETURNED', 'UNKNOWN'])('reject original status deny %s', async status => {
    const f = fixtureGX(); f.seed(8, { status });
    await expect(f.caller().admin.shipments.reject({ id: 8, returnReason: '原因', publicReasonCode: 'REVIEW_RETURNED' })).rejects.toMatchObject({ code: 'BAD_REQUEST', message: '此狀態的集運單無法退回' });
    expect(f.state.events).toHaveLength(0); expect(f.forbidden).not.toHaveBeenCalled();
  });
  it.each(['PROCESSING', 'CUSTOMS_INSPECTION', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'RETURNED', 'UNKNOWN'])('batchCancel original status block %s', async status => {
    const f = fixtureGX(); f.seed(8, { status });
    expect(await f.caller().admin.shipments.batchCancel({ ids: [8], reason: '原因', publicReasonCode: 'CUSTOMER_REQUEST_CANCEL' })).toMatchObject({ cancelled: [], skipped: [{ id: 8, code: 'CANCEL_BLOCKED' }] });
    expect(f.state.events).toHaveLength(0); expect(f.forbidden).not.toHaveBeenCalled();
  });
  it.each(['CUSTOMER_REQUEST_CANCEL', 'CUSTOMS_RANDOM_INSPECTION', 'LOGISTICS_REARRANGEMENT', 'UNKNOWN', null])('reject validates controlled status-compatible literal before dispatch: %j', async code => {
    const f = fixtureGX(); f.seed();
    await expect(f.caller().admin.shipments.reject({ id: 8, returnReason: '原因', publicReasonCode: code } as any)).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(f.db.getShipmentById).not.toHaveBeenCalled(); expect(f.state.events).toHaveLength(0);
  });
  it.each(['REVIEW_RETURNED', 'CUSTOMS_RANDOM_INSPECTION', 'LOGISTICS_REARRANGEMENT', 'UNKNOWN', null])('batchCancel validates controlled status-compatible literal before dispatch: %j', async code => {
    const f = fixtureGX(); f.seed();
    await expect(f.caller().admin.shipments.batchCancel({ ids: [8], reason: '原因', publicReasonCode: code } as any)).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(f.db.getShipmentById).not.toHaveBeenCalled(); expect(f.state.events).toHaveLength(0);
  });
  it('missing shipment: original NOT_FOUND and batch skipped semantics retained', async () => {
    const f = fixtureGX();
    await expect(f.caller().admin.shipments.reject({ id: 8, returnReason: '原因', publicReasonCode: 'REVIEW_RETURNED' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(await f.caller().admin.shipments.batchCancel({ ids: [8], reason: '原因', publicReasonCode: 'CUSTOMER_REQUEST_CANCEL' })).toEqual({ cancelled: [], skipped: [{ id: 8, code: 'NOT_FOUND', reason: '找不到可取消的集運單' }] });
  });
  it.each([[], ['packages'], ['transfers'], ['logs']].map(permissions => ({ permissions })))('actual unchanged role middleware denies permission $permissions', async ({ permissions }) => {
    const f = fixtureGX(); f.seed(); f.state.permissions = permissions;
    await expect(f.caller('user').admin.shipments.reject({ id: 8, returnReason: '原因', publicReasonCode: 'REVIEW_RETURNED' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(f.caller('user').admin.shipments.batchCancel({ ids: [8], reason: '原因', publicReasonCode: 'CUSTOMER_REQUEST_CANCEL' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(f.db.getShipmentById).not.toHaveBeenCalled();
  });
  it.each([['shipments'], ['super_admin']].map(permissions => ({ permissions })))('original scoped permission still allows $permissions', async ({ permissions }) => {
    const f = fixtureGX(); f.seed(); f.state.permissions = permissions;
    await f.caller('user').admin.shipments.reject({ id: 8, returnReason: '原因', publicReasonCode: 'REVIEW_RETURNED' });
    expect(f.state.events).toHaveLength(1);
  });
  it('unauthenticated dedicated procedures do not dispatch', async () => {
    const f = fixtureGX(); f.seed();
    await expect(f.caller('user', null).admin.shipments.reject({ id: 8, returnReason: '原因' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(f.caller('user', null).admin.shipments.batchCancel({ ids: [8], reason: '原因' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(f.db.getShipmentById).not.toHaveBeenCalled();
  });
  it('legacy reject writer still rejects revision race without event/release', async () => {
    const f = fixtureGX(); f.seed(); f.state.racePatch = { revision: 5 };
    await expect(f.caller().admin.shipments.reject({ id: 8, returnReason: '原因' })).rejects.toMatchObject({ code: 'CONFLICT', message: 'REVISION_CONFLICT' });
    expect(f.state.events).toHaveLength(0); expect(f.packageWrites).not.toHaveBeenCalled();
  });
  it('V409 cancellation reads latest locked revision, not stale preflight', async () => {
    const f = fixtureGX(); f.seed(); f.state.racePatch = { revision: 5 };
    expect(await f.caller().admin.shipments.batchCancel({ids:[8],reason:'原因'})).toEqual({cancelled:[8],skipped:[]});
    expect(f.state.shipments.get(8).revision).toBe(6);
  });
  it('completed record rejects legacy return early and cancellation reports guarded skip', async () => {
    const f = fixtureGX(); f.seed(8, {completedAt:new Date('2026-01-01')});
    await expect(f.caller().admin.shipments.reject({id:8,returnReason:'原因'})).rejects.toMatchObject({code:'BAD_REQUEST'});
    expect(await f.caller().admin.shipments.batchCancel({ids:[8],reason:'原因'})).toMatchObject({cancelled:[],skipped:[{id:8,code:'CANCEL_BLOCKED'}]});
    expect(f.state.events).toHaveLength(0);expect(f.packageWrites).not.toHaveBeenCalled();
  });
  it('V409 clean AWAITING_REVIEW can cancel through the guarded transaction', async () => {
    const f=fixtureGX();f.seed(8,{status:'AWAITING_REVIEW'});
    expect(await f.caller().admin.shipments.batchCancel({ids:[8],reason:'原因',publicReasonCode:'CUSTOMER_REQUEST_CANCEL'})).toEqual({cancelled:[8],skipped:[]});
    expect(f.state.shipments.get(8).status).toBe('CANCELLED');expect(f.packageWrites).toHaveBeenCalledOnce();
  });
  it('writer update failure rolls back status/metadata and never releases packages', async () => {
    const f = fixtureGX(); f.seed(); f.state.writerFailure = true;
    await expect(f.caller().admin.shipments.reject({ id: 8, returnReason: '原因', publicReasonCode: 'REVIEW_RETURNED' })).rejects.toThrow('GX_LOCAL_TX_UPDATE_FAILURE');
    expect(f.state.shipments.get(8).status).toBe('PENDING'); expect(f.state.events).toHaveLength(0); expect(f.state.notifications).toHaveLength(0); expect(f.packageWrites).not.toHaveBeenCalled();
  });
});

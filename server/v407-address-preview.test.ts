import { beforeEach, describe, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({ failed: false, config: { version: 2, revision: 'a'.repeat(64), coveragePolicy: 'confirmed_only', zones: [
  { id: 'normal', label: '一般地區', level: 'normal', fee: 0, zipCodes: ['100'], areas: [] },
  { id: 'water', label: '水里鄉', level: 'remote_1', fee: 1800, zipCodes: ['553'], areas: ['水里鄉'] },
] } }));
vi.mock('./services/remoteDeliverySettings', () => ({ loadRemoteDeliverySettings: vi.fn(async () => { if (state.failed) throw new Error('LOCAL_ONLY_SETTING_FAILURE'); return state.config; }), REMOTE_SETTING_KEYS: [] }));
import { resolveV402CentralDelivery } from './services/v402CentralDelivery';
import { shipmentPreviewFailure } from '../client/src/lib/shipmentPreviewFeedback';
const revision = 'a'.repeat(64), address = '台南市東區崇道路100號';
beforeEach(() => { state.failed = false; });
describe('V407 address binding compares equivalent glyphs without changing stored text', () => {
  it.each(['臺南市東區崇道路100號', '台南市東區崇道路１００號', ' 臺南市東區崇道路１００號 '])('auto accepts same address glyph variant: %s', async selectionAddress => {
    const input = { shippingAddress: address, expectedRemoteRevision: revision, remoteSelection: { source: 'auto' as const, address: selectionAddress, expectedRevision: revision } };
    expect(await resolveV402CentralDelivery(input)).toMatchObject({ deliveryLocationRate: 0, requiresConfirmation: false, source: 'auto' });
    expect(input.shippingAddress).toBe(address); expect(input.remoteSelection.address).toBe(selectionAddress);
  });
  it('manual also accepts equivalent glyphs', async () => { expect(await resolveV402CentralDelivery({ shippingAddress: address, remoteSelection: { source: 'manual', optionId: 'normal', address: '臺南市東區崇道路１００號', expectedRevision: revision } })).toMatchObject({ deliveryLocationRate: 0, source: 'manual' }); });
  it.each(['台南市東區崇道路101號', '台南市北區崇道路100號', '701 台南市東區崇道路100號', '台南市東區崇道路100號2樓'])('a real address change still requires reconfirmation: %s', async other => {
    await expect(resolveV402CentralDelivery({ shippingAddress: address, remoteSelection: { source: 'auto', address: other, expectedRevision: revision } })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });
  it('top-level stale revision cannot pass using a current selection', async () => { await expect(resolveV402CentralDelivery({ shippingAddress: address, expectedRemoteRevision: 'b'.repeat(64), remoteSelection: { source: 'auto', address, expectedRevision: revision } })).rejects.toMatchObject({ code: 'CONFLICT' }); });
  it('current top-level revision cannot override a stale selection', async () => { await expect(resolveV402CentralDelivery({ shippingAddress: address, expectedRemoteRevision: revision, remoteSelection: { source: 'auto', address, expectedRevision: 'b'.repeat(64) } })).rejects.toMatchObject({ code: 'CONFLICT' }); });
  it('loaded remote range still ignores a client zero fee', async () => { const shippingAddress = '南投縣水里鄉民權路12號'; expect(await resolveV402CentralDelivery({ shippingAddress, deliveryLocationRate: 0, remoteSelection: { source: 'auto', address: shippingAddress, expectedRevision: revision } })).toMatchObject({ deliveryLocationRate: 1800 }); });
  it('a remote address cannot be manually downgraded to normal', async () => { const shippingAddress = '南投縣水里鄉民權路12號'; await expect(resolveV402CentralDelivery({ shippingAddress, remoteSelection: { source: 'manual', optionId: 'normal', address: shippingAddress, expectedRevision: revision } })).rejects.toMatchObject({ code: 'BAD_REQUEST' }); });
  it('setting failure still fails closed', async () => { state.failed = true; await expect(resolveV402CentralDelivery({ shippingAddress: address })).rejects.toMatchObject({ code: 'SERVICE_UNAVAILABLE' }); });
  it('Chinese house numbers remain accepted when address binding matches', async () => { const shippingAddress = '台南市東區崇道路一百號'; expect(await resolveV402CentralDelivery({ shippingAddress, remoteSelection: { source: 'auto', address: shippingAddress, expectedRevision: revision } })).toMatchObject({ deliveryLocationRate: 0, requiresConfirmation: false }); });
});
describe('V407 preview errors are actionable but do not expose arbitrary server messages', () => {
  it.each([
    ['部分包裹尚未提供商品照片或商品連結，請先在包裹詳情補交資料，讓客服完成報關與計價確認後再建立集運單', 'supplement', '商品照片'],
    ['找不到可集運的包裹', 'packages', '包裹'],
    ['部分包裹無法集運，請重新選擇', 'packages', '狀態'],
    ['包裹倉庫已停用，請聯絡客服', 'packages', '倉庫'],
    ['選擇的倉庫與包裹不一致，請重新選擇同倉包裹', 'packages', '同一倉庫'],
    ['包裹倉庫不同或尚未確認，請聯絡客服確認', 'packages', '倉庫'],
    ['請依目前收件地址重新確認派送地區。', 'address', '地址'],
    ['地址尚未確認派送費，請補充完整地址、手動確認派送地區或聯絡客服。', 'address', '派送'],
  ])('safe classification for %s', (message, recovery, fragment) => { const result = shipmentPreviewFailure({ data: { code: 'BAD_REQUEST', httpStatus: 400 }, message }); expect(result.recovery).toBe(recovery); expect(result.message).toContain(fragment); expect(result.message).not.toBe('請檢查填寫內容後再試。'); });
  it.each(['SECRET_TEST_DO_NOT_SHOW', '__proto__', 'constructor', 'toString', '[{"path":["internal"],"message":"LOCAL_SECRET"}]'])('unknown 400 never leaks raw error: %s', message => { const result = shipmentPreviewFailure({ data: { code: 'BAD_REQUEST' }, message }); expect(result.message).toContain('填寫內容已保留'); expect(result.message).not.toContain(message); expect(result.recovery).toBe('packages'); });
  it('conflict asks for reconfirmation without echoing server text', () => { const result = shipmentPreviewFailure({ data: { code: 'CONFLICT' }, message: 'LOCAL_SECRET' }); expect(result.recovery).toBe('address'); expect(result.message).not.toContain('LOCAL_SECRET'); });
  it('unauthorized cannot reuse an allowlisted business message', () => { expect(shipmentPreviewFailure({ data: { code: 'UNAUTHORIZED' }, message: '找不到可集運的包裹' })).toEqual({ message: '登入已失效，請重新登入後再操作。', recovery: 'none' }); });
  it('network failures offer only an explicit user retry', () => { expect(shipmentPreviewFailure(new Error('LOCAL_SECRET'))).toMatchObject({ recovery: 'retry' }); expect(shipmentPreviewFailure(new Error('LOCAL_SECRET')).message).not.toContain('LOCAL_SECRET'); });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { adminRankingRequest, parseAdminRanking, safeAdminRankingAvatar } from '../client/src/lib/adminCoinRanking';
import { createContentSettingSaveController } from '../client/src/lib/contentSettingSave';
import { getWebSession, resetWebSession } from '../client/src/lib/v402W0/session';
import { LINE_NOTIFICATION_EVENTS, readLinePushSettings, toggleCurrentLineEvents, isLineNotificationEvent } from '../shared/lineNotificationEvents';
import { visibleAdminContentOwners, readAdminContentTab, ADMIN_SETTINGS_TABS } from '../client/src/lib/adminContentNavigation';
import { DEFAULT_PUSH_SETTINGS } from './linePush';
beforeEach(async () => { await resetWebSession(11); });
describe('榜單管理安全核對', () => {
  it('月末與週一零時採台灣時區', () => {
    expect(adminRankingRequest('wealth', 'month', 1, new Date('2026-11-30T16:00:00Z')).month).toBe('2026-12');
    expect(adminRankingRequest('wealth', 'week', 1, new Date('2026-12-13T15:59:59Z')).week).toBe('2026-12-07');
    expect(adminRankingRequest('wealth', 'week', 1, new Date('2026-12-13T16:00:00Z')).week).toBe('2026-12-14');
  });
  const request = { kind: 'wealth' as const, period: 'week' as const, week: '2026-12-14', page: 1, pageSize: 6 };
  const dto = () => ({ automatic: true, timezone: 'Asia/Taipei', period: 'week', month: null, week: '2026-12-14', startAt: '2026-12-13T16:00:00.000Z', endAt: '2026-12-20T16:00:00.000Z', page: 1, pageSize: 6, total: 1, valueBasis: 'PERIOD_NET_CREDITS', items: [{ rank: 1, maskedMemberNo: 'RP***56', coins: 123, avatarUrl: 'https://attacker.invalid/image', name: 'PRIVATE_NAME', memberNo: 'RP123456' }] });
  it('白名單投影不公開姓名原 RP，惡意頭像不用', () => {
    const value = parseAdminRanking(dto(), request);
    expect(value.items).toEqual([{ rank: 1, memberNo: 'RP***56', avatarUrl: null, value: 123 }]);
    expect(JSON.stringify(value)).not.toMatch(/PRIVATE|RP123456|attacker/);
  });
  it.each(['http://profile.line-scdn.net/abc', 'https://profile.line-scdn.net/abc?token=1', 'https://profile.line-scdn.net.evil.test/abc', 'https://user@profile.line-scdn.net/abc', 'https://profile.line-scdn.net/abc#x', 'https://profile.line-scdn.net/abc\n'])('拒絕不安全網址 %s', value => expect(safeAdminRankingAvatar(value)).toBeNull());
  it('接受原 LINE 安全 profile CDN', () => expect(safeAdminRankingAvatar('https://profile.line-scdn.net/opaque/large')).toBe('https://profile.line-scdn.net/opaque/large'));
  it.each([
    { timezone: 'UTC' }, { week: '2026-12-07' }, { startAt: '2026-12-14T00:00:00.000Z' }, { valueBasis: 'AVAILABLE_BALANCE' }, { total: 2 }, { items: [{ rank: 1, maskedMemberNo: 'RP123456', coins: 123 }] }, { items: [{ rank: 2, maskedMemberNo: 'RP***56', coins: 123 }] }, { items: [{ rank: 1, maskedMemberNo: 'RP***56', coins: 1.2 }] },
  ])('拒絕錯誤或過期回應 %j', delta => expect(() => parseAdminRanking({ ...dto(), ...delta }, request)).toThrow());
});
describe('現行事件與內容索引', () => {
  it('backend defaults 差集只剩明確封存事件', () => {
    const keys = LINE_NOTIFICATION_EVENTS.map(event => event.key);
    expect(Object.keys(DEFAULT_PUSH_SETTINGS).filter(key => !keys.includes(key as any)).sort()).toEqual(['agent_application_admin', 'agent_payment_proof_admin', 'agent_subscription_approved', 'furniture_status']);
    expect(keys).toEqual(expect.arrayContaining(['status_ocean_express', 'status_customs_inspection', 'mall_order', 'payment_proof_admin']));
  });
  it('全啟用／停用只動現行事件，保封存及未知歷史值', () => {
    const stored = readLinePushSettings({ payment_proof_admin: false, agent_application_admin: false, furniture_status: false, historical_key: true });
    expect(toggleCurrentLineEvents(stored, true)).toMatchObject({ payment_proof_admin: true, agent_application_admin: false, furniture_status: false, historical_key: true });
    expect(isLineNotificationEvent('agent_subscription_approved')).toBe(false);
    expect(() => readLinePushSettings(undefined)).toThrow();
    expect(() => readLinePushSettings({ payment_proof_admin: 'true' })).toThrow();
  });
  it('索引依原权限篩選，封存入口不加入', () => {
    expect(visibleAdminContentOwners(['line_settings']).map(item => item.path)).toEqual(['/admin/line-settings#push', '/admin/line-settings#logs']);
    expect(visibleAdminContentOwners(['settings']).map(item => item.path)).toEqual(expect.arrayContaining(['/admin/settings#bank', '/admin/settings#ranking']));
    expect(visibleAdminContentOwners([])).toEqual([]);
    expect(readAdminContentTab('#ranking', ADMIN_SETTINGS_TABS, 'company')).toBe('ranking');
    expect(visibleAdminContentOwners(['super_admin']).map(item => item.path).join(' ')).not.toMatch(/agent-subscriptions|invite-campaigns|furniture|notes|community/);
  });
});
describe('保存與原設定核對', () => {
  it('讀取缺漏不送出；成功 ACK 才顯示保存', async () => {
    const controller = createContentSettingSaveController(), write = vi.fn(async () => ({ success: true }));
    expect(await controller.save(false, { bank_info: { account: 'synthetic' } }, write)).toBe('ignored'); expect(write).not.toHaveBeenCalled();
    expect(await controller.save(true, { bank_info: { account: 'synthetic' } }, write)).toBe('saved');
  });
  it('UNKNOWN 鎖原 payload，讀取不同值不解鎖且不重送', async () => {
    const controller = createContentSettingSaveController(), write = vi.fn(async () => { throw Error('lost acknowledgement'); });
    expect(await controller.save(true, { line_push_settings: { payment_proof_admin: false } }, write)).toBe('unknown');
    expect(await controller.save(true, { line_push_settings: { payment_proof_admin: true } }, write)).toBe('ignored');
    expect(await controller.confirm(async () => ({ payment_proof_admin: true }))).toBe(false);
    expect(controller.state).toBe('unknown'); expect(write).toHaveBeenCalledTimes(1);
    expect(await controller.confirm(async () => ({ payment_proof_admin: false }))).toBe(true); expect(controller.state).toBe('idle');
  });
  it('兩鍵部分保存未知不重送，需兩個原值都相同', async () => {
    const controller = createContentSettingSaveController(), write = vi.fn().mockResolvedValueOnce({ success: true }).mockRejectedValueOnce(Error('lost'));
    expect(await controller.save(true, { overdue_reminder_auto: 'false', overdue_reminder_days: '3' }, write)).toBe('unknown');
    expect(await controller.confirm(async key => key.endsWith('auto') ? 'false' : '4')).toBe(false);
    expect(await controller.confirm(async key => key.endsWith('auto') ? 'false' : '3')).toBe(true); expect(write).toHaveBeenCalledTimes(2);
  });
  it('切帳及卸載使後續保存與核對失效', async () => {
    const controller = createContentSettingSaveController(); const scope = getWebSession(); await resetWebSession(12);
    expect(scope.accountId).toBe(11); expect(await controller.save(true, { bank_info: {} }, vi.fn())).toBe('ignored');
    const second = createContentSettingSaveController(); second.invalidate(); expect(second.isCurrent()).toBe(false);
  });
});

import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { claimQueueInput } from '@shared/claimQueue';

const fake = vi.hoisted(() => ({
  reads: [] as { key: string; enabled: boolean; read: () => unknown }[],
  fetchRecord: vi.fn(), fetchHistory: vi.fn(), fetchQueue: vi.fn(), writeCreate: vi.fn(), writeDelete: vi.fn(),
  record: null as any,
  history: { events: [{ id: 1, action: 'ASSIGN_PACKAGE_USER', createdAt: '2026-12-16T01:00:00Z' }], notifications: [{ activityId: 1, userId: 5, state: 'unknown', attemptedAt: null }] } as any,
  queue: { data: [], total: 65, counts: { unclaimed: 65, pending_info: 3, pending_review: 4 }, notificationCounts: { notification_failed: 2, notification_unnotified: 1 } } as any,
}));
vi.mock('@/lib/trpc', () => ({ trpc: {
  useUtils: () => ({ admin: { packages: { getById: { fetch: fake.fetchRecord }, claimHistory: { fetch: fake.fetchHistory }, claimQueue: { fetch: fake.fetchQueue }, list: { invalidate: vi.fn() } } } }),
  warehouse: { selectableWarehouses: { useQuery: () => ({ data: [{ id: 4, name: '原倉甲' }] }) } },
  calculator: { config: { useQuery: () => ({ data: { rates: { categories: { general: { name: '普貨' } } } }, isLoading: false }) } },
  admin: { packages: { create: { useMutation: () => ({ mutate: fake.writeCreate, isPending: false }) }, delete: { useMutation: () => ({ mutate: fake.writeDelete, isPending: false }) } } },
} }));
vi.mock('./v402WA/core', () => ({
  useWACurrent: () => () => true,
  useWASession: () => ({ epoch: 1, accountId: 7 }),
  safeOperationError: () => '操作未確認', reliableTime: (value: unknown) => value ? String(value) : '未提供',
  useWARead: (key: string, read: () => unknown, enabled = true) => {
    fake.reads.push({ key, read, enabled });
    return { value: key.startsWith('claim-history:') ? fake.history : key.startsWith('claim-queue:') ? fake.queue : fake.record, hasConfirmedData: true, pending: false, failureKind: null, reload: vi.fn() };
  },
}));
vi.mock('@/components/UiText', () => ({ UiText: ({ id, fallback }: any) => <span data-ui-text={id}>{fallback}</span> }));
vi.mock('@/components/AdminDashboardLayout', () => ({ default: ({ children }: any) => <main>{children}</main> }));
vi.mock('@/components/ui/button', () => ({ Button: ({ variant: _variant, busy: _busy, ...props }: any) => <button {...props} /> }));
vi.mock('@/components/ui/input', () => ({ Input: (props: any) => <input {...props} /> }));
vi.mock('@/components/ui/label', () => ({ Label: (props: any) => <label {...props} /> }));
vi.mock('@/components/ui/textarea', () => ({ Textarea: (props: any) => <textarea {...props} /> }));
vi.mock('@/components/ui/badge', () => ({ Badge: ({ variant: _variant, ...props }: any) => <span {...props} /> }));
vi.mock('@/components/ImageUpload', () => ({ ImageUpload: () => <div data-image-upload /> }));
vi.mock('@/components/RecoverableSection', () => ({ RecoverableSection: ({ children, hasConfirmedData }: any) => hasConfirmedData ? <section>{children}</section> : <section /> }));
vi.mock('@/components/PackagePhoto', () => ({ PackagePhotoGroups: ({ item }: any) => <div data-record-photos={item.id}>商品照片／倉庫入庫照片</div> }));
vi.mock('@/components/StatusBadge', () => ({ PaginationBar: ({ page, limit, total }: any) => <div data-page={page} data-limit={limit} data-total={total}>分頁</div> }));
vi.mock('./v402WA/ClaimActionPanel', () => ({ ClaimActionPanel: ({ mode, packageId }: any) => <section data-original-claim-mode={mode} data-package-id={packageId}><input defaultValue="保留原輸入" /><button type="button">原人工確認</button></section> }));

import AdminUnclaimed from './AdminUnclaimed';
import { ClaimHistoryPanel } from './v402WA/ClaimHistoryPanel';
import { UNCLAIMED_QUEUES, UnclaimedRecordWorkspace, claimStatusLabel, retainUnclaimedRecord, unclaimedQueueInput, type UnclaimedQueue } from '@/components/admin/workspace-5-unclaimed';
import { AdminWorkSections } from '@/components/admin/AdminWorkspaces';
const record = { id: 11, trackingNumber: '物流原案001', productName: '原商品', quantity: 2, memberNo: 'RP001', userName: '會員甲', warehouseName: '原倉甲', warehouseId: 4, status: 'UNCLAIMED', billingCategory: 'general' };
const workspace = (initial: 'data' | 'member' | 'billing' | 'result') => renderToStaticMarkup(<UnclaimedRecordWorkspace record={record} initial={initial} onBack={vi.fn()} onCompleted={vi.fn()} billingLabel={() => '普貨'} />);

beforeEach(() => { vi.clearAllMocks(); fake.reads.length = 0; fake.record = null; fake.history.notifications = [{ activityId: 1, userId: 5, state: 'unknown', attemptedAt: null }]; });

describe('第5單元：五清單原讀取契約', () => {
  it('提供相同工作切換的五個獨立清單', () => { expect(UNCLAIMED_QUEUES.map(item => item.id)).toEqual(['unclaimed', 'review', 'pending_info', 'notification_failed', 'notification_unnotified']); });
  it.each([
    ['unclaimed', 'unclaimed'], ['review', 'pending_review'], ['pending_info', 'pending_info'],
    ['notification_failed', 'notification_failed'], ['notification_unnotified', 'notification_unnotified'],
  ] as const)('%s 僅對應原stage %s、30筆與原倉', (queue, stage) => {
    const input = unclaimedQueueInput(queue, '  RP001  ', '4', 3);
    expect(input).toEqual({ page: 3, limit: 30, stage, search: 'RP001', warehouseId: 4 });
    expect(claimQueueInput.parse(input)).toEqual(input);
    expect(fake.writeCreate).not.toHaveBeenCalled(); expect(fake.writeDelete).not.toHaveBeenCalled();
  });
  it('空條件保持undefined，不猜會員或原倉', () => { expect(unclaimedQueueInput('notification_unnotified', ' ', '', 1)).toEqual({ page: 1, limit: 30, stage: 'notification_unnotified', search: undefined, warehouseId: undefined }); });
  it('保留原未辨識狀態，不冒稱已完成', () => { expect(claimStatusLabel('UNKNOWN')).toBe('UNKNOWN'); expect(claimStatusLabel(undefined)).toBe('待確認'); });
});

describe('第5單元：保留案件身份的純函式', () => {
  it('重開同案只更新工作序號，不換資料或增加第二副本', () => {
    const first = retainUnclaimedRecord([], record, 'member');
    const next = retainUnclaimedRecord(first, { ...record, productName: '不同清單投影' }, 'result');
    expect(next).toHaveLength(1); expect(next[0].record).toBe(record); expect(next[0].selection).toBe(2); expect(next[0].initial).toBe('result'); expect(first[0].initial).toBe('member');
  });
  it('開其他案件仍保留先前原案與工作', () => {
    const first = retainUnclaimedRecord([], record, 'billing'); const next = retainUnclaimedRecord(first, { ...record, id: 12 }, 'data');
    expect(next).toHaveLength(2); expect(next[0]).toBe(first[0]); expect(next[0].record.id).toBe(11); expect(next[1].record.id).toBe(12);
  });
});

describe('第5單元：真React靜態渲染的整頁接線', () => {
  it('案件為非Dialog整頁；四種內容保留且未選hidden/inert', () => {
    const html = workspace('data');
    expect(html).toContain('data-admin-record'); expect(html).not.toContain('role="dialog"');
    expect(html).toContain('認領資料'); expect(html).toContain('核對會員與原倉'); expect(html).toContain('計費審核'); expect(html).toContain('結果與歷史');
    expect(html).toMatch(/hidden="" inert=""[^>]*data-admin-work-panel="member"/);
    expect(html).not.toContain('data-original-claim-mode'); expect(fake.reads.find(item => item.key.startsWith('claim-history:'))?.enabled).toBe(false);
  });
  it.each([['member', 'assign'], ['billing', 'review']] as const)('明確選%s只啟動原%s元件，不合併writer', (work, mode) => {
    const html = workspace(work); expect(html).toContain(`data-original-claim-mode="${mode}"`);
    expect(html).not.toContain(`data-original-claim-mode="${mode === 'assign' ? 'review' : 'assign'}"`); expect(fake.writeCreate).not.toHaveBeenCalled(); expect(fake.writeDelete).not.toHaveBeenCalled();
  });
  it('結果頁只開原案歷史並保留通知未知警示', () => {
    const html = workspace('result'); expect(html).toContain('通知結果待確認不代表未認領'); expect(html).toContain('不重複發送 LINE');
    expect(fake.reads.find(item => item.key.startsWith('claim-history:'))?.enabled).toBe(true); expect(html).not.toContain('data-original-claim-mode');
  });
  it('整頁資料使用最新原案讀取，而非僅有清單投影', () => {
    fake.record = { ...record, productName: '最新原商品', status: 'PENDING_REVIEW', modelNumber: '原型號' };
    const html = workspace('data'); expect(html).toContain('最新原商品'); expect(html).toContain('原型號'); expect(html).toContain('最近讀取狀態');
    const read = fake.reads.find(item => item.key === 'unclaimed-record:11'); read?.read(); expect(fake.fetchRecord).toHaveBeenCalledWith({ id: 11 }, { staleTime: 0, retry: false });
  });
  it('五清單導覽與30筆分頁於搜尋入口可見，不顯示所有歷史', () => {
    const html = renderToStaticMarkup(<AdminUnclaimed />); expect(html).toContain('aria-label="選擇認領案件清單"');
    for (const item of UNCLAIMED_QUEUES) expect(html).toContain(item.label);
    expect(html).toContain('aria-label="搜尋認領案件"'); expect(html).toContain('data-limit="30"'); expect(html).toContain('data-total="65"');
    expect(fake.reads.filter(item => item.key.startsWith('claim-history:'))).toHaveLength(0); expect(fake.writeCreate).not.toHaveBeenCalled(); expect(fake.writeDelete).not.toHaveBeenCalled();
    const read = fake.reads.find(item => item.key.startsWith('claim-queue:')); read?.read(); expect(fake.fetchQueue).toHaveBeenCalledWith(unclaimedQueueInput('unclaimed', '', '', 1));
  });
  it('共用工作只顯選中，仍渲染未選中輸入且選頁按鈕為button', () => {
    const html = renderToStaticMarkup(<AdminWorkSections active="data" sections={[{ id: 'data', label: '資料', content: <p>原資料</p> }, { id: 'billing', label: '計費', content: <input defaultValue="未保存草稿" /> }]} />);
    expect(html).toContain('value="未保存草稿"'); expect(html).toMatch(/hidden="" inert=""[^>]*data-admin-work-panel="billing"/); expect(html).toContain('type="button"');
  });
});

describe('第5單元：通知歷史只讀', () => {
  it('無精確通知紀錄仍待確認，未提供重發入口', () => {
    fake.history.notifications = []; const html = renderToStaticMarkup(<ClaimHistoryPanel packageId={11} />);
    expect(html).toContain('無精確關聯通知紀錄，結果待確認。'); expect(html).toContain('不提供人工重寄。'); expect(html).toContain('查看最新原作業與通知紀錄');
    fake.reads[0].read(); expect(fake.fetchHistory).toHaveBeenCalledWith({ packageId: 11 }); expect(fake.writeCreate).not.toHaveBeenCalled();
  });
  it('LINE受理不被顯示為送達；讀取使用同packageId', () => {
    fake.history.notifications[0].state = 'accepted'; const html = renderToStaticMarkup(<ClaimHistoryPanel packageId={11} refreshKey={2} />);
    expect(html).toContain('已送交 LINE（未確認送達／已讀）'); expect(fake.reads[0].key).toBe('claim-history:11:2');
  });
});

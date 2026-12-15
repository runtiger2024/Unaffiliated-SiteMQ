import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
const rpc = vi.hoisted(() => ({ settings: new Map<string, any>(), failed: false, write: vi.fn(), ranking: vi.fn(), permissions: ['settings', 'line_settings'], read: vi.fn(), list: [] as any[] }));
vi.mock('@/lib/trpc', () => ({ trpc: {
  useUtils: () => ({ client: { piggyCoins: { ranking: { query: rpc.ranking } }, admin: { settings: { get: { query: rpc.read }, upsert: { mutate: rpc.write }, starBossFeatures: { query: async () => ({}) } } } }, admin: { settings: { list: { invalidate: vi.fn() } } }, public: { clientFeatures: { invalidate: vi.fn() }, setting: { invalidate: vi.fn() } } }),
  adminRoles: { myPermissions: { useQuery: () => ({ data: rpc.permissions, isLoading: false, isError: false, isFetching: false }) } },
  admin: { settings: { list: { useQuery: () => ({ data: rpc.list, isLoading: false, isError: rpc.failed, isFetching: false, refetch: vi.fn() }) }, get: { useQuery: ({ key }: any) => ({ data: rpc.settings.has(key) ? { value: rpc.settings.get(key) } : undefined, isLoading: false, isError: rpc.failed, isFetching: false }) }, upsert: { useMutation: () => ({ mutateAsync: rpc.write, mutate: rpc.write, isPending: false }) } }, lineBroadcast: { sendTest: { useMutation: () => ({ mutate: vi.fn(), isPending: false }) } } },
} }));
vi.mock('@/_core/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 11, role: 'admin' }, loading: false, error: null }) }));
vi.mock('@/components/AdminDashboardLayout', () => ({ default: ({ children }: any) => <main>{children}</main> }));
vi.mock('@/pages/admin/v402WA/LineDiagnosticsPanel', () => ({ LineDiagnosticsPanel: () => null }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock('@/components/ui/tabs', async () => {
  const React = await import('react'); const context = React.createContext<any>(null);
  return { Tabs: ({ value, onValueChange, children }: any) => <context.Provider value={{ value, onValueChange }}>{children}</context.Provider>, TabsList: ({ children }: any) => <div>{children}</div>, TabsTrigger: ({ value, children }: any) => { const current = React.useContext(context); return <button onClick={() => current.onValueChange(value)}>{children}</button>; }, TabsContent: ({ value, children }: any) => React.useContext(context).value === value ? <section>{children}</section> : null };
});
vi.mock('@/components/ui/switch', () => ({ Switch: ({ checked, onCheckedChange }: any) => <button role="switch" aria-checked={checked} onClick={() => onCheckedChange(!checked)}>切換</button> }));
vi.mock('@/components/ui/avatar', () => ({ Avatar: ({ children }: any) => <span>{children}</span>, AvatarImage: ({ src, alt }: any) => src ? <img src={src} alt={alt} /> : null, AvatarFallback: ({ children }: any) => <span>{children}</span> }));
import AdminSettings from '../src/pages/admin/AdminSettings';
import AdminLineSettings from '../src/pages/admin/AdminLineSettings';
import { AdminCoinRankingPanel } from '../src/components/admin/AdminCoinRankingPanel';
import { AdminContentWorkIndex } from '../src/components/admin/AdminContentWorkIndex';
import { resetWebSession } from '../src/lib/v402W0/session';
let root: Root, container: HTMLDivElement;
const flush = async () => { await act(async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); }); };
const mount = async (element: React.ReactNode) => { await act(async () => root.render(element)); await flush(); };
const click = async (label: string) => { const button = [...container.querySelectorAll('button')].find(button => button.textContent?.trim() === label); expect(button, label).toBeTruthy(); await act(async () => button!.click()); await flush(); };
beforeEach(async () => {
  vi.clearAllMocks(); await resetWebSession(11); rpc.failed = false;
  rpc.settings = new Map([['line_channel_id', 'synthetic'], ['line_channel_secret', 'synthetic'], ['line_channel_access_token', 'synthetic'], ['line_push_settings', { payment_proof_admin: false, agent_application_admin: false, furniture_status: false }], ['overdue_reminder_auto', 'false'], ['overdue_reminder_days', '3']]);
  rpc.list = [{ key: 'bank_info', value: { bankName: '合成銀行', branch: '合成分行', account: 'TEST_ACCOUNT', holder: '合成戶名', swiftCode: '' } }];
  rpc.write.mockResolvedValue({ success: true }); rpc.read.mockImplementation(async ({ key }) => ({ value: rpc.settings.get(key) }));
  window.history.replaceState(null, '', '/admin/line-settings#push');
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
  rpc.ranking.mockImplementation(async (request: any) => ({ ...request, month: request.month ?? null, week: request.week ?? null, timezone: 'Asia/Taipei', startAt: request.period === 'week' ? new Date(Date.parse(request.week + 'T00:00:00Z') - 8 * 3600000).toISOString() : request.period === 'month' ? new Date(Date.UTC(Number(request.month.slice(0,4)), Number(request.month.slice(5)) - 1, 1) - 8 * 3600000).toISOString() : null, endAt: request.period === 'week' ? new Date(Date.parse(request.week + 'T00:00:00Z') - 8 * 3600000 + 7 * 86400000).toISOString() : request.period === 'month' ? new Date(Date.UTC(Number(request.month.slice(0,4)), Number(request.month.slice(5)), 1) - 8 * 3600000).toISOString() : null, automatic: true, valueBasis: request.kind === 'ambassador' ? 'QUALIFIED_DIRECT_BINDINGS' : request.period === 'all' ? 'AVAILABLE_BALANCE' : 'PERIOD_NET_CREDITS', total: 1, items: [{ rank: 1, maskedMemberNo: 'RP***56', coins: 100, referrals: 2, avatarUrl: 'https://evil.invalid/image', name: 'PRIVATE_NAME', memberNo: 'RP123456' }] }));
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); });
it('原 LINE 開關真 render 補海快海關商城付款憑證，不復活封存；保存不送通知', async () => {
  await mount(<AdminLineSettings />);
  expect(container.textContent).toMatch(/已轉海快/); expect(container.textContent).toMatch(/海關查驗/); expect(container.textContent).toMatch(/商城訂單通知/); expect(container.textContent).toMatch(/新付款憑證上傳/);
  expect(container.textContent).not.toMatch(/星星老闆|家具訂單/);
  await click('全部啟用'); await click('儲存開關設定');
  expect(rpc.write).toHaveBeenCalledWith({ key: 'line_push_settings', category: 'line', value: expect.objectContaining({ payment_proof_admin: true, agent_application_admin: false, furniture_status: false }) });
});
it('讀取失敗即鎖保存；UNKNOWN 真操作不得重送，核對原值才解鎖', async () => {
  rpc.failed = true; await mount(<AdminLineSettings />);
  expect(container.querySelector<HTMLButtonElement>('button')?.disabled).toBe(false);
  const save = [...container.querySelectorAll('button')].find(button => button.textContent?.trim() === '儲存開關設定')!;
  expect(save.disabled).toBe(true); expect(rpc.write).not.toHaveBeenCalled();
  rpc.failed = false; await mount(<AdminLineSettings />);
  rpc.write.mockRejectedValueOnce(Error('lost acknowledgement'));
  await click('儲存開關設定'); expect(container.textContent).toContain('勿重送');
  await click('儲存開關設定'); expect(rpc.write).toHaveBeenCalledTimes(1);
  rpc.read.mockResolvedValue({ value: { ...Object.fromEntries((await import('../../shared/lineNotificationEvents')).LINE_NOTIFICATION_EVENTS.map(event => [event.key, true])), payment_proof_admin: false, agent_application_admin: false, furniture_status: false } });
  await click('核對目前設定'); expect(container.textContent).toContain('原送出內容相同');
});
it('榜單真讀取與切週榜只顯示安全投影；切帳不留舊榜', async () => {
  await mount(<AdminCoinRankingPanel />);
  expect(container.textContent).toContain('RP***56'); expect(container.textContent).not.toMatch(/PRIVATE_NAME|RP123456/);
  expect(container.querySelector('img[src="https://evil.invalid/image"]')).toBeNull();
  expect(container.querySelector('img[alt="小跑豬預設頭像"]')).toBeTruthy();
  await click('本週榜'); expect(rpc.ranking).toHaveBeenLastCalledWith(expect.objectContaining({ period: 'week', page: 1 }));
  rpc.ranking.mockRejectedValue(Error('unauthorized')); await act(async () => { await resetWebSession(12); }); await flush();
  expect(container.textContent).not.toContain('RP***56'); expect(container.textContent).toContain('讀取未確認');
});
it('內容索引真 render 新入口只沿原權限', async () => {
  await mount(<AdminContentWorkIndex />);
  expect(container.querySelector('a[href="/admin/settings#ranking"]')).toBeTruthy();
  expect(container.querySelector('a[href="/admin/settings#bank"]')).toBeTruthy();
  expect(container.querySelector('a[href="/admin/line-settings#push"]')).toBeTruthy();
  expect(container.textContent).not.toMatch(/星星老闆|家具代購/);
});

it('原管理設定頁銀行與榜單入口真 render，讀取失敗停止保存', async () => {
  window.history.replaceState(null, '', '/admin/settings#bank');
  await mount(<AdminSettings />);
  expect(container.textContent).toContain('收款銀行帳戶');
  await click('儲存銀行帳戶');
  expect(rpc.write).toHaveBeenCalledWith({ key: 'bank_info', category: 'payment', value: expect.objectContaining({ account: 'TEST_ACCOUNT' }) });
  await click('榜單核對'); expect(container.textContent).toContain('同分先達成者'); expect(container.textContent).toContain('RP***56');
  await click('銀行帳戶'); rpc.failed = true; await mount(<AdminSettings />);
  expect([...container.querySelectorAll('button')].find(button => button.textContent?.trim() === '儲存銀行帳戶')!.disabled).toBe(true);
});

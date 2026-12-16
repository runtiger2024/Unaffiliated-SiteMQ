import React, { act } from 'react';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { getQueryKey } from '@trpc/react-query';
import { observable } from '@trpc/server/observable';
import { TRPCClientError } from '@trpc/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { trpc } from '../client/src/lib/trpc';
import { WarehouseExceptionPanel } from '../client/src/components/WarehouseExceptionPanel';
import { isPrivateWebQuery, registerWebSessionCleaner, resetWebSession } from '../client/src/lib/v402W0/session';

// Real ReactDOM/JSDOM, tRPC provider and QueryClient. RPC boundary is synthetic;
// there is no server, DB, credential, external HTTP, browser scan or live mutation.
const tools = createRequire(path.resolve(import.meta.dirname, '../../tools/warehouse-ui/package.json'));
const { JSDOM } = tools('jsdom');
const io = { permissions: vi.fn(), list: vi.fn(), detail: vi.fn(), candidates: vi.fn(), receipt: vi.fn(), warehouses: vi.fn(), pkg: vi.fn(), create: vi.fn(), append: vi.fn() };
const paths: string[] = [];
let createRoot: typeof import('react-dom/client').createRoot;
let auth: any, dom: any, host: HTMLDivElement, root: Root, qc: QueryClient, client: ReturnType<typeof trpc.createClient>, dispose: () => void;
const emptyList = { items: [], total: 0, page: 1, limit: 30, hasMore: false };
const caseRow = { id: 9, packageId: 5, trackingNumber: 'SYNTHETIC-CASE-9', status: 'OPEN', revision: 7, originalWarehouseId: 2, observedWarehouseId: 2, responsibleWarehouseId: null, assigneeId: null, reason: '標籤待核對', createdAt: new Date('2026-11-28T00:00:00Z') };
const rpc: Record<string, (...args: any[]) => any> = {
  'auth.me': () => auth,
  'public.uiText': () => ({ revision: 0, entries: [] }),
  'admin.uiText.list': () => ({ revision: 0, entries: [] }),
  'adminRoles.myPermissions': (...args) => io.permissions(...args),
  'admin.warehouseExceptions.list': (...args) => io.list(...args),
  'admin.warehouseExceptions.get': (...args) => io.detail(...args),
  'admin.warehouseExceptions.candidates': (...args) => io.candidates(...args),
  'admin.warehouseExceptions.receipt': (...args) => io.receipt(...args),
  'admin.warehouseExceptions.create': (...args) => io.create(...args),
  'admin.warehouseExceptions.append': (...args) => io.append(...args),
  'warehouses.adminList': (...args) => io.warehouses(...args),
  'admin.packages.getById': (...args) => io.pkg(...args),
};
const deferred = <T,>() => { let resolve!: (v: T) => void; let reject!: (v: unknown) => void; const promise = new Promise<T>((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
const text = () => host.textContent ?? '';
const button = (label: string) => { const el = Array.from(host.querySelectorAll('button')).find(node => node.textContent === label); if (!el) throw new Error(`Missing button: ${label}`); return el; };
async function click(label: string) { await act(async () => { button(label).click(); }); }
async function change(selector: string, value: string) {
  const el = host.querySelector(selector) as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
  if (!el) throw new Error(`Missing input: ${selector}`);
  const proto = el.tagName === 'SELECT' ? dom.window.HTMLSelectElement.prototype : el.tagName === 'TEXTAREA' ? dom.window.HTMLTextAreaElement.prototype : dom.window.HTMLInputElement.prototype;
  await act(async () => { Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value); el.dispatchEvent(new dom.window.Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); });
}
async function settle() { await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)); }); }
async function mount(props: React.ComponentProps<typeof WarehouseExceptionPanel> = {}) {
  await act(async () => root.render(<trpc.Provider client={client} queryClient={qc}><QueryClientProvider client={qc}><WarehouseExceptionPanel {...props}/></QueryClientProvider></trpc.Provider>));
  await settle();
}
function expectNoContentRPCs() { for (const name of ['list', 'detail', 'candidates', 'receipt', 'warehouses', 'pkg', 'create', 'append'] as const) expect(io[name], name).not.toHaveBeenCalled(); }
function expectNoWrites() { expect(io.create).not.toHaveBeenCalled(); expect(io.append).not.toHaveBeenCalled(); }
beforeEach(async () => {
  for (const mock of Object.values(io)) mock.mockReset(); paths.length = 0;
  dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/admin/warehouse-scan', pretendToBeVisual: true });
  for (const key of ['window', 'document', 'navigator', 'HTMLElement', 'HTMLInputElement', 'HTMLSelectElement', 'HTMLTextAreaElement', 'Element', 'Node', 'Event', 'MouseEvent', 'MutationObserver', 'sessionStorage']) vi.stubGlobal(key, dom.window[key]);
  vi.stubGlobal('getComputedStyle', dom.window.getComputedStyle.bind(dom.window)); vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  ({ createRoot } = await import('react-dom/client'));
  auth = { id: 11, role: 'user', isActive: true }; await resetWebSession(11);
  io.permissions.mockResolvedValue(['warehouse_scan', 'warehouse_find', 'packages']);
  io.list.mockResolvedValue(emptyList); io.detail.mockResolvedValue({ case: { ...caseRow }, events: [], capabilities: { comment: true, handoff: true, accept: false, resolve: true } });
  io.candidates.mockResolvedValue([{ id: 22, name: '測試倉管', memberNo: 'RP000022' }]); io.receipt.mockResolvedValue({ state: 'unconfirmed' });
  io.warehouses.mockResolvedValue([{ id: 2, name: '測試主倉', isActive: true }]);
  io.pkg.mockResolvedValue({ id: 5, trackingNumber: 'SYNTHETIC-PACKAGE-5', warehouseId: 2, warehouseImages: [], productImages: [] });
  io.create.mockResolvedValue({ case: { id: 9 }, event: { id: 100 }, resultRevision: 1 }); io.append.mockResolvedValue({ case: { id: 9 }, event: { id: 101 }, resultRevision: 8 });
  qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } } });
  dispose = registerWebSessionCleaner(async () => { await qc.cancelQueries({ predicate: isPrivateWebQuery }); qc.removeQueries({ predicate: isPrivateWebQuery }); });
  client = trpc.createClient({ links: [() => ({ op }) => observable(observer => {
    paths.push(op.path); let alive = true;
    const handler = rpc[op.path];
    Promise.resolve().then(() => { if (!handler) throw new Error(`UNCONFIGURED_RPC:${op.path}`); return handler(op.input); }).then(data => { if (alive) { observer.next({ result: { data } }); observer.complete(); } }, error => { if (alive) observer.error(TRPCClientError.from(error)); });
    return () => { alive = false; };
  })] });
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); dispose(); qc.clear(); await settle(); dom.window.close(); vi.unstubAllGlobals(); });

describe('exception permission gate: actual DOM, cache, fresh permissions and session resets', () => {
  it.each([
    ['warehouse_scan', 'warehouse_find', 'packages'],
    ['warehouse_scope:2'],
    ['warehouse_scan', 'warehouse_scope:2', 'assignments'],
    [],
  ].map(grants => ({ grants })))('scan/scope-only grants show compact notice and never dispatch inaccessible RPCs ($grants)', async ({ grants }) => {
    io.permissions.mockResolvedValue(grants); await mount({ packageId: 5, observedWarehouseId: 2 });
    expect(text()).toBe('異常件請交由有倉庫管理權限的人員處理'); expectNoContentRPCs();
    expect(host.querySelector('h2')).toBeNull(); expect(host.querySelector('input, select, textarea, button')).toBeNull();
    expect(io.permissions).toHaveBeenCalledOnce();
  });
  it('does not trust a fresh-looking super_admin grant seeded in the shared query cache', async () => {
    qc.setQueryData(getQueryKey(trpc.adminRoles.myPermissions, undefined, 'query'), ['super_admin']);
    qc.setQueryDefaults(getQueryKey(trpc.adminRoles.myPermissions), { staleTime: Infinity });
    const read = deferred<string[]>(); io.permissions.mockReturnValue(read.promise); await mount({ packageId: 5 });
    expect(text()).toContain('正在載入異常包裹處理權限'); expectNoContentRPCs();
    await act(async () => read.resolve(['warehouse_scan', 'packages'])); await settle();
    expect(text()).toBe('異常件請交由有倉庫管理權限的人員處理'); expectNoContentRPCs(); expect(io.permissions).toHaveBeenCalledOnce();
  });
  it.each(['warehouses', 'super_admin'])('effective %s grants mount list only after the late permission resolves', async grant => {
    const read = deferred<string[]>(); io.permissions.mockReturnValue(read.promise); await mount(); expectNoContentRPCs();
    await act(async () => read.resolve([grant])); await settle();
    expect(text()).toContain('異常包裹與處理交接'); expect(io.list).toHaveBeenCalledOnce(); expect(io.warehouses).toHaveBeenCalledOnce(); expectNoWrites();
  });
  it('legacy role admin still has normal list access without a delegated-grant dependency', async () => {
    auth.role = 'admin'; await mount(); expect(text()).toContain('異常包裹與處理交接'); expect(io.list).toHaveBeenCalledOnce(); expectNoWrites();
  });
  it('permission failure is honest, safely retryable and never a fake empty list or leaked raw error', async () => {
    io.permissions.mockRejectedValueOnce(new Error('secret SQL credential provider unavailable')); await mount();
    expect(text()).toContain('暫時無法取得異常包裹處理權限'); expect(text()).not.toContain('目前沒有符合條件的案件'); expect(text()).not.toContain('secret'); expectNoContentRPCs();
    io.permissions.mockResolvedValue(['warehouses']); await click('重新整理'); await settle(); expect(io.permissions).toHaveBeenCalledTimes(3); expect(qc.getQueryCache().getAll().some(query => !!(query.queryKey[1] as any)?.uiTextScope)).toBe(true); expect(io.list).toHaveBeenCalledOnce(); expectNoWrites();
  });
  it('logout before late grant never mounts content or reads under the logged-out scope', async () => {
    const read = deferred<string[]>(); io.permissions.mockReturnValue(read.promise); await mount({ packageId: 5 });
    await act(async () => { auth = null; await resetWebSession(null); await qc.invalidateQueries({ queryKey: getQueryKey(trpc.auth.me) }); });
    await act(async () => read.resolve(['super_admin'])); await settle();
    expect(text()).not.toContain('異常包裹與處理交接'); expect(text()).toContain('請重新登入'); expectNoContentRPCs();
  });
  it('late account A grant cannot authorize scan-only account B', async () => {
    const read = deferred<string[]>(); io.permissions.mockReturnValueOnce(read.promise).mockResolvedValue(['warehouse_scan']); await mount();
    await act(async () => { auth = { id: 22, role: 'user', isActive: true }; await resetWebSession(22); await qc.invalidateQueries({ queryKey: getQueryKey(trpc.auth.me) }); });
    await settle(); await act(async () => read.resolve(['super_admin'])); await settle();
    expect(text()).toBe('異常件請交由有倉庫管理權限的人員處理'); expectNoContentRPCs(); expect(io.permissions).toHaveBeenCalledTimes(2);
  });
  it('logout unmounts an already visible list and late detail cannot republish private case', async () => {
    io.permissions.mockResolvedValue(['warehouses']); io.list.mockResolvedValue({ ...emptyList, items: [caseRow], total: 1 }); await mount();
    const read = deferred<any>(); io.detail.mockReturnValue(read.promise); await click('查看例外案件 9');
    await act(async () => { auth = null; await resetWebSession(null); await qc.invalidateQueries({ queryKey: getQueryKey(trpc.auth.me) }); });
    await act(async () => read.resolve({ case: { ...caseRow, trackingNumber: 'PRIVATE-ACCOUNT-A' }, events: [], capabilities: {} })); await settle();
    expect(text()).not.toContain('PRIVATE-ACCOUNT-A'); expect(text()).not.toContain('SYNTHETIC-CASE-9'); expectNoWrites();
  });
});

describe('authorized exception operations and Taiwan copy remain intact in actual DOM', () => {
  it('single warehouse gets accurate explanation; default OTHER retains every actual category and previews without writes', async () => {
    auth.role = 'admin'; await mount({ packageId: 5, observedWarehouseId: 2 });
    expect(text()).toContain('目前只有一個啟用倉庫「測試主倉」'); expect(text()).toContain('不代表包裹放錯倉'); expect(text()).not.toContain('多倉例外');
    await click('登記異常包裹'); const category = Array.from(host.querySelectorAll('select')).find(el => Array.from(el.options).some(option => option.value === 'OTHER'))!;
    expect(category.value).toBe('OTHER'); expect(Array.from(category.options).map(option => option.value)).toEqual(['WRONG_WAREHOUSE', 'LABEL_MISMATCH', 'DAMAGED', 'MISSING', 'OTHER']);
    await change('[aria-label="例外原因"]', '已核對標籤需補充說明'); await click('預覽例外操作'); expectNoWrites();
    await click('最後確認例外操作'); expect(io.create).toHaveBeenCalledOnce(); expect(io.create.mock.calls[0][0]).toMatchObject({ packageId: 5, observedWarehouseId: 2, category: 'OTHER', reason: '已核對標籤需補充說明' });
    expect(io.create.mock.calls[0][0]).not.toHaveProperty('warehouseId'); expect(text()).toContain('例外操作已有保存紀錄');
  });
  it('warehouse-delegated actor can view/detail/handoff using real candidate endpoint, no package-management fetch without its grant', async () => {
    io.permissions.mockResolvedValue(['warehouses']); io.list.mockResolvedValue({ ...emptyList, items: [caseRow], total: 1 }); await mount(); await click('查看例外案件 9');
    expect(io.detail).toHaveBeenCalledWith({ id: 9 }); expect(io.candidates).toHaveBeenCalledOnce(); expect(io.pkg).not.toHaveBeenCalled();
    const operation = host.querySelector('[aria-label="例外追加操作"]') as HTMLSelectElement; expect(operation.value).toBe('COMMENT');
    await change('[aria-label="例外追加操作"]', 'HANDOFF');
    expect((host.querySelector('[aria-label="例外責任倉"]') as HTMLSelectElement).value).toBe(''); expect((host.querySelector('[aria-label="例外承接人"]') as HTMLSelectElement).value).toBe(''); expectNoWrites();
    await change('[aria-label="例外責任倉"]', '2'); await change('[aria-label="例外承接人"]', '22'); await change('[aria-label="例外原因"]', '已人工核對後交接'); await click('預覽例外操作'); expectNoWrites();
    await click('最後確認例外操作'); expect(io.append).toHaveBeenCalledOnce(); expect(io.append.mock.calls[0][0]).toMatchObject({ id: 9, type: 'HANDOFF', expectedRevision: 7, responsibleWarehouseId: 2, assigneeId: 22, reason: '已人工核對後交接' });
    expect(io.append.mock.calls[0][0].requestId).toMatch(/^wa_/); expect(io.pkg).not.toHaveBeenCalled(); expect(io.create).not.toHaveBeenCalled();
  });
  it('warehouse-only package panel never attempts the separately protected package RPC or fabricates confirmed evidence', async () => {
    io.permissions.mockResolvedValue(['warehouses']); await mount({ packageId: 5, observedWarehouseId: 2 }); await click('登記異常包裹');
    expect(io.pkg).not.toHaveBeenCalled(); expect(text()).toContain('尚無包裹管理權限可核對此包裹');
    await change('[aria-label="例外原因"]', '待包裹管理者核對'); await click('預覽例外操作');
    expect(text()).toContain('案件尚未送出'); expect(Array.from(host.querySelectorAll('button')).some(node => node.textContent === '最後確認例外操作')).toBe(false); expectNoWrites();
  });
  it('warehouse plus packages grants keep existing package-photo evidence selection and exact append payload', async () => {
    io.permissions.mockResolvedValue(['warehouses', 'packages']); io.list.mockResolvedValue({ ...emptyList, items: [caseRow], total: 1 });
    io.pkg.mockResolvedValue({ id: 5, trackingNumber: 'SYNTHETIC-PACKAGE-5', warehouseId: 2, warehouseImages: ['https://example.invalid/synthetic.jpg'], productImages: [] });
    await mount(); await click('查看例外案件 9'); expect(io.pkg).toHaveBeenCalledWith({ id: 5 });
    await change('[aria-label="例外追加操作"]', 'EVIDENCE');
    const label = Array.from(host.querySelectorAll('label')).find(node => node.textContent?.includes('引用本案倉庫照片 1'))!;
    await act(async () => (label.querySelector('input') as HTMLInputElement).click());
    await change('[aria-label="例外原因"]', '引用已核對的既有照片'); await click('預覽例外操作'); expectNoWrites();
    await click('最後確認例外操作'); expect(io.append.mock.calls[0][0]).toMatchObject({ id: 9, expectedRevision: 7, type: 'EVIDENCE', evidencePackagePhotoIndexes: [0] });
  });
  it('list filters and pagination still send real values rather than permission fallback data', async () => {
    auth.role = 'admin'; io.list.mockResolvedValue({ ...emptyList, hasMore: true, total: 31 }); await mount(); await click('例外下一頁');
    expect(io.list).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2, limit: 30, sort: 'updated_desc' }));
    await change('[aria-label="例外狀態"]', 'IN_PROGRESS'); expect(io.list).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1, status: 'IN_PROGRESS' }));
    await change('[aria-label="例外搜尋"]', ' RP0099 '); expect(io.list).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1, search: 'RP0099' })); expectNoWrites();
  });
  it('initial list failure still offers GET retry, never claims a successful empty list', async () => {
    auth.role = 'admin'; io.list.mockRejectedValueOnce(new Error('synthetic list unavailable')); await mount(); expect(text()).not.toContain('目前沒有符合條件的案件');
    await click('重新整理'); expect(io.list).toHaveBeenCalledTimes(2); expect(text()).toContain('目前沒有符合條件的案件'); expectNoWrites();
  });
});


describe('exception record workspaces preserve original operation', () => {
  it('case selection opens an individual record, retains draft through history and cancels dirty return', async () => {
    auth.role = 'admin'; io.list.mockResolvedValue({ ...emptyList, items: [caseRow], total: 1 }); await mount(); await click('查看例外案件 9'); await settle();
    expect(host.querySelector('[data-admin-record]')).not.toBeNull(); await change('[aria-label="例外原因"]', '保留核對原因');
    const input = host.querySelector('[aria-label="例外原因"]') as HTMLTextAreaElement;
    await click('資料與處理紀錄'); expect(input.isConnected).toBe(true); await click('處理案件'); expect(input.value).toBe('保留核對原因');
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false); await click('返回異常案件清單'); expect(confirm).toHaveBeenCalled(); expect(input.isConnected).toBe(true); expectNoWrites(); confirm.mockRestore();
  });
  it('unknown original create keeps the record and blocks return without resending', async () => {
    auth.role = 'admin'; io.create.mockRejectedValue(new Error('synthetic connection interrupted')); await mount({ packageId: 5, observedWarehouseId: 2 });
    await click('登記異常包裹'); await change('[aria-label="例外原因"]', '核對後登記'); await click('預覽例外操作'); await click('最後確認例外操作'); await settle();
    expect(io.create).toHaveBeenCalledOnce(); expect(button('返回異常案件清單').disabled).toBe(true); expect(host.querySelector('[data-admin-record]')).not.toBeNull(); expect(io.append).not.toHaveBeenCalled();
  });
});

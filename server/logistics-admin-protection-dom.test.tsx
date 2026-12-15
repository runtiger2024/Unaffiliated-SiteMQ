import React, { act } from 'react';
import { createRequire } from 'node:module';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
const { JSDOM } = createRequire(import.meta.url)('/home/ubuntu/reports/pkg-fix-20261130/tools/users-qa/node_modules/jsdom');
const h = vi.hoisted(() => ({ epoch: 1, role: 'admin', query: {} as any, save: vi.fn(), toggle: vi.fn(), invalidate: vi.fn() }));
vi.mock('../client/src/_core/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 90, role: h.role }, sessionScope: { epoch: h.epoch }, isCurrentSession: (scope: any) => scope.epoch === h.epoch }) }));
vi.mock('../client/src/lib/trpc', () => ({ trpc: { useUtils: () => ({ transportProtectionService: { adminGet: { invalidate: h.invalidate } }, admin: { serviceItems: { list: { invalidate: h.invalidate } } }, shipments: { listServiceItems: { invalidate: h.invalidate } }, public: { clientFeatures: { invalidate: h.invalidate } } }), transportProtectionService: { adminGet: { useQuery: () => h.query }, adminSave: { useMutation: () => ({ mutateAsync: h.save, isPending: false }) }, adminSetActive: { useMutation: () => ({ mutateAsync: h.toggle, isPending: false }) } } } }));
vi.mock('sonner', () => ({ toast: { success: vi.fn() } }));
import { TransportProtectionServiceSettings } from '../client/src/components/TransportProtectionServiceSettings';
import { DEFAULT_PROTECTION_TERMS } from '../client/src/lib/transportProtectionTerms';
const config = { version: 1 as const, serviceItemId: 99, rateBps: 500, basis: 'BASIC_FREIGHT' as const, rounding: 'TWD_HALF_UP' as const, termsVersion: '1', termsText: DEFAULT_PROTECTION_TERMS };
let dom: any, root: Root, host: HTMLElement;
const flush = async () => { for (let i = 0; i < 40; i++) await Promise.resolve(); };
const render = async () => { await act(async () => { root.render(<TransportProtectionServiceSettings />); await flush(); }); };
const button = (label: string) => { const n = [...host.querySelectorAll('button')].find(n => n.textContent === label); expect(n).toBeDefined(); return n!; };
const press = async (label: string) => { await act(async () => { button(label).click(); await flush(); }); };
beforeEach(() => {
  dom = new JSDOM('<div id="root"></div>', { url: 'https://example.invalid/admin/service-items' });
  for (const key of ['window', 'document', 'HTMLElement', 'Element', 'navigator']) vi.stubGlobal(key, dom.window[key]); vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); vi.stubGlobal('fetch', vi.fn(() => { throw Error('EXTERNAL_HTTP_FORBIDDEN'); }));
  host = document.getElementById('root')!; root = createRoot(host); h.role = 'admin'; h.epoch = 1;
  h.query = { data: { config, serviceItem: { id: 99, name: '運輸保障', isActive: false }, invalid: false }, isLoading: false, isFetching: false, isError: false, dataUpdatedAt: 1, refetch: vi.fn() }; h.query.refetch.mockImplementation(async () => ({ data: h.query.data, isError: false })); h.save.mockReset().mockResolvedValue({ config, createdInactive: false }); h.toggle.mockReset().mockResolvedValue({ isActive: true }); h.invalidate.mockReset().mockResolvedValue(undefined);
});
afterEach(async () => { await act(async () => root.unmount()); expect(fetch).not.toHaveBeenCalled(); dom.window.close(); vi.unstubAllGlobals(); });
it('原管理元件真DOM顯示5%與指定條款，啟用僅原服務CAS不改會員開關', async () => {
  await render(); expect((host.querySelector('#protection-rate') as HTMLInputElement).value).toBe('5'); expect((host.querySelector('#protection-terms') as HTMLTextAreaElement).value).toBe(DEFAULT_PROTECTION_TERMS);
  await press('啟用保障服務'); expect(h.toggle).toHaveBeenCalledWith({ expectedConfig: config, expectedIsActive: false, isActive: true }); expect(h.save).not.toHaveBeenCalled();
});
it('原管理元件真DOM同步雙擊一筆保存，UNKNOWN只能唯讀查原設定', async () => {
  h.save.mockRejectedValue(Error('response lost')); await render(); await act(async () => { button('儲存保障設定').click(); button('儲存保障設定').click(); await flush(); }); expect(h.save).toHaveBeenCalledTimes(1); expect(button('儲存保障設定').disabled).toBe(true); expect(host.textContent).toContain('不自動重送'); await press('重新讀取保障設定（唯讀）'); expect(h.query.refetch).toHaveBeenCalledTimes(1); expect(h.save).toHaveBeenCalledTimes(1);
});
it('原管理元件真DOM讀取錯誤、invalid設定與非管理員皆不寫入', async () => {
  h.query.isError = true; await render(); expect(button('儲存保障設定').disabled).toBe(true); await press('儲存保障設定'); expect(h.save).not.toHaveBeenCalled(); h.role = 'user'; await render(); expect(host.textContent).toBe(''); expect(h.toggle).not.toHaveBeenCalled();
});
it('原管理元件真DOM同帳號epoch變更的舊保存callback不能寫入', async () => {
  await render(); h.epoch++; await press('儲存保障設定'); expect(h.save).not.toHaveBeenCalled();
});

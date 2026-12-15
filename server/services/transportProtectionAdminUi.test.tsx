import React from 'react';
import type { ReactTestRenderer, ReactTestInstance } from '../../../app/node_modules/@types/react-test-renderer';
const { act, create } = require('../../../app/node_modules/react-test-renderer') as typeof import('../../../app/node_modules/@types/react-test-renderer');
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const n = vi.hoisted(() => ({ epoch: 1, user: { id: 90, role: 'admin' } as any, query: {} as any, save: vi.fn(), toggle: vi.fn(), success: vi.fn(), invalidate: vi.fn() }));
vi.mock('@/_core/hooks/useAuth', () => ({ useAuth: () => ({ user: n.user, sessionScope: { epoch: n.epoch }, isCurrentSession: (scope: any) => scope.epoch === n.epoch }) }));
vi.mock('@/lib/trpc', () => ({ trpc: {
  useUtils: () => ({ transportProtectionService: { adminGet: { invalidate: n.invalidate } }, admin: { serviceItems: { list: { invalidate: n.invalidate } } }, shipments: { listServiceItems: { invalidate: n.invalidate } }, public: { clientFeatures: { invalidate: n.invalidate } } }),
  transportProtectionService: { adminGet: { useQuery: () => n.query }, adminSave: { useMutation: () => ({ mutateAsync: n.save, isPending: false }) }, adminSetActive: { useMutation: () => ({ mutateAsync: n.toggle, isPending: false }) } },
} }));
vi.mock('sonner', () => ({ toast: { success: n.success } }));
vi.mock('@/components/ui/card', () => ({ Card: 'Card', CardHeader: 'CardHeader', CardTitle: 'CardTitle', CardContent: 'CardContent' }));
vi.mock('@/components/ui/button', () => ({ Button: 'Button' }));
vi.mock('@/components/ui/input', () => ({ Input: 'Input' }));
vi.mock('@/components/ui/label', () => ({ Label: 'Label' }));
vi.mock('@/components/ui/textarea', () => ({ Textarea: 'Textarea' }));
vi.mock('@/lib/transportProtectionDisplay', () => ({ PROTECTION_BASIS_TEXT: '純基本運費，不含其他費用。' }));
import { TransportProtectionServiceSettings } from '../../client/src/components/TransportProtectionServiceSettings';
import { DEFAULT_PROTECTION_TERMS } from '../../client/src/lib/transportProtectionTerms';
import { deferred, flush } from '../../../app/src/test/offline';
const config = { version: 1 as const, serviceItemId: 99, rateBps: 500, basis: 'BASIC_FREIGHT' as const, rounding: 'TWD_HALF_UP' as const, termsVersion: '1', termsText: DEFAULT_PROTECTION_TERMS };
const trees: ReactTestRenderer[] = [];
const text = (tree: ReactTestRenderer) => JSON.stringify(tree.toJSON());
function button(tree: ReactTestRenderer, label: string) { const found = tree.root.findAllByType('Button' as any).find((node: ReactTestInstance) => [node.props.children].flat().join('') === label); expect(found, label).toBeDefined(); return found!; }
async function render() { let tree!: ReactTestRenderer; await act(async () => { tree = create(<TransportProtectionServiceSettings/>); await flush(); }); trees.push(tree); return tree; }
async function fill(tree: ReactTestRenderer, id: string, value: string) { await act(async () => { tree.root.findByProps({ id }).props.onChange({ target: { value } }); await flush(); }); }
async function press(tree: ReactTestRenderer, label: string) { await act(async () => { const node = button(tree, label); if (!node.props.disabled) node.props.onClick(); await flush(); }); }
beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true; n.epoch = 1; n.user = { id: 90, role: 'admin' };
  n.query = { data: { config, serviceItem: { id: 99, name: '運輸保障', isActive: false }, invalid: false }, isError: false, isLoading: false, isFetching: false, dataUpdatedAt: 1, refetch: vi.fn() };
  n.query.refetch.mockImplementation(async () => ({ data: n.query.data, isError: false }));
  n.save.mockReset().mockImplementation(async (body: any) => ({ config: { ...config, rateBps: body.rateBps, termsText: body.termsText, termsVersion: body.termsVersion }, createdInactive: false }));
  n.toggle.mockReset().mockImplementation(async (body: any) => ({ isActive: body.isActive })); n.success.mockClear(); n.invalidate.mockReset().mockResolvedValue(undefined);
});
afterEach(async () => { await act(async () => trees.splice(0).forEach(tree => tree.unmount())); expect(fetch).not.toHaveBeenCalled(); });
describe('revision 13 original management entry component', () => {
  it('edits classification values through original API fields and requires a new terms version', async () => {
    const tree = await render(); await fill(tree, 'protection-general', '4');
    expect(button(tree, '儲存保障設定').props.disabled).toBe(true);
    await fill(tree, 'protection-version', '2'); expect(button(tree, '儲存保障設定').props.disabled).toBe(false);
    await press(tree, '儲存保障設定'); expect(n.save).toHaveBeenCalledTimes(1);
    expect(n.save.mock.calls[0][0]).toMatchObject({ expectedConfig: config, rateBps: 500, termsVersion: '2', termsText: expect.stringContaining('普货按運費4倍') });
    expect(n.save.mock.calls[0][0]).not.toHaveProperty('multipliers'); expect(n.toggle).not.toHaveBeenCalled();
  });
  it('synchronous double-click dispatches one save and unknown result locks until explicit readonly reload', async () => {
    const wait = deferred<any>(); n.save.mockReturnValue(wait.promise); const tree = await render();
    const save = button(tree, '儲存保障設定').props.onClick;
    await act(async () => { save(); save(); await flush(); }); expect(n.save).toHaveBeenCalledTimes(1);
    await act(async () => { wait.reject(new Error('合成回應遺失')); await flush(); });
    expect(text(tree)).toContain('不自動重送'); expect(button(tree, '儲存保障設定').props.disabled).toBe(true);
    await act(async () => { save(); await flush(); }); expect(n.save).toHaveBeenCalledTimes(1);
    await press(tree, '重新讀取保障設定（唯讀）'); expect(n.query.refetch).toHaveBeenCalledTimes(1); expect(n.save).toHaveBeenCalledTimes(1);
  });
  it('activity toggle uses expected config and expected old state but never toggles feature flags', async () => {
    const tree = await render(); await press(tree, '啟用保障服務');
    expect(n.toggle).toHaveBeenCalledTimes(1); expect(n.toggle).toHaveBeenCalledWith({ expectedConfig: config, expectedIsActive: false, isActive: true }); expect(n.save).not.toHaveBeenCalled();
    expect(n.success).toHaveBeenCalledWith('保障服務已啟用；會員功能開關未變更。');
  });
  it('new settings default 5% and 3/2/1 but are not claimed active', async () => {
    n.query.data = { config: null, serviceItem: null, invalid: false }; const tree = await render();
    expect(tree.root.findByProps({ id: 'protection-rate' }).props.value).toBe('5');
    expect(text(tree)).toContain('首次儲存會建立停用中的服務'); expect(n.save).not.toHaveBeenCalled(); expect(n.toggle).not.toHaveBeenCalled();
  });
  it('non-admin sees no settings and cannot dispatch', async () => {
    n.user = { id: 2, role: 'user' }; const tree = await render(); expect(tree.toJSON()).toBeNull(); expect(n.save).not.toHaveBeenCalled(); expect(n.toggle).not.toHaveBeenCalled();
  });
  it('readonly refresh retains dirty input and never sends mutations', async () => {
    const tree = await render(); await fill(tree, 'protection-name', '未送草稿');
    await press(tree, '重新讀取保障設定（唯讀）');
    expect(tree.root.findByProps({ id: 'protection-name' }).props.value).toBe('未送草稿');
    expect(text(tree)).toContain('保留尚未送出的輸入'); expect(n.save).not.toHaveBeenCalled(); expect(n.toggle).not.toHaveBeenCalled();
  });
  it('UNKNOWN committed response loss keeps draft locked after changed read; explicit adoption does not resend', async () => {
    n.save.mockRejectedValue(new Error('合成回應遺失'));
    const tree = await render(); await fill(tree, 'protection-rate', '6'); await fill(tree, 'protection-version', '2');
    await press(tree, '儲存保障設定');
    n.query.data = { ...n.query.data, config: { ...config, rateBps: 600, termsVersion: '2' } };
    await press(tree, '重新讀取保障設定（唯讀）');
    expect(button(tree, '儲存保障設定').props.disabled).toBe(true);
    expect(tree.root.findByProps({ id: 'protection-rate' }).props.value).toBe('6');
    await press(tree, '採用已讀取設定（清除草稿）');
    expect(button(tree, '儲存保障設定').props.disabled).toBe(false); expect(n.save).toHaveBeenCalledTimes(1);
  });
  it('old callback cannot send or show success across same-account session epoch reset', async () => {
    const tree = await render(); const old = button(tree, '儲存保障設定').props.onClick;
    n.epoch++;
    await act(async () => { old(); await flush(); }); expect(n.save).not.toHaveBeenCalled();
  });
  it('pending response after logout/reset is ignored', async () => {
    const wait = deferred<any>(); n.save.mockReturnValue(wait.promise); const tree = await render();
    await press(tree, '儲存保障設定'); n.epoch++;
    await act(async () => { wait.resolve({ config, createdInactive: false }); await flush(); });
    expect(n.success).not.toHaveBeenCalled(); expect(n.invalidate).not.toHaveBeenCalled();
  });

});

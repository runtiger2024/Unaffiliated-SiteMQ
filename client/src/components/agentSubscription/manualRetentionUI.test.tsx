import React from 'react';
import { createRequire } from 'node:module';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { privacyReceiptInput } from '@shared/privateVerification';

// Use the already-installed renderer in this same ROOT workspace (read only).
// Its own matching React is used for real hooks/act; no dependency installation,
// fake useState, SSR callback capture, or managed/app source modification.
vi.mock('react', async () => {
  const { createRequire } = await import('node:module');
  return createRequire(new URL('../../../../../app/package.json', import.meta.url))('react');
});
vi.mock('react/jsx-runtime', async () => {
  const { createRequire } = await import('node:module');
  return createRequire(new URL('../../../../../app/package.json', import.meta.url))('react/jsx-runtime');
});
const ui = vi.hoisted(() => ({
  id: 101, epoch: 1, role: 'admin', loading: false, current: true,
  run: vi.fn(), query: vi.fn(), configure: vi.fn(), runReset: vi.fn(), saveReset: vi.fn(), refetch: vi.fn(),
  enabled: true, statusError: null as unknown, statusPresent: true,
}));
vi.mock('@/_core/hooks/useAuth', () => ({ useAuth: () => ({
  user: { id: ui.id, role: ui.role }, loading: ui.loading, sessionScope: { epoch: ui.epoch },
  isCurrentSession: (scope: { epoch: number }) => ui.current && scope.epoch === ui.epoch,
}) }));
vi.mock('@/components/ui/button', () => ({ Button: ({ variant: _variant, ...props }: any) => <button {...props} /> }));
vi.mock('@/components/ui/input', () => ({ Input: (props: any) => <input {...props} /> }));
vi.mock('./privacyTrpc', () => ({ privacyTrpc: {
  useUtils: () => ({ client: { privateVerification: { adminGetRetentionCleanupReceipt: { query: ui.query } } } }),
  privateVerification: {
    adminRunRetentionCleanup: { useMutation: (options: any) => { expect(options).toEqual({ retry: false, gcTime: 0 }); return { mutateAsync: ui.run, reset: ui.runReset }; } },
    adminConfigureCleanup: { useMutation: () => ({ mutateAsync: ui.configure, reset: ui.saveReset }) },
    adminCleanupStatus: { useQuery: () => ({ error: ui.statusError, data: ui.statusPresent ? {
      enabled: ui.enabled, taskUid: 'existing_registered_task', limit: 25,
      lastRunAt: 'PRIVATE_PROVIDER_CODE', lastOutcome: 'PRIVATE_PROVIDER_CODE',
      schedulerInstalled: false, remoteScheduleVerified: false, externalBlockers: ['PRIVATE_PROVIDER_CODE'],
    } : undefined, refetch: ui.refetch }) },
  },
} }));
import { PrivateCleanupControl } from './PrivateCleanupControl';
const installed = createRequire(new URL('../../../../../app/package.json', import.meta.url));
const renderer = installed('react-test-renderer');
const { act } = installed('react');
const storageKey = (id = 101) => `runpiggy_manual_retention_v1_${id}`;
const key = 'retention_11111111-1111-4111-8111-111111111111';
const receipt = (state = 'UNKNOWN', operationKey = key, overrides: Record<string, unknown> = {}) => ({ operationKey, state, deleted: null, failed: null, retryAllowed: false, schedulerInstalled: false, ...overrides });
let tree: any;
let storage: Map<string, string>;
let setItem: ReturnType<typeof vi.fn>;
function buttons() { return tree.root.findAllByType('button'); }
function button(text: string) { return buttons().find((node: any) => node.props.children === text); }
function input(label: string) { return tree.root.findAllByType('input').find((node: any) => node.props['aria-label'] === label); }
function text() { return JSON.stringify(tree.toJSON()); }
async function mount() { await act(async () => { tree = renderer.create(<PrivateCleanupControl />); }); }
async function redraw() { await act(async () => { tree.update(<PrivateCleanupControl />); }); }
async function changeLimit(value: string) { await act(async () => input('這次最多清理幾份（1–25）').props.onChange({ target: { value } })); }
async function consent() { await act(async () => input('已核准這次有限人工清理').props.onChange({ target: { checked: true } })); }
async function click(label: string) { await act(async () => { button(label).props.onClick(); }); }
const executeLabel = '人工執行這次有限清理', queryLabel = '只查原清理收據（不重送）';

describe('manual retention actual mounted UI interactions with synthetic typed transport', () => {
  beforeEach(() => {
    vi.clearAllMocks(); ui.id = 101; ui.epoch = 1; ui.role = 'admin'; ui.loading = false; ui.current = true;
    ui.enabled = true; ui.statusPresent = true; ui.statusError = null;
    ui.run.mockReset().mockResolvedValue(receipt()); ui.query.mockReset().mockResolvedValue(receipt()); ui.configure.mockReset().mockResolvedValue(undefined);
    storage = new Map();
    setItem = vi.fn((name: string, value: string) => { storage.set(name, value); });
    vi.stubGlobal('window', { sessionStorage: {
      getItem: vi.fn((name: string) => storage.get(name) ?? null), setItem,
      removeItem: vi.fn((name: string) => { storage.delete(name); }),
    } });
    vi.stubGlobal('crypto', { randomUUID: () => '11111111-1111-4111-8111-111111111111' });
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  });
  afterEach(async () => { if (tree) await act(async () => { tree.unmount(); }); tree = null; vi.unstubAllGlobals(); });

  it('renders plain approved-period language without fixed days/provider internals; legacy stays folded, never auto-configures', async () => {
    await mount();
    expect(text()).toContain('逾期身分與銀行文件清理'); expect(text()).toContain('核准且已向本人告知');
    expect(text()).toContain('金融、稅務與稽核紀錄不刪除'); expect(text()).toContain('不承諾自動物理刪除');
    expect(text()).not.toMatch(/90|bucket|scheduler|PRIVATE_PROVIDER_CODE/);
    expect(tree.root.findByType('details').props.open).not.toBe(true);
    expect(ui.run).not.toHaveBeenCalled(); expect(ui.configure).not.toHaveBeenCalled();
    expect(button(executeLabel).props.disabled).toBe(true);
    // Even direct handler invocation cannot bypass missing consent.
    await click(executeLabel); expect(ui.run).not.toHaveBeenCalled();
  });

  it.each(['', '0', '26', '100', '-1', '1.5', '1e1', ' 1', '2x', '9007199254740993'])('rejects invalid limit %s through actual changed input and handler guard', async value => {
    await mount(); await changeLimit(value); await consent();
    expect(button(executeLabel).props.disabled).toBe(true); await click(executeLabel);
    expect(ui.run).not.toHaveBeenCalled(); expect(setItem).not.toHaveBeenCalled();
  });

  it.each(['1', '25'])('dispatches exact integer boundary %s with saved valid original key and no extra fields', async value => {
    ui.run.mockImplementation(async (intent: any) => {
      expect(storage.get(storageKey())).toBe(JSON.stringify(intent));
      return receipt('CONFIRMED', intent.operationKey, { deleted: Number(value), failed: 0 });
    });
    await mount(); await changeLimit(value); await consent(); await click(executeLabel);
    expect(ui.run).toHaveBeenCalledTimes(1); expect(ui.run).toHaveBeenCalledWith({ operationKey: key, limit: Number(value) });
    expect(privacyReceiptInput.safeParse({ operationKey: key }).success).toBe(true);
    expect(text()).toContain(`本次已刪除 ${value} 份`); expect(storage.has(storageKey())).toBe(false);
    expect(input('已核准這次有限人工清理').props.checked).toBe(false);
  });

  it('limit edits revoke explicit consent', async () => {
    await mount(); await consent(); expect(button(executeLabel).props.disabled).toBe(false);
    await changeLimit('2'); expect(input('已核准這次有限人工清理').props.checked).toBe(false);
    await click(executeLabel); expect(ui.run).not.toHaveBeenCalled();
  });

  it('synchronous double-click sends once; UNKNOWN re-click only queries original receipt, never mutates or expands limit', async () => {
    let resolve!: (value: unknown) => void;
    ui.run.mockImplementation(() => new Promise(r => { resolve = r; }));
    await mount(); await consent();
    const staleHandler = button(executeLabel).props.onClick;
    await act(async () => { staleHandler(); staleHandler(); });
    expect(ui.run).toHaveBeenCalledTimes(1); expect(button(executeLabel).props.disabled).toBe(true);
    await act(async () => { resolve(receipt()); });
    await act(async () => { staleHandler(); });
    await click(queryLabel); await click(queryLabel);
    expect(ui.query).toHaveBeenNthCalledWith(1, { operationKey: key });
    expect(ui.query).toHaveBeenNthCalledWith(2, { operationKey: key });
    expect(ui.run).toHaveBeenCalledTimes(1); expect(text()).toContain('原上限');
    expect(storage.get(storageKey())).toBe(JSON.stringify({ operationKey: key, limit: 25 }));
    expect(ui.configure).not.toHaveBeenCalled();
  });

  it('lost ACK remains frozen over unmount/remount and only explicit original receipt query unlocks a matching confirmation', async () => {
    ui.run.mockRejectedValue(Error('PRIVATE_PROVIDER_CODE lost ACK'));
    await mount(); await changeLimit('3'); await consent(); await click(executeLabel);
    expect(text()).not.toContain('PRIVATE_PROVIDER_CODE');
    await act(async () => { tree.unmount(); }); tree = null; await mount();
    expect(button(executeLabel).props.disabled).toBe(true); expect(ui.query).not.toHaveBeenCalled();
    ui.query.mockResolvedValue(receipt('CONFIRMED', key, { deleted: 2, failed: 0 }));
    await click(queryLabel);
    expect(ui.query).toHaveBeenCalledTimes(1); expect(ui.query).toHaveBeenCalledWith({ operationKey: key }); expect(ui.run).toHaveBeenCalledTimes(1);
    expect(text()).toContain('本次已刪除 2 份'); expect(storage.has(storageKey())).toBe(false);
  });

  it.each([
    null, receipt('STARTED'), receipt('UNKNOWN'), receipt('CONFIRMED', key + '_other', { deleted: 1, failed: 0 }),
    receipt('CONFIRMED', key, { deleted: null, failed: null }), receipt('CONFIRMED', key, { deleted: 26, failed: 0 }),
    receipt('CONFIRMED', key, { deleted: 1, failed: 1 }), receipt('CONFIRMED', key, { deleted: 1, failed: 0, retryAllowed: true }),
    receipt('CONFIRMED', key, { deleted: 1, failed: 0, schedulerInstalled: true }),
  ])('null/started/unknown/mismatched or malformed receipt stays locked: %j', async result => {
    storage.set(storageKey(), JSON.stringify({ operationKey: key, limit: 25 }));
    ui.query.mockResolvedValue(result); await mount(); await click(queryLabel); await click(executeLabel);
    expect(button(executeLabel).props.disabled).toBe(true); expect(storage.has(storageKey())).toBe(true);
    expect(ui.run).not.toHaveBeenCalled(); expect(text()).not.toContain('本次已刪除');
  });

  it.each(['user', 'staff', 'ADMIN'])('role %s cannot mount admin controls or dispatch even through a stale handler', async role => {
    await mount(); await consent(); const stale = button(executeLabel).props.onClick;
    ui.role = role; await redraw(); await act(async () => { stale(); });
    expect(text()).toContain('僅真管理員'); expect(button(executeLabel)).toBeUndefined(); expect(ui.run).not.toHaveBeenCalled();
  });

  it('loading/current-session rejection blocks dispatch; mutation resets when identity leaves', async () => {
    await mount(); await consent(); ui.current = false; await click(executeLabel); expect(ui.run).not.toHaveBeenCalled();
    ui.loading = true; await redraw(); expect(text()).toContain('僅真管理員'); expect(ui.runReset).toHaveBeenCalled(); expect(ui.saveReset).toHaveBeenCalled();
  });

  it.each(['account', 'epoch'])('%s change clears form state and drops late mutation response from the prior session', async kind => {
    let resolve!: (value: unknown) => void;
    ui.run.mockImplementation(() => new Promise(r => { resolve = r; }));
    await mount(); await changeLimit('4'); await consent(); await click(executeLabel);
    if (kind === 'account') ui.id = 202; else ui.epoch++;
    await redraw();
    expect(input('這次最多清理幾份（1–25）').props.value).toBe('25');
    expect(input('已核准這次有限人工清理').props.checked).toBe(false); expect(ui.runReset).toHaveBeenCalled();
    await act(async () => { resolve(receipt('CONFIRMED', key, { deleted: 4, failed: 0 })); });
    expect(text()).not.toContain('本次已刪除'); expect(storage.has(storageKey(101))).toBe(true);
    if (kind === 'epoch') expect(button(executeLabel).props.disabled).toBe(true); // same owner's unresolved intent survives, not silently reset
    else { expect(text()).not.toContain(key); expect(storage.has(storageKey(202))).toBe(false); }
  });

  it('late receipt lookup cannot inject another admin or erase original owner journal', async () => {
    storage.set(storageKey(), JSON.stringify({ operationKey: key, limit: 25 }));
    let resolve!: (value: unknown) => void; ui.query.mockImplementation(() => new Promise(r => { resolve = r; }));
    await mount(); await click(queryLabel); ui.id = 202; ui.epoch++; await redraw();
    await act(async () => { resolve(receipt('CONFIRMED', key, { deleted: 1, failed: 0 })); });
    expect(text()).not.toContain(key); expect(text()).not.toContain('本次已刪除'); expect(storage.has(storageKey(101))).toBe(true);
    expect(ui.run).not.toHaveBeenCalled();
  });

  it('a valid original intent arriving immediately before dispatch wins instead of minting/sending a new key', async () => {
    await mount(); await consent();
    storage.set(storageKey(), JSON.stringify({ operationKey: key + '_original', limit: 1 }));
    await click(executeLabel); expect(ui.run).not.toHaveBeenCalled(); await click(queryLabel);
    expect(ui.query).toHaveBeenCalledWith({ operationKey: key + '_original' });
  });

  it('malformed stored key, unavailable reliable key, or failed journal persistence cannot dispatch', async () => {
    storage.set(storageKey(), JSON.stringify({ operationKey: 'bad key', limit: 25 })); await mount();
    expect(text()).toContain('禁止新清理'); await click(executeLabel); expect(ui.run).not.toHaveBeenCalled();
    await act(async () => { tree.unmount(); }); tree = null; storage.clear(); vi.stubGlobal('crypto', {}); await mount(); await consent(); await click(executeLabel);
    expect(ui.run).not.toHaveBeenCalled(); expect(text()).toContain('禁止新清理');
    await act(async () => { tree.unmount(); }); tree = null;
    vi.stubGlobal('crypto', { randomUUID: () => '11111111-1111-4111-8111-111111111111' }); setItem.mockImplementation(() => { throw Error('storage failed'); });
    await mount(); await consent(); await click(executeLabel); expect(ui.run).not.toHaveBeenCalled(); expect(text()).toContain('禁止新清理');
  });

  it('legacy compatibility can only explicitly close an existing control, never enable or create a schedule', async () => {
    await mount(); expect(ui.configure).not.toHaveBeenCalled();
    const close = '關閉既有控制（不建立新排程）'; await click(close); expect(ui.configure).not.toHaveBeenCalled();
    await act(async () => input('確認關閉既有控制').props.onChange({ target: { checked: true } })); await click(close);
    expect(ui.configure).toHaveBeenCalledTimes(1); expect(ui.configure).toHaveBeenCalledWith({ taskUid: 'existing_registered_task', limit: 25, enabled: false });
    expect(ui.refetch).toHaveBeenCalled(); expect(ui.run).not.toHaveBeenCalled();
  });

  it('double receipt query sends once while pending and lost query ACK keeps original key frozen', async () => {
    storage.set(storageKey(), JSON.stringify({ operationKey: key, limit: 2 }));
    let reject!: (value: unknown) => void; ui.query.mockImplementation(() => new Promise((_resolve, r) => { reject = r; }));
    await mount(); const handler = button(queryLabel).props.onClick;
    await act(async () => { handler(); handler(); }); expect(ui.query).toHaveBeenCalledTimes(1);
    await act(async () => { reject(Error('PRIVATE_PROVIDER_CODE receipt ACK lost')); });
    expect(button(executeLabel).props.disabled).toBe(true); expect(storage.has(storageKey())).toBe(true);
    expect(ui.run).not.toHaveBeenCalled(); expect(text()).not.toContain('PRIVATE_PROVIDER_CODE');
  });

  it('journal removal failure or a changed journal cannot unlock or erase another intent', async () => {
    storage.set(storageKey(), JSON.stringify({ operationKey: key, limit: 25 }));
    ui.query.mockResolvedValue(receipt('CONFIRMED', key, { deleted: 1, failed: 0 }));
    await mount(); window.sessionStorage.removeItem = vi.fn(() => { throw Error('unavailable'); });
    await click(queryLabel); expect(button(executeLabel).props.disabled).toBe(true); expect(storage.has(storageKey())).toBe(true);
    const next = JSON.stringify({ operationKey: key + '_other', limit: 1 }); storage.set(storageKey(), next);
    await click(queryLabel); expect(storage.get(storageKey())).toBe(next); expect(ui.run).not.toHaveBeenCalled();
  });

  it('malformed new key fails closed before persistence or dispatch', async () => {
    vi.stubGlobal('crypto', { randomUUID: () => 'bad key!' }); await mount(); await consent(); await click(executeLabel);
    expect(ui.run).not.toHaveBeenCalled(); expect(setItem).not.toHaveBeenCalled(); expect(text()).toContain('禁止新清理');
  });

  it.each(['error', 'absent', 'disabled'])('legacy %s status never permits configuration', async kind => {
    if (kind === 'error') ui.statusError = Error('PRIVATE_PROVIDER_CODE');
    if (kind === 'absent') ui.statusPresent = false;
    if (kind === 'disabled') ui.enabled = false;
    await mount(); expect(ui.configure).not.toHaveBeenCalled(); expect(text()).not.toContain('PRIVATE_PROVIDER_CODE');
    if (kind === 'disabled') {
      await act(async () => input('確認關閉既有控制').props.onChange({ target: { checked: true } }));
      await click('關閉既有控制（不建立新排程）'); expect(ui.configure).not.toHaveBeenCalled();
    } else expect(text()).toContain('既有控制狀態待確認');
  });

  it('late legacy close response after account change cannot inject status or refetch as another admin', async () => {
    let resolve!: () => void; ui.configure.mockImplementation(() => new Promise<void>(r => { resolve = r; }));
    await mount(); await act(async () => input('確認關閉既有控制').props.onChange({ target: { checked: true } }));
    await click('關閉既有控制（不建立新排程）'); ui.id = 202; ui.epoch++; await redraw();
    await act(async () => { resolve(); }); expect(ui.refetch).not.toHaveBeenCalled();
    expect(text()).not.toContain('已保存關閉既有應用控制'); expect(ui.saveReset).toHaveBeenCalled();
  });
});

import React, { act } from 'react';
import { createRequire } from 'node:module';
import { beforeAll, beforeEach, afterEach, afterAll, describe, expect, it, vi } from 'vitest';
import { buildMemberWarehouseCard, serializeSelectedFields, warehouseRecipientForMember, shareFields } from '../shared/memberWarehouseShare';
const { JSDOM } = createRequire(import.meta.url)('/home/ubuntu/reports/warehouse-recipient-20261204-1027/tools/warehouse-ui/node_modules/jsdom');
const h = vi.hoisted(() => ({ account: null as any, key: '', scope: 11, rows: [] as any[], utils: null as any, write: vi.fn(), replace: vi.fn(), me: vi.fn(), list: vi.fn() }));
vi.mock('../client/src/components/UiText', () => ({ UiText: ({ fallback }: { fallback: React.ReactNode }) => <>{fallback}</> }));
vi.mock('../client/src/_core/hooks/useAuth', () => ({ useAuth: () => ({ user: h.account }) }));
vi.mock('../client/src/lib/trpc', () => ({ trpc: { useUtils: () => h.utils } }));
vi.mock('../client/src/lib/v402WH/useWHRead', () => ({ useWHRead: () => { const key = h.key; return { key, value: h.rows, scope: { accountId: h.scope }, hasConfirmedData: true, failureKind: null, pending: false, isCurrent: () => h.key === key, replace: h.replace, reload: vi.fn() }; } }));
const warehouse = { id: 1, code: 'SYN', name: '合成傢俱倉', recipient: '小跑豬+[您的姓名]', phone: 'SYN_PHONE', postalCode: 'SYN_POST', address: '合成寄倉地址28號139鋪', isDefault: true };
let dom: any, root: any, host: HTMLDivElement, createRoot: any, ShareCard: any, Picker: any;
const saved = new Map<string, PropertyDescriptor | undefined>();
async function drain() { await act(async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); }); }
async function render(memberNo: any = h.account?.memberNo, memberReady = true) { await act(async () => root.render(<ShareCard memberNo={memberNo} memberReady={memberReady} />)); await drain(); }
function button(label: string) { const el = Array.from(document.querySelectorAll('button')).find(b => b.textContent?.trim() === label); if (!el) throw Error('Missing ' + label); return el as HTMLButtonElement; }
async function copy() { await act(async () => button('複製已選欄位').click()); await drain(); }
const deferred = () => { let resolve!: (v: any) => void; const promise = new Promise<any>(r => { resolve = r; }); return { promise, resolve }; };
beforeAll(async () => {
  dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost:4312/', pretendToBeVisual: true });
  for (const key of ['window','document','navigator','HTMLElement','Element','Node','DocumentFragment','Event','MouseEvent','MutationObserver','getComputedStyle','IS_REACT_ACT_ENVIRONMENT']) { saved.set(key, Object.getOwnPropertyDescriptor(globalThis, key)); Object.defineProperty(globalThis, key, { configurable: true, writable: true, value: key === 'IS_REACT_ACT_ENVIRONMENT' ? true : dom.window[key] }); }
  Object.defineProperty(dom.window.navigator, 'clipboard', { configurable: true, value: { writeText: h.write } });
  ({ createRoot } = await import('react-dom/client')); ({ MemberWarehouseShareCard: ShareCard } = await import('../client/src/components/MemberWarehouseShareCard')); ({ WarehousePicker: Picker } = await import('../client/src/components/WarehousePicker'));
});
beforeEach(() => {
  for (const mock of [h.write,h.replace,h.me,h.list]) mock.mockReset();
  h.account = { id: 11, memberNo: 'RP6008767', name: '不能當收件人的姓名' }; h.scope = 11; h.key = '11:session-A'; h.rows = [{ ...warehouse }];
  h.write.mockResolvedValue(undefined); h.me.mockImplementation(async () => h.account); h.list.mockImplementation(async () => h.rows);
  h.utils = { client: { auth: { me: { query: h.me } }, warehouses: { list: { query: h.list } } } };
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  vi.stubGlobal('fetch', vi.fn(() => { throw Error('REAL_NETWORK_FORBIDDEN'); }));
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); });
afterAll(() => { dom.window.close(); for (const [key, descriptor] of Array.from(saved)) { if (descriptor) Object.defineProperty(globalThis,key,descriptor); else delete (globalThis as any)[key]; } });
describe('1204 member-specific warehouse recipient', () => {
  it('overrides stored name templates, trims trusted member number and preserves other warehouse fields', () => {
    expect(warehouseRecipientForMember(warehouse.recipient, ' RP6008767 ')).toBe('小跑豬+RP6008767');
    const card = buildMemberWarehouseCard({ memberNo: 'RP6008767', warehouse });
    expect(card.canExport).toBe(true); expect(card.values).toEqual({ memberNo: 'RP6008767', recipient: '小跑豬+RP6008767', phone: warehouse.phone, postalCode: warehouse.postalCode, address: warehouse.address });
    const text = serializeSelectedFields(card, shareFields); expect(text).not.toContain('您的姓名'); expect(text).not.toContain('不能當收件人'); expect(warehouse.recipient).toBe('小跑豬+[您的姓名]');
  });
  it.each([null, undefined, '', '   ', 'RP1\n收件人：其他人', 'RP1\rX', 'RP1\tX', 'RP1\u0000X'])('missing or unsafe member %s cannot export guessed recipient', memberNo => {
    const card = buildMemberWarehouseCard({ memberNo, warehouse }); expect(card.values.recipient).toBeNull(); expect(card.canExport).toBe(false);
  });
  it('real mounted preview and complete clipboard use the same current RP, not configured placeholder', async () => {
    await render(); const preview = document.querySelector('[aria-label="收件分享預覽"]')!.textContent;
    expect(preview).toContain('收件人：小跑豬+RP6008767'); expect(document.body.textContent).not.toContain('[您的姓名]');
    await copy(); expect(h.write).toHaveBeenCalledOnce(); expect(h.write.mock.calls[0][0]).toBe(preview);
    expect(h.write.mock.calls[0][0]).toContain('電話：SYN_PHONE'); expect(h.write.mock.calls[0][0]).toContain(warehouse.address);
  });
  it('A to B account switch replaces preview and copies only B', async () => {
    await render(); h.account = { id: 22, memberNo: 'RP6008738' }; h.scope = 22; h.key = '22:session-B'; await render();
    expect(document.body.textContent).not.toContain('RP6008767'); expect(document.body.textContent).toContain('小跑豬+RP6008738');
    await copy(); expect(h.write).toHaveBeenCalledOnce(); expect(h.write.mock.calls[0][0]).toContain('收件人：小跑豬+RP6008738'); expect(h.write.mock.calls[0][0]).not.toContain('RP6008767');
  });
  it('stale member prop from another account and signed-out state cannot copy old RP', async () => {
    h.account = { id: 22, memberNo: 'RP6008738' }; h.scope = 22; h.key = '22:B'; await render('RP6008767');
    expect(button('複製已選欄位').disabled).toBe(true); expect(document.body.textContent).not.toContain('RP6008767');
    h.account = null; h.scope = 0; h.key = 'signed-out'; await render('RP6008767',false); await copy(); expect(h.write).not.toHaveBeenCalled(); expect(document.body.textContent).not.toContain('RP6008767');
  });
  it('late freshness responses after account switch never copy old member', async () => {
    await render(); const late = deferred(); h.me.mockReturnValueOnce(late.promise); await copy();
    h.account = { id: 22, memberNo: 'RP6008738' }; h.scope = 22; h.key = '22:B'; await render();
    late.resolve({ id: 11, memberNo: 'RP6008767' }); await drain(); expect(h.write).not.toHaveBeenCalled();
  });
  it('fresh member change requires reviewing updated information instead of copying stale recipient', async () => {
    await render(); h.me.mockResolvedValueOnce({ id: 11, memberNo: 'RP6008999' }); await copy(); expect(h.write).not.toHaveBeenCalled(); expect(document.body.textContent).toContain('收件資訊已更新');
  });
  it('prealert picker uses same brand recipient and never falls back to configured name template', async () => {
    const props = { warehouses: [{ ...warehouse }], value: 1, onChange: vi.fn() };
    await act(async () => root.render(<Picker {...props} memberNo="RP6008767" />)); expect(document.body.textContent).toContain('收件人：小跑豬+RP6008767');
    await act(async () => root.render(<Picker {...props} memberNo={null} />)); expect(document.body.textContent).toContain('會員編號待確認'); expect(document.body.textContent).not.toContain('[您的姓名]');
  });
});

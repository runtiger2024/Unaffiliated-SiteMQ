import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PROTECTION_TERMS } from '@/lib/transportProtectionTerms';
import { buildProtectionAdminSave, protectionSettingsDraft } from '@/lib/transportProtectionSettingsDomain';

const io = vi.hoisted(() => ({ role: 'admin', epoch: 1, query: {} as any, list: {} as any, save: vi.fn(), toggle: vi.fn(), upsert: vi.fn(), remove: vi.fn(), invalidate: vi.fn(), confirm: vi.fn(), success: vi.fn() }));
vi.mock('@/_core/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 90, role: io.role }, sessionScope: { epoch: io.epoch }, isCurrentSession: (scope: any) => scope.epoch === io.epoch }) }));
vi.mock('@/lib/trpc', () => {
  const mutation = (send: any) => (options: any = {}) => ({ isPending: false, mutateAsync: send, mutate: async (input: any) => { try { const result = await send(input); options.onSuccess?.(result); } catch (error) { options.onError?.(error); } } });
  return { trpc: {
    useUtils: () => ({ transportProtectionService: { adminGet: { invalidate: io.invalidate } }, admin: { serviceItems: { list: { invalidate: io.invalidate } } }, shipments: { listServiceItems: { invalidate: io.invalidate } }, public: { clientFeatures: { invalidate: io.invalidate } } }),
    transportProtectionService: { adminGet: { useQuery: () => io.query }, adminSave: { useMutation: mutation(io.save) }, adminSetActive: { useMutation: mutation(io.toggle) } },
    admin: { serviceItems: { list: { useQuery: () => io.list }, upsert: { useMutation: mutation(io.upsert) }, delete: { useMutation: mutation(io.remove) } } },
  } };
});
vi.mock('@/components/AdminDashboardLayout', () => ({ default: ({ children }: any) => <main>{children}</main> }));
vi.mock('@/components/UiText', () => ({ UiText: ({ id, fallback }: any) => <span data-ui-text={id}>{fallback}</span> }));
vi.mock('sonner', () => ({ toast: { success: io.success, error: vi.fn() } }));
// Only the Radix portal/switch host seam is adapted. React/hooks, the page,
// protection controller, shared workspaces, inputs, cards and Buttons are real.
vi.mock('@/components/ui/switch', () => ({ Switch: ({ checked, onCheckedChange, ...props }: any) => <button type="button" role="switch" aria-checked={checked} {...props} onClick={() => onCheckedChange(!checked)} /> }));
vi.mock('@/components/ui/label', () => ({ Label: (props: any) => <label {...props} /> }));
vi.mock('@/components/ui/dialog', () => ({ useDialogComposition: () => ({ justEndedComposing: () => false, setComposing() {}, markCompositionEnd() {} }), Dialog: ({ open, children }: any) => open ? <div role="dialog">{children}</div> : null, DialogContent: ({ children }: any) => <div>{children}</div>, DialogHeader: ({ children }: any) => <header>{children}</header>, DialogTitle: ({ children }: any) => <h2>{children}</h2>, DialogFooter: ({ children }: any) => <footer>{children}</footer> }));
import AdminServiceItems from './AdminServiceItems';

// Inert host exercises actual ReactDOM reconciliation and reconciler-owned
// event props. This is not browser geometry, camera or production API coverage.
class HostNode extends EventTarget {
  parentNode: HostNode | null = null; childNodes: HostNode[] = []; ownerDocument!: HostDocument;
  constructor(public nodeType: number, public nodeName: string, public nodeValue: string | null = null) { super(); }
  appendChild(n: HostNode) { n.parentNode?.removeChild(n); this.childNodes.push(n); n.parentNode = this; return n; }
  insertBefore(n: HostNode, b: HostNode | null) { if (!b) return this.appendChild(n); n.parentNode?.removeChild(n); this.childNodes.splice(this.childNodes.indexOf(b), 0, n); n.parentNode = this; return n; }
  removeChild(n: HostNode) { this.childNodes.splice(this.childNodes.indexOf(n), 1); n.parentNode = null; return n; }
  get firstChild(): HostNode | null { return this.childNodes[0] ?? null; }
  get lastChild(): HostNode | null { return this.childNodes.at(-1) ?? null; }
  get nextSibling(): HostNode | null { return this.parentNode?.childNodes[this.parentNode.childNodes.indexOf(this) + 1] ?? null; }
  get textContent(): string { return this.nodeType === 3 ? this.nodeValue ?? '' : this.childNodes.map(n => n.textContent).join(''); }
  set textContent(v: string) { this.childNodes = []; if (v) { const n = new HostNode(3, '#text', v); n.ownerDocument = this.ownerDocument; this.appendChild(n); } }
  contains(n: HostNode): boolean { return n === this || this.childNodes.some(c => c.contains(n)); }
}
class HostElement extends HostNode {
  attributes = new Map<string, string>(); style = { setProperty() {} }; value = ''; checked = false; disabled = false; multiple = false; type = ''; namespaceURI = 'http://www.w3.org/1999/xhtml';
  constructor(public tagName: string) { super(1, tagName.toUpperCase()); this.tagName = tagName.toUpperCase(); }
  setAttribute(k: string, v: string) { this.attributes.set(k, String(v)); if (k === 'disabled') this.disabled = true; }
  getAttribute(k: string) { return this.attributes.get(k) ?? null; }
  removeAttribute(k: string) { this.attributes.delete(k); if (k === 'disabled') this.disabled = false; }
  focus() {}
}
class HostDocument extends HostNode {
  documentElement: HostElement; body: HostElement; activeElement: HostElement; defaultView: any;
  constructor() { super(9, '#document'); this.ownerDocument = this; this.documentElement = this.createElement('html'); this.body = this.createElement('body'); this.activeElement = this.body; }
  createElement(name: string) { const e = new HostElement(name); e.ownerDocument = this; return e; }
  createElementNS(_n: string, name: string) { return this.createElement(name); }
  createTextNode(v: string) { const n = new HostNode(3, '#text', v); n.ownerDocument = this; return n; }
}
const config = { version: 1 as const, serviceItemId: 99, rateBps: 500, basis: 'BASIC_FREIGHT' as const, rounding: 'TWD_HALF_UP' as const, termsVersion: '1', termsText: DEFAULT_PROTECTION_TERMS };
let root: Root, host: HostElement;
function nodes(n: HostNode = host): HostElement[] { return [...(n instanceof HostElement ? [n] : []), ...n.childNodes.flatMap(c => nodes(c))]; }
function props(e: HostElement): any { const key = Object.keys(e).find(k => k.startsWith('__reactProps$')); return key ? (e as any)[key] : {}; }
function visible(n: HostNode): boolean { return !(n instanceof HostElement && (props(n).hidden || props(n).inert || n.tagName === 'DETAILS' && !props(n).open)) && (!n.parentNode || visible(n.parentNode)); }
function visibleText(n: HostNode = host): string { return n instanceof HostElement && !visible(n) ? '' : n.nodeType === 3 ? n.textContent : n.childNodes.map(visibleText).join(''); }
function find(match: (p: any, n: HostElement) => boolean, onlyVisible = true) { const n = nodes().find(n => (!onlyVisible || visible(n)) && match(props(n), n)); if (!n) throw Error('ELEMENT_NOT_FOUND'); return n; }
function button(label: string, onlyVisible = true) { return find((_p, n) => n.tagName === 'BUTTON' && n.textContent.trim() === label, onlyVisible); }
function byId(id: string) { return find(p => p.id === id, false); }
async function click(n: HostElement) { await act(async () => { props(n).onClick?.({ preventDefault() {}, stopPropagation() {} }); }); }
async function press(label: string) { await click(button(label)); }
async function change(id: string, value: string) { await act(async () => { props(byId(id)).onChange({ target: { value } }); }); }
async function render() { await act(async () => root.render(<AdminServiceItems />)); }
async function open() { await render(); await press('編輯保障設定'); }
function switchNode() { return find(p => p.role === 'switch' && p.id === 'protection-active'); }
function assertNoWriters() { expect(io.save).not.toHaveBeenCalled(); expect(io.toggle).not.toHaveBeenCalled(); expect(io.upsert).not.toHaveBeenCalled(); expect(io.remove).not.toHaveBeenCalled(); }

beforeEach(() => {
  vi.clearAllMocks(); io.role = 'admin'; io.epoch = 1;
  io.query = { data: { config, serviceItem: { id: 99, name: '運輸保障', isActive: false }, invalid: false }, isLoading: false, isFetching: false, isError: false, dataUpdatedAt: 1, refetch: vi.fn() };
  io.query.refetch.mockImplementation(async () => ({ data: io.query.data, isError: false }));
  io.list = { data: [{ id: 11, name: '加固包裝', price: 150, isActive: true }, { id: 99, name: '運輸保障', price: 0, pricingBasis: 'BASIC_FREIGHT_PERCENTAGE', isActive: false }, { id: 100, name: '其他比例服務', pricingBasis: 'BASIC_FREIGHT_PERCENTAGE', price: 0 }], isLoading: false, isError: false };
  io.save.mockResolvedValue({ config, createdInactive: false }); io.toggle.mockResolvedValue({ isActive: true }); io.invalidate.mockResolvedValue(undefined); io.confirm.mockReturnValue(true);
  const d = new HostDocument(); const w = { document: d, Node: HostNode, Element: HostElement, HTMLElement: HostElement, HTMLIFrameElement: class extends HostElement {}, addEventListener() {}, removeEventListener() {}, confirm: io.confirm, scrollY: 0 };
  d.defaultView = w;
  vi.stubGlobal('window', w); vi.stubGlobal('document', d); vi.stubGlobal('Element', HostElement); vi.stubGlobal('HTMLElement', HostElement); vi.stubGlobal('confirm', io.confirm); vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); vi.stubGlobal('fetch', vi.fn(() => { throw Error('NETWORK_FORBIDDEN'); }));
  host = d.createElement('div'); root = createRoot(host as unknown as Element);
});
afterEach(async () => { await act(async () => root.unmount()); expect(fetch).not.toHaveBeenCalled(); vi.unstubAllGlobals(); });

describe('第 4 單元：附加服務與運輸保障真 ReactDOM focused', () => {
  it('入口同時辨識固定價格與比例保障，不展開長表單、條款或混入一般編刪', async () => {
    await render(); const text = visibleText(); expect(text).toContain('加固包裝'); expect(text).toContain('固定金額'); expect(text).toContain('150'); expect(text).toContain('純基本運費比例（5%）'); expect(text).toContain('服務未啟用'); expect(text).toContain('條款版本：1'); expect(text).not.toContain(DEFAULT_PROTECTION_TERMS); expect(text).not.toContain('本次保障設定'); expect(text).not.toContain('其他比例服務'); expect(nodes().filter(n => visible(n) && n.tagName === 'BUTTON' && n.textContent === '編輯')).toHaveLength(1); assertNoWriters();
  });
  it('未建立保障摘要徽章保留完整文案，以容器換行而非縮字或裁切（幾何另由 browser helper 驗證）', async () => {
    io.query.data = { config: null, serviceItem: null, invalid: false }; await render();
    const badge = find(p => p['data-slot'] === 'badge' && p.children === '尚未建立（首次儲存保持停用）');
    expect(visibleText()).toContain('尚未建立（首次儲存保持停用）');
    expect(props(badge).className).toContain('max-w-full');
    expect(props(badge).className).toContain('whitespace-normal');
    expect(props(badge).className).toContain('break-words');
    expect(props(badge).className).toContain('overflow-visible');
    expect(props(badge).className).not.toContain('whitespace-nowrap');
    expect(props(badge).className).not.toContain('overflow-hidden');
    assertNoWriters();
  });
  it('整頁只顯選中工作，收費／理賠／條款／確認切換保留原 input 節點與草稿、不發出 mutation', async () => {
    await open(); const rate = byId('protection-rate'), terms = byId('protection-terms'); await change('protection-rate', '6'); await press('理賠'); expect(visible(rate)).toBe(false); expect(visible(byId('protection-general'))).toBe(true); await press('條款'); expect(visible(terms)).toBe(true); await change('protection-version', '2'); await press('確認'); expect(visible(terms)).toBe(false); expect(visibleText()).toContain('5% → 6%'); expect(visibleText()).not.toContain(DEFAULT_PROTECTION_TERMS); await press('收費'); expect(byId('protection-rate')).toBe(rate); expect(props(rate).value).toBe('6'); expect(byId('protection-terms')).toBe(terms); expect(props(byId('protection-version')).value).toBe('2'); assertNoWriters();
  });
  it('確認頁才提供儲存，以原 expectedConfig 與完整條款送出，成功訊息持續顯示', async () => {
    await open(); expect(nodes().filter(n => visible(n) && n.textContent === '儲存保障設定')).toHaveLength(0); await press('確認'); await press('儲存保障設定'); expect(io.save).toHaveBeenCalledWith({ expectedConfig: config, name: '運輸保障', rateBps: 500, termsVersion: '1', termsText: DEFAULT_PROTECTION_TERMS }); expect(visibleText()).toContain('保障設定已儲存，舊訂單不變。'); expect(io.toggle).not.toHaveBeenCalled(); expect(io.upsert).not.toHaveBeenCalled(); expect(io.invalidate).toHaveBeenCalledTimes(4);
  });
  it('初次建立仍走原保障 save，不送 isActive、不呼叫 toggle 或一般 upsert', async () => {
    io.query.data = { config: null, serviceItem: null, invalid: false }; io.save.mockResolvedValue({ config, createdInactive: true }); await open(); expect(visibleText()).toContain('首次儲存會建立停用中的服務'); await press('確認'); await press('儲存保障設定'); expect(io.save.mock.calls[0][0]).toEqual({ expectedConfig: null, name: '運輸保障', rateBps: 500, termsVersion: '1', termsText: DEFAULT_PROTECTION_TERMS }); expect(visibleText()).toContain('保障設定已建立，服務保持停用'); expect(io.toggle).not.toHaveBeenCalled(); expect(io.upsert).not.toHaveBeenCalled();
  });
  it('獨立啟停保留原 config／isActive CAS，不改會員功能設定', async () => {
    await open(); await click(switchNode()); expect(io.toggle).toHaveBeenCalledWith({ expectedConfig: config, expectedIsActive: false, isActive: true }); expect(io.save).not.toHaveBeenCalled(); expect(io.upsert).not.toHaveBeenCalled(); expect(visibleText()).toContain('會員功能開關未變更');
  });
  it('有草稿禁止啟停，即使調用 disabled switch 原 handler 仍不送出', async () => {
    await open(); await change('protection-name', '保障草稿'); expect(switchNode().disabled).toBe(true); await click(switchNode()); assertNoWriters();
  });
  it('未知結果同步雙擊只送一次，返回及重送鎖定，只以原唯讀 query 查結果', async () => {
    io.save.mockRejectedValue(Error('合成回應遺失')); await open(); await press('確認'); const saveButton = button('儲存保障設定'); await act(async () => { props(saveButton).onClick(); props(saveButton).onClick(); }); expect(io.save).toHaveBeenCalledTimes(1); expect(button('儲存保障設定').disabled).toBe(true); expect(button('返回附加服務清單').disabled).toBe(true); await press('儲存保障設定'); expect(io.save).toHaveBeenCalledTimes(1); expect(visibleText()).toContain('不自動重送'); await press('重新讀取保障設定（唯讀）'); expect(io.query.refetch).toHaveBeenCalledTimes(1); expect(io.save).toHaveBeenCalledTimes(1); expect(io.toggle).not.toHaveBeenCalled();
  });
  it('版本更新保留草稿並鎖保存，切工作及唯讀更新不重送', async () => {
    await open(); await change('protection-rate', '6'); io.query.data = { ...io.query.data, config: { ...config, termsVersion: 'other' } }; await render(); await press('確認'); expect(button('儲存保障設定').disabled).toBe(true); await press('重新讀取保障設定（唯讀）'); expect(props(byId('protection-rate')).value).toBe('6'); expect(visibleText()).toContain('保留尚未送出的輸入'); await press('儲存保障設定'); assertNoWriters();
  });
  it('純讀返回不確認，有草稿取消離開仍保留，再返回重開亦不清草稿', async () => {
    await open(); await press('返回附加服務清單'); expect(io.confirm).not.toHaveBeenCalled(); await press('編輯保障設定'); await change('protection-name', '未保存草稿'); io.confirm.mockReturnValue(false); await press('返回附加服務清單'); expect(visibleText()).toContain('本次保障設定'); io.confirm.mockReturnValue(true); await press('返回附加服務清單'); expect(visibleText()).toContain('一般附加服務'); await press('編輯保障設定'); expect(props(byId('protection-name')).value).toBe('未保存草稿'); assertNoWriters();
  });
  it('無效或失敗的保障讀取鎖一般寫入，設定頁仍可唯讀查，不假裝停用已確認', async () => {
    io.query.isError = true; await render(); expect(visibleText()).toContain('開放狀態待確認'); expect(button('新增服務').disabled).toBe(true); await press('新增服務'); expect(nodes().some(n => props(n).role === 'dialog')).toBe(false); await press('編輯保障設定'); await press('確認'); expect(button('儲存保障設定').disabled).toBe(true); await press('儲存保障設定'); assertNoWriters();
  });
  it('非 admin 不顯示保障設定；同帳號 epoch 變更後舊 save callback 不送出', async () => {
    io.role = 'staff'; await render(); expect(visibleText()).not.toContain('編輯保障設定'); assertNoWriters(); io.role = 'admin'; await open(); await press('確認'); const original = props(button('儲存保障設定')).onClick; io.epoch++; await act(async () => original()); assertNoWriters();
  });
  it('一般服務沿原 payload 與具名刪除確認，不會透過一般 writer 修改保障', async () => {
    await render(); await press('編輯'); await change('service-name', '加固包裝更新'); await press('更新'); expect(io.upsert).toHaveBeenCalledWith({ id: 11, name: '加固包裝更新', price: 150, description: undefined, remark: undefined, isActive: true }); await press('刪除'); expect(io.confirm).toHaveBeenCalledWith('確定要刪除「加固包裝」嗎？'); expect(io.remove).toHaveBeenCalledWith({ id: 11 }); expect(io.save).not.toHaveBeenCalled(); expect(io.toggle).not.toHaveBeenCalled();
  });
  it('一般服務草稿遇到保障資料失效仍保持掛載，原更新被鎖，不自動送出', async () => {
    await render(); await press('編輯'); const input = byId('service-name'); await change('service-name', '暫存服務名稱'); io.query.isError = true; await render(); expect(byId('service-name')).toBe(input); expect(props(input).value).toBe('暫存服務名稱'); expect(button('更新').disabled).toBe(true); await press('更新'); expect(visibleText()).toContain('已保留輸入'); assertNoWriters();
  });
  it('invalid 保障設定不能一般寫入或保障啟停，仍不改原設定為零費率', async () => {
    io.query.data = { ...io.query.data, invalid: true }; await render(); expect(visibleText()).toContain('開放狀態待確認'); expect(visibleText()).toContain('比例（待確認）'); expect(button('新增服務').disabled).toBe(true); await press('編輯保障設定'); expect(switchNode().disabled).toBe(true); await click(switchNode()); await press('確認'); expect(button('儲存保障設定').disabled).toBe(true); await press('儲存保障設定'); assertNoWriters();
  });
  it('保存純函式保留比例精度、倍率條款與版本限制，並不改原舊單 config', () => {
    const draft = protectionSettingsDraft(config); expect(buildProtectionAdminSave(draft, config).expectedConfig).toBe(config); expect(() => buildProtectionAdminSave({ ...draft, ratePercent: '6' }, config)).toThrow('請更新條款版本'); const next = buildProtectionAdminSave({ ...draft, ratePercent: '6.25', termsVersion: '2', general: '4' }, config); expect(next.rateBps).toBe(625); expect(next.termsText).toContain('普货按運費4倍'); expect(config.rateBps).toBe(500); expect(config.termsVersion).toBe('1');
  });
});

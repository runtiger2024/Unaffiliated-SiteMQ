import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createWebLinePositionStore, WEB_LINE_STORAGE_KEY, encodeWebLineDock, decodeWebLineDock } from '../src/lib/floatingLinePositionStore';
import { findLineModalHost } from '../src/lib/floatingLineModalHost';
import { resetWebSession } from '../src/lib/v402W0/session';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '../src/components/ui/dialog';
import { Sheet, SheetContent, SheetTitle, SheetDescription } from '../src/components/ui/sheet';

const state = vi.hoisted(() => ({ route: '/', store: undefined as unknown as ReturnType<typeof createWebLinePositionStore> }));
vi.mock('wouter', () => ({ useLocation: () => [state.route] }));
vi.mock('@/lib/floatingLinePositionStore', async importOriginal => {
  const original = await importOriginal<typeof import('../src/lib/floatingLinePositionStore')>();
  return { ...original, floatingLinePositionStore: {
    subscribe: (fn: () => void) => state.store.subscribe(fn), getSnapshot: () => state.store.getSnapshot(),
    hydrate: () => state.store.hydrate(), setDock: (dock: Parameters<typeof state.store.setDock>[0]) => state.store.setDock(dock), flush: () => state.store.flush(),
  } };
});
import LineFloatingButton from '../src/components/LineFloatingButton';

let root: Root, container: HTMLDivElement;
let values: Map<string, string>, storage: { getItem: ReturnType<typeof vi.fn>; setItem: ReturnType<typeof vi.fn> };
const settle = async () => { await act(async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); }); };
const render = async (node: React.ReactNode = <LineFloatingButton />) => { await act(async () => root.render(node)); await settle(); };
const anchor = () => document.querySelector<HTMLAnchorElement>('a[aria-label="LINE 官方帳號"]')!;
const button = (label: string) => document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;
const click = async (node: HTMLElement) => { await act(async () => node.click()); await settle(); };
const point = (node: HTMLElement, type: string, x: number, y: number, id = 1) => {
  const e = new window.MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 });
  Object.defineProperty(e, 'pointerId', { value: id }); node.dispatchEvent(e); return e;
};
const pointer = async (type: string, x: number, y: number, id = 1, node = anchor()) => { await act(async () => point(node, type, x, y, id)); await settle(); };
function modal(name: string, parent: HTMLElement = document.body, z = 50) {
  const node = document.createElement('div'); node.setAttribute('role', 'dialog'); node.setAttribute('data-state', 'open'); node.dataset.testHost = name; node.style.zIndex = String(z); parent.appendChild(node); return node;
}
function deferred<T>() { let resolve!: (v: T) => void; const promise = new Promise<T>(yes => { resolve = yes; }); return { promise, resolve }; }
const onlyOne = () => { expect(document.querySelectorAll('a[aria-label="LINE 官方帳號"]')).toHaveLength(1); expect(document.querySelectorAll('button[aria-label="收合 LINE 浮鈕"]')).toHaveLength(1); };

beforeEach(() => {
  state.route = '/'; document.body.replaceChildren(); localStorage.clear();
  values = new Map(); storage = { getItem: vi.fn(async (key: string) => values.get(key) ?? null), setItem: vi.fn(async (key: string, raw: string) => { values.set(key, raw); }) };
  state.store = createWebLinePositionStore(storage);
  for (const name of ['Element', 'DocumentFragment', 'NodeFilter', 'CustomEvent', 'HTMLButtonElement', 'HTMLAnchorElement', 'HTMLFormElement', 'HTMLSelectElement'] as const) vi.stubGlobal(name, window[name]);
  vi.stubGlobal('requestAnimationFrame', window.requestAnimationFrame.bind(window)); vi.stubGlobal('cancelAnimationFrame', window.cancelAnimationFrame.bind(window));
  vi.stubGlobal('fetch', vi.fn(() => { throw Error('TARGET_EXTERNAL_HTTP_FORBIDDEN'); }));
  Object.defineProperty(window, 'innerWidth', { value: 390, configurable: true }); Object.defineProperty(window, 'innerHeight', { value: 844, configurable: true });
  // JSDOM has no layout; only browser layout/pointer-capture boundaries are simulated.
  vi.spyOn(HTMLElement.prototype, 'getClientRects').mockImplementation(function (this: HTMLElement) { return [this.getBoundingClientRect()] as unknown as DOMRectList; });
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) { return { x: Number(this.dataset.left ?? 0), y: Number(this.dataset.top ?? 0), left: Number(this.dataset.left ?? 0), top: Number(this.dataset.top ?? 0), right: 390, bottom: 844, width: 390, height: 844, toJSON() {} } as DOMRect; });
  Object.defineProperty(HTMLElement.prototype, 'setPointerCapture', { configurable: true, value: vi.fn() });
  Object.defineProperty(HTMLElement.prototype, 'hasPointerCapture', { configurable: true, value: () => true });
  Object.defineProperty(HTMLElement.prototype, 'releasePointerCapture', { configurable: true, value: vi.fn() });
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
});
afterEach(async () => { await act(async () => root.unmount()); await settle(); expect(fetch).not.toHaveBeenCalled(); vi.restoreAllMocks(); vi.unstubAllGlobals(); document.body.replaceChildren(); });

describe('當前 formal UI 浮鈕：真 React DOM + 真 createPortal + 真 host/store', () => {
  it('body fallback 只有一個原64px SVG，44px原Button收合與冷重掛geometry', async () => {
    await render(); onlyOne(); expect(anchor().parentElement).toBe(document.body); expect(container.children).toHaveLength(0);
    expect(anchor().getAttribute('href')).toBe('https://lin.ee/Z7Tv87f'); expect(anchor().className).toBe('w-16 h-16 rounded-full shadow-xl flex items-center justify-center transition-shadow hover:shadow-2xl active:shadow-lg');
    expect(anchor().querySelector('svg')?.getAttribute('class')).toBe('w-16 h-16'); expect(anchor().querySelector('circle')?.getAttribute('fill')).toBe('#06C755');
    expect(button('收合 LINE 浮鈕').style.minWidth).toBe('44px'); expect(button('收合 LINE 浮鈕').style.minHeight).toBe('44px');
    await click(button('收合 LINE 浮鈕')); await state.store.flush(); expect(anchor()).toBeNull(); expect(button('展開 LINE 浮鈕').parentElement).toBe(document.body);
    expect(decodeWebLineDock(values.get(WEB_LINE_STORAGE_KEY)!)).toMatchObject({ hidden: true }); expect([...values.keys()]).toEqual([WEB_LINE_STORAGE_KEY]);
    await act(async () => root.unmount()); state.store = createWebLinePositionStore(storage); root = createRoot(container); await render(); expect(anchor()).toBeNull(); expect(button('展開 LINE 浮鈕')).toBeTruthy();
    await click(button('展開 LINE 浮鈕')); await state.store.flush(); onlyOne(); expect(decodeWebLineDock(values.get(WEB_LINE_STORAGE_KEY)!)).toMatchObject({ hidden: false });
  });
  it('最深 visible 巢狀 Dialog/Sheet，close/hidden/inert 復原父層與body，沒有複製浮鈕或寫geometry', async () => {
    await render(); const outer = modal('outer'); const sheet = modal('sheet', outer); sheet.setAttribute('data-slot', 'sheet-content'); await settle(); onlyOne(); expect(anchor().parentElement).toBe(sheet);
    const deepest = modal('deepest', sheet); await settle(); expect(anchor().parentElement).toBe(deepest); onlyOne();
    deepest.setAttribute('data-state', 'closed'); await settle(); expect(anchor().parentElement).toBe(sheet);
    sheet.setAttribute('inert', ''); await settle(); expect(anchor().parentElement).toBe(outer);
    sheet.removeAttribute('inert'); sheet.setAttribute('hidden', ''); await settle(); expect(anchor().parentElement).toBe(outer);
    outer.remove(); await settle(); expect(anchor().parentElement).toBe(document.body); onlyOne(); expect(storage.setItem).not.toHaveBeenCalled();
  });
  it('同層以zIndex再DOM順序取最上層；原生open dialog優先，closed/aria-hidden/CSS invisible均不選', async () => {
    await render(); const first = modal('first', document.body, 50), second = modal('second', document.body, 50); await settle(); expect(anchor().parentElement).toBe(second);
    first.style.zIndex = '60'; await settle(); expect(anchor().parentElement).toBe(first);
    const native = document.createElement('dialog'); native.setAttribute('open', ''); document.body.appendChild(native); await settle(); expect(anchor().parentElement).toBe(native);
    native.removeAttribute('open'); await settle(); expect(anchor().parentElement).toBe(first);
    first.setAttribute('aria-hidden', 'true'); await settle(); expect(anchor().parentElement).toBe(second);
    second.style.visibility = 'hidden'; await settle(); expect(anchor().parentElement).toBe(document.body); expect(findLineModalHost(document)).toBeNull(); onlyOne();
  });
  it('真 Radix Dialog 外pointer-events禁用時portal在content內且原按鈕可收合，close回body仍一個', async () => {
    const view = (open: boolean) => <><LineFloatingButton /><Dialog open={open}><DialogContent><DialogTitle>測試 Dialog</DialogTitle><DialogDescription>離線內容</DialogDescription></DialogContent></Dialog></>;
    await render(view(true)); const host = document.querySelector<HTMLElement>('[data-slot="dialog-content"]')!;
    expect(host).toBeTruthy(); expect(document.body.style.pointerEvents).toBe('none'); expect(anchor().parentElement).toBe(host); expect(host.style.pointerEvents).toBe('auto'); onlyOne();
    await click(button('收合 LINE 浮鈕')); expect(button('展開 LINE 浮鈕').parentElement).toBe(host); await click(button('展開 LINE 浮鈕')); onlyOne();
    await render(view(false)); expect(anchor().parentElement).toBe(document.body); expect(document.body.style.pointerEvents).not.toBe('none'); onlyOne();
  });
  it('真 Radix Sheet外pointer禁用時浮鈕實際在sheet content，close回body', async () => {
    const view = (open: boolean) => <><LineFloatingButton /><Sheet open={open}><SheetContent><SheetTitle>測試 Sheet</SheetTitle><SheetDescription>離線內容</SheetDescription></SheetContent></Sheet></>;
    await render(view(true)); const host = document.querySelector<HTMLElement>('[data-slot="sheet-content"]')!; expect(anchor().parentElement).toBe(host); expect(document.body.style.pointerEvents).toBe('none'); onlyOne();
    await render(view(false)); expect(anchor().parentElement).toBe(document.body); onlyOne();
  });
  it('transformed host只換算CSS offset，不改設備viewport geometry；返回body還原位置', async () => {
    values.set(WEB_LINE_STORAGE_KEY, encodeWebLineDock({ edge: 'left', ratio: 0.4, xRatio: 0.2, hidden: false })); await render(); const x = parseFloat(anchor().style.left), y = parseFloat(anchor().style.top);
    const host = modal('transformed'); host.dataset.left = '50'; host.dataset.top = '90'; host.style.transform = 'translate(-50%, -50%)'; await settle();
    expect(anchor().parentElement).toBe(host); expect(parseFloat(anchor().style.left) + 50).toBeCloseTo(x); expect(parseFloat(anchor().style.top) + 90).toBeCloseTo(y);
    host.dataset.left = '70'; host.style.transform = 'translate(-40%, -50%)'; await settle(); expect(parseFloat(anchor().style.left) + 70).toBeCloseTo(x);
    host.remove(); await settle(); expect(parseFloat(anchor().style.left)).toBeCloseTo(x); expect(parseFloat(anchor().style.top)).toBeCloseTo(y); expect(storage.setItem).not.toHaveBeenCalled();
  });
  it('Tailwind individual translate與transformed ancestor同樣只換portal CSS座標', async () => {
    await render(); const x = parseFloat(anchor().style.left), y = parseFloat(anchor().style.top);
    const parent = document.createElement('div'); parent.dataset.left = '25'; parent.dataset.top = '40'; parent.style.translate = '-50% -50%'; document.body.appendChild(parent);
    const host = modal('translated-ancestor', parent); await settle(); expect(anchor().parentElement).toBe(host); expect(parseFloat(anchor().style.left) + 25).toBeCloseTo(x); expect(parseFloat(anchor().style.top) + 40).toBeCloseTo(y);
    parent.remove(); await settle(); expect(anchor().parentElement).toBe(document.body); expect(parseFloat(anchor().style.left)).toBeCloseTo(x); expect(storage.setItem).not.toHaveBeenCalled();
  });
  it('拖曳時晚hydration不得跳位/收合，release保存本次drag且阻擋拖曳click，鍵盤仍原anchor', async () => {
    const read = deferred<string | null>(); storage.getItem.mockImplementationOnce(() => read.promise); await render();
    await pointer('pointerdown', 300, 750); await pointer('pointermove', 100, 450); const x = anchor().style.left, y = anchor().style.top;
    read.resolve(encodeWebLineDock({ edge: 'right', ratio: 1, hidden: true })); await settle(); expect(anchor()).toBeTruthy(); expect(anchor().style.left).toBe(x); expect(anchor().style.top).toBe(y);
    await pointer('pointerup', 100, 450); await state.store.flush(); expect(parseFloat(anchor().style.left)).toBeCloseTo(parseFloat(x)); expect(parseFloat(anchor().style.top)).toBeCloseTo(parseFloat(y)); expect(state.store.getSnapshot().dock.hidden).toBe(false);
    const mouseClick = new window.MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }); await act(async () => anchor().dispatchEvent(mouseClick)); expect(mouseClick.defaultPrevented).toBe(true);
    // Avoid navigation in JSDOM, but inspect the product handler's keyboard decision first.
    let keyboardPrevented: boolean | undefined; document.addEventListener('click', e => { keyboardPrevented = e.defaultPrevented; e.preventDefault(); }, { once: true });
    await click(anchor()); expect(keyboardPrevented).toBe(false); expect(storage.setItem).toHaveBeenCalledOnce();
  });
  it('pointer identity/cancel/host migration阻擋過期release，不寫入被取消geometry', async () => {
    await render(); await pointer('pointerdown', 300, 750); await pointer('pointermove', 100, 450, 2); expect(anchor().style.left).toBe('294px');
    await pointer('pointermove', 100, 450); await pointer('pointercancel', 100, 450); await pointer('pointerup', 100, 450); expect(storage.setItem).not.toHaveBeenCalled();
    await pointer('pointerdown', 100, 450); await pointer('pointermove', 150, 500); const old = anchor(); const host = modal('new'); await settle(); expect(anchor().parentElement).toBe(host);
    await pointer('pointerup', 150, 500, 1, old); await pointer('pointerup', 150, 500); expect(storage.setItem).not.toHaveBeenCalled(); onlyOne();
  });
  it('resize/orientation取消舊drag並clamp，不以重排寫dock比例；quote保原88px淨空', async () => {
    state.route = '/quote'; values.set(WEB_LINE_STORAGE_KEY, encodeWebLineDock({ edge: 'right', ratio: 1, hidden: false })); await render();
    await pointer('pointerdown', 350, 650); await pointer('pointermove', 100, 400);
    Object.defineProperty(window, 'innerWidth', { value: 320, configurable: true }); Object.defineProperty(window, 'innerHeight', { value: 300, configurable: true });
    await act(async () => window.dispatchEvent(new window.Event('orientationchange'))); await settle(); await pointer('pointerup', 100, 400);
    expect(parseFloat(anchor().style.left)).toBeLessThanOrEqual(256); expect(parseFloat(anchor().style.top)).toBeLessThanOrEqual(148); expect(storage.setItem).not.toHaveBeenCalled();
    await click(button('收合 LINE 浮鈕')); await state.store.flush(); const writes = storage.setItem.mock.calls.length; await act(async () => window.dispatchEvent(new window.Event('resize'))); await settle(); expect(button('展開 LINE 浮鈕')).toBeTruthy(); expect(storage.setItem).toHaveBeenCalledTimes(writes);
  });
  it('管理route/原admin userAgent均不顯示；切帳取消舊drag但設備值保留無member/token', async () => {
    values.set(WEB_LINE_STORAGE_KEY, encodeWebLineDock({ edge: 'left', ratio: 0.3, hidden: false })); await render();
    await pointer('pointerdown', 0, 234); await pointer('pointermove', 100, 300); await act(async () => resetWebSession(2)); await settle(); await pointer('pointerup', 100, 300); expect(storage.setItem).not.toHaveBeenCalled();
    expect([...values.keys()]).toEqual([WEB_LINE_STORAGE_KEY]); expect(Object.keys(JSON.parse(values.get(WEB_LINE_STORAGE_KEY)!)).sort()).toEqual(['collapsed', 'schema', 'side', 'yRatio']);
    state.route = '/admin/mall'; await render(); expect(anchor()).toBeNull(); expect(button('展開 LINE 浮鈕')).toBeNull(); expect(button('收合 LINE 浮鈕')).toBeNull();
    state.route = '/'; Object.defineProperty(navigator, 'userAgent', { configurable: true, value: 'RunPiggyAdminWebShell/22' }); await render(); expect(anchor()).toBeNull();
    Object.defineProperty(navigator, 'userAgent', { configurable: true, value: 'Browser target test' }); await render(); onlyOne();
  });
  it('storage read/write失敗不擋客服與原Button，future schema不覆寫；無default write', async () => {
    storage.getItem.mockRejectedValueOnce(Error('SecurityError')); storage.setItem.mockRejectedValueOnce(Error('QuotaExceededError')); await render(); expect(anchor().href).toBe('https://lin.ee/Z7Tv87f'); expect(state.store.getSnapshot().persistence).toBe('error'); expect(storage.setItem).not.toHaveBeenCalled();
    await click(button('收合 LINE 浮鈕')); await state.store.flush(); expect(button('展開 LINE 浮鈕')).toBeTruthy(); expect(state.store.getSnapshot().persistence).toBe('error');
    await click(button('展開 LINE 浮鈕')); await state.store.flush(); expect(state.store.getSnapshot().persistence).toBe('ready');
    await act(async () => root.unmount()); values.set(WEB_LINE_STORAGE_KEY, JSON.stringify({ schema: 9, future: true })); state.store = createWebLinePositionStore(storage); storage.setItem.mockClear(); root = createRoot(container); await render();
    await click(button('收合 LINE 浮鈕')); await state.store.flush(); expect(state.store.getSnapshot().persistence).toBe('unsupported'); expect(storage.setItem).not.toHaveBeenCalled(); expect(JSON.parse(values.get(WEB_LINE_STORAGE_KEY)!)).toEqual({ schema: 9, future: true });
  });
  it('實際unmount清window listeners與observer，late read新mount可還原不default write', async () => {
    const read = deferred<string | null>(); storage.getItem.mockImplementationOnce(() => read.promise); const remove = vi.spyOn(window, 'removeEventListener'), disconnect = vi.spyOn(MutationObserver.prototype, 'disconnect'); await render();
    await act(async () => root.unmount()); expect(remove).toHaveBeenCalledWith('resize', expect.any(Function)); expect(remove).toHaveBeenCalledWith('orientationchange', expect.any(Function)); expect(disconnect).toHaveBeenCalled();
    read.resolve(encodeWebLineDock({ edge: 'left', ratio: 0.2, hidden: true })); await state.store.hydrate(); root = createRoot(container); await render(); expect(button('展開 LINE 浮鈕')).toBeTruthy(); expect(anchor()).toBeNull(); expect(storage.setItem).not.toHaveBeenCalled();
  });
});

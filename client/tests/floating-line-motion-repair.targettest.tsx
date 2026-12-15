import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createWebLinePositionStore, WEB_LINE_STORAGE_KEY, encodeWebLineDock, decodeWebLineDock } from '../src/lib/floatingLinePositionStore';
import { findLineModalHost, lineModalFixedContainingBlock, lineModalFixedOrigin } from '../src/lib/floatingLineModalHost';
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

describe('modal CSS motion lifecycle：必要定位邏輯', () => {
  it('animationend無style/class mutation也重算origin，原viewport dock不寫入且collapsed handle一致', async () => {
    await render(); const x = parseFloat(anchor().style.left), y = parseFloat(anchor().style.top);
    const host = modal('animated'); host.style.transform = 'translateX(1px)'; host.dataset.left = '80'; host.dataset.top = '20'; await settle();
    expect(parseFloat(anchor().style.left) + 80).toBeCloseTo(x);
    host.dataset.left = '15'; host.dataset.top = '30';
    await act(async () => host.dispatchEvent(new window.Event('animationend', { bubbles: true }))); await settle();
    expect(parseFloat(anchor().style.left) + 15).toBeCloseTo(x); expect(parseFloat(anchor().style.top) + 30).toBeCloseTo(y);
    await click(button('收合 LINE 浮鈕')); await state.store.flush(); const writes = storage.setItem.mock.calls.length;
    host.dataset.left = '25'; await act(async () => host.dispatchEvent(new window.Event('transitionend', { bubbles: true }))); await settle();
    expect(parseFloat(button('展開 LINE 浮鈕').style.left) + 25).toBeCloseTo(x); expect(storage.setItem).toHaveBeenCalledTimes(writes);
  });
  it('原生running motion逐幀取祖先containing block，finished停止且unmount清rAF/listeners', async () => {
    const parent = document.createElement('div'); parent.style.translate = '20px'; parent.dataset.left = '20'; document.body.appendChild(parent);
    const host = modal('ancestor-motion', parent); let running = true, nextId = 0;
    const frames = new Map<number, FrameRequestCallback>();
    const raf = vi.spyOn(window, 'requestAnimationFrame').mockImplementation(fn => { const id = ++nextId; frames.set(id, fn); return id; });
    const cancel = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(id => { frames.delete(id); });
    Object.defineProperty(parent, 'getAnimations', { configurable: true, value: () => running ? [{ pending: false, playState: 'running' }] : [] });
    const remove = vi.spyOn(document, 'removeEventListener');
    await render(); const x = 294;
    expect(lineModalFixedContainingBlock(host)).toBe(parent); expect(parent.querySelector('a[aria-label="LINE 官方帳號"]')).toBe(anchor());
    expect(lineModalFixedOrigin(host).x).toBe(20); expect(parseFloat(anchor().style.left) + 20).toBeCloseTo(x); expect(frames.size).toBe(1);
    parent.dataset.left = '45';
    const tick = async () => { const [id, fn] = frames.entries().next().value!; frames.delete(id); await act(async () => fn(performance.now())); await settle(); };
    await tick(); expect(parseFloat(anchor().style.left) + 45).toBeCloseTo(x); expect(frames.size).toBe(1);
    running = false; parent.dataset.left = '60'; await tick(); expect(parseFloat(anchor().style.left) + 60).toBeCloseTo(x); expect(frames.size).toBe(0); expect(storage.setItem).not.toHaveBeenCalled();
    running = true; await act(async () => parent.dispatchEvent(new window.Event('transitionrun', { bubbles: true }))); await settle(); expect(frames.size).toBe(1);
    await act(async () => root.unmount()); expect(cancel).toHaveBeenCalled(); expect(frames.size).toBe(0);
    for (const name of ['animationstart', 'animationend', 'animationcancel', 'transitionrun', 'transitionend', 'transitioncancel']) expect(remove).toHaveBeenCalledWith(name, expect.any(Function), true);
    root = createRoot(container); running = false; await render(); expect(raf).toHaveBeenCalled();
  });
  it('Sheet animationcancel移除computed transform containing block後回viewport，不靠resize或attribute mutation', async () => {
    await render(); const host = modal('sheet'); host.dataset.left = '391'; let transformed = true;
    const original = window.getComputedStyle.bind(window);
    vi.spyOn(window, 'getComputedStyle').mockImplementation((node, pseudo) => {
      const css = original(node, pseudo);
      if (node !== host) return css;
      return new Proxy(css, { get(target, prop) { if (prop === 'transform') return transformed ? 'matrix(1, 0, 0, 1, 391, 0)' : 'none'; const value = Reflect.get(target, prop); return typeof value === 'function' ? value.bind(target) : value; } });
    });
    await act(async () => host.dispatchEvent(new window.Event('animationstart', { bubbles: true }))); await settle();
    expect(anchor().parentElement).toBe(host); expect(parseFloat(anchor().style.left)).toBe(-97); expect(lineModalFixedContainingBlock(host)).toBe(host);
    transformed = false;
    await act(async () => host.dispatchEvent(new window.Event('animationcancel', { bubbles: true }))); await settle();
    expect(lineModalFixedContainingBlock(host)).toBeNull(); expect(lineModalFixedOrigin(host)).toEqual({ x: 0, y: 0 }); expect(anchor().style.left).toBe('294px'); expect(storage.setItem).not.toHaveBeenCalled();
  });
  it('無關子Button動畫不啟動追蹤，closing host在end後重選最上visible且返回body', async () => {
    await render(); const outer = modal('outer'), sheet = modal('sheet', document.body, 60); await settle(); expect(anchor().parentElement).toBe(sheet);
    const raf = vi.spyOn(window, 'requestAnimationFrame'); await act(async () => button('收合 LINE 浮鈕').dispatchEvent(new window.Event('animationend', { bubbles: true }))); await settle(); expect(raf).not.toHaveBeenCalled();
    sheet.setAttribute('data-state', 'closed'); await act(async () => sheet.dispatchEvent(new window.Event('animationend', { bubbles: true }))); await settle(); expect(anchor().parentElement).toBe(outer);
    outer.remove(); await settle(); expect(anchor().parentElement).toBe(document.body); onlyOne(); expect(storage.setItem).not.toHaveBeenCalled();
  });
});

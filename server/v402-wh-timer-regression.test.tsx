import React, { act, createElement, useEffect } from 'react';
import { createRequire } from 'node:module';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Only visual/network boundaries are mocked: React, the hook, policy and storage stay real.
vi.mock('../client/src/components/ui/dialog', () => {
  const box = ({ children }: any) => createElement('div', null, children);
  return { Dialog: ({ open, children }: any) => open ? createElement('section', null, children) : null, DialogContent: box, DialogDescription: box, DialogTitle: box };
});
vi.mock('../client/src/components/ui/button', () => ({ Button: ({ children, variant: _variant, ...props }: any) => createElement('button', props, children) }));
vi.mock('../client/src/lib/v402WH/useWHRead', () => ({ useWHSession: () => ({ epoch: 1 }) }));
vi.mock('../client/src/lib/imageDelivery', () => ({ imageDelivery: () => { throw new Error('WH_TIMER_UNEXPECTED_IMAGE'); } }));
import { HomeAnnouncement, useActiveWHAnnouncement } from '../client/src/components/HomeAnnouncement';
import { HOME_ANNOUNCEMENT_SNOOZE_KEY } from '../client/src/lib/homeAnnouncementStore';
import { HOME_ANNOUNCEMENT_SNOOZE_MS } from '../shared/homeAnnouncement';

const require = createRequire(import.meta.url);
const { createRoot } = require('react-dom/client') as typeof import('react-dom/client');
// Minimal DOM host, adapted locally from the existing V399 React host. Not a browser/Radix test.
class HostNode {
  namespaceURI = 'http://www.w3.org/1999/xhtml';
  parentNode: HostNode | null = null;
  childNodes: HostNode[] = [];
  attributes: Record<string, string> = {};
  style = { setProperty() {}, removeProperty() {} };
  nodeValue: string | null = null;
  nodeName: string;
  tagName: string;
  constructor(name: string, public nodeType: number, public ownerDocument: any) { this.nodeName = this.tagName = name.toUpperCase(); }
  get firstChild(): HostNode | null { return this.childNodes[0] ?? null; }
  get lastChild(): HostNode | null { return this.childNodes.at(-1) ?? null; }
  get nextSibling(): HostNode | null { const siblings = this.parentNode?.childNodes ?? []; return siblings[siblings.indexOf(this) + 1] ?? null; }
  get textContent(): string { return this.nodeType === 3 ? this.nodeValue ?? '' : this.childNodes.map(child => child.textContent).join(''); }
  set textContent(value: string) { this.childNodes.forEach(child => { child.parentNode = null; }); this.childNodes = []; if (value) this.appendChild(this.ownerDocument.createTextNode(value)); }
  appendChild(child: HostNode) { child.parentNode?.removeChild(child); child.parentNode = this; this.childNodes.push(child); return child; }
  removeChild(child: HostNode) { this.childNodes.splice(this.childNodes.indexOf(child), 1); child.parentNode = null; return child; }
  insertBefore(child: HostNode, before: HostNode) { child.parentNode?.removeChild(child); child.parentNode = this; this.childNodes.splice(this.childNodes.indexOf(before), 0, child); return child; }
  setAttribute(name: string, value: unknown) { this.attributes[name] = String(value); }
  removeAttribute(name: string) { delete this.attributes[name]; }
  getAttribute(name: string) { return this.attributes[name] ?? null; }
  addEventListener() {} removeEventListener() {}
  focus() { this.ownerDocument.activeElement = this; }
  contains(node: HostNode): boolean { return node === this || this.childNodes.some(child => child.contains(node)); }
  getRootNode(): HostNode { return this.parentNode?.getRootNode() ?? this; }
}
const document: any = {
  nodeType: 9, activeElement: null, addEventListener() {}, removeEventListener() {},
  createElement: (name: string) => new HostNode(name, 1, document),
  createElementNS: (_namespace: string, name: string) => new HostNode(name, 1, document),
  createTextNode: (value: string) => { const node = new HostNode('#text', 3, document); node.nodeValue = value; return node; },
};
document.documentElement = document.createElement('html');
document.body = document.createElement('body');
document.documentElement.appendChild(document.body);
const window: any = { document, HTMLIFrameElement: class {}, HTMLElement: HostNode, Node: HostNode, addEventListener() {}, removeEventListener() {} };
document.defaultView = window;
const nativeSetTimeout = globalThis.setTimeout;
const nativeClearTimeout = globalThis.clearTimeout;
const pause = (ms: number) => new Promise<void>(resolve => nativeSetTimeout(resolve, ms));
type Timer = { id: number; callback: () => void; delay: number; scheduledAt: number; firedAt?: number; cleared: boolean; native?: ReturnType<typeof setTimeout> };
let timers: Timer[];
let controlled: boolean;
let nextId: number;
let caught: unknown[];
const mounted = new Set<ReturnType<typeof createRoot>>();

beforeEach(() => {
  timers = []; controlled = false; nextId = 1; caught = [];
  const memory = new Map<string, string>();
  window.localStorage = { getItem: vi.fn((key: string) => memory.get(key) ?? null), setItem: vi.fn((key: string, value: string) => { memory.set(key, value); }) };
  window.setTimeout = vi.fn((callback: () => void, delay: number) => {
    const timer: Timer = { id: nextId++, callback, delay, scheduledAt: Date.now(), cleared: false };
    timers.push(timer);
    if (!controlled) timer.native = nativeSetTimeout(() => { timer.firedAt = Date.now(); callback(); }, delay);
    return timer.id;
  });
  window.clearTimeout = vi.fn((id: number) => { const timer = timers.find(timer => timer.id === id); if (timer) { timer.cleared = true; if (timer.native) nativeClearTimeout(timer.native); } });
  vi.stubGlobal('window', window); vi.stubGlobal('document', document); vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.spyOn(console, 'error').mockImplementation((...args) => { caught.push(args); });
});
afterEach(async () => {
  for (const root of Array.from(mounted)) await act(async () => root.unmount());
  mounted.clear();
  for (const timer of timers) if (timer.native) nativeClearTimeout(timer.native);
  document.body.textContent = '';
  vi.restoreAllMocks(); vi.unstubAllGlobals();
  expect(caught, 'No React warnings or caught render/effect exceptions').toEqual([]);
});
async function mount(Component: any, initialProps: any = {}, strict = false) {
  const container = document.createElement('div'); document.body.appendChild(container);
  const root = createRoot(container as any, { onCaughtError: error => caught.push(error), onUncaughtError: error => caught.push(error), onRecoverableError: error => caught.push(error) });
  mounted.add(root);
  const render = async (props = initialProps) => act(async () => { const element = createElement(Component, props); root.render(strict ? createElement(React.StrictMode, null, element) : element); });
  const unmount = async () => { await act(async () => root.unmount()); mounted.delete(root); };
  const nodes = (node: HostNode = container): HostNode[] => [node, ...node.childNodes.flatMap(child => nodes(child))];
  const button = (label: string) => nodes().find(node => node.nodeName === 'BUTTON' && node.textContent === label);
  const press = async (label: string) => {
    const node = button(label); expect(node, label).toBeTruthy();
    const propsKey = Object.keys(node!).find(key => key.startsWith('__reactProps$'))!;
    await act(async () => { await (node as any)[propsKey].onClick(); });
  };
  await render();
  return { render, unmount, button, press, text: () => container.textContent };
}
const value = (importance = 'general', extra = {}) => ({ enabled: true, text: '本機真時鐘公告', color: 'info', imageUrl: '', importance, actionKind: importance === 'action' ? 'service_info' : 'none', ...extra });
async function until(check: () => boolean, timeoutMs = 2000) {
  const deadline = Date.now() + timeoutMs;
  while (!check() && Date.now() < deadline) await act(async () => { await pause(10); });
  expect(check()).toBe(true);
}

describe('WH announcement timer regression: real React, non-fixed real Date', () => {
  it.each(['general', 'important', 'action'])('settles with a progressing real clock for %s; no timeout or self-update loop', async importance => {
    let renders = 0;
    const input = value(importance);
    function Probe() {
      if (++renders > 30) throw new Error('WH_TIMER_RENDER_BUDGET_EXCEEDED');
      // Ensure real wall-clock drift before passive effects; never replace/mock Date.
      useEffect(() => { const tick = Date.now(); while (Date.now() === tick) { /* at most one real millisecond */ } });
      const active = useActiveWHAnnouncement(input);
      return createElement('output', null, active?.importance ?? 'absent');
    }
    const started = Date.now();
    const host = await mount(Probe);
    expect(host.text()).toBe(importance);
    expect(renders).toBeLessThanOrEqual(3);
    const settled = renders;
    await act(async () => { await pause(20); });
    expect(Date.now()).toBeGreaterThan(started);
    expect(renders).toBe(settled);
    expect(timers).toHaveLength(0);
  });

  it('automatically crosses real startsAt and endsAt with one next-boundary timeout', async () => {
    const starts = Date.now() + 250;
    const ends = starts + 350;
    const input = value('action', { startsAt: new Date(starts).toISOString(), endsAt: new Date(ends).toISOString() });
    let current: ReturnType<typeof useActiveWHAnnouncement>;
    function Probe() { current = useActiveWHAnnouncement(input); return createElement('output', null, current ? 'active' : 'absent'); }
    const host = await mount(Probe);
    expect(Date.now()).toBeLessThan(starts);
    expect(host.text()).toBe('absent'); expect(timers).toHaveLength(1);
    expect(timers[0].delay).toBeGreaterThan(0); expect(timers[0].delay).toBeLessThanOrEqual(250);
    await until(() => host.text() === 'active');
    expect(Date.now()).toBeGreaterThanOrEqual(starts);
    expect(current!).toMatchObject({ importance: 'action', actionKind: 'service_info' });
    const version = current!.version;
    // Native timers use a monotonic clock; Date.now() is wall time. An early
    // callback must re-arm, not expire the announcement early. Count the live
    // boundary timer rather than assuming exactly two historical callbacks.
    expect(timers.filter(timer => !timer.cleared && timer.firedAt === undefined)).toHaveLength(1);
    expect(timers.filter(timer => timer.firedAt !== undefined && timer.firedAt >= starts && timer.firedAt < ends)).toHaveLength(1);
    expect(timers.at(-1)!.delay).toBeGreaterThan(0); expect(timers.at(-1)!.delay).toBeLessThanOrEqual(350);
    await until(() => host.text() === 'absent');
    expect(Date.now()).toBeGreaterThanOrEqual(ends);
    expect(current!).toBeNull();
    expect(timers.filter(timer => !timer.cleared && timer.firedAt === undefined)).toHaveLength(0);
    expect(timers.filter(timer => timer.firedAt !== undefined && timer.firedAt >= ends)).toHaveLength(1);
    for (const timer of timers) {
      expect(timer.firedAt).toBeDefined();
      expect(timer.delay).toBeGreaterThan(0);
      expect(timer.delay).toBeLessThanOrEqual(timer.scheduledAt < starts ? 250 : 350);
    }
    expect(version).toBeTruthy();
  });

  it('clamps >2^31-1ms and re-arms after every early chunk callback without freezing Date', async () => {
    controlled = true;
    const max = 2147483647;
    const input = value('important', { startsAt: new Date(Date.now() + max + 60000).toISOString() });
    let renders = 0;
    function Probe() { renders++; return createElement('output', null, useActiveWHAnnouncement(input) ? 'active' : 'absent'); }
    const host = await mount(Probe);
    expect(host.text()).toBe('absent'); expect(timers).toHaveLength(1); expect(timers[0].delay).toBe(max);
    // Callback delivery is controlled, Date remains native and continues advancing.
    for (let index = 0; index < 2; index++) {
      await act(async () => { await pause(2); timers[index].callback(); });
      expect(timers).toHaveLength(index + 2); expect(timers[index + 1].delay).toBe(max);
      expect(host.text()).toBe('absent');
    }
    expect(renders).toBeLessThanOrEqual(4);
    await host.unmount();
    expect(timers.at(-1)!.cleared).toBe(true);
    const count = timers.length; const before = renders;
    await act(async () => { timers.at(-1)!.callback(); });
    expect(timers).toHaveLength(count); expect(renders).toBe(before);
  });

  it('replacement clears its old timeout and ignores already queued old callbacks', async () => {
    controlled = true;
    const future = new Date(Date.now() + 60000).toISOString();
    let renders = 0;
    function Probe({ input }: any) { renders++; return createElement('output', null, useActiveWHAnnouncement(input)?.text ?? 'absent'); }
    const old = value('general', { startsAt: future });
    const replacement = value('action', { text: '第二公告', endsAt: future });
    const host = await mount(Probe, { input: old });
    const previous = timers[0];
    await host.render({ input: replacement });
    expect(previous.cleared).toBe(true); expect(timers).toHaveLength(2); expect(host.text()).toBe('第二公告');
    const count = renders;
    await act(async () => { await pause(2); previous.callback(); });
    expect(renders).toBe(count); expect(timers).toHaveLength(2); expect(host.text()).toBe('第二公告');
    await host.render({ input: null });
    expect(timers[1].cleared).toBe(true); expect(host.text()).toBe('absent');
  });

  it('unmount clears a pending real timeout; a queued callback cannot render or reschedule', async () => {
    let renders = 0;
    const input = value('general', { endsAt: new Date(Date.now() + 60000).toISOString() });
    function Probe() { renders++; return createElement('output', null, useActiveWHAnnouncement(input)?.text); }
    const host = await mount(Probe); const timer = timers[0];
    await host.unmount(); expect(timer.cleared).toBe(true);
    const before = renders;
    await act(async () => { await pause(2); timer.callback(); });
    expect(renders).toBe(before); expect(timers).toHaveLength(1);
  });

  it('StrictMode cleanup leaves only one live policy timeout', async () => {
    controlled = true;
    const input = value('general', { endsAt: new Date(Date.now() + 60000).toISOString() });
    function Probe() { return createElement('output', null, useActiveWHAnnouncement(input)?.text); }
    const host = await mount(Probe, {}, true);
    expect(host.text()).toBe(input.text); expect(timers).toHaveLength(2);
    expect(timers.filter(timer => !timer.cleared)).toHaveLength(1);
    await host.unmount(); expect(timers.every(timer => timer.cleared)).toBe(true);
  });

  it.each(['general', 'important', 'action'])('preserves %s close/home re-entry, exact 72h snooze and manual access', async importance => {
    const input = value(importance);
    const label = importance === 'action' ? '需採取行動' : importance === 'important' ? '重要公告' : '普通公告';
    let host = await mount(HomeAnnouncement, { value: input });
    expect(host.text()).toContain(label); expect(host.button('知道了')).toBeTruthy();
    await host.press('知道了'); expect(window.localStorage.setItem).not.toHaveBeenCalled();
    await host.render({ value: { ...input } }); expect(host.button('知道了')).toBeUndefined();
    await host.unmount();
    host = await mount(HomeAnnouncement, { value: input }); expect(host.button('知道了')).toBeTruthy();
    const before = Date.now(); await host.press('三天內不再顯示'); const after = Date.now();
    const snooze = JSON.parse(window.localStorage.getItem(HOME_ANNOUNCEMENT_SNOOZE_KEY));
    expect(snooze.until).toBeGreaterThanOrEqual(before + HOME_ANNOUNCEMENT_SNOOZE_MS);
    expect(snooze.until).toBeLessThanOrEqual(after + HOME_ANNOUNCEMENT_SNOOZE_MS);
    expect(HOME_ANNOUNCEMENT_SNOOZE_MS).toBe(259200000);
    expect(host.button('知道了')).toBeUndefined(); await host.unmount();
    host = await mount(HomeAnnouncement, { value: input }); expect(host.button('知道了')).toBeUndefined();
    await host.press('查看公告'); expect(host.button('知道了')).toBeTruthy();
    await host.press('知道了');
    await host.render({ value: { ...input, text: '變更內容打破舊版暫停' } }); expect(host.button('知道了')).toBeTruthy();
    expect(timers).toHaveLength(0);
  });

  it('rich contentVersion preserves same-version snooze and changed-version re-entry', async () => {
    const rich = { ...value('action'), schemaVersion: 2, title: '服務標題', summary: '摘要', body: [{ type: 'paragraph', runs: [{ text: '內容', size: 18, bold: false, color: 'neutral' }] }], imageAlt: '', imageCaption: '', imageFallbackText: '', contentVersion: 'a'.repeat(64) };
    let host = await mount(HomeAnnouncement, { value: rich });
    await host.press('三天內不再顯示');
    expect(JSON.parse(window.localStorage.getItem(HOME_ANNOUNCEMENT_SNOOZE_KEY)).version).toBe(rich.contentVersion);
    await host.unmount(); host = await mount(HomeAnnouncement, { value: { ...rich } });
    expect(host.button('知道了')).toBeUndefined();
    await host.render({ value: { ...rich, contentVersion: 'b'.repeat(64) } });
    expect(host.button('知道了')).toBeTruthy(); expect(timers).toHaveLength(0);
  });
});

import React, { act } from 'react';
import { createRequire } from 'node:module';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { observable } from '@trpc/server/observable';
import { TRPCClientError } from '@trpc/client';
import { trpc } from '../client/src/lib/trpc';
import { AdminContentWorkIndex } from '../client/src/components/admin/AdminContentWorkIndex';
import { adminNavigationMatches, groupAdminNavigation } from '../client/src/lib/adminNavigationV22';
const { JSDOM } = createRequire(import.meta.url)('/home/ubuntu/reports/admin-login-fix-20261128-2206/tools/warehouse-auth/node_modules/jsdom');
let dom: any, host: HTMLDivElement, root: any, createRoot: any, client: QueryClient;
let permissions: string[], reads: string[], failed: boolean;
const saved = new Map<string, PropertyDescriptor | undefined>();
beforeAll(async () => {
  dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost:4351/admin/settings#features', pretendToBeVisual: true });
  for (const key of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'Event', 'MutationObserver', 'getComputedStyle', 'IS_REACT_ACT_ENVIRONMENT']) {
    saved.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value: key === 'IS_REACT_ACT_ENVIRONMENT' ? true : dom.window[key] });
  }
  ({ createRoot } = await import('react-dom/client'));
});
beforeEach(() => {
  permissions = ['settings']; reads = []; failed = false;
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); client.clear(); });
afterAll(() => { dom.window.close(); for (const [key, value] of saved) { if (value) Object.defineProperty(globalThis, key, value); else delete (globalThis as any)[key]; } });
async function render(role?: string) {
  const rpc = trpc.createClient({ links: [() => ({ op }) => observable(observer => {
    reads.push(op.path);
    if (failed) { observer.error(TRPCClientError.from(new Error('合成權限讀取失敗'))); return; }
    observer.next({ result: { data: permissions } }); observer.complete();
  })] });
  await act(async () => root.render(<trpc.Provider client={rpc} queryClient={client}><QueryClientProvider client={client}><AdminContentWorkIndex role={role} /></QueryClientProvider></trpc.Provider>));
  await act(async () => new Promise(resolve => setTimeout(resolve, 60)));
}
function links() { return [...host.querySelectorAll('a')].map(link => link.getAttribute('href')); }
describe('real policy source index render and query transport', () => {
  it('confirmed full admin gets original policy pages in existing source index', async () => {
    await render('admin');
    expect(links()).toContain('/admin/piggy-coins'); expect(links()).toContain('/admin/member-levels');
    expect(links().filter(href => href === '/admin/piggy-coins')).toHaveLength(1);
    expect(host.textContent).toContain('新會員免費券'); expect(host.textContent).toContain('推廣大使');
    expect(host.textContent).toContain('例外退費');
    expect(reads).toEqual(['adminRoles.myPermissions']);
  });
  it.each(['user', undefined])('role %s cannot receive policy links from settings permission', async role => {
    await render(role); expect(links()).not.toContain('/admin/piggy-coins'); expect(links()).not.toContain('/admin/member-levels');
    expect(links()).toContain('/admin/settings#features');
  });
  it('delegated super_admin remains excluded by original full-admin page guard', async () => {
    permissions = ['super_admin']; await render('user'); expect(links()).not.toContain('/admin/piggy-coins');
  });
  it('permission read failure renders no index and does not query or mutate policies', async () => {
    failed = true; await render('admin'); expect(host.querySelector('details')).toBeNull(); expect(links()).toEqual([]);
    expect(reads.every(path => path === 'adminRoles.myPermissions')).toBe(true);
  });
  it('empty confirmed permissions renders no work index', async () => {
    permissions = []; await render('admin'); expect(host.innerHTML).toBe(''); expect(reads).toEqual(['adminRoles.myPermissions']);
  });
  it('real search and group output render links only for supplied authorized entries', async () => {
    const granted = [{ path: '/admin/piggy-coins', label: '小豬幣活動與推廣' }];
    const groups = groupAdminNavigation(granted.filter(item => adminNavigationMatches(item, '新客券')));
    await act(async () => root.render(<nav>{groups.flatMap(group => group.items).map(item => <a key={item.path} href={item.path}>{item.label}</a>)}</nav>));
    expect(links()).toEqual(['/admin/piggy-coins']);
  });
});

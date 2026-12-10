import React, { act } from 'react';
import type { Root } from 'react-dom/client';
import { createRequire } from 'node:module';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// Resolve only preinstalled isolated DOM tools. Import the actual module (including
// module-level helpers); no AST extraction, dependency installation, API or provider.
const { JSDOM } = createRequire(import.meta.url)('/home/ubuntu/reports/pkg-fix-20261130/tools/warehouse-ui/node_modules/jsdom');
const h = vi.hoisted(() => ({ records: { create: [] as any[], update: [] as any[], delete: [] as any[] }, utils: null as any, rows: [] as any[], summary: null as any, refetchBoxes: vi.fn(), refetchSummary: vi.fn() }));
vi.mock('../client/src/lib/trpc', () => {
  const mutation = (kind: keyof typeof h.records) => ({ useMutation: () => ({ isPending: false, mutateAsync: async (input: any) => { h.records[kind].push(input); return { success: true, id: 50 }; } }) });
  return { trpc: {
    useUtils: () => h.utils,
    auth: { me: { useQuery: () => ({ data: { id: 11, role: 'admin' } }) } },
    packageBoxes: {
      list: { useQuery: () => ({ data: h.rows, isLoading: false, isFetching: false, refetch: h.refetchBoxes }) },
      summary: { useQuery: () => ({ data: h.summary, isFetching: false, refetch: h.refetchSummary }) },
      create: mutation('create'), update: mutation('update'), delete: mutation('delete'),
    },
    calculator: { config: { useQuery: () => ({ data: { rates: { categories: { general: { name: '一般傢俱' }, special_a: { name: '特殊傢俱A' } } } } }) } },
  } };
});
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('../client/src/components/AdminDashboardLayout', () => ({ default: ({ children }: any) => <>{children}</> }));
vi.mock('../client/src/components/WarehouseExceptionPanel', () => ({ WarehouseExceptionPanel: () => null }));
vi.mock('../client/src/pages/admin/v402WA/ActiveClaimEditPanel', () => ({ ActiveClaimEditPanel: () => null }));
vi.mock('../client/src/pages/admin/v402WA/ClaimActionPanel', () => ({ ClaimActionPanel: () => null }));
vi.mock('../client/src/components/ImageUpload', () => ({ ImageUpload: () => <div data-testid="offline-upload-seam" /> }));
import { resetWebSession } from '../client/src/lib/v402W0/session';
let dom: any, root: Root, host: HTMLDivElement, Component: any;
let createRoot: typeof import('react-dom/client').createRoot;
const records = h.records;
const rows = [{ id: 11, packageId: 1491, boxNumber: 1, length: 10, width: 20, height: 30, weight: 5, cbm: 0.006, type: 'pending_review', remark: null }];
const preserve = new Map<string, PropertyDescriptor | undefined>();
async function drain() { await act(async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); }); }
async function render() { await act(async () => { root.render(<Component packageId={1491} billingCategory={undefined} status="PENDING_REVIEW" claimReviewStatus="pending_review" onUpdate={() => undefined} />); }); await drain(); }
async function click(text: string) { const button = Array.from(host.querySelectorAll('button')).find(b => b.textContent?.trim() === text); expect(button, `button ${text}`).toBeTruthy(); await act(async () => button!.click()); await drain(); }
async function fill(placeholder: string, value: string) {
  const input = host.querySelector<HTMLInputElement>(`input[placeholder="${placeholder}"]`); expect(input).toBeTruthy();
  await act(async () => { Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value')!.set!.call(input, value); input!.dispatchEvent(new dom.window.Event('input', { bubbles: true })); }); await drain();
}
beforeAll(async () => {
  dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/', pretendToBeVisual: true });
  for (const key of ['window', 'document', 'navigator', 'DocumentFragment', 'HTMLElement', 'HTMLInputElement', 'HTMLButtonElement', 'HTMLSelectElement', 'HTMLTextAreaElement', 'Element', 'Node', 'NodeFilter', 'Event', 'MouseEvent', 'CustomEvent', 'MutationObserver', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'sessionStorage', 'IS_REACT_ACT_ENVIRONMENT']) {
    preserve.set(key, Object.getOwnPropertyDescriptor(globalThis, key)); Object.defineProperty(globalThis, key, { configurable: true, writable: true, value: key === 'IS_REACT_ACT_ENVIRONMENT' ? true : dom.window[key] });
  }
  dom.window.HTMLElement.prototype.hasPointerCapture = () => false;
  dom.window.HTMLElement.prototype.setPointerCapture = () => undefined;
  dom.window.HTMLElement.prototype.releasePointerCapture = () => undefined;
  dom.window.HTMLElement.prototype.scrollIntoView = () => undefined;
  preserve.set('ResizeObserver', Object.getOwnPropertyDescriptor(globalThis, 'ResizeObserver')); Object.defineProperty(globalThis, 'ResizeObserver', { configurable: true, value: class { observe() {} unobserve() {} disconnect() {} } });
  ({ createRoot } = await import('react-dom/client'));
  ({ BoxManagement: Component } = await import('../client/src/pages/admin/AdminPackages'));
});
beforeEach(async () => {
  for (const key of Object.keys(records) as (keyof typeof records)[]) records[key] = [];
  h.rows = rows.map(row => ({ ...row })); h.summary = { totalBoxes: 1, totalWeight: 5, totalCbm: 0.006, claimInfoRevision: 7, packageStatus: 'PENDING_REVIEW', claimReviewStatus: 'pending_review', billingCategory: 'general', canEditBillingCategory: false };
  h.refetchBoxes.mockReset().mockImplementation(async () => ({ data: h.rows })); h.refetchSummary.mockReset().mockImplementation(async () => ({ data: h.summary }));
  h.utils = { packageBoxes: { list: { invalidate: vi.fn() }, summary: { invalidate: vi.fn() } }, admin: { packages: { getById: { invalidate: vi.fn() }, claimQueue: { invalidate: vi.fn() } } } };
  await resetWebSession(11);
  expect(globalThis.DocumentFragment).toBe(dom.window.DocumentFragment);
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  vi.stubGlobal('confirm', vi.fn(() => true)); vi.stubGlobal('fetch', vi.fn(() => { throw Error('REAL_PROVIDER_FORBIDDEN'); }));
  await render();
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); await drain(); vi.unstubAllGlobals(); });
afterAll(() => {
  dom.window.close();
  for (const [key, desc] of Array.from(preserve)) { if (desc) Object.defineProperty(globalThis, key, desc); else delete (globalThis as any)[key]; }
});
describe('pkg-box-1130 exact BoxManagement production component / real React DOM / offline RPC seams', () => {
  it('opens pending measurement form and submits no receive/review/fee/owner fields', async () => {
    await click('新增分箱'); expect(host.textContent).toContain('批量新增相同尺寸分箱');
    await fill('長', '12'); await fill('寬', '20'); await fill('高', '30'); await fill('重量', '8'); await click('新增');
    expect(records.create).toHaveLength(1); expect(records.create[0]).toMatchObject({ packageId: 1491, length: 12, width: 20, height: 30, weight: 8 });
    expect(Object.keys(records.create[0]).some(k => ['status', 'billingCategory', 'userId', 'shipmentId', 'claimReviewStatus', 'claimReviewedBy', 'totalCalculatedFee'].includes(k))).toBe(false);
    expect(records.create[0].warehouseImages).toBeUndefined();
    expect(records.create[0]).not.toHaveProperty('type');
    expect(records.create[0].boxNumber).toBeUndefined();
    expect(records.create[0]).toMatchObject({ quantity: 1, expectedRevision: 7 });
    expect(h.refetchBoxes).toHaveBeenCalledOnce(); expect(h.refetchSummary).toHaveBeenCalledOnce();
  });
  it('clearing all measurements sends explicit nulls, not ignored undefined', async () => {
    const editButton = host.querySelector<HTMLButtonElement>('[aria-label="編輯分箱 #1"]')!; await act(async () => editButton.click());
    for (const placeholder of ['長','寬','高','重量']) await fill(placeholder, '');
    await click('儲存');
    expect(records.update[0]).toMatchObject({length:null,width:null,height:null,weight:null});
  });
  it('inline editing retains box/package identity and cancel performs no mutation', async () => {
    const editButton = host.querySelector<HTMLButtonElement>('[aria-label="編輯分箱 #1"]')!; await act(async () => editButton.click());
    expect(host.textContent).toContain('編輯分箱 #1'); await fill('重量', '9'); await click('儲存');
    expect(records.update).toHaveLength(1); expect(records.update[0]).toMatchObject({ id: 11, packageId: 1491, weight: 9, expectedRevision: 7 });
    await click('新增分箱'); await click('取消'); expect(records.create).toEqual([]);
  });
});

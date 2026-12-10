import React, { act } from 'react';
import type { Root } from 'react-dom/client';
import { createRequire } from 'node:module';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// Actual production BoxManagement + ReactDOM + Radix Select. Only RPC, unrelated
// page panels and upload have offline seams; no AST-derived UI, DB or provider.
const { JSDOM } = createRequire(import.meta.url)('/home/ubuntu/reports/pkg-fix-20261130/tools/warehouse-ui/node_modules/jsdom');
const h = vi.hoisted(() => ({
  auth: { id: 11, role: 'admin' } as any,
  boxes: [] as any[], summary: null as any, config: null as any,
  boxesFetching: false, summaryFetching: false, configFetching: false,
  boxesError: null as any, summaryError: null as any, configError: false,
  utils: null as any, create: vi.fn(), update: vi.fn(), delete: vi.fn(),
  packageUpdate: vi.fn(),
  boxesRefetch: vi.fn(), summaryRefetch: vi.fn(), configRefetch: vi.fn(),
  invalid: vi.fn(), events: [] as string[], toast: { success: vi.fn(), error: vi.fn() },
}));
vi.mock('../client/src/lib/trpc', () => {
  const mutation = (fn: any) => ({ useMutation: () => ({ isPending: false, mutateAsync: fn }) });
  return { trpc: {
    useUtils: () => h.utils,
    auth: { me: { useQuery: () => ({ data: h.auth }) } },
    calculator: { config: { useQuery: () => ({ data: h.config, isFetching: h.configFetching, isError: h.configError, refetch: h.configRefetch }) } },
    packageBoxes: {
      list: { useQuery: () => ({ data: h.boxes, isLoading: false, isFetching: h.boxesFetching, error: h.boxesError, refetch: h.boxesRefetch }) },
      summary: { useQuery: () => ({ data: h.summary, isFetching: h.summaryFetching, error: h.summaryError, refetch: h.summaryRefetch }) },
      create: mutation(h.create), update: mutation(h.update), delete: mutation(h.delete),
    },
  } };
});
vi.mock('sonner', () => ({ toast: h.toast }));
vi.mock('../client/src/components/AdminDashboardLayout', () => ({ default: ({ children }: any) => <>{children}</> }));
vi.mock('../client/src/components/WarehouseExceptionPanel', () => ({ WarehouseExceptionPanel: () => null }));
vi.mock('../client/src/pages/admin/v402WA/ActiveClaimEditPanel', () => ({ ActiveClaimEditPanel: () => null }));
vi.mock('../client/src/pages/admin/v402WA/ClaimActionPanel', () => ({ ClaimActionPanel: () => null }));
vi.mock('../client/src/components/ImageUpload', () => ({ ImageUpload: () => <div data-testid="offline-upload-seam" /> }));
import { resetWebSession } from '../client/src/lib/v402W0/session';

let dom: any, root: Root, host: HTMLDivElement, BoxManagement: any;
let createRoot: typeof import('react-dom/client').createRoot;
let props: any;
const saved = new Map<string, PropertyDescriptor | undefined>();
const config = () => ({ rates: { categories: {
  general: { name: '一般傢俱' }, special_a: { name: '特殊傢俱A' },
  pending_review: { name: '不可冒充正式類別' }, blank: { name: '  ' }, invalid: { name: null },
} } });
function resetBoxes(count = 1, type = 'pending_review') {
  h.boxes = Array.from({ length: count }, (_, i) => ({ id: i + 11, packageId: 1491, boxNumber: i + 1, length: 10, width: 20, height: 30, weight: 5, cbm: 0.006, type, remark: null }));
  h.summary = { totalBoxes: count, totalWeight: count * 5, totalCbm: count * 0.006, claimInfoRevision: 7,
    packageStatus: 'PENDING_REVIEW', claimReviewStatus: 'pending_review', billingCategory: 'general', canEditBillingCategory: true };
}
function deferred() {
  let resolve!: (value: any) => void, reject!: (value: any) => void;
  const promise = new Promise<any>((r, j) => { resolve = r; reject = j; });
  return { promise, resolve, reject };
}
async function drain() { await act(async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); }); }
async function render(overrides: any = {}) {
  props = { ...props, ...overrides };
  await act(async () => root.render(<BoxManagement {...props} />)); await drain();
}
function button(text: string) {
  const b = Array.from(host.querySelectorAll('button')).find(el => el.textContent?.trim() === text);
  expect(b, `Missing button ${text}; DOM: ${host.textContent}`).toBeTruthy(); return b as HTMLButtonElement;
}
async function click(text: string) { await act(async () => button(text).click()); await drain(); }
async function fill(selector: string, value: string) {
  const input = host.querySelector<HTMLInputElement>(selector); expect(input, `Missing ${selector}`).toBeTruthy();
  await act(async () => {
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input!.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  }); await drain();
}
async function measurements(quantity = '4') {
  for (const [label, value] of [['長', '75'], ['寬', '7'], ['高', '125'], ['重量', '32']]) await fill(`input[placeholder="${label}"]`, value);
  if (host.querySelector('[aria-label="相同尺寸新增箱數"]')) await fill('[aria-label="相同尺寸新增箱數"]', quantity);
}
function selectTrigger(selector = '[data-slot="select-trigger"]') {
  const trigger = host.querySelector<HTMLButtonElement>(selector);
  expect(trigger, 'Actual Radix SelectTrigger must render').toBeTruthy(); return trigger!;
}
async function openSelect(selector?: string) {
  const trigger = selectTrigger(selector); expect(trigger.disabled).toBe(false);
  // Real keyboard DOM event opens the Radix portal. No Select mock and no
  // onValueChange invocation or hidden native-select value injection.
  await act(async () => {
    trigger.focus(); trigger.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
  }); await drain();
  expect(document.querySelector('[role="listbox"]'), 'Actual Radix portal/listbox').toBeTruthy();
}
async function choose(label = '特殊傢俱A', selector?: string) {
  await openSelect(selector);
  const option = Array.from(document.querySelectorAll<HTMLElement>('[role="option"]')).find(el => el.textContent?.trim() === label);
  expect(option, `Actual option ${label}`).toBeTruthy(); expect(option!.getAttribute('aria-disabled')).not.toBe('true');
  await act(async () => option!.click()); await drain();
  expect(document.querySelector('[role="listbox"]')).toBeNull(); expect(selectTrigger(selector).textContent).toContain(label);
}
async function openAdd(overrides: any = {}) { await render(overrides); await click('新增分箱'); }
async function openEdit(boxNumber = 1) {
  const edit = host.querySelector<HTMLButtonElement>(`[aria-label="編輯分箱 #${boxNumber}"]`); expect(edit).toBeTruthy();
  await act(async () => edit!.click()); await drain(); expect(host.textContent).toContain(`編輯分箱 #${boxNumber}`);
}
function assertSafePayload(payload: any) {
  for (const key of ['status', 'packageStatus', 'claimReviewStatus', 'claimReviewedBy', 'claimReviewedAt',
    'billingCategory', 'totalCalculatedFee', 'calculatedFee', 'shippingFee', 'fee', 'paymentStatus',
    'userId', 'ownerId', 'shipmentId', 'receivedAt', 'warehouseId', 'productImages']) expect(payload).not.toHaveProperty(key);
}

beforeAll(async () => {
  dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/', pretendToBeVisual: true });
  for (const key of ['window', 'document', 'navigator', 'DocumentFragment', 'HTMLElement', 'HTMLInputElement',
    'HTMLButtonElement', 'HTMLSelectElement', 'HTMLTextAreaElement', 'Element', 'Node', 'NodeFilter', 'Event',
    'MouseEvent', 'KeyboardEvent', 'CustomEvent', 'MutationObserver', 'getComputedStyle', 'requestAnimationFrame',
    'cancelAnimationFrame', 'sessionStorage', 'IS_REACT_ACT_ENVIRONMENT']) {
    saved.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value: key === 'IS_REACT_ACT_ENVIRONMENT' ? true : dom.window[key] });
  }
  dom.window.HTMLElement.prototype.hasPointerCapture = () => false;
  dom.window.HTMLElement.prototype.setPointerCapture = () => undefined;
  dom.window.HTMLElement.prototype.releasePointerCapture = () => undefined;
  dom.window.HTMLElement.prototype.scrollIntoView = () => undefined;
  saved.set('ResizeObserver', Object.getOwnPropertyDescriptor(globalThis, 'ResizeObserver'));
  Object.defineProperty(globalThis, 'ResizeObserver', { configurable: true, value: class { observe() {} unobserve() {} disconnect() {} } });
  ({ createRoot } = await import('react-dom/client'));
  ({ BoxManagement } = await import('../client/src/pages/admin/AdminPackages'));
});
beforeEach(async () => {
  for (const mock of [h.create, h.update, h.delete, h.packageUpdate, h.boxesRefetch, h.summaryRefetch, h.configRefetch, h.invalid, h.toast.success, h.toast.error]) mock.mockReset();
  h.events = []; h.auth = { id: 11, role: 'admin' }; h.config = config();
  h.boxesFetching = h.summaryFetching = h.configFetching = h.configError = false;
  h.boxesError = h.summaryError = null; resetBoxes(); await resetWebSession(11);
  h.create.mockImplementation(async () => { h.events.push('create'); return { id: 50, ids: [50, 51, 52, 53], count: 4, claimInfoRevision: 8 }; });
  h.update.mockImplementation(async () => { h.events.push('update'); return { success: true }; });
  h.delete.mockImplementation(async () => { h.events.push('delete'); return { success: true }; });
  h.packageUpdate.mockImplementation(async () => { h.events.push('package-update'); return { success: true }; });
  h.invalid.mockImplementation(async () => { h.events.push('invalidate'); });
  h.boxesRefetch.mockImplementation(async () => { h.events.push('boxes-refetch'); return { data: h.boxes }; });
  h.summaryRefetch.mockImplementation(async () => { h.events.push('summary-refetch'); return { data: h.summary }; });
  h.configRefetch.mockImplementation(async () => ({ data: h.config }));
  h.utils = { client: { admin: { packages: { update: { mutate: h.packageUpdate } } } },
    packageBoxes: { list: { invalidate: h.invalid }, summary: { invalidate: h.invalid } },
    admin: { packages: { getById: { invalidate: h.invalid }, claimQueue: { invalidate: h.invalid } } } };
  props = { packageId: 1491, billingCategory: 'general', status: 'PENDING_REVIEW', claimReviewStatus: 'pending_review', onUpdate: vi.fn(), onBusyChange: vi.fn() };
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  vi.stubGlobal('confirm', vi.fn(() => true));
  vi.stubGlobal('fetch', vi.fn(() => { throw Error('REAL_PROVIDER_FORBIDDEN'); }));
});
afterEach(async () => {
  await act(async () => root.unmount()); host.remove(); await drain();
  expect(globalThis.fetch).not.toHaveBeenCalled(); vi.unstubAllGlobals();
});
afterAll(() => {
  dom.window.close();
  for (const [key, descriptor] of Array.from(saved)) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete (globalThis as any)[key];
  }
});

describe('1210 BoxManagement production ReactDOM / real Radix category authority', () => {
  const states = [
    { label: 'PENDING_INFO/general', status: 'PENDING_INFO', review: 'pending_info', category: 'general' },
    { label: 'PENDING_REVIEW/general', status: 'PENDING_REVIEW', review: 'pending_review', category: 'general' },
    { label: 'RECEIVED with legacy pending_review box', status: 'RECEIVED', review: null, category: 'general' },
    { label: 'RECEIVED with null package category', status: 'RECEIVED', review: null, category: null },
  ];
  it.each(states)('$label: boolean authority permits actual special_a selection, 4 boxes 75×7×125 and each32kg/CAS7', async state => {
    Object.assign(h.summary, { packageStatus: state.status, claimReviewStatus: state.review, billingCategory: state.category });
    await openAdd({ status: state.status, claimReviewStatus: state.review, billingCategory: state.category ?? undefined });
    expect(selectTrigger().disabled).toBe(false); await choose(); await measurements();
    expect(host.textContent).toContain('一次送出新增 4 箱'); expect(host.textContent).toContain('不是總重量');
    await click('新增'); expect(h.create).toHaveBeenCalledOnce();
    expect(h.create.mock.calls[0][0]).toMatchObject({ packageId: 1491, quantity: 4, expectedRevision: 7, length: 75, width: 7, height: 125, weight: 32, type: 'special_a' });
    expect(h.create.mock.calls[0][0]).not.toHaveProperty('boxNumber'); assertSafePayload(h.create.mock.calls[0][0]);
    expect(h.boxesRefetch).toHaveBeenCalledOnce(); expect(h.summaryRefetch).toHaveBeenCalledOnce(); expect(props.onUpdate).toHaveBeenCalledOnce();
  });
  it.each(states)('$label: existing old pending box can change to special_a without receiving/reviewing/repricing package', async state => {
    Object.assign(h.summary, { packageStatus: state.status, claimReviewStatus: state.review, billingCategory: state.category });
    await render({ status: state.status, claimReviewStatus: state.review }); await openEdit(); await choose(); await measurements(); await click('儲存');
    expect(h.update).toHaveBeenCalledOnce(); expect(h.update.mock.calls[0][0]).toMatchObject({ id: 11, packageId: 1491, expectedRevision: 7, length: 75, width: 7, height: 125, weight: 32, type: 'special_a' });
    assertSafePayload(h.update.mock.calls[0][0]); expect(h.boxesRefetch).toHaveBeenCalledOnce(); expect(h.summaryRefetch).toHaveBeenCalledOnce();
  });
  it.each(['pending_review', null])('unselected unresolved package category=%s stays pending, never falls back to general', async category => {
    h.summary.billingCategory = category; await openAdd(); await measurements();
    expect(selectTrigger().textContent).toContain('待審核／未核價'); await click('新增');
    expect(h.create).toHaveBeenCalledOnce(); expect(h.create.mock.calls[0][0].type).toBe('pending_review'); assertSafePayload(h.create.mock.calls[0][0]);
  });
  it('explicitly selecting pending after special_a preserves pending and does not take package general', async () => {
    await openAdd(); await choose(); await choose('待審核／未核價'); await measurements(); await click('新增');
    expect(h.create.mock.calls[0][0].type).toBe('pending_review');
  });
  it.each([false, undefined, null, 'true', 1])('non-boolean authority=%s locks Select for scan-only account and omits create/update type', async authority => {
    h.auth = { id: 11, role: 'staff', permissions: ['packages.scan'] }; h.summary.canEditBillingCategory = authority;
    await openAdd(); expect(selectTrigger().disabled).toBe(true); await measurements(); await click('新增');
    expect(h.create).toHaveBeenCalledOnce(); expect(h.create.mock.calls[0][0]).not.toHaveProperty('type'); assertSafePayload(h.create.mock.calls[0][0]);
    await openEdit(); expect(selectTrigger().disabled).toBe(true); await fill('input[placeholder="重量"]', '32'); await click('儲存');
    expect(h.update).toHaveBeenCalledOnce(); expect(h.update.mock.calls[0][0]).not.toHaveProperty('type'); assertSafePayload(h.update.mock.calls[0][0]);
  });
  it('server boolean authority, not role text, governs category editing', async () => {
    h.auth = { id: 11, role: 'staff', permissions: ['packages.manage'] }; h.summary.canEditBillingCategory = true;
    await openAdd(); await choose(); await measurements(); await click('新增'); expect(h.create.mock.calls[0][0].type).toBe('special_a');
  });
  it.each(['failed', 'refetching', 'empty', 'missing'])('category config %s cannot invent fallback choices or save a new category', async mode => {
    if (mode === 'failed') h.configError = true;
    if (mode === 'refetching') h.configFetching = true;
    if (mode === 'empty') h.config = { rates: { categories: {} } };
    if (mode === 'missing') h.config = undefined;
    await openAdd(); await measurements(); expect(selectTrigger().disabled).toBe(true); expect(button('新增').disabled).toBe(true);
    expect(host.textContent).toContain('費率設定尚未確認'); await click('新增'); expect(h.create).not.toHaveBeenCalled();
    if (mode === 'refetching') expect(button('重新讀取計價類別').disabled).toBe(true);
    else { await click('重新讀取計價類別'); expect(h.configRefetch).toHaveBeenCalledOnce(); }
  });
  it.each(['failed', 'refetching', 'empty'])('config becomes %s after selection: previously valid selection cannot be saved', async mode => {
    await openAdd(); await choose(); await measurements();
    if (mode === 'failed') h.configError = true;
    if (mode === 'refetching') h.configFetching = true;
    if (mode === 'empty') h.config = { rates: { categories: {} } };
    await render(); expect(selectTrigger().disabled).toBe(true); expect(button('新增').disabled).toBe(true);
    await click('新增'); expect(h.create).not.toHaveBeenCalled();
  });
  it('failed config recovery requires actual fresh config; blank/invalid/pending map entries are not official choices', async () => {
    h.configError = true; await openAdd(); await measurements(); expect(button('新增').disabled).toBe(true);
    h.configError = false; h.config = config(); await render(); await openSelect();
    const labels = Array.from(document.querySelectorAll('[role="option"]')).map(el => el.textContent?.trim());
    expect(labels).toEqual(['待審核／未核價', '一般傢俱', '特殊傢俱A']);
    const option = Array.from(document.querySelectorAll<HTMLElement>('[role="option"]')).find(el => el.textContent?.trim() === '特殊傢俱A')!;
    await act(async () => option.click()); await drain(); await click('新增'); expect(h.create.mock.calls[0][0].type).toBe('special_a');
  });
  it.each(['PENDING_INFO', 'PENDING_REVIEW', 'RECEIVED'])('old special_a badge survives package status=%s and pending category', async status => {
    resetBoxes(1, 'special_a'); Object.assign(h.summary, { packageStatus: status, billingCategory: 'pending_review' }); await render();
    const badges = Array.from(host.querySelectorAll('[data-slot="badge"]')).map(el => el.textContent?.trim());
    expect(badges).toContain('特殊傢俱A'); expect(badges).not.toContain('待審核／未核價');
  });
  it('unchanged legacy unknown box type is not resent when clearing measurements', async () => {
    resetBoxes(1, 'retired_category'); await render(); expect(host.textContent).toContain('原類別（請確認費率設定）'); await openEdit();
    for (const label of ['長', '寬', '高', '重量']) await fill(`input[placeholder="${label}"]`, '');
    await click('儲存'); expect(h.update).toHaveBeenCalledOnce();
    expect(h.update.mock.calls[0][0]).toMatchObject({ id: 11, packageId: 1491, expectedRevision: 7, length: null, width: null, height: null, weight: null });
    expect(h.update.mock.calls[0][0]).not.toHaveProperty('type'); assertSafePayload(h.update.mock.calls[0][0]);
  });
});

describe('1210 category fix retains BoxManagement fresh reads / unknown / mutex / session / 200-box limit', () => {
  it('successful category edit waits for fresh list AND summary before publishing, and next write uses CAS8', async () => {
    const boxes = deferred(), summary = deferred(); h.boxesRefetch.mockReturnValueOnce(boxes.promise); h.summaryRefetch.mockReturnValueOnce(summary.promise);
    await render(); await openEdit(); await choose(); await click('儲存');
    expect(h.update).toHaveBeenCalledOnce(); expect(h.invalid).toHaveBeenCalledTimes(4);
    expect(h.events.indexOf('update')).toBeLessThan(h.events.indexOf('invalidate'));
    expect(props.onUpdate).not.toHaveBeenCalled(); expect(h.toast.success).not.toHaveBeenCalled();
    h.boxes = h.boxes.map(box => ({ ...box, type: 'special_a' })); boxes.resolve({ data: h.boxes }); await drain();
    expect(props.onUpdate).not.toHaveBeenCalled(); expect(h.toast.success).not.toHaveBeenCalled();
    h.summary = { ...h.summary, claimInfoRevision: 8 }; summary.resolve({ data: h.summary }); await drain();
    expect(props.onUpdate).toHaveBeenCalledOnce(); expect(h.toast.success).toHaveBeenCalledOnce();
    expect(host.textContent).toContain('特殊傢俱A'); await openEdit(); await fill('input[placeholder="重量"]', '32'); await click('儲存');
    expect(h.update).toHaveBeenCalledTimes(2); expect(h.update.mock.calls[1][0]).toMatchObject({ expectedRevision: 8, weight: 32 });
    expect(h.update.mock.calls[1][0]).not.toHaveProperty('type');
  });
  it('save followed by failed fresh summary read is read-only and never claims success or repeats write', async () => {
    h.summaryRefetch.mockResolvedValueOnce({ error: new Error('synthetic offline read') }); await openAdd(); await choose(); await measurements(); await click('新增');
    expect(h.create).toHaveBeenCalledOnce(); expect(host.textContent).toContain('操作已保存'); expect(props.onUpdate).not.toHaveBeenCalled(); expect(h.toast.success).not.toHaveBeenCalled();
    await click('唯讀重新讀取分箱'); expect(h.create).toHaveBeenCalledOnce(); expect(button('新增分箱').disabled).toBe(true);
  });
  it.each(['UNKNOWN', 'CONFLICT', 'bad-success'])('%s locks all writes; fresh read-only reread and reopening do not resend', async mode => {
    if (mode === 'bad-success') h.create.mockResolvedValueOnce({});
    else h.create.mockRejectedValueOnce(mode === 'CONFLICT' ? { data: { code: 'CONFLICT' } } : new Error('synthetic timeout'));
    await openAdd(); await choose(); await measurements(); await click('新增');
    expect(button('新增').disabled).toBe(true); expect(host.textContent).toContain(mode === 'CONFLICT' ? '表單已鎖定' : '結果尚未確認');
    await click('唯讀重新讀取分箱'); await click('新增'); expect(h.create).toHaveBeenCalledOnce(); expect(h.update).not.toHaveBeenCalled(); expect(h.delete).not.toHaveBeenCalled();
    await click('取消'); expect(button('新增分箱').disabled).toBe(true); expect(h.toast.success).not.toHaveBeenCalled();
  });
  it('two immediate create clicks and edit/delete share one flight and selected type stays special_a', async () => {
    const flight = deferred(); h.create.mockReturnValueOnce(flight.promise); await openAdd(); await choose(); await measurements();
    await act(async () => { button('新增').click(); button('新增').click(); host.querySelector<HTMLButtonElement>('[aria-label="編輯分箱 #1"]')!.click(); host.querySelector<HTMLButtonElement>('[aria-label="刪除分箱 #1"]')!.click(); }); await drain();
    expect(h.create).toHaveBeenCalledOnce(); expect(h.create.mock.calls[0][0]).toMatchObject({ type: 'special_a', quantity: 4, expectedRevision: 7, weight: 32 });
    expect(h.update).not.toHaveBeenCalled(); expect(h.delete).not.toHaveBeenCalled(); expect(button('取消').disabled).toBe(true); expect(selectTrigger().disabled).toBe(true);
    flight.resolve({ id: 50 }); await drain(); expect(h.boxesRefetch).toHaveBeenCalledOnce(); expect(h.summaryRefetch).toHaveBeenCalledOnce();
  });
  it('two immediate edit saves and delete share the same flight', async () => {
    resetBoxes(2); const flight = deferred(); h.update.mockReturnValueOnce(flight.promise); await render(); await openEdit(); await choose();
    await act(async () => { button('儲存').click(); button('儲存').click(); host.querySelector<HTMLButtonElement>('[aria-label="刪除分箱 #2"]')!.click(); }); await drain();
    expect(h.update).toHaveBeenCalledOnce(); expect(h.update.mock.calls[0][0].type).toBe('special_a'); expect(h.delete).not.toHaveBeenCalled();
    flight.resolve({ success: true }); await drain(); expect(props.onUpdate).toHaveBeenCalledOnce();
  });
  it.each(['package', 'account'])('late category mutation after %s switch cannot invalidate, refetch or publish into current subject', async target => {
    const flight = deferred(); h.create.mockReturnValueOnce(flight.promise); await openAdd(); await choose(); await measurements(); await click('新增');
    if (target === 'package') await render({ packageId: 1492 });
    else await act(async () => { await resetWebSession(99); });
    flight.resolve({ id: 50 }); await drain(); expect(h.create).toHaveBeenCalledOnce();
    expect(h.invalid).not.toHaveBeenCalled(); expect(h.boxesRefetch).not.toHaveBeenCalled(); expect(h.summaryRefetch).not.toHaveBeenCalled();
    expect(props.onUpdate).not.toHaveBeenCalled(); expect(h.toast.success).not.toHaveBeenCalled();
  });
  it('late fresh refetch after package switch does not publish old success; shared flight releases before new edit', async () => {
    const late = deferred(); h.summaryRefetch.mockReturnValueOnce(late.promise); await openAdd(); await choose(); await measurements(); await click('新增');
    await render({ packageId: 1492 }); await click('新增分箱');
    expect(host.querySelector('input[placeholder="重量"]')).toBeNull();
    late.resolve({ data: { ...h.summary, claimInfoRevision: 8 } }); await drain();
    expect(props.onUpdate).not.toHaveBeenCalled(); expect(h.toast.success).not.toHaveBeenCalled();
    await click('新增分箱'); await fill('input[placeholder="重量"]', '17');
    expect(host.querySelector<HTMLInputElement>('input[placeholder="重量"]')!.value).toBe('17');
  });
  it.each(['missing-revision', 'list-fetching', 'summary-fetching', 'list-error', 'summary-error', 'count-mismatch'])('unconfirmed %s locks mutations without guessing data', async mode => {
    if (mode === 'missing-revision') h.summary.claimInfoRevision = undefined;
    if (mode === 'list-fetching') h.boxesFetching = true;
    if (mode === 'summary-fetching') h.summaryFetching = true;
    if (mode === 'list-error') h.boxesError = new Error('synthetic list read');
    if (mode === 'summary-error') h.summaryError = new Error('synthetic summary read');
    if (mode === 'count-mismatch') h.summary.totalBoxes = 2;
    await render(); expect(button('新增分箱').disabled).toBe(true); await click('新增分箱'); expect(h.create).not.toHaveBeenCalled();
  });
  it('196 +4 exactly reaches 200, one atomic payload keeps each32kg; fresh total200 blocks further add', async () => {
    resetBoxes(196); h.boxesRefetch.mockImplementationOnce(async () => {
      h.boxes = Array.from({ length: 200 }, (_, i) => ({ ...h.boxes[0], id: i + 11, boxNumber: i + 1 })); return { data: h.boxes };
    });
    h.summaryRefetch.mockImplementationOnce(async () => { h.summary = { ...h.summary, totalBoxes: 200, claimInfoRevision: 8 }; return { data: h.summary }; });
    await openAdd(); await choose(); await measurements(); expect(host.textContent).toContain('196 → 200'); expect(host.textContent).toContain('#197–#200');
    await click('新增'); expect(h.create).toHaveBeenCalledOnce(); expect(h.create.mock.calls[0][0]).toMatchObject({ quantity: 4, expectedRevision: 7, weight: 32, type: 'special_a' });
    expect(button('新增分箱').disabled).toBe(true); assertSafePayload(h.create.mock.calls[0][0]);
  });
  it.each(['', '0', '1.5', '5', '201'])('at196 invalid quantity=%s cannot exceed200 or be coerced', async quantity => {
    resetBoxes(196); await openAdd(); await choose(); await measurements(quantity); expect(button('新增').disabled).toBe(true);
    await click('新增'); expect(h.create).not.toHaveBeenCalled();
  });
});

describe('1210 whole-package category entry / actual Radix / offline admin update', () => {
  const selector = '[aria-label="整個包裹計價類別"]';
  async function openWholePackage() { await render(); await click('調整整個包裹計價類別'); }
  it.each(['PENDING_INFO', 'PENDING_REVIEW', 'RECEIVED'])('status=%s selects special_a and saves only id/category/CAS7, never review approval or fee', async status => {
    resetBoxes(4); Object.assign(h.summary, { packageStatus: status, billingCategory: null });
    await openWholePackage(); expect(selectTrigger(selector).disabled).toBe(false);
    expect(button('確認更新全部分箱類別').disabled).toBe(true); await choose('特殊傢俱A', selector);
    expect(host.textContent).toContain('不改貨態、審核結果或既有費用'); expect(host.textContent).toContain('目前 4 箱');
    await click('確認更新全部分箱類別'); expect(h.packageUpdate).toHaveBeenCalledOnce();
    expect(h.packageUpdate.mock.calls[0][0]).toEqual({ id: 1491, billingCategory: 'special_a', expectedRevision: 7 });
    expect(h.create).not.toHaveBeenCalled(); expect(h.update).not.toHaveBeenCalled(); expect(h.delete).not.toHaveBeenCalled();
    expect(h.boxesRefetch).toHaveBeenCalledOnce(); expect(h.summaryRefetch).toHaveBeenCalledOnce(); expect(props.onUpdate).toHaveBeenCalledOnce();
    expect(h.summary.packageStatus).toBe(status); expect(h.summary.claimReviewStatus).toBe('pending_review');
  });
  it('whole-package category waits for both fresh reads and next whole-package write usesCAS8', async () => {
    resetBoxes(4); const boxes = deferred(), summary = deferred(); h.boxesRefetch.mockReturnValueOnce(boxes.promise); h.summaryRefetch.mockReturnValueOnce(summary.promise);
    await openWholePackage(); await choose('特殊傢俱A', selector); await click('確認更新全部分箱類別');
    expect(h.packageUpdate).toHaveBeenCalledOnce(); expect(h.invalid).toHaveBeenCalledTimes(4); expect(props.onUpdate).not.toHaveBeenCalled();
    h.boxes = h.boxes.map(box => ({ ...box, type: 'special_a' })); boxes.resolve({ data: h.boxes }); await drain(); expect(props.onUpdate).not.toHaveBeenCalled();
    h.summary = { ...h.summary, billingCategory: 'special_a', claimInfoRevision: 8 }; summary.resolve({ data: h.summary }); await drain();
    expect(props.onUpdate).toHaveBeenCalledOnce(); expect(h.toast.success).toHaveBeenCalledOnce();
    await click('調整整個包裹計價類別'); expect(selectTrigger(selector).textContent).toContain('特殊傢俱A');
    await choose('一般傢俱', selector); await click('確認更新全部分箱類別');
    expect(h.packageUpdate.mock.calls[1][0]).toEqual({ id: 1491, billingCategory: 'general', expectedRevision: 8 });
  });
  it('whole-package and single-box actions share one flight; double confirm sends once', async () => {
    const flight = deferred(); h.packageUpdate.mockReturnValueOnce(flight.promise); await openWholePackage(); await choose('特殊傢俱A', selector);
    await act(async () => { button('確認更新全部分箱類別').click(); button('確認更新全部分箱類別').click(); host.querySelector<HTMLButtonElement>('[aria-label="刪除分箱 #1"]')!.click(); button('新增分箱').click(); }); await drain();
    expect(h.packageUpdate).toHaveBeenCalledOnce(); expect(h.create).not.toHaveBeenCalled(); expect(h.delete).not.toHaveBeenCalled();
    expect(selectTrigger(selector).disabled).toBe(true); expect(button('取消類別調整').disabled).toBe(true);
    flight.resolve({ success: true }); await drain(); expect(props.onUpdate).toHaveBeenCalledOnce();
  });
  it.each([false, undefined, 'true', 1])('whole-package entry absent without actual boolean authority=%s', async authority => {
    h.summary.canEditBillingCategory = authority; await render();
    expect(host.querySelector('[aria-label="包裹計價類別調整"]')).toBeNull(); expect(h.packageUpdate).not.toHaveBeenCalled();
  });
  it.each(['failed', 'refetching', 'empty'])('whole-package config=%s cannot save even after selecting special_a', async mode => {
    await openWholePackage(); await choose('特殊傢俱A', selector);
    if (mode === 'failed') h.configError = true;
    if (mode === 'refetching') h.configFetching = true;
    if (mode === 'empty') h.config = { rates: { categories: {} } };
    await render(); expect(selectTrigger(selector).disabled).toBe(true); expect(button('確認更新全部分箱類別').disabled).toBe(true);
    await click('確認更新全部分箱類別'); expect(h.packageUpdate).not.toHaveBeenCalled();
  });
  it.each(['UNKNOWN', 'CONFLICT', 'bad-success'])('whole-package %s remains read-only and never resends after readonlyrefetch', async mode => {
    if (mode === 'bad-success') h.packageUpdate.mockResolvedValueOnce({});
    else h.packageUpdate.mockRejectedValueOnce(mode === 'CONFLICT' ? { data: { code: 'CONFLICT' } } : new Error('synthetic timeout'));
    await openWholePackage(); await choose('特殊傢俱A', selector); await click('確認更新全部分箱類別');
    expect(button('確認更新全部分箱類別').disabled).toBe(true); await click('唯讀重新讀取分箱'); await click('確認更新全部分箱類別');
    expect(h.packageUpdate).toHaveBeenCalledOnce(); expect(h.create).not.toHaveBeenCalled(); expect(h.update).not.toHaveBeenCalled(); expect(h.toast.success).not.toHaveBeenCalled();
    await click('取消類別調整'); expect(button('調整整個包裹計價類別').disabled).toBe(true);
  });
  it.each(['package', 'account'])('whole-package late completion after %s switch cannot publish, invalidate or refetch', async target => {
    const flight = deferred(); h.packageUpdate.mockReturnValueOnce(flight.promise); await openWholePackage(); await choose('特殊傢俱A', selector); await click('確認更新全部分箱類別');
    if (target === 'package') await render({ packageId: 1492 }); else await act(async () => { await resetWebSession(99); });
    flight.resolve({ success: true }); await drain(); expect(h.packageUpdate).toHaveBeenCalledOnce();
    expect(h.invalid).not.toHaveBeenCalled(); expect(h.boxesRefetch).not.toHaveBeenCalled(); expect(h.summaryRefetch).not.toHaveBeenCalled();
    expect(props.onUpdate).not.toHaveBeenCalled(); expect(h.toast.success).not.toHaveBeenCalled();
  });
  it('canceling whole-package category never writes and leaves legacy box badge intact', async () => {
    resetBoxes(1, 'special_a'); await openWholePackage(); await choose('一般傢俱', selector); await click('取消類別調整');
    expect(h.packageUpdate).not.toHaveBeenCalled(); expect(host.textContent).toContain('特殊傢俱A');
  });
});

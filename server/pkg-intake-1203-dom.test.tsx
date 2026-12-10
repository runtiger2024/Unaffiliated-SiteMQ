import React, { act } from 'react';
import { createRequire } from 'node:module';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
const { JSDOM } = createRequire(import.meta.url)('/home/ubuntu/reports/pkg-fix-20261130/tools/warehouse-ui/node_modules/jsdom');
const h = vi.hoisted(() => ({ utils: null as any, auth: { id: 11, role: 'admin' } as any, boxes: [] as any[], summary: null as any,
  lookup: vi.fn(), search: vi.fn(), intake: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn(), invalid: vi.fn(), listRead: vi.fn(), boxRead: vi.fn(), summaryRead: vi.fn(), toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('../client/src/lib/trpc', () => {
  const mutation = (fn: any) => ({ useMutation: () => ({ isPending: false, mutateAsync: fn }) });
  return { trpc: { useUtils: () => h.utils,
    auth: { me: { useQuery: () => ({ data: h.auth }) } },
    warehouse: { selectableWarehouses: { useQuery: () => ({ data: [{ id: 1, name: '合成倉', code: 'SYN', address: '測試', isActive: true }], isLoading: false }) } },
    calculator: { config: { useQuery: () => ({ data: { rates: { categories: { general: { name: '一般傢俱' }, special_a: { name: '特殊傢俱' } } } } }) } },
    admin: { packages: { create: mutation(h.intake), update: mutation(vi.fn()), delete: mutation(vi.fn()), batchUpdateStatus: mutation(vi.fn()), batchDelete: mutation(vi.fn()) } },
    impersonate: { start: mutation(vi.fn()) },
    packageBoxes: { list: { useQuery: () => ({ data: h.boxes, isLoading: false, isFetching: false, refetch: h.boxRead }) }, summary: { useQuery: () => ({ data: h.summary, isFetching: false, refetch: h.summaryRead }) }, create: mutation(h.create), update: mutation(h.update), delete: mutation(h.delete) },
  } };
});
vi.mock('sonner', () => ({ toast: h.toast }));
vi.mock('../client/src/components/AdminDashboardLayout', () => ({ default: ({ children }: any) => <>{children}</> }));
vi.mock('../client/src/components/WarehouseExceptionPanel', () => ({ WarehouseExceptionPanel: () => null }));
vi.mock('../client/src/pages/admin/v402WA/ActiveClaimEditPanel', () => ({ ActiveClaimEditPanel: () => null }));
vi.mock('../client/src/pages/admin/v402WA/ClaimActionPanel', () => ({ ClaimActionPanel: () => null }));
// Only upload is offline. Real React, Radix Dialog/Select, input, photograph groups,
// warehouse picker, WA session, and the actual page/BoxManagement are imported.
vi.mock('../client/src/components/ImageUpload', () => ({ ImageUpload: ({ value, onChange }: any) => <div aria-label="合成入庫照片控制"><span>{value.length} 張入庫照片</span><button type="button" onClick={() => onChange(['https://synthetic.invalid/warehouse.jpg'])}>使用合成入庫照片</button></div> }));
let AdminPackagesContent: any, BoxManagement: any;
import { resetWebSession } from '../client/src/lib/v402W0/session';
let dom: any, root: any, host: HTMLDivElement, createRoot: any;
const saved = new Map<string, PropertyDescriptor | undefined>();
const lookupUpdatedAt = '2026-12-03T08:46:12.345Z';
const original = { id: 1509, warehouseId: 1, trackingNumber: '顺丰速运 SF5165080151171', productName: '合成原預報桌', quantity: 5, note: '原商品備註', productUrl: 'https://synthetic.invalid/product', modelNumber: 'SYN-5', spec: '原商品規格', productImages: ['https://synthetic.invalid/product.jpg'], userId: 22, userName: '合成原會員', userEmail: null, memberNo: 'RP6008767', updatedAt: new Date(lookupUpdatedAt) };
const deferred = () => { let resolve!: (value: any) => void; let reject!: (error: any) => void; const promise = new Promise<any>((r, j) => { resolve = r; reject = j; }); return { promise, resolve, reject }; };
async function drain() { await act(async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); }); }
async function render(el: React.ReactNode) { await act(async () => root.render(el)); await drain(); }
function button(text: string) { const b = Array.from(document.querySelectorAll('button')).find(b => b.textContent?.trim() === text); if (!b) throw Error(`Missing ${text}\n${document.body.textContent}`); return b as HTMLButtonElement; }
async function click(text: string) { await act(async () => button(text).click()); await drain(); }
async function fill(selector: string, value: string) { const input = document.querySelector<HTMLInputElement>(selector); if (!input) throw Error(`Missing input ${selector}`); await act(async () => { Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value')!.set!.call(input, value); input.dispatchEvent(new dom.window.Event('input', { bubbles: true })); }); await drain(); }
async function debounce() { await act(async () => { await new Promise(r => setTimeout(r, 560)); }); await drain(); }
async function openIntake() { await render(<AdminPackagesContent />); await click('新增包裹'); }
async function tracking(value = 'SF5165080151171') { await fill('[aria-label="入庫物流編號"]', value); await debounce(); }
async function openBatch(props: any = {}) { await render(<BoxManagement packageId={1510} status="PENDING_REVIEW" claimReviewStatus="pending_review" onUpdate={vi.fn()} {...props} />); await click('新增分箱'); }
async function batchWeight(value = '8') { await fill('input[placeholder="重量"]', value); }
function resetBoxes(count = 48) { h.boxes = Array.from({ length: count }, (_, i) => ({ id: i + 1, packageId: 1510, boxNumber: i + 1, length: 10, width: 20, height: 30, weight: 5, cbm: 0.006, type: 'pending_review', remark: null })); h.summary = { totalBoxes: count, totalWeight: count * 5, totalCbm: count * 0.006, claimInfoRevision: 7, packageStatus: 'PENDING_REVIEW', claimReviewStatus: 'pending_review', billingCategory: 'general', canEditBillingCategory: false }; }
beforeAll(async () => {
  dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://127.0.0.1:4311/', pretendToBeVisual: true });
  saved.set('DocumentFragment', Object.getOwnPropertyDescriptor(globalThis, 'DocumentFragment')); Object.defineProperty(globalThis, 'DocumentFragment', { configurable: true, value: dom.window.DocumentFragment });
  for (const key of ['window', 'document', 'navigator', 'HTMLElement', 'HTMLInputElement', 'HTMLButtonElement', 'HTMLSelectElement', 'HTMLTextAreaElement', 'Element', 'Node', 'NodeFilter', 'Event', 'MouseEvent', 'CustomEvent', 'MutationObserver', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'sessionStorage', 'IS_REACT_ACT_ENVIRONMENT']) { saved.set(key, Object.getOwnPropertyDescriptor(globalThis, key)); Object.defineProperty(globalThis, key, { configurable: true, writable: true, value: key === 'IS_REACT_ACT_ENVIRONMENT' ? true : dom.window[key] }); }
  dom.window.HTMLElement.prototype.hasPointerCapture = () => false;
  dom.window.HTMLElement.prototype.setPointerCapture = () => undefined;
  dom.window.HTMLElement.prototype.releasePointerCapture = () => undefined;
  dom.window.HTMLElement.prototype.scrollIntoView = () => undefined;
  saved.set('ResizeObserver', Object.getOwnPropertyDescriptor(globalThis, 'ResizeObserver')); Object.defineProperty(globalThis, 'ResizeObserver', { configurable: true, value: class { observe() {} unobserve() {} disconnect() {} } });
  ({ createRoot } = await import('react-dom/client'));
  ({ AdminPackagesContent, BoxManagement } = await import('../client/src/pages/admin/AdminPackages'));
});
beforeEach(async () => {
  for (const mock of [h.lookup, h.search, h.intake, h.create, h.update, h.delete, h.invalid, h.listRead, h.boxRead, h.summaryRead, h.toast.success, h.toast.error]) mock.mockReset();
  h.auth = { id: 11, role: 'admin' }; await resetWebSession(11); resetBoxes();
  h.lookup.mockResolvedValue({ ...original }); h.search.mockResolvedValue([{ id: 33, name: '合成其他會員', email: null, memberNo: 'RPOTHER' }]);
  h.intake.mockResolvedValue({ success: true, id: 1509 }); h.create.mockResolvedValue({ id: 49 }); h.update.mockResolvedValue({ success: true }); h.delete.mockResolvedValue({ success: true });
  h.invalid.mockResolvedValue(undefined); h.listRead.mockResolvedValue({ data: [], total: 0 }); h.boxRead.mockImplementation(async () => ({ data: h.boxes })); h.summaryRead.mockImplementation(async () => ({ data: h.summary }));
  h.utils = { admin: { users: { searchByKeyword: { fetch: h.search } }, packages: { lookupForecasted: { fetch: h.lookup }, list: { fetch: h.listRead, invalidate: h.invalid }, getById: { fetch: vi.fn(), invalidate: h.invalid }, claimQueue: { invalidate: h.invalid } } }, packageBoxes: { list: { invalidate: h.invalid }, summary: { invalidate: h.invalid } } };
  expect(globalThis.DocumentFragment).toBe(dom.window.DocumentFragment);
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  vi.stubGlobal('confirm', vi.fn(() => true)); vi.stubGlobal('fetch', vi.fn(() => { throw Error('REAL_PROVIDER_FORBIDDEN'); }));
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); await drain(); vi.unstubAllGlobals(); });
afterAll(() => { dom.window.close(); for (const [key, descriptor] of Array.from(saved)) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete (globalThis as any)[key]; } });
describe('1203 actual intake React + Radix DOM / isolated tRPC contracts', () => {
  it('shows original member, logistics, quantity and product evidence after selecting, preserves separate warehouse photos and exact ID; double click writes once', async () => {
    await openIntake(); await tracking();
    expect(document.body.textContent).toContain(original.trackingNumber); expect(document.body.textContent).toContain('商品數量：5'); expect(document.body.textContent).toContain('RP6008767');
    expect(document.querySelector('img[src="https://synthetic.invalid/product.jpg"]')).toBeTruthy();
    await click('使用此預報入庫'); expect(document.querySelector('img[src="https://synthetic.invalid/product.jpg"]')).toBeTruthy(); expect(document.body.textContent).toContain('保留會員商品照片');
    await click('使用合成入庫照片'); const flight = deferred(); h.intake.mockReturnValueOnce(flight.promise);
    await act(async () => { button('入庫').click(); button('入庫').click(); }); await drain();
    expect(h.intake).toHaveBeenCalledTimes(1); expect(h.intake.mock.calls[0][0]).toMatchObject({ userId: 22, trackingNumber: 'SF5165080151171', matchForecastedId: 1509, status: 'RECEIVED', quantity: 5, warehouseImages: ['https://synthetic.invalid/warehouse.jpg'] });
    expect(h.intake.mock.calls[0][0].matchForecastedUpdatedAt).toBe(lookupUpdatedAt); expect(h.intake.mock.calls[0][0]).not.toHaveProperty('updateMatchedProductName');
    expect(h.intake.mock.calls[0][0]).not.toHaveProperty('productImages'); expect(h.intake.mock.calls[0][0].warehouseImages).not.toContain(original.productImages[0]);
    expect(button('取消').disabled).toBe(true); flight.resolve({ success: true, id: 1509 }); await drain(); expect(document.querySelector('[role="dialog"]')).toBeNull();
  });
  it.each([new Date(lookupUpdatedAt), lookupUpdatedAt, '2026-12-03T16:46:12.345+08:00'])('lookup updatedAt=%s becomes the exact ISO freshness token, never a new clock value', async updatedAt => {
    h.lookup.mockResolvedValue({ ...original, updatedAt }); await openIntake(); await tracking(); await click('使用此預報入庫'); await click('入庫');
    expect(h.intake).toHaveBeenCalledOnce(); expect(h.intake.mock.calls[0][0]).toMatchObject({ matchForecastedId: original.id, matchForecastedUpdatedAt: lookupUpdatedAt, productName: original.productName }); expect(h.intake.mock.calls[0][0]).not.toHaveProperty('updateMatchedProductName');
  });
  it('explicit non-source name difference sends true with the lookup token, not product evidence', async () => {
    h.lookup.mockResolvedValue({ ...original, sourceOrderId: null, sourceOrderItemId: null }); await openIntake(); await tracking(); await click('使用此預報入庫'); await fill('input[placeholder="輸入商品名稱"]', '  明確更正原預報桌  '); await click('入庫');
    expect(h.intake).toHaveBeenCalledOnce(); expect(h.intake.mock.calls[0][0]).toMatchObject({ matchForecastedId: original.id, matchForecastedUpdatedAt: lookupUpdatedAt, productName: '明確更正原預報桌', updateMatchedProductName: true }); expect(h.intake.mock.calls[0][0]).not.toHaveProperty('productImages');
  });
  it('whitespace-only difference or reverted edit does not request an unchanged name overwrite', async () => {
    await openIntake(); await tracking(); await click('使用此預報入庫'); await fill('input[placeholder="輸入商品名稱"]', '暫時更名'); await fill('input[placeholder="輸入商品名稱"]', `  ${original.productName}  `); await click('入庫');
    expect(h.intake).toHaveBeenCalledOnce(); expect(h.intake.mock.calls[0][0].productName).toBe(original.productName); expect(h.intake.mock.calls[0][0]).not.toHaveProperty('updateMatchedProductName');
  });
  it.each([{ sourceOrderId: 100, sourceOrderItemId: null }, { sourceOrderId: null, sourceOrderItemId: 101 }])('known source hints %s never opt into a source name overwrite', async source => {
    h.lookup.mockResolvedValue({ ...original, ...source }); await openIntake(); await tracking(); await click('使用此預報入庫'); await fill('input[placeholder="輸入商品名稱"]', '不能覆寫來源名稱'); await click('入庫');
    expect(h.intake).toHaveBeenCalledOnce(); expect(h.intake.mock.calls[0][0]).not.toHaveProperty('updateMatchedProductName'); expect(h.intake.mock.calls[0][0].matchForecastedUpdatedAt).toBe(lookupUpdatedAt);
  });
  it.each([undefined, null, '', 'invalid-date'])('missing or invalid lookup version=%s blocks matching writes and asks to requery', async updatedAt => {
    h.lookup.mockResolvedValue({ ...original, updatedAt }); await openIntake(); await tracking(); await click('使用此預報入庫'); await click('入庫');
    expect(h.intake).not.toHaveBeenCalled(); expect(document.body.textContent).toContain('預報版本未確認'); expect(document.querySelector('[role="dialog"]')).toBeTruthy();
  });
  it('stale lookup conflict discards accepted token and only a fresh explicit requery can write the new version', async () => {
    h.intake.mockRejectedValueOnce({ data: { code: 'CONFLICT' } }); await openIntake(); await tracking(); await click('使用此預報入庫'); await click('入庫');
    expect(h.intake).toHaveBeenCalledOnce(); expect(h.intake.mock.calls[0][0].matchForecastedUpdatedAt).toBe(lookupUpdatedAt); expect(button('入庫').disabled).toBe(true);
    const nextUpdatedAt = '2026-12-03T08:46:12.346Z'; h.lookup.mockResolvedValueOnce({ ...original, updatedAt: nextUpdatedAt }); await click('重新查詢預報'); await click('使用此預報入庫'); await click('入庫');
    expect(h.intake).toHaveBeenCalledTimes(2); expect(h.intake.mock.calls[1][0].matchForecastedUpdatedAt).toBe(nextUpdatedAt); expect(h.intake.mock.calls[1][0]).not.toHaveProperty('updateMatchedProductName');
  });
  it('late A response cannot replace B lookup or clear B loading', async () => {
    const a = deferred(), b = deferred(); h.lookup.mockReturnValueOnce(a.promise).mockReturnValueOnce(b.promise);
    await openIntake(); await tracking('SYN-A'); await tracking('SYN-B'); a.resolve(original); await drain();
    expect(document.body.textContent).not.toContain('原會員預報 #1509'); expect(document.body.textContent).toContain('正在確認'); expect(button('入庫').disabled).toBe(true);
    b.resolve({ ...original, id: 1600, trackingNumber: 'SYN-B' }); await drain(); expect(document.body.textContent).toContain('原會員預報 #1600');
  });
  it('late lookup after cancel/reopen cannot enter a new dialog generation', async () => {
    const late = deferred(); h.lookup.mockReturnValueOnce(late.promise); await openIntake(); await tracking(); await click('取消'); await click('新增包裹'); late.resolve(original); await drain();
    expect(document.body.textContent).not.toContain('原會員預報 #1509'); expect(button('入庫').disabled).toBe(true);
  });
  it('same logistics repeated request uses request ticket, not only tracking equality', async () => {
    const a = deferred(), b = deferred(); h.lookup.mockReturnValueOnce(a.promise).mockReturnValueOnce(b.promise); await openIntake(); await tracking('SYN-SAME');
    await fill('[aria-label="入庫物流編號"]', 'SYN-SAME '); await debounce(); b.resolve({ ...original, id: 1701, trackingNumber: 'SYN-SAME' }); await drain(); a.resolve(original); await drain(); expect(document.body.textContent).toContain('原會員預報 #1701'); expect(document.body.textContent).not.toContain('原會員預報 #1509');
  });
  it('changing member or logistics invalidates accepted match and stale member lookup', async () => {
    await openIntake(); await tracking(); await click('使用此預報入庫'); const late = deferred(); h.lookup.mockReturnValueOnce(late.promise);
    await fill('[aria-label="入庫會員搜尋"]', 'RPOTHER'); expect(document.body.textContent).not.toContain('將使用原預報'); expect(button('入庫').disabled).toBe(true);
    await debounce(); late.resolve(original); await drain(); expect(document.body.textContent).not.toContain('將使用原預報');
    await tracking('NEW-SYN'); expect(document.body.textContent).not.toContain('將使用原預報'); expect(h.intake).not.toHaveBeenCalled();
  });
  it('lookup failure is not no-forecast success; declining cannot create duplicate logistics', async () => {
    h.lookup.mockRejectedValueOnce({ data: { code: 'CONFLICT' } }); await openIntake(); await tracking(); expect(document.body.textContent).toContain('預報查詢失敗'); expect(button('入庫').disabled).toBe(true);
    await click('重新查詢預報'); await click('不使用此預報'); expect(document.body.textContent).toContain('不可另建同物流包裹'); await click('入庫'); expect(h.intake).not.toHaveBeenCalled();
  });
  it('unknown intake locks even after close/reopen and readonly list reload never resends', async () => {
    h.intake.mockRejectedValueOnce(new Error('synthetic timeout')); await openIntake(); await tracking(); await click('使用此預報入庫'); await click('入庫');
    expect(document.body.textContent).toContain('結果尚未確認'); expect(button('入庫').disabled).toBe(true); await click('唯讀重新讀取包裹列表'); await click('取消'); await click('新增包裹'); expect(button('入庫').disabled).toBe(true); expect(h.intake).toHaveBeenCalledTimes(1);
  });
  it('confirmed no-forecast creates normal RECEIVED with current member and no fabricated match', async () => {
    h.lookup.mockResolvedValue(null); h.intake.mockResolvedValue({ success: true, id: 1700 }); await openIntake(); await fill('[aria-label="入庫會員搜尋"]', 'RPOTHER'); await debounce(); await tracking('SYN-NEW-1700'); await fill('input[placeholder="輸入商品名稱"]', '合成新入庫');
    expect(document.body.textContent).toContain('未找到可配對預報'); await click('入庫'); expect(h.intake).toHaveBeenCalledTimes(1); expect(h.intake.mock.calls[0][0]).toMatchObject({ userId: 33, status: 'RECEIVED', trackingNumber: 'SYN-NEW-1700', productName: '合成新入庫' }); expect(h.intake.mock.calls[0][0].matchForecastedId).toBeUndefined();
    expect(h.intake.mock.calls[0][0].matchForecastedUpdatedAt).toBeUndefined(); expect(h.intake.mock.calls[0][0]).not.toHaveProperty('updateMatchedProductName');
  });
  it('cancel pairing clears match and requires new lookup; changing tracking never submits old ID', async () => {
    await openIntake(); await tracking(); await click('使用此預報入庫'); await click('取消配對'); expect(document.body.textContent).not.toContain('原會員預報 #1509'); expect(button('入庫').disabled).toBe(true); await click('重新查詢預報'); await click('使用此預報入庫'); await fill('[aria-label="入庫物流編號"]', 'SYN-CHANGED'); expect(button('入庫').disabled).toBe(true); expect(document.body.textContent).not.toContain('將使用原預報'); expect(h.intake).not.toHaveBeenCalled();
  });
  it('mismatched success ID is unknown and cannot be retried', async () => {
    h.intake.mockResolvedValueOnce({ success: true, id: 1510 }); await openIntake(); await tracking(); await click('使用此預報入庫'); await click('入庫'); expect(document.body.textContent).toContain('結果尚未確認'); expect(button('入庫').disabled).toBe(true); expect(h.intake).toHaveBeenCalledTimes(1);
  });
  it('account switch prevents late lookup publication', async () => {
    const late = deferred(); h.lookup.mockReturnValueOnce(late.promise); await openIntake(); await tracking(); await act(async () => { await resetWebSession(99); }); late.resolve(original); await drain(); expect(document.body.textContent).not.toContain('原會員預報 #1509'); expect(h.intake).not.toHaveBeenCalled();
  });
  it.each(['', '0', '1.5', '201'])('intake existing qty=%s is invalid, not parseInt/clamped; total >200 blocked', async qty => {
    await openIntake(); await tracking(); await click('使用此預報入庫'); await fill('[aria-label="規格 1 箱數"]', qty); expect(button('入庫').disabled).toBe(true); await click('入庫'); expect(h.intake).not.toHaveBeenCalled();
  });
  it('intake creates 40 independent boxes with each weight and rejects aggregate >200', async () => {
    await openIntake(); await tracking(); await click('使用此預報入庫'); await fill('[aria-label="規格 1 箱數"]', '40'); await fill('input[placeholder="kg"]', '8'); await click('入庫'); expect(h.intake).toHaveBeenCalledTimes(1); const boxes = h.intake.mock.calls[0][0].boxes; expect(boxes).toHaveLength(40); expect(boxes.every((box: any) => box.weight === 8)).toBe(true);
    await click('新增包裹'); await tracking(); await click('使用此預報入庫'); await fill('[aria-label="規格 1 箱數"]', '200'); await fill('input[placeholder="kg"]', '8'); await click('新增一種規格'); const weights = document.querySelectorAll<HTMLInputElement>('input[placeholder="kg"]'); await act(async () => { Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value')!.set!.call(weights[1], '8'); weights[1].dispatchEvent(new dom.window.Event('input', { bubbles: true })); }); await drain(); expect(button('入庫').disabled).toBe(true); expect(document.body.textContent).toContain('分箱合計不可超過 200');
  });
});
describe('1203 actual batch BoxManagement React + real Radix Select / offline single mutation', () => {
  it('scan-only capability never enables category selection even when package is received', async () => {
    h.summary.packageStatus = 'RECEIVED'; h.summary.claimReviewStatus = null; h.summary.billingCategory = 'pending_review'; await openBatch(); expect((host.querySelector('[data-slot="select-trigger"]') as HTMLButtonElement).disabled).toBe(true); await batchWeight(); await click('新增'); expect(h.create.mock.calls[0][0]).not.toHaveProperty('type');
  });
  it('48 +40 preview is #49–#88, total88, each weight8, revision7, scan-only category locked; one request even two immediate clicks', async () => {
    await openBatch(); expect((document.querySelector('[aria-label="相同尺寸新增箱數"]') as HTMLInputElement).value).toBe('1');
    await fill('[aria-label="相同尺寸新增箱數"]', '40'); await batchWeight(); expect(host.textContent).toContain('#49–#88'); expect(host.textContent).toContain('48 → 88'); expect(host.textContent).toContain('不是總重量');
    expect((host.querySelector('[data-slot="select-trigger"]') as HTMLButtonElement).disabled).toBe(true);
    const flight = deferred(); h.create.mockReturnValueOnce(flight.promise); await act(async () => { button('新增').click(); button('新增').click(); }); await drain();
    expect(h.create).toHaveBeenCalledTimes(1); expect(h.create.mock.calls[0][0]).toMatchObject({ packageId: 1510, quantity: 40, expectedRevision: 7, weight: 8 }); expect(h.create.mock.calls[0][0]).not.toHaveProperty('boxNumber');
    expect((host.querySelector('[aria-label="編輯分箱 #1"]') as HTMLButtonElement).disabled).toBe(true); expect((host.querySelector('[aria-label="刪除分箱 #1"]') as HTMLButtonElement).disabled).toBe(true);
    flight.resolve({ id: 49 }); await drain(); expect(h.boxRead).toHaveBeenCalledTimes(1); expect(h.summaryRead).toHaveBeenCalledTimes(1);
  });
  it('full batch id/ids/count/revision envelope stays compatible, then list and summary are freshly read', async () => {
    const done = vi.fn(), ids = Array.from({ length: 40 }, (_, i) => 49 + i);
    h.create.mockResolvedValueOnce({ id: 49, ids, count: 40, claimInfoRevision: 8 });
    h.boxRead.mockImplementationOnce(async () => ({ data: Array.from({ length: 88 }, (_, i) => ({ ...h.boxes[0], id: i + 1, boxNumber: i + 1 })) }));
    h.summaryRead.mockResolvedValueOnce({ data: { ...h.summary, totalBoxes: 88, claimInfoRevision: 8 } });
    await openBatch({ onUpdate: done }); await fill('[aria-label="相同尺寸新增箱數"]', '40'); await batchWeight(); await click('新增');
    expect(h.create).toHaveBeenCalledOnce(); expect(h.create.mock.calls[0][0]).toMatchObject({ quantity: 40, expectedRevision: 7 }); expect(done).toHaveBeenCalledOnce(); expect(h.boxRead).toHaveBeenCalledOnce(); expect(h.summaryRead).toHaveBeenCalledOnce(); expect(h.toast.success).toHaveBeenCalledOnce();
  });
  it.each(['', '0', '1.5', '153', '201'])('quantity=%s invalid against remaining152; no coercion or API call', async qty => { await openBatch(); await batchWeight(); await fill('[aria-label="相同尺寸新增箱數"]', qty); expect(button('新增').disabled).toBe(true); await click('新增'); expect(h.create).not.toHaveBeenCalled(); });
  it('all blank dimensions allowed, partial or nonpositive blocked and positive weight mandatory', async () => {
    await openBatch(); expect(button('新增').disabled).toBe(true); await batchWeight('0'); expect(button('新增').disabled).toBe(true); await batchWeight('2'); expect(button('新增').disabled).toBe(false);
    await fill('input[placeholder="長"]', '10'); expect(button('新增').disabled).toBe(true); await fill('input[placeholder="寬"]', '20'); await fill('input[placeholder="高"]', '-30'); expect(button('新增').disabled).toBe(true); await fill('input[placeholder="高"]', '30'); expect(button('新增').disabled).toBe(false);
  });
  it('exactly reaches 200 then remaining0 cannot open batch', async () => { await openBatch(); await batchWeight(); await fill('[aria-label="相同尺寸新增箱數"]', '152'); expect(button('新增').disabled).toBe(false); await click('新增'); expect(h.create.mock.calls[0][0].quantity).toBe(152); resetBoxes(200); await render(<BoxManagement packageId={1510} onUpdate={vi.fn()} />); expect(button('新增分箱').disabled).toBe(true); });
  it.each(['CONFLICT', 'UNKNOWN'])('%s locks all writes and read-only reread never automatically retries', async code => {
    h.create.mockRejectedValueOnce(code === 'CONFLICT' ? { data: { code } } : new Error('timeout')); await openBatch(); await batchWeight(); await click('新增'); expect(host.textContent).toContain('唯讀重新讀取'); expect(button('新增').disabled).toBe(true); await click('唯讀重新讀取分箱'); expect(button('新增').disabled).toBe(true); expect(h.create).toHaveBeenCalledTimes(1); expect(h.update).not.toHaveBeenCalled(); expect(h.delete).not.toHaveBeenCalled();
  });
  it('unconfirmed success envelope locks writes rather than claiming added boxes', async () => {
    h.create.mockResolvedValueOnce({}); await openBatch(); await batchWeight(); await click('新增'); expect(button('新增').disabled).toBe(true); expect(host.textContent).toContain('結果尚未確認'); expect(h.toast.success).not.toHaveBeenCalled(); expect(h.create).toHaveBeenCalledTimes(1);
  });
  it('editing and deleting use the same mutex and preserve null clear semantics', async () => {
    await render(<BoxManagement packageId={1510} onUpdate={vi.fn()} />); await act(async () => (host.querySelector('[aria-label="編輯分箱 #1"]') as HTMLButtonElement).click()); await drain();
    for (const placeholder of ['長', '寬', '高', '重量']) await fill(`input[placeholder="${placeholder}"]`, ''); const flight = deferred(); h.update.mockReturnValueOnce(flight.promise); await act(async () => { button('儲存').click(); button('儲存').click(); (host.querySelector('[aria-label="刪除分箱 #2"]') as HTMLButtonElement).click(); }); await drain();
    expect(h.update).toHaveBeenCalledTimes(1); expect(h.update.mock.calls[0][0]).toMatchObject({ id: 1, packageId: 1510, length: null, width: null, height: null, weight: null, expectedRevision: 7 }); expect(h.update.mock.calls[0][0]).not.toHaveProperty('type'); expect(h.delete).not.toHaveBeenCalled(); flight.resolve({ success: true }); await drain();
  });
  it('missing revision blocks mutations and late completion after package switch cannot publish or invalidate', async () => {
    h.summary.claimInfoRevision = undefined; await render(<BoxManagement packageId={1510} onUpdate={vi.fn()} />); expect(button('新增分箱').disabled).toBe(true); h.summary.claimInfoRevision = 7;
    const done = vi.fn(), flight = deferred(); await openBatch({ onUpdate: done }); await batchWeight(); h.create.mockReturnValueOnce(flight.promise); await click('新增'); await render(<BoxManagement packageId={1511} onUpdate={done} />); flight.resolve({ id: 49 }); await drain(); expect(done).not.toHaveBeenCalled(); expect(h.invalid).not.toHaveBeenCalled(); expect(h.toast.success).not.toHaveBeenCalled();
  });
  it('account switch discards old batch completion', async () => {
    const done = vi.fn(), flight = deferred(); await openBatch({ onUpdate: done }); await batchWeight(); h.create.mockReturnValueOnce(flight.promise); await click('新增'); await act(async () => { await resetWebSession(99); }); flight.resolve({ id: 49 }); await drain(); expect(done).not.toHaveBeenCalled(); expect(h.invalid).not.toHaveBeenCalled();
  });
});

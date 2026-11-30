import React, { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRequire } from 'node:module';
const { JSDOM } = createRequire(import.meta.url)('/home/ubuntu/reports/pkg-fix-20261130/tests/admin-claim-ui-01/dom-tools/node_modules/jsdom');
const h = vi.hoisted(() => ({ utils: null as any, auth: { id: 11, role: 'admin' } as any, authError: false }));
vi.mock('../client/src/lib/trpc', () => ({ trpc: { useUtils: () => h.utils, auth: { me: { useQuery: () => ({ data: h.auth, isLoading: false, isError: h.authError }) } } } }));
import { ActiveClaimEditPanel } from '../client/src/pages/admin/v402WA/ActiveClaimEditPanel';
import { ClaimActionPanel } from '../client/src/pages/admin/v402WA/ClaimActionPanel';
import { resetWebSession } from '../client/src/lib/v402W0/session';
let dom: any; let root: any; let container: HTMLDivElement; let createRoot: any;
const saved = new Map<string, PropertyDescriptor | undefined>();
const base = { id: 1491, trackingNumber: 'SYNTHETIC-1491', productName: '合成辦公桌', quantity: 1, spec: '原規格', modelNumber: 'D1', productUrl: null, productImages: ['https://synthetic.invalid/product.jpg'], warehouseImages: ['https://synthetic.invalid/warehouse.jpg'], note: '原備註', warehouseRemark: '', exceptionNote: '', warehouseId: 1, status: 'PENDING_REVIEW', userId: 22, claimInfoRevision: 4, shipmentId: null, sourceOrderId: null, sourceOrderItemId: null };
let row: any;
const deferred = () => { let resolve!: (value: any) => void; const promise = new Promise<any>(r => resolve = r); return { promise, resolve }; };
async function settle() { await act(async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); }); }
async function render(element: React.ReactNode) { await act(async () => { root.render(element); }); await settle(); }
function button(name: string) { const b = Array.from(container.querySelectorAll('button')).find(el => el.textContent?.trim() === name); if (!b) throw new Error(`Missing DOM button: ${name}\n${container.textContent}`); return b as HTMLButtonElement; }
async function click(name: string) { await act(async () => button(name).click()); await settle(); }
async function change(label: string, value: string) {
  const el = container.querySelector(`[aria-label="${label}"]`) as HTMLInputElement | HTMLSelectElement;
  if (!el) throw new Error(`Missing DOM input ${label}`);
  const proto = el.tagName === 'SELECT' ? dom.window.HTMLSelectElement.prototype : el.tagName === 'TEXTAREA' ? dom.window.HTMLTextAreaElement.prototype : dom.window.HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, value);
  await act(async () => { el.dispatchEvent(new dom.window.Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); }); await settle();
}
const edit = (onCompleted?: () => void | Promise<void>) => <ActiveClaimEditPanel packageId={1491} onCompleted={onCompleted}/>;
const review = (onCompleted?: () => void | Promise<void>) => <ClaimActionPanel packageId={1491} mode="review" onCompleted={onCompleted}/>;
async function prepareEdit() { await render(edit()); await click('載入最新內容到編輯表單'); await change('認領商品名稱', '新合成桌'); await change('認領商品連結', 'shop.synthetic.invalid/new'); await click('預覽認領商品修改'); }
async function prepareReview() { await render(review()); await change('正式計費類別', 'configured_desk'); await click('預覽認領操作'); }
beforeEach(async () => {
  dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://127.0.0.1:4311/' });
  for (const key of ['window', 'document', 'navigator', 'HTMLElement', 'HTMLInputElement', 'Event', 'MouseEvent', 'sessionStorage', 'IS_REACT_ACT_ENVIRONMENT']) { saved.set(key, Object.getOwnPropertyDescriptor(globalThis, key)); Object.defineProperty(globalThis, key, { configurable: true, writable: true, value: key === 'IS_REACT_ACT_ENVIRONMENT' ? true : dom.window[key] }); }
  createRoot ??= (await import('react-dom/client')).createRoot;
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  row = { ...base, productImages: [...base.productImages], warehouseImages: [...base.warehouseImages] }; h.auth = { id: 11, role: 'admin' }; h.authError = false; await resetWebSession(11);
  h.utils = {
    admin: { packages: { getById: { fetch: vi.fn(async () => ({ ...row })) }, updateReceipt: { fetch: vi.fn().mockResolvedValue({ state: 'unconfirmed' }) }, claimHistory: { fetch: vi.fn().mockResolvedValue({ fullAudit: true, events: [] }) }, searchUsers: { fetch: vi.fn() } }, users: { getById: { fetch: vi.fn() } } },
    adminRoles: { myPermissions: { fetch: vi.fn().mockResolvedValue(['super_admin']) } }, warehouse: { selectableWarehouses: { fetch: vi.fn() } },
    calculator: { config: { fetch: vi.fn().mockResolvedValue({ rates: { categories: { configured_desk: { name: '正式桌類' } } } }) } },
    client: { admin: { packages: { update: { mutate: vi.fn(async (input: any) => { row = { ...row, ...input, claimInfoRevision: input.expectedRevision + 1 }; return { success: true, packageId: 1491, revision: row.claimInfoRevision }; }) }, reviewClaim: { mutate: vi.fn(async (input: any) => { row = { ...row, status: input.action === 'approve' ? 'RECEIVED' : 'PENDING_INFO', claimInfoRevision: input.expectedRevision + 1 }; return { success: true, packageId: 1491, revision: row.claimInfoRevision }; }) }, assignUser: { mutate: vi.fn() } } } },
  };
});
afterEach(async () => { await act(async () => root.unmount()); dom.window.close(); Array.from(saved.entries()).forEach(([key, descriptor]) => { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete (globalThis as any)[key]; }); saved.clear(); vi.unstubAllGlobals(); });
describe('1130 actual React DOM active claim evidence and review', () => {
  it('review renders original product and warehouse photos, spec and safe URL independently', async () => { row.productUrl = 'https://shop.synthetic.invalid/item'; await render(review()); expect(container.querySelector('a[href="https://shop.synthetic.invalid/item"]')?.getAttribute('rel')).toBe('noopener noreferrer'); expect(container.querySelectorAll('img[src="https://synthetic.invalid/product.jpg"]')).toHaveLength(1); expect(container.querySelectorAll('img[src="https://synthetic.invalid/warehouse.jpg"]')).toHaveLength(1); expect(container.textContent).toContain('原規格'); expect(container.textContent).toContain('計費審核與入庫'); });
  it('edit uses real ImageUpload controls and saves URL/product/warehouse evidence in one revision payload', async () => {
    await prepareEdit(); expect(h.utils.client.admin.packages.update.mutate).not.toHaveBeenCalled();
    await click('返回商品修改'); expect(container.querySelectorAll('input[type=file]')).toHaveLength(2);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ url: 'https://synthetic.invalid/uploaded.jpg' }) }));
    const fileInput = container.querySelector('input[type=file]')!; Object.defineProperty(fileInput, 'files', { configurable: true, value: [new dom.window.File(['fake'], 'synthetic.jpg', { type: 'image/jpeg' })] });
    await act(async () => fileInput.dispatchEvent(new dom.window.Event('change', { bubbles: true }))); await settle();
    expect(fetch).toHaveBeenCalledWith('/api/upload', expect.objectContaining({ method: 'POST', credentials: 'include' }));
    await click('預覽認領商品修改'); await click('最後確認商品修改');
    expect(h.utils.client.admin.packages.update.mutate).toHaveBeenCalledOnce(); const input = h.utils.client.admin.packages.update.mutate.mock.calls[0][0];
    expect(input).toMatchObject({ id: 1491, expectedRevision: 4, productName: '新合成桌', quantity: 1, productUrl: 'https://shop.synthetic.invalid/new', productImages: [...base.productImages, 'https://synthetic.invalid/uploaded.jpg'], warehouseImages: base.warehouseImages }); expect(input).not.toHaveProperty('status'); expect(input).not.toHaveProperty('billingCategory');
  });
  it('approve uses real config key and freshest revision; double click writes once and reloads', async () => { const done = vi.fn(); await render(review(done)); await change('正式計費類別', 'configured_desk'); await click('預覽認領操作'); const final = button('最後確認認領操作'); await act(async () => { final.click(); final.click(); }); await settle(); expect(h.utils.client.admin.packages.reviewClaim.mutate).toHaveBeenCalledOnce(); expect(h.utils.client.admin.packages.reviewClaim.mutate.mock.calls[0][0]).toMatchObject({ packageId: 1491, action: 'approve', billingCategory: 'configured_desk', expectedRevision: 4 }); expect(row.status).toBe('RECEIVED'); expect(done).toHaveBeenCalledOnce(); expect(h.utils.admin.packages.getById.fetch).toHaveBeenLastCalledWith({ id: 1491 }, { staleTime: 0, retry: false }); });
  it('reject needs member-visible reason, carries no billing category and returns PENDING_INFO', async () => { await render(review()); await change('審核動作', 'reject'); await click('預覽認領操作'); expect(container.textContent).toContain('請填妥原因'); expect(h.utils.client.admin.packages.reviewClaim.mutate).not.toHaveBeenCalled(); await change('認領操作原因', '請補商品規格'); await click('預覽認領操作'); await click('最後確認認領操作'); const input = h.utils.client.admin.packages.reviewClaim.mutate.mock.calls[0][0]; expect(input.rejectReason).toBe('請補商品規格'); expect(input.billingCategory).toBeUndefined(); expect(row.status).toBe('PENDING_INFO'); });
  it('missing/failed formal config cannot approve; no guessed category fallback', async () => { h.utils.calculator.config.fetch.mockRejectedValue(new Error('synthetic unavailable')); await render(review()); expect((container.querySelector('[aria-label="正式計費類別"]') as HTMLSelectElement).disabled).toBe(true); await click('預覽認領操作'); expect(h.utils.client.admin.packages.reviewClaim.mutate).not.toHaveBeenCalled(); });
  it('evidence change reloads both scoped panels; review gets revision 5 and updated evidence, not original version', async () => {
    const completed = vi.fn(); function Pair() { const [generation, setGeneration] = React.useState(0); return <><ActiveClaimEditPanel key={`e${generation}`} packageId={1491} onCompleted={() => { completed(); setGeneration(n => n + 1); }}/><ClaimActionPanel key={`r${generation}`} packageId={1491} mode="review"/></>; }
    await render(<Pair/>); await click('載入最新內容到編輯表單'); await change('認領商品名稱', '更新合成桌'); await change('認領商品連結', 'https://shop.synthetic.invalid/latest'); await click('預覽認領商品修改'); await click('最後確認商品修改'); expect(completed).toHaveBeenCalledOnce(); const panel = container.querySelector('[aria-label="認領審核作業"]')!; expect(panel.textContent).toContain('更新合成桌'); expect(panel.textContent).toContain('案件版本 5'); expect(panel.querySelector('a')?.href).toBe('https://shop.synthetic.invalid/latest'); await change('正式計費類別', 'configured_desk'); await click('預覽認領操作'); await click('最後確認認領操作'); expect(h.utils.client.admin.packages.reviewClaim.mutate.mock.calls[0][0].expectedRevision).toBe(5);
  });
  it('reload revision change invalidates prepared evidence final and old draft cannot adopt new CAS', async () => { await prepareEdit(); row.claimInfoRevision = 5; await click('重新讀取最新商品資料'); expect(button('最後確認商品修改').disabled).toBe(true); await click('最後確認商品修改'); expect(h.utils.client.admin.packages.update.mutate).not.toHaveBeenCalled(); await click('返回商品修改'); expect(button('預覽認領商品修改').disabled).toBe(true); });
  it.each(['edit', 'review'])('unproven conflict/unknown %s uses exact read receipt and never resend', async mode => { const write = mode === 'edit' ? h.utils.client.admin.packages.update.mutate : h.utils.client.admin.packages.reviewClaim.mutate; write.mockRejectedValue({ data: { code: 'CONFLICT' } }); if (mode === 'edit') { await prepareEdit(); await click('最後確認商品修改'); } else { await prepareReview(); await click('最後確認認領操作'); } await settle(); expect(write).toHaveBeenCalledOnce(); expect(container.textContent).toContain('尚未確認'); const receipt = mode === 'edit' ? h.utils.admin.packages.updateReceipt.fetch : h.utils.admin.packages.claimHistory.fetch; expect(receipt).toHaveBeenCalledOnce(); expect(container.textContent).not.toContain(mode === 'edit' ? '返回商品修改' : '返回修改'); expect(write).toHaveBeenCalledOnce(); });
  it.each(['edit', 'review'])('%s permission failure and mismatched auth identity cannot write', async mode => { h.auth = { id: 99, role: 'admin' }; await render(mode === 'edit' ? edit() : review()); expect(container.textContent).toContain('僅既有完整管理員'); expect(h.utils.client.admin.packages.update.mutate).not.toHaveBeenCalled(); expect(h.utils.client.admin.packages.reviewClaim.mutate).not.toHaveBeenCalled(); });
  it('account switch clears old draft and prevents late edit completion or receipt publishing in B', async () => { const done = vi.fn(); const flight = deferred(); await render(edit(done)); await click('載入最新內容到編輯表單'); await click('預覽認領商品修改'); h.utils.client.admin.packages.update.mutate.mockReturnValueOnce(flight.promise); await click('最後確認商品修改'); await act(async () => { await resetWebSession(22); h.auth = { id: 22, role: 'user' }; }); await render(edit(done)); const readCount = h.utils.admin.packages.getById.fetch.mock.calls.length; flight.resolve({ success: true, packageId: 1491, revision: 5 }); await settle(); expect(done).not.toHaveBeenCalled(); expect(h.utils.admin.packages.getById.fetch).toHaveBeenCalledTimes(readCount); expect(container.querySelector('[aria-label="認領商品名稱"]')).toBeNull(); });
});

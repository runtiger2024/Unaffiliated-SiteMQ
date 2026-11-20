import React from 'react';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { createRequire } from 'node:module';
const offline = vi.hoisted(async () => {
  const { createRequire } = await import('node:module');
  return createRequire(import.meta.url)('/home/ubuntu/reports/v411/web-proof/react-host.cjs');
});
vi.mock('react', async () => { const { React } = await offline; return { ...React, default: React }; });
vi.mock('react/jsx-runtime', async () => { const { jsxRuntime } = await offline; return jsxRuntime; });
vi.mock('react/jsx-dev-runtime', async () => { const { jsxDevRuntime } = await offline; return jsxDevRuntime; });
const { createHost } = createRequire(import.meta.url)('/home/ubuntu/reports/v411/web-proof/react-host.cjs');
const h = vi.hoisted(() => ({ utils: null as any, write: vi.fn(), create: vi.fn(), checkout: vi.fn(), queries: {} as any, navigate: vi.fn(), upload: vi.fn(), toasts: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock('./lib/trpc', () => ({ trpc: {
  useUtils: () => h.utils,
  shipments: { submitProof: { useMutation: () => ({ mutateAsync: h.write, isPending: false }) } },
  packages: { create: { useMutation: () => ({ mutateAsync: h.create, isPending: false }) } },
  warehouses: { list: { useQuery: () => h.queries.warehouses } },
  mall: { checkout: { useMutation: () => ({ mutateAsync: h.checkout }) }, cart: { useQuery: () => h.queries.cart }, config: { useQuery: () => h.queries.config } },
} }));
vi.mock('./_core/hooks/useAuth', async () => { const { getWebSession } = await import('./lib/v402W0/session'); return { useAuth: () => ({ user: { id: getWebSession().accountId, name: '合成會員' }, sessionScope: getWebSession() }) }; });
vi.mock('sonner', () => ({ toast: h.toasts }));
vi.mock('wouter', () => ({ Link: ({ children, ...props }: any) => <a {...props}>{children}</a>, useLocation: () => ['/mall/checkout', h.navigate], useSearch: () => '' }));
vi.mock('lucide-react', () => Object.fromEntries(['FileText', 'Plus', 'Trash2', 'Loader2', 'Upload'].map(name => [name, () => null])));
vi.mock('./components/ui/button', () => ({ Button: ({ busy, ...props }: any) => <button {...props} disabled={Boolean(props.disabled || busy)} /> }));
vi.mock('./components/ui/input', () => ({ Input: 'input' }));
vi.mock('./components/ui/label', () => ({ Label: 'label' }));
vi.mock('./components/ui/textarea', () => ({ Textarea: 'textarea' }));
vi.mock('./components/ui/dialog', () => ({ Dialog: ({ open, children }: any) => open ? <section>{children}</section> : null, DialogContent: 'div', DialogHeader: 'header', DialogTitle: 'h2', DialogFooter: 'footer' }));
vi.mock('./components/PackagePhoto', () => ({ PackagePhoto: 'img' }));
vi.mock('./components/WarehousePicker', () => ({ WarehousePicker: 'warehouse-picker' }));
vi.mock('./components/PrealertSteps', () => ({ PrealertSteps: () => null }));
vi.mock('./components/MeasurementGuide', () => ({ MeasurementGuide: () => null }));
vi.mock('./components/ImageUpload', () => ({ ImageUpload: 'image-upload' }));
vi.mock('./components/TrackingNumberCopy', () => ({ TrackingNumberCopy: () => null }));
vi.mock('./pages/mall/WMFeatures', () => ({ CartChangeSummary: () => null, UnavailableItems: () => null }));
vi.mock('./pages/mall/components', () => ({ Empty: 'section', ErrorState: 'section', FeeNotice: () => null, Loading: 'section', MallAccountGate: 'section', MallShell: 'section', Notice: 'aside', ShopUnavailable: 'section', panelClass: '' }));
vi.mock('./pages/mall/v397', () => ({ Price: ({ amount }: any) => <span>{amount}</span>, skuPricing: () => null }));
import { ShipmentProofPanel } from './lib/v402WS/components';
import { OperationFeedback } from './components/OperationFeedback';
import { BatchPrealertForm } from './components/BatchPrealertForm';
import { CheckoutContent } from './pages/mall/Checkout';
import { ShipmentReviewPanel } from './pages/admin/v402WF/ShipmentReviewPanel';
import { useAutomaticReconciliation, readOriginalReceipt } from './hooks/useAutomaticReconciliation';
import { createOperationController, saveOperationIndex, loadOperationIndex, loadDirectReceiptIndex } from './lib/operationFeedback';
import { createFinancialAttempt } from './pages/admin/v402WF/financeState';
import { createProofAttempt } from './lib/v402WS/state';
import { getWebSession, resetWebSession } from './lib/v402W0/session';
const proof = { displayState: 'AWAITING_PROOF', proofEventId: null, reasonCode: null, customerReason: null, canSubmitProof: true, nextAction: 'UPLOAD_EXISTING_FLOW', submittedAt: null, reviewedAt: null, waitingSince: null, waitingAgeSeconds: null, lastUpdatedAt: null, asOf: '2026-11-17T00:00:00Z', history: [] };
const detail = { id: 5, revision: 2, proofReview: proof, dataReadAt: proof.asOf };
const props = { id: 5, revision: 2, paymentMethod: 'TRANSFER', packingPending: false };
const accepted = { success: true, id: 5, status: 'AWAITING_REVIEW', revision: 3, proofEventId: 11, operation: { outcome: 'APPLIED', applied: true } };
const receipt = { state: 'confirmed', eventType: 'SUBMITTED', proofEventId: 11 };
const deferred = <T,>() => { let resolve!: (value: T) => void; const promise = new Promise<T>(r => resolve = r); return { promise, resolve }; };
let host: any;
const nodes = () => host.nodes();
const nodeText = (n: any): string => n.type === '#text' ? n.text : (n.children ?? []).map(nodeText).join('');
const text = () => nodes().filter((n: any) => n.type === '#text').map((n: any) => n.text).join(' ');
const button = (name: string) => nodes().find((n: any) => n.type === 'button' && nodeText(n) === name);
const flush = async () => { for (let turn = 0; turn < 5; turn++) { for (let i = 0; i < 40; i++) { await Promise.resolve(); host.flush(); } await new Promise(r => setImmediate(r)); host.flush(); } };
const calledOnceWith = (mock: any, ...args: any[]) => { expect(mock).toHaveBeenCalledOnce(); expect(mock).toHaveBeenCalledWith(...args); };
const mount = async (el: any) => { host.render(el); await flush(); };
const click = (n: any) => { expect(n).toBeTruthy(); expect(n.props.disabled).not.toBe(true); n.props.onClick(); host.flush(); };
const pick = async (file = { name: '合成憑證.png', type: 'image/png', size: 18 }) => {
  const input = nodes().find((n: any) => n.type === 'input' && n.props.type === 'file');
  input.props.onChange({ target: { files: [file], value: 'synthetic' } }); host.flush(); await flush();
};
const query = (data: any) => ({ data, isLoading: false, isFetching: false, isError: false, error: null, refetch: vi.fn().mockResolvedValue({ data, error: null }) });
beforeEach(async () => {
  const storage = new Map<string, string>(); const store = { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => storage.set(k, v), removeItem: (k: string) => storage.delete(k) };
  vi.stubGlobal('sessionStorage', store); const events = { addEventListener: vi.fn(), removeEventListener: vi.fn() };
  vi.stubGlobal('window', { ...events, sessionStorage: store, crypto: globalThis.crypto, setTimeout, clearTimeout, location: { reload: vi.fn(), origin: 'http://localhost' } });
  vi.stubGlobal('document', { ...events, visibilityState: 'visible' });
  await resetWebSession(11); host = createHost();
  h.write.mockReset().mockResolvedValue(accepted); h.create.mockReset().mockResolvedValue({ id: 8 }); h.checkout.mockReset().mockResolvedValue({ orderId: 9, orderNo: 'SYNTHETIC9', amount: '200.02' }); h.navigate.mockReset(); Object.values(h.toasts).forEach(fn => fn.mockReset());
  h.upload.mockReset().mockResolvedValue({ ok: true, json: async () => ({ url: 'https://fixture.invalid/proof.png' }) }); vi.stubGlobal('fetch', h.upload);
  const invalidate = vi.fn(async () => undefined);
  h.utils = { shipments: { paymentProgress: { fetch: vi.fn().mockResolvedValue(proof) }, getById: { fetch: vi.fn().mockResolvedValue(detail), invalidate }, proofReceipt: { fetch: vi.fn().mockResolvedValue({ state: 'unconfirmed' }) }, list: { invalidate } }, operationResults: { get: { fetch: vi.fn().mockResolvedValue({ state: 'unconfirmed' }) } }, packages: { list: { invalidate } }, client: { operationResults: { get: { query: vi.fn().mockResolvedValue({ state: 'unconfirmed' }) } } }, mall: { cart: { invalidate }, orders: { invalidate } } };
  h.utils.client.admin = { shipments: { getById: { query: vi.fn().mockResolvedValue({ id: 5, shipmentNo: 'SYNTHETIC5', revision: 2, totalCost: '200.02', status: 'AWAITING_REVIEW', paymentMethod: 'TRANSFER', paymentProof: 'https://fixture.invalid/p.png', userMemberNo: 'RP-TEST', proofReview: { ...proof, displayState: 'WAITING_REVIEW', proofEventId: 11 } }) }, updateStatus: { mutate: vi.fn().mockResolvedValue({ success: true, operation: { outcome: 'APPLIED', applied: true, nextAction: 'VIEW' } }) }, proofReceipt: { query: vi.fn().mockResolvedValue({ state: 'unconfirmed' }) } } };
  const price = { originalPrice: '100.01', effectivePrice: '100.01', salePrice: null, promotion: null };
  const cart = { items: [{ id: 1, productId: 2, skuId: 3, quantity: 2, deliveryMode: 'WAREHOUSE', selected: true, updatedAt: proof.asOf, currentPrice: '100.01', lineTotal: '200.02', available: true, unavailableCodes: [], product: { id: 2, name: '合成商品' }, sku: { id: 3, skuCode: 'TEST3', saleMode: 'IN_STOCK', warehousePrice: '100.01', directPrice: '100.01', warehousePricing: price, directPricing: price, availableQuantity: 8 }, warehouse: { id: 4, name: '合成倉' } }], subtotal: '200.02' };
  h.queries = { cart: query(cart), config: query({ enabled: true }), warehouses: query([{ id: 4, name: '合成倉', code: 'TEST', isActive: true, address: '合成地址' }]) };
});
afterEach(() => { host.unmount(); vi.useRealTimers(); vi.unstubAllGlobals(); });
describe('V412 genuine React proof picker and operation lifecycle', () => {
  it('uses genuine React/reconciler rather than a hook fixture', () => { expect(React.useState).not.toHaveProperty('mock'); expect(React.version).toBe('18.3.1'); });
  it('semantic keyboard button uses exact untouched image and hidden input; picking shows filename and never submits', async () => {
    await mount(<ShipmentProofPanel {...props} />); const input = nodes().find((n: any) => n.type === 'input' && n.props.type === 'file');
    expect(input.props.hidden).toBe(true); expect(input.props.accept).toBe('image/jpeg,image/png,image/heic');
    const picker = nodes().find((n: any) => n.type === 'button' && n.props['aria-label'] === '選擇轉帳憑證');
    expect(picker.props.type).toBe('button'); expect(picker.props.className).toContain('focus-visible:ring-2');
    input.click = vi.fn(); picker.props.onClick(); expect(input.click).toHaveBeenCalledOnce();
    expect(nodes().find((n: any) => n.type === 'img' && n.props.alt === '選擇轉帳憑證').props).toMatchObject({ src: 'https://files.manuscdn.com/user_upload_by_module/session_file/310519663310428667/HfvrdevUQzkkmIHa.png', width: 1000, height: 160 });
    await pick(); expect(text()).toContain('合成憑證.png'); expect(h.upload).not.toHaveBeenCalled(); expect(h.write).not.toHaveBeenCalled(); expect(button('送出憑證').props.disabled).toBe(false); expect(button('確認送出憑證')).toBeUndefined();
  });
  it.each(['image/jpeg', 'image/png', 'image/heic'])('accepts %s up to 5MB without auto-submit', async type => { await mount(<ShipmentProofPanel {...props} />); await pick({ name: 'test', type, size: 5 * 1024 * 1024 }); expect(button('送出憑證').props.disabled).toBe(false); expect(h.write).not.toHaveBeenCalled(); });
  it.each([{ type: 'application/pdf', size: 1 }, { type: 'image/png', size: 5 * 1024 * 1024 + 1 }])('rejects invalid selection %j without writes', async file => { await mount(<ShipmentProofPanel {...props} />); await pick({ name: 'bad', ...file }); expect(text()).toContain('5MB以內'); expect(button('送出憑證').props.disabled).toBe(true); expect(h.upload).not.toHaveBeenCalled(); expect(h.write).not.toHaveBeenCalled(); });
  it('success keeps manual financial review message and sends exactly once under rapid stale clicks', async () => {
    const gate = deferred<any>(); h.write.mockReturnValue(gate.promise); await mount(<ShipmentProofPanel {...props} />); await pick(); const send = button('送出憑證'); click(send); send.props.onClick(); await flush();
    expect(h.upload).toHaveBeenCalledOnce(); expect(h.write).toHaveBeenCalledOnce(); expect(h.write.mock.calls[0][0]).toMatchObject({ id: 5, expectedRevision: 2, expectedProofEventId: null }); expect(button('送出憑證').props.disabled).toBe(true);
    gate.resolve(accepted); await flush(); expect(text()).toContain('仍須人工核款'); expect(text()).not.toContain('款項已核准'); expect(h.utils.shipments.proofReceipt.fetch).not.toHaveBeenCalled();
  });
  it.each(['unconfirmed', 'failure', 'confirmed'])('unknown automatically reads original identity once: %s', async outcome => {
    h.write.mockRejectedValue(Error('lost')); const read = h.utils.shipments.proofReceipt.fetch; if (outcome === 'failure') read.mockRejectedValue(Error('read')); if (outcome === 'confirmed') read.mockResolvedValue(receipt);
    await mount(<ShipmentProofPanel {...props} />); await pick(); click(button('送出憑證')); await flush(); const key = h.write.mock.calls[0][0].submissionKey;
    calledOnceWith(read, { id: 5, key }, { staleTime: 0, retry: false }); expect(h.upload).toHaveBeenCalledOnce(); expect(h.write).toHaveBeenCalledOnce(); expect(button('確認送出結果')).toBeUndefined();
    for (let i = 0; i < 4; i++) await mount(<ShipmentProofPanel {...props} />); expect(read).toHaveBeenCalledOnce();
    if (outcome === 'confirmed') expect(text()).toContain('仍須人工核款'); else { expect(text()).toContain('處理結果尚未確認，請查看紀錄，勿重複送出。'); expect(text()).not.toContain('憑證已送出，仍須人工核款'); expect(button('送出憑證').props.disabled).toBe(true); click(button('查看紀錄')); await flush(); expect(read).toHaveBeenCalledOnce(); }
  });
  it('checking lock prevents another upload or write; late account receipt cannot report success', async () => {
    const gate = deferred<any>(); h.write.mockRejectedValue(Error('lost')); h.utils.shipments.proofReceipt.fetch.mockReturnValue(gate.promise);
    await mount(<ShipmentProofPanel {...props} />); await pick(); const send = button('送出憑證'); click(send); await flush(); expect(text()).toContain('正在確認送出結果，請勿重複送出。'); expect(text()).not.toContain('自動查核'); send.props.onClick(); await flush(); expect(h.write).toHaveBeenCalledOnce();
    await resetWebSession(22); await mount(<ShipmentProofPanel {...props} />); gate.resolve(receipt); await flush(); expect(text()).not.toContain('憑證已送出，仍須人工核款'); expect(h.write).toHaveBeenCalledOnce();
  });
  it.each(['unmount', 'account', 'subject'])('late upload cannot dispatch after %s', async kind => {
    const gate = deferred<any>(); h.upload.mockReturnValue(gate.promise); await mount(<ShipmentProofPanel {...props} />); await pick(); click(button('送出憑證')); await flush();
    if (kind === 'unmount') host.unmount(); else if (kind === 'account') { await resetWebSession(22); await mount(<ShipmentProofPanel {...props} />); } else await mount(<ShipmentProofPanel {...props} id={6} />);
    gate.resolve({ ok: true, json: async () => ({ url: 'https://fixture.invalid/p.png' }) }); await flush(); expect(h.write).not.toHaveBeenCalled();
  });
  it('pending packing or disabled conditions keeps uploader absent', async () => { h.utils.shipments.paymentProgress.fetch.mockResolvedValue({ ...proof, canSubmitProof: false, displayState: 'NOT_PAYABLE' }); await mount(<ShipmentProofPanel {...props} packingPending />); expect(button('送出憑證')).toBeUndefined(); expect(nodes().some((n: any) => n.props.type === 'file')).toBe(false); });
  it('bounded read timeout remains unknown; late completion has no state effect', async () => {
    vi.useFakeTimers(); const gate = deferred<any>(); const attempt = createProofAttempt({ ...props, expectedRevision: 2, expectedProofEventId: null, canSubmitProof: true }, 'ws_test_original', getWebSession());
    await attempt.submit('https://fixture.invalid/p.png', async () => { throw Error('lost'); }); const read = vi.fn(() => gate.promise); const pending = attempt.confirm(read); await vi.advanceTimersByTimeAsync(10001); await pending; expect(attempt.state).toBe('unknown'); expect(read).toHaveBeenCalledOnce(); gate.resolve(receipt); await Promise.resolve(); expect(attempt.state).toBe('unknown');
  });
});
function AutoProbe({ unknown = true, identity, pending = false, read }: any) { useAutomaticReconciliation(unknown, identity, read, pending); return <p>probe</p>; }
describe('V412 common automatic read scheduling', () => {
  it('StrictMode/rerenders do not loop and a new operation identity gets one read', async () => { const read = vi.fn().mockRejectedValue(Error('read')); const identity = {}; await mount(<React.StrictMode><AutoProbe identity={identity} read={read} /></React.StrictMode>); for (let i = 0; i < 5; i++) await mount(<React.StrictMode><AutoProbe identity={identity} read={() => read()} /></React.StrictMode>); expect(read).toHaveBeenCalledOnce(); await mount(<React.StrictMode><AutoProbe identity={{}} read={read} /></React.StrictMode>); expect(read).toHaveBeenCalledTimes(2); });
  it('pending blocks scheduling until released; unmount before dispatch reads zero', async () => { const read = vi.fn(); await mount(<AutoProbe identity='one' pending read={read} />); expect(read).not.toHaveBeenCalled(); await mount(<AutoProbe identity='one' read={read} />); expect(read).toHaveBeenCalledOnce(); host.render(<AutoProbe identity='two' read={read} />); host.unmount(); await flush(); expect(read).toHaveBeenCalledOnce(); });
  it('common feedback hides manual result action and failure retains unknown plus safe reload', async () => { const own = createOperationController({ kind: 'package_create', key: 'original_v412_key' }, getWebSession()); own.dispatch(); own.fail(); const read = vi.fn().mockRejectedValue(Error('failure')); const reconcile = () => own.confirm(read); await mount(<OperationFeedback state='unknown' operationIdentity={own} onConfirmResult={reconcile} />); expect(read).toHaveBeenCalledOnce(); expect(own.state).toBe('unknown'); expect(text()).toContain('處理結果尚未確認，請查看紀錄，勿重複送出。'); expect(button('確認送出結果')).toBeUndefined(); expect(button('重新整理')).toBeTruthy(); });
  it('financial receipt failure never approves; only matching event can confirm', async () => { const own = createFinancialAttempt({ id: 5, key: 'financial_test_original', eventType: 'APPROVED' }, getWebSession()); own.dispatch(); own.fail(Error('lost')); await own.confirm(async () => ({ state: 'confirmed', proofEventId: 8, eventType: 'REJECTED' })); expect(own.state).toBe('unknown'); await own.confirm(async () => { throw Error('read'); }); expect(own.state).toBe('unknown'); });
});
async function submitCheckout() { const checkbox = nodes().find((n: any) => n.type === 'input' && n.props.type === 'checkbox'); checkbox.props.onChange({ target: { checked: true } }); host.flush(); const form = nodes().find((n: any) => n.type === 'form'); form.props.onSubmit({ preventDefault: vi.fn() }); host.flush(); await vi.waitFor(async () => { await flush(); expect(h.checkout).toHaveBeenCalledOnce(); }); await flush(); }
describe('V412 actual Checkout original operations', () => {
  it('keeps explicit financial/price review and one submit, not automatic writes on mount', async () => { await mount(<CheckoutContent />); expect(h.checkout).not.toHaveBeenCalled(); expect(button('確認訂單・銀行轉帳').props.disabled).toBe(true); await submitCheckout(); expect(h.checkout).toHaveBeenCalledOnce(); expect(h.navigate).toHaveBeenCalledWith('/mall/orders/9'); });
  it.each(['unconfirmed', 'failure', 'confirmed'])('lost response triggers exactly one original checkout read: %s', async outcome => {
    h.checkout.mockRejectedValue(Error('lost')); const read = h.utils.client.operationResults.get.query; if (outcome === 'failure') read.mockRejectedValue(Error('read')); if (outcome === 'confirmed') read.mockResolvedValue({ state: 'confirmed', resourceType: 'mall_order', resourceIds: [9] });
    saveOperationIndex(11, { kind: 'mall_proof', paymentId: 81, key: 'unrelated_proof_original', action: 'SUBMITTED' }); await mount(<CheckoutContent />); await submitCheckout(); const key = h.checkout.mock.calls[0][0].idempotencyKey;
    calledOnceWith(read, { kind: 'mall_checkout', key }); expect(h.checkout).toHaveBeenCalledOnce(); expect(button('確認送出結果')).toBeUndefined(); expect(button('確認訂單・銀行轉帳')).toBeUndefined();
    for (let i = 0; i < 3; i++) await mount(<CheckoutContent />); expect(read).toHaveBeenCalledOnce(); expect(loadDirectReceiptIndex(11, 'mall_proof', 81)).not.toBeNull();
    if (outcome === 'confirmed') expect(h.navigate).toHaveBeenCalledWith('/mall/orders/9'); else { expect(h.navigate).not.toHaveBeenCalled(); expect(text()).toContain('查無不代表未成立'); expect(loadOperationIndex(11)?.key).toBe(key); }
  });
  it.each(['account', 'unmount'])('late recovered checkout receipt cannot navigate after %s', async kind => { const gate = deferred<any>(); saveOperationIndex(11, { kind: 'mall_checkout', key: 'checkout_original' }); h.utils.client.operationResults.get.query.mockReturnValue(gate.promise); await mount(<CheckoutContent />); expect(h.checkout).not.toHaveBeenCalled(); if (kind === 'account') await resetWebSession(22); else host.unmount(); gate.resolve({ state: 'confirmed', resourceType: 'mall_order', resourceIds: [9] }); await flush(); expect(h.navigate).not.toHaveBeenCalled(); expect(h.utils.client.operationResults.get.query).toHaveBeenCalledOnce(); });
});
async function fillBatch() { for (let i = 1; i <= 3; i++) { nodes().find((n: any) => n.props['aria-label'] === `第 ${i} 筆商品名稱`).props.onChange({ target: { value: `合成商品${i}` } }); host.flush(); const row = nodes().find((n: any) => n.props['aria-label'] === `第 ${i} 筆預報`); const expand = row.children[0].children.find((n: any) => n.type === 'button'); if (expand) { expand.props.onClick(); host.flush(); } }
  // Input presentation stand-in forwards the real product onChange; no operation callbacks manufactured.
  for (let i = 1; i <= 3; i++) { let image = nodes().find((n: any) => n.type === 'image-upload' && n.props.label === `第 ${i} 筆商品照片（必填）`); if (!image) { const toggles = nodes().filter((n: any) => n.type === 'button' && ['展開詳細', '展開'].includes(nodeText(n))); toggles[0]?.props.onClick(); host.flush(); image = nodes().find((n: any) => n.type === 'image-upload' && n.props.label === `第 ${i} 筆商品照片（必填）`); } expect(image).toBeTruthy(); image.props.onChange([`https://fixture.invalid/${i}.png`]); host.flush(); }
}
describe('V412 actual batch original row read', () => {
  it('unknown row reads once while batch lock holds; no row write resubmit', async () => {
    h.create.mockRejectedValueOnce(Error('lost')).mockResolvedValue({ id: 8 }); h.utils.operationResults.get.fetch.mockResolvedValue({ state: 'unconfirmed' }); await mount(<BatchPrealertForm open onOpenChange={vi.fn()} />); await fillBatch(); const form = nodes().find((n: any) => n.type === 'form'); form.props.onSubmit({ preventDefault: vi.fn() }); await flush();
    expect(h.create).toHaveBeenCalledTimes(3); const key = h.create.mock.calls[0][0].operationKey; calledOnceWith(h.utils.operationResults.get.fetch, { kind: 'package_create', key }, { staleTime: 0, retry: false }); expect(text()).toContain('結果待確認'); expect(text()).not.toContain('確認第 1 筆送出結果'); form.props.onSubmit({ preventDefault: vi.fn() }); await flush(); expect(h.create).toHaveBeenCalledTimes(3); expect(h.utils.operationResults.get.fetch).toHaveBeenCalledOnce();
  });
});

async function financialReady() {
  await mount(<ShipmentReviewPanel id={5} onChanged={vi.fn()} />);
  expect(h.utils.client.admin.shipments.updateStatus.mutate).not.toHaveBeenCalled();
  click(button('審核通過')); await flush(); expect(button('確認本輪核款').props.disabled).toBe(true);
  const ack = nodes().find((n: any) => n.type === 'input' && n.props.type === 'checkbox');
  ack.props.onChange({ target: { checked: true } }); host.flush(); await flush();
  return button('確認本輪核款');
}
describe('V412 real financial review remains deliberate and original-scoped', () => {
  it('approval still requires bank/proof acknowledgement and exact revision/event identity, rapid click writes once', async () => {
    const send = await financialReady(); click(send); send.props.onClick(); await flush();
    const write = h.utils.client.admin.shipments.updateStatus.mutate;
    expect(write).toHaveBeenCalledOnce(); expect(write.mock.calls[0][0]).toMatchObject({ id: 5, status: 'PENDING', expectedRevision: 2, proofReview: { expectedRevision: 2, expectedProofEventId: 11 } });
    expect(text()).toContain('發票結果請另行核對'); expect(h.utils.client.admin.shipments.proofReceipt.query).not.toHaveBeenCalled();
  });
  it.each(['failure', 'mismatch', 'confirmed'])('financial unknown reconciles original receipt once without another approval: %s', async outcome => {
    const api = h.utils.client.admin.shipments; api.updateStatus.mutate.mockRejectedValue(Error('lost'));
    if (outcome === 'failure') api.proofReceipt.query.mockRejectedValue(Error('read'));
    if (outcome === 'mismatch') api.proofReceipt.query.mockResolvedValue({ state: 'confirmed', eventType: 'REJECTED', proofEventId: 21 });
    if (outcome === 'confirmed') api.proofReceipt.query.mockResolvedValue({ state: 'confirmed', eventType: 'APPROVED', proofEventId: 21 });
    click(await financialReady()); await flush(); const key = api.updateStatus.mutate.mock.calls[0][0].proofReview.operationKey;
    calledOnceWith(api.proofReceipt.query, { id: 5, key }); expect(api.updateStatus.mutate).toHaveBeenCalledOnce(); expect(button('確認送出結果')).toBeUndefined();
    for (let i = 0; i < 3; i++) await mount(<ShipmentReviewPanel id={5} onChanged={vi.fn()} />); expect(api.proofReceipt.query).toHaveBeenCalledOnce();
    if (outcome === 'confirmed') expect(text()).toContain('已查到本次原操作回執'); else { expect(text()).toContain('尚未確認'); expect(button('審核通過').props.disabled).toBe(true); }
    expect(text()).not.toContain('電子發票已開立');
  });
  it.each(['unmount', 'account'])('late financial receipt cannot call completion after %s', async kind => {
    const api = h.utils.client.admin.shipments; const gate = deferred<any>(); const done = vi.fn(); api.updateStatus.mutate.mockRejectedValue(Error('lost')); api.proofReceipt.query.mockReturnValue(gate.promise);
    await financialReady(); await mount(<ShipmentReviewPanel id={5} onChanged={done} />); click(button('確認本輪核款')); await flush();
    if (kind === 'account') await resetWebSession(22); else host.unmount(); gate.resolve({ state: 'confirmed', eventType: 'APPROVED', proofEventId: 21 }); await flush(); expect(done).not.toHaveBeenCalled(); expect(api.updateStatus.mutate).toHaveBeenCalledOnce();
  });
});
describe('V412 additional actual batch reconciliation safety', () => {
  it.each(['confirmed', 'failure'])('batch original receipt %s keeps completed rows non-resubmittable', async outcome => {
    h.create.mockRejectedValueOnce(Error('lost')).mockResolvedValue({ id: 8 });
    if (outcome === 'failure') h.utils.operationResults.get.fetch.mockRejectedValue(Error('read')); else h.utils.operationResults.get.fetch.mockResolvedValue({ state: 'confirmed', resourceType: 'package', resourceIds: [8] });
    await mount(<BatchPrealertForm open onOpenChange={vi.fn()} />); await fillBatch(); nodes().find((n: any) => n.type === 'form').props.onSubmit({ preventDefault: vi.fn() }); await flush();
    expect(h.create).toHaveBeenCalledTimes(3); expect(h.utils.operationResults.get.fetch).toHaveBeenCalledOnce(); if (outcome === 'confirmed') expect(text()).toMatch(/已完成\s+3\s+筆/); else expect(text()).toContain('結果待確認');
  });
  it.each(['pending', 'account', 'unmount'])('batch automatic read keeps lock and guards %s', async kind => {
    const gate = deferred<any>(); h.create.mockRejectedValueOnce(Error('lost')).mockResolvedValue({ id: 8 }); h.utils.operationResults.get.fetch.mockReturnValue(gate.promise);
    await mount(<BatchPrealertForm open onOpenChange={vi.fn()} />); await fillBatch(); const form = nodes().find((n: any) => n.type === 'form'); form.props.onSubmit({ preventDefault: vi.fn() }); await flush(); form.props.onSubmit({ preventDefault: vi.fn() }); await flush();
    expect(h.create).toHaveBeenCalledOnce(); expect(h.utils.operationResults.get.fetch).toHaveBeenCalledOnce();
    if (kind === 'account') { await resetWebSession(22); await mount(<BatchPrealertForm open onOpenChange={vi.fn()} />); } else if (kind === 'unmount') host.unmount();
    gate.resolve({ state: 'confirmed', resourceType: 'package', resourceIds: [8] }); await flush();
    expect(h.create).toHaveBeenCalledTimes(kind === 'pending' ? 3 : 1); if (kind !== 'pending') expect(text()).not.toContain('已完成 3 筆');
  });
});

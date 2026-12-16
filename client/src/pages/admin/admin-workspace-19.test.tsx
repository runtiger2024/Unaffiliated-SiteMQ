import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { invoiceAdjustmentRestriction, legacyInvoiceDraftDirty } from '@/components/admin/workspace-19-invoice-policy';

const h = vi.hoisted(() => ({ client: null as any }));
vi.mock('@/lib/trpc', () => ({ trpc: { useUtils: () => ({ client: h.client }) } }));
vi.mock('@/components/UiText', () => ({ UiText: ({ fallback }: any) => <>{fallback}</> }));
vi.mock('@/components/AdminDashboardLayout', () => ({ default: ({ children }: any) => <main>{children}</main> }));
vi.mock('@/components/ui/button', () => ({ Button: ({ busy, variant: _v, children, ...props }: any) => <button {...props} disabled={!!busy || props.disabled}>{children}</button> }));
vi.mock('@/components/ui/input', () => ({ Input: (props: any) => <input {...props} /> }));
vi.mock('@/components/ui/textarea', () => ({ Textarea: (props: any) => <textarea {...props} /> }));
vi.mock('@/components/ui/card', () => ({ Card: 'div', CardContent: 'div' }));
vi.mock('@/components/ui/badge', () => ({ Badge: ({ variant: _v, ...props }: any) => <span {...props} /> }));
vi.mock('@/components/ui/label', () => ({ Label: 'label' }));
vi.mock('@/components/ui/dialog', () => ({ Dialog: ({ open, children }: any) => open ? <section role="dialog">{children}</section> : null, DialogContent: 'div', DialogHeader: 'div', DialogTitle: 'h2', DialogFooter: 'div' }));
vi.mock('@/components/StatusBadge', () => ({ PaginationBar: ({ page, onPageChange }: any) => <div><span>頁次 {page}</span><button onClick={() => onPageChange(page + 1)}>下一頁</button></div> }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), info: vi.fn(), error: vi.fn() } }));
// Feedback's browser-timer boundary is replaced by a user-triggered original lookup; financial attempts stay real.
vi.mock('@/components/OperationFeedback', () => ({ ReadFreshness: () => null, OperationFeedback: ({ state, onConfirmResult, onViewRecord, successLabel }: any) => <div role="status">{state === 'succeeded' ? successLabel : state}{state === 'unknown' && <button onClick={onConfirmResult}>測試查原操作結果</button>}<button onClick={onViewRecord}>查看紀錄</button></div> }));
import AdminInvoices from './AdminInvoices';
import { InvoiceReviewPanel } from './v402WF/InvoiceReviewPanel';
import { MallInvoiceOriginalActions } from './v402WF/MallInvoiceOriginalActions';
import { resetWebSession } from '@/lib/v402W0/session';

// Minimal deterministic DOM host for the project's existing ReactDOM dependency.
// This exercises actual React hooks, effects, reconciliation and mounted node identity; it is not a browser/Radix test.
class HostNode {
  namespaceURI = 'http://www.w3.org/1999/xhtml'; parentNode: HostNode | null = null; childNodes: HostNode[] = [];
  attributes: Record<string, string> = {}; style = { setProperty() {}, removeProperty() {} };
  nodeValue: string | null = null; nodeName: string; tagName: string; value = ''; checked = false; disabled = false;
  constructor(name: string, public nodeType: number, public ownerDocument: any) { this.nodeName = this.tagName = name.toUpperCase(); }
  get firstChild(): HostNode | null { return this.childNodes[0] ?? null; }
  get lastChild(): HostNode | null { return this.childNodes.at(-1) ?? null; }
  get nextSibling(): HostNode | null { const s = this.parentNode?.childNodes ?? []; return s[s.indexOf(this) + 1] ?? null; }
  get textContent(): string { return this.nodeType === 3 ? this.nodeValue ?? '' : this.childNodes.map(c => c.textContent).join(''); }
  set textContent(value: string) { this.childNodes.forEach(c => { c.parentNode = null; }); this.childNodes = []; if (value) this.appendChild(this.ownerDocument.createTextNode(value)); }
  appendChild(c: HostNode) { c.parentNode?.removeChild(c); c.parentNode = this; this.childNodes.push(c); return c; }
  removeChild(c: HostNode) { this.childNodes.splice(this.childNodes.indexOf(c), 1); c.parentNode = null; return c; }
  insertBefore(c: HostNode, before: HostNode) { c.parentNode?.removeChild(c); c.parentNode = this; this.childNodes.splice(this.childNodes.indexOf(before), 0, c); return c; }
  setAttribute(n: string, v: unknown) { this.attributes[n] = String(v); }
  removeAttribute(n: string) { delete this.attributes[n]; }
  getAttribute(n: string) { return this.attributes[n] ?? null; }
  addEventListener() {} removeEventListener() {} focus() { this.ownerDocument.activeElement = this; }
  contains(n: HostNode): boolean { return n === this || this.childNodes.some(c => c.contains(n)); }
  getRootNode(): HostNode { return this.parentNode?.getRootNode() ?? this; }
  get options() { return this.childNodes.filter(n => n.tagName === 'OPTION'); }
}
let root: Root, host: HostNode, win: any, errors: unknown[];
const nodes = (n = host): HostNode[] => [n, ...n.childNodes.flatMap(c => nodes(c))];
const props = (n: HostNode): any => (n as any)[Object.keys(n).find(k => k.startsWith('__reactProps$'))!];
const visible = (n: HostNode): boolean => props(n)?.hidden !== true && (!n.parentNode || visible(n.parentNode));
const button = (label: string, includeHidden = false) => { const n = nodes().find(n => n.tagName === 'BUTTON' && n.textContent === label && (includeHidden || visible(n))); expect(n, label).toBeTruthy(); return n!; };
const field = (label: string) => { const n = nodes().find(n => props(n)?.['aria-label'] === label); expect(n, label).toBeTruthy(); return n!; };
const flush = async () => { for (let i = 0; i < 36; i++) await Promise.resolve(); };
const draw = async (element: React.ReactNode) => { await act(async () => { root.render(element); await flush(); }); };
const press = async (label: string) => { const n = button(label); expect(props(n).disabled).not.toBe(true); await act(async () => { await props(n).onClick(); await flush(); }); };
const change = async (label: string, value: string) => { await act(async () => { props(field(label)).onChange({ target: { value } }); await flush(); }); };
const panel = (id: string) => nodes().find(n => props(n)?.['data-admin-work-panel'] === id)!;
const writes = () => Object.values(h.client.admin.invoices).filter((v: any) => v.mutate).reduce((sum, v: any) => sum + v.mutate.mock.calls.length, 0);
const review = (overrides: any = {}) => ({ invoiceId: 7, business: 'LEGACY', status: 'error', invoiceNumber: null, invoiceDate: null,
  originalFace: { orderKey: 'LOCAL-7', buyerIdentifier: null, buyerName: '本機會員', buyerEmail: 'test@example.invalid', totalAmount: '100.00', salesAmount: '100.00', taxAmount: '0.00', items: [{ description: '理貨費', quantity: 1, unitPrice: 100, amount: 100 }] },
  paymentBasis: [{ id: 3, amount: '100.00', status: 'APPROVED', reviewedAt: null }], differences: ['歷史發票需交接'], originalIntentState: null,
  expectedOrderRevision: null, expectedIntentRevision: null, expectedUpdatedAt: '2026-12-16T00:00:00.000Z', reviewDigest: 'a'.repeat(64), expectedReviewRevision: 0,
  history: [{ id: 1, createdAt: '2026-12-15T00:00:00.000Z', details: { action: 'HANDOFF', result: 'RECORDED', reason: '原核對紀錄' } }], historyComplete: false, allowedActions: ['HANDOFF'], ...overrides });
const invoice = { id: 7, orderNo: 'LOCAL-7', status: 'issued', invoiceNumber: 'AB12345678', totalAmount: '100.00', salesAmount: '100.00', taxAmount: '0.00', buyerName: '本機會員', buyerIdentifier: null, buyerEmail: 'test@example.invalid', invoiceDate: null, items: [] };
const deferred = () => { let resolve!: (v: any) => void; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; };
beforeEach(async () => {
  const memory = new Map<string, string>(); vi.stubGlobal('sessionStorage', { getItem: (k: string) => memory.get(k) ?? null, setItem: (k: string, v: string) => memory.set(k, v), removeItem: (k: string) => memory.delete(k) });
  const doc: any = { nodeType: 9, activeElement: null, addEventListener() {}, removeEventListener() {} };
  doc.createElement = (n: string) => new HostNode(n, 1, doc); doc.createElementNS = (_ns: string, n: string) => doc.createElement(n); doc.createTextNode = (v: string) => { const n = new HostNode('#text', 3, doc); n.nodeValue = v; return n; };
  doc.documentElement = doc.createElement('html'); doc.body = doc.createElement('body'); doc.documentElement.appendChild(doc.body);
  win = { document: doc, HTMLElement: HostNode, Node: HostNode, HTMLIFrameElement: class {}, addEventListener() {}, removeEventListener() {}, confirm: vi.fn(() => true) }; doc.defaultView = win;
  vi.stubGlobal('window', win); vi.stubGlobal('document', doc); vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); vi.stubGlobal('fetch', vi.fn(() => { throw Error('NETWORK_FORBIDDEN'); }));
  await resetWebSession(11); errors = []; vi.spyOn(console, 'error').mockImplementation((...args) => { errors.push(args); });
  h.client = { admin: { invoices: { list: { query: vi.fn(async () => ({ data: [invoice], total: 41 })) }, getById: { query: vi.fn(async () => invoice) }, stats: { query: vi.fn(async () => ({ issued: 1, error: 0, monthCount: 1, monthAmount: 100, totalAmount: 100 })) }, allowances: { query: vi.fn(async () => [{ id: 2, allowanceNumber: 'A-OLD', amount: '10.00' }]) }, review: { query: vi.fn(async () => review()) }, recordReview: { mutate: vi.fn(async () => ({ success: true, operation: { outcome: 'APPLIED', applied: true, nextAction: 'VIEW' } })) }, issue: { mutate: vi.fn(async () => ({ success: true, invoiceNumber: 'AB12345678' })) }, void: { mutate: vi.fn(async () => ({ success: true })) }, allowance: { mutate: vi.fn(async () => ({ success: true, allowanceNumber: 'A-NEW' })) }, mallState: { query: vi.fn() }, retry: { mutate: vi.fn() }, retryMallSameKey: { mutate: vi.fn() } } } };
  host = doc.createElement('div'); doc.body.appendChild(host); root = createRoot(host as unknown as Element);
});
afterEach(async () => { await act(async () => root.unmount()); expect(errors).toEqual([]); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('發票工作區條件與草稿純函式', () => {
  it('受限商城、集運、未知、未提供capability不開放一般調整', () => {
    expect(invoiceAdjustmentRestriction(review({ business: 'MALL' }))).toContain('商城');
    expect(invoiceAdjustmentRestriction(review({ business: 'SHIPMENT' }))).toContain('海快');
    expect(invoiceAdjustmentRestriction(review())).toContain('待確認');
    expect(invoiceAdjustmentRestriction(review({ status: 'issued', invoiceNumber: 'AB12345678', allowedActions: [] }))).toContain('條件');
    expect(invoiceAdjustmentRestriction(review({ status: 'issued', invoiceNumber: 'AB12345678', allowedActions: ['VIEW_ORIGINAL'] }))).toBeNull();
  });
  it('純閱讀與初始折讓金額不誤判dirty，實際輸入才提醒', () => {
    const row = [{ description: '折讓', quantity: 1, unitPrice: 100, amount: 100 }];
    const values = { issueForm: { orderId: '', amount: '' }, reason: '', items: row, initialItems: row };
    expect(legacyInvoiceDraftDirty('allowance', values)).toBe(false);
    expect(legacyInvoiceDraftDirty('allowance', { ...values, items: [] })).toBe(true);
    expect(legacyInvoiceDraftDirty('issue', { ...values, issueForm: { orderId: 'LOCAL-7' } })).toBe(true);
  });
});
describe('發票管理真ReactDOM工作接線', () => {
  it('先搜尋原票，選案整頁只顯示選中內容，返回保留搜尋與頁次，不mutation', async () => {
    await draw(<AdminInvoices />); await change('搜尋發票紀錄', 'LOCAL-7'); await press('下一頁');
    await press('核對與處理'); expect(nodes().some(n => props(n)?.['data-admin-record'] === true)).toBe(true);
    expect(nodes().some(n => props(n)?.role === 'dialog')).toBe(false);
    expect(props(panel('review')).hidden).toBe(false); expect(props(panel('face')).hidden).toBe(true); expect(props(panel('face')).inert).toBe(true);
    await press('原票面'); expect(props(panel('review')).hidden).toBe(true); expect(props(panel('face')).hidden).toBe(false);
    await press('原單與核款'); await press('核對與折讓歷史'); expect(panel('history').textContent).toContain('A-OLD');
    await press('作廢'); expect(panel('void').textContent).toContain('須先確認');
    await press('返回清單'); expect(props(field('搜尋發票紀錄')).value).toBe('LOCAL-7'); expect(host.textContent).toContain('頁次 2');
    expect(win.confirm).not.toHaveBeenCalled(); expect(writes()).toBe(0);
    await press('待核對發票'); expect(h.client.admin.invoices.list.query).toHaveBeenLastCalledWith({ page: 1, limit: 20, status: 'error', search: 'LOCAL-7' });
  });
  it('核對草稿跨票面與歷史保留同一DOM；只明確二次確認保存原CAS', async () => {
    await draw(<InvoiceReviewPanel invoiceId={7} onChanged={vi.fn()} onBack={vi.fn()} />);
    const input = field('發票核對原因'); await change('發票核對原因', '核對後交接');
    const checkbox = nodes().find(n => n.tagName === 'INPUT' && props(n)?.type === 'checkbox')!;
    await act(async () => { props(checkbox).onChange({ target: { checked: true } }); });
    await press('原票面'); await press('核對與折讓歷史'); await press('核對');
    expect(field('發票核對原因')).toBe(input); expect(props(input).value).toBe('核對後交接'); expect(writes()).toBe(0);
    await press('核對後保存紀錄'); const b = button('確認保存核對紀錄');
    await act(async () => { props(b).onClick(); props(b).onClick(); await flush(); });
    expect(h.client.admin.invoices.recordReview.mutate).toHaveBeenCalledOnce();
    expect(h.client.admin.invoices.recordReview.mutate.mock.calls[0][0]).toMatchObject({ invoiceId: 7, expectedUpdatedAt: review().expectedUpdatedAt, reviewDigest: 'a'.repeat(64), expectedReviewRevision: 0, expectedOrderRevision: null, expectedIntentRevision: null, acknowledged: true, decision: 'HANDOFF', reason: '核對後交接' });
    expect(nodes().filter(n => n.tagName === 'BUTTON' && n.textContent === '確認保存核對紀錄')).toHaveLength(0);
    expect(host.textContent).toContain('未改付款、票面、貨態或發票結果'); expect(writes()).toBe(1);
  });
  it('核對結果未知切工作不丟鎖，離開被擋，查原operationKey而不重送', async () => {
    h.client.admin.invoices.recordReview.mutate.mockRejectedValue(new Error('lost'));
    const onBack = vi.fn(); await draw(<InvoiceReviewPanel invoiceId={7} onChanged={vi.fn()} onBack={onBack} />);
    await change('發票核對原因', '原紀錄核對');
    await act(async () => { props(nodes().find(n => n.tagName === 'INPUT' && props(n)?.type === 'checkbox')!).onChange({ target: { checked: true } }); });
    await press('核對後保存紀錄'); await press('確認保存核對紀錄'); await press('原票面'); await press('核對');
    expect(props(button('返回清單')).disabled).toBe(true); expect(onBack).not.toHaveBeenCalled();
    const operationKey = h.client.admin.invoices.recordReview.mutate.mock.calls[0][0].operationKey;
    h.client.admin.invoices.review.query.mockResolvedValue(review({ history: [{ id: 9, createdAt: '2026-12-16T00:00:00Z', details: { action: 'HANDOFF', result: 'RECORDED', operationKey } }] }));
    await press('測試查原操作結果'); expect(host.textContent).toContain('不是發票配號證據'); expect(writes()).toBe(1);
    expect(props(button('返回清單')).disabled).toBe(false);
  });
  it('一般手動開票整頁二次確認使用原理貨費payload，未知保留表單且不重送', async () => {
    h.client.admin.invoices.issue.mutate.mockResolvedValue({ success: false, status: 'ISSUING', invoiceNumber: null });
    await draw(<AdminInvoices />); await press('手動開立發票'); await change('orderId', 'LOCAL-MANUAL-7'); await change('amount', '100'); await change('buyerName', '本機抬頭');
    expect(writes()).toBe(0); await press('核對後開立發票'); const b = button('確認開立');
    await act(async () => { props(b).onClick(); props(b).onClick(); await flush(); });
    expect(h.client.admin.invoices.issue.mutate).toHaveBeenCalledOnce(); expect(h.client.admin.invoices.issue.mutate).toHaveBeenCalledWith({ orderId: 'LOCAL-MANUAL-7', buyerIdentifier: '', buyerName: '本機抬頭', buyerEmail: '', mainRemark: '', items: [{ description: '理貨費', quantity: 1, unitPrice: 100, amount: 100 }] });
    expect(props(field('orderId')).value).toBe('LOCAL-MANUAL-7'); expect(props(button('返回清單')).disabled).toBe(true); expect(props(button('核對後開立發票')).disabled).toBe(true);
    await press('更新原發票紀錄'); expect(writes()).toBe(1); expect(host.textContent).toContain('查無不代表未送出');
  });
  it('一般原票作廢／折讓草稿各自保留，切工作不送出，原作廢payload不變', async () => {
    h.client.admin.invoices.review.query.mockResolvedValue(review({ status: 'issued', invoiceNumber: 'AB12345678', allowedActions: ['VIEW_ORIGINAL'] }));
    await draw(<AdminInvoices />); await press('核對與處理'); await press('作廢'); await change('發票作廢原因', '原票作廢核對');
    await press('折讓'); await change('發票折讓原因', '原折讓核對'); await change('折讓amount0', '20'); await press('原票面'); await press('作廢');
    expect(props(field('發票作廢原因')).value).toBe('原票作廢核對'); expect(props(field('發票折讓原因')).value).toBe('原折讓核對'); expect(props(field('折讓amount0')).value).toBe(20); expect(writes()).toBe(0);
    await press('核對後作廢發票'); await press('確認作廢'); expect(h.client.admin.invoices.void.mutate).toHaveBeenCalledWith({ id: 7, reason: '原票作廢核對' }); expect(writes()).toBe(1); expect(host.textContent).toContain('發票已作廢');
  });
  it('未保存離開才確認；拒絕離開保留表單', async () => {
    win.confirm.mockReturnValue(false); await draw(<AdminInvoices />); await press('手動開立發票'); await press('返回清單'); expect(win.confirm).not.toHaveBeenCalled();
    await press('手動開立發票'); await change('orderId', 'LOCAL-DRAFT'); await press('返回清單'); expect(win.confirm).toHaveBeenCalledOnce(); expect(props(field('orderId')).value).toBe('LOCAL-DRAFT'); expect(writes()).toBe(0);
  });
  it('折讓原payload與票面互相獨立，未知只讀確切原票且不解除鎖', async () => {
    h.client.admin.invoices.review.query.mockResolvedValue(review({ status: 'issued', invoiceNumber: 'AB12345678', allowedActions: ['VIEW_ORIGINAL'] }));
    h.client.admin.invoices.allowance.mutate.mockResolvedValue({ success: false, allowanceNumber: null });
    await draw(<AdminInvoices />); await press('核對與處理'); await press('折讓'); await change('發票折讓原因', '原折讓依據'); await change('折讓amount0', '20');
    await press('核對後開立折讓'); await press('確認開立折讓');
    expect(h.client.admin.invoices.allowance.mutate).toHaveBeenCalledWith({ invoiceId: 7, items: [{ description: '折讓', quantity: 1, unitPrice: 100, amount: 20 }], reason: '原折讓依據' });
    expect(h.client.admin.invoices.getById.query).toHaveBeenCalledWith({ id: 7 }); await press('原票面'); expect(panel('face').textContent).toContain('含稅：NT$ 100'); await press('折讓'); expect(props(field('折讓amount0')).value).toBe(20);
    await press('更新原發票紀錄'); expect(props(button('返回清單')).disabled).toBe(true); expect(writes()).toBe(1);
  });
  it('商城雙版本不符保持封閉，切換開立／作廢／折讓不發出mutation', async () => {
    h.client.admin.invoices.review.query.mockResolvedValue(review({ business: 'MALL', originalFace: { ...review().originalFace, orderKey: 'MALL-7' }, differences: [], allowedActions: ['VIEW_ORIGINAL', 'HANDOFF'], originalIntentState: 'NOT_SENT', expectedOrderRevision: 5, expectedIntentRevision: 3 }));
    h.client.admin.invoices.mallState.query.mockResolvedValue({ orderId: 7, invoiceId: 7, revision: 99, invoiceStatus: 'ISSUING', intentState: 'NOT_SENT', intentRevision: 3 });
    await draw(<InvoiceReviewPanel invoiceId={7} onChanged={vi.fn()} onBack={vi.fn()} />); await press('開立／查原結果'); expect(panel('issue').textContent).toContain('沒有可安全重送條件');
    await press('作廢'); expect(panel('void').textContent).toContain('原商城訂單'); await press('折讓'); expect(panel('allowance').textContent).toContain('原商城訂單'); expect(writes()).toBe(0);
  });
  it('商城原UNKNOWN只查原票id，NOT_SENT保留雙revision且不走手動開票', async () => {
    const data = review({ business: 'MALL', originalFace: { ...review().originalFace, orderKey: 'MALL-7' }, differences: [], allowedActions: ['VIEW_ORIGINAL', 'HANDOFF', 'CONFIRMED'], originalIntentState: 'UNKNOWN', expectedOrderRevision: 5, expectedIntentRevision: 3 });
    h.client.admin.invoices.review.query.mockResolvedValue(data); h.client.admin.invoices.mallState.query.mockResolvedValue({ orderId: 7, invoiceId: 7, revision: 5, invoiceStatus: 'ISSUING', intentState: 'UNKNOWN', intentRevision: 3 }); h.client.admin.invoices.retry.mutate.mockResolvedValue({ success: false, status: 'ISSUING', invoiceNumber: null });
    await draw(<InvoiceReviewPanel invoiceId={7} onChanged={vi.fn()} onBack={vi.fn()} />); await press('開立／查原結果'); await press('核對原發票結果'); await press('原票面'); await press('開立／查原結果'); expect(h.client.admin.invoices.retry.mutate).toHaveBeenCalledWith({ id: 7 }); expect(h.client.admin.invoices.retryMallSameKey.mutate).not.toHaveBeenCalled(); expect(h.client.admin.invoices.issue.mutate).not.toHaveBeenCalled(); expect(props(button('返回清單')).disabled).toBe(true);
    await act(async () => root.unmount()); host.textContent = ''; root = createRoot(host as unknown as Element);
    h.client.admin.invoices.review.query.mockResolvedValue({ ...data, originalIntentState: 'NOT_SENT' }); h.client.admin.invoices.mallState.query.mockResolvedValue({ orderId: 7, invoiceId: 7, revision: 5, invoiceStatus: 'ISSUING', intentState: 'NOT_SENT', intentRevision: 3 }); h.client.admin.invoices.retryMallSameKey.mutate.mockResolvedValue({ status: 'ISSUED', invoiceNumber: 'AB12345678' });
    await draw(<MallInvoiceOriginalActions invoiceId={7} onChanged={vi.fn()} />); await change('原發票同 key 重送原因', '原申請核對'); await act(async () => { props(nodes().find(n => n.tagName === 'INPUT' && props(n)?.type === 'checkbox')!).onChange({ target: { checked: true } }); }); await press('核對後同 key 重送'); await press('確認同 key 重送原申請'); expect(h.client.admin.invoices.retryMallSameKey.mutate).toHaveBeenCalledWith({ orderId: 7, expectedRevision: 5, expectedIntentRevision: 3, reason: '原申請核對' }); expect(h.client.admin.invoices.issue.mutate).not.toHaveBeenCalled();
  });
  it('session切換後晚回覆不得發表舊操作或更新新帳號', async () => {
    const d = deferred(); h.client.admin.invoices.issue.mutate.mockReturnValue(d.promise);
    await draw(<AdminInvoices />); await press('手動開立發票'); await change('orderId', 'LOCAL-OLD'); await change('amount', '100'); await press('核對後開立發票');
    await act(async () => { props(button('確認開立')).onClick(); await flush(); }); await act(async () => { await resetWebSession(22); d.resolve({ success: true, invoiceNumber: 'AB12345678' }); await flush(); });
    expect(host.textContent).not.toContain('已確認原發票號碼'); expect(h.client.admin.invoices.issue.mutate).toHaveBeenCalledOnce(); expect(writes()).toBe(1);
  });
});

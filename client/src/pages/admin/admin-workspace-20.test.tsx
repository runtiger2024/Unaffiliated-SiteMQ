import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createRequire } from 'node:module';
const { parseFragment } = createRequire(import.meta.url)('../../../../node_modules/.pnpm/parse5@7.3.0/node_modules/parse5/dist/cjs/index.js') as { parseFragment: (source: string) => any };
import { AdminRecordShell } from '@/components/admin/AdminWorkspaces';
import { TransferReviewSections, transferProofUrl, transferWorkspaceState, type TransferReviewWork } from '@/components/admin/workspace-20-review';
import AdminTransfers, { ShipmentProofTab, BankTransferTab, OnlinePaymentTab } from './AdminTransfers';
import { ShipmentReviewPanel } from './v402WF/ShipmentReviewPanel';
import { TransferReviewPanel } from './v402WF/TransferReviewPanel';
import { createFinancialAttempt, decimalLabel } from './v402WF/financeState';

const harness = vi.hoisted(() => ({
  reads: [] as { key: string; enabled: boolean }[],
  retained: null as any,
  canonical: false,
  failure: false,
  pending: false,
  mutate: vi.fn(),
  shipmentList: vi.fn(),
  transferList: vi.fn(),
  memberRead: vi.fn(),
  receiptRead: vi.fn(),
  callbacks: vi.fn(),
}));
const history = [{ id: 81, eventType: 'SUBMITTED', createdAt: '2026-12-15T01:00:00Z', customerReason: '原歷史內容' }];
const shipment = { id: 10, shipmentNo: 'S-10', totalCost: '1250.00', revision: 4, userId: 2, userMemberNo: 'P-002', userName: '測試會員', status: 'AWAITING_REVIEW', paymentMethod: 'TRANSFER', completedAt: null, paymentProof: 'https://fixture.test/proof.jpg', paymentProofUploadedAt: '2026-12-15T01:00:00Z', proofReview: { displayState: 'WAITING_REVIEW', proofEventId: 81, submittedAt: '2026-12-15T01:00:00Z', history } };
const transfer = { id: 7, userId: 2, paymentId: 1, amount: '1250.00', status: 'reviewing', accountLast5: '12345', bankName: '測試銀行', reviewedAt: null, transferDate: null, revision: 4, shipmentId: 10, receiptImageUrl: 'https://fixture.test/bank.jpg', proofScope: 'BANK_TRANSFER', reviewEntry: 'TRANSFER_CAS', expectedTransfer: { status: 'reviewing', receiptImageUrl: 'https://fixture.test/bank.jpg', reviewedAt: null, updatedAt: '2026-12-15T01:00:00Z' }, proofReview: { displayState: 'WAITING_REVIEW', proofEventId: 81, history } };

vi.mock('@/components/UiText', () => ({ UiText: ({ id, fallback }: any) => <span data-ui-text={id}>{fallback}</span> }));
vi.mock('@/components/AdminDashboardLayout', () => ({ default: ({ children }: any) => <main>{children}</main> }));
vi.mock('@/components/RecoverableSection', () => ({ RecoverableSection: ({ children }: any) => <div>{children}</div> }));
vi.mock('@/lib/v402W0/session', () => ({ getWebSession: () => ({ accountId: 90, epoch: 3 }), isCurrentWebSession: () => true, registerWebSessionCleaner: () => () => {} }));
vi.mock('./v402WF/financeState', async importOriginal => {
  const original = await importOriginal<any>();
  return { ...original, retainedFinancialAttempt: () => harness.retained };
});
vi.mock('@/lib/trpc', () => ({ trpc: { useUtils: () => ({ client: { admin: {
  badgeCounts: { query: vi.fn(async () => ({})) },
  shipments: { list: { query: harness.shipmentList }, getById: { query: vi.fn(async () => shipment) }, updateStatus: { mutate: harness.mutate }, proofReceipt: { query: harness.receiptRead } },
  transfers: { list: { query: harness.transferList }, getById: { query: vi.fn(async () => transfer) }, approve: { mutate: harness.mutate }, reject: { mutate: harness.mutate }, transferReceipt: { query: harness.receiptRead } },
  users: { getById: { query: harness.memberRead } },
} } }) } }));
vi.mock('./v402WF/useFinancialRead', () => ({ useFinancialRead: (key: string, read: () => Promise<unknown>, enabled = true) => {
  harness.reads.push({ key, enabled });
  if (enabled) void read();
  let value: any = {};
  if (key.startsWith('shipment-proof:')) value = shipment;
  else if (key.startsWith('transfer-original-shipment:')) value = enabled ? shipment : undefined;
  else if (key.startsWith('transfer-review:')) value = { ...transfer, ...(harness.canonical ? { reviewEntry: 'SHIPMENT_CANONICAL', proofScope: 'SHIPMENT' } : {}) };
  else if (key.startsWith('transfer-member:')) value = { id: 2, memberNo: 'P-002', name: '測試會員' };
  else if (key.startsWith('bank:')) value = { data: [transfer], total: 1 };
  else if (key.startsWith('proof-list:') || key.startsWith('online:')) value = { data: [shipment], total: 1 };
  return { value, reload: vi.fn(async () => true), scope: { accountId: 90, epoch: 3 }, fullKey: `90:3:${key}`, hasConfirmedData: true, failureKind: harness.failure ? 'unavailable' : null, pending: harness.pending, lastFetchedAt: '2026-12-15T01:00:00Z' };
} }));

type HtmlNode = { nodeName: string; tagName?: string; value?: string; attrs?: { name: string; value: string }[]; childNodes?: HtmlNode[]; parentNode?: HtmlNode };
const attr = (node: HtmlNode, name: string) => node.attrs?.find(a => a.name === name)?.value;
function all(node: HtmlNode, match: (node: HtmlNode) => boolean): HtmlNode[] { return [...(match(node) ? [node] : []), ...(node.childNodes ?? []).flatMap(child => all(child, match))]; }
const text = (node: HtmlNode): string => node.value ?? (node.childNodes ?? []).map(text).join('');
function visible(node: HtmlNode): boolean { return attr(node, 'hidden') === undefined && attr(node, 'inert') === undefined && (!node.parentNode || visible(node.parentNode)); }
const dom = (markup: string) => parseFragment(markup) as unknown as HtmlNode;
const panels = (root: HtmlNode) => all(root, node => attr(node, 'data-admin-work-panel') !== undefined);

beforeEach(() => {
  vi.clearAllMocks(); harness.reads = []; harness.retained = null; harness.canonical = false; harness.failure = false; harness.pending = false;
  harness.shipmentList.mockResolvedValue({ data: [shipment], total: 1 });
  harness.transferList.mockResolvedValue({ data: [transfer], total: 1 });
  harness.memberRead.mockResolvedValue({ id: 2, memberNo: 'P-002', name: '測試會員' });
});

describe('轉帳對帳單元 20：真 React 呈現與原金融安全', () => {
  it.each(['proof', 'check', 'review', 'result', 'history'] as TransferReviewWork[])('工作 %s 只顯示選中內容，其他內容仍掛載且 inert', active => {
    const root = dom(renderToStaticMarkup(<TransferReviewSections active={active} onSelect={harness.callbacks} proof={<p>憑證圖</p>} check={<p>金額核對</p>} review={<textarea defaultValue="未保存退回原因" />} result={<p>本次結果</p>} history={<p>原歷史</p>} />));
    const sections = panels(root);
    expect(sections).toHaveLength(5);
    expect(sections.filter(visible).map(s => attr(s, 'data-admin-work-panel'))).toEqual([active]);
    expect(sections.filter(s => !visible(s)).every(s => attr(s, 'hidden') !== undefined && attr(s, 'inert') !== undefined)).toBe(true);
    expect(text(root)).toContain('未保存退回原因');
    expect(harness.callbacks).not.toHaveBeenCalled();
    expect(harness.mutate).not.toHaveBeenCalled();
  });

  it('本案工作選擇只回報選中工作，不送款或清理內容', () => {
    const element = TransferReviewSections({ active: 'proof', onSelect: harness.callbacks, proof: '憑證', check: '金額', review: <textarea defaultValue="保留草稿" />, result: '結果', history: '歷史' });
    element.props.onSelect('history');
    expect(harness.callbacks).toHaveBeenCalledWith('history');
    expect(element.props.sections.find((s: any) => s.id === 'review').content.props.defaultValue).toBe('保留草稿');
    expect(harness.mutate).not.toHaveBeenCalled();
  });

  it('三來源使用同一工作選擇且保持原來源內容掛載，查詢不核款', () => {
    const root = dom(renderToStaticMarkup(<AdminTransfers />));
    const sourcePanels = panels(root).filter(s => ['proof', 'bank', 'online'].includes(attr(s, 'data-admin-work-panel') ?? ''));
    expect(sourcePanels).toHaveLength(3);
    expect(sourcePanels.filter(visible).map(s => attr(s, 'data-admin-work-panel'))).toEqual(['proof']);
    expect(text(root)).toContain('銀行轉帳申請');
    expect(text(root)).toContain('線上付款記錄');
    expect(harness.mutate).not.toHaveBeenCalled();
  });

  it('付款憑證搜尋仍走每頁 20 筆待審且有憑證的原清單', () => {
    renderToStaticMarkup(<ShipmentProofTab />);
    expect(harness.shipmentList).toHaveBeenCalledWith({ page: 1, limit: 20, status: 'AWAITING_REVIEW', hasProof: true, search: undefined });
    expect(harness.mutate).not.toHaveBeenCalled();
  });

  it('銀行轉帳維持原狀態、排序、搜尋及分頁契約', () => {
    const root = dom(renderToStaticMarkup(<BankTransferTab />));
    expect(harness.transferList).toHaveBeenCalledWith({ page: 1, limit: 20, status: undefined, sort: 'created_desc', search: undefined });
    expect(all(root, n => n.tagName === 'select').map(n => attr(n, 'aria-label'))).toEqual(['轉帳狀態', '銀行轉帳排序']);
    expect(harness.mutate).not.toHaveBeenCalled();
  });

  it('線上付款僅讀原清單及原集運單連結，沒有核款或退款動作', () => {
    const root = dom(renderToStaticMarkup(<OnlinePaymentTab />));
    expect(harness.shipmentList).toHaveBeenCalledWith({ page: 1, limit: 20, onlinePayment: true, search: undefined });
    const buttonText = all(root, n => n.tagName === 'button').map(text).join(' ');
    expect(buttonText).toContain('查看付款紀錄');
    expect(buttonText).not.toMatch(/核准|核款|退款|退回/);
    expect(all(root, n => n.tagName === 'a').some(n => attr(n, 'href') === '/admin/shipments?id=10')).toBe(true);
    expect(harness.mutate).not.toHaveBeenCalled();
  });

  it('集運案件預設看憑證，摘要保留會員原單金額而歷史另查', () => {
    const root = dom(renderToStaticMarkup(<ShipmentReviewPanel id={10} onChanged={harness.callbacks} />));
    expect(panels(root).filter(visible).map(s => attr(s, 'data-admin-work-panel'))).toEqual(['proof']);
    expect(text(all(root, n => attr(n, 'aria-label') === '本案摘要')[0])).toMatch(/S-10.*P-002.*1,250/s);
    expect(all(root, n => n.tagName === 'img' && attr(n, 'alt') === '目前付款憑證').filter(visible)).toHaveLength(1);
    expect(all(root, n => n.value === '原歷史內容').filter(visible)).toHaveLength(0);
    expect(harness.mutate).not.toHaveBeenCalled();
  });

  it('集運直接選核准仍進原二次確認，未人工勾選不能送出', () => {
    const root = dom(renderToStaticMarkup(<ShipmentReviewPanel id={10} initialDecision="APPROVED" onChanged={harness.callbacks} />));
    expect(panels(root).filter(visible).map(s => attr(s, 'data-admin-work-panel'))).toEqual(['review']);
    const confirmation = all(root, n => n.tagName === 'button' && text(n) === '確認這筆核款')[0];
    expect(attr(confirmation, 'disabled')).toBeDefined();
    expect(all(root, n => attr(n, 'aria-label') === '二次確認核款')).toHaveLength(1);
    expect(harness.mutate).not.toHaveBeenCalled();
  });

  it.each(['pending', 'failed'] as const)('原憑證資料%s時，二次確認仍不可送出', condition => {
    harness.pending = condition === 'pending'; harness.failure = condition === 'failed';
    const root = dom(renderToStaticMarkup(<ShipmentReviewPanel id={10} initialDecision="APPROVED" onChanged={harness.callbacks} />));
    expect(attr(all(root, n => n.tagName === 'button' && text(n) === '確認這筆核款')[0], 'disabled')).toBeDefined();
    expect(harness.mutate).not.toHaveBeenCalled();
  });

  it('銀行案件摘要按原userId查會員，原集運單及金額同畫面可查', () => {
    const root = dom(renderToStaticMarkup(<TransferReviewPanel id={7} onChanged={harness.callbacks} />));
    expect(harness.memberRead).toHaveBeenCalledWith({ id: 2 });
    expect(text(all(root, n => attr(n, 'aria-label') === '本案摘要')[0])).toMatch(/轉帳 #7.*P-002.*測試會員.*1,250/s);
    expect(harness.reads.some(r => r.key === 'transfer-original-shipment:10' && r.enabled)).toBe(true);
    expect(text(all(root, n => attr(n, 'aria-label') === '本案摘要')[0])).toContain('原單應付金額：NT$ 1,250');
    expect(panels(root).filter(visible).map(s => attr(s, 'data-admin-work-panel'))).toEqual(['proof']);
    expect(all(root, n => n.value?.includes('原歷史內容') ?? false).filter(visible)).toHaveLength(0);
    expect(harness.mutate).not.toHaveBeenCalled();
  });

  it('海快沿用唯一集運核款元件，銀行核准及退回不可見', () => {
    harness.canonical = true;
    const root = dom(renderToStaticMarkup(<TransferReviewPanel id={7} onChanged={harness.callbacks} />));
    expect(harness.reads.some(r => r.key === 'shipment-proof:10')).toBe(true);
    expect(panels(root).filter(visible).map(s => attr(s, 'data-admin-work-panel'))).toEqual(['proof']);
    const visibleButtons = all(root, n => n.tagName === 'button').filter(visible).map(text);
    expect(visibleButtons).not.toContain('核准這筆轉帳');
    expect(visibleButtons).not.toContain('退回這筆轉帳');
    expect(harness.mutate).not.toHaveBeenCalled();
  });

  it.each(['shipment', 'transfer'])('恢復 %s UNKNOWN 只顯示原結果查詢，不再次送出', kind => {
    const own = createFinancialAttempt({ id: kind === 'shipment' ? 10 : 7, key: 'original_key_001', eventType: 'APPROVED' }, { accountId: 90, epoch: 3 }, () => true);
    own.dispatch(); own.settle({ success: true }); harness.retained = own;
    const markup = kind === 'shipment' ? renderToStaticMarkup(<ShipmentReviewPanel id={10} onChanged={harness.callbacks} />) : renderToStaticMarkup(<TransferReviewPanel id={7} onChanged={harness.callbacks} />);
    const root = dom(markup);
    expect(panels(root).filter(visible).map(s => attr(s, 'data-admin-work-panel'))).toEqual(['result']);
    expect(all(root, n => n.tagName === 'button').filter(visible).map(text).join(' ')).toContain(kind === 'shipment' ? '查詢原核款結果' : '查詢原轉帳結果');
    expect(harness.mutate).not.toHaveBeenCalled();
    expect(own.lookup.key).toBe('original_key_001');
  });

  it('原UNKNOWN收據查詢保留ID、key、決策且不准再次dispatch', async () => {
    const own = createFinancialAttempt({ id: 7, key: 'fixed_original_001', eventType: 'REJECTED' }, { accountId: 90, epoch: 3 }, () => true);
    expect(own.dispatch()).toBe(true); own.settle({ success: true });
    expect(own.state).toBe('unknown'); expect(own.dispatch()).toBe(false);
    const read = vi.fn(async () => ({ state: 'missing' }));
    expect(await own.confirm(read)).toBe(false);
    expect(read).toHaveBeenCalledWith({ id: 7, key: 'fixed_original_001', eventType: 'REJECTED' });
    expect(own.state).toBe('unknown'); expect(own.dispatch()).toBe(false);
    expect(await own.confirm(async () => ({ state: 'confirmed', eventType: 'REJECTED', proofEventId: 82 }))).toBe(true);
    expect(own.state).toBe('succeeded'); expect(own.dispatch()).toBe(false);
  });

  it('純閱讀可返回，未保存草稿提示，送出或UNKNOWN禁止離開', () => {
    expect(transferWorkspaceState('not_sent', false)).toEqual({ dirty: false, blocked: false });
    expect(transferWorkspaceState('not_sent', true)).toEqual({ dirty: true, blocked: false });
    for (const state of ['unknown', 'submitting', 'checking'] as const) expect(transferWorkspaceState(state, true)).toEqual({ dirty: false, blocked: true });
    const root = dom(renderToStaticMarkup(<AdminRecordShell title="轉帳 #7" blocked onBack={harness.callbacks}><p>原結果待確認</p></AdminRecordShell>));
    expect(all(root, n => attr(n, 'data-admin-record') !== undefined)).toHaveLength(1);
    expect(attr(all(root, n => n.tagName === 'button' && text(n) === '返回清單')[0], 'disabled')).toBeDefined();
    expect(harness.callbacks).not.toHaveBeenCalled();
  });

  it('未知金額不補0，憑證拒絕不安全URL', () => {
    expect(decimalLabel(undefined)).toBe('待財務核對'); expect(decimalLabel('UNKNOWN')).toBe('待財務核對');
    expect(transferProofUrl('javascript:alert(1)')).toBeNull(); expect(transferProofUrl('data:image/png;base64,x')).toBeNull();
    expect(transferProofUrl('https://fixture.test/proof.jpg')).toBe('https://fixture.test/proof.jpg');
  });
});

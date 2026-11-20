import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createW0Fixture } from '/home/ubuntu/reports/v402/tests/W0/source-fixture';

const h = vi.hoisted(() => ({ fixture: null as any, client: null as any }));
vi.mock('react', async original => ({
  ...await original<typeof import('react')>(),
  useState: (value: unknown) => h.fixture.useState(value),
  useRef: (value: unknown) => h.fixture.useRef(value),
  useEffect: (fn: any, deps: any) => h.fixture.useEffect(fn, deps),
  useSyncExternalStore: (_subscribe: any, get: any) => get(),
}));
vi.mock('../client/src/lib/trpc', () => ({ trpc: { useUtils: () => ({ client: h.client }) } }));
vi.mock('../client/src/components/ui/button', () => ({ Button: (props: any) => <button {...props} disabled={Boolean(props.disabled || props.busy)} /> }));
vi.mock('../client/src/components/ui/textarea', () => ({ Textarea: 'textarea' }));

import { InvoiceReviewPanel } from '../client/src/pages/admin/v402WF/InvoiceReviewPanel';
import { resetWebSession } from '../client/src/lib/v402W0/session';
import { FINANCIAL_INDEX_KEY } from '../client/src/pages/admin/v402WF/financialIndex';

const applied = { success: true, operation: { outcome: 'APPLIED', applied: true, nextAction: 'VIEW' } };
// HANDOFF remains a legitimate server action after a successful audit-only write.
const review = {
  invoiceId: 7, business: 'LEGACY', status: 'error', invoiceNumber: null, invoiceDate: null,
  originalFace: { orderKey: 'LOCAL-INVOICE-7', buyerIdentifier: null, buyerName: null, buyerEmail: null, totalAmount: null, salesAmount: null, taxAmount: null, items: [] },
  paymentBasis: [], differences: ['歷史未提供'], originalIntentState: null,
  expectedOrderRevision: null, expectedIntentRevision: null,
  expectedUpdatedAt: '2026-11-17T00:00:00.000Z', reviewDigest: 'a'.repeat(64), expectedReviewRevision: 0,
  history: [], historyComplete: false, allowedActions: Object.freeze(['HANDOFF']),
};
const render = (props: any): any[] => h.fixture.render(<InvoiceReviewPanel {...props} />);
const buttonName = (node: any) => [node.props.children].flat().filter(value => typeof value === 'string').join('');
const buttons = (tree: any[], name: string) => tree.filter(node => node.type === 'button' && buttonName(node) === name);
const button = (tree: any[], name: string) => buttons(tree, name)[0];
const text = (tree: any[]) => tree.flatMap(node => [node.props.children].flat().filter(value => typeof value === 'string')).join('\n');
const flush = async () => { for (let index = 0; index < 24; index++) await Promise.resolve(); };
const deferred = () => { let resolve!: (value: any) => void; const promise = new Promise<any>(done => { resolve = done; }); return { promise, resolve }; };
const expectClosed = (tree: any[]) => {
  // Preserve the retained UI count-zero requirement: disabled-but-mounted is a failure.
  expect(buttons(tree, '確認保存核對紀錄')).toHaveLength(0);
  expect(buttons(tree, '返回核對')).toHaveLength(0);
  expect(text(tree)).not.toContain('再次確認：只追加核對紀錄');
};

beforeEach(async () => {
  const storage = new Map<string, string>();
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => { storage.set(key, value); },
    removeItem: (key: string) => { storage.delete(key); },
  });
  await resetWebSession(11);
  h.fixture = createW0Fixture();
  h.client = { admin: { invoices: {
    review: { query: vi.fn(async () => ({ ...review })) },
    recordReview: { mutate: vi.fn(async () => applied) },
    issue: { mutate: vi.fn() }, retry: { mutate: vi.fn() }, retryMallSameKey: { mutate: vi.fn() },
  } } };
});

async function confirmation(props: any) {
  render(props); await flush(); let tree = render(props);
  tree.find(node => node.props['aria-label'] === '發票核對原因').props.onChange({ target: { value: '本機資料需交接' } });
  tree.find(node => node.type === 'input' && node.props.type === 'checkbox').props.onChange({ target: { checked: true } });
  tree = render(props); button(tree, '核對後保存紀錄').props.onClick();
  tree = render(props); expect(buttons(tree, '確認保存核對紀錄')).toHaveLength(1);
  return tree;
}

function expectAuditWriteOnly() {
  expect(h.client.admin.invoices.recordReview.mutate).toHaveBeenCalledOnce();
  expect(h.client.admin.invoices.issue.mutate).not.toHaveBeenCalled();
  expect(h.client.admin.invoices.retry.mutate).not.toHaveBeenCalled();
  expect(h.client.admin.invoices.retryMallSameKey.mutate).not.toHaveBeenCalled();
}

describe('WF closure1512 actual invoice confirmation lifecycle', () => {
  it('reliable success unmounts confirmation even when refreshed HANDOFF stays allowed; exact CAS and one audit write remain', async () => {
    const props = { invoiceId: 7, onChanged: vi.fn() };
    const tree = await confirmation(props);
    button(tree, '確認保存核對紀錄').props.onClick();
    button(tree, '確認保存核對紀錄').props.onClick();
    await flush();
    const settled = render(props); expectClosed(settled);
    expect(text(settled)).toContain('本次核對紀錄已保存；未改付款、票面、貨態或發票結果。');
    expect(button(settled, '核對後保存紀錄').props.disabled).toBe(true);
    expect(h.client.admin.invoices.review.query).toHaveBeenCalledTimes(2);
    expect((await h.client.admin.invoices.review.query.mock.results[1].value).allowedActions).toEqual(['HANDOFF']);
    expect(h.client.admin.invoices.recordReview.mutate.mock.calls[0][0]).toEqual({
      invoiceId: 7, operationKey: expect.stringMatching(/^[\w-]{8,128}$/),
      expectedUpdatedAt: review.expectedUpdatedAt, reviewDigest: review.reviewDigest,
      expectedReviewRevision: 0, expectedOrderRevision: null, expectedIntentRevision: null,
      decision: 'HANDOFF', acknowledged: true, reason: '本機資料需交接',
    });
    expect(props.onChanged).toHaveBeenCalledOnce();
    expect(JSON.parse(sessionStorage.getItem(FINANCIAL_INDEX_KEY)!)).toEqual([]);
    expectAuditWriteOnly();
  });

  it('closes as soon as write success is reliable, before a slow refetch settles', async () => {
    const pendingRead = deferred(); const props = { invoiceId: 7, onChanged: vi.fn() };
    const tree = await confirmation(props);
    h.client.admin.invoices.review.query.mockReturnValueOnce(pendingRead.promise);
    button(tree, '確認保存核對紀錄').props.onClick(); await flush();
    expectClosed(render(props));
    expect(text(render(props))).toContain('本次核對紀錄已保存');
    expect(props.onChanged).not.toHaveBeenCalled();
    pendingRead.resolve({ ...review }); await flush();
    expectClosed(render(props)); expect(props.onChanged).toHaveBeenCalledOnce(); expectAuditWriteOnly();
  });

  it('a later parent-refresh error cannot reopen confirmation or turn reliable success into a retry', async () => {
    const props = { invoiceId: 7, onChanged: vi.fn(async () => { throw new Error('PRIVATE_REFRESH'); }) };
    button(await confirmation(props), '確認保存核對紀錄').props.onClick(); await flush();
    const tree = render(props); expectClosed(tree);
    expect(text(tree)).toContain('原核對紀錄已有可靠結果');
    expect(text(tree)).not.toContain('PRIVATE_REFRESH');
    expect(button(tree, '核對後保存紀錄').props.disabled).toBe(true); expectAuditWriteOnly();
  });

  it.each(['wrong-key', 'wrong-result', 'invalid-event-id'])('unknown %s history does not become success or unlock; only exact RECORDED original-key evidence closes confirmation', async mismatch => {
    h.client.admin.invoices.recordReview.mutate.mockRejectedValue(new Error('PRIVATE_LOST'));
    const props = { invoiceId: 7, onChanged: vi.fn() };
    const originalTree = await confirmation(props);
    let key = '';
    h.client.admin.invoices.review.query.mockImplementation(async () => {
      key = h.client.admin.invoices.recordReview.mutate.mock.calls[0]?.[0].operationKey ?? '';
      const event = { id: mismatch === 'invalid-event-id' ? 0 : 40, createdAt: review.expectedUpdatedAt, details: { operationKey: mismatch === 'wrong-key' ? `${key}-other` : key, result: mismatch === 'wrong-result' ? 'STARTED' : 'RECORDED', action: 'HANDOFF' } };
      return { ...review, history: key ? [event] : [] };
    });
    button(originalTree, '確認保存核對紀錄').props.onClick(); await flush();
    const wrongHistory = { id: mismatch === 'invalid-event-id' ? 0 : 40, createdAt: review.expectedUpdatedAt,
      details: { operationKey: mismatch === 'wrong-key' ? `${key}-other` : key, result: mismatch === 'wrong-result' ? 'STARTED' : 'RECORDED', action: 'HANDOFF' } };
    expect(button(render(props), '確認送出結果')).toBeUndefined(); await flush();
    expect(h.client.admin.invoices.review.query).toHaveBeenCalledTimes(2);
    let tree = render(props);
    expect(text(tree)).toContain('原操作結果尚未確認，查無不代表未保存；請勿重複送出。');
    expect(text(tree)).not.toContain('PRIVATE_LOST');
    expect(button(tree, '確認保存核對紀錄').props.disabled).toBe(true);
    // Even a stale callback cannot dispatch a second mutation while the result is unknown.
    button(originalTree, '確認保存核對紀錄').props.onClick(); await flush();
    expect(JSON.parse(sessionStorage.getItem(FINANCIAL_INDEX_KEY)!)[0]).toMatchObject({ key, eventType: 'RECORDED' });
    expect(props.onChanged).not.toHaveBeenCalled(); expectAuditWriteOnly();
    h.client.admin.invoices.review.query.mockResolvedValue({ ...review, history: [{ ...wrongHistory, id: 41, details: { operationKey: key, result: 'RECORDED', action: 'HANDOFF' } }] });
    h.fixture.render(null);
    render(props); await flush(); render(props); await flush();
    expect(button(render(props), '確認送出結果')).toBeUndefined();
    expect(h.client.admin.invoices.review.query).toHaveBeenCalledTimes(4);
    tree = render(props); expectClosed(tree);
    expect(text(tree)).toContain('已查到原操作的核對紀錄；這不是發票配號證據。');
    expect(button(tree, '核對後保存紀錄').props.disabled).toBe(true);
    expect(h.client.admin.invoices.review.query.mock.calls.every(([input]: any[]) => input.invoiceId === 7)).toBe(true);
    expect(props.onChanged).toHaveBeenCalledOnce();
    expect(JSON.parse(sessionStorage.getItem(FINANCIAL_INDEX_KEY)!)).toEqual([]); expectAuditWriteOnly();
  });

  it('HTTP success without operation evidence remains unknown, not a closed successful confirmation', async () => {
    h.client.admin.invoices.recordReview.mutate.mockResolvedValue({ success: true });
    const props = { invoiceId: 7, onChanged: vi.fn() }; const tree = await confirmation(props);
    button(tree, '確認保存核對紀錄').props.onClick(); await flush();
    const unknown = render(props);
    expect(buttons(unknown, '確認保存核對紀錄')).toHaveLength(1);
    expect(button(unknown, '確認保存核對紀錄').props.disabled).toBe(true);
    expect(text(unknown)).toContain('結果仍待確認，請先核對原紀錄，勿重複送出。');
    expect(text(unknown)).not.toContain('本次核對紀錄已保存');
    button(tree, '確認保存核對紀錄').props.onClick(); await flush(); expectAuditWriteOnly();
  });

  it('CAS conflict refreshes but cannot reuse the old confirmation or publish audit success', async () => {
    h.client.admin.invoices.recordReview.mutate.mockRejectedValue({ data: { code: 'CONFLICT' }, message: 'PRIVATE_CAS' });
    const props = { invoiceId: 7, onChanged: vi.fn() }; const originalTree = await confirmation(props);
    button(originalTree, '確認保存核對紀錄').props.onClick(); await flush();
    const tree = render(props);
    expect(button(tree, '確認保存核對紀錄').props.disabled).toBe(true);
    expect(text(tree)).not.toContain('本次核對紀錄已保存'); expect(text(tree)).not.toContain('PRIVATE_CAS');
    expect(h.client.admin.invoices.review.query).toHaveBeenCalledTimes(2);
    button(originalTree, '確認保存核對紀錄').props.onClick(); await flush();
    expect(props.onChanged).not.toHaveBeenCalled(); expectAuditWriteOnly();
  });

  it('late account A success cannot publish or refresh under account B', async () => {
    const pendingWrite = deferred(); h.client.admin.invoices.recordReview.mutate.mockReturnValue(pendingWrite.promise);
    const props = { invoiceId: 7, onChanged: vi.fn() };
    button(await confirmation(props), '確認保存核對紀錄').props.onClick(); await flush();
    await resetWebSession(22);
    h.client.admin.invoices.review.query.mockResolvedValue({ ...review, originalFace: { ...review.originalFace, orderKey: 'LOCAL-B' } });
    render(props); await flush();
    const readsBeforeLateSuccess = h.client.admin.invoices.review.query.mock.calls.length;
    pendingWrite.resolve(applied); await flush();
    const tree = render(props);
    expect(text(tree)).toContain('LOCAL-B'); expect(text(tree)).not.toContain('LOCAL-INVOICE-7');
    expect(text(tree)).not.toContain('本次核對紀錄已保存');
    expect(props.onChanged).not.toHaveBeenCalled();
    expect(h.client.admin.invoices.review.query).toHaveBeenCalledTimes(readsBeforeLateSuccess);
    expect(sessionStorage.getItem(FINANCIAL_INDEX_KEY)).toBeNull(); expectAuditWriteOnly();
  });
});

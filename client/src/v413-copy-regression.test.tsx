import React from 'react';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { createRequire } from 'node:module';
// Reuse the reviewed V412 genuine React 18 / react-reconciler host, not mocked hooks.
const offline = vi.hoisted(async () => {
  const { createRequire } = await import('node:module');
  return createRequire(import.meta.url)('/home/ubuntu/reports/v411/web-proof/react-host.cjs');
});
vi.mock('react', async () => { const { React } = await offline; return { ...React, default: React }; });
vi.mock('react/jsx-runtime', async () => (await offline).jsxRuntime);
vi.mock('react/jsx-dev-runtime', async () => (await offline).jsxDevRuntime);
const { createHost } = createRequire(import.meta.url)('/home/ubuntu/reports/v411/web-proof/react-host.cjs');
const seam = vi.hoisted(() => ({ utils: null as any, write: vi.fn(), upload: vi.fn(), share: vi.fn(), copy: vi.fn() }));
vi.mock('./lib/trpc', () => ({ trpc: { useUtils: () => seam.utils, shipments: { submitProof: { useMutation: () => ({ mutateAsync: seam.write, isPending: false }) } } } }));
vi.mock('./_core/hooks/useAuth', async () => { const { getWebSession } = await import('./lib/v402W0/session'); return { useAuth: () => ({ user: { id: getWebSession().accountId, name: '合成會員' } }) }; });
vi.mock('./components/ui/button', () => ({ Button: ({ busy, ...p }: any) => <button {...p} disabled={Boolean(p.disabled || busy)} /> }));
vi.mock('./components/ui/input', () => ({ Input: 'input' }));
vi.mock('./components/ui/label', () => ({ Label: 'label' }));
vi.mock('./components/ui/card', () => ({ Card: 'section', CardContent: 'div' }));
vi.mock('./components/PackagePhoto', () => ({ PackagePhoto: 'img' }));
vi.mock('wouter', () => ({ Link: ({ children, ...p }: any) => <a {...p}>{children}</a>, useLocation: () => ['/mall', vi.fn()] }));
vi.mock('lucide-react', () => Object.fromEntries(['ArrowLeft', 'ClipboardList', 'ImageIcon', 'Loader2', 'ShoppingCart', 'Truck', 'Warehouse'].map(n => [n, () => null])));
import { OperationFeedback, ConnectivityFeedback, ReadFreshness } from './components/OperationFeedback';
import { ShipmentProofPanel } from './lib/v402WS/components';
import { MemberWarehouseShareCard } from './components/MemberWarehouseShareCard';
import { FeeNotice } from './pages/mall/components';
import { resetWebSession } from './lib/v402W0/session';
const instant = '2026-11-18T00:00:00Z';
const review = { displayState: 'AWAITING_PROOF', proofEventId: null, reasonCode: null, customerReason: null, canSubmitProof: true, nextAction: 'UPLOAD_EXISTING_FLOW', submittedAt: null, reviewedAt: null, waitingSince: null, waitingAgeSeconds: null, lastUpdatedAt: null, asOf: instant, history: [] };
const proofProps = { id: 5, revision: 2, paymentMethod: 'TRANSFER', packingPending: false };
const accepted = { success: true, id: 5, status: 'AWAITING_REVIEW', revision: 3, proofEventId: 11, operation: { outcome: 'APPLIED', applied: true } };
const receipt = { state: 'confirmed', eventType: 'SUBMITTED', proofEventId: 11 };
const warehouse = { id: 4, code: 'TEST', name: '合成倉', recipient: '合成倉', phone: '合成電話', address: '合成地址', postalCode: '', isDefault: true };
const deferred = <T,>() => { let resolve!: (v: T) => void; const promise = new Promise<T>(r => resolve = r); return { promise, resolve }; };
let host: any;
const nodes = () => host.nodes();
const nodeText = (n: any): string => n.type === '#text' ? n.text : (n.children ?? []).map(nodeText).join('');
const text = () => nodes().filter((n: any) => n.type === '#text').map((n: any) => n.text).join(' ');
const button = (label: string) => nodes().find((n: any) => n.type === 'button' && nodeText(n).trim() === label);
const flush = async () => { for (let turn = 0; turn < 5; turn++) { for (let i = 0; i < 40; i++) { await Promise.resolve(); host.flush(); } await new Promise(r => setImmediate(r)); host.flush(); } };
const mount = async (el: React.ReactNode) => { host.render(el); await flush(); };
const click = (n: any) => { expect(n).toBeTruthy(); expect(n.props.disabled).not.toBe(true); n.props.onClick(); host.flush(); };
const pick = async () => { nodes().find((n: any) => n.type === 'input' && n.props.type === 'file').props.onChange({ target: { files: [{ name: '合成憑證.png', type: 'image/png', size: 18 }], value: 'fixture' } }); await flush(); };
const sendProof = async () => { await mount(<ShipmentProofPanel {...proofProps} />); await pick(); click(button('送出憑證')); await flush(); };
beforeEach(async () => {
  const data = new Map<string, string>(); const storage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => data.set(k, v), removeItem: (k: string) => data.delete(k) };
  const events = { addEventListener: vi.fn(), removeEventListener: vi.fn() };
  vi.stubGlobal('sessionStorage', storage);
  vi.stubGlobal('window', { ...events, sessionStorage: storage, crypto: globalThis.crypto, setTimeout, clearTimeout, location: { reload: vi.fn(), origin: 'http://localhost' } });
  vi.stubGlobal('document', { ...events, visibilityState: 'visible' });
  seam.share.mockReset().mockResolvedValue(undefined); seam.copy.mockReset().mockResolvedValue(undefined);
  vi.stubGlobal('navigator', { onLine: true, share: seam.share, clipboard: { writeText: seam.copy } });
  await resetWebSession(11); host = createHost();
  seam.write.mockReset().mockResolvedValue(accepted);
  // This replaces only the existing V412 upload boundary with an in-memory callback; no actual upload.
  seam.upload.mockReset().mockImplementation(async (input: unknown, init: RequestInit | undefined) => { if (input !== '/api/upload' || init?.method !== 'POST' || init.credentials !== 'include') throw Error('UNEXPECTED_FIXTURE_IO'); return { ok: true, json: async () => ({ url: 'https://fixture.invalid/proof.png' }) }; }); vi.stubGlobal('fetch', seam.upload);
  const invalidate = vi.fn(async () => undefined);
  seam.utils = { shipments: { paymentProgress: { fetch: vi.fn().mockResolvedValue(review) }, getById: { fetch: vi.fn().mockResolvedValue({ id: 5, revision: 2, proofReview: review, dataReadAt: instant }), invalidate }, proofReceipt: { fetch: vi.fn().mockResolvedValue({ state: 'unconfirmed' }) }, list: { invalidate } }, client: { warehouses: { list: { query: vi.fn().mockResolvedValue([warehouse]) } }, auth: { me: { query: vi.fn().mockResolvedValue({ id: 11, memberNo: 'RP-TEST' }) } } } };
});
afterEach(() => { host.unmount(); vi.unstubAllGlobals(); });
describe('V413 真 Web React 口語文案與原操作守衛（不發布）', () => {
  it('使用真 React/reconciler 與產品模組，不替代 hook', async () => { expect(React.version).toBe('18.3.1'); expect(React.useState).not.toHaveProperty('mock'); await mount(<OperationFeedback state='not_sent' />); expect(text()).toContain('尚未送出，請確認填寫內容。'); expect(seam.write).not.toHaveBeenCalled(); });
  it.each([{ state: 'unavailable' as const, copy: '暫時無法連線，請確認網路後再試。', old: '連線暫不可用' }, { state: 'checking' as const, copy: '正在更新，可繼續查看目前內容。', old: '正在更新，可繼續操作。' }])('連線 $state 顯示客戶短句', async ({ state, copy, old }) => { await mount(<ConnectivityFeedback state={state} />); expect(text()).toContain(copy); expect(text()).not.toContain(old); expect(seam.write).not.toHaveBeenCalled(); });
  it('更新失敗真 ReadFreshness 保留下一步、不宣告跨功能影響', async () => { await mount(<ReadFreshness failed showReadTime={false} />); expect(text()).toContain('部分資料未更新，請重新整理。'); expect(text()).not.toContain('已保留目前內容；不影響其他功能'); });
  it.each(['unconfirmed', 'failure', 'confirmed'])('真憑證 unknown 自動一次讀原 key／零重發：%s', async outcome => {
    seam.write.mockRejectedValue(Error('LOCAL_LOST')); const read = seam.utils.shipments.proofReceipt.fetch;
    if (outcome === 'failure') read.mockRejectedValue(Error('LOCAL_PRIVATE')); if (outcome === 'confirmed') read.mockResolvedValue(receipt);
    await sendProof(); const key = seam.write.mock.calls[0][0].submissionKey;
    expect(typeof key).toBe('string'); expect(key.length).toBeGreaterThanOrEqual(8);
    expect(read).toHaveBeenCalledOnce(); expect(read).toHaveBeenCalledWith({ id: 5, key }, { staleTime: 0, retry: false });
    for (let i = 0; i < 3; i++) await mount(<ShipmentProofPanel {...proofProps} />);
    expect(read).toHaveBeenCalledOnce(); expect(seam.write).toHaveBeenCalledOnce(); expect(seam.upload).toHaveBeenCalledOnce(); expect(button('確認送出結果')).toBeUndefined();
    if (outcome === 'confirmed') { expect(text()).toContain('憑證已送出，仍須人工核款；請勿重複轉帳。'); expect(text()).not.toContain('款項已核准'); }
    else { expect(text()).not.toContain('LOCAL_PRIVATE'); expect(button('送出憑證').props.disabled).toBe(true); click(button('查看紀錄')); await flush(); expect(read).toHaveBeenCalledOnce(); expect(seam.write).toHaveBeenCalledOnce(); expect(text()).toContain('勿重複送出'); expect(text()).toContain('處理結果尚未確認'); }
  });
  it.each(['account', 'unmount'])('真憑證原回執遲回於 %s 後不得顯示成功或再寫', async kind => {
    const wait = deferred<any>(); seam.write.mockRejectedValue(Error('LOCAL_LOST')); seam.utils.shipments.proofReceipt.fetch.mockReturnValue(wait.promise);
    await sendProof(); expect(seam.utils.shipments.proofReceipt.fetch).toHaveBeenCalledOnce(); expect(button('送出憑證').props.disabled).toBe(true);
    if (kind === 'account') { await resetWebSession(22); await mount(<ShipmentProofPanel {...proofProps} />); } else host.unmount();
    wait.resolve(receipt); await flush(); expect(text()).not.toContain('憑證已送出，仍須人工核款'); expect(seam.write).toHaveBeenCalledOnce(); expect(seam.upload).toHaveBeenCalledOnce();
  });
  it('成功送出仍待人工核款；快速舊控件回呼不能重發', async () => {
    const wait = deferred<any>(); seam.write.mockReturnValue(wait.promise); await mount(<ShipmentProofPanel {...proofProps} />); await pick(); expect(seam.write).not.toHaveBeenCalled();
    const send = button('送出憑證'); click(send); send.props.onClick(); await flush(); expect(seam.write).toHaveBeenCalledOnce(); wait.resolve(accepted); await flush();
    expect(text()).toContain('憑證已送出，仍須人工核款；請勿重複轉帳。'); expect(text()).not.toContain('款項已核准'); expect(seam.utils.shipments.proofReceipt.fetch).not.toHaveBeenCalled();
  });
  it('真分享控件新 label 保留確認讀取與非送達成功訊息', async () => {
    await mount(<MemberWarehouseShareCard memberNo='RP-TEST' memberReady />); expect(button('分享給廠商').props.disabled).toBe(false); expect(button('確認並分享所選欄位')).toBeUndefined(); click(button('分享給廠商')); await flush();
    expect(seam.share).toHaveBeenCalledOnce(); expect(seam.share.mock.calls[0][0].text).toContain('會員編號：RP-TEST'); expect(seam.utils.client.auth.me.query).toHaveBeenCalledOnce();
    expect(text()).toContain('已開啟分享，請確認對方是否收到。'); expect(text()).not.toContain('已交付分享操作'); expect(text()).not.toContain('對方已收到');
  });
  it('真分享控件會員編號未知仍 disabled、不輸出整卡', async () => { await mount(<MemberWarehouseShareCard memberNo={null} memberReady />); expect(button('分享給廠商').props.disabled).toBe(true); expect(button('複製已選欄位').props.disabled).toBe(true); expect(seam.share).not.toHaveBeenCalled(); expect(seam.copy).not.toHaveBeenCalled(); });
  it('真分享重讀地址更新須重新確認，不交付舊地址', async () => { await mount(<MemberWarehouseShareCard memberNo='RP-TEST' memberReady />); seam.utils.client.warehouses.list.query.mockResolvedValueOnce([{ ...warehouse, address: '合成新地址' }]); click(button('分享給廠商')); await flush(); expect(seam.share).not.toHaveBeenCalled(); expect(text()).toContain('收件資訊已更新，請核對預覽後再次操作。'); expect(text()).toContain('合成新地址'); });
  it('真商城 FeeNotice 送倉價含商品到倉運費，台灣集運另計且補款需核准', async () => { await mount(<FeeNotice />); expect(text()).toContain('含商品及工廠到倉運費，台灣集運另計。'); expect(text()).toContain('同意報價並完成所需補款核准後安排配送。'); expect(text()).not.toContain('商品由工廠寄至指定倉庫的運費，台灣端運費另計。'); });
});

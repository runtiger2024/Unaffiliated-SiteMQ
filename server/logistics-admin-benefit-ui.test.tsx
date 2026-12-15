import React, { act } from 'react';
import { createRequire } from 'node:module';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
const { JSDOM } = createRequire(import.meta.url)('/home/ubuntu/reports/pkg-fix-20261130/tools/users-qa/node_modules/jsdom');
const h = vi.hoisted(() => ({ inventory: vi.fn(), quote: vi.fn(), confirm: vi.fn(), receipt: vi.fn() }));
vi.mock('../client/src/lib/trpc', () => ({ trpc: { public: { setting: { useQuery: () => ({ data: null, refetch: vi.fn(), isError: false }) } }, useUtils: () => ({ client: { shipments: { benefitInventory: { query: h.inventory }, benefitQuote: { mutate: h.quote }, benefitConfirm: { mutate: h.confirm }, benefitReceipt: { query: h.receipt } } } }) } }));
vi.mock('../client/src/components/ui/button', () => ({ Button: ({ children, variant: _v, ...props }: any) => <button {...props}>{children}</button> }));
vi.mock('../client/src/components/cashWallet1211', () => ({ cashMoney1211: (v: string) => `${v}分` }));
import { ShipmentBenefitContent } from '../client/src/components/shipmentActions/ShipmentBenefitPanel';
import { ShipmentPaymentContent } from '../client/src/components/shipmentActions/ShipmentPaymentPanel';
import { getWebSession, resetWebSession } from '../client/src/lib/v402W0/session';
import { benefitItems, benefitQuote } from '../client/src/lib/shipmentBenefit';
import type { CheckoutOptions, PaymentAPI } from '../client/src/components/shipmentActions/contracts';
const item = { id: '00000000-0000-4000-8000-000000000001', title: '新客運費券', kind: 'VOUCHER', status: 'AVAILABLE', selectedForShipment: false };
const quote = { unit: 'TWD_CENTS', shipmentId: 77, revision: 2, paymentId: 71, inventoryId: item.id, title: item.title, eligibleMainCents: 30000, existingMainDiscountCents: 0, totalDiscountCents: 10000, incrementalDiscountCents: 10000, grossCents: '30000', netCents: '20000', confirmationToken: 'a'.repeat(64) };
const confirmed = (key: string) => ({ ...quote, revision: 3, operationKey: key, useId: '10000000-0000-4000-8000-000000000001', replayed: false });
let dom: any, root: Root, host: HTMLElement;
const flush = async () => { for (let i = 0; i < 50; i++) await Promise.resolve(); };
const text = () => host.textContent ?? '';
const button = (label: string) => { const node = [...host.querySelectorAll('button')].find(n => n.textContent === label); expect(node, label).toBeDefined(); return node!; };
const click = async (label: string) => { await act(async () => { button(label).click(); await flush(); }); };
const render = async (node: React.ReactNode) => { await act(async () => { root.render(node); await flush(); }); };
const benefit = (onLock = vi.fn()) => <ShipmentBenefitContent shipmentId={77} scope={getWebSession()} api={h} onLock={onLock} />;
beforeEach(async () => {
  dom = new JSDOM('<div id="root"></div>', { url: 'https://example.invalid/dashboard/shipments' });
  for (const key of ['window', 'document', 'HTMLElement', 'navigator', 'Event', 'MouseEvent']) vi.stubGlobal(key, dom.window[key]);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('fetch', vi.fn(() => { throw Error('EXTERNAL_HTTP_FORBIDDEN'); }));
  dom.window.open = vi.fn(() => null); await resetWebSession(11);
  host = document.getElementById('root')!; root = createRoot(host);
  h.inventory.mockReset().mockResolvedValue({ items: [item] }); h.quote.mockReset().mockResolvedValue(quote); h.confirm.mockReset().mockImplementation(async ({ operationKey }) => confirmed(operationKey)); h.receipt.mockReset().mockResolvedValue({ state: 'UNKNOWN' });
});
afterEach(async () => { await act(async () => root.unmount()); expect(fetch).not.toHaveBeenCalled(); dom.window.close(); vi.unstubAllGlobals(); });
it('真DOM選本人券只預覽，取消預覽不confirm、不寫本機原操作', async () => {
  await render(benefit()); await click(`預覽 ${item.title}`); expect(h.quote).toHaveBeenCalledWith({ id: 77, inventoryId: item.id }); expect(text()).toContain('20000分'); expect(h.confirm).not.toHaveBeenCalled(); expect(window.localStorage.length).toBe(0); await click('取消券預覽'); expect(button(`預覽 ${item.title}`).disabled).toBe(false);
});
it('真DOM雙擊只confirm一次；UNKNOWN重掛及刷新只查原key', async () => {
  h.confirm.mockRejectedValue(Error('timeout')); await render(benefit()); await click(`預覽 ${item.title}`);
  await act(async () => { button('確認使用此券').click(); button('確認使用此券').click(); await flush(); });
  expect(h.confirm).toHaveBeenCalledTimes(1); expect(text()).toContain('不可重送'); const key = h.confirm.mock.calls[0][0].operationKey;
  await act(async () => root.unmount()); root = createRoot(host); await render(benefit()); await click('查詢原抵用券結果（唯讀）'); expect(h.receipt).toHaveBeenLastCalledWith({ id: 77, key }); expect(h.confirm).toHaveBeenCalledTimes(1); expect(h.quote).toHaveBeenCalledTimes(1);
});
it('真DOM確認必須原收據同額同券；偽造成功仍鎖定', async () => {
  h.receipt.mockImplementation(async ({ key }) => key ? { state: 'CONFIRMED', result: { ...confirmed(key), netCents: '1' } } : { state: 'UNKNOWN' });
  const lock = vi.fn(); await render(benefit(lock)); await click(`預覽 ${item.title}`); await click('確認使用此券'); expect(text()).toContain('待確認'); expect(lock).toHaveBeenLastCalledWith(true);
});
it('真DOM完整原收據才顯示已使用，不再扣券', async () => {
  h.receipt.mockImplementation(async ({ key }) => key ? { state: 'CONFIRMED', result: confirmed(key) } : { state: 'UNKNOWN' });
  await render(benefit()); await click(`預覽 ${item.title}`); await click('確認使用此券'); expect(text()).toContain('原抵用券已確認使用'); await click('查詢原抵用券結果（唯讀）'); expect(h.confirm).toHaveBeenCalledTimes(1);
});
it('真DOM已使用券不能再預覽；讀取錯誤不得冒稱沒有券', async () => {
  h.inventory.mockResolvedValue({ items: [{ ...item, status: 'USED', selectedForShipment: true }] }); await render(benefit()); expect(button(`預覽 ${item.title}（本單已選）`).disabled).toBe(true);
  h.inventory.mockRejectedValue(Error('read')); await click('查詢原抵用券結果（唯讀）'); expect(text()).toContain('不代表沒有券'); expect(text()).not.toContain('目前沒有可用');
});
it('真DOM舊callback於同帳號epoch重設後不能寫入', async () => {
  await render(benefit()); await click(`預覽 ${item.title}`); await resetWebSession(11); await click('確認使用此券'); expect(h.confirm).not.toHaveBeenCalled();
});
it('純資料驗證拒絕他域券、重複ID與錯單報價', () => {
  expect(() => benefitItems({ items: [{ ...item, benefit: { scope: 'mall' } }] })).toThrow(); expect(() => benefitItems({ items: [item, item] })).toThrow(); expect(() => benefitQuote({ ...quote, shipmentId: 78 }, 77)).toThrow();
});
const seaOptions = (inventoryId?: string): CheckoutOptions => ({ shipmentId: 77, revision: 4, baseCents: inventoryId ? '0' : '10000', payable: true, reason: null, transferEnabled: true, walletEnabled: true, pointsEnabled: false, confirmationToken: 'b'.repeat(64), options: [{ id: 'transfer', label: '銀行轉帳', baseCents: inventoryId ? '0' : '10000', feeCents: '0', totalCents: inventoryId ? '0' : '10000' }], seaPreview: { input: inventoryId ? { inventoryId } : {}, requestedItems: [], itemDiscountCents: inventoryId ? '10000' : '0', coinDiscountCents: '0', cashCents: '0', netCents: inventoryId ? '0' : '10000' } });
it('真DOM海快選本人新券沿checkoutOptions，零應付沿原checkout且同key不重送', async () => {
  const api: PaymentAPI = { options: vi.fn(async input => seaOptions(input.seaFunding?.inventoryId)), receipt: vi.fn(async () => ({ state: 'unconfirmed' as const })), checkout: vi.fn(async input => ({ shipmentId: 77, revision: 5, paymentId: 71, method: input.method, baseCents: '0', feeCents: '0', totalCents: '0', operationKey: input.operationKey, state: 'paid' as const, replayed: false })) };
  await render(<ShipmentPaymentContent shipmentId={77} shipmentNo="SYNTHETIC-77" scope={getWebSession()} api={api} />);
  await click(item.title); expect(api.options).toHaveBeenLastCalledWith({ id: 77, seaFunding: { inventoryId: item.id } }); expect(h.confirm).not.toHaveBeenCalled(); expect(text()).toContain('不建立外部零元收款');
  await click('銀行轉帳・0分'); await click('確認並前往付款'); expect(api.checkout).toHaveBeenCalledTimes(1); expect(api.checkout).toHaveBeenCalledWith(expect.objectContaining({ id: 77, method: 'transfer', seaFunding: { inventoryId: item.id }, expectedRevision: 4, confirmationToken: 'b'.repeat(64) })); expect(text()).toContain('本單原付款已確認付款');
});
it('真DOM一般券UNKNOWN阻擋同頁信用卡與轉帳入口', async () => {
  const api: PaymentAPI = { options: vi.fn(async () => ({ ...seaOptions(), pointsEnabled: true, seaPreview: undefined, options: [{ id: 'ecpay' as const, label: '信用卡', baseCents: '10000', feeCents: '0', totalCents: '10000' }] })), receipt: vi.fn(), checkout: vi.fn() };
  h.confirm.mockRejectedValue(Error('timeout')); await render(<ShipmentPaymentContent shipmentId={77} shipmentNo="SYNTHETIC-77" scope={getWebSession()} api={api} />);
  await click(`預覽 ${item.title}`); await click('確認使用此券'); expect(text()).toContain('不可重送'); expect([...host.querySelectorAll('button')].some(n => n.textContent === '信用卡・10000分')).toBe(false); expect(api.checkout).not.toHaveBeenCalled();
});
it('真DOM券開關關閉仍可查本機原UNKNOWN，禁止新預覽及付款', async () => {
  window.localStorage.setItem('runpiggy_shipment_benefit_v1_11_77', JSON.stringify({ key: 'original_benefit_0001', quote }));
  const api: PaymentAPI = { options: vi.fn(async () => ({ ...seaOptions(), pointsEnabled: false, seaPreview: undefined })), receipt: vi.fn(), checkout: vi.fn() };
  await render(<ShipmentPaymentContent shipmentId={77} shipmentNo="SYNTHETIC-77" scope={getWebSession()} api={api} />);
  expect(text()).toContain('原抵用券結果待確認'); await click('查詢原抵用券結果（唯讀）'); expect(h.receipt).toHaveBeenLastCalledWith({ id: 77, key: 'original_benefit_0001' }); expect(h.quote).not.toHaveBeenCalled(); expect(h.confirm).not.toHaveBeenCalled(); expect(api.checkout).not.toHaveBeenCalled();
});
it('真DOM海快付款UNKNOWN重掛只查原key，不重新選券或checkout', async () => {
  const api: PaymentAPI = { options: vi.fn(async () => seaOptions(item.id)), receipt: vi.fn(async () => ({ state: 'unconfirmed' as const })), checkout: vi.fn(async () => { throw Error('timeout'); }) };
  const node = () => <ShipmentPaymentContent shipmentId={77} shipmentNo="SYNTHETIC-77" scope={getWebSession()} api={api} />;
  await render(node()); await click('銀行轉帳・0分'); await click('確認並前往付款'); expect(api.checkout).toHaveBeenCalledTimes(1); const key = vi.mocked(api.checkout).mock.calls[0][0].operationKey;
  await act(async () => root.unmount()); root = createRoot(host); await render(node()); await click('查詢原付款結果'); expect(api.receipt).toHaveBeenCalledWith({ id: 77, key }); expect(api.checkout).toHaveBeenCalledTimes(1); expect([...host.querySelectorAll('button')].some(n => n.textContent === item.title)).toBe(false);
});

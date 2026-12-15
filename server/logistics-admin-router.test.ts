import { beforeEach, expect, it, vi } from 'vitest';
const io = vi.hoisted(() => ({ inventory: vi.fn(), quote: vi.fn(), confirm: vi.fn(), receipt: vi.fn(), options: vi.fn(), checkout: vi.fn() }));
vi.mock('./db', () => ({ getDb: vi.fn(() => { throw Error('UNEXPECTED_DATABASE_ACCESS'); }), getUserPermissions: vi.fn(async () => []) }));
vi.mock('./routers/shipmentCouponInventoryApp', () => ({ readShipmentCouponInventory: io.inventory }));
vi.mock('./services/shipmentCashier', () => ({ shipmentItemQuote: io.quote, shipmentItemConfirm: io.confirm, shipmentItemReceipt: io.receipt, shipmentCheckoutOptions: io.options, shipmentCheckout: io.checkout, shipmentCheckoutReceipt: vi.fn() }));
import { shipmentsRouter } from './routers/shipments';
const context = (id: number | null = 11) => ({ user: id ? { id, role: 'user', email: null } : null, req: { headers: {} }, res: {} } as any);
beforeEach(() => { vi.clearAllMocks(); io.inventory.mockResolvedValue({ items: [] }); io.quote.mockResolvedValue({ quote: true }); io.confirm.mockResolvedValue({ confirmed: true }); io.receipt.mockResolvedValue({ state: 'UNKNOWN' }); io.options.mockResolvedValue({ options: true }); io.checkout.mockResolvedValue({ accepted: true }); });
it('本人券入口沿原router與ctx.user，不採client owner', async () => {
  const caller = shipmentsRouter.createCaller(context()); await caller.benefitInventory({ id: 77 }); expect(io.inventory).toHaveBeenCalledWith(77, 11);
  await expect(caller.benefitInventory({ id: 77, userId: 22 } as any)).rejects.toMatchObject({ code: 'BAD_REQUEST' }); expect(io.inventory).toHaveBeenCalledTimes(1);
});
it('未登入券與海快選券皆拒絕，不進原業務服務', async () => {
  const caller = shipmentsRouter.createCaller(context(null)); await expect(caller.benefitInventory({ id: 77 })).rejects.toMatchObject({ code: 'UNAUTHORIZED' }); await expect(caller.checkoutOptions({ id: 77 })).rejects.toMatchObject({ code: 'UNAUTHORIZED' }); expect(io.inventory).not.toHaveBeenCalled(); expect(io.options).not.toHaveBeenCalled();
});
it('券quote／confirm／receipt只轉交原完整快照參數及本人', async () => {
  const caller = shipmentsRouter.createCaller(context()); const inventoryId = '00000000-0000-4000-8000-000000000001', operationKey = 'benefit_original_0001', confirmationToken = 'a'.repeat(64);
  await caller.benefitQuote({ id: 77, inventoryId }); expect(io.quote).toHaveBeenCalledWith(77, 11, inventoryId);
  await caller.benefitConfirm({ id: 77, inventoryId, operationKey, expectedRevision: 2, confirmationToken }); expect(io.confirm).toHaveBeenCalledWith(77, 11, { inventoryId, operationKey, expectedRevision: 2, confirmationToken });
  await caller.benefitReceipt({ id: 77, key: operationKey }); expect(io.receipt).toHaveBeenCalledWith(77, 11, operationKey);
});
it('海快選券checkoutOptions與零應付transfer只轉交原checkout，不另造金融鏈', async () => {
  const caller = shipmentsRouter.createCaller(context()); const seaFunding = { inventoryId: '00000000-0000-4000-8000-000000000001' };
  await caller.checkoutOptions({ id: 77, seaFunding }); expect(io.options).toHaveBeenCalledWith(77, 11, seaFunding);
  const input = { id: 77, method: 'transfer' as const, expectedRevision: 4, confirmationToken: 'a'.repeat(64), operationKey: 'sea_original_0001', seaFunding }; await caller.checkout(input); expect(io.checkout).toHaveBeenCalledWith(77, 11, input); expect(io.confirm).not.toHaveBeenCalled();
});
it('拒絕額外費率、偽造券金額、缺漏key與非法資金格式', async () => {
  const caller = shipmentsRouter.createCaller(context());
  await expect(caller.checkoutOptions({ id: 77, seaFunding: { inventoryId: 'bad' } })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  await expect(caller.checkoutOptions({ id: 77, seaFunding: { coins: -1 } })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  await expect(caller.benefitQuote({ id: 77, inventoryId: '00000000-0000-4000-8000-000000000001', moneyCents: 1 } as any)).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  await expect(caller.benefitConfirm({ id: 77, inventoryId: '00000000-0000-4000-8000-000000000001' } as any)).rejects.toMatchObject({ code: 'BAD_REQUEST' }); expect(io.options).not.toHaveBeenCalled(); expect(io.confirm).not.toHaveBeenCalled();
});

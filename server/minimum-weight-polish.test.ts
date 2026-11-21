import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TrpcContext } from './_core/context';
import { DEFAULT_SEA_EXPRESS_RULES } from '../shared/seaExpress';
import { seaExpressOrderMinimum } from '../shared/seaExpressMinimum';
import { DEFAULT_RATE_CONFIG, normalizeRateConfig } from './services/pricing';
import { initializeAdminSeaExpressRates, buildAdminSeaExpressUpdate } from '../client/src/pages/admin/seaExpressAdmin';
import { calculateConfirmedSeaSettlement } from './services/seaExpressSettlement';
import { customerPricingRules } from './services/customerPricingRules';
const state = vi.hoisted(() => ({ config: {} as any, writes: [] as any[], quotes: [] as any[] }));
const db = vi.hoisted(() => ({ getDb: vi.fn(async () => undefined), getSettingByKey: vi.fn(async (key: string) => key === 'rates_config' ? { value: state.config } : null), upsertSetting: vi.fn(async (key: string, value: unknown) => { state.writes.push({ key, value }); }), createQuoteWithDate: vi.fn(async (input: unknown) => { state.quotes.push(structuredClone(input)); return { id: 812, createdAt: new Date('2026-11-21T00:00:00Z') }; }), getQuoteById: vi.fn(async () => ({ id: 1, calculationResult: { old: 'unchanged' } })), getUserPermissions: vi.fn(async () => []), withTransaction: vi.fn(() => { throw new Error('FORMAL_DATABASE_FORBIDDEN'); }) }));
vi.mock('./db', () => db); vi.mock('./db.ts', () => db); vi.mock('./_core/sdk', () => ({ sdk: {} }));
import { calculatorRouter } from './routers/calculator';
let id = 0;
function caller(admin = false) { return calculatorRouter.createCaller({ user: admin ? { id: 1, role: 'admin', email: null } as TrpcContext['user'] : null, req: { headers: {}, ip: `minimum-polish-${++id}` } as TrpcContext['req'], res: {} as TrpcContext['res'] }); }
const unit = (weight: number, index: number) => ({ id: String(index), packingUnit: 'final_packed_unit' as const, measurementStatus: 'measured' as const, length: 10, width: 10, height: 10, weight, sources: [{ itemIndex: index, quantity: 1 }] });
const source = (weight: number) => ({ name: '合成海快包裹', weight, quantity: 1, length: 10, width: 10, height: 10, type: 'express' });
beforeEach(() => { vi.clearAllMocks(); state.writes = []; state.quotes = []; state.config = { ...DEFAULT_RATE_CONFIG, categories: { ...DEFAULT_RATE_CONFIG.categories, express: { name: '海快包裹', description: '', pricingMode: 'sea_express', weightRate: 55, volumeRate: 55 } }, seaExpress: { ...DEFAULT_RATE_CONFIG.seaExpress, ratePerKg: 55, minimumCharge: 9999, minimumChargeableWeightKg: 5 } }; });
describe('整筆海快最低公斤數：不逐箱重收、不重算歷史', () => {
  it('一箱低於5kg以整筆5kg運費計，再按該箱實重加派送費', async () => {
    const result = await caller().calculateSeaExpress({ items: [source(3)], packedUnits: [unit(3, 0)] });
    expect(result.calculationResult).toMatchObject({ totalFreight: 3 * 55, minimumCharge: 5 * 55, minimumChargeableWeightKg: 5, finalFreight: 5 * 55, totalDeliveryFee: 100, finalTotal: 5 * 55 + 100 });
    expect(result.rulesApplied).toMatchObject({ ratePerKg: 55, minimumChargeableWeightKg: 5, minimumCharge: 5 * 55 });
    expect(state.quotes[0].rulesApplied).toMatchObject({ minimumChargeableWeightKg: 5 });
  });
  it('兩個2kg外箱只有整筆5kg低消，但各箱派送費保留', async () => {
    const result = await caller().calculateSeaExpress({ items: [source(2), source(2)], packedUnits: [unit(2, 0), unit(2, 1)] });
    expect(result.calculationResult.finalFreight).toBe(5 * 55); expect(result.calculationResult.totalDeliveryFee).toBe(2 * 100); expect(result.calculationResult.finalTotal).toBe(5 * 55 + 2 * 100);
    expect(result.calculationResult.allItemsData.map(x => x.freight)).toEqual([2 * 55, 2 * 55]);
  });
  it('整筆超過最低公斤數沿逐箱取高的運費、不再加最低金額', async () => {
    const result = await caller().calculateSeaExpress({ items: [source(3), source(3)], packedUnits: [unit(3, 0), unit(3, 1)] });
    expect(result.calculationResult.finalFreight).toBe(6 * 55); expect(result.calculationResult.applyMinimum).toBe(false); expect(result.calculationResult.finalTotal).toBe(6 * 55 + 2 * 100);
  });
  it('材積較高仍取材積，派送只依實重，30kg與未打包守衛不變', async () => {
    const large = { ...unit(3, 0), length: 60, width: 60, height: 60 };
    const result = await caller().calculateSeaExpress({ items: [source(3)], packedUnits: [large] });
    expect(result.calculationResult.finalFreight).toBe(24 * 55); expect(result.calculationResult.totalDeliveryFee).toBe(100);
    await expect(caller().calculateSeaExpress({ items: [source(31)], packedUnits: [unit(31, 0)] })).rejects.toThrow();
    const noPacking = await caller().calculateSeaExpress({ items: [source(3)] }); expect(noPacking.calculationResult.finalTotal).toBeNull();
  });
  it('管理端可調重量與單價，保存換算值並保留其他費率', async () => {
    const original = structuredClone(state.config);
    const draft = buildAdminSeaExpressUpdate(initializeAdminSeaExpressRates({ ...original.seaExpress, ratePerKg: 67, minimumChargeableWeightKg: 6 }));
    expect(draft.minimumCharge).toBe(6 * 67); await caller(true).updateSeaExpressRates(draft);
    const saved = state.writes.find(x => x.key === 'rates_config').value;
    expect(saved.seaExpress).toMatchObject({ ratePerKg: 67, minimumChargeableWeightKg: 6, minimumCharge: 6 * 67, volumeDivisor: 9000, minWeightForFreeDelivery: 10, underweightDeliveryFee: 100, maxPackedWeight: 30 });
    expect(saved.constants).toEqual(original.constants); expect(saved.categories).toEqual(original.categories);
  });
  it('新規則解說沿真正設定，未載入或非法值不猜5kg', () => {
    const config = normalizeRateConfig(state.config); expect(customerPricingRules(config).seaExpress).toMatchObject({ minimumChargeableWeightKg: 5, minimumCharge: 5 * 55 });
    for (const weight of [-1, NaN, Infinity, null, '5']) expect(() => normalizeRateConfig({ seaExpress: { ...state.config.seaExpress, minimumChargeableWeightKg: weight } })).toThrow();
    expect(() => buildAdminSeaExpressUpdate(null)).toThrow();
  });
  it('舊金額快照沒有最低公斤數時逐字保留最低金額', () => {
    const legacy = structuredClone(state.config); delete legacy.seaExpress.minimumChargeableWeightKg; legacy.seaExpress.minimumCharge = 375;
    const before = JSON.stringify(legacy); const normalized = normalizeRateConfig(legacy);
    expect(normalized.seaExpress.minimumCharge).toBe(375); expect(normalized.seaExpress.minimumChargeableWeightKg).toBeUndefined(); expect(JSON.stringify(legacy)).toBe(before);
    expect(seaExpressOrderMinimum(normalized.seaExpress)).toBe(375); expect(DEFAULT_RATE_CONFIG).toEqual(expect.objectContaining({ constants: expect.objectContaining({ MINIMUM_CHARGE: 2000 }) }));
  });
  it('真核價引擎與公開試算共用整筆低消，原歷史核價金額不變', () => {
    const context = { version: 398 as const, mode: 'sea_express' as const, sources: [{ packageId: 1, sourceBoxNumber: 1, category: 'express', weight: 2, trackingNumber: 'SYNTHETIC-A', productName: '合成A' }, { packageId: 2, sourceBoxNumber: 1, category: 'express', weight: 2, trackingNumber: 'SYNTHETIC-B', productName: '合成B' }], ratesSnapshot: normalizeRateConfig(state.config), discountRate: 1, deliveryRate: 0, additionalServiceItems: [] };
    const units = [1, 2].map(packageId => ({ id: String(packageId), packingUnit: 'final_packed_unit' as const, measurementStatus: 'measured' as const, length: 10, width: 10, height: 10, weight: 2, sources: [{ packageId, sourceBoxNumber: 1 }] }));
    expect(calculateConfirmedSeaSettlement(context, units).totalCost).toBe(5 * 55 + 2 * 100);
    const legacy = structuredClone(context); delete legacy.ratesSnapshot.seaExpress.minimumChargeableWeightKg; legacy.ratesSnapshot.seaExpress.minimumCharge = 375;
    expect(calculateConfirmedSeaSettlement(legacy, units).totalCost).toBe(375 + 2 * 100);
  });
});

import { describe, expect, it, vi, beforeEach } from 'vitest';
const db = vi.hoisted(() => ({ rows: [] as any[], select: vi.fn() }));
vi.mock('./db', () => ({ getDb: async () => ({ select: db.select }), listServiceItems: vi.fn(), getSettingByKey: vi.fn() }));
import { additionalServiceDisplay, additionalServicePriceText, serviceSettingPriceText, explicitServiceRecipient, additionalServicesNeedSettings } from '../shared/additionalServiceDisplay';
import { cleanShipmentAdditionalServices, resolveShipmentAdditionalServices } from './services/transportProtectionService';
import { serializeShipmentServiceItem, serializeShipmentServiceSelection } from './services/shipmentServiceSerializer';
import { readShipmentAdditionalServiceDisplays, assertLockedAdditionalServiceSnapshots } from './services/shipmentAdditionalServices';
const items = [{ id: 2, name: '搬運上樓', description: '協助搬運', remark: '費用直接支付司機，非平台收取', price: 0, isActive: true }, { id: 3, name: '自行聯繫組裝(師傅資料)', description: '提供師傅資料', remark: '請直接支付師傅，非平台收取', price: 0, isActive: true }];
const context = { enabled: false, reservedId: null, config: null };
beforeEach(() => { db.rows = []; db.select.mockReset(); db.select.mockImplementation(() => ({ from: () => ({ where: () => ({ orderBy: () => Promise.resolve(db.rows) }) }) })); });
describe('1508 trusted additional-services writer and historical display', () => {
  it('writes server metadata/price and bounded customer note, never forged client fields', () => {
    const resolved = resolveShipmentAdditionalServices(['2', '3'], items, context);
    const saved = cleanShipmentAdditionalServices({ '2': { selected: true, name: '偽造', remark: '免費', price: 999, note: '三樓', sourceOrderId: 987 }, '3': true }, resolved);
    expect(saved['2']).toMatchObject({ id: '2', name: '搬運上樓', description: '協助搬運', remark: items[0].remark, price: 0, selected: true, note: '三樓' });
    expect(saved['2']).not.toHaveProperty('sourceOrderId'); expect(saved['3'].note).toBe('');
    const rows = additionalServiceDisplay(saved); expect(rows.map(r => r.name)).toEqual(items.map(i => i.name)); expect(rows.map(additionalServicePriceText)).toEqual(['直接支付司機，非平台收取', '直接支付師傅，非平台收取']);
  });
  it('keeps historical snapshots and missing historical fields, not current prices/terms', () => {
    const raw = { '2': { name: '當時服務', price: 20, note: '本人備註' } };
    const rows = additionalServiceDisplay(raw, [{ ...items[0], name: '今日服務', price: 500 }]);
    expect(rows[0]).toMatchObject({ name: '當時服務', price: 20, note: '本人備註', description: null, remark: null, displaySource: 'snapshot' });
    expect(raw['2'].price).toBe(20); expect(additionalServicesNeedSettings(raw)).toEqual([]);
  });
  it.each([[2, '3'], { '2': true, '3': { selected: true, note: '師傅請聯絡我' } }, '[2,"3"]'])('reads legacy IDs without orphan numeric name or current price: %j', raw => {
    const rows = additionalServiceDisplay(raw, items); expect(rows.map(r => r.name)).toEqual(items.map(i => i.name));
    expect(rows.every(r => r.price === null && r.displaySource === 'legacy_settings')).toBe(true);
  });
  it('reads object array snapshots and ignores false selections', () => {
    expect(additionalServiceDisplay([{ id: 2, name: '歷史項目', amount: '35', selected: true }, { id: 3, name: '取消', selected: false }])).toMatchObject([{ id: '2', name: '歷史項目', price: 35 }]);
  });
  it('missing item does not invent an identity or zero; unknown remains unknown', () => {
    const [row] = additionalServiceDisplay([999]); expect(row.price).toBeNull(); expect(row.name).not.toContain('999'); expect(additionalServicePriceText(row)).toContain('待確認');
    for (const price of [null, undefined, '', 'abc', NaN, Infinity, -1]) expect(serviceSettingPriceText({ id: 1, price })).toContain('待確認');
    expect(serviceSettingPriceText({ id: 1, price: 0 })).toContain('免費');
  });
  it('recipient requires explicit remark, never ambiguous name or description', () => {
    expect(explicitServiceRecipient('司機協助搬運，費用另議')).toBeNull(); expect(explicitServiceRecipient('師傅資料')).toBeNull();
    expect(serviceSettingPriceText({ id: 2, name: '直接支付司機', description: '直接支付師傅', price: 0 })).toContain('免費');
  });
  it('serializer preserves unknown, zero, remark and protection basis instead of Number(null)||0', () => {
    expect(serializeShipmentServiceItem({ id: 2, name: '服務', price: null, remark: '保留提示' })).toMatchObject({ id: '2', price: null, remark: '保留提示' });
    expect(serializeShipmentServiceItem({ id: 2, price: 0 }).price).toBe(0);
    expect(serializeShipmentServiceItem({ id: 9, price: 0, pricingBasis: 'BASIC_FREIGHT_PERCENTAGE' }).price).toBeNull();
  });
  it('legacy lookup includes disabled rows and does not persist anything', async () => {
    db.rows = items.map(item => ({ ...item, isActive: false }));
    const [rows] = await readShipmentAdditionalServiceDisplays([[2, 3]]); expect(rows.map(r => r.name)).toEqual(items.map(i => i.name)); expect(db.select).toHaveBeenCalledTimes(1);
    await readShipmentAdditionalServiceDisplays([{ '2': { name: '歷史名稱', price: 10 } }]); expect(db.select).toHaveBeenCalledTimes(1);
  });
  it('fixed server snapshot CAS rejects changed price/terms/disabled row, no recalculation', async () => {
    let rows = items; const tx: any = { select: () => ({ from: () => ({ where: () => ({ orderBy: () => ({ for: async () => rows }) }) }) }) };
    const resolved = resolveShipmentAdditionalServices(['2'], items, context);
    await expect(assertLockedAdditionalServiceSnapshots(tx, resolved)).resolves.toBeUndefined();
    for (const patch of [{ price: 5 }, { remark: '今日條款' }, { name: '改名' }, { isActive: false }]) { rows = [{ ...items[0], ...patch } as any]; await expect(assertLockedAdditionalServiceSnapshots(tx, resolved)).rejects.toMatchObject({ code: 'CONFLICT' }); }
  });
});

it('1508 REST writer preserves selected customer note but not client price/name, ignores false selections',()=>{expect(serializeShipmentServiceSelection({'2':{selected:true,note:'三樓',name:'偽造',price:999},'3':false,'4':{selected:false},'5':true})).toEqual({'2':{selected:true,note:'三樓'},'5':true});});
it('1508 protection snapshot saves known calculated amount; pending remains null',()=>{const service:any={id:'9',name:'保障',price:0,transportProtection:{config:{termsText:'當時條款'}}};expect(cleanShipmentAdditionalServices({'9':true},[service],50)['9'].price).toBe(50);expect(cleanShipmentAdditionalServices({'9':true},[service])['9'].price).toBeNull();});

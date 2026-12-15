import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { INTEGER_CHECKOUT_RULE, floorWholeTwdDiscountCents, assertNewCheckoutCoins, assertNewCheckoutWholeCents, readIntegerCheckoutRule } from './services/integerCheckoutPricing';
import { applyMembershipFreightPricing, type MembershipFreightPricing } from './services/pricing';
import { protectionSettingsDraft, buildProtectionAdminSave } from '../client/src/lib/transportProtectionSettingsDomain';
import { DEFAULT_PROTECTION_TERMS } from '../client/src/lib/transportProtectionTerms';
import { PROTECTION_BASIS_TEXT } from '../client/src/lib/transportProtectionDisplay';
import { AdditionalServices } from '../client/src/components/AdditionalServices';
const benefit = { membershipId: '11111111-1111-4111-8111-111111111111', configRevision: 'synthetic-v1', startsAt: '2026-12-01T00:00:00.000Z', endsAt: '2027-12-01T00:00:00.000Z', discountBps: 100, referralMultiplierBps: 10000, evidenceReference: 'synthetic', snapshotHash: 'a'.repeat(64) };
const pricing: MembershipFreightPricing = { version: 1, unit: 'TWD_CENTS', ordinaryDiscountBps: 0, benefit };
it('新單5555基本運費1%只折整元55；歷史仍55元55分且不回改', () => {
  const input = { eligibleMainCents: 555500, legacyDiscountedShippingCents: 555500, ordinaryDiscountRate: 1 };
  const historical = applyMembershipFreightPricing({ ...input, pricing }); const saved = JSON.stringify(historical);
  const fresh = applyMembershipFreightPricing({ ...input, pricing: { ...pricing, integerCheckoutRule: INTEGER_CHECKOUT_RULE } });
  expect(fresh).toMatchObject({ additionalDiscountCents: 5500, payableShippingCents: 550000, integerCheckoutRule: INTEGER_CHECKOUT_RULE });
  expect(historical).toMatchObject({ additionalDiscountCents: 5555, payableShippingCents: 549945 }); expect(JSON.stringify(historical)).toBe(saved);
});
it('新單5000基本運費門檻、10幣步進與未知規則 fail closed；歷史17幣不改', () => {
  expect(applyMembershipFreightPricing({ eligibleMainCents: 499900, legacyDiscountedShippingCents: 499900, ordinaryDiscountRate: 1, pricing: { ...pricing, integerCheckoutRule: INTEGER_CHECKOUT_RULE } })?.additionalDiscountCents).toBe(0);
  expect(floorWholeTwdDiscountCents(555500, 100)).toBe(5500); expect(() => assertNewCheckoutCoins(17, INTEGER_CHECKOUT_RULE)).toThrow(); expect(() => assertNewCheckoutCoins(20, INTEGER_CHECKOUT_RULE)).not.toThrow(); expect(() => assertNewCheckoutCoins(17, null)).not.toThrow(); expect(() => assertNewCheckoutWholeCents(549945n, INTEGER_CHECKOUT_RULE)).toThrow(); expect(() => assertNewCheckoutWholeCents(549945n, null)).not.toThrow(); expect(() => readIntegerCheckoutRule({ ...INTEGER_CHECKOUT_RULE, coinStep: 1 })).toThrow();
});
it('保障草稿原5%及3／2／1指定原文保留，更改費率須新條款版且不含啟用命令', () => {
  const draft = protectionSettingsDraft(null); expect(draft).toMatchObject({ ratePercent: '5', general: '3', special: '2', highValue: '1', termsText: DEFAULT_PROTECTION_TERMS });
  const first = buildProtectionAdminSave(draft, null); expect(first).toMatchObject({ rateBps: 500, termsText: DEFAULT_PROTECTION_TERMS }); expect(first).not.toHaveProperty('isActive');
  const config = { version: 1 as const, serviceItemId: 99, rateBps: 500, basis: 'BASIC_FREIGHT' as const, rounding: 'TWD_HALF_UP' as const, termsVersion: '1', termsText: DEFAULT_PROTECTION_TERMS };
  expect(() => buildProtectionAdminSave({ ...draft, ratePercent: '6' }, config)).toThrow('更新條款版本'); expect(buildProtectionAdminSave({ ...draft, ratePercent: '6', termsVersion: '2' }, config).rateBps).toBe(600);
  expect(PROTECTION_BASIS_TEXT).toContain('只按純基本運費'); expect(PROTECTION_BASIS_TEXT).toContain('不含低消補差');
});
it('附加服務真render含原指定提示與客戶備註；直接支付司機不假平台收費', () => {
  const html = renderToStaticMarkup(<AdditionalServices raw={{ '99': { selected: true, id: '99', name: '運輸保障', price: null, pricingBasis: 'BASIC_FREIGHT_PERCENTAGE', remark: DEFAULT_PROTECTION_TERMS }, '8': { selected: true, id: '8', name: '搬運服務', price: 0, remark: '請現場直接支付給司機，非平台收取', note: '請先電話聯繫' } }} />);
  expect(html).toContain(DEFAULT_PROTECTION_TERMS); expect(html).toContain('保障費待確認（不是零元）'); expect(html).toContain('直接支付司機'); expect(html).toContain('客戶備註：請先電話聯繫'); expect(html).not.toContain('免費');
});

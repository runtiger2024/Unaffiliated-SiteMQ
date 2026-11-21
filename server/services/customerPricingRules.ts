import { resolveSeaExpressRules, isSeaExpressCategory, type NormalizedRateConfig } from "./pricing";
/** Pure explanation of the exact existing normalized rules, never an alternate calculator. */
export function customerPricingRules(rates: NormalizedRateConfig) {
  const sea = resolveSeaExpressRules(rates.seaExpress);
  const explain = (rules: typeof sea, ratePerKg: number) => ({ ratePerKg, volumeDivisor: rules.volumeDivisor, minWeightForFreeDelivery: rules.minWeightForFreeDelivery,
    underweightDeliveryFee: rules.underweightDeliveryFee, maxPackedWeight: rules.maxPackedWeight, transferBoardThresholdCai: rules.transferBoardThresholdCai, caiVolumeDivisor: rules.caiVolumeDivisor,
    formula: `計費重量取終包材積重（長×寬×高÷${rules.volumeDivisor}）與整包實重較大者；每公斤 ${ratePerKg} 元。`,
    deliveryNotice: `每個最後出貨包實重低於 ${rules.minWeightForFreeDelivery} 公斤加收派送費 ${rules.underweightDeliveryFee} 元；依各包實重判定。`,
    packingNotice: `單包不得超過 ${rules.maxPackedWeight} 公斤；材積達 ${rules.transferBoardThresholdCai} 材提示轉板，實際費用另確認。` });
  return { seaExpress: { ...explain(sea, rates.seaExpress.ratePerKg), minimumCharge: rates.seaExpress.minimumCharge, ...(rates.seaExpress.minimumChargeableWeightKg === undefined ? {} : { minimumChargeableWeightKg: rates.seaExpress.minimumChargeableWeightKg }) },
    categories: rates.categoryOrder.map(key => { const c = rates.categories[key]; return { key, name: c.name, weightRate: c.weightRate, volumeRate: c.volumeRate,
      ...(isSeaExpressCategory(c) ? { seaExpress: explain(resolveSeaExpressRules(rates.seaExpress, c), c.weightRate) } : {}) }; }),
    furnitureMinimumCharge: rates.constants.MINIMUM_CHARGE };
}

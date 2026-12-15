import { INTEGER_CHECKOUT_RULE, floorWholeTwdDiscountCents, readIntegerCheckoutRule, type IntegerCheckoutRule } from './integerCheckoutPricing';
import { seaExpressOrderMinimum } from "../../shared/seaExpressMinimum";
import {
  DEFAULT_SEA_EXPRESS_RULES,
  resolveSeaExpressRules,
  type SeaCategoryRate,
  type SeaExpressRules,
} from "../../shared/seaExpress";
export {
  calculateSeaExpressPackedUnit,
  isSeaExpressCategory,
  resolveSeaExpressRules,
  SeaExpressPackingError,
} from "../../shared/seaExpress";
export type { SeaExpressPackedUnit, SeaExpressRules, SeaCategoryRate } from "../../shared/seaExpress";

/**
 * 共用運費計價引擎。
 *
 * 本模組是公開試算與實際集運單結帳的單一規則來源，避免同一組費率
 * 分散於多個 router 而造成客戶試算與實際收費不一致。
 */

export type OversizedTier = {
  /** 最長單一邊達到（含）此尺寸時採用此級距，單位：cm */
  threshold: number;
  /** 整筆訂單的超長附加費，單位：TWD */
  fee: number;
};

export type ShippingConstants = {
  VOLUME_DIVISOR: number;
  CBM_TO_CAI_FACTOR: number;
  MINIMUM_CHARGE: number;
  OVERWEIGHT_LIMIT: number;
  OVERWEIGHT_FEE: number;
  OVERSIZED_TIERS: OversizedTier[];
  OVERSIZED_STEP_CM: number;
  OVERSIZED_STEP_FEE: number;
};

export type SeaExpressRates = SeaExpressRules & {
  enabled: boolean;
  ratePerKg: number;
  volumeDivisor: number;
  actualWeightFactor: number;
  minWeightForFreeDelivery: number;
  underweightDeliveryFee: number;
  minimumCharge: number;
  minimumChargeableWeightKg?: number;
};

export const DEFAULT_RATE_CONFIG = {
  categories: {
    general: { name: "一般傢俱", description: "沙發、床架床組、桌椅、櫃子、書架..", weightRate: 22, volumeRate: 125 },
    special_a: { name: "特殊傢俱A", description: "大理石、岩板傢俱、一般馬桶、床墊、地板、格柵、屏風、洞洞板、衛浴配件、水龍頭、浴櫃、臉盆、水槽、窗簾、地毯..", weightRate: 32, volumeRate: 184 },
    special_b: { name: "特殊傢俱B", description: "門、背景岩板、鏡子、玻璃屏風、智能傢俱、建材類、燈具、保險箱、鏡櫃..", weightRate: 40, volumeRate: 224 },
    special_c: { name: "特殊傢俱C (電器類)", description: "智能馬桶、冰箱、洗衣機、熱泵、帶電大家電", weightRate: 50, volumeRate: 274 },
    special_equipment: { name: "特殊設備（機械類）", description: "機械設備、工業工具、設備零組件與其他需專案確認的特殊貨物", weightRate: 55, volumeRate: 300 },
  },
  categoryOrder: ["general", "special_a", "special_b", "special_c", "special_equipment"],
  constants: {
    VOLUME_DIVISOR: 28317,
    CBM_TO_CAI_FACTOR: 35.3,
    MINIMUM_CHARGE: 2000,
    OVERWEIGHT_LIMIT: 100,
    OVERWEIGHT_FEE: 1000,
    // 超長級距採 >= 判定；只收全單命中的最高級距一次。
    OVERSIZED_TIERS: [
      { threshold: 300, fee: 1500 },
      { threshold: 400, fee: 2000 },
    ],
    // 大於最高自訂級距時，按每個完整級距遞增。
    OVERSIZED_STEP_CM: 100,
    OVERSIZED_STEP_FEE: 500,
  } satisfies ShippingConstants,
  seaExpress: {
    enabled: true,
    ratePerKg: 45,
    ...DEFAULT_SEA_EXPRESS_RULES,
    // 僅保留歷史 DTO／舊快照欄位；V398 終包計價不使用實重係數。
    actualWeightFactor: 0.5,
    minimumCharge: 200,
  } satisfies SeaExpressRates,
};

function finiteNumber(value: unknown, fallback: number) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export interface NormalizedRateConfig {
  categories: Record<string, SeaCategoryRate>;
  categoryOrder: string[];
  constants: ShippingConstants;
  seaExpress: SeaExpressRates;
  procurement?: { exchangeRate: number; serviceFeeRate: number; minServiceFee: number };
  [key: string]: unknown;
}

function objectRecord(value: unknown): Record<string, unknown> {
  if (typeof value === "string") {
    try { return objectRecord(JSON.parse(value)); } catch { return {}; }
  }
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

/** 補齊設定但不猜分類模式、不變更單價；新門檻不存在時才使用預設值。 */
export function normalizeRateConfig(raw: unknown): NormalizedRateConfig {
  const config = objectRecord(raw);
  const rawCategories = objectRecord(config.categories);
  const categories: Record<string, SeaCategoryRate> = { ...DEFAULT_RATE_CONFIG.categories };
  for (const [key, value] of Object.entries(rawCategories)) {
    const category = objectRecord(value);
    const fallback = categories[key];
    categories[key] = {
      ...category,
      name: typeof category.name === "string" ? category.name : fallback?.name ?? key,
      description: typeof category.description === "string" ? category.description : fallback?.description ?? "",
      weightRate: finiteNumber(category.weightRate, fallback?.weightRate ?? 0),
      volumeRate: finiteNumber(category.volumeRate, fallback?.volumeRate ?? 0),
      ...(typeof category.color === "string" ? { color: category.color } : {}),
      ...(category.pricingMode === "sea_express" || category.pricingMode === "sea_furniture" ? { pricingMode: category.pricingMode } : {}),
      ...(category.seaExpress !== undefined ? { seaExpress: normalizeRuleOverrides(category.seaExpress) } : {}),
    };
  }
  const suppliedOrder = Array.isArray(config.categoryOrder) ? config.categoryOrder.filter((key): key is string => typeof key === "string" && key in categories) : [];
  const categoryOrder = [...suppliedOrder, ...Object.keys(categories).filter((key) => !suppliedOrder.includes(key))];
  const rawConstants = objectRecord(config.constants);
  const rawSeaExpress = objectRecord(config.seaExpress);
  const suppliedTiers = normalizeOversizedTiers(rawConstants.OVERSIZED_TIERS);
  return {
    ...config,
    categories,
    categoryOrder,
    constants: {
      ...DEFAULT_RATE_CONFIG.constants,
      ...rawConstants,
      VOLUME_DIVISOR: finiteNumber(rawConstants.VOLUME_DIVISOR, DEFAULT_RATE_CONFIG.constants.VOLUME_DIVISOR),
      CBM_TO_CAI_FACTOR: finiteNumber(rawConstants.CBM_TO_CAI_FACTOR, DEFAULT_RATE_CONFIG.constants.CBM_TO_CAI_FACTOR),
      MINIMUM_CHARGE: finiteNumber(rawConstants.MINIMUM_CHARGE, DEFAULT_RATE_CONFIG.constants.MINIMUM_CHARGE),
      OVERSIZED_TIERS: suppliedTiers.length > 0 ? suppliedTiers : DEFAULT_RATE_CONFIG.constants.OVERSIZED_TIERS,
      OVERWEIGHT_LIMIT: finiteNumber(rawConstants.OVERWEIGHT_LIMIT, DEFAULT_RATE_CONFIG.constants.OVERWEIGHT_LIMIT),
      OVERWEIGHT_FEE: finiteNumber(rawConstants.OVERWEIGHT_FEE, DEFAULT_RATE_CONFIG.constants.OVERWEIGHT_FEE),
      OVERSIZED_STEP_CM: finiteNumber(rawConstants.OVERSIZED_STEP_CM, DEFAULT_RATE_CONFIG.constants.OVERSIZED_STEP_CM),
      OVERSIZED_STEP_FEE: finiteNumber(rawConstants.OVERSIZED_STEP_FEE, DEFAULT_RATE_CONFIG.constants.OVERSIZED_STEP_FEE),
    },
    seaExpress: {
      ...DEFAULT_RATE_CONFIG.seaExpress,
      ...rawSeaExpress,
      ...resolveSeaExpressRules(normalizeRuleOverrides(rawSeaExpress)),
      enabled: typeof rawSeaExpress.enabled === "boolean" ? rawSeaExpress.enabled : DEFAULT_RATE_CONFIG.seaExpress.enabled,
      ratePerKg: finiteNumber(rawSeaExpress.ratePerKg, DEFAULT_RATE_CONFIG.seaExpress.ratePerKg),
      minimumCharge: seaExpressOrderMinimum({ ratePerKg: finiteNumber(rawSeaExpress.ratePerKg, DEFAULT_RATE_CONFIG.seaExpress.ratePerKg), minimumCharge: finiteNumber(rawSeaExpress.minimumCharge, DEFAULT_RATE_CONFIG.seaExpress.minimumCharge), ...(Object.prototype.hasOwnProperty.call(rawSeaExpress, "minimumChargeableWeightKg") ? { minimumChargeableWeightKg: rawSeaExpress.minimumChargeableWeightKg as number } : {}) }),
      actualWeightFactor: finiteNumber(rawSeaExpress.actualWeightFactor, DEFAULT_RATE_CONFIG.seaExpress.actualWeightFactor),
    },
  };
}

function normalizeRuleOverrides(raw: unknown): Partial<SeaExpressRules> {
  const values = objectRecord(raw);
  const rules: Partial<SeaExpressRules> = {};
  for (const key of Object.keys(DEFAULT_SEA_EXPRESS_RULES) as Array<keyof SeaExpressRules>) {
    if (values[key] !== undefined && values[key] !== null) {
      const parsed = Number(values[key]);
      // 無效明確設定交由共用 resolver 拒絕，避免偷偷回退成另一組費率。
      rules[key] = parsed;
    }
  }
  resolveSeaExpressRules(rules);
  return rules;
}

export function normalizeOversizedTiers(value: unknown): OversizedTier[] {
  if (!Array.isArray(value)) return [];
  const unique = new Map<number, OversizedTier>();
  for (const item of value) {
    const record = objectRecord(item);
    const threshold = finiteNumber(record.threshold, NaN);
    const fee = finiteNumber(record.fee, NaN);
    if (Number.isFinite(threshold) && threshold > 0 && Number.isFinite(fee) && fee >= 0) {
      unique.set(threshold, { threshold, fee });
    }
  }
  return Array.from(unique.values()).sort((a, b) => a.threshold - b.threshold);
}

export type SeaMeasurement = {
  length?: number | null;
  width?: number | null;
  height?: number | null;
  weight?: number | null;
};

/**
 * 以整筆訂單量測資料計算超長與超重附加費。
 * 超長費、超重費均最多各收一次；門檻一律採 >=。
 */
export function calculateSeaOrderSurcharges(measurements: SeaMeasurement[], constants: ShippingConstants) {
  let longestSide = 0;
  let hasOverweightItem = false;
  const overweightLimit = finiteNumber(constants.OVERWEIGHT_LIMIT, DEFAULT_RATE_CONFIG.constants.OVERWEIGHT_LIMIT);

  for (const item of measurements) {
    const sides = [item.length, item.width, item.height]
      .map((side) => finiteNumber(side, 0))
      .filter((side) => side > 0);
    longestSide = Math.max(longestSide, ...sides, 0);
    if (finiteNumber(item.weight, 0) >= overweightLimit) hasOverweightItem = true;
  }

  const oversized = calculateOversizedSurcharge(longestSide, constants);
  const overweightFee = hasOverweightItem ? finiteNumber(constants.OVERWEIGHT_FEE, 0) : 0;

  return {
    longestSide,
    hasOversizedItem: oversized.applies,
    hasOverweightItem,
    totalOversizedFee: oversized.fee,
    totalOverweightFee: overweightFee,
    oversizedTier: oversized.tier,
    oversizedTierDescription: oversized.description,
    overweightLimit,
  };
}

export function calculateOversizedSurcharge(longestSide: number, constants: ShippingConstants) {
  const tiers = normalizeOversizedTiers(constants.OVERSIZED_TIERS);
  if (tiers.length === 0 || longestSide <= 0) {
    return { applies: false, fee: 0, tier: null as OversizedTier | null, description: "" };
  }

  const matchedTiers = tiers.filter((tier) => longestSide >= tier.threshold);
  if (matchedTiers.length === 0) {
    return { applies: false, fee: 0, tier: null as OversizedTier | null, description: "" };
  }

  const baseTier = matchedTiers[matchedTiers.length - 1];
  const highestDefinedTier = tiers[tiers.length - 1];
  const stepCm = finiteNumber(constants.OVERSIZED_STEP_CM, 0);
  const stepFee = finiteNumber(constants.OVERSIZED_STEP_FEE, 0);

  if (baseTier.threshold === highestDefinedTier.threshold && stepCm > 0 && stepFee >= 0 && longestSide >= highestDefinedTier.threshold) {
    const additionalSteps = Math.floor((longestSide - highestDefinedTier.threshold) / stepCm);
    const fee = highestDefinedTier.fee + additionalSteps * stepFee;
    const appliedTier = { threshold: highestDefinedTier.threshold + additionalSteps * stepCm, fee };
    return {
      applies: true,
      fee,
      tier: appliedTier,
      description: `最長邊 ${longestSide}cm，適用 ≥ ${appliedTier.threshold}cm 超長級距`,
    };
  }

  return {
    applies: true,
    fee: baseTier.fee,
    tier: baseTier,
    description: `最長邊 ${longestSide}cm，適用 ≥ ${baseTier.threshold}cm 超長級距`,
  };
}

export type SeaExpressItemInput = {
  weight: number;
  length: number;
  width: number;
  height: number;
  ratePerKg: number;
  volumeDivisor: number;
  actualWeightFactor: number;
  minWeightForFreeDelivery: number;
  underweightDeliveryFee: number;
};

/** @deprecated 僅限 V67–V397 歷史公式相容。V398 現行路徑必須用 calculateSeaExpressPackedUnit。 */
export function calculateSeaExpressItem(input: SeaExpressItemInput) {
  const volumetricWeight = (input.length * input.width * input.height) / input.volumeDivisor;
  const actualWeightComponent = input.weight * input.actualWeightFactor;
  const chargeableWeight = volumetricWeight + actualWeightComponent;
  const freight = chargeableWeight * input.ratePerKg;
  const deliveryFee = input.weight < input.minWeightForFreeDelivery ? input.underweightDeliveryFee : 0;

  return {
    weight: input.weight,
    volumetricWeight: parseFloat(volumetricWeight.toFixed(3)),
    actualWeightComponent: parseFloat(actualWeightComponent.toFixed(3)),
    actualWeightFactor: input.actualWeightFactor,
    chargeableWeight: parseFloat(chargeableWeight.toFixed(3)),
    freight: Math.round(freight),
    deliveryFee,
    total: Math.round(freight) + deliveryFee,
  };
}

/** Paid membership is frozen upstream, never recomputed by cashier/payment replay. */
export type MembershipFreightPricing = {
  version: 1; unit: 'TWD_CENTS'; ordinaryDiscountBps: number;
  benefit: import('./businessMembershipBenefits').MembershipBenefitSnapshot | null;
  integerCheckoutRule?: IntegerCheckoutRule;
};
/** Legacy ordinary-tier discount retains its original scope and rounding. Only the
 * additional BETTER membership reduction is applied to pure eligible main freight;
 * minimum top-up/remote/overweight/oversize/services/protection bases do not change. */
export function applyMembershipFreightPricing(input: {
  eligibleMainCents: number; legacyDiscountedShippingCents: number;
  ordinaryDiscountRate: number; pricing: MembershipFreightPricing | null | undefined;
}) {
  const { pricing } = input;
  if (!pricing?.benefit) return null;
  if (![input.eligibleMainCents,input.legacyDiscountedShippingCents,pricing.ordinaryDiscountBps].every(Number.isSafeInteger) || input.eligibleMainCents<0 || input.legacyDiscountedShippingCents<0 || pricing.ordinaryDiscountBps<0 || pricing.ordinaryDiscountBps>10000) throw new Error('MEMBERSHIP_FREIGHT_CENTS_INVALID');
  const expectedOrdinaryBps=Math.round((1-input.ordinaryDiscountRate)*10000);
  if(pricing.version!==1||pricing.unit!=='TWD_CENTS'||!Number.isFinite(input.ordinaryDiscountRate)||input.ordinaryDiscountRate<0||input.ordinaryDiscountRate>1||expectedOrdinaryBps!==pricing.ordinaryDiscountBps||!Number.isSafeInteger(pricing.benefit.discountBps)||pricing.benefit.discountBps<0||pricing.benefit.discountBps>10000)throw new Error('MEMBERSHIP_FROZEN_PRICING_INVALID');
  const effectiveDiscountBps=Math.max(pricing.ordinaryDiscountBps,pricing.benefit.discountBps);
  const roundedDiscount=(bps:number)=>Number((BigInt(input.eligibleMainCents)*BigInt(bps)+5000n)/10000n);
  const rule=readIntegerCheckoutRule(pricing.integerCheckoutRule);
  const minimumEligibleMainCents=pricing.benefit.minimumEligibleMainCents??(rule?500000:0);
  if(!Number.isSafeInteger(minimumEligibleMainCents)||minimumEligibleMainCents<0)throw new Error('MEMBERSHIP_FROZEN_THRESHOLD_INVALID');
  const qualifiedDiscountBps=input.eligibleMainCents<minimumEligibleMainCents?pricing.ordinaryDiscountBps:effectiveDiscountBps;
  const ordinaryMainDiscountCents=roundedDiscount(pricing.ordinaryDiscountBps);
  // Preserve the original ordinary-tier entitlement. Only the additional BETTER
  // membership reduction is rounded down to a whole TWD on newly stamped quotes.
  const candidate=rule?floorWholeTwdDiscountCents(input.eligibleMainCents,qualifiedDiscountBps):roundedDiscount(qualifiedDiscountBps);
  const additional=rule?Math.max(0,Math.floor((candidate-ordinaryMainDiscountCents)/100)*100):candidate-ordinaryMainDiscountCents;
  const effectiveMainDiscountCents=ordinaryMainDiscountCents+additional;
  const additionalDiscountCents=effectiveMainDiscountCents-ordinaryMainDiscountCents;
  const payableShippingCents=input.legacyDiscountedShippingCents-additionalDiscountCents;
  if(payableShippingCents<0)throw new Error('MEMBERSHIP_MAIN_SPLIT_INVALID');
  return {version:1 as const,unit:'TWD_CENTS' as const,eligibleMainCents:input.eligibleMainCents,ordinaryDiscountBps:pricing.ordinaryDiscountBps,effectiveDiscountBps:qualifiedDiscountBps,ordinaryMainDiscountCents,effectiveMainDiscountCents,additionalDiscountCents,payableShippingCents,benefit:pricing.benefit,...(rule?{integerCheckoutRule:rule,minimumEligibleMainCents}:{})};
}
/** Exact conversion for original server-computed monetary values, not client inputs. */
export function membershipPricingCents(value:number):number {
  if(!Number.isFinite(value)||value<0)throw new Error('MEMBERSHIP_PRICING_AMOUNT_INVALID');
  const rounded=Math.round(value*100);if(!Number.isSafeInteger(rounded)||Math.abs(value-rounded/100)>1e-8)throw new Error('MEMBERSHIP_PRICING_EXACT_CENTS_REQUIRED');return rounded;
}
export type CheckoutBenefitBasis = {
  version: 1; unit: 'TWD_CENTS'; origin: 'ORIGINAL_SERVER_PRICING';
  eligibleMainCents: number; existingMainDiscountCents: number; totalCents: number;
};
/** New original pricing only. Split pure main from ALL excluded charges before
 * applying the ordinary rate. If aggregate whole-TWD rounding cannot reconcile
 * these exact cent components, there is no authoritative coupon basis. Never
 * infer main freight from totalCost or repair/reprice a historical order. */
export function makeCheckoutBenefitBasis(input: {
  mainKnown: boolean; mainBeforeDiscount: number; excludedBeforeDiscount: number;
  ordinaryDiscountRate: number; legacyDiscountedShipping: number;
  additionalServicesCost: number; totalCost: number;
  membershipQuote: ReturnType<typeof applyMembershipFreightPricing>;
}): CheckoutBenefitBasis | null {
  try {
    if (!input.mainKnown) return null;
    const main = membershipPricingCents(input.mainBeforeDiscount);
    const excluded = membershipPricingCents(input.excludedBeforeDiscount);
    const legacy = membershipPricingCents(input.legacyDiscountedShipping);
    const services = membershipPricingCents(input.additionalServicesCost);
    const total = membershipPricingCents(input.totalCost);
    const rate = input.ordinaryDiscountRate, bps = Math.round(rate * 10000);
    if (!Number.isFinite(rate) || rate < 0 || rate > 1 || Math.abs(rate * 10000 - bps) > 1e-7) return null;
    const mainNumerator = BigInt(main) * BigInt(bps), excludedNumerator = BigInt(excluded) * BigInt(bps);
    if (mainNumerator % 10000n || excludedNumerator % 10000n || (mainNumerator + excludedNumerator) / 10000n !== BigInt(legacy)) return null;
    const ordinaryDiscount = main - Number(mainNumerator / 10000n), membership = input.membershipQuote;
    if (membership && (membership.eligibleMainCents !== main || membership.ordinaryMainDiscountCents !== ordinaryDiscount || membership.payableShippingCents !== legacy - membership.additionalDiscountCents)) return null;
    const existingMainDiscountCents = membership?.effectiveMainDiscountCents ?? ordinaryDiscount;
    if (!Number.isSafeInteger(existingMainDiscountCents) || existingMainDiscountCents < 0 || existingMainDiscountCents > main || legacy - (membership?.additionalDiscountCents ?? 0) + services !== total) return null;
    return { version: 1, unit: 'TWD_CENTS', origin: 'ORIGINAL_SERVER_PRICING', eligibleMainCents: main, existingMainDiscountCents, totalCents: total };
  } catch { return null; }
}
export async function readMembershipFreightPricing(tx:import('./businessMembershipBenefits').MembershipBenefitTx,input:{ownerId:number;at:Date;ordinaryDiscountRate:number}):Promise<MembershipFreightPricing> {
  const rate=input.ordinaryDiscountRate,bps=Math.round((1-rate)*10000);
  if(!Number.isFinite(rate)||rate<0||rate>1||Math.abs((1-rate)*10000-bps)>1e-7)throw new Error('MEMBERSHIP_ORDINARY_DISCOUNT_INVALID');
  const {quoteMembershipShipping}=await import('./businessMembershipBenefits');
  const quoted=await quoteMembershipShipping(tx,{ownerId:input.ownerId,at:input.at,eligibleMainShippingCents:0,ordinaryDiscountBps:bps});
  return {version:1,unit:'TWD_CENTS',ordinaryDiscountBps:bps,benefit:quoted.benefit,integerCheckoutRule:INTEGER_CHECKOUT_RULE};
}

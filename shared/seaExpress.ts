/** V398 海快：來源商品與最後打包出貨單位必須分開。單位 cm / kg / TWD。 */
export type SeaPricingMode = "sea_furniture" | "sea_express";

export interface SeaExpressRules {
  volumeDivisor: number;
  minWeightForFreeDelivery: number;
  underweightDeliveryFee: number;
  maxPackedWeight: number;
  transferBoardThresholdCai: number;
  /** 一材的 cm³；與材積重的 kg 除數不是同一個設定。 */
  caiVolumeDivisor: number;
}

export const DEFAULT_SEA_EXPRESS_RULES: Readonly<SeaExpressRules> = {
  volumeDivisor: 9000,
  minWeightForFreeDelivery: 10,
  underweightDeliveryFee: 100,
  maxPackedWeight: 30,
  transferBoardThresholdCai: 10,
  caiVolumeDivisor: 28317,
};

export interface SeaCategoryRate {
  name: string;
  description: string;
  weightRate: number;
  volumeRate: number;
  color?: string;
  /** 缺省保持既有家具規則，絕不由 ID／名稱猜測模式。 */
  pricingMode?: SeaPricingMode;
  seaExpress?: Partial<SeaExpressRules>;
}

export interface SeaExpressSourceAllocation {
  /** items 陣列的零起算索引；quantity 是分配到此終包的來源件數。 */
  itemIndex: number;
  quantity: number;
}

export interface SeaExpressPackedUnit {
  packingUnit: "final_packed_unit";
  measurementStatus: "estimated" | "measured";
  id?: string;
  name?: string;
  type?: string;
  /** 整包總實重，含外箱／包材，不是來源商品的單件重量。 */
  weight: number;
  /** 客戶估填或倉庫實測的最後外箱，禁止來源體積加總反造長寬高。 */
  length: number;
  width: number;
  height: number;
  sources?: SeaExpressSourceAllocation[];
}

export function isSeaExpressCategory(category: Pick<SeaCategoryRate, "pricingMode"> | undefined): boolean {
  return category?.pricingMode === "sea_express";
}

const ruleKeys = Object.keys(DEFAULT_SEA_EXPRESS_RULES) as Array<keyof SeaExpressRules>;
export function resolveSeaExpressRules(global: Partial<SeaExpressRules> = {}, category?: Pick<SeaCategoryRate, "seaExpress">): SeaExpressRules {
  const resolved = { ...DEFAULT_SEA_EXPRESS_RULES };
  for (const key of ruleKeys) {
    const value = category?.seaExpress?.[key] ?? global[key] ?? resolved[key];
    const requiresPositive = key === "volumeDivisor" || key === "maxPackedWeight" || key === "caiVolumeDivisor";
    if (!Number.isFinite(value) || (requiresPositive ? value <= 0 : value < 0)) {
      throw new Error(`海快設定 ${key} 必須是${requiresPositive ? "大於零" : "非負"}的有限數值`);
    }
    resolved[key] = value;
  }
  return resolved;
}

export class SeaExpressPackingError extends Error {
  constructor(public readonly reason: "INVALID_MEASUREMENT" | "PACKED_WEIGHT_LIMIT" | "UNCONFIRMED_PACKING", message: string) {
    super(message);
    this.name = "SeaExpressPackingError";
  }
}

export function seaExpressTransferBoardNotice(rules: SeaExpressRules): string {
  return `最後外箱體積超過 ${rules.transferBoardThresholdCai} 材，新竹貨運如收取轉板費，依實際帳單實報實銷（非固定費、非必收）。`;
}

/** 每次呼叫恰好一個終包；金額沿用海快原本整元四捨五入，門檻用未進位實重。 */
export function calculateSeaExpressPackedUnit(unit: SeaExpressPackedUnit, config: SeaExpressRules, ratePerKg: number) {
  const rules = resolveSeaExpressRules(config);
  if (unit.packingUnit !== "final_packed_unit" || !["estimated", "measured"].includes(unit.measurementStatus)) {
    throw new SeaExpressPackingError("UNCONFIRMED_PACKING", "須明確提供最後打包出貨包及外箱量測狀態；來源箱不能冒充終包。");
  }
  if (![unit.length, unit.width, unit.height, unit.weight].every(value => Number.isFinite(value) && value > 0) || !Number.isFinite(ratePerKg) || ratePerKg < 0) {
    throw new SeaExpressPackingError("INVALID_MEASUREMENT", "海快須填寫最後外箱長寬高及整包總實重，且數值必須大於零。");
  }
  if (unit.weight > rules.maxPackedWeight) {
    throw new SeaExpressPackingError("PACKED_WEIGHT_LIMIT", `最後打包出貨包整包實重不得超過 ${rules.maxPackedWeight}kg，請拆包或聯絡客服；不適用家具超重費。`);
  }
  const volumeCm3 = unit.length * unit.width * unit.height;
  if (!Number.isFinite(volumeCm3)) throw new SeaExpressPackingError("INVALID_MEASUREMENT", "最後外箱體積超出可計算範圍。");
  const volumetricWeight = volumeCm3 / rules.volumeDivisor;
  const chargeableWeight = Math.max(volumetricWeight, unit.weight);
  const freight = Math.round(chargeableWeight * ratePerKg);
  const deliveryFee = unit.weight < rules.minWeightForFreeDelivery ? rules.underweightDeliveryFee : 0;
  const volumeCai = volumeCm3 / rules.caiVolumeDivisor;
  const transferBoardWarning = volumeCai > rules.transferBoardThresholdCai;
  return {
    ...unit,
    mode: "sea_express" as const,
    isFinalMeasurement: unit.measurementStatus === "measured",
    weight: unit.weight,
    singleWeight: unit.weight,
    volumetricWeight,
    chargeableWeight,
    chargeableBasis: volumetricWeight > unit.weight ? "volumetric_weight" as const : "actual_weight" as const,
    deliveryFeeBasis: "packed_unit_actual_weight" as const,
    ratePerKg,
    volumeDivisor: rules.volumeDivisor,
    volumeCm3,
    volumeCbm: volumeCm3 / 1_000_000,
    volumeCai,
    freight,
    deliveryFee,
    total: freight + deliveryFee,
    transferBoardWarning,
    transferBoardNotice: transferBoardWarning ? seaExpressTransferBoardNotice(rules) : null,
    // 轉板費不是自動收費項，不可捏造固定值。
    transferBoardFee: null,
    rulesApplied: { ...rules },
  };
}

export type SeaExpressPackedUnitResult = ReturnType<typeof calculateSeaExpressPackedUnit>;

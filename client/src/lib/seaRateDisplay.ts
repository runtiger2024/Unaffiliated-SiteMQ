/** Pure customer presentation. Never resolves fallback rules, calculates a quote or changes a DTO. */
export type DisplaySeaRules = {
  volumeDivisor: number; caiVolumeDivisor: number; minWeightForFreeDelivery: number;
  underweightDeliveryFee: number; maxPackedWeight: number; transferBoardThresholdCai: number;
};
export type SeaRateDisplayInput = {
  pricingMode: "sea_express" | "sea_furniture";
  category: { name?: string; label?: string; weightRate?: number; volumeRate?: number };
  /** Caller passes existing resolved category rules, not guessed defaults. */
  rules?: DisplaySeaRules;
  furnitureConstants?: { VOLUME_DIVISOR?: number; CBM_TO_CAI_FACTOR?: number; MINIMUM_CHARGE?: number };
  minimumCharge?: number;
};
const valid = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0;
const numberText = (value: number) => value.toLocaleString("zh-TW", { maximumFractionDigits: 4 });
const rateText = (value: number | undefined, unit: string) => valid(value) ? `NT$${numberText(value)}/${unit}` : "費率待確認";
/** Separate columns for customer category UI; names and descriptions remain backend wording. */
export function calculatorCategoryFields(category?: { name?: string; description?: string; weightRate?: number; volumeRate?: number; pricingMode?: string }) {
  return {
    name: category?.name?.trim() || "分類名稱待確認",
    description: category?.description?.trim() || "可運內容待確認",
    weightPrice: rateText(category?.weightRate, "kg"),
    volumePrice: rateText(category?.volumeRate, "材"),
    volumeLabel: category?.pricingMode === "sea_express" ? "材積欄位" : "材積單價",
    notice: category?.pricingMode === "sea_express" ? "海快以材積重／實重 kg 計費" : "重量費與材積費取較高者",
  };
}

/** Category IDs stay in option values; all visible content is returned admin data. */
export function calculatorCategoryText(category: { name?: string; description?: string; weightRate?: number; volumeRate?: number; pricingMode?: string }): string {
  const name = category.name?.trim() || "分類名稱待確認";
  const content = category.description?.trim() || "可運內容待確認";
  const volume = rateText(category.volumeRate, "材");
  return `${name}｜可運內容：${content}｜重量 ${rateText(category.weightRate, "kg")}｜${category.pricingMode === "sea_express" ? "材積欄位" : "材積"} ${volume}${category.pricingMode === "sea_express" ? "（海快以材積重／實重 kg 計費）" : ""}`;
}

export function seaRateDisplay(input: SeaRateDisplayInput): { summary: string; details: string[]; unit: "kg" | "材／kg" } {
  const weight = rateText(input.category.weightRate, "kg");
  if (input.pricingMode === "sea_express") {
    const r = input.rules;
    const details = r ? [
      `最後外箱 L×W×H（cm）÷${numberText(r.volumeDivisor)}＝材積重 kg；與含包材整包實重 kg 比較，兩者使用同一公斤單價 ${weight}。`,
      `每一最後出貨包實重 < ${numberText(r.minWeightForFreeDelivery)}kg 加派送費 NT$${numberText(r.underweightDeliveryFee)} 一次；等於門檻不加。每包實重上限 ${numberText(r.maxPackedWeight)}kg。`,
      `外箱材數＝L×W×H÷${numberText(r.caiVolumeDivisor)}，單位是材，不是 kg；超過 ${numberText(r.transferBoardThresholdCai)} 材，轉板費如有依實際帳單計收，不預先加入運費。`,
    ] : ["請選擇海快類別並確認適用費率；需最後外箱尺寸與含包材整包實重。"];
    if (valid(input.minimumCharge)) details.push(`整筆低消 NT$${numberText(input.minimumCharge)}；偏遠費須另確認，金額以倉庫打包後核對為準。`);
    return { summary: `海快｜${weight}，最後外箱材積重／整包實重取較高者`, details, unit: "kg" };
  }
  const c = input.furnitureConstants;
  const details = [
    `每個分箱重量費＝實重 kg × ${weight}；材積費＝材數 × ${rateText(input.category.volumeRate, "材")}；比較兩筆費用，採較高者。`,
    c && valid(c.VOLUME_DIVISOR) && c.VOLUME_DIVISOR > 0 && valid(c.CBM_TO_CAI_FACTOR) && c.CBM_TO_CAI_FACTOR > 0
      ? `單箱材數＝L×W×H（cm）÷${numberText(c.VOLUME_DIVISOR)}，或 CBM×${numberText(c.CBM_TO_CAI_FACTOR)}；單箱先無條件進位，再乘同規格箱數。`
      : "單箱材數依適用尺寸／CBM換算規則無條件進位，再乘同規格箱數；不是直接比較材數與 kg。",
    "不同分箱逐箱輸入；整筆低消、超長、超重與偏遠派送費另依報價明細確認。",
  ];
  const minimum = input.minimumCharge ?? c?.MINIMUM_CHARGE;
  if (valid(minimum)) details.push(`整筆低消 NT$${numberText(minimum)}；此為預估，實際費用以倉庫量測核對為準。`);
  return { summary: `家具｜重量 ${weight}／材積 ${rateText(input.category.volumeRate, "材")}，比較費用取較高者`, details, unit: "材／kg" };
}

export type SeaFreightDisplayDto = { weight: number; volumetricWeight: number; ratePerKg: number; chargeableWeight: number; chargeableBasis: "actual_weight" | "volumetric_weight"; freight: number };
export function seaFreightComparison(unit: SeaFreightDisplayDto) {
  // Both products are unrounded references only. The accepted freight stays exactly the DTO value.
  const actualReference = unit.weight * unit.ratePerKg;
  const volumetricReference = unit.volumetricWeight * unit.ratePerKg;
  return {
    actualReference, volumetricReference, freight: unit.freight, basis: unit.chargeableBasis,
    lines: [
      `整包實重參考費：${numberText(unit.weight)} kg × NT$${numberText(unit.ratePerKg)}/kg＝NT$${numberText(actualReference)}`,
      `材積重參考費：${numberText(unit.volumetricWeight)} kg × NT$${numberText(unit.ratePerKg)}/kg＝NT$${numberText(volumetricReference)}`,
      `採用${unit.chargeableBasis === "volumetric_weight" ? "材積重" : "整包實重"} ${numberText(unit.chargeableWeight)} kg；本包運費 NT$${numberText(unit.freight)}。兩項參考費不是相加，也不是新增費用。`,
    ],
  };
}
export function furnitureCostBasis(weightCost: number, volumeCost: number): string {
  return weightCost === volumeCost ? "重量費／材積費同額" : volumeCost > weightCost ? "材積費（較高者）" : "重量費（較高者）";
}
export function furnitureVolumeLine(item: { calcMethod?: string; length?: number; width?: number; height?: number; cbm?: number; singleVolume?: number }, rules?: { VOLUME_DIVISOR?: number; CBM_TO_CAI_FACTOR?: number }): string {
  const value = valid(item.singleVolume) ? `${numberText(item.singleVolume)} 材` : "待確認";
  if (item.calcMethod === "dimensions" && valid(rules?.VOLUME_DIVISOR) && rules.VOLUME_DIVISOR > 0) return `單箱材數：${item.length}×${item.width}×${item.height}（cm）＝體積 cm³；÷ ${numberText(rules.VOLUME_DIVISOR)}＝${value}（無條件進位）`;
  if (item.calcMethod === "cbm" && valid(rules?.CBM_TO_CAI_FACTOR) && rules.CBM_TO_CAI_FACTOR > 0) return `單箱材數：${item.cbm} CBM × ${numberText(rules.CBM_TO_CAI_FACTOR)}＝${value}（無條件進位）`;
  return `單箱材數：${value}（尺寸／CBM換算後無條件進位）；同規格多箱再乘箱數。`;
}

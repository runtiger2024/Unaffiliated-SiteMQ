import { seaExpressOrderMinimum } from "@shared/seaExpressMinimum";
import {
  DEFAULT_SEA_EXPRESS_RULES, resolveSeaExpressRules,
  type SeaCategoryRate, type SeaExpressRules, type SeaPricingMode,
} from "@shared/seaExpress";

export interface AdminSeaExpressRates extends SeaExpressRules {
  ratePerKg: number;
  minimumCharge: number;
  minimumChargeableWeightKg?: number;
}

export const SEA_EXPRESS_RULE_FIELDS: ReadonlyArray<{
  key: keyof SeaExpressRules; label: string; min: number; step: string;
}> = [
  { key: "volumeDivisor", label: "最後外箱材積重除數 (cm³/kg)", min: 1, step: "1" },
  { key: "minWeightForFreeDelivery", label: "整包實重免派送費門檻 (kg)", min: 0, step: "0.1" },
  { key: "underweightDeliveryFee", label: "未滿門檻派送費 (TWD/最後出貨包)", min: 0, step: "1" },
  { key: "maxPackedWeight", label: "單一最後出貨包實重上限 (kg，含)", min: 0.001, step: "0.1" },
  { key: "transferBoardThresholdCai", label: "轉板提醒體積門檻 (材，超過才提醒)", min: 0, step: "0.1" },
  { key: "caiVolumeDivisor", label: "最後外箱材數換算除數 (cm³/材)", min: 1, step: "1" },
];

/** 本次確認的五個規則；不帶單價、低消、材換算或其他家具設定。 */
export const SEA_EXPRESS_CONFIRMED_PRESET = {
  volumeDivisor: DEFAULT_SEA_EXPRESS_RULES.volumeDivisor,
  minWeightForFreeDelivery: DEFAULT_SEA_EXPRESS_RULES.minWeightForFreeDelivery,
  underweightDeliveryFee: DEFAULT_SEA_EXPRESS_RULES.underweightDeliveryFee,
  maxPackedWeight: DEFAULT_SEA_EXPRESS_RULES.maxPackedWeight,
  transferBoardThresholdCai: DEFAULT_SEA_EXPRESS_RULES.transferBoardThresholdCai,
} satisfies Partial<SeaExpressRules>;

export function applySeaExpressPreset<T extends Partial<SeaExpressRules>>(current: T): T & typeof SEA_EXPRESS_CONFIRMED_PRESET {
  return { ...current, ...SEA_EXPRESS_CONFIRMED_PRESET };
}

function objectRecord(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("海快設定載入不完整，禁止以預設單價保存；請重新載入。");
  return raw as Record<string, unknown>;
}

/** 僅缺省規則使用共享預設；公斤單價／低消必須來自實際載入的設定。 */
export function initializeAdminSeaExpressRates(raw: unknown): AdminSeaExpressRates {
  const value = objectRecord(raw);
  const { ratePerKg, minimumCharge } = value;
  if (typeof ratePerKg !== "number" || !Number.isFinite(ratePerKg) || ratePerKg < 1
    || typeof minimumCharge !== "number" || !Number.isFinite(minimumCharge) || minimumCharge < 0) {
    throw new Error("海快單價或低消載入不完整，禁止猜測或套用預設單價；請重新載入。");
  }
  const rules: Partial<SeaExpressRules> = {};
  for (const { key } of SEA_EXPRESS_RULE_FIELDS) {
    if (value[key] !== undefined) {
      if (typeof value[key] !== "number") throw new Error(`海快設定 ${key} 必須是數值。`);
      rules[key] = value[key];
    }
  }
  const minimum = { ratePerKg, minimumCharge, ...(Object.prototype.hasOwnProperty.call(value, "minimumChargeableWeightKg") ? { minimumChargeableWeightKg: value.minimumChargeableWeightKg as number } : {}) };
  return { ...minimum, minimumCharge: seaExpressOrderMinimum(minimum), ...resolveSeaExpressRules(rules) };
}

export function buildAdminSeaExpressUpdate(draft: AdminSeaExpressRates | null): AdminSeaExpressRates {
  if (!draft) throw new Error("海快設定尚未載入，禁止保存。");
  return initializeAdminSeaExpressRates(draft);
}

export interface AdminCategoryForm {
  key: string;
  name: string;
  description: string;
  weightRate: number;
  volumeRate: number;
  color: string;
  pricingMode?: SeaPricingMode;
  seaExpress?: Partial<SeaExpressRules>;
}

/** 編輯名稱／顏色不可清掉模式、類別覆寫或任何原始欄位。 */
export function buildAdminCategoryUpdate(form: AdminCategoryForm, existing?: SeaCategoryRate): SeaCategoryRate {
  if (!form.name.trim()) throw new Error("請輸入品類名稱");
  if (![form.weightRate, form.volumeRate].every(value => Number.isFinite(value) && value > 0)) throw new Error("費率必須大於 0");
  if (form.seaExpress) resolveSeaExpressRules(form.seaExpress);
  return {
    ...existing,
    name: form.name.trim(), description: form.description.trim(),
    weightRate: form.weightRate, volumeRate: form.volumeRate, color: form.color || "gray",
    ...(form.pricingMode === undefined ? {} : { pricingMode: form.pricingMode }),
    ...(form.seaExpress === undefined ? {} : { seaExpress: { ...existing?.seaExpress, ...form.seaExpress } }),
  };
}

import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { adminProcedure, createRateLimitedProcedure, publicProcedure, router } from "../_core/trpc";
import { getSettingByKey, upsertSetting, createQuoteWithDate, getQuoteById } from "../db";
import { detectRemoteArea, detectByZipCode, getAllCities, getDistrictsByCity } from "@shared/remoteAreaDetector";
import { REMOTE_DELIVERY_DISCLAIMER, toLegacyRemoteAreas } from "@shared/remoteDeliveryConfig";
import { loadRemoteDeliverySettings, saveRemoteDeliverySettings, remoteDeliveryUpdateSchema } from "../services/remoteDeliverySettings";
import {
  DEFAULT_RATE_CONFIG,
  calculateSeaExpressItem as calculateConfiguredSeaExpressItem,
  calculateSeaExpressPackedUnit,
  isSeaExpressCategory,
  resolveSeaExpressRules,
  SeaExpressPackingError,
  type SeaExpressPackedUnit,
  type NormalizedRateConfig,
  type SeaExpressRates,
  calculateSeaOrderSurcharges,
  normalizeRateConfig,
} from "../services/pricing";
import type { SeaExpressPackedUnitResult } from "../../shared/seaExpress";
import { toPublicHomeAnnouncement } from "../services/homeAnnouncement";
import { remoteDeliverySelectionSchema, resolveRemoteDeliverySelectionRate } from "../services/remoteDeliverySelection";
import { estimateFeeSummary } from "../../shared/customerFeeSummary";
import { estimateFeeDocument } from "../../shared/customerFeeDocument";
import { customerPricingRules } from "../services/customerPricingRules";

// ─── Default Config (fallback when DB is empty) ───
export const DEFAULT_RATES = DEFAULT_RATE_CONFIG;

const DEFAULT_REMOTE_AREAS: Record<string, string[]> = {
  "0":    ["一般地區"],
  "1800": ["東勢區", "新社區", "石岡區", "和平區"],
  "2000": ["三芝", "石門", "烏來", "坪林"],
  "2500": ["名間鄉", "四湖鄉", "東勢鄉"],
  "4000": ["南莊鄉", "獅潭鄉", "竹山鎮"],
  "7000": ["小琉球", "綠島", "蘭嶼"],
};

const DEFAULT_WAREHOUSE_INFO = {
  recipient: "小跑豬+[您的姓名]",
  phone: "13652554906",
  zip: "523920",
  address: "广东省东莞市虎门镇龙眼工业路28号139鋪",
};

const DEFAULT_BANK_INFO = {
  bankName: "第一銀行 (007)",
  branch: "台南分行",
  account: "60110066477",
  holder: "跑得快國際貿易",
  swiftCode: "",
};

const DEFAULT_FURNITURE_CONFIG = {
  exchangeRate: 4.65,
  serviceFeeRate: 0.05,
  minServiceFee: 500,
};

const BASELINE_USAGE = 22999;
const publicQuoteProcedure = createRateLimitedProcedure("calculator_quote", 60, 60_000);

// ─── Helper: parse JSON setting safely ───
function parseSetting(val: any, fallback: any) {
  if (!val) return fallback;
  if (typeof val === "string") {
    try { return JSON.parse(val); } catch { return fallback; }
  }
  return val;
}

// ─── @deprecated V67–V397 歷史公式 export；V398 現行路徑使用終包引擎。 ───
export function calcSeaExpressItem(opts: {
  weight: number;
  length: number;
  width: number;
  height: number;
  ratePerKg: number;
  volumeDivisor: number;
  actualWeightFactor?: number;
  minWeightForFreeDelivery: number;
  underweightDeliveryFee: number;
}) {
  return calculateConfiguredSeaExpressItem({
    ...opts,
    actualWeightFactor: opts.actualWeightFactor ?? DEFAULT_RATE_CONFIG.seaExpress.actualWeightFactor,
  });
}

// V398: schemas keep source items separate from final packed shipment units.
const seaExpressRuleSchema = z.object({
  volumeDivisor: z.number().positive().optional(),
  minWeightForFreeDelivery: z.number().min(0).optional(),
  underweightDeliveryFee: z.number().min(0).optional(),
  maxPackedWeight: z.number().positive().optional(),
  transferBoardThresholdCai: z.number().min(0).optional(),
  caiVolumeDivisor: z.number().positive().optional(),
});
const packedUnitSchema = z.object({
  packingUnit: z.literal("final_packed_unit"),
  measurementStatus: z.enum(["estimated", "measured"]),
  id: z.string().min(1).optional(),
  name: z.string().optional(),
  type: z.string().optional(),
  weight: z.number().positive(),
  length: z.number().positive(),
  width: z.number().positive(),
  height: z.number().positive(),
  sources: z.array(z.object({ itemIndex: z.number().int().min(0), quantity: z.number().int().min(1) })).min(1).optional(),
});
const packingFields = {
  packedUnit: packedUnitSchema.optional(),
  packedUnits: z.array(packedUnitSchema).min(1).optional(),
};
type SourceQuoteItem = {
  name: string; weight: number; quantity: number; type?: string;
  length: number; width: number; height: number;
};

function getPackedUnits(input: { packedUnit?: SeaExpressPackedUnit; packedUnits?: SeaExpressPackedUnit[] }): SeaExpressPackedUnit[] {
  if (input.packedUnit && input.packedUnits) throw new TRPCError({ code: "BAD_REQUEST", message: "packedUnit 與 packedUnits 不可同時提供。" });
  const units = input.packedUnit ? [input.packedUnit] : input.packedUnits ?? [];
  const ids = units.flatMap(unit => unit.id ? [unit.id] : []);
  if (new Set(ids).size !== ids.length) throw new TRPCError({ code: "BAD_REQUEST", message: "終包識別不可重複。" });
  return units;
}

/** 多包須明確分配來源，且同一來源件不能在不同終包重複計費。 */
function validatePackingSources(items: SourceQuoteItem[], units: SeaExpressPackedUnit[], requireCategory: boolean): SeaExpressPackedUnit[] {
  if (items.length === 0 || units.length === 0) return units;
  const allocated = items.map(() => 0);
  const resolved = units.map(unit => {
    const sources = unit.sources ?? (units.length === 1 ? items.map((item, itemIndex) => ({ itemIndex, quantity: item.quantity })) : []);
    if (sources.length === 0) throw new TRPCError({ code: "BAD_REQUEST", message: "多個獨立出貨包須提供各包來源分配 sources，不可任意合併整筆重量免派送費。" });
    const types = new Set<string>();
    let sourceWeight = 0;
    for (const source of sources) {
      const item = items[source.itemIndex];
      if (!item) throw new TRPCError({ code: "BAD_REQUEST", message: "終包來源索引不存在。" });
      allocated[source.itemIndex] += source.quantity;
      sourceWeight += item.weight * source.quantity;
      if (item.type) types.add(item.type);
    }
    if (sourceWeight > unit.weight + 1e-9) throw new TRPCError({ code: "BAD_REQUEST", message: "整包總實重不得低於已分配來源商品總實重，請重新核對含包材重量。" });
    if (requireCategory && (types.size !== 1 || (unit.type && !types.has(unit.type)))) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "同一終包須使用明確且一致的海快分類，請拆包或確認分類。" });
    }
    return { ...unit, sources, ...(requireCategory ? { type: Array.from(types)[0] } : {}) };
  });
  if (allocated.some((count, index) => count !== items[index].quantity)) throw new TRPCError({ code: "BAD_REQUEST", message: "終包來源分配必須恰好涵蓋所有來源件，不可重複或遺漏。" });
  return resolved;
}

function buildSeaExpressCalculation(items: SourceQuoteItem[], submittedUnits: SeaExpressPackedUnit[], rates: NormalizedRateConfig, deliveryLocationRate: number, categoryRoute: boolean) {
  if (!rates.seaExpress.enabled) throw new TRPCError({ code: "BAD_REQUEST", message: "海快目前未開放，請聯絡客服。" });
  if (items.some(item => !Number.isFinite(item.weight) || item.weight <= 0)) throw new TRPCError({ code: "BAD_REQUEST", message: "來源商品重量必須大於零。" });
  const units = validatePackingSources(items, submittedUnits, categoryRoute);
  const results = units.map(unit => {
    const category = categoryRoute ? rates.categories[unit.type ?? ""] : undefined;
    if (categoryRoute && !isSeaExpressCategory(category)) throw new TRPCError({ code: "BAD_REQUEST", message: "終包分類未明確設定為海快。" });
    const rules = resolveSeaExpressRules(rates.seaExpress, category);
    try {
      return calculateSeaExpressPackedUnit(unit, rules, category?.weightRate ?? rates.seaExpress.ratePerKg);
    } catch (error) {
      if (error instanceof SeaExpressPackingError) throw new TRPCError({ code: "BAD_REQUEST", message: error.message });
      throw error;
    }
  });
  const sum = (select: (result: SeaExpressPackedUnitResult) => number) => results.reduce((total, result) => total + select(result), 0);
  const totalFreight = sum(result => result.freight);
  const totalDeliveryFee = sum(result => result.deliveryFee);
  const totalVolumeCbm = sum(result => result.volumeCbm);
  const hasPackedMeasurements = results.length > 0;
  const minimumCharge = rates.seaExpress.minimumCharge;
  const finalFreight = hasPackedMeasurements ? Math.max(totalFreight, minimumCharge) : null;
  const remoteFee = hasPackedMeasurements ? Math.round(totalVolumeCbm * deliveryLocationRate) : null;
  const rules = resolveSeaExpressRules(rates.seaExpress);
  return {
    mode: "sea_express" as const,
    packingUnit: "final_packed_unit" as const,
    measurementStatus: !hasPackedMeasurements ? "packing_required" as const : results.every(result => result.isFinalMeasurement) ? "measured" as const : "estimated" as const,
    isFinalMeasurement: hasPackedMeasurements && results.every(result => result.isFinalMeasurement),
    requiresFinalPackingMeasurement: !hasPackedMeasurements || results.some(result => !result.isFinalMeasurement),
    packingNotice: !hasPackedMeasurements ? "目前僅有來源商品；須填寫最後打包外箱及整包總實重後，才能試算材積重、派送費及轉板提醒。不得以來源外箱加總冒充終包。" : results.some(result => !result.isFinalMeasurement) ? "客戶估填最後外箱與整包重量，僅供預估；正式結算須倉庫核對最後打包出貨包。" : "已提供最後打包外箱與整包總實重量測。",
    sourceItems: items,
    sourceTotalActualWeight: items.reduce((total, item) => total + item.weight * item.quantity, 0),
    allItemsData: results.map((result, index) => ({ ...result, id: index + 1, packedUnitId: result.id ?? String(index + 1), name: result.name ?? `最後出貨包 ${index + 1}` })),
    totalActualWeight: hasPackedMeasurements ? sum(result => result.weight) : null,
    totalVolumetricWeight: hasPackedMeasurements ? sum(result => result.volumetricWeight) : null,
    totalChargeableWeight: hasPackedMeasurements ? sum(result => result.chargeableWeight) : null,
    totalVolumeCbm: hasPackedMeasurements ? totalVolumeCbm : null,
    totalVolumeCai: hasPackedMeasurements ? sum(result => result.volumeCai) : null,
    ratePerKg: categoryRoute ? (results[0]?.ratePerKg ?? null) : rates.seaExpress.ratePerKg,
    ...rules,
    chargeableFormula: "max(final_outer_box_LWH / volumeDivisor, packed_unit_actual_weight) * ratePerKg" as const,
    deliveryFeeBasis: "packed_unit_actual_weight" as const,
    totalFreight: hasPackedMeasurements ? totalFreight : null,
    totalDeliveryFee: hasPackedMeasurements ? totalDeliveryFee : null,
    minimumCharge,
    ...(rates.seaExpress.minimumChargeableWeightKg === undefined ? {} : { minimumChargeableWeightKg: rates.seaExpress.minimumChargeableWeightKg }),
    applyMinimum: finalFreight !== null && finalFreight > totalFreight,
    finalFreight,
    // 新海快預估與正式結算共用海快低消，不套家具低消／超重／超長費。
    totalOverweightFee: 0,
    totalOversizedFee: 0,
    remoteAreaRate: deliveryLocationRate,
    remoteFee,
    userLevel: "NORMAL", userLevelName: "一般會員", discountRate: 1, isDiscounted: false,
    finalTotal: finalFreight !== null && remoteFee !== null ? Math.round(finalFreight + totalDeliveryFee + remoteFee) : null,
    transferBoardWarning: hasPackedMeasurements ? results.some(result => result.transferBoardWarning) : null,
    transferBoardNotices: results.flatMap(result => result.transferBoardNotice ? [result.transferBoardNotice] : []),
    transferBoardFee: null,
  };
}

async function saveSeaExpressQuote(calculationResult: ReturnType<typeof buildSeaExpressCalculation>, rulesApplied: SeaExpressRates) {
  try {
    const usageSetting = await getSettingByKey("total_usage");
    const currentUsage = parseInt(String(usageSetting?.value ?? "0")) || 0;
    await upsertSetting("total_usage", currentUsage + 1, { category: "system" });
  } catch {}
  const snapshot = { ...rulesApplied, minimumCharge: calculationResult.minimumCharge, packingUnit: "final_packed_unit" as const, categoryRules: calculationResult.allItemsData.map(result => ({ type: result.type, ratePerKg: result.ratePerKg, ...result.rulesApplied })) };
  const quote = await createQuoteWithDate({ calculationResult, rulesApplied: snapshot });
  return { success: true, calculationResult, rulesApplied: snapshot, quoteId: quote.id, customerFeeSummary: estimateFeeSummary(calculationResult), feeDocument: estimateFeeDocument(quote.id, quote.createdAt) };
}

export const calculatorRouter = router({
  // ─── GET config: public settings for the calculator page ───
  config: publicProcedure.query(async () => {
    const ratesSetting = await getSettingByKey("rates_config");
    const rates = normalizeRateConfig(parseSetting(ratesSetting?.value, DEFAULT_RATES));

    const [remoteDeliveryConfig, warehouseSetting, bankSetting, announcementSetting, furnitureConfigSetting, usageSetting, companyInfoSetting] = await Promise.all([
      loadRemoteAreaConfig(),
      getSettingByKey("warehouse_info"),
      getSettingByKey("bank_info"),
      getSettingByKey("announcement"),
      getSettingByKey("furniture_config"),
      getSettingByKey("total_usage"),
      getSettingByKey("company_info"),
    ]);

    const currentUsage = parseInt(String(parseSetting(usageSetting?.value, "0"))) || 0;
    const furnitureConfig = parseSetting(furnitureConfigSetting?.value, DEFAULT_FURNITURE_CONFIG);
    rates.procurement = furnitureConfig;

    const companyInfo = parseSetting(companyInfoSetting?.value, { lineOfficialUrl: "" }) as any;
    return {
      usageCount: BASELINE_USAGE + currentUsage,
      rates,
      customerPricingRules: customerPricingRules(rates),
      remoteAreas: toLegacyRemoteAreas(remoteDeliveryConfig),
      remoteDeliveryConfig,
      remoteDeliveryDisclaimer: REMOTE_DELIVERY_DISCLAIMER,
      warehouseInfo: parseSetting(warehouseSetting?.value, DEFAULT_WAREHOUSE_INFO),
      bankInfo: parseSetting(bankSetting?.value, DEFAULT_BANK_INFO),
      announcement: toPublicHomeAnnouncement(announcementSetting?.value),
      lineOfficialUrl: (companyInfo?.lineOfficialUrl as string) || "",
    };
  }),

  // ─── POST sea: calculate sea freight (傢俱海運) ───
  calculateSea: publicQuoteProcedure
    .input(
      z.object({
        items: z.array(
          z.object({
            name: z.string().default("商品"),
            type: z.string().default("general"),
            calcMethod: z.enum(["dimensions", "cbm"]).default("dimensions"),
            length: z.number().min(0).default(0),
            width: z.number().min(0).default(0),
            height: z.number().min(0).default(0),
            cbm: z.number().min(0).default(0),
            weight: z.number().min(0),
            quantity: z.number().int().min(1).default(1),
          })
        ).min(1),
        ...packingFields,
        deliveryLocationRate: z.number().min(0).default(0),
        remoteSelection: remoteDeliverySelectionSchema.optional(),
      })
    )
    .mutation(async ({ input }) => {
      const deliveryLocationRate = await resolveRemoteDeliverySelectionRate(input, DEFAULT_REMOTE_AREAS);
      const ratesSetting = await getSettingByKey("rates_config");
      const ratesData = normalizeRateConfig(parseSetting(ratesSetting?.value, DEFAULT_RATES));
      const units = getPackedUnits(input);
      const categoryModes = input.items.map(item => isSeaExpressCategory(ratesData.categories[item.type]));
      if (categoryModes.some(Boolean) || units.some(unit => isSeaExpressCategory(ratesData.categories[unit.type ?? ""]))) {
        if (!categoryModes.every(Boolean)) throw new TRPCError({ code: "BAD_REQUEST", message: "海快與其他海運分類請分開試算，避免混用低消與附加費。" });
        const calculationResult = buildSeaExpressCalculation(input.items, units, ratesData, deliveryLocationRate, true);
        return saveSeaExpressQuote(calculationResult, ratesData.seaExpress);
      }
      if (units.length > 0) throw new TRPCError({ code: "BAD_REQUEST", message: "終包海快試算須先明確設定分類 pricingMode。" });
      const RATES = ratesData.categories;
      const CONSTANTS = ratesData.constants;

      const userLevelCode = "NORMAL";
      const discountRate = 1.0;
      const userLevelName = "一般會員";

      let rawTotalBeforeDiscount = 0;
      let initialSeaFreightCost = 0;
      let totalShipmentVolume = 0;
      const allItemsData: any[] = [];

      for (let index = 0; index < input.items.length; index++) {
        const item = input.items[index];
        const { name, type, quantity, weight: singleWeight } = item;

        if (singleWeight <= 0) {
          throw new TRPCError({ code: "BAD_REQUEST", message: `項目 "${name}" 的重量必須是大於 0 的數字。` });
        }

        const rateInfo = RATES[type] ?? RATES.general;
        let singleVolume = 0;
        let isItemOversized = false;

        if (item.calcMethod === "dimensions") {
          const { length, width, height } = item;
          if (length <= 0 || width <= 0 || height <= 0) {
            throw new TRPCError({ code: "BAD_REQUEST", message: `項目 "${name}" 選擇依尺寸計算，但長/寬/高必須大於 0。` });
          }
          const divisor = CONSTANTS.VOLUME_DIVISOR || 28317;
          singleVolume = Math.ceil((length * width * height) / divisor);
          const lowestOversizedThreshold = CONSTANTS.OVERSIZED_TIERS[0]?.threshold ?? Number.POSITIVE_INFINITY;
          if (length >= lowestOversizedThreshold || width >= lowestOversizedThreshold || height >= lowestOversizedThreshold) isItemOversized = true;
        } else if (item.calcMethod === "cbm") {
          if (item.cbm <= 0) {
            throw new TRPCError({ code: "BAD_REQUEST", message: `項目 "${name}" 選擇依立方米計算，但 CBM 必須大於 0。` });
          }
          const factor = CONSTANTS.CBM_TO_CAI_FACTOR || 35.3;
          singleVolume = Math.ceil(item.cbm * factor);
        }

        const weightLimit = CONSTANTS.OVERWEIGHT_LIMIT;
        const isItemOverweight = singleWeight >= weightLimit;

        const totalItemVolume = singleVolume * quantity;
        const totalItemWeight = singleWeight * quantity;
        const itemWeightCost = totalItemWeight * (rateInfo.weightRate || 0);
        const itemVolumeCost = totalItemVolume * (rateInfo.volumeRate || 0);
        const baseItemCost = Math.max(itemWeightCost, itemVolumeCost);
        const itemFinalCost = Math.round(baseItemCost * discountRate);

        rawTotalBeforeDiscount += baseItemCost;
        initialSeaFreightCost += itemFinalCost;
        totalShipmentVolume += totalItemVolume;

        allItemsData.push({
          id: index + 1, name, quantity, singleWeight, type, singleVolume,
          cbm: item.cbm, calcMethod: item.calcMethod,
          length: item.length, width: item.width, height: item.height,
          hasOversizedItem: isItemOversized, isOverweight: isItemOverweight,
          rateInfo, totalWeight: totalItemWeight, totalVolume: totalItemVolume,
          itemWeightCost: Math.round(itemWeightCost),
          itemVolumeCost: Math.round(itemVolumeCost),
          itemFinalCost,
        });
      }

      const minimumCharge = CONSTANTS.MINIMUM_CHARGE;
      const finalSeaFreightCost = Math.max(initialSeaFreightCost, minimumCharge);
      const surcharge = calculateSeaOrderSurcharges(
        input.items.flatMap((item) => Array.from({ length: item.quantity }, () => ({
          length: item.calcMethod === "dimensions" ? item.length : 0,
          width: item.calcMethod === "dimensions" ? item.width : 0,
          height: item.calcMethod === "dimensions" ? item.height : 0,
          weight: item.weight,
        }))),
        CONSTANTS,
      );
      const {
        hasOversizedItem: hasAnyOversizedItem,
        hasOverweightItem: hasAnyOverweightItem,
        totalOverweightFee,
        totalOversizedFee,
      } = surcharge;
      const caiToCbmFactor = CONSTANTS.CBM_TO_CAI_FACTOR;
      const totalCbm = totalShipmentVolume / caiToCbmFactor;
      const remoteFee = totalCbm * deliveryLocationRate;
      const finalTotal = finalSeaFreightCost + remoteFee + totalOverweightFee + totalOversizedFee;

      const calculationResult = {
        allItemsData,
        totalShipmentVolume: parseFloat(totalShipmentVolume.toFixed(2)),
        totalCbm: parseFloat(totalCbm.toFixed(4)),
        initialSeaFreightCost: Math.round(initialSeaFreightCost),
        finalSeaFreightCost: Math.round(finalSeaFreightCost),
        minimumCharge,
        remoteAreaRate: deliveryLocationRate,
        remoteFee: Math.round(remoteFee),
        hasAnyOversizedItem, hasAnyOverweightItem,
        totalOverweightFee, totalOversizedFee,
        oversizedLimit: CONSTANTS.OVERSIZED_TIERS[0]?.threshold ?? 0,
        oversizedTiers: CONSTANTS.OVERSIZED_TIERS,
        oversizedTier: surcharge.oversizedTier,
        oversizedTierDescription: surcharge.oversizedTierDescription,
        longestSide: surcharge.longestSide,
        overweightLimit: surcharge.overweightLimit,
        userLevel: userLevelCode, userLevelName, discountRate,
        isDiscounted: discountRate < 1,
        totalSaved: Math.round(rawTotalBeforeDiscount - initialSeaFreightCost),
        finalTotal: Math.round(finalTotal),
      };

      try {
        const usageSetting = await getSettingByKey("total_usage");
        const currentUsage = parseInt(String(usageSetting?.value ?? "0")) || 0;
        const increment = Math.floor(Math.random() * 3) + 1;
        await upsertSetting("total_usage", currentUsage + increment, { category: "system" });
      } catch {}

      const quote = await createQuoteWithDate({ calculationResult, rulesApplied: CONSTANTS });
      return { success: true, calculationResult, rulesApplied: CONSTANTS, quoteId: quote.id, customerFeeSummary: estimateFeeSummary(calculationResult), feeDocument: estimateFeeDocument(quote.id, quote.createdAt) };
    }),

  // ─── POST seaExpress: source items are not final packed shipment units. ───
  calculateSeaExpress: publicQuoteProcedure
    .input(z.object({
      items: z.array(z.object({
        name: z.string().default("來源商品"),
        length: z.number().min(0).default(0),
        width: z.number().min(0).default(0),
        height: z.number().min(0).default(0),
        weight: z.number().positive(),
        quantity: z.number().int().min(1).default(1),
      })).default([]),
      ...packingFields,
      deliveryLocationRate: z.number().min(0).default(0),
      remoteSelection: remoteDeliverySelectionSchema.optional(),
    }).superRefine((value, ctx) => {
      if (value.items.length === 0 && !value.packedUnit && !value.packedUnits) ctx.addIssue({ code: "custom", message: "須提供來源商品或最後打包出貨包。" });
    }))
    .mutation(async ({ input }) => {
      const deliveryLocationRate = await resolveRemoteDeliverySelectionRate(input, DEFAULT_REMOTE_AREAS);
      const ratesSetting = await getSettingByKey("rates_config");
      const rates = normalizeRateConfig(parseSetting(ratesSetting?.value, DEFAULT_RATES));
      const calculationResult = buildSeaExpressCalculation(input.items, getPackedUnits(input), rates, deliveryLocationRate, false);
      return saveSeaExpressQuote(calculationResult, rates.seaExpress);
    }),

  // ─── GET quote by ID ───
  getQuote: adminProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ input }) => {
      const quote = await getQuoteById(input.id);
      if (!quote) throw new TRPCError({ code: "NOT_FOUND", message: "估價單不存在" });
      return quote;
    }),

  // ─── 偏遠地區自動判別 ───
  detectRemoteArea: publicProcedure
    .input(z.object({ address: z.string().min(1) }))
    .mutation(async ({ input }) => {
      const config = await loadRemoteAreaConfig();
      return { ...detectRemoteArea(input.address, config), configRevision: config.revision };
    }),

  // ─── 根據郵遞區號判別 ───
  detectByZipCode: publicProcedure
    .input(z.object({ zipCode: z.string().length(3) }))
    .query(async ({ input }) => {
      const config = await loadRemoteAreaConfig();
      return { ...detectByZipCode(input.zipCode, config), configRevision: config.revision };
    }),

  // ─── 取得所有縣市列表 ───
  getCities: publicProcedure.query(() => getAllCities()),

  // ─── 取得指定縣市的鄉鎮市區 ───
  getDistricts: publicProcedure
    .input(z.object({ city: z.string().min(1) }))
    .query(({ input }) => getDistrictsByCity(input.city)),

  // ─── 取得偏遠地區設定（含郵遞區號對照） ───
  getRemoteAreaConfig: publicProcedure.query(async () => {
    return loadRemoteAreaConfig();
  }),

  // V389: both compatibility settings and audit are committed together.
  updateRemoteAreaConfig: adminProcedure
    .input(remoteDeliveryUpdateSchema)
    .mutation(({ ctx, input }) => saveRemoteDeliverySettings(input, ctx.user)),

  // ─── 管理員：更新海快費率設定 ───
  updateSeaExpressRates: adminProcedure
    .input(z.object({
      ratePerKg:                z.number().min(1),
      volumeDivisor:            z.number().min(1),
      actualWeightFactor:       z.number().min(0).optional(),
      minWeightForFreeDelivery: z.number().min(0),
      underweightDeliveryFee:   z.number().min(0),
      minimumCharge:            z.number().min(0),
      minimumChargeableWeightKg: z.number().finite().min(0).optional(),
      maxPackedWeight:          z.number().positive().optional(),
      transferBoardThresholdCai: z.number().min(0).optional(),
      caiVolumeDivisor:         z.number().positive().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN", message: "權限不足" });
      // Read current rates_config, merge seaExpress section, write back
      const setting = await getSettingByKey("rates_config");
      const current = normalizeRateConfig(setting?.value);
      const updated = normalizeRateConfig({
        ...current,
        seaExpress: {
          ...current.seaExpress,
          ...input,
        },
      });
      await upsertSetting("rates_config", updated, { category: "shipping" });
      return { success: true };
    }),

  // ─── 管理員：更新海運費率與附加費規則 ───
  updateSeaFreightRates: adminProcedure
    .input(z.object({
      categories: z.record(z.string(), z.object({
        name: z.string().min(1),
        description: z.string(),
        weightRate: z.number().min(0),
        volumeRate: z.number().min(0),
        color: z.string().optional(),
        pricingMode: z.enum(["sea_furniture", "sea_express"]).optional(),
        seaExpress: seaExpressRuleSchema.optional(),
      })),
      categoryOrder: z.array(z.string()).optional(),
      constants: z.object({
        VOLUME_DIVISOR: z.number().positive(),
        CBM_TO_CAI_FACTOR: z.number().positive(),
        MINIMUM_CHARGE: z.number().min(0),
        OVERWEIGHT_LIMIT: z.number().positive(),
        OVERWEIGHT_FEE: z.number().min(0),
        OVERSIZED_TIERS: z.array(z.object({
          threshold: z.number().positive(),
          fee: z.number().min(0),
        })).min(1),
        OVERSIZED_STEP_CM: z.number().positive(),
        OVERSIZED_STEP_FEE: z.number().min(0),
      }).superRefine((constants, ctx) => {
        const sorted = [...constants.OVERSIZED_TIERS].sort((a, b) => a.threshold - b.threshold);
        if (sorted.some((tier, index) => index > 0 && tier.threshold === sorted[index - 1].threshold)) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["OVERSIZED_TIERS"], message: "超長級距門檻不可重複" });
        }
      }),
    }))
    .mutation(async ({ input }) => {
      const setting = await getSettingByKey("rates_config");
      const current = normalizeRateConfig(setting?.value);
      const updated = normalizeRateConfig({
        ...current,
        categories: Object.fromEntries(Object.entries(input.categories).map(([key, category]) => [key, {
          ...current.categories[key],
          ...category,
          // 舊管理端省略 mode／rules 時，不得抹掉已確認的海快規則。
          pricingMode: category.pricingMode ?? current.categories[key]?.pricingMode,
          seaExpress: category.seaExpress ? { ...current.categories[key]?.seaExpress, ...category.seaExpress } : current.categories[key]?.seaExpress,
        }])),
        categoryOrder: input.categoryOrder || Object.keys(input.categories),
        constants: {
          ...input.constants,
          OVERSIZED_TIERS: [...input.constants.OVERSIZED_TIERS].sort((a, b) => a.threshold - b.threshold),
        },
      });
      await upsertSetting("rates_config", updated, { category: "shipping" });
      return { success: true, rates: updated };
    }),
});

// ─── Helper: 載入偏遠地區設定 ───
async function loadRemoteAreaConfig() {
  return loadRemoteDeliverySettings(DEFAULT_REMOTE_AREAS);
}

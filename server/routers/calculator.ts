import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { publicProcedure, protectedProcedure, router } from "../_core/trpc";
import { getSettingByKey, upsertSetting, createQuote, getQuoteById, getMemberLevelByCode } from "../db";
import { detectRemoteArea, detectByZipCode, getAllCities, getDistrictsByCity } from "@shared/remoteAreaDetector";
import { DEFAULT_REMOTE_ZIPCODES } from "@shared/remoteAreaData";
import type { RemoteAreaConfig } from "@shared/remoteAreaDetector";

// ─── Default Config (fallback when DB is empty) ───
export const DEFAULT_RATES = {
  categories: {
    general:   { name: "一般傢俱",        description: "沙發、床架床組、桌椅、櫃子、書架..",                                     weightRate: 22,  volumeRate: 125 },
    special_a: { name: "特殊傢俱A",       description: "大理石、岩板傢俱、一般馬桶、床墊、地板、格柵、屏風、洞洞板、衛浴配件、水龍頭、浴櫃、臉盆、水槽、窗簾、地毯..", weightRate: 32,  volumeRate: 184 },
    special_b: { name: "特殊傢俱B",       description: "門、背景岩板、鏡子、玻璃屏風、智能傢俱、建材類、燈具、保險箱、鏡櫃..",    weightRate: 40,  volumeRate: 224 },
    special_c: { name: "特殊傢俱C (電器類)", description: "智能馬桶、冰箱、洗衣機、熱泵、帶電大家電",                              weightRate: 50,  volumeRate: 274 },
  },
  constants: {
    VOLUME_DIVISOR:    28317,  // cm³ → 材 的除數
    CBM_TO_CAI_FACTOR: 35.3,   // 1 CBM ≈ 35.3 材
    MINIMUM_CHARGE:    2000,   // 單筆低消（整筆訂單最低運費金額 TWD）
    OVERSIZED_LIMIT:   300,    // 超長門檻 (cm)，任一邊超過此值即為超長
    OVERSIZED_FEE:     800,    // 超長費（整筆訂單僅收一次）
    OVERWEIGHT_LIMIT:  100,    // 超重門檻 (kg)，單件重量超過此值即為超重
    OVERWEIGHT_FEE:    800,    // 超重費（整筆訂單僅收一次）
  },
  // ─── 海快包裹費率 ───
  seaExpress: {
    enabled:              true,
    ratePerKg:            45,    // 海快基本費率（元/公斤，以實重或拋貨重量計費）
    volumeDivisor:        9000,  // 拋貨計算除數：長(cm)*寬(cm)*高(cm)/9000 = 拋貨重量(kg)
    minWeightForFreeDelivery: 11, // 未滿此公斤數加收台灣端派送費
    underweightDeliveryFee: 100, // 未滿 minWeightForFreeDelivery 公斤時加收的台灣端派送費（元/件）
    minimumCharge:        200,   // 海快單筆低消
  },
};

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

// ─── Helper: parse JSON setting safely ───
function parseSetting(val: any, fallback: any) {
  if (!val) return fallback;
  if (typeof val === "string") {
    try { return JSON.parse(val); } catch { return fallback; }
  }
  return val;
}

// ─── 海快計費邏輯（單件計算，可複用於測試） ───
export function calcSeaExpressItem(opts: {
  weight: number;        // 實重 (kg)
  length: number;        // 長 (cm)
  width: number;         // 寬 (cm)
  height: number;        // 高 (cm)
  ratePerKg: number;     // 費率 (元/kg)
  volumeDivisor: number; // 拋貨除數（通常 9000）
  minWeightForFreeDelivery: number; // 未滿此重量加收派送費
  underweightDeliveryFee: number;   // 派送費金額
}) {
  const { weight, length, width, height, ratePerKg, volumeDivisor, minWeightForFreeDelivery, underweightDeliveryFee } = opts;

  // 拋貨重量 = 長 * 寬 * 高 / 9000
  const volumetricWeight = (length * width * height) / volumeDivisor;

  // 計費重量：取實重與拋貨重量較大者
  const chargeableWeight = Math.max(weight, volumetricWeight);
  const isBubble = volumetricWeight > weight; // 拋貨

  // 運費
  const freight = chargeableWeight * ratePerKg;

  // 未滿 minWeightForFreeDelivery 公斤加收台灣端派送費
  const deliveryFee = weight < minWeightForFreeDelivery ? underweightDeliveryFee : 0;

  return {
    weight,
    volumetricWeight: parseFloat(volumetricWeight.toFixed(3)),
    chargeableWeight: parseFloat(chargeableWeight.toFixed(3)),
    isBubble,
    freight: Math.round(freight),
    deliveryFee,
    total: Math.round(freight) + deliveryFee,
  };
}

export const calculatorRouter = router({
  // ─── GET config: public settings for the calculator page ───
  config: publicProcedure.query(async () => {
    const ratesSetting = await getSettingByKey("rates_config");
    const rates = parseSetting(ratesSetting?.value, DEFAULT_RATES);

    const [remoteAreasSetting, warehouseSetting, bankSetting, announcementSetting, furnitureConfigSetting, usageSetting, companyInfoSetting] = await Promise.all([
      getSettingByKey("remote_areas"),
      getSettingByKey("warehouse_info"),
      getSettingByKey("bank_info"),
      getSettingByKey("announcement"),
      getSettingByKey("furniture_config"),
      getSettingByKey("total_usage"),
      getSettingByKey("company_info"),
    ]);

    const currentUsage = parseInt(String(parseSetting(usageSetting?.value, "0"))) || 0;
    const furnitureConfig = parseSetting(furnitureConfigSetting?.value, DEFAULT_FURNITURE_CONFIG);
    if (rates && typeof rates === "object") {
      (rates as any).procurement = furnitureConfig;
    }

    // 確保 seaExpress 設定存在（向後相容舊資料）
    if (rates && typeof rates === "object" && !(rates as any).seaExpress) {
      (rates as any).seaExpress = DEFAULT_RATES.seaExpress;
    }

    const companyInfo = parseSetting(companyInfoSetting?.value, { lineOfficialUrl: "" }) as any;
    return {
      usageCount: BASELINE_USAGE + currentUsage,
      rates,
      remoteAreas: parseSetting(remoteAreasSetting?.value, DEFAULT_REMOTE_AREAS),
      warehouseInfo: parseSetting(warehouseSetting?.value, DEFAULT_WAREHOUSE_INFO),
      bankInfo: parseSetting(bankSetting?.value, DEFAULT_BANK_INFO),
      announcement: parseSetting(announcementSetting?.value, { enabled: false, text: "", color: "info" }),
      lineOfficialUrl: (companyInfo?.lineOfficialUrl as string) || "",
    };
  }),

  // ─── POST sea: calculate sea freight (傢俱海運) ───
  calculateSea: publicProcedure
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
        deliveryLocationRate: z.number().min(0).default(0),
        userLevel: z.string().optional(),
      })
    )
    .mutation(async ({ input }) => {
      const ratesSetting = await getSettingByKey("rates_config");
      const ratesData = parseSetting(ratesSetting?.value, DEFAULT_RATES);
      const RATES = ratesData?.categories || DEFAULT_RATES.categories;
      const CONSTANTS = ratesData?.constants || DEFAULT_RATES.constants;

      const userLevelCode = input.userLevel || "NORMAL";
      let discountRate = 1.0;
      let userLevelName = "一般會員";
      try {
        const levelInfo = await getMemberLevelByCode(userLevelCode);
        if (levelInfo) {
          discountRate = 1 - parseFloat(levelInfo.discountRate || "0");
          userLevelName = levelInfo.name;
        }
      } catch { /* fallback */ }

      let rawTotalBeforeDiscount = 0;
      let initialSeaFreightCost = 0;
      let totalShipmentVolume = 0;
      let hasAnyOversizedItem = false;
      let hasAnyOverweightItem = false;
      const allItemsData: any[] = [];

      for (let index = 0; index < input.items.length; index++) {
        const item = input.items[index];
        const { name, type, quantity, weight: singleWeight } = item;

        if (singleWeight <= 0) {
          throw new TRPCError({ code: "BAD_REQUEST", message: `項目 "${name}" 的重量必須是大於 0 的數字。` });
        }

        const rateInfo = (RATES as any)[type] || (RATES as any)["general"];
        let singleVolume = 0;
        let isItemOversized = false;

        if (item.calcMethod === "dimensions") {
          const { length, width, height } = item;
          if (length <= 0 || width <= 0 || height <= 0) {
            throw new TRPCError({ code: "BAD_REQUEST", message: `項目 "${name}" 選擇依尺寸計算，但長/寬/高必須大於 0。` });
          }
          const divisor = CONSTANTS.VOLUME_DIVISOR || 28317;
          singleVolume = Math.ceil((length * width * height) / divisor);
          const limit = CONSTANTS.OVERSIZED_LIMIT || 300;
          if (length >= limit || width >= limit || height >= limit) isItemOversized = true;
        } else if (item.calcMethod === "cbm") {
          if (item.cbm <= 0) {
            throw new TRPCError({ code: "BAD_REQUEST", message: `項目 "${name}" 選擇依立方米計算，但 CBM 必須大於 0。` });
          }
          const factor = CONSTANTS.CBM_TO_CAI_FACTOR || 35.3;
          singleVolume = Math.ceil(item.cbm * factor);
        }

        const weightLimit = CONSTANTS.OVERWEIGHT_LIMIT || 100;
        const isItemOverweight = singleWeight >= weightLimit;
        if (isItemOversized) hasAnyOversizedItem = true;
        if (isItemOverweight) hasAnyOverweightItem = true;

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

      const minimumCharge = CONSTANTS.MINIMUM_CHARGE || 2000;
      const finalSeaFreightCost = Math.max(initialSeaFreightCost, minimumCharge);
      const totalOverweightFee = hasAnyOverweightItem ? (CONSTANTS.OVERWEIGHT_FEE || 0) : 0;
      const totalOversizedFee = hasAnyOversizedItem ? (CONSTANTS.OVERSIZED_FEE || 0) : 0;
      const caiToCbmFactor = CONSTANTS.CBM_TO_CAI_FACTOR || 35.315;
      const totalCbm = totalShipmentVolume / caiToCbmFactor;
      const remoteFee = totalCbm * input.deliveryLocationRate;
      const finalTotal = finalSeaFreightCost + remoteFee + totalOverweightFee + totalOversizedFee;

      const calculationResult = {
        allItemsData,
        totalShipmentVolume: parseFloat(totalShipmentVolume.toFixed(2)),
        totalCbm: parseFloat(totalCbm.toFixed(4)),
        initialSeaFreightCost: Math.round(initialSeaFreightCost),
        finalSeaFreightCost: Math.round(finalSeaFreightCost),
        minimumCharge,
        remoteAreaRate: input.deliveryLocationRate,
        remoteFee: Math.round(remoteFee),
        hasAnyOversizedItem, hasAnyOverweightItem,
        totalOverweightFee, totalOversizedFee,
        oversizedLimit: CONSTANTS.OVERSIZED_LIMIT || 300,
        overweightLimit: CONSTANTS.OVERWEIGHT_LIMIT || 100,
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

      const quoteId = await createQuote({ calculationResult, rulesApplied: CONSTANTS });
      return { success: true, calculationResult, rulesApplied: CONSTANTS, quoteId };
    }),

  // ─── POST seaExpress: calculate sea express (海快包裹) ───
  calculateSeaExpress: publicProcedure
    .input(
      z.object({
        items: z.array(
          z.object({
            name: z.string().default("包裹"),
            length: z.number().min(0).default(0),
            width: z.number().min(0).default(0),
            height: z.number().min(0).default(0),
            weight: z.number().min(0),
            quantity: z.number().int().min(1).default(1),
          })
        ).min(1),
        deliveryLocationRate: z.number().min(0).default(0), // 偏遠地區費（元/CBM）
        userLevel: z.string().optional(),
      })
    )
    .mutation(async ({ input }) => {
      const ratesSetting = await getSettingByKey("rates_config");
      const ratesData = parseSetting(ratesSetting?.value, DEFAULT_RATES);
      const SEA_EXPRESS = {
        ...DEFAULT_RATES.seaExpress,
        ...(ratesData?.seaExpress || {}),
      };

      // 會員折扣
      const userLevelCode = input.userLevel || "NORMAL";
      let discountRate = 1.0;
      let userLevelName = "一般會員";
      try {
        const levelInfo = await getMemberLevelByCode(userLevelCode);
        if (levelInfo) {
          discountRate = 1 - parseFloat(levelInfo.discountRate || "0");
          userLevelName = levelInfo.name;
        }
      } catch { /* fallback */ }

      const allItemsData: any[] = [];
      let totalFreight = 0;
      let totalDeliveryFee = 0;
      let totalChargeableWeight = 0;
      let totalActualWeight = 0;
      let totalVolumetricWeight = 0;

      for (let index = 0; index < input.items.length; index++) {
        const item = input.items[index];
        const { name, length, width, height, weight: singleWeight, quantity } = item;

        if (singleWeight <= 0) {
          throw new TRPCError({ code: "BAD_REQUEST", message: `項目 "${name}" 的重量必須是大於 0 的數字。` });
        }
        if (length <= 0 || width <= 0 || height <= 0) {
          throw new TRPCError({ code: "BAD_REQUEST", message: `海快計費需要填寫長、寬、高以判斷是否拋貨。` });
        }

        // 每件分開計算（拋貨以單件判斷）
        for (let q = 0; q < quantity; q++) {
          const result = calcSeaExpressItem({
            weight: singleWeight,
            length, width, height,
            ratePerKg: SEA_EXPRESS.ratePerKg,
            volumeDivisor: SEA_EXPRESS.volumeDivisor,
            minWeightForFreeDelivery: SEA_EXPRESS.minWeightForFreeDelivery,
            underweightDeliveryFee: SEA_EXPRESS.underweightDeliveryFee,
          });

          const discountedFreight = Math.round(result.freight * discountRate);
          totalFreight += discountedFreight;
          totalDeliveryFee += result.deliveryFee;
          totalChargeableWeight += result.chargeableWeight;
          totalActualWeight += singleWeight;
          totalVolumetricWeight += result.volumetricWeight;

          allItemsData.push({
            id: allItemsData.length + 1,
            name: quantity > 1 ? `${name} (第${q + 1}件)` : name,
            singleWeight,
            length, width, height,
            volumetricWeight: result.volumetricWeight,
            chargeableWeight: result.chargeableWeight,
            isBubble: result.isBubble,
            freight: discountedFreight,
            deliveryFee: result.deliveryFee,
            total: discountedFreight + result.deliveryFee,
          });
        }
      }

      // 偏遠地區費（以總體積CBM計算）
      // 海快包裹體積 = sum(長*寬*高) / 1,000,000 CBM
      const totalVolumeCbm = allItemsData.reduce((acc, it) => {
        // 從 volumetricWeight 反推 CBM：volumetricWeight = L*W*H/9000，CBM = L*W*H/1000000
        // 但我們沒有直接存 CBM，改用 volumetricWeight * 9000 / 1000000 = volumetricWeight / 111.11
        return acc + (it.volumetricWeight * SEA_EXPRESS.volumeDivisor) / 1_000_000;
      }, 0);
      const remoteFee = Math.round(totalVolumeCbm * input.deliveryLocationRate);

      // 低消
      const minimumCharge = SEA_EXPRESS.minimumCharge || 200;
      const freightBeforeMin = totalFreight;
      const finalFreight = Math.max(totalFreight, minimumCharge);
      const applyMinimum = finalFreight > freightBeforeMin;

      const finalTotal = finalFreight + totalDeliveryFee + remoteFee;

      const calculationResult = {
        mode: "sea_express" as const,
        allItemsData,
        totalActualWeight: parseFloat(totalActualWeight.toFixed(3)),
        totalVolumetricWeight: parseFloat(totalVolumetricWeight.toFixed(3)),
        totalChargeableWeight: parseFloat(totalChargeableWeight.toFixed(3)),
        totalVolumeCbm: parseFloat(totalVolumeCbm.toFixed(4)),
        ratePerKg: SEA_EXPRESS.ratePerKg,
        volumeDivisor: SEA_EXPRESS.volumeDivisor,
        minWeightForFreeDelivery: SEA_EXPRESS.minWeightForFreeDelivery,
        underweightDeliveryFee: SEA_EXPRESS.underweightDeliveryFee,
        totalFreight: Math.round(totalFreight),
        totalDeliveryFee,
        minimumCharge,
        applyMinimum,
        finalFreight: Math.round(finalFreight),
        remoteAreaRate: input.deliveryLocationRate,
        remoteFee,
        userLevel: userLevelCode,
        userLevelName,
        discountRate,
        isDiscounted: discountRate < 1,
        finalTotal: Math.round(finalTotal),
      };

      // 增加使用次數
      try {
        const usageSetting = await getSettingByKey("total_usage");
        const currentUsage = parseInt(String(usageSetting?.value ?? "0")) || 0;
        await upsertSetting("total_usage", currentUsage + 1, { category: "system" });
      } catch {}

      const quoteId = await createQuote({ calculationResult, rulesApplied: SEA_EXPRESS });
      return { success: true, calculationResult, rulesApplied: SEA_EXPRESS, quoteId };
    }),

  // ─── GET quote by ID ───
  getQuote: publicProcedure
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
      return detectRemoteArea(input.address, config);
    }),

  // ─── 根據郵遞區號判別 ───
  detectByZipCode: publicProcedure
    .input(z.object({ zipCode: z.string().length(3) }))
    .query(async ({ input }) => {
      const config = await loadRemoteAreaConfig();
      return detectByZipCode(input.zipCode, config);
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

  // ─── 管理員：更新海快費率設定 ───
  updateSeaExpressRates: protectedProcedure
    .input(z.object({
      ratePerKg:                z.number().min(1),
      volumeDivisor:            z.number().min(1),
      minWeightForFreeDelivery: z.number().min(0),
      underweightDeliveryFee:   z.number().min(0),
      minimumCharge:            z.number().min(0),
    }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN", message: "權限不足" });
      // Read current rates_config, merge seaExpress section, write back
      const setting = await getSettingByKey("rates_config");
      const current = (setting?.value && typeof setting.value === "object") ? setting.value as any : {};
      const updated = {
        ...current,
        seaExpress: {
          ratePerKg:                input.ratePerKg,
          volumeDivisor:            input.volumeDivisor,
          minWeightForFreeDelivery: input.minWeightForFreeDelivery,
          underweightDeliveryFee:   input.underweightDeliveryFee,
          minimumCharge:            input.minimumCharge,
        },
      };
      await upsertSetting("rates_config", updated, { category: "shipping" });
      return { success: true };
    }),
});

// ─── Helper: 載入偏遠地區設定 ───
async function loadRemoteAreaConfig(): Promise<RemoteAreaConfig> {
  const setting = await getSettingByKey("remote_area_zipcodes");
  if (setting?.value) {
    const parsed = typeof setting.value === "string" ? JSON.parse(setting.value) : setting.value;
    if (parsed?.zones && Array.isArray(parsed.zones)) {
      return parsed as RemoteAreaConfig;
    }
  }
  const zones = Object.entries(DEFAULT_REMOTE_ZIPCODES).map(([id, data]) => ({
    id,
    label: data.label,
    level: data.level,
    fee: data.fee,
    zipCodes: data.zipCodes,
  }));
  return { zones };
}

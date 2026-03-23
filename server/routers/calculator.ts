import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { publicProcedure, protectedProcedure, router } from "../_core/trpc";
import { getSettingByKey, upsertSetting, createQuote, getQuoteById, getMemberLevelByCode, listMemberLevels } from "../db";
import { detectRemoteArea, detectByZipCode, getAllCities, getDistrictsByCity } from "@shared/remoteAreaDetector";
import { DEFAULT_REMOTE_ZIPCODES } from "@shared/remoteAreaData";
import type { RemoteAreaConfig } from "@shared/remoteAreaDetector";

// ─── Default Config (fallback when DB is empty) ───
// Each category has both weightRate ($/KG) and volumeRate ($/材)
const DEFAULT_RATES = {
  categories: {
    general: { name: "一般傢俱", description: "沙發、床架床組、桌椅、櫃子、書架..", weightRate: 22, volumeRate: 125 },
    special_a: { name: "特殊傢俱A", description: "大理石、岩板傢俱、一般馬桶、床墊、地板、格柵、屏風、洞洞板、衛浴配件、水龍頭、浴櫃、臉盆、水槽、窗簾、地毯..", weightRate: 32, volumeRate: 184 },
    special_b: { name: "特殊傢俱B", description: "門、背景岩板、鏡子、玻璃屏風、智能傢俱、建材類、燈具、保險箱、鏡櫃..", weightRate: 40, volumeRate: 224 },
    special_c: { name: "特殊傢俱C (電器類)", description: "智能馬桶、冰箱、洗衣機、熱泵、帶電大家電", weightRate: 50, volumeRate: 274 },
  },
  constants: {
    VOLUME_DIVISOR: 28317,       // cm³ → 材 的除數
    CBM_TO_CAI_FACTOR: 35.3,     // 1 CBM ≈ 35.3 材
    MINIMUM_CHARGE: 2000,        // 單筆低消（整筆訂單最低運費金額 TWD）
    OVERSIZED_LIMIT: 300,        // 超長門檻 (cm)，任一邊超過此值即為超長
    OVERSIZED_FEE: 800,          // 超長費（整筆訂單僅收一次）
    OVERWEIGHT_LIMIT: 100,       // 超重門檻 (kg)，單件重量超過此值即為超重
    OVERWEIGHT_FEE: 800,         // 超重費（整筆訂單僅收一次）
  },
};

const DEFAULT_REMOTE_AREAS: Record<string, string[]> = {
  "0": ["一般地區"],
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

// Member level discounts are now loaded from DB dynamically

const BASELINE_USAGE = 22999;

// ─── Helper: parse JSON setting safely ───
function parseSetting(val: any, fallback: any) {
  if (!val) return fallback;
  if (typeof val === "string") {
    try { return JSON.parse(val); } catch { return fallback; }
  }
  return val;
}

export const calculatorRouter = router({
  // ─── GET config: public settings for the calculator page ───
  config: publicProcedure.query(async () => {
    // Read rates_config from DB
    const ratesSetting = await getSettingByKey("rates_config");
    const rates = parseSetting(ratesSetting?.value, DEFAULT_RATES);

    // Read other settings
    const [remoteAreasSetting, warehouseSetting, bankSetting, announcementSetting, furnitureConfigSetting, usageSetting, companyInfoSetting] = await Promise.all([
      getSettingByKey("remote_areas"),
      getSettingByKey("warehouse_info"),
      getSettingByKey("bank_info"),
      getSettingByKey("announcement"),
      getSettingByKey("furniture_config"),
      getSettingByKey("total_usage"),
      getSettingByKey("company_info"),
    ]);

    // Usage count is now incremented only on actual calculation (calculateSea)
    const currentUsage = parseInt(String(parseSetting(usageSetting?.value, "0"))) || 0;

    // Merge procurement config into rates
    const furnitureConfig = parseSetting(furnitureConfigSetting?.value, DEFAULT_FURNITURE_CONFIG);
    if (rates && typeof rates === "object") {
      (rates as any).procurement = furnitureConfig;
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

  // ─── POST sea: calculate sea freight ───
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
    .mutation(async ({ input, ctx }) => {
      // Get rates from DB
      const ratesSetting = await getSettingByKey("rates_config");
      const ratesData = parseSetting(ratesSetting?.value, DEFAULT_RATES);
      const RATES = ratesData?.categories || DEFAULT_RATES.categories;
      const CONSTANTS = ratesData?.constants || DEFAULT_RATES.constants;

      // Determine user level & discount from DB
      const userLevelCode = input.userLevel || "NORMAL";
      let discountRate = 1.0;
      let userLevelName = "一般會員";
      try {
        const levelInfo = await getMemberLevelByCode(userLevelCode);
        if (levelInfo) {
          discountRate = 1 - parseFloat(levelInfo.discountRate || "0");
          userLevelName = levelInfo.name;
        }
      } catch {
        // Fallback to no discount
      }

      let rawTotalBeforeDiscount = 0;
      let initialSeaFreightCost = 0;
      let totalShipmentVolume = 0;
      let hasAnyOversizedItem = false;
      let hasAnyOverweightItem = false;
      const allItemsData: any[] = [];

      for (let index = 0; index < input.items.length; index++) {
        const item = input.items[index];
        const { name, type, calcMethod, quantity, weight: singleWeight } = item;

        if (singleWeight <= 0) {
          throw new TRPCError({ code: "BAD_REQUEST", message: `項目 "${name}" 的重量必須是大於 0 的數字。` });
        }

        const rateInfo = (RATES as any)[type] || (RATES as any)["general"];

        let singleVolume = 0;
        let isItemOversized = false;

        if (calcMethod === "dimensions") {
          const { length, width, height } = item;
          if (length <= 0 || width <= 0 || height <= 0) {
            throw new TRPCError({ code: "BAD_REQUEST", message: `項目 "${name}" 選擇依尺寸計算，但長/寬/高必須大於 0。` });
          }
          const divisor = CONSTANTS.VOLUME_DIVISOR || 28317;
          singleVolume = Math.ceil((length * width * height) / divisor);
          const limit = CONSTANTS.OVERSIZED_LIMIT || 300;
          if (length >= limit || width >= limit || height >= limit) {
            isItemOversized = true;
          }
        } else if (calcMethod === "cbm") {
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

        // Calculate using both weightRate and volumeRate, take the higher one
        const itemWeightCost = totalItemWeight * (rateInfo.weightRate || 0);
        const itemVolumeCost = totalItemVolume * (rateInfo.volumeRate || 0);
        const baseItemCost = Math.max(itemWeightCost, itemVolumeCost);
        const itemFinalCost = Math.round(baseItemCost * discountRate);

        rawTotalBeforeDiscount += baseItemCost;
        initialSeaFreightCost += itemFinalCost;
        totalShipmentVolume += totalItemVolume;

        allItemsData.push({
          id: index + 1,
          name, quantity, singleWeight, type, singleVolume,
          cbm: item.cbm, calcMethod,
          length: item.length, width: item.width, height: item.height,
          hasOversizedItem: isItemOversized,
          isOverweight: isItemOverweight,
          rateInfo,
          totalWeight: totalItemWeight,
          totalVolume: totalItemVolume,
          itemWeightCost: Math.round(itemWeightCost),
          itemVolumeCost: Math.round(itemVolumeCost),
          itemFinalCost,
        });
      }

      // ─── Final calculations ───
      // 1. 單筆低消：整筆訂單運費不得低於 MINIMUM_CHARGE
      const minimumCharge = CONSTANTS.MINIMUM_CHARGE || 2000;
      const finalSeaFreightCost = Math.max(initialSeaFreightCost, minimumCharge);

      // 2. 超重費和超長費：整筆訂單各僅收一次（不論有幾件超長/超重商品）
      const totalOverweightFee = hasAnyOverweightItem ? (CONSTANTS.OVERWEIGHT_FEE || 0) : 0;
      const totalOversizedFee = hasAnyOversizedItem ? (CONSTANTS.OVERSIZED_FEE || 0) : 0;

      // 3. 偏遠地區派送費
      const caiToCbmFactor = CONSTANTS.CBM_TO_CAI_FACTOR || 35.315;
      const totalCbm = totalShipmentVolume / caiToCbmFactor;
      const remoteFee = totalCbm * input.deliveryLocationRate;

      // 4. 最終總費用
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
        hasAnyOversizedItem,
        hasAnyOverweightItem,
        totalOverweightFee,
        totalOversizedFee,
        oversizedLimit: CONSTANTS.OVERSIZED_LIMIT || 300,
        overweightLimit: CONSTANTS.OVERWEIGHT_LIMIT || 100,
        userLevel: userLevelCode,
        userLevelName,
        discountRate,
        isDiscounted: discountRate < 1,
        totalSaved: Math.round(rawTotalBeforeDiscount - initialSeaFreightCost),
        finalTotal: Math.round(finalTotal),
      };

      // Increment usage count on actual calculation (1-3 per calculation)
      try {
        const usageSetting = await getSettingByKey("total_usage");
        const currentUsage = parseInt(String(usageSetting?.value ?? "0")) || 0;
        const increment = Math.floor(Math.random() * 3) + 1;
        await upsertSetting("total_usage", currentUsage + increment, { category: "system" });
      } catch {}

      // Save quote to DB
      const quoteId = await createQuote({ calculationResult, rulesApplied: CONSTANTS });

      return {
        success: true,
        calculationResult,
        rulesApplied: CONSTANTS,
        quoteId,
      };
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
    const config = await loadRemoteAreaConfig();
    return config;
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
  // Fallback: 從 DEFAULT_REMOTE_ZIPCODES 轉換
  const zones = Object.entries(DEFAULT_REMOTE_ZIPCODES).map(([id, data]) => ({
    id,
    label: data.label,
    level: data.level,
    fee: data.fee,
    zipCodes: data.zipCodes,
  }));
  return { zones };
}

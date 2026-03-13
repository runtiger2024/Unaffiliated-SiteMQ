import { z } from "zod";
import { publicProcedure, router } from "../_core/trpc";
import {
  listPublishedNews, getNewsById, listActiveFaqs, getStaticContent,
  getSettingByKey, createQuote,
} from "../db";

const PUBLIC_SETTINGS_WHITELIST = [
  "about", "faq", "news", "shipping_rates", "service_items",
  "announcement", "contact_info", "delivery_locations",
  "bank_info", // 收款帳號資訊，客戶儲值/付款時需要顯示
  "feature_config", // 功能開關設定（錢包啟用、綠界手續費率）
];

export const publicRouter = router({
  // 估價計算
  quote: publicProcedure
    .input(
      z.object({
        weight: z.number().min(0).optional(),
        length: z.number().min(0).optional(),
        width: z.number().min(0).optional(),
        height: z.number().min(0).optional(),
        quantity: z.number().int().min(1).default(1),
        shippingMethod: z.string().default("SEA"),
      })
    )
    .mutation(async ({ input }) => {
      // 基本的運費計算邏輯
      const cbm = ((input.length ?? 0) * (input.width ?? 0) * (input.height ?? 0)) / 1000000;
      const weight = input.weight ?? 0;
      const qty = input.quantity;

      // 取得費率設定
      const ratesSetting = await getSettingByKey("shipping_rates");
      let rates: any = { seaPerKg: 35, seaPerCbm: 6000, airPerKg: 150 };
      if (ratesSetting?.value) {
        try { rates = typeof ratesSetting.value === "string" ? JSON.parse(ratesSetting.value) : ratesSetting.value; } catch {}
      }

      let cost = 0;
      if (input.shippingMethod === "AIR") {
        cost = weight * qty * (rates.airPerKg ?? 150);
      } else {
        const byCbm = cbm * qty * (rates.seaPerCbm ?? 6000);
        const byWeight = weight * qty * (rates.seaPerKg ?? 35);
        cost = Math.max(byCbm, byWeight);
      }

      const result = {
        method: input.shippingMethod,
        weight: weight * qty,
        cbm: cbm * qty,
        estimatedCost: Math.round(cost * 100) / 100,
        rates,
      };

      const quoteId = await createQuote(result);
      return { ...result, quoteId };
    }),

  // 新聞列表
  news: router({
    list: publicProcedure
      .input(z.object({ page: z.number().min(1).default(1), limit: z.number().min(1).max(50).default(10) }))
      .query(({ input }) => listPublishedNews(input)),
    getById: publicProcedure
      .input(z.object({ id: z.number() }))
      .query(({ input }) => getNewsById(input.id)),
  }),

  // FAQ
  faqs: publicProcedure.query(() => listActiveFaqs()),

  // 靜態內容（關於我們等）
  content: publicProcedure
    .input(z.object({ key: z.string() }))
    .query(({ input }) => getStaticContent(input.key)),

  // 公開設定
  setting: publicProcedure
    .input(z.object({ key: z.string() }))
    .query(async ({ input }) => {
      if (!PUBLIC_SETTINGS_WHITELIST.includes(input.key)) return null;
      return getSettingByKey(input.key);
    }),
  // LINE 登入 URL（未登入用戶使用）
  lineLoginUrl: publicProcedure
    .input(z.object({ origin: z.string(), refCode: z.string().optional() }))
    .query(async ({ input }) => {
      const channelId = await getSettingByKey("line_channel_id");
      if (!channelId?.value) {
        return { url: null, configured: false };
      }
      const redirectUri = `${input.origin}/api/line/callback`;
      // state format for login flow: "login_{base64(JSON{origin,refCode})}_{timestamp}"
      const statePayload = JSON.stringify({ origin: input.origin, refCode: input.refCode });
      const stateBase64 = Buffer.from(statePayload).toString("base64");
      const state = `login_${stateBase64}_${Date.now()}`;
      const url = `https://access.line.me/oauth2/v2.1/authorize?response_type=code&client_id=${channelId.value}&redirect_uri=${encodeURIComponent(redirectUri)}&state=${state}&scope=profile%20openid`;
      return { url, configured: true };
    }),
});

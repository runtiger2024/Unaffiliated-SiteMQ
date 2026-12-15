import { describe, expect, it } from "vitest";
import {
  activityInput,
  catalogInput,
  coinInteger,
  saveActivityDraft,
  saveCatalogDraft,
  type CoinActivitySetting,
  type CoinCatalogSetting,
} from "../src/lib/coinAdminForms";
const a: CoinActivitySetting = {
  id: "answer",
  title: "回答問題",
  coins: 30,
  periods: 1,
  enabled: true,
  verifiedEvent: "ADMIN_ANSWER_VERIFIED",
  platform: "manual",
};
const c: CoinCatalogSetting = {
  id: "freight_100",
  title: "運費券",
  costCoins: 1000,
  stock: 10,
  enabled: true,
  kind: "VOUCHER",
  fulfillment: "CHECKOUT",
  benefit: { moneyCents: 10000, scope: "shipment" },
};
const latest = {
  revision: 7,
  enabled: false,
  effectiveAt: "2026-12-01T00:00:00.000Z",
  activities: [a],
  dailyRewards: {
    enabled: true,
    effectiveAt: "2026-12-01T00:00:00.000Z",
    budgetBps: 300,
    ordinaryReferralBps: 50,
    highReferralBps: 100,
  },
  newcomer: {
    registrationVouchers: {
      enabled: true,
      effectiveAt: "2026-12-01T00:00:00.000Z",
    },
  },
};
describe("ordinary coin administration payloads", () => {
  it("活動草稿只替換目標，master OFF 不關 daily 或新券、不帶可調倍率", () => {
    const value = saveActivityDraft(latest, 7, { ...a, coins: 40 }, false);
    expect(value).toMatchObject({
      expectedRevision: 7,
      enabled: false,
      activities: [{ ...a, coins: 40 }],
      dailyRewards: { enabled: true },
      newcomerVouchers: { enabled: true },
    });
    expect(value.dailyRewards).toEqual({
      enabled: true,
      effectiveAt: latest.dailyRewards.effectiveAt,
    });
    expect(value).not.toHaveProperty("referralMultiplierBps");
    expect(value).not.toHaveProperty("shop");
  });
  it("新增活動保留原活動，重複代碼或 stale revision 拒絕", () => {
    expect(
      saveActivityDraft(latest, 7, { ...a, id: "social_new" }, true).activities,
    ).toHaveLength(2);
    expect(() => saveActivityDraft(latest, 7, a, true)).toThrow("已存在");
    expect(() => saveActivityDraft(latest, 6, a, false)).toThrow("版本已更新");
  });
  it("disabled 活動不須核實事件，啟用必填；不包含大使", () => {
    expect(
      activityInput({ ...a, enabled: false, verifiedEvent: null }).enabled,
    ).toBe(false);
    expect(() => activityInput({ ...a, verifiedEvent: null })).toThrow(
      "人工核實事件",
    );
    expect(() => activityInput({ ...a, id: "ambassador_launch" })).toThrow(
      "推廣大使",
    );
  });
  it("固定貼文金額期數及平台不可變更", () => {
    const fixed: CoinActivitySetting = {
      ...a,
      id: "threads_post",
      coins: 1000,
      periods: 3,
      platform: "threads",
    };
    expect(activityInput(fixed)).toEqual(fixed);
    for (const change of [
      { coins: 1 },
      { periods: 1 },
      { platform: "manual" as const },
    ])
      expect(() => activityInput({ ...fixed, ...change })).toThrow("不可調整");
    expect(() => activityInput({ ...a, coins: 51 })).toThrow("50 幣");
  });
  it.each(["1.5", "-1", "1e3", "", "NaN", "01"])("不接受非整數 %s", (raw) =>
    expect(() => coinInteger(raw, 0, 1000000)).toThrow(),
  );
  it("兌換新券整元、歷史元分精確轉分，單項 upsert 不刪其他品項", () => {
    expect(catalogInput(c, "100", "").benefit.moneyCents).toBe(10000);
    const value = saveCatalogDraft(
      latest,
      7,
      c,
      "101元1分",
      "",
      [c, { ...c, id: "other" }],
      false,
    );
    expect(value.shop).toHaveLength(1);
    expect(value.shop[0].benefit.moneyCents).toBe(10101);
    expect(value.activities).toEqual(latest.activities);
    expect(value.dailyRewards.enabled).toBe(true);
    expect(() => catalogInput(c, "101.01", "")).toThrow("整數元");
  });
  it("人工交付不可復活，舊折扣卡原條件只可停用", () => {
    expect(() =>
      catalogInput(
        { ...c, kind: "MANUAL_ITEM", fulfillment: "MANUAL" },
        "100",
        "",
      ),
    ).toThrow("尚未開放");
    const old: CoinCatalogSetting = {
      ...c,
      kind: "SHIPPING_DISCOUNT",
      benefit: { discountPercent: 90, scope: "shipment" },
    };
    expect(
      saveCatalogDraft(
        latest,
        7,
        { ...old, enabled: false },
        "",
        "90",
        [old],
        false,
      ).shop[0],
    ).toEqual({ ...old, enabled: false });
    expect(() => saveCatalogDraft(latest, 7, old, "", "90", [], true)).toThrow(
      "僅可停用",
    );
    expect(() =>
      saveCatalogDraft(
        latest,
        7,
        { ...old, stock: 20 },
        "",
        "90",
        [old],
        false,
      ),
    ).toThrow("僅可停用");
    expect(() =>
      saveCatalogDraft(latest, 7, old, "", "80", [old], false),
    ).toThrow("僅可停用");
    expect(() =>
      saveCatalogDraft(
        latest,
        7,
        old,
        "",
        "90",
        [{ ...old, enabled: false }],
        false,
      ),
    ).toThrow("僅可停用");
  });
});

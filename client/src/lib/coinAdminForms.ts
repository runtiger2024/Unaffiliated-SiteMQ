import {
  exactMoneyInput,
  wholeCoinRules,
  type CoinRulesView,
} from "./adminPolicyControls";
import { isPlaceholderCoinActivity } from "@shared/coinPromotionActivities";

export type CoinActivitySetting = {
  id: string;
  title: string;
  coins: number;
  periods: number;
  enabled: boolean;
  verifiedEvent: string | null;
  platform: "threads" | "xiaohongshu" | "tiktok" | "manual";
};
export type CoinCatalogSetting = {
  id: string;
  title: string;
  costCoins: number;
  stock: number;
  enabled: boolean;
  kind: "VOUCHER" | "SHIPPING_DISCOUNT" | "MANUAL_ITEM";
  fulfillment: "CHECKOUT" | "MANUAL";
  benefit: {
    moneyCents?: number;
    discountPercent?: number;
    scope?: "shipment" | "mall";
    description?: string;
  };
};
export const coinInteger = (raw: string, min: number, max: number) => {
  if (!/^(0|[1-9]\d*)$/.test(raw)) throw Error("請輸入整數，不可四捨五入");
  const n = Number(raw);
  if (!Number.isSafeInteger(n) || n < min || n > max)
    throw Error(`請輸入 ${min} 至 ${max} 的整數`);
  return n;
};
export function activityInput(a: CoinActivitySetting): CoinActivitySetting {
  if (!/^[a-z][a-z0-9_]{1,63}$/.test(a.id)) throw Error("活動代碼格式錯誤");
  if (!a.title.trim() || a.title.length > 100)
    throw Error("活動名稱須為 1 至 100 字");
  coinInteger(String(a.coins), 1, 100000);
  coinInteger(String(a.periods), 1, 12);
  const fixed: Record<string, [number, number]> = {
    threads_post: [1000, 3],
    xiaohongshu_post: [1000, 6],
  };
  if (
    fixed[a.id] &&
    (a.coins !== fixed[a.id][0] || a.periods !== fixed[a.id][1])
  )
    throw Error("此貼文活動的幣數與期數不可調整");
  if (
    (a.id === "threads_post" && a.platform !== "threads") ||
    (a.id === "xiaohongshu_post" && a.platform !== "xiaohongshu")
  )
    throw Error("此貼文活動的平台不可調整");
  if (a.id === "ambassador_launch") throw Error("請使用推廣大使管理入口");
  if (a.id === "answer" && a.coins > 50)
    throw Error("回答問題每次上限為 50 幣");
  if (isPlaceholderCoinActivity(a.id) && a.enabled)
    throw Error("此活動尚未開放，不可啟用或提交");
  if (a.enabled && !a.verifiedEvent?.trim())
    throw Error("啟用活動前須設定人工核實事件");
  if ((a.verifiedEvent?.length ?? 0) > 100) throw Error("核實事件最多 100 字");
  return {
    ...a,
    title: a.title.trim(),
    verifiedEvent: a.verifiedEvent?.trim() || null,
  };
}
export function catalogInput(
  c: CoinCatalogSetting,
  money: string,
  percent: string,
): CoinCatalogSetting {
  if (!/^[a-z0-9_-]{2,64}$/.test(c.id)) throw Error("兌換品項代碼格式錯誤");
  if (!c.title.trim() || c.title.length > 100)
    throw Error("品項名稱須為 1 至 100 字");
  coinInteger(String(c.costCoins), 1, 1000000);
  coinInteger(String(c.stock), 0, 1000000);
  if (c.kind === "MANUAL_ITEM")
    throw Error("人工交付品項尚未開放，不可新增或變更");
  if (c.fulfillment !== "CHECKOUT") throw Error("此品項須沿原結帳流程使用");
  const benefit = { ...c.benefit };
  if (c.kind === "VOUCHER") {
    const n = exactMoneyInput(money);
    if (n == null || n < 1 || n > 10000000)
      throw Error("券面額須大於零且不超過 NT$100,000");
    benefit.moneyCents = n;
  } else {
    benefit.discountPercent = coinInteger(percent, 1, 99);
    if (benefit.scope !== "shipment") throw Error("運費折扣卡僅適用集運");
  }
  if ((benefit.description?.length ?? 0) > 300)
    throw Error("使用說明最多 300 字");
  return { ...c, title: c.title.trim(), benefit };
}
export function saveActivityDraft(
  latest: CoinRulesView,
  displayedRevision: number,
  next: CoinActivitySetting,
  creating: boolean,
) {
  if (latest.revision !== displayedRevision)
    throw Error("設定版本已更新，請重新讀取後編輯");
  const a = activityInput(next),
    old = latest.activities as CoinActivitySetting[];
  if (creating && old.some((v) => v.id === a.id)) throw Error("活動代碼已存在");
  if (!creating && !old.some((v) => v.id === a.id))
    throw Error("活動資料已變更，請重新讀取");
  return {
    ...wholeCoinRules(latest),
    activities: creating
      ? [...old, a]
      : old.map((v) => (v.id === a.id ? a : v)),
  };
}
export function saveCatalogDraft(
  latest: CoinRulesView,
  displayedRevision: number,
  next: CoinCatalogSetting,
  money: string,
  percent: string,
  items: CoinCatalogSetting[],
  creating: boolean,
) {
  if (latest.revision !== displayedRevision)
    throw Error("設定版本已更新，請重新讀取後編輯");
  if (creating && items.some((v) => v.id === next.id))
    throw Error("兌換品項代碼已存在");
  if (!creating && !items.some((v) => v.id === next.id))
    throw Error("兌換資料已變更，請重新讀取");
  const value = catalogInput(next, money, percent);
  if (value.kind === "SHIPPING_DISCOUNT") {
    const old = items.find((v) => v.id === value.id);
    if (
      creating ||
      !old ||
      old.kind !== value.kind ||
      value.title !== old.title ||
      value.costCoins !== old.costCoins ||
      value.stock !== old.stock ||
      value.fulfillment !== old.fulfillment ||
      JSON.stringify(value.benefit) !== JSON.stringify(old.benefit) ||
      (value.enabled && !old.enabled)
    )
      throw Error("原運費折扣卡僅可停用，不可新增、補庫存或變更歷史條件");
  }
  return { ...wholeCoinRules(latest), shop: [value] };
}
export const coinKindLabel = (kind: string) =>
  ({
    SELF_CONSUMPTION: "消費回饋",
    DAILY_SELF: "消費回饋",
    ACTIVITY: "活動回饋",
    REFERRAL: "直接推薦回饋",
    NEWCOMER: "新會員獎勵",
    AMBASSADOR_LAUNCH: "大使首發回饋",
    CHECKOUT: "訂單折抵",
    REDEEM: "兌換扣幣",
    REFUND: "退回小豬幣",
    ADJUSTMENT: "帳務調整",
    ADMIN_ADJUST: "帳務調整",
  })[kind] ?? "小豬幣收支";
export const coinStatusLabel = (status: string) =>
  ({
    PENDING: "待審核",
    ACTIVE: "已核實／分期發放中",
    COMPLETED: "已核實／發放完成",
    REJECTED: "審核未通過",
    STOPPED: "已停止",
  })[status] ?? "狀態待確認";

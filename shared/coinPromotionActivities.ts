/** Existing promotion identifiers only; this is not a reward or qualification authority. */
export const COIN_PROMOTION_ACTIVITIES = [
  { id: "threads_post", title: "Threads 貼文", implemented: true },
  { id: "xiaohongshu_post", title: "小紅書貼文", implemented: true },
  { id: "tiktok_follow", title: "TikTok 關注核驗", implemented: false },
  { id: "threads_follow", title: "Threads 關注核驗", implemented: false },
  { id: "academy", title: "物流學堂完成", implemented: false },
  { id: "new_post", title: "新貼文互動", implemented: false },
  { id: "answer", title: "回答問題（上限50）", implemented: false },
  { id: "first_blindbox", title: "首次盲盒核實事件", implemented: false },
  { id: "first_proxy", title: "首次代購核實事件", implemented: false },
  { id: "ambassador_launch", title: "推廣大使申請", implemented: true },
] as const;

export function isPlaceholderCoinActivity(id: string): boolean {
  return COIN_PROMOTION_ACTIVITIES.some(a => a.id === id && !a.implemented);
}

export function coinPromotionActivityTitle(
  id: string,
  configured: readonly { id: string; title: string }[] = [],
): string {
  if (id === "ambassador_launch") return "推廣大使申請";
  return configured.find(a => a.id === id)?.title ||
    COIN_PROMOTION_ACTIVITIES.find(a => a.id === id)?.title || "其他推廣活動";
}

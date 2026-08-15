/**
 * server/routers/admin/shared.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Shared constants used across all admin sub-routers.
 */

export const SHIPMENT_STATUS_MESSAGES: Record<string, string> = {
  PENDING: "您的集運單已審核通過，正在安排處理",
  OCEAN_EXPRESS: "您的集運單已轉入海快包裹作業，正在等待裝櫃安排",
  PROCESSING: "您的集運單已裝櫃，正在運輸中",
  CUSTOMS_INSPECTION: "您的集運單目前正在進行海關查驗，請耕心等候，如有需要我們會主動聯絡您",
  SHIPPED: "您的集運單已出貨，正在派送中",
  DELIVERED: "您的集運單已送達，請確認收貨",
  CANCELLED: "您的集運單已取消",
  RETURNED: "您的集運單已退回，請登入系統查看原因並重新操作",
  PENDING_PAYMENT: "您的集運單已建立，請完成付款以繼續處理",
  AWAITING_REVIEW: "您的付款已收到，正在審核中，請耐心等候",
};

export const SHIPMENT_STATUS_LABELS: Record<string, string> = {
  PENDING: "已審核",
  OCEAN_EXPRESS: "轉海快包裹",
  PROCESSING: "已裝櫃",
  CUSTOMS_INSPECTION: "海關查驗",
  SHIPPED: "派送中",
  DELIVERED: "已送達",
  CANCELLED: "已取消",
  RETURNED: "已退回",
  PENDING_PAYMENT: "待付款",
  AWAITING_REVIEW: "審核中",
};

export const FURNITURE_STATUS_LABELS: Record<string, string> = {
  PENDING: "待處理",
  QUOTED: "已報價",
  CONFIRMED: "已確認",
  PROCESSING: "處理中",
  SHIPPED: "已發貨",
  COMPLETED: "已完成",
  CANCELLED: "已取消",
};

export const DEFAULT_DISCLAIMER_CLAUSES = [
  { num: 1, text: "請您誠實提供託運物品之真實品名、價值、數量等相關資訊，若因不實申報、隱瞞貨物性質導致貨物延誤、海關查驗、罰鍰或產生其他延伸費用，相關損失與費用均由您自行承擔。" },
  { num: 2, text: "傢俱、玻璃、陶瓷、大理石、岩板等易損物品，敬請託運人自行要求廠商加強包裝防護，運送過程中若發生破損，我方不予理賠。" },
  { num: 3, text: "海運服務僅配送至台灣指定地點，標準服務不含上樓、進門；如需上樓服務可另行加價，重物搬運請您主動協助配合。" },
  { num: 4, text: "超重貨物請您自行聯繫台灣當地堆高機業者協助作業，相關費用由您支付；如需堆高機聯繫資訊，可向配送司機詢問。" },
  { num: 5, text: "易碎品原則上不予承運，若您堅持託運並自行完善包裝，且自願承擔運送途中一切破碎、毀損風險，可視為例外情形。" },
  { num: 6, text: "本運送服務採保丟不保損約定，即僅對貨物遺失承擔約定責任，運送過程中因顛簸、碰撞等造成之破損、刮傷、變形等不在理賠範圍內。" },
];

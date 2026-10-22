/** Shared constants used across all admin sub-routers. */
import {
  SHIPMENT_STATUS_MESSAGES as lifecycleMessages,
  SHIPMENT_STATUS_LABELS as lifecycleLabels,
} from "../../services/shipmentLifecycle";

export const SHIPMENT_STATUS_MESSAGES: Record<string, string> = lifecycleMessages;
export const SHIPMENT_STATUS_LABELS: Record<string, string> = lifecycleLabels;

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

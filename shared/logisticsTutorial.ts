import { z } from "zod";

export const LOGISTICS_TUTORIAL_KEY = "logistics_tutorial";
/** Absolute HTTP(S) only; never allow credentials, protocol-relative or executable URLs. */
export function isSafeTutorialUrl(value: string): boolean {
  if (!/^https?:\/\//i.test(value) || /[\s\u0000-\u001f\u007f\\]/.test(value)) return false;
  try { const url = new URL(value); return ["http:", "https:"].includes(url.protocol) && !!url.hostname && !url.username && !url.password; } catch { return false; }
}
const safeUrl = z.string().trim().max(2048).refine(v => !v || isSafeTutorialUrl(v), "連結與圖片須使用完整、安全的 http:// 或 https:// 網址").default("");
export const tutorialSectionSchema = z.object({
  id: z.string().min(1).max(80).regex(/^[a-zA-Z0-9_-]+$/),
  step: z.number().int().min(1).max(4),
  title: z.string().trim().min(1, "請填寫段落標題").max(120),
  description: z.string().trim().min(1, "請填寫段落說明").max(5000),
  linkUrl: safeUrl,
  imageUrl: safeUrl,
});
export const logisticsTutorialSchema = z.object({
  schemaVersion: z.literal(1).default(1),
  title: z.string().trim().min(1, "請填寫教學標題").max(120),
  description: z.string().trim().max(2000).default(""),
  sections: z.array(tutorialSectionSchema).max(40).refine(rows => new Set(rows.map(r => r.id)).size === rows.length, "段落識別碼不可重複"),
});
export type LogisticsTutorial = z.infer<typeof logisticsTutorialSchema>;
export type TutorialSection = LogisticsTutorial["sections"][number];
export const DEFAULT_LOGISTICS_TUTORIAL: LogisticsTutorial = {
  schemaVersion: 1, title: "物流教學", description: "可隨時暫停、跳過或重新查看，不影響預報、補件與其他服務。看完教學不代表完成預報、付款或收貨。",
  sections: [
    { id: "member", step: 1, title: "會員與收件格式", description: "會員編號不是物流編號。請保留各倉正式收件人及括號會員編號，再提供給賣家。", linkUrl: "", imageUrl: "" },
    { id: "service", step: 2, title: "必要服務說明", description: "請如實預報商品資料；費用以實際量測與打包核對為準，不以教學文字保證費用或到貨時間。", linkUrl: "", imageUrl: "" },
    { id: "prealert", step: 3, title: "預報包裹", description: "請在「我的包裹」確認有預報紀錄，才代表預報成功。只開啟表單、填寫資料或選擇照片，都不代表已送出；也可稍後再預報。", linkUrl: "", imageUrl: "" },
    { id: "shipment", step: 4, title: "通知與集運", description: "包裹入倉並可集運後，仍需選擇同倉包裹並確認狀態；App 通知已讀不代表 LINE 已送達。手機推播尚未開放。", linkUrl: "", imageUrl: "" },
  ],
};
/** A missing setting uses V402 copy; corrupt/read-failed data must not become a fake empty success. */
export function parseLogisticsTutorial(value: unknown): LogisticsTutorial {
  if (value == null) return logisticsTutorialSchema.parse(DEFAULT_LOGISTICS_TUTORIAL);
  return logisticsTutorialSchema.parse(typeof value === "string" ? JSON.parse(value) : value);
}

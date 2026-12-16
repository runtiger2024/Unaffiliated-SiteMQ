import type { PublicWarehouse } from "@shared/warehouse";
import { publishSeaQuoteSchema, warehouseConfigSchema, type WarehouseConfig } from "@shared/warehouseOperations";
import { WAREHOUSE_RECIPIENT_RULE } from "./warehouseRecipient";

export const warehouseStatusLabel = (status: string): string => ({
  IN_TRANSIT: "已預報（待到貨）", RECEIVED: "已入庫", ARRIVED: "已入庫", IN_SHIPMENT: "已加入集運單",
  UNCLAIMED: "待認領", PENDING: "待處理", PENDING_INFO: "待補資料", PENDING_REVIEW: "待審核",
  RETURNED: "已退回", LOST: "待查遺失", CANCELLED: "已取消", AUTHORIZED: "待開箱", IN_PROGRESS: "作業中",
  PAUSED: "異常暫停", COMPLETED: "已完成", AWAITING_ACCEPTANCE: "待客戶同意", ACCEPTED: "客戶已同意", SUPERSEDED: "已有新報價",
}[status] ?? "狀態待確認");

/** Keep server errors actionable without exposing transport/storage identifiers. */
export function warehouseUiMessage(value: unknown, fallback = "操作未完成，請重新讀取資料後核對；結果不明時請勿重送。") {
  const text = value instanceof Error ? value.message : typeof value === "string" ? value : "";
  if (!text || /revision|source|receipt|opaque|provider|warehouse-photo:|operationKey|expected\w*|commit|UNKNOWN|\bkey\b|store|JSON|\[\s*\{/i.test(text)) return fallback;
  return text;
}

/** A live camera must never choose the first of several distinct codes. */
export function singleCameraTracking(values: readonly { rawValue?: string }[]): { trackingNo: string | null; multiple: boolean } {
  const codes = Array.from(new Set(values.map(v => v.rawValue?.trim()).filter((v): v is string => !!v)));
  return { trackingNo: codes.length === 1 ? codes[0] : null, multiple: codes.length > 1 };
}

export function officialWarehouseAddress(w: PublicWarehouse): string {
  const clean = (v: string) => { const text = v.trim(); if (/[\u0000-\u001f\u007f]/.test(text)) throw new Error("收件資料含無法複製的字元，請先更正"); return text; };
  const recipient = clean(w.recipient), phone = clean(w.phone), postal = clean(w.postalCode), address = w.address.trim();
  if (!recipient || !phone || !address || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(address)) throw new Error("收件資料不完整，請先更正");
  return ["倉庫地址模板（非客戶完整寄倉資料）", `收件人規則：${WAREHOUSE_RECIPIENT_RULE}`, `電話：${phone}`, ...(postal ? [`郵遞區號：${postal}`] : []), `地址：${address}`, "寄貨前請客戶使用本人收件卡套用會員編號；勿直接使用此模板寄貨。"].join("\n");
}
export function sameOfficialWarehouse(a: PublicWarehouse, b: PublicWarehouse) {
  return a.id === b.id && a.name === b.name && a.code === b.code && a.recipient === b.recipient && a.phone === b.phone && a.postalCode === b.postalCode && a.address === b.address && a.isDefault === b.isDefault;
}

export interface PackedBoxDraft { id: string; length: string; width: string; height: string; weight: string; contents: { packageId: string; boxNumber: string }[] }
export const blankPackedBox = (number: number): PackedBoxDraft => ({ id: `外箱${number}`, length: "", width: "", height: "", weight: "", contents: [{ packageId: "", boxNumber: "" }] });
export function buildPackedUnits(rows: readonly PackedBoxDraft[]) {
  const positive = (text: string, label: string) => { const value = Number(text); if (!text.trim() || !Number.isFinite(value) || value <= 0) throw new Error(`請填寫大於零的${label}`); return value; };
  const integer = (text: string, label: string) => { const value = positive(text, label); if (!/^\d+$/.test(text.trim()) || !Number.isSafeInteger(value)) throw new Error(`${label}須為正整數`); return value; };
  const seen = new Set<string>();
  const units = rows.map(row => ({ id: row.id.trim(), packingUnit: "final_packed_unit" as const, measurementStatus: "measured" as const,
    length: positive(row.length, "外箱長度（cm）"), width: positive(row.width, "外箱寬度（cm）"), height: positive(row.height, "外箱高度（cm）"), weight: positive(row.weight, "含包材實重（kg）"),
    sources: row.contents.map(part => { const packageId = integer(part.packageId, "原包裹編號"), sourceBoxNumber = integer(part.boxNumber, "原箱號"); const key = `${packageId}:${sourceBoxNumber}`; if (seen.has(key)) throw new Error("同一原箱只能安排到一個最終外箱，請刪除重複項目"); seen.add(key); return { packageId, sourceBoxNumber }; }),
  }));
  if (new Set(units.map(v => v.id)).size !== units.length) throw new Error("外箱編號不能重複");
  return publishSeaQuoteSchema.shape.packedUnits.parse(units);
}
export function warehouseConfigFromForm(base: WarehouseConfig, input: { price: string; validMinutes: string; termsVersion: string; terms: string; inspectionEnabled: boolean; quoteEnabled: boolean }): WarehouseConfig {
  if (!/^\d+(\.\d{1,2})?$/.test(input.price.trim())) throw new Error("開箱費請填台幣金額，最多兩位小數");
  const [whole, fraction = ""] = input.price.trim().split(".");
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(cents)) throw new Error("開箱費金額過大");
  if (input.validMinutes.trim() && !/^\d+$/.test(input.validMinutes.trim())) throw new Error("報價有效時間請填整數分鐘");
  return warehouseConfigSchema.parse({ ...base, inspectionUnitMoneyCents: cents, quoteTtlMs: input.validMinutes.trim() ? Number(input.validMinutes) * 60000 : null,
    inspectionTermsVersion: input.termsVersion, inspectionTerms: input.terms, inspectionEnabled: input.inspectionEnabled, quoteEnabled: input.quoteEnabled });
}

export interface IntakeBoxDraft { boxNo: number; weight?: number; length?: number; width?: number; height?: number; type?: string; qty?: number }
export function intakeBoxesMessage(boxes: readonly IntakeBoxDraft[]): string | null {
  const total = boxes.reduce((sum, box) => sum + (box.qty ?? 1), 0);
  if (total < 1 || total > 200 || !Number.isSafeInteger(total)) return "每個物流單最多登記 200 箱，請核對相同尺寸箱數。";
  for (const box of boxes) {
    if (!Number.isSafeInteger(box.qty ?? 1) || (box.qty ?? 1) < 1) return "相同尺寸箱數請填正整數。";
    if ([box.weight, box.length, box.width, box.height].some(value => value !== undefined && (!Number.isFinite(value) || value <= 0))) return "已量測的尺寸與重量須大於零；尚未量測請留空。";
    const dimensions = [box.length, box.width, box.height].filter(v => v !== undefined).length;
    if (dimensions !== 0 && dimensions !== 3) return "每箱長、寬、高須一起填寫；尚未量測請全部留空。";
  }
  return null;
}
/** Preserve explicit multi-box count even when not measured; never manufacture zero. */
export function intakeBoxesHaveChanges(boxes: readonly IntakeBoxDraft[]) {
  return boxes.length > 1 || boxes.some(b => (b.qty ?? 1) > 1 || [b.weight, b.length, b.width, b.height].some(v => v !== undefined));
}
export function expandIntakeBoxes(boxes?: readonly IntakeBoxDraft[]): IntakeBoxDraft[] | undefined {
  if (!boxes?.length) return undefined;
  const error = intakeBoxesMessage(boxes); if (error) throw new Error(error);
  const output: IntakeBoxDraft[] = [];
  boxes.forEach(box => { for (let i = 0; i < (box.qty ?? 1); i++) { const { qty: _, ...body } = box; output.push({ ...body, boxNo: output.length + 1 }); } });
  return output;
}

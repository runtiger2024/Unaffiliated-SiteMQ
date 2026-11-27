/** Logistics-only UI projection. Server lifecycle/CAS/source/payment guards remain authoritative. */
export const SHIPMENT_LOGISTICS_TARGETS = ["OCEAN_EXPRESS", "PROCESSING", "CUSTOMS_INSPECTION", "SHIPPED", "DELIVERED"] as const;
export type ShipmentLogisticsTarget = (typeof SHIPMENT_LOGISTICS_TARGETS)[number];
const nextLogistics: Record<string, readonly ShipmentLogisticsTarget[]> = {
  PENDING: ["OCEAN_EXPRESS", "PROCESSING"],
  OCEAN_EXPRESS: ["PROCESSING"],
  PROCESSING: ["CUSTOMS_INSPECTION", "SHIPPED"],
  CUSTOMS_INSPECTION: ["PROCESSING", "SHIPPED"],
  SHIPPED: ["DELIVERED"],
};
export function shipmentLogisticsTargets(row: { status: string; completedAt?: unknown } | null | undefined, includeCurrent = true): string[] {
  if (!row || row.completedAt) return [];
  return [...(includeCurrent ? [row.status] : []), ...(nextLogistics[row.status] ?? [])];
}
export function canSelectShipmentLogistics(row: { status: string; completedAt?: unknown }) {
  return shipmentLogisticsTargets(row, false).length > 0;
}
export function batchShipmentLogisticsTargets(rows: Array<{ status: string; completedAt?: unknown }>): ShipmentLogisticsTarget[] {
  const available = new Set(rows.flatMap(row => shipmentLogisticsTargets(row, false)));
  return SHIPMENT_LOGISTICS_TARGETS.filter(status => available.has(status));
}
export const shipmentDateInput = (value: unknown): string => {
  if (!value) return "";
  const date = new Date(value as string | Date);
  return Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 10) : "";
};
export interface ShipmentEditForm {
  status: string; adminNote: string; totalCost: string; totalWeight: string; totalCbm: string;
  trackingNumberTW: string; loadingDate: string; containerDate: string; feeAdjustNote: string;
}
export interface ShipmentEditSnapshot {
  id: number; status: string; revision: number; completedAt?: unknown;
  totalCost?: unknown; totalWeight?: unknown; totalCbm?: unknown; adminNote?: unknown;
  trackingNumberTW?: unknown; loadingDate?: unknown; containerDate?: unknown;
}
export interface ShipmentEditPatch {
  id: number; expectedRevision: number; status?: string; adminNote?: string;
  totalCost?: number; totalWeight?: number; totalCbm?: number; trackingNumberTW?: string;
  loadingDate?: string; containerDate?: string; feeAdjustNote?: string; publicReasonCode?: import("./shipmentCustomerGuidance").ShipmentPublicReasonCode;
}
export function shipmentEditForm(row: ShipmentEditSnapshot): ShipmentEditForm {
  const text = (value: unknown) => value == null ? "" : String(value);
  return { status: row.status, adminNote: text(row.adminNote), totalCost: text(row.totalCost), totalWeight: text(row.totalWeight), totalCbm: text(row.totalCbm), trackingNumberTW: text(row.trackingNumberTW), loadingDate: shipmentDateInput(row.loadingDate), containerDate: shipmentDateInput(row.containerDate), feeAdjustNote: "" };
}
export function buildShipmentEditPatch(row: ShipmentEditSnapshot, form: ShipmentEditForm, mode: "logistics" | "price", reason?: ShipmentEditPatch["publicReasonCode"]): ShipmentEditPatch | null {
  if (row.completedAt || !Number.isSafeInteger(row.revision) || row.revision < 1) throw new Error("SHIPMENT_EDIT_STALE");
  const patch: ShipmentEditPatch = { id: row.id, expectedRevision: row.revision };
  const numeric = (key: "totalCost" | "totalWeight" | "totalCbm") => {
    if (form[key] === (row[key] == null ? "" : String(row[key])) || form[key] !== "" && row[key] != null && Number(form[key]) === Number(row[key])) return;
    if (!form[key].trim() || !Number.isFinite(Number(form[key])) || Number(form[key]) < 0) throw new Error("SHIPMENT_EDIT_NUMBER_INVALID");
    patch[key] = Number(form[key]);
  };
  if (mode === "price") {
    numeric("totalCost");
    if (patch.totalCost === undefined) return null;
    if (!form.feeAdjustNote.trim()) throw new Error("SHIPMENT_EDIT_FEE_REASON_REQUIRED");
    patch.feeAdjustNote = form.feeAdjustNote.trim();
  } else {
    if (!shipmentLogisticsTargets(row).includes(form.status)) throw new Error("SHIPMENT_STATUS_TRANSITION_INVALID");
    if (form.status !== row.status) { patch.status = form.status; if (reason) patch.publicReasonCode = reason; }
    for (const key of ["adminNote", "trackingNumberTW"] as const) if (form[key] !== (row[key] ?? "")) patch[key] = form[key];
    numeric("totalWeight"); numeric("totalCbm");
    for (const key of ["loadingDate", "containerDate"] as const) {
      if (key === "containerDate" && form.status !== "PROCESSING") continue;
      if (form[key] === shipmentDateInput(row[key])) continue;
      if (!form[key]) throw new Error("SHIPMENT_EDIT_DATE_CLEAR_UNSUPPORTED");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(form[key]) || shipmentDateInput(form[key]) !== form[key]) throw new Error("SHIPMENT_EDIT_DATE_INVALID");
      patch[key] = form[key];
    }
  }
  return Object.keys(patch).length > 2 ? patch : null;
}
const businessMessages: Record<string, readonly [readonly string[], string]> = {
  POINTS_FINANCIAL_SNAPSHOT_IMMUTABLE: [["CONFLICT"], "本單積分快照已凍結，請保留原金融資料並聯絡財務核對。"],
  SHIPMENT_STATUS_TRANSITION_INVALID: [["BAD_REQUEST"], "此貨態不可直接跳站或回退，請重新讀取並選擇合法下一站。"],
  REVISION_CONFLICT: [["CONFLICT"], "集運單已被更新，請重新載入後再操作。"],
  SHIPMENT_ALREADY_COMPLETED: [["CONFLICT"], "集運單已確認收貨完成，不能再變更物流或費用。"],
  SOURCE_EVIDENCE_REQUIRED: [["CONFLICT", "PRECONDITION_FAILED"], "包裹會員、倉庫或來源關聯未通過核驗，請先核對來源資料。"],
  SHIPMENT_WAREHOUSE_UNAVAILABLE: [["CONFLICT"], "集運單倉庫不存在或已停用，請先核對倉庫。"],
  REFUND_RECONCILIATION_REQUIRED: [["CONFLICT"], "退款結果尚未確認，請先完成原退款核對，不可繼續更新貨態。"],
  REFUND_JOURNAL_MALFORMED: [["CONFLICT"], "退款紀錄無法安全確認，請先由財務核對。"],
  SHIPMENT_EDIT_STALE: [["LOCAL"], "缺少實際版本或已確認完成，請重新載入後處理。"],
  SHIPMENT_EDIT_NUMBER_INVALID: [["LOCAL"], "請輸入有效且不小於零的數值；不能用空白清除量測。"],
  SHIPMENT_EDIT_FEE_REASON_REQUIRED: [["LOCAL"], "調整價格時必須填寫調整原因。"],
  SHIPMENT_EDIT_DATE_CLEAR_UNSUPPORTED: [["LOCAL"], "不能用空白清除既有作業日期，請保留原日期或明確修改。"],
  SHIPMENT_EDIT_DATE_INVALID: [["LOCAL"], "請輸入有效作業日期。"],
};
// Fixed literal business messages only. No substring matching, arbitrary exception,
// SQL, URL, credentials, stack, cause or provider payload ever reaches the UI.
const fixedMessages: Record<string, readonly string[]> = {
  BAD_REQUEST: ["集運單缺少包裹資料，請確認後再出貨", "集運單與包裹倉庫資料不一致，請由管理員確認", "集運單倉庫已停用，請聯絡客服", "選擇的倉庫與包裹不一致，請重新選擇同倉包裹", "僅已審核的集運單可轉入海快包裹", "轉海快包裹後須先裝櫃，或取消集運單", "費用調整與物流或核款操作請分開處理", "請填寫費用調整原因", "請填寫費用調整原因（最多2000字）", "V398 海快費用與量測不可手動覆寫，請使用終包覆核；已付款快照不回算。", "客戶可見原因不適用於本次物流更新", "客戶可見原因須由有權人員於實際狀態更新明確選取", "費用須為有限金額，最多兩位小數且不可超出金額上限", "調整後費用須大於零", "目前金額欄位無法精確保存此費用，請聯絡客服核對"],
  CONFLICT: ["資料已更新，請重新確認", "資料已更新，請重新確認改價資料", "本單已有付款、憑證、發票或外部金流紀錄，無法直接調價", "本單含運輸保障，請先核對基本運費與保障費，不可直接覆寫總額", "海快凍結結算費用不可人工覆寫，請使用終包覆核"],
  PRECONDITION_FAILED: ["核款與物流編輯請分開操作，並重新讀取憑證輪次"],
  NOT_FOUND: ["集運單不存在"],
};
export function shipmentBusinessError(error: unknown): string | null {
  if (!error || typeof error !== "object") return null;
  const value = error as { message?: unknown; data?: { code?: unknown }; code?: unknown };
  if (typeof value.message !== "string") return null;
  const code = value.data?.code ?? value.code;
  if (typeof code !== "string") return null;
  const mapped = Object.hasOwn(businessMessages, value.message) ? businessMessages[value.message] : undefined;
  const extra: Record<string, readonly string[]> = {
    BAD_REQUEST: ["包裹倉庫不同或尚未確認，請聯絡客服確認"],
    CONFLICT: ["包裹與採購訂單資料不一致或已無法作業，請聯絡客服確認"],
    PRECONDITION_FAILED: ["此單尚未確認原倉，不能放行出庫", "請先建立逐箱揀貨並核對全部實物", "揀貨尚未全部完成，請先確認每一箱", "原箱或包裹資料不完整，請先核對，不會自動補箱", "尚未取得完整核款紀錄，請回原核款流程確認", "本單核款金額尚未完整，不能揀貨", "尚未取得原核款證據，請回集運單核款流程確認"],
  };
  if (mapped && mapped[0].includes(code)) return mapped[1];
  if (Object.hasOwn(extra, code) && extra[code].includes(value.message)) return value.message;
  return Object.hasOwn(fixedMessages, code) && fixedMessages[code].includes(value.message) ? value.message : null;
}
export const shipmentLocalError = (error: unknown): string => shipmentBusinessError({ code: "LOCAL", message: error instanceof Error ? error.message : "" }) ?? (error instanceof Error && error.message === "SHIPMENT_STATUS_TRANSITION_INVALID" ? "此貨態不可直接跳站或回退，請重新讀取並選擇合法下一站。" : "操作資料無效，請重新確認。");

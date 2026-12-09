import { photoLookupBlock, scanLocalPhoto, trackingCandidate, type PhotoLookupPackage, type PhotoScanResult } from "../../lib/warehousePhotoScan";
import { confirmsIntake, intakeSavedMessage, type IntakeAck, type IntakeSnapshot } from "./IntakeFeedback";

export type PhotoPackage = PhotoLookupPackage & { productName: string; quantity: number; userName: string; userMemberNo: string; warehouseRemark?: string; shelfLocation?: string | null; userId?: number; claimReviewStatus?: string | null };
export type PhotoWarehouseContext = { ready: boolean; warehouseIds: readonly number[]; selectedWarehouseId: number | null };
export type PhotoScanState = {
  stage: "idle" | "decoding" | "candidates" | "lookup" | "review" | "submitting" | "checking" | "done" | "unknown";
  result: PhotoScanResult | null; trackingNo: string; pkg: PhotoPackage | null; acknowledged: boolean; message: string; shelfLocation?: string;
  confirmedScope?: string;
};
/** Empty input is omitted, never a request to clear an existing package location. */
export function shelfLocationPayload(value?: string): { shelfLocation?: string } {
  if (value !== undefined && new RegExp("[\\p{Cc}\\p{Cf}\\u2028\\u2029]", "u").test(value)) throw new Error("貨架位置不可含控制字元。");
  const shelfLocation = value?.trim();
  if (!shelfLocation) return {};
  if (Array.from(shelfLocation).length > 80) throw new Error("貨架位置最多 80 個字元。");
  return { shelfLocation };
}
export function createPhotoScanController(deps: {
  current: () => boolean;
  warehouses: () => PhotoWarehouseContext;
  scan?: (file: File) => Promise<PhotoScanResult>;
  lookup: (trackingNo: string) => Promise<{ found: boolean; pkg: PhotoPackage | null; message: string }>;
  receive: (input: { packageId: number; warehouseId: number; shelfLocation?: string }) => Promise<IntakeAck>;
  snapshot?: (input: { packageId: number; warehouseId: number; committedAt: string }) => Promise<IntakeSnapshot | null>;
  changed: (state: PhotoScanState) => void;
  completed: () => void;
}) {
  const initial = (): PhotoScanState => ({ stage: "idle", result: null, trackingNo: "", pkg: null, acknowledged: false, message: "", shelfLocation: "" });
  let state = initial(), epoch = 0, alive = true;
  const warehouseKey = () => { const w = deps.warehouses(); return `${w.ready}:${w.selectedWarehouseId}:${w.warehouseIds.join(",")}`; };
  let contextKey = warehouseKey();
  const attempts = new Set<number>();
  const current = (ticket = epoch) => alive && ticket === epoch && deps.current();
  const locked = () => state.stage === "submitting" || state.stage === "checking";
  const publish = (next: Partial<PhotoScanState>) => { state = { ...state, ...next }; if (current()) deps.changed(state); };
  const block = () => {
    const existing = photoLookupBlock({ trackingNo: state.trackingNo, pkg: state.pkg, ...deps.warehouses(), ready: deps.warehouses().ready && state.stage === "review", attempted: !!state.pkg && attempts.has(state.pkg.id) });
    if (existing) return existing;
    if (state.pkg && !["IN_TRANSIT", "PENDING"].includes(state.pkg.status)) return "待補資訊或待審核包裹不能透過照片入庫，請沿原審核流程處理。";
    if (state.pkg?.userId != null && state.pkg.userId <= 0) return "包裹尚未確認原歸戶會員，不能透過照片入庫。";
    if (["pending_info", "pending_review", "rejected"].includes(state.pkg?.claimReviewStatus ?? "")) return "包裹尚未完成認領審核，請沿原認領流程處理。";
    try { shelfLocationPayload(state.shelfLocation); } catch (error) { return (error as Error).message; }
    return null;
  };
  async function lookup(raw: string) {
    if (!current() || locked()) return;
    const warehouses = deps.warehouses();
    const warehouseId = warehouses.selectedWarehouseId ?? (warehouses.warehouseIds.length === 1 ? warehouses.warehouseIds[0] : null);
    if (!warehouses.ready || !warehouseId || !warehouses.warehouseIds.includes(warehouseId)) { publish({ message: "請先明確選擇目前有權查看的作業倉，尚未查詢包裹。" }); return; }
    const trackingNo = trackingCandidate(raw);
    if (!trackingNo) { publish({ message: "請輸入 6–80 字元、至少 6 位數字的物流單號；不接受網址、任意 QR 文字或識別資料。" }); return; }
    const ticket = ++epoch;
    publish({ stage: "lookup", trackingNo, pkg: null, shelfLocation: "", acknowledged: false, message: "正在查詢真包裹，尚未入庫。" });
    try {
      const result = await deps.lookup(trackingNo);
      if (!current(ticket)) return;
      publish({ stage: "review", pkg: result.found ? result.pkg : null, shelfLocation: result.found ? result.pkg?.shelfLocation ?? "" : "", message: result.message });
    } catch { if (current(ticket)) publish({ stage: "review", pkg: null, message: "包裹查詢失敗；未入庫，請重新查詢。" }); }
  }
  return {
    get state() { return state; },
    get block() { return block(); },
    async selectFile(file: File) {
      if (!current() || locked()) return;
      const ticket = ++epoch;
      publish({ ...initial(), stage: "decoding", message: "本機讀圖辨識中；不會上傳或入庫。" });
      try {
        const result = await (deps.scan ?? scanLocalPhoto)(file);
        if (!current(ticket)) return;
        publish({ stage: "candidates", result, message: result.candidates.length ? `辨識到 ${result.candidates.length} 個候選，請人員選一個後查詢。` : "沒有辨識到有效物流候選；請核對照片後人工輸入單號。" });
      } catch (error) { if (current(ticket)) publish({ stage: "candidates", message: error instanceof Error ? error.message : "本機解碼失敗，請人工輸入。" }); }
    },
    async choose(trackingNo: string) {
      if (!state.result?.candidates.some(code => code.trackingNo === trackingNo)) return;
      await lookup(trackingNo);
    },
    manualLookup: lookup,
    acknowledge(value: boolean) { if (current() && !locked()) publish({ acknowledged: value && state.stage === "review" && !block() }); },
    setShelfLocation(value: string) { if (current() && state.stage === "review" && !locked()) publish({ shelfLocation: value, acknowledged: false }); },
    warehouseChanged() {
      const nextKey = warehouseKey();
      if (!current() || nextKey === contextKey) return;
      contextKey = nextKey;
      ++epoch; // Ignore decode/lookup/receive responses from the old warehouse context.
      if (state.stage === "done") { publish(initial()); return; }
      if (locked()) publish({ stage: "unknown", pkg: null, shelfLocation: "", acknowledged: false, message: "作業倉已變更；上一筆送出結果未確認，不可重送，請查詢核對。" });
      else publish({ pkg: state.pkg ? { ...state.pkg, shelfLocation: null } : null, shelfLocation: "", acknowledged: false, ...(state.stage === "decoding" || state.stage === "lookup" ? { stage: "candidates" as const, pkg: null, message: "作業倉已變更，請重新選圖或查詢核對。" } : {}) });
    },
    async confirm() {
      if (!current() || locked() || state.stage !== "review" || !state.acknowledged || block() || !state.pkg) return;
      const ticket = epoch, pkg = state.pkg, warehouses = deps.warehouses(), scopeKey = warehouseKey();
      const warehouseId = warehouses.selectedWarehouseId ?? warehouses.warehouseIds[0];
      const location = shelfLocationPayload(state.shelfLocation);
      attempts.add(pkg.id); // Set BEFORE the request: no double-click or unknown-result resend.
      publish({ stage: "submitting", acknowledged: false, message: "已明確確認，正在送出既有入庫請求。" });
      try {
        const result = await deps.receive({ packageId: pkg.id, warehouseId, ...location });
        if (!current(ticket) || scopeKey !== warehouseKey()) return;
        if (result.success !== true || !result.committedAt || !deps.snapshot) { publish({ stage: "unknown", message: "入庫結果未確認；不可重送，請核對最新包裹狀態。" }); return; }
        publish({ stage: "checking", message: "伺服器已回覆，正在查詢新紀錄；尚未確認入庫與貨架保存。" });
        const snapshot = await deps.snapshot({ packageId: pkg.id, warehouseId, committedAt: result.committedAt });
        if (!current(ticket) || scopeKey !== warehouseKey()) return;
        if (!confirmsIntake(result, snapshot, { packageId: pkg.id, warehouseId, ...location })) { publish({ stage: "unknown", message: "入庫與貨架保存結果未知，待確認；不可重送，請查詢核對。" }); return; }
        publish({ stage: "done", confirmedScope: scopeKey, pkg: { ...pkg, status: snapshot.status, shelfLocation: snapshot.shelfLocation }, message: intakeSavedMessage(snapshot.shelfLocation, location.shelfLocation !== undefined) });
        deps.completed();
      } catch { if (current(ticket)) publish({ stage: "unknown", message: "請求遭拒或結果未知；不可重送，請核對最新包裹狀態及權限。" }); }
    },
    reset() { if (current() && !locked()) { ++epoch; publish(initial()); } },
    activate() { alive = true; },
    dispose() { alive = false; ++epoch; },
  };
}

import { photoLookupBlock, scanLocalPhoto, trackingCandidate, type PhotoLookupPackage, type PhotoScanResult } from "../../lib/warehousePhotoScan";

export type PhotoPackage = PhotoLookupPackage & { productName: string; quantity: number; userName: string; userMemberNo: string; warehouseRemark?: string };
export type PhotoWarehouseContext = { ready: boolean; warehouseIds: readonly number[]; selectedWarehouseId: number | null };
export type PhotoScanState = {
  stage: "idle" | "decoding" | "candidates" | "lookup" | "review" | "submitting" | "done" | "unknown";
  result: PhotoScanResult | null; trackingNo: string; pkg: PhotoPackage | null; acknowledged: boolean; message: string;
};
export function createPhotoScanController(deps: {
  current: () => boolean;
  warehouses: () => PhotoWarehouseContext;
  scan?: (file: File) => Promise<PhotoScanResult>;
  lookup: (trackingNo: string) => Promise<{ found: boolean; pkg: PhotoPackage | null; message: string }>;
  receive: (input: { packageId: number; warehouseId: number }) => Promise<{ success: boolean; message: string }>;
  changed: (state: PhotoScanState) => void;
  completed: () => void;
}) {
  const initial = (): PhotoScanState => ({ stage: "idle", result: null, trackingNo: "", pkg: null, acknowledged: false, message: "" });
  let state = initial(), epoch = 0, alive = true;
  const attempts = new Set<number>();
  const current = (ticket = epoch) => alive && ticket === epoch && deps.current();
  const locked = () => state.stage === "submitting";
  const publish = (next: Partial<PhotoScanState>) => { state = { ...state, ...next }; if (current()) deps.changed(state); };
  const block = () => photoLookupBlock({ trackingNo: state.trackingNo, pkg: state.pkg, ...deps.warehouses(), ready: deps.warehouses().ready && state.stage === "review", attempted: !!state.pkg && attempts.has(state.pkg.id) });
  async function lookup(raw: string) {
    if (!current() || locked()) return;
    const trackingNo = trackingCandidate(raw);
    if (!trackingNo) { publish({ message: "請輸入 6–80 字元、至少 6 位數字的物流單號；不接受網址、任意 QR 文字或識別資料。" }); return; }
    const ticket = ++epoch;
    publish({ stage: "lookup", trackingNo, pkg: null, acknowledged: false, message: "正在查詢真包裹，尚未入庫。" });
    try {
      const result = await deps.lookup(trackingNo);
      if (!current(ticket)) return;
      publish({ stage: "review", pkg: result.found ? result.pkg : null, message: result.message });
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
    warehouseChanged() { if (current() && !locked()) publish({ acknowledged: false }); },
    async confirm() {
      if (!current() || locked() || state.stage !== "review" || !state.acknowledged || block() || !state.pkg) return;
      const ticket = epoch, pkg = state.pkg, warehouses = deps.warehouses();
      const warehouseId = warehouses.selectedWarehouseId ?? warehouses.warehouseIds[0];
      attempts.add(pkg.id); // Set BEFORE the request: no double-click or unknown-result resend.
      publish({ stage: "submitting", acknowledged: false, message: "已明確確認，正在送出既有入庫請求。" });
      try {
        const result = await deps.receive({ packageId: pkg.id, warehouseId });
        if (!current(ticket)) return;
        if (result.success !== true) { publish({ stage: "unknown", message: "入庫結果未確認；不可重送，請核對最新包裹狀態。" }); return; }
        publish({ stage: "done", message: result.message });
        deps.completed();
      } catch { if (current(ticket)) publish({ stage: "unknown", message: "請求失敗或結果未知；不可重送，請核對最新包裹狀態及權限。" }); }
    },
    reset() { if (current() && !locked()) { ++epoch; publish(initial()); } },
    activate() { alive = true; },
    dispose() { alive = false; ++epoch; },
  };
}

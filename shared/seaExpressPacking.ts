import { resolveSeaExpressRules, type SeaExpressRules } from "./seaExpress";

export const SEA_PACKING_NOTICE = "海快待打包核對：来源箱不是最後外箱；倉庫覆核最後外箱長寬高及含包材整包總實重後才可付款或開票。";
export interface PackingSource { packageId: number; sourceBoxNumber: number; category: string; weight: number | null; productName: string; trackingNumber: string }
export interface PackingDraft { id: string; length: string; width: string; height: string; weight: string; sourceKeys: string[] }
export interface ConfirmPackingInput { shipmentId: number; expectedRevision: number; warehouseId?: number; note: string; packedUnits: Array<{ id: string; packingUnit: "final_packed_unit"; measurementStatus: "measured"; length: number; width: number; height: number; weight: number; sources: Array<{ packageId: number; sourceBoxNumber: number }> }> }
export interface PackingLine { id: string; length: number; width: number; height: number; weight: number; volumetricWeight: number; chargeableWeight: number; ratePerKg: number; freight: number; deliveryFee: number; volumeCai: number; rulesApplied: SeaExpressRules; transferBoardNotice: string | null }
export interface PackingSnapshot { pending: boolean; notice: string; finalTotal: number | null; sources: PackingSource[]; lines: PackingLine[] }
const record = (value: unknown): Record<string, unknown> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
export const packingSourceKey = (source: Pick<PackingSource, "packageId" | "sourceBoxNumber">) => `${source.packageId}:${source.sourceBoxNumber}`;
/** Explicit persisted V398 marker only. No category guessing and no repricing. */
export function readPackingSnapshot(value: unknown): PackingSnapshot | null {
  const row = record(value);
  if (row.mode !== "sea_express" || row.settlementVersion !== 398) return null;
  const pending = row.measurementStatus !== "measured" || row.requiresFinalPackingMeasurement !== false || !finite(row.finalTotal);
  const context = record(row.seaSettlementContext);
  const sources = (Array.isArray(context.sources) ? context.sources : []).flatMap(value => {
    const source = record(value);
    if (!Number.isSafeInteger(source.packageId) || Number(source.packageId) < 1 || !Number.isSafeInteger(source.sourceBoxNumber) || Number(source.sourceBoxNumber) < 1 || typeof source.category !== "string") return [];
    return [{ packageId: Number(source.packageId), sourceBoxNumber: Number(source.sourceBoxNumber), category: source.category, weight: finite(source.weight) ? source.weight : null, productName: typeof source.productName === "string" ? source.productName : "", trackingNumber: typeof source.trackingNumber === "string" ? source.trackingNumber : "" }];
  });
  const lines = (pending || !Array.isArray(row.packages) ? [] : row.packages).flatMap(value => {
    const line = record(value);
    if (line.packingUnit !== "final_packed_unit" || line.measurementStatus !== "measured" || ![line.length, line.width, line.height, line.weight, line.volumetricWeight, line.chargeableWeight, line.ratePerKg, line.freight, line.deliveryFee, line.volumeCai].every(finite)) return [];
    try {
      const rulesApplied = resolveSeaExpressRules(record(line.rulesApplied));
      return [{ id: String(line.id ?? "終包"), length: Number(line.length), width: Number(line.width), height: Number(line.height), weight: Number(line.weight), volumetricWeight: Number(line.volumetricWeight), chargeableWeight: Number(line.chargeableWeight), ratePerKg: Number(line.ratePerKg), freight: Number(line.freight), deliveryFee: Number(line.deliveryFee), volumeCai: Number(line.volumeCai), rulesApplied, transferBoardNotice: typeof line.transferBoardNotice === "string" ? line.transferBoardNotice : null }];
    } catch { return []; }
  });
  return { pending, notice: typeof row.packingNotice === "string" ? row.packingNotice : SEA_PACKING_NOTICE, finalTotal: pending ? null : Number(row.finalTotal), sources, lines };
}
export const emptyPackingDraft = (id: string): PackingDraft => ({ id, length: "", width: "", height: "", weight: "", sourceKeys: [] });
export function buildConfirmPackingInput(shipmentId: number, expectedRevision: number, warehouseId: number | null | undefined, sources: readonly PackingSource[], drafts: readonly PackingDraft[], note: string): ConfirmPackingInput {
  if (!Number.isSafeInteger(shipmentId) || shipmentId < 1 || !Number.isSafeInteger(expectedRevision) || expectedRevision < 1 || !Number.isSafeInteger(warehouseId) || Number(warehouseId) < 1) throw new Error("缺少原倉庫或最新版本，請重新載入。");
  if (!sources.length || !drafts.length || !note.trim() || note.trim().length > 500) throw new Error("請完整核對來源並填寫覆核備註。");
  const byKey = new Map(sources.map(source => [packingSourceKey(source), source]));
  const used = new Set<string>(); const ids = new Set<string>();
  const packedUnits = drafts.map(draft => {
    const id = draft.id.trim();
    if (!id || id.length > 64 || ids.has(id)) throw new Error("終包識別不可空白或重複。");
    ids.add(id);
    const measurement = Object.fromEntries((["length", "width", "height", "weight"] as const).map(key => {
      const value = draft[key].trim() === "" ? NaN : Number(draft[key]);
      if (!Number.isFinite(value) || value <= 0) throw new Error("請填實測最後外箱及含包材整包總實重；不可使用來源外箱代填。");
      return [key, value];
    }));
    const allocated = draft.sourceKeys.map(key => { const source = byKey.get(key); if (!source || used.has(key)) throw new Error("來源箱须恰好分配一次，不可跨單或重複。"); used.add(key); return source; });
    if (!allocated.length || allocated.some(source => source.category !== allocated[0].category)) throw new Error("每個終包需同一海快類別來源，不可混類。");
    if (measurement.weight < allocated.reduce((sum, source) => sum + (source.weight ?? 0), 0)) throw new Error("含包材整包總實重不可低於來源總實重。");
    return { id, packingUnit: "final_packed_unit" as const, measurementStatus: "measured" as const, length: measurement.length, width: measurement.width, height: measurement.height, weight: measurement.weight, sources: allocated.map(({ packageId, sourceBoxNumber }) => ({ packageId, sourceBoxNumber })) };
  });
  if (used.size !== byKey.size) throw new Error("終包分組不可遺漏來源箱。");
  return { shipmentId, expectedRevision, warehouseId: Number(warehouseId), note: note.trim(), packedUnits };
}
export function seaPackingReplayFields(value: unknown) {
  const snapshot = readPackingSnapshot(value);
  return snapshot ? { mode: "sea_express" as const, measurementStatus: snapshot.pending ? "packing_required" as const : "measured" as const, requiresFinalPackingMeasurement: snapshot.pending, packingNotice: snapshot.notice, breakdown: value } : {};
}
export function packingLineText(line: PackingLine): string[] {
  const r = line.rulesApplied;
  return [`最後外箱 ${line.length}×${line.width}×${line.height} cm；含包材整包總實重 ${line.weight} kg`, `max(${line.length}×${line.width}×${line.height}÷${r.volumeDivisor}, ${line.weight}) × NT$ ${line.ratePerKg}/kg；計費重 ${line.chargeableWeight} kg（${line.weight >= line.volumetricWeight ? "採整包實重" : "採材積重"}）`, `整包實重 < ${r.minWeightForFreeDelivery} kg 加 NT$ ${r.underweightDeliveryFee} 一次，等於門檻不加；本終包派送費 NT$ ${line.deliveryFee}（不是來源商品逐件）`, `整包總實重 ≤ ${r.maxPackedWeight} kg；超過須拆包／客服`, `最後外箱 ${line.volumeCai} 材；超過 ${r.transferBoardThresholdCai} 材，新竹貨運如收轉板費實報實銷（非固定費、非必收）`, `運費 NT$ ${line.freight}`];
}

export function packingSnapshotHtml(breakdown: unknown, shipmentNo: string): string | null {
  const snapshot = readPackingSnapshot(breakdown); if (!snapshot) return null;
  const escape = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  return `<!doctype html><html><meta charset="utf-8"><title>${escape(shipmentNo)} 海快費用明細</title><style>body{font-family:sans-serif;padding:24px}section{border-top:1px solid #ccc;padding:12px 0}</style><body><h1>海快費用明細 ${escape(shipmentNo)}</h1>${snapshot.pending ? `<p>海快待打包核對（尚無報價）</p><p>${escape(snapshot.notice)}</p>` : `<p>正式核對金額 NT$ ${snapshot.finalTotal?.toLocaleString()}</p>${snapshot.lines.map((line, index) => `<section><h2>最後出貨包 ${index + 1}</h2>${packingLineText(line).map(text => `<p>${escape(text)}</p>`).join("")}</section>`).join("")}`}<p>來源商品／入庫分箱不是最後出貨包，不逐來源商品加派送費；依歷史快照顯示，不依新設定回算。</p></body></html>`;
}

import { UiText } from "@/components/UiText";
import React from "react";
import type { PublicWarehouse, WarehouseDTO, WarehouseInputs } from "@shared/warehouse";
import { warehouseInputs } from "@shared/warehouse";

export type WarehouseBinding = { warehouseId: number | null | undefined };
export const isReceiveStatus = (status?: string) => status === "RECEIVED" || status === "ARRIVED";

/** Only a sole active warehouse may be inferred; never pick a multi-warehouse default. */
export function operationWarehouseId(rows: readonly PublicWarehouse[], selected: number | null): number | null {
  if (selected !== null) return rows.some(row => row.id === selected) ? selected : null;
  return rows.length === 1 ? rows[0].id : null;
}

/** Existing legacy records remain null in single-warehouse compatibility mode. */
export function warehouseOperationFields(rows: readonly PublicWarehouse[], selected: number | null, bindings?: readonly WarehouseBinding[], ready = true): { warehouseId?: number } {
  if (!ready) throw new Error("倉庫資訊尚未確認，請重新讀取後再操作");
  if (!rows.length) throw new Error("目前沒有可用的實際作業倉庫");
  const id = operationWarehouseId(rows, selected);
  if (selected !== null && id === null) throw new Error("所選倉庫已停用或不存在，請重新選擇");
  if (bindings) {
    if (!bindings.length || bindings.some(pkg => pkg.warehouseId === undefined)) throw new Error("包裹倉庫資料尚未確認，請重新讀取");
    const legacy = bindings.some(pkg => pkg.warehouseId === null);
    if (legacy) {
      if (rows.length > 1 || bindings.some(pkg => pkg.warehouseId !== null)) throw new Error("包裹尚未確認倉庫，請由管理員先確認並指派倉庫；批次入庫僅能選取同倉包裹");
      return {}; // Do not send an explicit warehouseId for legacy compatibility.
    }
    if (id === null) throw new Error("多倉作業必須先選擇實際作業倉庫");
    if (bindings.some(pkg => pkg.warehouseId !== id)) throw new Error("包裹所屬倉庫與實際作業倉庫不同，請選取同倉包裹");
  }
  if (id === null) throw new Error("多倉作業必須先選擇實際作業倉庫");
  return { warehouseId: id };
}

export function warehouseOperationPayload<T extends object>(payload: T, rows: readonly PublicWarehouse[], selected: number | null, bindings?: readonly WarehouseBinding[], ready = true): T & { warehouseId?: number } {
  return { ...payload, ...warehouseOperationFields(rows, selected, bindings, ready) };
}

export function legacyAssignmentPayload(packageId: string, target: WarehouseDTO | undefined, reason: string): WarehouseInputs["assignLegacyPackage"] {
  if (!/^\d+$/.test(packageId.trim()) || !Number.isSafeInteger(Number(packageId)) || Number(packageId) <= 0) throw new Error("請輸入有效的包裹編號");
  if (!target?.isActive) throw new Error("請選擇已啟用的目標倉庫");
  return warehouseInputs.assignLegacyPackage.parse({ packageId: Number(packageId), warehouseId: target.id, expectedRevision: target.revision, reason: reason.trim() });
}

export function legacyWarehouseAssignmentUrl(packageId: number) {
  return `/admin/warehouses?legacyPackageId=${encodeURIComponent(packageId)}`;
}

export function WarehouseOperationPicker({ warehouses, value, onChange, loading = false, error = false, disabled = false, id = "operation-warehouse", autoSelectSole = true }: {
  warehouses: PublicWarehouse[];
  value: number | null;
  onChange: (id: number | null) => void;
  loading?: boolean;
  error?: boolean;
  disabled?: boolean;
  id?: string;
  autoSelectSole?: boolean;
}) {
  const selected = autoSelectSole ? operationWarehouseId(warehouses, value) : warehouses.find(row => row.id === value)?.id ?? null;
  const row = warehouses.find(row => row.id === selected);
  if (autoSelectSole && !loading && !error && warehouses.length === 1 && row) {
    return <p className="min-w-0 break-words text-sm leading-6 text-muted-foreground" aria-label="目前作業倉庫">作業倉：{row.name}</p>;
  }
  return <div className="min-w-0 space-y-2 rounded-lg border p-3">
    <label htmlFor={id} className="block text-sm font-medium"><UiText id="copy.d73fd10a2dad0ac4aac2" fallback={"實際作業倉庫（入庫必填）"} /></label>
    <select id={id} className="min-h-11 w-full min-w-0 rounded-md border bg-background px-3 text-sm" value={selected ?? ""} disabled={disabled || loading || error || !warehouses.length} onChange={event => onChange(event.target.value ? Number(event.target.value) : null)}>
      <option value="">{loading ? "讀取倉庫中…" : "請選擇實際作業倉庫"}</option>
      {warehouses.map(row => <option key={row.id} value={row.id}>{row.name}（{row.code}）</option>)}
    </select>
    {error && <p role="alert" className="text-sm text-destructive"><UiText id="copy.9ef0009890d3dc3fe94d" fallback={"倉庫資訊讀取失敗，請重新讀取後再操作。"} /></p>}
    {!loading && !error && !warehouses.length && <p role="alert" className="text-sm text-destructive"><UiText id="copy.f9a2a68a286d4a909c2e" fallback={"目前沒有可用的實際作業倉庫。"} /></p>}
    {value !== null && selected === null && <p role="alert" className="text-sm text-destructive"><UiText id="copy.e7ea1d4623e94a3caf49" fallback={"所選倉庫已停用或不存在，請重新選擇。"} /></p>}
    <p className="break-words text-sm leading-6 text-muted-foreground">{row ? `作業地點：${row.name} · ${row.address}` : "多倉不會自動使用預設倉庫，請依包裹實際位置選倉。"}<UiText id="copy.c07f5146a2d7d9ba2267" fallback={"選倉不會變更既有包裹所屬倉庫。"} /></p>
  </div>;
}

export function PackageWarehouseInfo({ pkg, warehouses = [] }: { pkg: WarehouseBinding & { id: number; warehouse?: PublicWarehouse | null }; warehouses?: readonly PublicWarehouse[] }) {
  const row = pkg.warehouse ?? warehouses.find(row => row.id === pkg.warehouseId);
  return <div className="min-w-0 space-y-1 rounded-lg border bg-muted/20 p-3 text-sm">
    <p className="break-words">包裹 #{pkg.id} 所屬倉庫：{pkg.warehouseId === null ? "尚未確認倉庫" : pkg.warehouseId === undefined ? "資料尚未確認" : row ? `${row.name}（${row.code}）` : "倉庫資料暫無法取得，請重新確認"}</p>
    {pkg.warehouseId === null && <><p className="text-sm leading-6 text-muted-foreground"><UiText id="copy.c94d99f3dc0214aa8f2b" fallback={"舊件不會自動綁定新倉；多倉須先由管理員確認實物位置並指派。"} /></p><a className="inline-block min-h-11 py-2 text-primary underline" href={legacyWarehouseAssignmentUrl(pkg.id)}>管理員確認並指派倉庫</a></>}
  </div>;
}

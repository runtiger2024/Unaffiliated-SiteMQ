import { isShippablePackageStatus, type ShippablePackageStatusInput } from "@shared/packageStatus";

// Client selection mirrors the shared policy. SQL filtering and ownership stay on the server.
export type PackageQuickFilter = "pending_receipt" | "received" | "pending_info" | "ready_to_ship";
export const PACKAGE_QUICK_FILTERS = [
  { value: undefined, label: "全部包裹", description: "查看所有包裹紀錄" },
  { value: "pending_receipt", label: "待入庫", description: "已預報、尚未實收的包裹" },
  { value: "received", label: "已入庫", description: "已實收、資訊完整且尚未綁定集運單；不等同可集運" },
  { value: "pending_info", label: "待補件", description: "尚未集運、可由您補充資訊的包裹（不含商城採購）" },
  { value: "ready_to_ship", label: "可集運", description: "已入庫或已退回，且尚未綁定集運單的包裹" },
] as const;

export function applyPackageQuickFilter<T extends { page: number; status?: string; quickFilter?: PackageQuickFilter }>(input: T, quickFilter: PackageQuickFilter | undefined) {
  return { ...input, page: 1, status: undefined, quickFilter };
}

type PackageShippingCandidate = Omit<ShippablePackageStatusInput, "status"> & { status?: string };
export function isPackageReadyToShip(pkg: PackageShippingCandidate | null | undefined): boolean {
  return !!pkg && typeof pkg.status === "string" && isShippablePackageStatus({ ...pkg, status: pkg.status });
}

export function visiblePackageSelection(selected: ReadonlySet<number>, visibleIds: readonly number[]) {
  const count = visibleIds.filter(id => selected.has(id)).length;
  return { count, checked: visibleIds.length > 0 && count === visibleIds.length ? true : count > 0 ? "indeterminate" as const : false };
}

export function toggleVisiblePackageSelection(selected: ReadonlySet<number>, visibleIds: readonly number[]) {
  const next = new Set(selected);
  const remove = visibleIds.length > 0 && visibleIds.every(id => selected.has(id));
  for (const id of visibleIds) { if (remove) next.delete(id); else next.add(id); }
  return next;
}

export type PackageShipmentSelectionSnapshot = Readonly<{ id: number; warehouseId: number | null }>;

// Capture only at selection time, never from later list/detail responses.
export function snapshotPackageShipmentSelection(pkg: { id: number; warehouseId?: number | null }): PackageShipmentSelectionSnapshot {
  return { id: pkg.id, warehouseId: pkg.warehouseId ?? null };
}

// Missing/offscreen rows are not evidence of ineligibility. Use fresh getById results.
export function invalidShipmentSelection(ids: readonly number[], rows: readonly (PackageShippingCandidate & { id: number; warehouseId?: number | null } | null | undefined)[], snapshots?: readonly PackageShipmentSelectionSnapshot[]) {
  return ids.filter((id, index) => rows[index]?.id !== id || !isPackageReadyToShip(rows[index]) ||
    (snapshots !== undefined && (snapshots[index]?.id !== id || snapshots[index].warehouseId !== (rows[index]?.warehouseId ?? null))));
}

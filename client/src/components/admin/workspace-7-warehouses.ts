import type { WarehouseDTO, WarehouseSaveInput } from "@shared/warehouse";

export type WarehouseWork = "warehouses" | "exceptions" | "legacy";
export const warehouseWorkEntries = [
  { id: "warehouses", label: "倉庫資料" },
  { id: "exceptions", label: "異常包裹" },
  { id: "legacy", label: "舊包裹指派" },
] as const;

export function initialWarehouseWork(search: string): WarehouseWork {
  return new URLSearchParams(search).has("legacyPackageId") ? "legacy" : "warehouses";
}

export function filterWarehouseRecords(rows: readonly WarehouseDTO[], search: string): WarehouseDTO[] {
  const needle = search.trim().toLocaleLowerCase();
  return rows.filter(row => !needle || [row.code, row.name, row.recipient, row.phone, row.postalCode, row.address].some(value => value.toLocaleLowerCase().includes(needle)));
}

export function warehouseDraftChanged(draft: WarehouseSaveInput | null, original: WarehouseSaveInput | null): boolean {
  if (!draft || !original) return false;
  return (["code", "name", "recipient", "phone", "postalCode", "address", "isActive", "iconUrl"] as const).some(key => draft[key] !== original[key]);
}

export function legacyAssignmentHasDraft(packageId: string, initialPackageId: string, targetId: number | null, reason: string, confirmed: boolean, reviewing: boolean): boolean {
  return packageId !== initialPackageId || targetId !== null || reason.length > 0 || confirmed || reviewing;
}

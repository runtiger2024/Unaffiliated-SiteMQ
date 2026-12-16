import { createContext, useContext, useEffect, type ReactNode } from "react";
import { shipmentEditForm, type ShipmentEditForm, type ShipmentEditSnapshot } from "@shared/shipmentStatusEdit";

export type ShipmentWorkspaceState = { dirty: boolean; blocked: boolean };
const ShipmentWorkspaceContext = createContext<((source: string, state: ShipmentWorkspaceState) => void) | null>(null);
export function ShipmentWorkspaceSafety({ onChange, children }: { onChange: (source: string, state: ShipmentWorkspaceState) => void; children: ReactNode }) {
  return <ShipmentWorkspaceContext.Provider value={onChange}>{children}</ShipmentWorkspaceContext.Provider>;
}
export function useShipmentWorkspaceState(source: string, dirty: boolean, blocked: boolean) {
  const report = useContext(ShipmentWorkspaceContext);
  useEffect(() => () => { report?.(source, { dirty: false, blocked: false }); }, [report, source]);
  useEffect(() => { report?.(source, { dirty, blocked }); }, [report, source, dirty, blocked]);
}
export function shipmentDraftDirty(row: ShipmentEditSnapshot | null, draft: ShipmentEditForm, mode?: "logistics" | "price") {
  if (!row) return false;
  const original = shipmentEditForm(row);
  const keys: (keyof ShipmentEditForm)[] = mode === "price" ? ["totalCost", "feeAdjustNote"] : mode === "logistics" ? ["status", "adminNote", "totalWeight", "totalCbm", "trackingNumberTW", "loadingDate", "containerDate"] : Object.keys(original) as (keyof ShipmentEditForm)[];
  return keys.some(key => draft[key] !== original[key]);
}
export function retainShipmentIds(current: readonly number[], next: readonly number[]): number[] {
  return Array.from(new Set([...current, ...next])).filter(id => Number.isSafeInteger(id) && id > 0);
}

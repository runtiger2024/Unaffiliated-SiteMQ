import { CheckCircle2 } from "lucide-react";

export type IntakeFeedbackState = { phase: "submitting" | "checking" | "confirmed" | "unknown" | "rejected"; message: string };
export type IntakeAck = { success: boolean; packageId?: number; warehouseId?: number | null; shelfLocation?: string | null; committedAt?: string; message: string };
export type IntakeSnapshot = { id: number; warehouseId: number | null; status: string; shelfLocation: string | null; updatedAt: Date | string; shipmentId: number | null; sourceConfirmed: boolean };
/** ACK alone is not proof. This comparison is used only after a fresh scoped server read. */
export function confirmsIntake(ack: IntakeAck, snapshot: IntakeSnapshot | null, expected: { packageId: number; warehouseId: number; shelfLocation?: string }): snapshot is IntakeSnapshot {
  if (!snapshot || ack.success !== true || ack.packageId !== expected.packageId || ack.warehouseId !== expected.warehouseId || !ack.committedAt) return false;
  const committedAt = Date.parse(ack.committedAt), updatedAt = new Date(snapshot.updatedAt).getTime();
  return Number.isFinite(committedAt) && Number.isFinite(updatedAt) && updatedAt >= committedAt && snapshot.sourceConfirmed === true && snapshot.id === expected.packageId && snapshot.warehouseId === expected.warehouseId && ["RECEIVED", "ARRIVED"].includes(snapshot.status) && snapshot.shipmentId === null && snapshot.shelfLocation === (ack.shelfLocation ?? null) && (expected.shelfLocation === undefined || snapshot.shelfLocation === expected.shelfLocation);
}
export function intakeSavedMessage(shelf: string | null, supplied: boolean): string {
  return shelf ? supplied ? `已入庫，貨架位置 ${shelf} 已保存` : `已入庫，貨架位置 ${shelf} 保留原有位置（本次未填）` : "已入庫，貨架位置未填（本次省略，未改寫原位置）";
}
export function IntakeFeedback({ state }: { state: IntakeFeedbackState | null }) {
  if (!state) return null;
  return <div role="status" aria-live="polite" aria-atomic="true" data-intake-phase={state.phase} className={`warehouse-intake-feedback${state.phase === "confirmed" ? " warehouse-intake-confirmed" : ""}`}>
    {state.phase === "confirmed" && <CheckCircle2 aria-hidden="true" className="warehouse-intake-success-icon" />}
    <span>{state.message}</span>
  </div>;
}

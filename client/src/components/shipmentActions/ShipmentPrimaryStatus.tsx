import { hasPrimaryCancellation, shipmentPrimaryStatus, type ShipmentCancellationDisplay } from "@shared/shipmentCancellationDisplay";
type Row = { status: string; cancellation?: ShipmentCancellationDisplay | null };
export function ShipmentPrimaryStatus({ row, fallback, className = "" }: { row: Row; fallback: string; className?: string }) {
  const cancellation = hasPrimaryCancellation(row);
  return <span className={`inline-block max-w-full whitespace-normal [overflow-wrap:anywhere] ${cancellation ? "bg-amber-50 text-amber-950 font-semibold" : ""} ${className}`} aria-label="集運單主要狀態">{shipmentPrimaryStatus(row, fallback)}</span>;
}
export function ShipmentCancellationSummary({ row }: { row: Row }) {
  if (!hasPrimaryCancellation(row)) return null;
  return <p className="text-sm whitespace-normal [overflow-wrap:anywhere]">{row.cancellation?.refundLabel ?? "退款另行核對原付款與退款紀錄；取消不代表已退款"}</p>;
}

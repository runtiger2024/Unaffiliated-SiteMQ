import { useState } from "react";
import { Warehouse } from "lucide-react";
import type { WarehouseIdentity } from "@shared/warehouse";

/** Identity only; unknown history never borrows the current default warehouse. */
export function WarehouseMark({ warehouse, className = "" }: { warehouse?: WarehouseIdentity | null; className?: string }) {
  const [failed, setFailed] = useState<string | null>(null);
  const url = warehouse?.iconUrl;
  return <span className={`inline-flex min-w-0 items-center gap-1.5 align-middle ${className}`} data-warehouse-id={warehouse?.id ?? "unknown"}>
    <span aria-hidden="true" className="inline-flex h-5 w-5 shrink-0 items-center justify-center overflow-hidden rounded-md bg-primary/5 text-primary">
      {url && failed !== url ? <img src={url} alt="" className="h-full w-full object-contain" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(url)} /> : <Warehouse className="h-3.5 w-3.5" />}
    </span>
    <span className="min-w-0 break-words">{warehouse?.name || "倉庫未確認"}</span>
  </span>;
}

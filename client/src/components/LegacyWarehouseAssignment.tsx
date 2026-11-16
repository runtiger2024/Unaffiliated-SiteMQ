import React, { useState } from "react";
import { trpc } from "@/lib/trpc";
import type { WarehouseDTO, WarehouseInputs } from "@shared/warehouse";
import { Button } from "@/components/ui/button";
import { legacyAssignmentPayload, WarehouseOperationPicker } from "./WarehouseOperationPicker";
import { toast } from "sonner";

export function LegacyWarehouseAssignment({ warehouses, initialPackageId = "", ready, onRefresh }: { warehouses: WarehouseDTO[]; initialPackageId?: string; ready: boolean; onRefresh: () => Promise<unknown> }) {
  const [packageId, setPackageId] = useState(initialPackageId);
  const [targetId, setTargetId] = useState<number | null>(null);
  const [reason, setReason] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [review, setReview] = useState<WarehouseInputs["assignLegacyPackage"] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const utils = trpc.useUtils();
  const assignment = trpc.warehouses.assignLegacyPackage.useMutation({
    onSuccess: async data => {
      toast.success(`包裹 #${data.packageId} 已確認指派倉庫；請返回入庫頁重新查詢`);
      setReview(null); setConfirmed(false); setPackageId(""); setReason(""); setError(null);
      await Promise.all([utils.admin.packages.list.invalidate(), utils.warehouse.scanLookup.invalidate(), onRefresh()]);
    },
    onError: async failure => {
      setReview(null); setConfirmed(false);
      setError(failure.data?.code === "CONFLICT" ? `資料已更新或包裹已有倉庫，未完成指派。${failure.message} 請重新核對包裹與最新目標倉版本，再次確認；不會自動重試。` : failure.message);
      await onRefresh();
    },
  });
  const active = warehouses.filter(row => row.isActive);
  const target = warehouses.find(row => row.id === targetId);
  return <section id="legacy-assignment" className="min-w-0 space-y-4 rounded-xl border border-amber-200 p-4">
    <h2 className="text-lg font-semibold">管理員確認並指派 legacy 倉庫</h2>
    <p className="text-sm leading-6 text-muted-foreground">僅限尚未確認倉庫（warehouseId = null）、未連結集運或商城履約的包裹。此操作會永久記錄實際倉庫及理由；不會更改會員歸戶、照片或價格。請先核對實物位置，不能依預設倉庫猜測。</p>
    {error && <p role="alert" className="break-words text-sm text-destructive">{error}</p>}
    <form className="space-y-4" onSubmit={event => {
      event.preventDefault();
      if (!ready || !confirmed) { setError("請先讀取最新倉庫資料並勾選實物與 legacy 確認"); return; }
      try { setReview(legacyAssignmentPayload(packageId, target, reason)); setError(null); }
      catch (failure) { setError(failure instanceof Error ? failure.message : "請確認指派資料"); }
    }}>
      <fieldset disabled={assignment.isPending || !!review} className="min-w-0 space-y-3">
        <label className="block space-y-1 text-sm font-medium">packageId（包裹 ID）<input className="block min-h-11 w-full rounded-md border bg-background px-3" inputMode="numeric" required value={packageId} onChange={event => { setPackageId(event.target.value); setConfirmed(false); }} /></label>
        <WarehouseOperationPicker id="legacy-target-warehouse" warehouses={active} value={targetId} onChange={id => { setTargetId(id); setConfirmed(false); }} error={!ready} autoSelectSole={false} />
        <p className="text-xs text-muted-foreground">目標倉版本（currentRevision）：{target?.isActive ? target.revision : "請明確選擇目標倉"}；送出 expectedRevision，資料更新時停止操作。</p>
        <label className="block space-y-1 text-sm font-medium">指派理由（必填）<textarea className="block min-h-24 w-full rounded-md border bg-background p-3" required maxLength={1000} value={reason} placeholder="例如：已核對包裹 ID 與實物，確認位於此倉庫的待入庫區" onChange={event => { setReason(event.target.value); setConfirmed(false); }} /></label>
        <label className="flex min-h-11 items-start gap-2 text-sm leading-6"><input type="checkbox" className="mt-1.5 h-4 w-4 shrink-0" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} />我已核對此包裹是 legacy null，並確認實物位於指定的啟用倉库</label>
      </fieldset>
      {!review && <Button type="submit" className="min-h-11" disabled={!ready || !target?.isActive || !confirmed || assignment.isPending}>檢視指派確認</Button>}
    </form>
    {review && <div className="space-y-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
      <h3 className="font-semibold">最後確認 legacy 指派</h3>
      <p className="break-words">包裹 #{review.packageId} → {warehouses.find(row => row.id === review.warehouseId)?.name}（倉庫 ID {review.warehouseId}）；expectedRevision {review.expectedRevision}</p>
      <p className="whitespace-pre-wrap break-words">理由：{review.reason}</p>
      <div className="flex flex-wrap gap-2"><Button className="min-h-11" disabled={assignment.isPending || !ready} onClick={() => assignment.mutate(review)}>{assignment.isPending ? "指派中…" : "確認指派 legacy 倉庫"}</Button><Button variant="outline" className="min-h-11" disabled={assignment.isPending} onClick={() => { setReview(null); setConfirmed(false); }}>返回重新核對</Button></div>
    </div>}
  </section>;
}

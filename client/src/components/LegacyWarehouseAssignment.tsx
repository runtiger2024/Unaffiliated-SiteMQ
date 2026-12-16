import { UiText } from "@/components/UiText";
import { warehouseUiMessage } from "@/lib/warehouseUi";
import React, { useEffect, useState } from "react";
import { trpc } from "@/lib/trpc";
import type { WarehouseDTO, WarehouseInputs } from "@shared/warehouse";
import { Button } from "@/components/ui/button";
import { AdminActionBar, AdminRuleHelp } from "@/components/admin/AdminWorkspaces";
import { legacyAssignmentHasDraft } from "@/components/admin/workspace-7-warehouses";
import { useWACurrent } from "@/pages/admin/v402WA/core";
import { legacyAssignmentPayload, WarehouseOperationPicker } from "./WarehouseOperationPicker";
import { toast } from "sonner";

export function LegacyWarehouseAssignment({ warehouses, initialPackageId = "", ready, onRefresh, onLeaveStateChange }: {
  warehouses: WarehouseDTO[];
  initialPackageId?: string;
  ready: boolean;
  onRefresh: () => Promise<unknown>;
  onLeaveStateChange?: (state: { dirty: boolean; blocked: boolean }) => void;
}) {
  const waCurrent = useWACurrent();
  const [packageId, setPackageId] = useState(initialPackageId);
  const [targetId, setTargetId] = useState<number | null>(null);
  const [reason, setReason] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [review, setReview] = useState<WarehouseInputs["assignLegacyPackage"] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const utils = trpc.useUtils();
  const assignment = trpc.warehouses.assignLegacyPackage.useMutation({
    onSuccess: async data => {
      if (!waCurrent()) return;
      const message = `包裹 #${data.packageId} 已確認指派倉庫；請返回入庫頁重新查詢`;
      toast.success(message); setResult(message);
      setReview(null); setConfirmed(false); setPackageId(""); setReason(""); setError(null);
      await Promise.all([utils.admin.packages.list.invalidate(), utils.warehouse.scanLookup.invalidate(), onRefresh()]);
    },
    onError: async failure => {
      if (!waCurrent()) return;
      setReview(null); setConfirmed(false);
      setError(failure.data?.code === "CONFLICT" ? `資料已更新或包裹已有倉庫，未完成指派。${warehouseUiMessage(failure)} 請重新核對包裹與最新目標倉版本，再次確認；不會自動重試。` : warehouseUiMessage(failure));
      await onRefresh();
    },
  });
  const dirty = !result && legacyAssignmentHasDraft(packageId, initialPackageId, targetId, reason, confirmed, !!review);
  useEffect(() => { onLeaveStateChange?.({ dirty, blocked: assignment.isPending }); }, [dirty, assignment.isPending, onLeaveStateChange]);
  const active = warehouses.filter(row => row.isActive);
  const target = warehouses.find(row => row.id === targetId);
  return <section id="legacy-assignment" className="min-w-0 space-y-4 rounded-xl border border-amber-200 p-4">
    <h2 className="text-lg font-semibold">確認舊包裹所屬倉庫</h2>
    <p className="text-sm leading-6 text-muted-foreground">一次核對一件包裹，請先確認包裹編號與實物位置，再選擇目標倉庫。</p>
    <AdminRuleHelp title="舊包裹指派限制">
      <p><UiText id="copy.3429fa0acaefe96a71e7" fallback={"僅限尚未確認倉庫、未連結集運或商城履約的包裹。此操作會永久記錄實際倉庫及理由；不會更改會員歸戶、照片或價格。請先核對實物位置，不能依預設倉庫猜測。"} /></p>
    </AdminRuleHelp>
    {result && <p role="status" aria-live="polite" className="break-words rounded-lg border p-3 text-sm">{result}</p>}
    {error && <p role="alert" className="break-words text-sm text-destructive">{error}</p>}
    {!ready && <p role="alert" className="text-sm text-destructive">最新倉庫資料尚未確認，請先重新讀取，不能指派。</p>}
    <form className="space-y-4" onSubmit={event => {
      event.preventDefault();
      if (!waCurrent() || assignment.isPending || review) return;
      if (!ready || !confirmed) { setError("請先讀取最新倉庫資料並勾選已核對實物"); return; }
      try { setReview(legacyAssignmentPayload(packageId, target, reason)); setError(null); setResult(null); }
      catch (failure) { setError(failure instanceof Error ? failure.message : "請確認指派資料"); }
    }}>
      <fieldset disabled={assignment.isPending || !!review} className="min-w-0 space-y-3">
        <label className="block space-y-1 text-sm font-medium">包裹編號<input className="block min-h-11 w-full rounded-md border bg-background px-3" inputMode="numeric" required value={packageId} onChange={event => { setPackageId(event.target.value); setConfirmed(false); setResult(null); }} /></label>
        <WarehouseOperationPicker id="legacy-target-warehouse" warehouses={active} value={targetId} onChange={id => { setTargetId(id); setConfirmed(false); setResult(null); }} error={!ready} autoSelectSole={false} />
        <p className="text-xs text-muted-foreground"><UiText id="copy.1ed919539e2ce60dfbd9" fallback={"請明確選擇目標倉庫；資料若已更新，系統會停止操作，不會自動重試。"} /></p>
        <label className="block space-y-1 text-sm font-medium">指派理由（必填）<textarea className="block min-h-24 w-full rounded-md border bg-background p-3" required maxLength={1000} value={reason} placeholder="例如：已核對包裹編號 與實物，確認位於此倉庫的待入庫區" onChange={event => { setReason(event.target.value); setConfirmed(false); setResult(null); }} /></label>
        <label className="flex min-h-11 items-start gap-2 text-sm leading-6"><input type="checkbox" className="mt-1.5 h-4 w-4 shrink-0" checked={confirmed} onChange={event => { setConfirmed(event.target.checked); setResult(null); }} /><UiText id="copy.bfe6e9577aafd91a7cc6" fallback={"我已核對此包裹尚未登記所屬倉庫，並確認實物位於指定的啟用倉庫"} /></label>
      </fieldset>
      {!review && <AdminActionBar status={error ? <span role="alert" className="text-destructive">{error}</span> : "先檢視單筆指派內容，再次確認後才會儲存。"}><Button type="submit" className="min-h-11" disabled={!ready || !target?.isActive || !confirmed || assignment.isPending}>檢視指派確認</Button></AdminActionBar>}
    </form>
    {review && <div className="space-y-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
      <h3 className="font-semibold">最後確認舊包裹倉庫</h3>
      <p className="break-words">包裹 #{review.packageId} → {warehouses.find(row => row.id === review.warehouseId)?.name}</p>
      <p className="whitespace-pre-wrap break-words">理由：{review.reason}</p>
      <AdminActionBar status={assignment.isPending ? "單筆指派中，請等待完成，勿重複送出。" : "僅指派上述包裹，不會批次歸倉或變更會員、照片及價格。"}>
        <Button type="button" className="min-h-11" disabled={assignment.isPending || !ready} onClick={() => { if (waCurrent()) assignment.mutate(review); }}>{assignment.isPending ? "指派中…" : "確認舊包裹倉庫"}</Button>
        <Button type="button" variant="outline" className="min-h-11" disabled={assignment.isPending} onClick={() => { setReview(null); setConfirmed(false); }}>返回重新核對</Button>
      </AdminActionBar>
    </div>}
  </section>;
}

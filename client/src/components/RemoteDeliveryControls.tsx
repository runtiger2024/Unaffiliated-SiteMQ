import { REMOTE_DELIVERY_DISCLAIMER, type RemoteDeliveryOption } from "@shared/remoteDeliveryConfig";
import { customerDeliveryConfirmation, customerDeliveryLabel } from "@shared/remoteDeliveryCustomerCopy";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { DeliveryDecision } from "@/lib/remoteDeliveryUi";

export function RemoteDeliveryNotice() {
  return <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm leading-6 text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">{REMOTE_DELIVERY_DISCLAIMER}</p>;
}

export function RemoteDeliveryControls({ id, options, manualId, onManualChange, onRestoreAuto, decision, loading = false }: {
  id: string;
  options: RemoteDeliveryOption[];
  manualId: string | null;
  onManualChange: (id: string) => void;
  onRestoreAuto?: () => void;
  decision: DeliveryDecision;
  loading?: boolean;
}) {
  return (
    <div className="space-y-3">
      <Label htmlFor={id} className="block text-base font-semibold">手動選擇派送地區</Label>
      <Select value={options.some(option => option.id === manualId) ? manualId! : ""} onValueChange={onManualChange} disabled={loading || options.length === 0}>
        <SelectTrigger id={id} aria-describedby={`${id}-status`} className="min-h-11 text-base"><SelectValue placeholder={loading ? "地區設定載入中…" : options.length ? "請選擇地區（含自行確認的一般地區）" : "地區設定無法載入"} /></SelectTrigger>
        <SelectContent>
          {options.map(option => <SelectItem key={option.id} value={option.id} className="text-base">{customerDeliveryLabel(option.areaName)}（NT${option.fee.toLocaleString()}/方起{option.requiresConfirmation ? "，需客服確認" : ""}）</SelectItem>)}
        </SelectContent>
      </Select>
      {onRestoreAuto && <Button type="button" variant="outline" className="min-h-11 text-base" onClick={onRestoreAuto} disabled={manualId === null}>恢復自動判別</Button>}
      <p id={`${id}-status`} role="status" aria-live="polite" className="text-sm leading-6">
        {decision.status === "ready"
          ? `${decision.source === "manual" ? "採用手動選擇" : "採用自動判別"}：${customerDeliveryLabel(decision.label)}，參考派送費率 NT$${decision.fee.toLocaleString()}/方起`
          : loading ? "地區設定載入中，尚未確認派送費。" : customerDeliveryLabel(decision.label, customerDeliveryConfirmation())}
        {manualId !== null && onRestoreAuto ? " 手動選擇優先；修改地址後仍保留，可按「恢復自動判別」重新確認。" : ""}
      </p>
      <RemoteDeliveryNotice />
    </div>
  );
}

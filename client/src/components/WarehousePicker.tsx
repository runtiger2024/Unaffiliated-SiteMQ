import { WarehouseMark } from "./WarehouseMark";
import { UiText } from "@/components/UiText";
import React from "react";
import { warehouseAddressForMember, warehouseRecipientForMember } from "@shared/memberWarehouseShare";
import type { PublicWarehouse } from "@shared/warehouse";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { MapPin, Warehouse } from "lucide-react";

export function WarehousePicker({ warehouses, value, onChange, loading = false, error = false, disabled = false, memberNo }: {
  warehouses: PublicWarehouse[];
  value: number | null;
  onChange: (id: number) => void;
  loading?: boolean;
  error?: boolean;
  disabled?: boolean;
  memberNo?: string | null;
}) {
  const selected = warehouses.find(row => row.id === value);
  return <div className="space-y-3">
    <Label htmlFor="prealert-warehouse" className="flex items-center gap-2"><Warehouse className="h-4 w-4" />物流倉庫 <span className="text-destructive">*</span></Label>
    <Select value={value === null ? undefined : String(value)} disabled={disabled || loading || error || warehouses.length === 0} onValueChange={id => onChange(Number(id))}>
      <SelectTrigger id="prealert-warehouse"><SelectValue placeholder={loading ? "讀取倉庫中…" : "請選擇收貨倉庫"} /></SelectTrigger>
      <SelectContent>{warehouses.map(row => <SelectItem key={row.id} value={String(row.id)}><WarehouseMark warehouse={row} /></SelectItem>)}</SelectContent>
    </Select>
    {error && <p role="alert" className="text-sm text-destructive"><UiText id="copy.57f86fa1d3163587ff5e" fallback={"倉庫資訊暫時無法讀取，請稍後重試。"} /></p>}
    {!loading && !error && warehouses.length === 0 && <p className="text-sm text-muted-foreground"><UiText id="copy.0b099e2ef286c2c55206" fallback={"目前沒有可使用的收貨倉庫，請聯絡客服。"} /></p>}
    {selected && <div className="rounded-2xl border border-primary/15 bg-primary/[0.04] p-4 text-sm leading-6">
      <p className="mb-1 flex items-center gap-2 font-semibold text-primary"><WarehouseMark warehouse={selected} /></p>
      <p>收件人：{warehouseRecipientForMember(selected.recipient, memberNo) || "會員編號待確認"}</p>
      <p>電話：{selected.phone}</p>
      <p>地址：{selected.postalCode} {warehouseAddressForMember(selected.address, memberNo) || "會員編號待確認"}</p>
      <p className="mt-2 text-muted-foreground"><UiText id="copy.bcacd4cea25ee6722810" fallback={"請使用所選倉庫的地址寄送，收件人會自動帶入您的會員編號。"} /></p>
    </div>}
  </div>;
}

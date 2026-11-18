import React from "react";
import { warehouseRecipientForMember } from "@shared/memberWarehouseShare";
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
      <SelectContent>{warehouses.map(row => <SelectItem key={row.id} value={String(row.id)}>{row.name}</SelectItem>)}</SelectContent>
    </Select>
    {error && <p role="alert" className="text-sm text-destructive">倉庫資訊暫時無法讀取，請稍後重試。</p>}
    {!loading && !error && warehouses.length === 0 && <p className="text-sm text-muted-foreground">目前沒有可使用的收貨倉庫，請聯絡客服。</p>}
    {selected && <div className="rounded-2xl border border-primary/15 bg-primary/[0.04] p-4 text-sm leading-6">
      <p className="mb-1 flex items-center gap-2 font-semibold text-primary"><MapPin className="h-4 w-4" />{selected.name}</p>
      <p>收件人：{warehouseRecipientForMember(selected.recipient, memberNo) || selected.recipient}</p>
      <p>電話：{selected.phone}</p>
      <p>地址：{selected.postalCode} {selected.address}</p>
      <p className="mt-2 text-muted-foreground">請使用所選倉庫的地址寄送，並在收件人註明您的會員編號。</p>
    </div>}
  </div>;
}

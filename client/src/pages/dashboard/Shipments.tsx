import UserDashboardLayout from "@/components/UserDashboardLayout";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter, DialogClose } from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Truck, Plus, Loader2, Eye, XCircle, Package } from "lucide-react";
import { useState, useMemo } from "react";
import { toast } from "sonner";

const STATUS_MAP: Record<string, { label: string; color: string }> = {
  AWAITING_REVIEW: { label: "待審核", color: "bg-yellow-100 text-yellow-700" },
  PENDING: { label: "待處理", color: "bg-blue-100 text-blue-700" },
  PROCESSING: { label: "處理中", color: "bg-indigo-100 text-indigo-700" },
  AWAITING_PAYMENT: { label: "待付款", color: "bg-orange-100 text-orange-700" },
  PAYMENT_CONFIRMED: { label: "已付款", color: "bg-teal-100 text-teal-700" },
  SHIPPED: { label: "已出貨", color: "bg-purple-100 text-purple-700" },
  DELIVERED: { label: "已送達", color: "bg-green-100 text-green-700" },
  CANCELLED: { label: "已取消", color: "bg-gray-100 text-gray-700" },
};

export default function Shipments() {
  return (
    <UserDashboardLayout>
      <ShipmentsContent />
    </UserDashboardLayout>
  );
}

function ShipmentsContent() {
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState<string | undefined>();
  const [showCreate, setShowCreate] = useState(false);
  const [viewId, setViewId] = useState<number | null>(null);
  const [selectedPkgIds, setSelectedPkgIds] = useState<number[]>([]);

  const utils = trpc.useUtils();
  const { data, isLoading } = trpc.shipments.list.useQuery({ page, limit: 20, status: statusFilter });
  const { data: availablePackages } = trpc.packages.list.useQuery({ page: 1, limit: 100, status: "ARRIVED" });
  const { data: recipients } = trpc.recipients.list.useQuery();
  const { data: detail, isLoading: detailLoading } = trpc.shipments.getById.useQuery(
    { id: viewId! },
    { enabled: viewId !== null }
  );

  const createMutation = trpc.shipments.create.useMutation({
    onSuccess: () => { toast.success("集運單已建立"); setShowCreate(false); setSelectedPkgIds([]); utils.shipments.list.invalidate(); utils.packages.list.invalidate(); },
    onError: (e) => toast.error(e.message),
  });
  const cancelMutation = trpc.shipments.cancel.useMutation({
    onSuccess: () => { toast.success("集運單已取消"); utils.shipments.list.invalidate(); utils.packages.list.invalidate(); },
    onError: (e) => toast.error(e.message),
  });

  const handleCreate = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (selectedPkgIds.length === 0) { toast.error("請至少選擇一個包裹"); return; }
    const fd = new FormData(e.currentTarget);
    createMutation.mutate({
      recipientName: fd.get("recipientName") as string,
      phone: fd.get("phone") as string,
      shippingAddress: fd.get("shippingAddress") as string,
      idNumber: fd.get("idNumber") as string,
      taxId: (fd.get("taxId") as string) || undefined,
      invoiceTitle: (fd.get("invoiceTitle") as string) || undefined,
      note: (fd.get("note") as string) || undefined,
      packageIds: selectedPkgIds,
    });
  };

  const availPkgs = useMemo(() => (availablePackages as any)?.data ?? [], [availablePackages]);
  const items = (data as any)?.data ?? [];
  const total = (data as any)?.total ?? 0;

  const fillFromRecipient = (recipientId: string, form: HTMLFormElement) => {
    const r = (recipients as any[])?.find((r: any) => String(r.id) === recipientId);
    if (!r) return;
    (form.elements.namedItem("recipientName") as HTMLInputElement).value = r.name;
    (form.elements.namedItem("phone") as HTMLInputElement).value = r.phone;
    (form.elements.namedItem("shippingAddress") as HTMLTextAreaElement).value = r.address;
    (form.elements.namedItem("idNumber") as HTMLInputElement).value = r.idNumber || "";
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">集運單</h1>
          <p className="text-muted-foreground">管理您的集運單</p>
        </div>
        <Dialog open={showCreate} onOpenChange={(o) => { setShowCreate(o); if (!o) setSelectedPkgIds([]); }}>
          <DialogTrigger asChild>
            <Button><Plus className="h-4 w-4 mr-1" />建立集運單</Button>
          </DialogTrigger>
          <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
            <DialogHeader><DialogTitle>建立集運單</DialogTitle></DialogHeader>
            <form onSubmit={handleCreate} className="space-y-4">
              {/* Recipient quick fill */}
              {(recipients as any[])?.length > 0 && (
                <div>
                  <Label>快速填入收件人</Label>
                  <select className="w-full border rounded-md px-3 py-2 text-sm bg-background" onChange={(e) => {
                    if (e.target.value) fillFromRecipient(e.target.value, e.target.form!);
                  }}>
                    <option value="">選擇常用收件人...</option>
                    {(recipients as any[]).map((r: any) => (
                      <option key={r.id} value={r.id}>{r.name} - {r.phone}</option>
                    ))}
                  </select>
                </div>
              )}
              <div><Label>收件人姓名 *</Label><Input name="recipientName" required /></div>
              <div><Label>電話 *</Label><Input name="phone" required /></div>
              <div><Label>收件地址 *</Label><Textarea name="shippingAddress" required /></div>
              <div><Label>身分證字號 *</Label><Input name="idNumber" required /></div>
              <div className="grid grid-cols-2 gap-4">
                <div><Label>統一編號</Label><Input name="taxId" /></div>
                <div><Label>發票抬頭</Label><Input name="invoiceTitle" /></div>
              </div>
              <div><Label>備註</Label><Textarea name="note" /></div>

              {/* Package selection */}
              <div>
                <Label className="mb-2 block">選擇包裹 ({selectedPkgIds.length} 已選)</Label>
                {availPkgs.length > 0 ? (
                  <div className="space-y-2 max-h-40 overflow-y-auto border rounded-md p-2">
                    {availPkgs.map((pkg: any) => (
                      <label key={pkg.id} className="flex items-center gap-2 cursor-pointer hover:bg-accent/50 rounded p-1">
                        <Checkbox
                          checked={selectedPkgIds.includes(pkg.id)}
                          onCheckedChange={(checked) => {
                            setSelectedPkgIds(prev => checked ? [...prev, pkg.id] : prev.filter(id => id !== pkg.id));
                          }}
                        />
                        <span className="text-sm">{pkg.productName || "未命名"} ({pkg.trackingNumber})</span>
                      </label>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">沒有可用的已到倉包裹</p>
                )}
              </div>

              <DialogFooter>
                <DialogClose asChild><Button variant="outline">取消</Button></DialogClose>
                <Button type="submit" disabled={createMutation.isPending || selectedPkgIds.length === 0}>
                  {createMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
                  建立
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {/* Filters */}
      <div className="flex gap-2 flex-wrap">
        <Button variant={!statusFilter ? "default" : "outline"} size="sm" onClick={() => { setStatusFilter(undefined); setPage(1); }}>全部</Button>
        {Object.entries(STATUS_MAP).slice(0, 6).map(([key, { label }]) => (
          <Button key={key} variant={statusFilter === key ? "default" : "outline"} size="sm" onClick={() => { setStatusFilter(key); setPage(1); }}>{label}</Button>
        ))}
      </div>

      {/* Shipment List */}
      {isLoading ? (
        <div className="flex justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
      ) : items.length > 0 ? (
        <div className="space-y-3">
          {items.map((s: any) => (
            <Card key={s.id}>
              <CardContent className="p-4">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-1">
                      <Truck className="h-4 w-4 text-muted-foreground" />
                      <span className="font-medium">{s.shipmentNo}</span>
                      <span className={`text-xs px-2 py-0.5 rounded-full ${STATUS_MAP[s.status]?.color ?? "bg-gray-100 text-gray-700"}`}>
                        {STATUS_MAP[s.status]?.label ?? s.status}
                      </span>
                    </div>
                    <p className="text-sm text-muted-foreground">收件人：{s.recipientName} | {s.phone}</p>
                    <p className="text-xs text-muted-foreground mt-1">
                      建立時間：{new Date(s.createdAt).toLocaleDateString("zh-TW")}
                      {s.totalCost ? ` | 費用：NT$ ${s.totalCost}` : ""}
                    </p>
                  </div>
                  <div className="flex gap-1 shrink-0">
                    <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setViewId(s.id)}>
                      <Eye className="h-4 w-4" />
                    </Button>
                    {["AWAITING_REVIEW", "PENDING"].includes(s.status) && (
                      <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={() => {
                        if (confirm("確定要取消此集運單？")) cancelMutation.mutate({ id: s.id });
                      }}>
                        <XCircle className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
          {total > 20 && (
            <div className="flex justify-center gap-2 pt-4">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>上一頁</Button>
              <span className="text-sm text-muted-foreground self-center">第 {page} 頁</span>
              <Button variant="outline" size="sm" disabled={items.length < 20} onClick={() => setPage(p => p + 1)}>下一頁</Button>
            </div>
          )}
        </div>
      ) : (
        <div className="text-center py-20">
          <Truck className="h-12 w-12 text-muted-foreground/30 mx-auto mb-4" />
          <p className="text-muted-foreground mb-4">暫無集運單</p>
          <Button onClick={() => setShowCreate(true)}><Plus className="h-4 w-4 mr-1" />建立第一個集運單</Button>
        </div>
      )}

      {/* Detail Dialog */}
      <Dialog open={viewId !== null} onOpenChange={(o) => !o && setViewId(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>集運單詳情</DialogTitle></DialogHeader>
          {detailLoading ? (
            <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin" /></div>
          ) : detail ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div><span className="text-muted-foreground">集運單號：</span>{detail.shipmentNo}</div>
                <div><span className="text-muted-foreground">狀態：</span>
                  <span className={`text-xs px-2 py-0.5 rounded-full ${STATUS_MAP[detail.status]?.color ?? ""}`}>
                    {STATUS_MAP[detail.status]?.label ?? detail.status}
                  </span>
                </div>
                <div><span className="text-muted-foreground">收件人：</span>{detail.recipientName}</div>
                <div><span className="text-muted-foreground">電話：</span>{detail.phone}</div>
                <div className="col-span-2"><span className="text-muted-foreground">地址：</span>{detail.shippingAddress}</div>
                {detail.totalCost && <div><span className="text-muted-foreground">費用：</span>NT$ {detail.totalCost}</div>}
                {detail.totalWeight && <div><span className="text-muted-foreground">總重：</span>{detail.totalWeight} kg</div>}
                {detail.trackingNumberTW && <div className="col-span-2"><span className="text-muted-foreground">台灣追蹤號：</span>{detail.trackingNumberTW}</div>}
              </div>
              {(detail as any).packages?.length > 0 && (
                <div>
                  <h4 className="font-medium mb-2">包含包裹</h4>
                  <div className="space-y-2">
                    {(detail as any).packages.map((pkg: any) => (
                      <div key={pkg.id} className="flex items-center gap-2 text-sm p-2 bg-muted/50 rounded">
                        <Package className="h-4 w-4 text-muted-foreground" />
                        <span>{pkg.productName || "未命名"}</span>
                        <span className="text-muted-foreground">({pkg.trackingNumber})</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

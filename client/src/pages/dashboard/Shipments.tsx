import UserDashboardLayout from "@/components/UserDashboardLayout";
import { trpc } from "@/lib/trpc";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter, DialogClose } from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Truck, Plus, Loader2, Eye, XCircle, Package, Upload, CheckCircle2, Clock, CreditCard, Wallet, ChevronDown, ChevronUp, Search, MapPin, Boxes, Weight, Ruler } from "lucide-react";
import { RemoteAreaBadge } from "@/components/RemoteAreaBadge";
import { useState, useMemo, useRef } from "react";
import { toast } from "sonner";

const STATUS_MAP: Record<string, { label: string; color: string; step: number }> = {
  AWAITING_REVIEW: { label: "待審核", color: "bg-yellow-100 text-yellow-700", step: 0 },
  PENDING: { label: "待處理", color: "bg-blue-100 text-blue-700", step: 1 },
  PROCESSING: { label: "處理中", color: "bg-indigo-100 text-indigo-700", step: 2 },
  AWAITING_PAYMENT: { label: "待付款", color: "bg-orange-100 text-orange-700", step: 3 },
  PAYMENT_CONFIRMED: { label: "已付款", color: "bg-teal-100 text-teal-700", step: 4 },
  SHIPPED: { label: "已出貨", color: "bg-purple-100 text-purple-700", step: 5 },
  DELIVERED: { label: "已送達", color: "bg-green-100 text-green-700", step: 6 },
  CANCELLED: { label: "已取消", color: "bg-gray-100 text-gray-700", step: -1 },
};

const TIMELINE_STEPS = [
  { key: "AWAITING_REVIEW", label: "待審核" },
  { key: "PENDING", label: "待處理" },
  { key: "PROCESSING", label: "處理中" },
  { key: "AWAITING_PAYMENT", label: "待付款" },
  { key: "PAYMENT_CONFIRMED", label: "已付款" },
  { key: "SHIPPED", label: "已出貨" },
  { key: "DELIVERED", label: "已送達" },
];

const ADDITIONAL_SERVICES = [
  { id: "floor", name: "送貨上樓", price: 0, description: "需另行報價" },
  { id: "wood", name: "木架打框", price: 0, description: "需另行報價" },
  { id: "assembly", name: "家具組裝", price: 0, description: "需另行報價" },
  { id: "old", name: "舊家具清運", price: 0, description: "需另行報價" },
];

const REMOTE_AREAS: Record<string, string[]> = {
  "0": ["一般地區 (免加價)"],
  "200": ["花蓮", "台東"],
  "300": ["澎湖", "金門", "馬祖"],
};

export default function Shipments() {
  return (
    <UserDashboardLayout>
      <ShipmentsContent />
    </UserDashboardLayout>
  );
}

function Timeline({ currentStatus }: { currentStatus: string }) {
  const currentStep = STATUS_MAP[currentStatus]?.step ?? 0;
  if (currentStatus === "CANCELLED") {
    return (
      <div className="flex items-center gap-2 text-sm text-red-500 py-2">
        <XCircle className="h-4 w-4" />
        <span>此集運單已取消</span>
      </div>
    );
  }
  return (
    <div className="flex items-center gap-1 overflow-x-auto py-2">
      {TIMELINE_STEPS.map((step, i) => {
        const stepNum = STATUS_MAP[step.key]?.step ?? i;
        const isActive = stepNum <= currentStep;
        const isCurrent = stepNum === currentStep;
        return (
          <div key={step.key} className="flex items-center">
            <div className="flex flex-col items-center">
              <div className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold
                ${isCurrent ? "bg-primary text-primary-foreground ring-2 ring-primary/30" : isActive ? "bg-green-500 text-white" : "bg-muted text-muted-foreground"}`}>
                {isActive && !isCurrent ? <CheckCircle2 className="h-3.5 w-3.5" /> : i + 1}
              </div>
              <span className={`text-[10px] mt-1 whitespace-nowrap ${isCurrent ? "text-primary font-semibold" : isActive ? "text-green-600" : "text-muted-foreground"}`}>
                {step.label}
              </span>
            </div>
            {i < TIMELINE_STEPS.length - 1 && (
              <div className={`w-4 sm:w-6 h-0.5 mx-0.5 ${stepNum < currentStep ? "bg-green-500" : "bg-muted"}`} />
            )}
          </div>
        );
      })}
    </div>
  );
}

function ShipmentsContent() {
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState<string | undefined>();
  const [showCreate, setShowCreate] = useState(false);
  const [viewId, setViewId] = useState<number | null>(null);
  const [selectedPkgIds, setSelectedPkgIds] = useState<number[]>([]);
  const [paymentMethod, setPaymentMethod] = useState<"TRANSFER" | "WALLET">("TRANSFER");
  const [deliveryRate, setDeliveryRate] = useState("0");
  const [selectedServices, setSelectedServices] = useState<Record<string, { selected: boolean; note: string }>>({});
  const [proofUploading, setProofUploading] = useState(false);
  const proofInputRef = useRef<HTMLInputElement>(null);
  const [shipRemoteResult, setShipRemoteResult] = useState<any>(null);
  const [shipAddrDetecting, setShipAddrDetecting] = useState(false);
  const shipAddrDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const detectRemoteMutation = trpc.calculator.detectRemoteArea.useMutation();

  const utils = trpc.useUtils();
  const { data, isLoading } = trpc.shipments.list.useQuery({ page, limit: 20, status: statusFilter });
  const { data: availablePackages } = trpc.packages.list.useQuery({ page: 1, limit: 100, status: "ARRIVED" });
  const { data: packingPackages } = trpc.packages.list.useQuery({ page: 1, limit: 100, status: "PACKING" });
  const { data: myPackRequests } = trpc.packRequests.myRequests.useQuery();
  const { data: recipients } = trpc.recipients.list.useQuery();
  const { data: walletData } = trpc.wallet.my.useQuery();
  const { data: detail, isLoading: detailLoading } = trpc.shipments.getById.useQuery(
    { id: viewId! },
    { enabled: viewId !== null }
  );

  const createMutation = trpc.shipments.create.useMutation({
    onSuccess: () => {
      toast.success("集運單已建立");
      setShowCreate(false);
      setSelectedPkgIds([]);
      setSelectedServices({});
      setDeliveryRate("0");
      utils.shipments.list.invalidate();
      utils.packages.list.invalidate();
      utils.wallet.my.invalidate();
    },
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
    const areaSearch = fd.get("areaSearch") as string || "";
    const streetAddr = fd.get("streetAddress") as string || "";
    const fullAddress = (areaSearch + " " + streetAddr).trim();
    // Build additionalServices from selectedServices state
    const services: Record<string, any> = {};
    for (const [key, svc] of Object.entries(selectedServices)) {
      if (svc.selected) {
        const svcInfo = ADDITIONAL_SERVICES.find(s => s.id === key);
        services[key] = { selected: true, name: svcInfo?.name || key, note: svc.note };
      }
    }
    createMutation.mutate({
      recipientName: fd.get("recipientName") as string,
      phone: fd.get("phone") as string,
      shippingAddress: fullAddress || (fd.get("shippingAddress") as string),
      idNumber: fd.get("idNumber") as string,
      taxId: (fd.get("taxId") as string) || undefined,
      invoiceTitle: (fd.get("invoiceTitle") as string) || undefined,
      note: (fd.get("note") as string) || undefined,
      packageIds: selectedPkgIds,
      additionalServices: Object.keys(services).length > 0 ? services : undefined,
      deliveryLocationRate: Number(deliveryRate) || undefined,
      deliveryLocationName: Number(deliveryRate) > 0 ? Object.entries(REMOTE_AREAS).find(([k]) => k === deliveryRate)?.[1]?.join("/") : undefined,
      paymentMethod,
    });
  };

  const handleProofUpload = async (shipmentId: number) => {
    const file = proofInputRef.current?.files?.[0];
    if (!file) { toast.error("請選擇付款憑證照片"); return; }
    setProofUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("folder", "payment-proofs");
      const res = await fetch("/api/upload", { method: "POST", body: formData, credentials: "include" });
      const result = await res.json();
      if (result.url) {
        toast.success("付款憑證已上傳");
        utils.shipments.list.invalidate();
        utils.shipments.getById.invalidate();
      }
    } catch {
      toast.error("上傳失敗");
    } finally {
      setProofUploading(false);
    }
  };

  const availPkgs = useMemo(() => (availablePackages as any)?.data ?? [], [availablePackages]);
  const items = (data as any)?.data ?? [];
  const total = (data as any)?.total ?? 0;

  const fillFromRecipient = (recipientId: string, form: HTMLFormElement) => {
    const r = (recipients as any[])?.find((r: any) => String(r.id) === recipientId);
    if (!r) return;
    (form.elements.namedItem("recipientName") as HTMLInputElement).value = r.name;
    (form.elements.namedItem("phone") as HTMLInputElement).value = r.phone;
    (form.elements.namedItem("streetAddress") as HTMLTextAreaElement).value = r.address;
    (form.elements.namedItem("idNumber") as HTMLInputElement).value = r.idNumber || "";
  };

  const toggleService = (id: string) => {
    setSelectedServices(prev => ({
      ...prev,
      [id]: { selected: !prev[id]?.selected, note: prev[id]?.note || "" },
    }));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">集運單</h1>
          <p className="text-muted-foreground">管理您的集運單，選擇包裹建立集運</p>
        </div>
        <Dialog open={showCreate} onOpenChange={(o) => { setShowCreate(o); if (!o) { setSelectedPkgIds([]); setSelectedServices({}); } }}>
          <DialogTrigger asChild>
            <Button><Plus className="h-4 w-4 mr-1" />建立集運單</Button>
          </DialogTrigger>
          <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
            <DialogHeader><DialogTitle>建立集運單</DialogTitle></DialogHeader>
            <form onSubmit={handleCreate} className="space-y-5">
              {/* Step 1: 選擇包裹 */}
              <div className="border rounded-lg p-4">
                <h3 className="font-semibold text-sm mb-3 flex items-center gap-2">
                  <Package className="h-4 w-4 text-primary" />
                  選擇包裹 ({selectedPkgIds.length} 已選)
                </h3>
                {availPkgs.length > 0 ? (
                  <div className="space-y-2 max-h-40 overflow-y-auto">
                    {availPkgs.map((pkg: any) => (
                      <label key={pkg.id} className="flex items-center gap-3 cursor-pointer hover:bg-accent/50 rounded p-2 border">
                        <Checkbox
                          checked={selectedPkgIds.includes(pkg.id)}
                          onCheckedChange={(checked) => {
                            setSelectedPkgIds(prev => checked ? [...prev, pkg.id] : prev.filter(id => id !== pkg.id));
                          }}
                        />
                        <div className="flex-1 min-w-0">
                          <span className="text-sm font-medium">{pkg.productName || "未命名"}</span>
                          <span className="text-xs text-muted-foreground ml-2">{pkg.trackingNumber}</span>
                        </div>
                      </label>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground py-4 text-center">沒有可用的已到倉包裹</p>
                )}
              </div>

              {/* Step 2: 收件人資訊 */}
              <div className="border rounded-lg p-4 space-y-3">
                <h3 className="font-semibold text-sm flex items-center gap-2">
                  <Truck className="h-4 w-4 text-primary" />
                  收件人資訊
                </h3>
                {(recipients as any[])?.length > 0 && (
                  <div>
                    <Label className="text-xs text-muted-foreground">快速填入常用收件人</Label>
                    <select className="w-full border rounded-md px-3 py-2 text-sm bg-background mt-1" onChange={(e) => {
                      if (e.target.value) fillFromRecipient(e.target.value, e.target.form!);
                    }}>
                      <option value="">選擇常用收件人...</option>
                      {(recipients as any[]).map((r: any) => (
                        <option key={r.id} value={r.id}>{r.name} - {r.phone}</option>
                      ))}
                    </select>
                  </div>
                )}
                <div className="grid grid-cols-2 gap-3">
                  <div><Label>收件人姓名 *</Label><Input name="recipientName" required /></div>
                  <div><Label>電話 *</Label><Input name="phone" required /></div>
                </div>
                <div><Label>身分證字號 *</Label><Input name="idNumber" required placeholder="A123456789" /></div>
                <div>
                  <Label className="flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5" />
                    收件地址 * <span className="text-xs text-muted-foreground font-normal">（自動判別偏遠地區）</span>
                  </Label>
                  <div className="relative mt-1">
                    <Textarea
                      name="streetAddress"
                      placeholder="請輸入完整地址，例如：花蓮縣壽豐鄉志學村..."
                      required
                      onChange={(e) => {
                        const addr = e.target.value;
                        if (shipAddrDebounceRef.current) clearTimeout(shipAddrDebounceRef.current);
                        if (addr.length < 2) {
                          setShipRemoteResult(null);
                          setDeliveryRate("0");
                          return;
                        }
                        shipAddrDebounceRef.current = setTimeout(async () => {
                          setShipAddrDetecting(true);
                          try {
                            const result = await detectRemoteMutation.mutateAsync({ address: addr });
                            setShipRemoteResult(result);
                            setDeliveryRate(String(result.fee || 0));
                          } catch {
                            setShipRemoteResult(null);
                          } finally {
                            setShipAddrDetecting(false);
                          }
                        }, 600);
                      }}
                    />
                    {shipAddrDetecting && (
                      <Loader2 className="absolute right-2 top-2 h-4 w-4 animate-spin text-muted-foreground" />
                    )}
                  </div>
                  <input type="hidden" name="areaSearch" value="" />
                  {shipRemoteResult && shipRemoteResult.matchMethod !== "none" && (
                    <div className="mt-2">
                      <RemoteAreaBadge
                        isRemote={shipRemoteResult.isRemote}
                        level={shipRemoteResult.level}
                        label={shipRemoteResult.label}
                        fee={shipRemoteResult.fee}
                        matchedCity={shipRemoteResult.matchedCity}
                        matchedDistrict={shipRemoteResult.matchedDistrict}
                        confidence={shipRemoteResult.confidence}
                        compact
                      />
                    </div>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div><Label>統一編號</Label><Input name="taxId" /></div>
                  <div><Label>發票抬頭</Label><Input name="invoiceTitle" /></div>
                </div>
              </div>

              {/* Step 3: 偏遠地區派送（自動判別） */}
              {shipRemoteResult && shipRemoteResult.isRemote && (
                <div className="border border-amber-200 rounded-lg p-4 bg-amber-50/50 space-y-2">
                  <h3 className="font-semibold text-sm text-amber-700 flex items-center gap-1.5">
                    <MapPin className="h-4 w-4" />
                    偏遠地區派送費用
                  </h3>
                  <p className="text-sm text-amber-600">
                    系統判別您的收件地址為 <span className="font-semibold">{shipRemoteResult.label}</span>，
                    將加收偏遠地區派送費 NT${shipRemoteResult.fee}/方。
                  </p>
                </div>
              )}

              {/* Step 4: 附加服務 */}
              <div className="border rounded-lg p-4 space-y-3">
                <h3 className="font-semibold text-sm">附加服務（選填）</h3>
                <div className="space-y-2">
                  {ADDITIONAL_SERVICES.map(svc => (
                    <div key={svc.id} className="border rounded p-3">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <Checkbox
                          checked={selectedServices[svc.id]?.selected || false}
                          onCheckedChange={() => toggleService(svc.id)}
                        />
                        <span className="text-sm font-medium">{svc.name}</span>
                        <span className="text-xs text-muted-foreground">({svc.description})</span>
                      </label>
                      {selectedServices[svc.id]?.selected && (
                        <Input
                          className="mt-2"
                          placeholder="備註說明（如樓層、數量等）"
                          value={selectedServices[svc.id]?.note || ""}
                          onChange={(e) => setSelectedServices(prev => ({
                            ...prev,
                            [svc.id]: { ...prev[svc.id], note: e.target.value },
                          }))}
                        />
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Step 5: 付款方式 */}
              <div className="border rounded-lg p-4 space-y-3">
                <h3 className="font-semibold text-sm">付款方式</h3>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    className={`border rounded-lg p-3 text-center text-sm transition-all ${paymentMethod === "TRANSFER" ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:border-primary/50"}`}
                    onClick={() => setPaymentMethod("TRANSFER")}
                  >
                    <CreditCard className="h-5 w-5 mx-auto mb-1" />
                    銀行轉帳
                  </button>
                  <button
                    type="button"
                    className={`border rounded-lg p-3 text-center text-sm transition-all ${paymentMethod === "WALLET" ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:border-primary/50"}`}
                    onClick={() => setPaymentMethod("WALLET")}
                  >
                    <Wallet className="h-5 w-5 mx-auto mb-1" />
                    錢包付款
                    <p className="text-xs text-muted-foreground mt-1">
                      餘額：NT$ {walletData ? parseFloat(walletData.balance as string).toLocaleString() : "0"}
                    </p>
                  </button>
                </div>
              </div>

              <div><Label>備註</Label><Textarea name="note" placeholder="其他需求或注意事項" /></div>

              <DialogFooter>
                <DialogClose asChild><Button variant="outline">取消</Button></DialogClose>
                <Button type="submit" disabled={createMutation.isPending || selectedPkgIds.length === 0}>
                  {createMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
                  提交訂單
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {/* Packing In Progress Banner */}
      {(() => {
        const packingPkgs = (packingPackages as any)?.data ?? [];
        const activeRequests = ((myPackRequests as any[]) ?? []).filter((r: any) => ["pending", "approved", "processing"].includes(r.status));
        if (packingPkgs.length === 0 && activeRequests.length === 0) return null;
        return (
          <Card className="border-purple-200 bg-purple-50/50">
            <CardContent className="p-4">
              <div className="flex items-center gap-2 mb-3">
                <Boxes className="h-5 w-5 text-purple-600" />
                <h3 className="font-semibold text-sm text-purple-800">打包審核中的包裹</h3>
                <span className="text-xs px-2 py-0.5 rounded-full bg-purple-100 text-purple-700">{packingPkgs.length} 件</span>
              </div>
              <p className="text-xs text-purple-600 mb-3">以下包裹正在等待合併打包審核，完成後將自動建立集運單</p>
              <div className="space-y-2">
                {packingPkgs.map((pkg: any) => (
                  <div key={pkg.id} className="flex items-center gap-3 text-sm p-2.5 bg-white rounded-lg border border-purple-100">
                    <Package className="h-4 w-4 text-purple-500 shrink-0" />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-medium">{pkg.productName || "未命名"}</span>
                        <span className="text-xs text-muted-foreground font-mono">{pkg.trackingNumber}</span>
                      </div>
                      {pkg.arrivedBoxesJson && Array.isArray(pkg.arrivedBoxesJson) && pkg.arrivedBoxesJson.length > 0 && (
                        <div className="flex items-center gap-3 text-xs text-muted-foreground mt-1">
                          <span>{pkg.arrivedBoxesJson.length} 箱</span>
                          {pkg.weight && <span className="flex items-center gap-0.5"><Weight className="h-3 w-3" />{pkg.weight} kg</span>}
                          {pkg.cbm && <span>{pkg.cbm} CBM</span>}
                        </div>
                      )}
                    </div>
                    <span className="text-xs px-2 py-0.5 rounded-full bg-purple-100 text-purple-700 shrink-0">打包中</span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        );
      })()}

      {/* Filters */}
      <div className="flex gap-2 flex-wrap">
        <Button variant={!statusFilter ? "default" : "outline"} size="sm" onClick={() => { setStatusFilter(undefined); setPage(1); }}>全部</Button>
        {Object.entries(STATUS_MAP).filter(([k]) => k !== "CANCELLED").map(([key, { label }]) => (
          <Button key={key} variant={statusFilter === key ? "default" : "outline"} size="sm" onClick={() => { setStatusFilter(key); setPage(1); }}>{label}</Button>
        ))}
      </div>

      {/* Shipment List */}
      {isLoading ? (
        <div className="flex justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
      ) : items.length > 0 ? (
        <div className="space-y-3">
          {items.map((s: any) => (
            <ShipmentCard key={s.id} shipment={s} onView={() => setViewId(s.id)} onCancel={() => {
              if (confirm("確定要取消此集運單？取消後包裹將釋放回待集運狀態。")) cancelMutation.mutate({ id: s.id });
            }} />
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
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>集運單詳情</DialogTitle></DialogHeader>
          {detailLoading ? (
            <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin" /></div>
          ) : detail ? (
            <div className="space-y-5">
              {/* Timeline */}
              <Timeline currentStatus={detail.status} />

              {/* Basic Info */}
              <div className="grid grid-cols-2 gap-3 text-sm border rounded-lg p-4">
                <div><span className="text-muted-foreground">集運單號：</span><span className="font-mono">{detail.shipmentNo}</span></div>
                <div><span className="text-muted-foreground">狀態：</span>
                  <span className={`text-xs px-2 py-0.5 rounded-full ${STATUS_MAP[detail.status]?.color ?? ""}`}>
                    {STATUS_MAP[detail.status]?.label ?? detail.status}
                  </span>
                </div>
                <div><span className="text-muted-foreground">收件人：</span>{detail.recipientName}</div>
                <div><span className="text-muted-foreground">電話：</span>{detail.phone}</div>
                <div className="col-span-2"><span className="text-muted-foreground">地址：</span>{detail.shippingAddress}</div>
                {detail.trackingNumberTW && <div className="col-span-2"><span className="text-muted-foreground">台灣追蹤號：</span>{detail.trackingNumberTW}</div>}
              </div>

              {/* Physical Stats */}
              {(detail.totalWeight || detail.totalCai || detail.packageCount) && (
                <div className="grid grid-cols-3 gap-3">
                  <div className="text-center p-3 bg-muted/50 rounded-lg">
                    <p className="text-lg font-bold">{detail.totalWeight ?? 0} kg</p>
                    <p className="text-xs text-muted-foreground">總重量</p>
                  </div>
                  <div className="text-center p-3 bg-muted/50 rounded-lg">
                    <p className="text-lg font-bold">{detail.totalCai ?? 0} 材</p>
                    <p className="text-xs text-muted-foreground">總材積</p>
                  </div>
                  <div className="text-center p-3 bg-muted/50 rounded-lg">
                    <p className="text-lg font-bold">{detail.packageCount ?? (detail as any).packages?.length ?? 0} 件</p>
                    <p className="text-xs text-muted-foreground">包裹數</p>
                  </div>
                </div>
              )}

              {/* Cost */}
              {detail.totalCost && (
                <div className="border rounded-lg p-4 bg-primary/5">
                  <div className="flex justify-between items-center">
                    <span className="text-sm text-muted-foreground">總費用</span>
                    <span className="text-xl font-bold text-primary">NT$ {Number(detail.totalCost).toLocaleString()}</span>
                  </div>
                </div>
              )}

              {/* Additional Services */}
              {detail.additionalServices && Object.keys(detail.additionalServices).length > 0 && (
                <div className="border rounded-lg p-4">
                  <h4 className="font-medium text-sm mb-2">附加服務</h4>
                  <div className="space-y-1">
                    {Object.entries(detail.additionalServices).map(([key, svc]: [string, any]) => (
                      svc.selected && (
                        <div key={key} className="flex items-center gap-2 text-sm">
                          <CheckCircle2 className="h-3.5 w-3.5 text-green-500" />
                          <span>{svc.name || key}</span>
                          {svc.note && <span className="text-muted-foreground">({svc.note})</span>}
                        </div>
                      )
                    ))}
                  </div>
                </div>
              )}

              {/* Packages */}
              {(detail as any).packages?.length > 0 && (
                <div className="border rounded-lg p-4">
                  <h4 className="font-medium text-sm mb-2">包含包裹 ({(detail as any).packages.length} 件)</h4>
                  <div className="space-y-3">
                    {(detail as any).packages.map((pkg: any) => (
                      <div key={pkg.id} className="p-3 bg-muted/50 rounded-lg">
                        <div className="flex items-center gap-2 text-sm">
                          <Package className="h-4 w-4 text-muted-foreground shrink-0" />
                          <span className="font-medium">{pkg.productName || "未命名"}</span>
                          <span className="text-xs text-muted-foreground font-mono">{pkg.trackingNumber}</span>
                          {pkg.weight && <span className="text-xs text-muted-foreground ml-auto">{pkg.weight} kg</span>}
                        </div>
                        {pkg.arrivedBoxesJson && Array.isArray(pkg.arrivedBoxesJson) && pkg.arrivedBoxesJson.length > 0 && (
                          <div className="mt-2 pl-6 space-y-1">
                            <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                              <Boxes className="h-3 w-3" />
                              分箱明細（{pkg.arrivedBoxesJson.length} 箱）
                            </div>
                            {pkg.arrivedBoxesJson.map((box: any, idx: number) => (
                              <div key={idx} className="flex items-center gap-3 text-xs text-muted-foreground">
                                <span className="font-medium text-foreground">第 {box.boxNumber || idx + 1} 箱</span>
                                {(box.length || box.width || box.height) && (
                                  <span className="flex items-center gap-0.5">
                                    <Ruler className="h-3 w-3" />{box.length}×{box.width}×{box.height} cm
                                  </span>
                                )}
                                {box.weight && (
                                  <span className="flex items-center gap-0.5">
                                    <Weight className="h-3 w-3" />{box.weight} kg
                                  </span>
                                )}
                                {box.cbm && <span>{box.cbm} CBM</span>}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Payment Proof */}
              {detail.paymentProof ? (
                <div className="border rounded-lg p-4">
                  <h4 className="font-medium text-sm mb-2">付款憑證</h4>
                  {detail.paymentProof === "WALLET_PAY" ? (
                    <p className="text-sm text-green-600 bg-green-50 p-2 rounded">此訂單已通過錢包結清</p>
                  ) : (
                    <a href={detail.paymentProof} target="_blank" rel="noopener noreferrer" className="block">
                      <img src={detail.paymentProof} alt="付款憑證" className="max-w-full rounded-lg border max-h-60 object-contain" />
                    </a>
                  )}
                </div>
              ) : detail.status === "AWAITING_PAYMENT" && (
                <div className="border rounded-lg p-4 border-amber-200 bg-amber-50">
                  <h4 className="font-medium text-sm mb-2 text-amber-700">上傳付款憑證</h4>
                  <input type="file" ref={proofInputRef} accept="image/*" className="text-sm mb-2" />
                  <Button size="sm" onClick={() => handleProofUpload(detail.id)} disabled={proofUploading}>
                    {proofUploading ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Upload className="h-4 w-4 mr-1" />}
                    上傳憑證
                  </Button>
                </div>
              )}

              <p className="text-xs text-muted-foreground">
                建立時間：{new Date(detail.createdAt).toLocaleString("zh-TW")}
              </p>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ShipmentCard({ shipment: s, onView, onCancel }: { shipment: any; onView: () => void; onCancel: () => void }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <Card>
      <CardContent className="p-4">
        <div className="flex items-start justify-between gap-4">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1 flex-wrap">
              <Truck className="h-4 w-4 text-muted-foreground" />
              <span className="font-medium font-mono text-sm">{s.shipmentNo}</span>
              <span className={`text-xs px-2 py-0.5 rounded-full ${STATUS_MAP[s.status]?.color ?? "bg-gray-100 text-gray-700"}`}>
                {STATUS_MAP[s.status]?.label ?? s.status}
              </span>
            </div>
            <p className="text-sm text-muted-foreground">收件人：{s.recipientName} | {s.phone}</p>
            <div className="flex items-center gap-3 text-xs text-muted-foreground mt-1">
              <span>{new Date(s.createdAt).toLocaleDateString("zh-TW")}</span>
              {s.totalCost ? <span className="font-medium text-foreground">NT$ {Number(s.totalCost).toLocaleString()}</span> : null}
              {s.packageCount ? <span>{s.packageCount} 件</span> : null}
            </div>
          </div>
          <div className="flex gap-1 shrink-0">
            <Button variant="ghost" size="icon" className="h-8 w-8" onClick={onView}>
              <Eye className="h-4 w-4" />
            </Button>
            {["AWAITING_REVIEW", "PENDING"].includes(s.status) && (
              <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={onCancel}>
                <XCircle className="h-4 w-4" />
              </Button>
            )}
            <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setExpanded(!expanded)}>
              {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </Button>
          </div>
        </div>
        {expanded && (
          <div className="mt-3 pt-3 border-t">
            <Timeline currentStatus={s.status} />
          </div>
        )}
      </CardContent>
    </Card>
  );
}

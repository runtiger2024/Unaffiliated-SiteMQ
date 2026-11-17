import { useLanguage } from "@/contexts/LanguageContext";
import UserDashboardLayout from "@/components/UserDashboardLayout";
import { trpc } from "@/lib/trpc";
import { MemberShipmentCompletion } from "@/components/completionUI";
import { SeaExpressPendingCreate, SeaExpressShipmentSummary } from "@/components/SeaExpressShipmentPacking";
import { readPackingSnapshot, packingSnapshotHtml } from "@shared/seaExpressPacking";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter, DialogClose, DialogDescription } from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Slider } from "@/components/ui/slider";

import { Warehouse, Container, Ship, Search, Home, Clock, ExternalLink, Truck, Plus, Loader2, Eye, XCircle, Package, Upload, CheckCircle2, CreditCard, Wallet, ChevronDown, ChevronUp, MapPin, Boxes, Weight, Ruler, Coins, Calculator, ArrowRight, ArrowLeft, Trash2, Copy, Check, Smartphone, AlertCircle, ShieldAlert, FileDown, Printer, Landmark } from "lucide-react";
import { useAuth } from "@/_core/hooks/useAuth";
import { RemoteAreaBadge } from "@/components/RemoteAreaBadge";
import { useState, useMemo, useRef, useEffect } from "react";
import { toast } from "sonner";
import { useSearch, useLocation } from "wouter";
import { SHIPMENT_STATUS_MAP as STATUS_MAP } from "@/lib/statusMaps";
import { useBillingCategoryLabel } from "@/hooks/useBillingCategoryLabel";
import type { ShipmentDetail, PaginatedResponse, Recipient } from "@/types/shipment";
import { PaginationBar } from "@/components/StatusBadge";
import { formatDate, formatDateShort, formatCurrency } from "@/lib/format";
import { jsPDF } from "jspdf";
import html2canvas from "html2canvas";

import { shipmentTimelineDisplay, shipmentDisplayLabel, shipmentDisplayIcon, type TimelineDisplayInput } from "@/lib/shipmentTimelineDisplay";
import { PackagePhoto, PackagePhotoGroups } from "@/components/PackagePhoto";
import { httpProductUrl } from "@/lib/packagePhotoDisplay";
const shipmentIcons = { warehouse: Warehouse, container: Container, ship: Ship, inspection: Search, truck: Truck, delivery: Home, clock: Clock };
function ShipmentIcon({ status, pending = false }: { status: string; pending?: boolean }) { const Icon = shipmentIcons[shipmentDisplayIcon(status, pending)]; return <Icon className="h-5 w-5 text-primary shrink-0" aria-label={shipmentDisplayLabel(status, pending)} />; }
// ADDITIONAL_SERVICES is now fetched from backend (admin.serviceItems.list)

export default function Shipments() {
  return (
    <UserDashboardLayout>
      <ShipmentsContent />
    </UserDashboardLayout>
  );
}

function Timeline({ shipment, pending = false }: { shipment: TimelineDisplayInput; pending?: boolean }) {
  const display = shipmentTimelineDisplay(shipment);
  return <section aria-label="物流進度" className="space-y-3 py-2">
    <p className="text-sm">目前狀態：{shipmentDisplayLabel(shipment.status, pending)}</p>
    <div className="flex gap-3 overflow-x-auto">{display.stages.map(stage => { const Icon = shipmentIcons[stage.icon]; return <div key={stage.status} className={`shrink-0 rounded-lg border px-3 py-2 text-center ${stage.current ? "border-primary bg-primary/5 text-primary" : "text-muted-foreground"}`} aria-label={`${stage.label}，${stage.current ? "目前狀態" : stage.recorded ? "已有紀錄" : "尚無紀錄"}`}><Icon className="w-5 h-5 mx-auto" /><p className="text-xs mt-1">{stage.label}</p><p className="text-xs mt-1">{stage.current ? "目前狀態" : stage.recorded ? "已有紀錄" : "尚無紀錄"}</p></div>; })}</div>
    <h4 className="text-sm font-medium">物流歷程</h4>
    {display.events.length ? <ol className="space-y-2">{display.events.map(event => <li key={event.key} className="text-sm flex flex-wrap gap-2"><span>{event.label}</span><time dateTime={event.occurredAt} className="text-muted-foreground">{new Date(event.occurredAt).toLocaleString("zh-TW")}</time></li>)}</ol> : <p className="text-sm text-muted-foreground">尚無可顯示的物流歷程，請依目前狀態查看進度。</p>}
    {["RETURNED", "CANCELLED"].includes(shipment.status) ? <p className="text-sm">此集運單已退回或取消，請到包裹清單確認後續安排。</p> : null}
  </section>;
}

function ShipmentsContent() {
  const { t } = useLanguage();
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState<string | undefined>();
  const [showCreate, setShowCreate] = useState(false);
  const [viewId, setViewId] = useState<number | null>(null);
  const [proofUploading, setProofUploading] = useState(false);
  const proofInputRef = useRef<HTMLInputElement>(null);
  const searchString = useSearch();
  const [, navigate] = useLocation();
  const [preSelectedPkgIds, setPreSelectedPkgIds] = useState<number[]>([]);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [selectMode, setSelectMode] = useState(false);
  const [showDisclaimer, setShowDisclaimer] = useState(false);
  const [disclaimerAgreed, setDisclaimerAgreed] = useState(false);

  // utils must be declared BEFORE useEffect so the closure can call invalidate()
  const utils = trpc.useUtils();

  // Handle URL params: ?create=1&packageIds=1,2,3 and ?payment=success/failed/error
  useEffect(() => {
    const params = new URLSearchParams(searchString);
    if (params.get("create") === "1") {
      const ids = params.get("packageIds");
      if (ids) {
        const pkgIds = ids.split(",").map(Number).filter(Boolean);
        setPreSelectedPkgIds(pkgIds);
      }
      setShowDisclaimer(true);
      navigate("/dashboard/shipments", { replace: true });
    }
    const shipmentId = Number(params.get("shipmentId"));
    if (Number.isSafeInteger(shipmentId) && shipmentId > 0) {
      setViewId(shipmentId);
      navigate("/dashboard/shipments", { replace: true });
    }
    // Handle payment gateway result redirect (ECPay / NewebPay)
    const paymentResult = params.get("payment");
    const gateway = params.get("gateway") ?? "";
    if (paymentResult === "success") {
      const shipmentNo = params.get("shipmentNo") || "";
      // Determine gateway label for user-facing message
      const gatewayLabel = gateway === "newebpay" ? "藍新金流" : gateway === "ecpay" ? "綠界金流" : "線上";
      toast.success(shipmentNo
        ? `集運單 ${shipmentNo} ${gatewayLabel}付款成功！已進入待審核階段。`
        : `${gatewayLabel}付款成功！集運單已進入待審核階段。`,
        { duration: 6000 }
      );
      // Refresh shipment list so the updated payment status is shown immediately
      utils.shipments.list.invalidate();
      utils.shipments.getById.invalidate();
      navigate("/dashboard/shipments", { replace: true });
    } else if (paymentResult === "failed") {
      const gatewayLabel = gateway === "newebpay" ? "藍新金流" : gateway === "ecpay" ? "綠界金流" : "線上";
      toast.error(`${gatewayLabel}付款未完成，請重試或改用其他付款方式。`, { duration: 6000 });
      navigate("/dashboard/shipments", { replace: true });
    } else if (paymentResult === "error") {
      toast.error("付款處理發生錯誤，請聯繫客服。", { duration: 6000 });
      navigate("/dashboard/shipments", { replace: true });
    }
  }, [searchString]);  // eslint-disable-line react-hooks/exhaustive-deps
  const { data, isLoading, isError, refetch } = trpc.shipments.list.useQuery({ page, limit: 20, status: statusFilter });
  const { data: detail, isLoading: detailLoading } = trpc.shipments.getById.useQuery(
    { id: viewId! },
    { enabled: viewId !== null }
  );

  const cancelMutation = trpc.shipments.cancel.useMutation({
    onSuccess: () => { toast.success("集運單已取消，費用已退還"); utils.shipments.list.invalidate(); utils.packages.list.invalidate(); utils.wallet.my.invalidate(); },
    onError: (e) => toast.error(e.message),
  });

  const batchCancelMutation = trpc.shipments.batchCancel.useMutation({
    onSuccess: (result) => {
      const skippedSummary = result.skipped.length > 0
        ? `，${result.skipped.length} 筆未取消：${result.skipped.slice(0, 2).map((item) => item.reason).join("；")}`
        : "";
      toast.success(`已取消 ${result.cancelled.length} 筆集運單${skippedSummary}`);
      setSelectedIds([]); setSelectMode(false);
      utils.shipments.list.invalidate(); utils.packages.list.invalidate(); utils.wallet.my.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });

  const submitProofMutation = trpc.shipments.submitProof.useMutation({
    onSuccess: () => {
      toast.success("付款憑證已上傳，集運單狀態已更新為待審核");
      utils.shipments.list.invalidate();
      utils.shipments.getById.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });

  const handleProofUpload = async (shipmentId: number) => {
    const file = proofInputRef.current?.files?.[0];
    if (!file) { toast.error("請選擇付款憑證照片"); return; }
    setProofUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/upload", { method: "POST", body: formData, credentials: "include" });
      const result = await res.json();
      if (result.url) {
        await submitProofMutation.mutateAsync({ id: shipmentId, proofUrl: result.url });
      } else {
        toast.error(result.error ?? "上傳失敗");
      }
    } catch (err: any) {
      toast.error(err?.message ?? "上傳失敗");
    } finally {
      setProofUploading(false);
    }
  };

  const items: any[] = (data as PaginatedResponse<any> | undefined)?.data ?? [];
  const total = (data as PaginatedResponse<unknown>)?.total ?? 0;

  // Fetch disclaimer clauses dynamically from backend
  const { data: disclaimerData, isLoading: disclaimerLoading } = trpc.public.getDisclaimer.useQuery();
  const disclaimerClauses = disclaimerData?.clauses ?? [
    { num: 1, text: "請您誠實提供託運物品之真實品名、價值、數量等相關資訊，若因不實申報、隱瞞貨物性質導致貨物延誤、海關查驗、罰鍰或產生其他延伸費用，相關損失與費用均由您自行承擔。" },
    { num: 2, text: "傢俱、玻璃、陶瓷、大理石、岩板等易損物品，敬請託運人自行要求廠商加強包裝防護，運送過程中若發生破損，我方不予理賠。" },
    { num: 3, text: "海運服務僅配送至台灣指定地點，標準服務不含上樓、進門；如需上樓服務可另行加價，重物搬運請您主動協助配合。" },
    { num: 4, text: "超重貨物請您自行聯繫台灣當地堆高機業者協助作業，相關費用由您支付；如需堆高機聯繫資訊，可向配送司機詢問。" },
    { num: 5, text: "易碎品原則上不予承運，若您堅持託運並自行完善包裝，且自願承擔運送途中一切破碎、毀損風險，可視為例外情形。" },
    { num: 6, text: "本運送服務採保丟不保損約定，即僅對貨物遺失承擔約定責任，運送過程中因顛簸、碰撞等造成之破損、刮傷、變形等不在理賠範圍內。" },
  ];

  // Fetch bank info for unpaid shipment reminders
  const { data: bankSettingForList } = trpc.public.setting.useQuery({ key: "bank_info" });
  const bankInfoForList = (() => {
    const raw = (bankSettingForList as { value?: unknown } | null | undefined)?.value;
    if (!raw) return null;
    if (typeof raw === "object") return raw as Record<string, unknown>;
    if (typeof raw === "string") { try { return JSON.parse(raw); } catch { return null; } }
    return null;
  })();

  // Cancellable statuses for batch selection
  const CANCELLABLE = ["AWAITING_REVIEW", "PENDING_PAYMENT", "PENDING"];
  const cancellableItems = items.filter((s: any) => CANCELLABLE.includes(s.status));
  const toggleSelect = (id: number) => setSelectedIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  const toggleSelectAll = () => {
    const cancellableIds = cancellableItems.map((s: any) => s.id);
    setSelectedIds(prev => prev.length === cancellableIds.length ? [] : cancellableIds);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{t("集運單")}</h1>
          <p className="text-muted-foreground">選擇已入庫包裹建立集運，系統將自動計算費用</p>
        </div>
        {/* Disclaimer Dialog */}
        <Dialog open={showDisclaimer} onOpenChange={(o) => { setShowDisclaimer(o); if (!o) setDisclaimerAgreed(false); }}>
          <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-amber-600">
                <ShieldAlert className="h-5 w-5" />
                免責聲明
              </DialogTitle>
              <DialogDescription>下單前請務必詳閱以下條款，訂單提交並完成付款即視為您已充分閱讀、理解並同意本聲明全部內容。</DialogDescription>
            </DialogHeader>
            <div className="space-y-3 text-sm">
              {disclaimerLoading ? (
                <div className="flex items-center justify-center py-4"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
              ) : disclaimerClauses.map(({ num, text }) => (
                <div key={num} className="flex gap-3 p-3 rounded-lg bg-muted/50 border border-border">
                  <span className="flex-shrink-0 w-6 h-6 rounded-full bg-amber-100 text-amber-700 text-xs font-bold flex items-center justify-center mt-0.5">{num}</span>
                  <p className="text-muted-foreground leading-relaxed">{text}</p>
                </div>
              ))}
            </div>
            <div className="flex items-start gap-3 p-3 rounded-lg border border-primary/30 bg-primary/5 mt-2">
              <Checkbox
                id="disclaimer-agree"
                checked={disclaimerAgreed}
                onCheckedChange={(v) => setDisclaimerAgreed(!!v)}
                className="mt-0.5"
              />
              <label htmlFor="disclaimer-agree" className="text-sm font-medium cursor-pointer leading-relaxed">
                我已詳細閱讀並充分理解以上免責聲明，同意接受上述所有條款約定。
              </label>
            </div>
            <DialogFooter className="gap-2">
              <Button variant="outline" onClick={() => { setShowDisclaimer(false); setDisclaimerAgreed(false); }}>{t("取消")}</Button>
              <Button
                disabled={!disclaimerAgreed}
                onClick={() => { setShowDisclaimer(false); setDisclaimerAgreed(false); setShowCreate(true); }}
              >
                同意並繼續
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Create Shipment Dialog */}
        <Button onClick={() => setShowDisclaimer(true)}><Plus className="h-4 w-4 mr-1" />{t("建立集運單")}</Button>
        <Dialog open={showCreate} onOpenChange={(o) => { setShowCreate(o); }} key={showCreate ? `wizard-${preSelectedPkgIds.join("-")}` : "wizard-closed"}>
          <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto p-0">
            <DialogTitle className="sr-only">{t("建立集運單")}</DialogTitle>
            <DialogDescription className="sr-only">選擇包裹並填寫收件人資訊以建立集運單</DialogDescription>
            <CreateShipmentWizard onClose={() => { setShowCreate(false); setPreSelectedPkgIds([]); }} initialPackageIds={preSelectedPkgIds} disclaimerAgreedByUser={true} />
          </DialogContent>
        </Dialog>
      </div>

      {/* Filters */}
      <div className="flex gap-2 flex-wrap">
        <Button variant={!statusFilter ? "default" : "outline"} size="sm" onClick={() => { setStatusFilter(undefined); setPage(1); }}>{t("全部")}</Button>
        {Object.entries(STATUS_MAP).filter(([k]) => !["CANCELLED", "RETURNED"].includes(k)).map(([key, { label }]) => (
          <Button key={key} variant={statusFilter === key ? "default" : "outline"} size="sm" onClick={() => { setStatusFilter(key); setPage(1); }}>{label}</Button>
        ))}
      </div>

      {/* Batch Actions */}
      {items.length > 0 && (
        <div className="flex items-center gap-2 flex-wrap">
          <Button variant="outline" size="sm" onClick={() => { setSelectMode(!selectMode); setSelectedIds([]); }}>
            {selectMode ? "取消選取" : "批量操作"}
          </Button>
          {selectMode && (
            <>
              <Button variant="outline" size="sm" onClick={toggleSelectAll}>
                {selectedIds.length === cancellableItems.length && cancellableItems.length > 0 ? "取消全選" : "全選可取消"}
              </Button>
              <Button
                variant="destructive" size="sm"
                disabled={selectedIds.length === 0 || batchCancelMutation.isPending}
                onClick={() => {
                  if (confirm(`確定要批量取消 ${selectedIds.length} 筆集運單？取消後包裹將退回已入倉狀態，已付費用將退還。`)) {
                    batchCancelMutation.mutate({ ids: selectedIds });
                  }
                }}
              >
                {batchCancelMutation.isPending ? <Loader2 className="h-3 w-3 animate-spin mr-1" /> : <Trash2 className="h-3 w-3 mr-1" />}
                批量取消 ({selectedIds.length})
              </Button>
            </>
          )}
        </div>
      )}

      {/* Shipment List */}
      {isLoading ? (
        <div className="flex justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
      ) : isError ? (<div role="alert" className="text-center py-12 space-y-3"><p>暫時無法載入集運單</p><Button onClick={() => { void refetch(); }}>重新載入集運單</Button></div>) : items.length > 0 ? (
        <div className="space-y-3">
          {items.map((s: any) => (
            <ShipmentCard
              key={s.id}
              shipment={s}
              onView={() => setViewId(s.id)}
              onCancel={() => {
                if (confirm("確定要取消此集運單？取消後包裹將退回已入倉狀態，已付費用將退還。")) cancelMutation.mutate({ id: s.id });
              }}
              selectMode={selectMode}
              selected={selectedIds.includes(s.id)}
              onToggleSelect={() => toggleSelect(s.id)}
              bankInfo={bankInfoForList}
            />
          ))}
          <PaginationBar page={page} total={total} limit={20} onPageChange={setPage} />
        </div>
      ) : (
        <div className="text-center py-20">
          <PackagePhoto candidates={[]} className="w-48 mx-auto mb-4" />
          <p className="text-muted-foreground mb-4">{statusFilter ? "目前篩選沒有符合的集運單" : "目前沒有集運單紀錄"}</p>
          {statusFilter ? <Button variant="outline" onClick={() => { setStatusFilter(undefined); setPage(1); }}>顯示全部集運單</Button> : <Button onClick={() => navigate("/dashboard/packages")}>前往包裹選取集運</Button>}
        </div>
      )}

      {/* Detail Dialog */}
      <Dialog open={viewId !== null} onOpenChange={(o) => !o && setViewId(null)}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>集運單詳情</DialogTitle></DialogHeader>
          {detailLoading ? (
            <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin" /></div>
          ) : detail ? (
            <ShipmentDetail detail={detail} proofInputRef={proofInputRef} proofUploading={proofUploading} onUploadProof={handleProofUpload} />
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ─── Create Shipment Wizard (Step-by-step) ───
type WizardStep = "packages" | "recipient" | "preview" | "confirm";

export function CreateShipmentWizard({ onClose, initialPackageIds = [], disclaimerAgreedByUser = false }: { onClose: () => void; initialPackageIds?: number[]; disclaimerAgreedByUser?: boolean }) {
  const { t } = useLanguage();
  const billingCategoryLabel = useBillingCategoryLabel();
  const { user } = useAuth();
  const { data: emailVerifyStatus } = trpc.auth.emailVerifyStatus.useQuery(undefined, {
    enabled: !!user,
    staleTime: 60_000,
  });
  const [step, setStep] = useState<WizardStep>(initialPackageIds.length > 0 ? "recipient" : "packages");
  const [selectedPkgIds, setSelectedPkgIds] = useState<number[]>(initialPackageIds);
  const [recipientData, setRecipientData] = useState({
    recipientName: "", phone: "", shippingAddress: "", idNumber: "", taxId: "", invoiceTitle: "", note: "",
  });
  const [deliveryRate, setDeliveryRate] = useState(0);
  const [deliveryLocationName, setDeliveryLocationName] = useState("");
  const [selectedServices, setSelectedServices] = useState<Record<string, { selected: boolean; note: string }>>({});
  const [paymentMethod, setPaymentMethod] = useState<"TRANSFER" | "WALLET" | "ECPAY_CREDIT" | "ECPAY_ATM" | "ECPAY_CVS" | "NEWEBPAY_CREDIT" | "NEWEBPAY_VACC" | "NEWEBPAY_CVS" | "SINOPAC_CREDIT" | "SINOPAC_VACC">("TRANSFER");
  const [usePoints, setUsePoints] = useState(0);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const copyToClipboard = (text: string, field: string) => {
    navigator.clipboard.writeText(text).then(() => {
      setCopiedField(field);
      toast.success(`已複製 ${field}`);
      setTimeout(() => setCopiedField(null), 2000);
    });
  };
  const [shipRemoteResult, setShipRemoteResult] = useState<any>(null);
  const [shipAddrDetecting, setShipAddrDetecting] = useState(false);
  const shipAddrDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const utils = trpc.useUtils();
  // noShipment: true ensures only packages not yet assigned to a shipment are shown
  const { data: availablePackages } = trpc.packages.list.useQuery({ page: 1, limit: 100, status: "RECEIVED", noShipment: true });
  const { data: recipients } = trpc.recipients.list.useQuery();
  const { data: bankSetting } = trpc.public.setting.useQuery({ key: "bank_info" });
  const { data: featureConfigSetting } = trpc.public.setting.useQuery({ key: "feature_config" });
  const { ecpayEnabled, walletEnabled, newebpayEnabled, sinopacEnabled } = (() => {
    try {
      const raw = (featureConfigSetting as { value?: unknown } | null | undefined)?.value;
      const cfg = raw ? (typeof raw === "string" ? JSON.parse(raw) : raw) : {};
      const onlinePaymentsEnabled = cfg?.onlinePaymentsEnabled === true;
      return {
        ecpayEnabled: onlinePaymentsEnabled && cfg?.ecpayEnabled === true,
        walletEnabled: cfg?.walletEnabled === true,
        newebpayEnabled: onlinePaymentsEnabled && cfg?.newebpayEnabled === true,
        sinopacEnabled: onlinePaymentsEnabled && cfg?.sinopacEnabled === true,
      };
    } catch { return { ecpayEnabled: false, walletEnabled: false, newebpayEnabled: false, sinopacEnabled: false }; }
  })();
  const { data: walletData } = trpc.wallet.my.useQuery(undefined, { enabled: walletEnabled });
  // Parse bank info - handle both string (JSON.stringify'd) and object (direct json field)
  const bankInfo = (() => {
    const raw = bankSetting?.value;
    if (!raw) return null;
    if (typeof raw === "object") return raw as Record<string, unknown>;
    if (typeof raw === "string") { try { return JSON.parse(raw); } catch { return null; } }
    return null;
  })();
  const detectRemoteMutation = trpc.calculator.detectRemoteArea.useMutation();
  // Fetch service items from backend (replaces hardcoded ADDITIONAL_SERVICES)
  const { data: serviceItemsData } = trpc.shipments.listServiceItems.useQuery();
  const dynamicServiceItems: Array<{ id: string; name: string; price: number; description: string; remark?: string }> = useMemo(() => {
    const items = (serviceItemsData as Array<{ id: number; name: string; price: string | number; description?: string | null; isActive?: boolean }>) ?? [];
    if (!items?.length) return [];
    return items.map((item: any) => ({
      id: String(item.id),
      name: item.name,
      price: item.price ?? 0,
      description: item.description || (item.price > 0 ? `NT$ ${item.price}` : "需另行報價"),
      remark: item.remark || undefined,
    }));
  }, [serviceItemsData]);

  const previewMutation = trpc.shipments.preview.useMutation({
    onError: (e) => toast.error(e.message),
  });

  const createMutation = trpc.shipments.create.useMutation({
    onSuccess: (result) => {
      toast.success(`集運單 ${result.shipmentNo} 已建立！`);
      onClose();
      utils.shipments.list.invalidate();
      utils.packages.list.invalidate();
      utils.wallet.my.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });

  const availPkgs: any[] = useMemo(() => (availablePackages as PaginatedResponse<any> | undefined)?.data ?? [], [availablePackages]);
  const walletBalance = walletData ? parseFloat(walletData.balance as string) : 0;

  // When moving to preview step, call the preview API
  const goToPreview = async () => {
    if (!recipientData.recipientName || !recipientData.phone || !recipientData.shippingAddress || !recipientData.idNumber) {
      toast.error("請填寫完整收件人資訊");
      return;
    }
    try {
      const selectedServiceIds = Object.entries(selectedServices)
        .filter(([, v]) => v.selected)
        .map(([k]) => k);
      await previewMutation.mutateAsync({
        packageIds: selectedPkgIds,
        deliveryLocationRate: deliveryRate,
        deliveryLocationName: deliveryLocationName || undefined,
        selectedServiceIds: selectedServiceIds.length > 0 ? selectedServiceIds : undefined,
      });
      setStep("preview");
    } catch { /* error handled by mutation */ }
  };

  const handleSubmit = () => {
    const services: Record<string, any> = {};
    for (const [key, svc] of Object.entries(selectedServices)) {
      if (svc.selected) {
        const svcInfo = dynamicServiceItems.find((s: any) => s.id === key);
        services[key] = { selected: true, name: svcInfo?.name || key, note: svc.note };
      }
    }

    createMutation.mutate({
      recipientName: recipientData.recipientName,
      phone: recipientData.phone,
      shippingAddress: recipientData.shippingAddress,
      idNumber: recipientData.idNumber,
      taxId: recipientData.taxId || undefined,
      invoiceTitle: recipientData.invoiceTitle || undefined,
      note: recipientData.note || undefined,
      packageIds: selectedPkgIds,
      additionalServices: Object.keys(services).length > 0 ? services : undefined,
      deliveryLocationRate: deliveryRate || undefined,
      deliveryLocationName: deliveryLocationName || undefined,
      paymentMethod: packingPending ? "TRANSFER" : paymentMethod,
      usePoints: packingPending ? 0 : usePoints,
      origin: window.location.origin,
      disclaimerAgreed: disclaimerAgreedByUser,
    }, {
      onSuccess: (result: any) => {
        // If ECPay payment, submit the form to redirect to payment page
        if (result.ecpayResult?.formHtml) {
          const div = document.createElement("div");
          div.innerHTML = result.ecpayResult.formHtml;
          document.body.appendChild(div);
          const form = div.querySelector("form");
          if (form) {
            form.submit();
          } else {
            toast.error("綠界付款表單產生失敗，請對照集運單号手動付款");
          }
        }
        // If NewebPay payment, submit the form to redirect to payment page
        if (result.newebpayResult?.formHtml) {
          // 藍新金流需要以 POST 表單提交至 gateway
          // 使用 setTimeout 確保在 React render cycle 完成後再提交
          setTimeout(() => {
            const container = document.createElement("div");
            container.style.display = "none";
            // 將 formHtml 中的 script 標籤移除，改用原生 JS 提交
            const htmlWithoutScript = result.newebpayResult.formHtml.replace(/<script[\s\S]*?<\/script>/gi, "");
            container.innerHTML = htmlWithoutScript;
            document.body.appendChild(container);
            const form = container.querySelector("form") as HTMLFormElement | null;
            if (form) {
              form.submit();
            } else {
              document.body.removeChild(container);
              toast.error("藍新付款表單產生失敗，請對照集運單號手動付款");
            }
          }, 100);
        }
        // If Sinopac payment, redirect to payment URL
        if (result.sinopacResult?.payUrl) {
          setTimeout(() => {
            window.location.href = result.sinopacResult.payUrl;
          }, 100);
        }
      },
    });
  };

  const preview = previewMutation.data;
  const packingPending = readPackingSnapshot(preview?.breakdown)?.pending === true;
  const finalPayable = preview?.totalCost != null ? Math.max(0, preview.totalCost - Math.floor(usePoints * (preview.pointsToCashRate ?? 1))) : 0;
  const maxRedeemablePoints = preview?.totalCost != null ? Math.min(
    preview.availablePoints,
    Math.floor((preview.totalCost * (preview.maxRedeemPercent ?? 0.5)) / (preview.pointsToCashRate ?? 1))
  ) : 0;

  // 計算線上支付手續費（從 preview API 取得手續費率）
  const isEcpayPayment = ["ECPAY_CREDIT", "ECPAY_ATM", "ECPAY_CVS"].includes(paymentMethod);
  const isNewebpayPayment = ["NEWEBPAY_CREDIT", "NEWEBPAY_VACC", "NEWEBPAY_CVS"].includes(paymentMethod);
  const isSinopacPayment = ["SINOPAC_CREDIT", "SINOPAC_VACC"].includes(paymentMethod);
  const activeShipmentFeeRate = isNewebpayPayment
    ? Number((preview as any)?.newebpayFeeRate ?? 0.02)
    : isSinopacPayment
    ? Number((preview as any)?.sinopacFeeRate ?? 0.02)
    : isEcpayPayment
    ? Number((preview as any)?.ecpayFeeRate ?? 0.03)
    : 0;
  const paymentGatewaySurcharge = (isEcpayPayment || isNewebpayPayment || isSinopacPayment) && finalPayable > 0
    ? Math.round(finalPayable * activeShipmentFeeRate)
    : 0;
  const totalPayableWithFee = finalPayable + paymentGatewaySurcharge;

  const fillFromRecipient = (recipientId: string) => {
    const r = (recipients as Recipient[] | undefined)?.find((r: Recipient) => String(r.id) === recipientId);
    if (!r) return;
    setRecipientData(prev => ({
      ...prev,
      recipientName: r.name || "",
      phone: r.phone || "",
      shippingAddress: r.address || "",
      idNumber: r.idNumber || "",
    }));
    // 快速填入後自動觸發偏遠地區偵測
    if (r.address) {
      handleAddressChange(r.address);
    }
  };

  const handleAddressChange = (addr: string) => {
    setRecipientData(prev => ({ ...prev, shippingAddress: addr }));
    if (shipAddrDebounceRef.current) clearTimeout(shipAddrDebounceRef.current);
    if (addr.length < 2) {
      setShipRemoteResult(null);
      setDeliveryRate(0);
      setDeliveryLocationName("");
      return;
    }
    shipAddrDebounceRef.current = setTimeout(async () => {
      setShipAddrDetecting(true);
      try {
        const result = await detectRemoteMutation.mutateAsync({ address: addr });
        setShipRemoteResult(result);
        setDeliveryRate(result.fee || 0);
        setDeliveryLocationName(result.label || "");
      } catch {
        setShipRemoteResult(null);
      } finally {
        setShipAddrDetecting(false);
      }
    }, 600);
  };

  return (
    <div>
      {/* Email Verification Warning */}
      {user?.email && emailVerifyStatus && !emailVerifyStatus.emailVerified && (
        <div className="mx-6 mt-4 flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-800 px-3 py-2.5">
          <ShieldAlert className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0">
            <p className="text-xs font-medium text-amber-800 dark:text-amber-300">Email 尚未驗證</p>
            <p className="text-xs text-amber-700 dark:text-amber-400 mt-0.5">電子發票將無法寄送至您的信箱，請先完成 Email 驗證。</p>
          </div>
          <a href="/dashboard/profile" className="shrink-0 text-xs font-medium text-amber-700 dark:text-amber-300 underline underline-offset-2 hover:no-underline">
            前往驗證
          </a>
        </div>
      )}
      {/* Wizard Header */}
      <div className="px-6 pt-6 pb-4 border-b">
        <h2 className="text-lg font-bold">{t("建立集運單")}</h2>
        <div className="flex items-center gap-2 mt-3">
          {(["packages", "recipient", "preview", "confirm"] as WizardStep[]).map((s, i) => {
            const labels = ["選擇包裹", "收件資訊", "費用預覽", "確認付款"];
            const isActive = ["packages", "recipient", "preview", "confirm"].indexOf(step) >= i;
            const isCurrent = step === s;
            return (
              <div key={s} className="flex items-center">
                <div className="flex flex-col items-center">
                  <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold transition-all
                    ${isCurrent ? "bg-primary text-primary-foreground" : isActive ? "bg-primary/20 text-primary" : "bg-muted text-muted-foreground"}`}>
                    {i + 1}
                  </div>
                  <span className={`text-[10px] mt-1 whitespace-nowrap ${isCurrent ? "text-primary font-semibold" : "text-muted-foreground"}`}>
                    {labels[i]}
                  </span>
                </div>
                {i < 3 && <div className={`w-6 sm:w-10 h-0.5 mx-1 ${isActive && !isCurrent ? "bg-primary/30" : "bg-muted"}`} />}
              </div>
            );
          })}
        </div>
      </div>

      <div className="px-6 py-5">
        {/* Step 1: Select Packages */}
        {step === "packages" && (
          <div className="space-y-4">
            <h3 className="font-semibold flex items-center gap-2">
              <Package className="h-4 w-4 text-primary" />
              選擇要集運的包裹 ({selectedPkgIds.length} 已選)
            </h3>
            {availPkgs.length > 0 ? (
              <div className="space-y-2 max-h-[50vh] overflow-y-auto">
                {availPkgs.map((pkg: any) => (
                  <label key={pkg.id} className="flex items-center gap-3 cursor-pointer hover:bg-accent/50 rounded-lg p-3 border transition-colors">
                    <Checkbox
                      checked={selectedPkgIds.includes(pkg.id)}
                      onCheckedChange={(checked) => {
                        setSelectedPkgIds(prev => checked ? [...prev, pkg.id] : prev.filter(id => id !== pkg.id));
                      }}
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium">{pkg.productName || "未命名"}</span>
                        <span className="text-xs text-muted-foreground font-mono">{pkg.trackingNumber}</span>
                      </div>
                      {httpProductUrl(pkg.productUrl) ? <a href={httpProductUrl(pkg.productUrl)!} target="_blank" rel="noopener noreferrer" className="text-primary text-sm min-h-12 inline-flex items-center gap-1"><ExternalLink className="h-4 w-4" />開啟商品連結</a> : <p className="text-xs text-muted-foreground mt-2">尚未提供有效的商品連結</p>}
                <div className="mt-3"><PackagePhotoGroups item={pkg} /></div>
                {pkg.arrivedBoxesJson && Array.isArray(pkg.arrivedBoxesJson) && pkg.arrivedBoxesJson.length > 0 && (
                        <div className="text-xs text-muted-foreground mt-1">
                          {pkg.arrivedBoxesJson.length} 箱 | {pkg.arrivedBoxesJson.map((b: any) => `${b.weight || 0}kg`).join(" + ")}
                        </div>
                      )}
                    </div>
                  </label>
                ))}
              </div>
            ) : (
              <div className="text-center py-8">
                <Package className="h-10 w-10 text-muted-foreground/30 mx-auto mb-3" />
                <p className="text-sm text-muted-foreground">目前沒有已入庫的包裹可以集運</p>
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={onClose}>{t("取消")}</Button>
              <Button disabled={selectedPkgIds.length === 0} onClick={() => setStep("recipient")}>
                下一步 <ArrowRight className="h-4 w-4 ml-1" />
              </Button>
            </div>
          </div>
        )}

        {/* Step 2: Recipient Info */}
        {step === "recipient" && (
          <div className="space-y-4">
            <h3 className="font-semibold flex items-center gap-2">
              <Truck className="h-4 w-4 text-primary" />
              收件人資訊
            </h3>

            {(recipients as Recipient[] | undefined)?.length && (
              <div>
                <Label className="text-xs text-muted-foreground">快速填入常用收件人</Label>
                <select className="w-full border rounded-md px-3 py-2 text-sm bg-background mt-1" onChange={(e) => {
                  if (e.target.value) fillFromRecipient(e.target.value);
                }}>
                  <option value="">選擇常用收件人...</option>
                  {(recipients as Recipient[]).map((r: Recipient) => (
                    <option key={r.id} value={r.id}>{r.name} - {r.phone}</option>
                  ))}
                </select>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>收件人姓名 *</Label>
                <Input value={recipientData.recipientName} onChange={(e) => setRecipientData(prev => ({ ...prev, recipientName: e.target.value }))} required />
              </div>
              <div>
                <Label>電話 *</Label>
                <Input value={recipientData.phone} onChange={(e) => setRecipientData(prev => ({ ...prev, phone: e.target.value }))} required />
              </div>
            </div>
            <div>
              <Label>身分證字號 *</Label>
              <Input value={recipientData.idNumber} onChange={(e) => setRecipientData(prev => ({ ...prev, idNumber: e.target.value }))} placeholder="A123456789" required />
            </div>
            <div>
              <Label className="flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5" />
                收件地址 * <span className="text-xs text-muted-foreground font-normal">（自動判別偏遠地區）</span>
              </Label>
              <div className="relative mt-1">
                <Textarea
                  value={recipientData.shippingAddress}
                  placeholder="請輸入完整地址，例如：花蓮縣壽豐鄉志學村..."
                  onChange={(e) => handleAddressChange(e.target.value)}
                  required
                />
                {shipAddrDetecting && (
                  <Loader2 className="absolute right-2 top-2 h-4 w-4 animate-spin text-muted-foreground" />
                )}
              </div>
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
            <div className="rounded-lg border border-blue-100 bg-blue-50/60 p-3 space-y-3">
              <p className="text-sm font-medium text-blue-900">企業發票資料（自然人免填）</p>
              <p className="text-xs text-blue-800">只有需要開立公司發票時才填寫；統一編號須為 8 碼數字，並需同時填寫公司抬頭。</p>
              <div className="grid grid-cols-2 gap-3">
                <div><Label>公司統一編號</Label><Input value={recipientData.taxId} inputMode="numeric" maxLength={8} placeholder="8 碼（選填）" onChange={(e) => setRecipientData(prev => ({ ...prev, taxId: e.target.value }))} /></div>
                <div><Label>公司發票抬頭</Label><Input value={recipientData.invoiceTitle} placeholder="企業選填" onChange={(e) => setRecipientData(prev => ({ ...prev, invoiceTitle: e.target.value }))} /></div>
              </div>
            </div>

            {/* Additional Services */}
            <div className="border rounded-lg p-4 space-y-3">
              <h3 className="font-semibold text-sm">附加服務（選填）</h3>
              <div className="space-y-2">
                {dynamicServiceItems.length === 0 ? (
                  <p className="text-sm text-muted-foreground text-center py-4">目前無可選附加服務，請聯繫客服</p>
                ) : dynamicServiceItems.map((svc: any) => (
                  <div key={svc.id} className="border rounded p-3 space-y-2">
                    <label className="flex items-start gap-2 cursor-pointer">
                      <Checkbox
                        className="mt-0.5"
                        checked={selectedServices[svc.id]?.selected || false}
                        onCheckedChange={() => setSelectedServices(prev => ({
                          ...prev,
                          [svc.id]: { selected: !prev[svc.id]?.selected, note: prev[svc.id]?.note || "" },
                        }))}
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-medium">{svc.name}</span>
                          {svc.price > 0 ? (
                            <span className="text-xs font-semibold text-primary bg-primary/10 px-1.5 py-0.5 rounded">+NT$ {svc.price.toLocaleString()}</span>
                          ) : (
                            <span className="text-xs text-amber-600 bg-amber-50 px-1.5 py-0.5 rounded">需另行報價</span>
                          )}
                        </div>
                        {svc.description && svc.description !== `NT$ ${svc.price}` && (
                          <p className="text-xs text-muted-foreground mt-0.5">{svc.description}</p>
                        )}
                      </div>
                    </label>
                    {svc.remark && (
                      <div className="flex items-start gap-2 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
                        <span className="text-amber-500 mt-0.5 flex-shrink-0">⚠️</span>
                        <p className="text-xs text-amber-800 leading-relaxed">{svc.remark}</p>
                      </div>
                    )}
                    {selectedServices[svc.id]?.selected && (
                      <Input
                        className="mt-1"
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

            <div><Label>{t("備註")}</Label><Textarea value={recipientData.note} onChange={(e) => setRecipientData(prev => ({ ...prev, note: e.target.value }))} placeholder="其他需求或注意事項" /></div>

            <div className="flex justify-between gap-2 pt-2">
              <Button variant="outline" onClick={() => setStep("packages")}>
                <ArrowLeft className="h-4 w-4 mr-1" /> 上一步
              </Button>
              <Button onClick={goToPreview} disabled={previewMutation.isPending}>
                {previewMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Calculator className="h-4 w-4 mr-1" />}
                預覽費用 <ArrowRight className="h-4 w-4 ml-1" />
              </Button>
            </div>
          </div>
        )}

        {/* Step 3: Cost Preview */}
        {step === "preview" && preview && packingPending && <SeaExpressPendingCreate busy={createMutation.isPending} onBack={() => setStep("recipient")} onCreate={handleSubmit} />}
        {step === "preview" && preview && !packingPending && (
          <div className="space-y-4">
            <h3 className="font-semibold flex items-center gap-2">
              <Calculator className="h-4 w-4 text-primary" />
              費用預覽
            </h3>

            {/* Detailed Breakdown per package */}
            <div className="border rounded-lg divide-y">
              <div className="p-4">
                <h4 className="text-sm font-medium mb-3 flex items-center gap-1.5">
                  <Package className="h-4 w-4 text-muted-foreground" />
                  逐件包裹運費明細
                </h4>
                <div className="space-y-3">
                  {preview.breakdown?.packages?.map((pkg: any, i: number) => (
                    <div key={i} className="bg-muted/30 rounded-lg p-3 space-y-1.5">
                      <div className="flex justify-between items-start">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-medium text-sm">{pkg.productName || "未命名商品"}</span>
                            {pkg.boxIndex && <span className="text-xs bg-blue-100 text-blue-700 px-1.5 py-0.5 rounded">第{pkg.boxIndex}箱</span>}
                          </div>
                          {pkg.trackingNumber && (
                            <p className="text-xs text-muted-foreground font-mono mt-0.5">物流編號：{pkg.trackingNumber}</p>
                          )}
                        </div>
                        <span className="font-mono font-bold text-sm ml-2">NT$ {(pkg.rawFee ?? pkg.finalFee ?? 0).toLocaleString()}</span>
                      </div>
                      <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                        {pkg.type && <div><span className="text-muted-foreground">品類：</span><span className="font-medium">{billingCategoryLabel(pkg.type)}</span></div>}
                        {pkg.dims && <div><span className="text-muted-foreground">尺寸：</span><span className="font-mono">{pkg.dims}</span></div>}
                        {pkg.weight && <div><span className="text-muted-foreground">重量：</span><span className="font-mono">{pkg.weight}</span></div>}
                        {pkg.cai != null && <div><span className="text-muted-foreground">材積：</span><span className="font-mono">{pkg.cai} 材</span></div>}
                        {pkg.calcMethod && (
                          <div className="col-span-2">
                            <span className="text-muted-foreground">計費方式：</span>
                            <span className={`font-medium ${pkg.calcMethod === "材積計費" ? "text-orange-600" : "text-blue-600"}`}>{pkg.calcMethod}</span>
                            {pkg.appliedRate && <span className="text-muted-foreground ml-1">（費率 NT${pkg.appliedRate}/{pkg.calcMethod === "材積計費" ? "材" : "kg"}）</span>}
                          </div>
                        )}
                        {pkg.notes && <div className="col-span-2 text-amber-600">⚠ {pkg.notes}</div>}
                        {pkg.note && <div className="col-span-2 text-muted-foreground italic">{pkg.note}</div>}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Subtotal */}
              <div className="p-4 space-y-2">
                <div className="flex justify-between text-sm font-medium">
                  <span>包裹運費小計</span>
                  <span className="font-mono">NT$ {(preview.breakdown?.subtotal ?? 0).toLocaleString()}</span>
                </div>
                {preview.breakdown?.surcharges?.map((s: any, i: number) => (
                  <div key={i} className="flex justify-between text-sm">
                    <span className={s.amount < 0 ? "text-green-600" : "text-muted-foreground"}>
                      {s.name}
                      {s.reason && <span className="text-xs ml-1 opacity-70">（{s.reason}）</span>}
                    </span>
                    <span className={`font-mono ${s.amount < 0 ? "text-green-600" : ""}`}>
                      {s.amount < 0 ? "-" : "+"}NT$ {Math.abs(s.amount).toLocaleString()}
                    </span>
                  </div>
                ))}
                {preview.breakdown?.levelInfo?.savedAmount > 0 && (
                  <div className="flex justify-between text-sm text-green-600">
                    <span>會員等級折扣</span>
                    <span className="font-mono">-NT$ {preview.breakdown.levelInfo.savedAmount.toLocaleString()}</span>
                  </div>
                )}
              </div>

              {/* Total */}
              <div className="p-4 bg-primary/5">
                <div className="flex justify-between items-center">
                  <span className="font-semibold">{t("應付金額")}</span>
                  <span className="text-xl font-bold text-primary">{preview.totalCost == null ? "待打包核對（尚無報價）" : `NT$ ${preview.totalCost.toLocaleString()}`}</span>
                </div>
              </div>
            </div>

            {/* Selected Additional Services */}
            {(() => {
              const selectedSvcList = dynamicServiceItems.filter((svc: any) => selectedServices[svc.id]?.selected);
              if (selectedSvcList.length === 0) return null;
              return (
                <div className="border rounded-lg overflow-hidden">
                  <div className="px-4 py-2.5 bg-muted/30 border-b">
                    <h4 className="text-sm font-medium flex items-center gap-1.5">
                      <span className="text-base">🔧</span> 已選附加服務
                    </h4>
                  </div>
                  <div className="divide-y">
                    {selectedSvcList.map((svc: any) => {
                      const userNote = selectedServices[svc.id]?.note;
                      return (
                        <div key={svc.id} className="p-3 space-y-1.5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex-1 min-w-0">
                              <span className="text-sm font-medium">{svc.name}</span>
                              {svc.description && svc.description !== `NT$ ${svc.price}` && (
                                <p className="text-xs text-muted-foreground mt-0.5">{svc.description}</p>
                              )}
                            </div>
                            <span className="text-sm font-mono font-semibold flex-shrink-0">
                              {svc.price > 0 ? `+NT$ ${svc.price.toLocaleString()}` : <span className="text-amber-600 text-xs">另行報價</span>}
                            </span>
                          </div>
                          {svc.remark && (
                            <div className="flex items-start gap-2 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 rounded-md px-3 py-2">
                              <span className="text-amber-500 flex-shrink-0">⚠️</span>
                              <p className="text-xs text-amber-800 dark:text-amber-300 leading-relaxed">{svc.remark}</p>
                            </div>
                          )}
                          {userNote && (
                            <p className="text-xs text-muted-foreground bg-muted/40 rounded px-2 py-1">備註：{userNote}</p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })()}

            {/* Pricing Explanation */}
            <div className="bg-muted/30 rounded-lg p-3 text-xs text-muted-foreground space-y-1">
              <p className="font-medium text-foreground text-xs mb-1.5">📋 計費說明</p>
              <p>• 每件包裹依「材積重量」與「實際重量」取較高者計費，確保公平計算。</p>
              <p>• 材積計算公式：長(cm) × 寬(cm) × 高(cm) ÷ 28,317 = 材數</p>
              <p>• 偏遠地區附加費依派送地址自動判別，以實際材積(CBM)計算。偏遠地區費用僅供參考，實際派送依客服提供為準。</p>
              <p>• 超重（單箱 ≥100kg）或超長（單邊 ≥300cm）將加收附加費。</p>
              <p>• 單筆低消：未達最低消費金額時，補足至低消金額。</p>
            </div>

            {/* Physical stats */}
            <div className="grid grid-cols-3 gap-3">
              <div className="text-center p-3 bg-muted/50 rounded-lg">
                <p className="text-lg font-bold">{preview.totalActualWeight} kg</p>
                <p className="text-xs text-muted-foreground">總重量</p>
              </div>
              <div className="text-center p-3 bg-muted/50 rounded-lg">
                <p className="text-lg font-bold">{preview.totalVolumetricCai} 材</p>
                <p className="text-xs text-muted-foreground">總材積</p>
              </div>
              <div className="text-center p-3 bg-muted/50 rounded-lg">
                <p className="text-lg font-bold">{preview.packageCount} 件</p>
                <p className="text-xs text-muted-foreground">包裹數</p>
              </div>
            </div>

            <div className="flex justify-between gap-2 pt-2">
              <Button variant="outline" onClick={() => setStep("recipient")}>
                <ArrowLeft className="h-4 w-4 mr-1" /> 上一步
              </Button>
              <Button onClick={() => setStep("confirm")}>
                確認付款 <ArrowRight className="h-4 w-4 ml-1" />
              </Button>
            </div>
          </div>
        )}

        {/* Step 4: Confirm & Pay */}
        {step === "confirm" && preview && !packingPending && (
          <div className="space-y-4">
            <h3 className="font-semibold flex items-center gap-2">
              <Wallet className="h-4 w-4 text-primary" />
              確認付款
            </h3>

            {/* Points Redemption */}
            {preview.availablePoints > 0 && maxRedeemablePoints > 0 && (
              <div className="border rounded-lg p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-medium flex items-center gap-1.5">
                    <Coins className="h-4 w-4 text-amber-500" />
                    積分折抵
                  </h4>
                  <span className="text-xs text-muted-foreground">
                    可用積分：{preview.availablePoints.toLocaleString()} 點
                  </span>
                </div>
                <Slider
                  value={[usePoints]}
                  onValueChange={([v]) => setUsePoints(v)}
                  max={maxRedeemablePoints}
                  step={1}
                  className="w-full"
                />
                <div className="flex justify-between text-sm">
                  <span>使用 {usePoints} 點</span>
                  <span className="text-green-600 font-medium">
                    折抵 NT$ {Math.floor(usePoints * (preview.pointsToCashRate || 1)).toLocaleString()}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">
                  最多可折抵訂單金額的 {Math.round((preview.maxRedeemPercent || 0.5) * 100)}%
                </p>
              </div>
            )}

            {/* Payment Method */}
            <div className="border rounded-lg p-4 space-y-3">
              <h4 className="text-sm font-medium">選擇付款方式</h4>
              <div className="grid grid-cols-2 gap-2">
                {/* Bank Transfer */}
                <button type="button"
                  className={`border rounded-lg p-3 text-center text-sm transition-all ${paymentMethod === "TRANSFER" ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:border-primary/50"}`}
                  onClick={() => setPaymentMethod("TRANSFER")}>
                  <CreditCard className="h-5 w-5 mx-auto mb-1" />
                  銀行轉帳
                  <p className="text-xs text-muted-foreground mt-1">需上傳付款憑證</p>
                </button>
                {/* Wallet */}
                {walletEnabled && (
                  <button type="button"
                    className={`border rounded-lg p-3 text-center text-sm transition-all ${paymentMethod === "WALLET" ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:border-primary/50"}`}
                    onClick={() => setPaymentMethod("WALLET")}>
                    <Wallet className="h-5 w-5 mx-auto mb-1" />
                    錢包付款
                    <p className="text-xs text-muted-foreground mt-1">餘額：NT$ {walletBalance.toLocaleString()}</p>
                  </button>
                )}
                {/* ECPay Credit */}
                {ecpayEnabled && <button type="button"
                  className={`border rounded-lg p-3 text-center text-sm transition-all ${paymentMethod === "ECPAY_CREDIT" ? "border-green-500 bg-green-50 ring-1 ring-green-500" : "hover:border-green-400/50"}`}
                  onClick={() => setPaymentMethod("ECPAY_CREDIT")}>
                  <Smartphone className="h-5 w-5 mx-auto mb-1 text-green-600" />
                  信用卡付款
                  <p className="text-xs text-muted-foreground mt-1">綠界線上刷卡</p>
                </button>}
                {/* ECPay ATM */}
                {ecpayEnabled && <button type="button"
                  className={`border rounded-lg p-3 text-center text-sm transition-all ${paymentMethod === "ECPAY_ATM" ? "border-green-500 bg-green-50 ring-1 ring-green-500" : "hover:border-green-400/50"}`}
                  onClick={() => setPaymentMethod("ECPAY_ATM")}>
                  <CreditCard className="h-5 w-5 mx-auto mb-1 text-green-600" />
                  ATM 轉帳
                  <p className="text-xs text-muted-foreground mt-1">綠界虛擬帳號</p>
                </button>}
                {/* ECPay CVS */}
                {ecpayEnabled && <button type="button"
                  className={`col-span-2 border rounded-lg p-3 text-center text-sm transition-all ${paymentMethod === "ECPAY_CVS" ? "border-green-500 bg-green-50 ring-1 ring-green-500" : "hover:border-green-400/50"}`}
                  onClick={() => setPaymentMethod("ECPAY_CVS")}>
                  <Smartphone className="h-5 w-5 mx-auto mb-1 text-green-600" />
                  超商代碼 (綠界)
                  <p className="text-xs text-muted-foreground mt-1">7-11 / 全家 / 萊爾富 / OK 超商</p>
                </button>}
                {/* NewebPay Credit */}
                {newebpayEnabled && <button type="button"
                  className={`border rounded-lg p-3 text-center text-sm transition-all ${paymentMethod === "NEWEBPAY_CREDIT" ? "border-blue-500 bg-blue-50 ring-1 ring-blue-500" : "hover:border-blue-400/50"}`}
                  onClick={() => setPaymentMethod("NEWEBPAY_CREDIT")}>
                  <CreditCard className="h-5 w-5 mx-auto mb-1 text-blue-600" />
                  信用卡 (藍新)
                  <p className="text-xs text-muted-foreground mt-1">藍新金流線上刷卡</p>
                </button>}
                {/* NewebPay VACC 和 CVS 已隱藏，僅開放信用卡付款 */}
                {/* Sinopac Credit */}
                {sinopacEnabled && <button type="button"
                  className={`border rounded-lg p-3 text-center text-sm transition-all ${paymentMethod === "SINOPAC_CREDIT" ? "border-purple-500 bg-purple-50 ring-1 ring-purple-500" : "hover:border-purple-400/50"}`}
                  onClick={() => setPaymentMethod("SINOPAC_CREDIT")}>
                  <CreditCard className="h-5 w-5 mx-auto mb-1 text-purple-600" />
                  信用卡 (豐收款)
                  <p className="text-xs text-muted-foreground mt-1">永豐銀行線上刷卡</p>
                </button>}
                {/* Sinopac VACC */}
                {sinopacEnabled && <button type="button"
                  className={`border rounded-lg p-3 text-center text-sm transition-all ${paymentMethod === "SINOPAC_VACC" ? "border-purple-500 bg-purple-50 ring-1 ring-purple-500" : "hover:border-purple-400/50"}`}
                  onClick={() => setPaymentMethod("SINOPAC_VACC")}>
                  <Landmark className="h-5 w-5 mx-auto mb-1 text-purple-600" />
                  ATM 轉帳 (豐收款)
                  <p className="text-xs text-muted-foreground mt-1">永豐虛擬帳號轉帳</p>
                </button>}
              </div>

              {/* Wallet insufficient */}
              {paymentMethod === "WALLET" && finalPayable > walletBalance && (
                <p className="text-xs text-red-500">錢包餘額不足，請先儲值或選擇其他付款方式</p>
              )}

              {/* Bank Transfer Info with Copy */}
              {paymentMethod === "TRANSFER" && (
                <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 text-sm space-y-2">
                  <p className="font-semibold text-blue-700 text-xs flex items-center gap-1">
                    <CreditCard className="h-3.5 w-3.5" />請轉帳至以下帳戶
                  </p>
                  {bankInfo ? (
                    <div className="space-y-2">
                      {[
                        { label: "銀行", value: bankInfo.bankName, field: "bankName" },
                        { label: "分行", value: bankInfo.branch, field: "branch" },
                        { label: "帳號", value: bankInfo.account, field: "account", mono: true, bold: true },
                        { label: "戶名", value: bankInfo.holder, field: "holder" },
                        { label: "SWIFT", value: bankInfo.swiftCode, field: "swiftCode", mono: true },
                      ].filter(f => f.value).map(f => (
                        <div key={f.field} className="flex justify-between items-center text-xs">
                          <span className="text-muted-foreground">{f.label}</span>
                          <div className="flex items-center gap-1.5">
                            <span className={`${f.mono ? "font-mono" : ""} ${f.bold ? "font-bold tracking-wider" : "font-medium"}`}>{f.value}</span>
                            <button
                              type="button"
                              onClick={() => copyToClipboard(f.value!, f.label)}
                              className="p-0.5 rounded hover:bg-blue-200 transition-colors text-blue-600"
                              title={`複製${f.label}`}
                            >
                              {copiedField === f.label ? <Check className="h-3 w-3 text-green-600" /> : <Copy className="h-3 w-3" />}
                            </button>
                          </div>
                        </div>
                      ))}
                      {bankInfo.account && (
                        <button
                          type="button"
                          onClick={() => {
                            const info = [
                              bankInfo.bankName && `銀行：${bankInfo.bankName}`,
                              bankInfo.branch && `分行：${bankInfo.branch}`,
                              bankInfo.account && `帳號：${bankInfo.account}`,
                              bankInfo.holder && `戶名：${bankInfo.holder}`,
                            ].filter(Boolean).join("\n");
                            copyToClipboard(info, "全部銀行資訊");
                          }}
                          className="w-full mt-1 py-1.5 px-3 text-xs bg-blue-600 text-white rounded hover:bg-blue-700 transition-colors flex items-center justify-center gap-1.5"
                        >
                          {copiedField === "全部銀行資訊" ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                          一鍵複製全部銀行資訊
                        </button>
                      )}
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground">請聯繫客服取得收款帳號資訊</p>
                  )}
                  <p className="text-xs text-blue-600">轉帳完成後，請在下方上傳轉帳憑證，管理員審核後將確認訂單</p>
                </div>
              )}

              {/* ECPay Info */}
              {["ECPAY_CREDIT", "ECPAY_ATM", "ECPAY_CVS"].includes(paymentMethod) && (
                <div className="bg-green-50 border border-green-200 rounded-lg p-3 text-xs space-y-1.5">
                  <p className="font-semibold text-green-700 flex items-center gap-1">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    綠界科技安全支付
                  </p>
                  {paymentMethod === "ECPAY_CREDIT" && <p className="text-green-600">點擊「前往付款」後將跳轉至綠界信用卡付款頁面，支援 VISA / MasterCard / JCB，可分期付款。</p>}
                  {paymentMethod === "ECPAY_ATM" && <p className="text-green-600">系統將產生虛擬帳號，請於 3 天內至任意 ATM 轉帳，付款後自動確認。</p>}
                  {paymentMethod === "ECPAY_CVS" && <p className="text-green-600">系統將產生超商繳費代碼，可至 7-11、全家、萊爾富、OK 超商繳費，有效期 3 天。</p>}
                  <p className="text-green-600">⚡ 付款完成後系統自動確認，無需上傳憑證。</p>
                </div>
              )}

              {/* NewebPay Info */}
              {["NEWEBPAY_CREDIT", "NEWEBPAY_VACC", "NEWEBPAY_CVS"].includes(paymentMethod) && (
                <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 text-xs space-y-1.5">
                  <p className="font-semibold text-blue-700 flex items-center gap-1">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    藍新金流安全支付
                  </p>
                  {paymentMethod === "NEWEBPAY_CREDIT" && <p className="text-blue-600">點擊「前往付款」後將跳轉至藍新金流信用卡付款頁面，支援 VISA / MasterCard / JCB。</p>}
                  {paymentMethod === "NEWEBPAY_VACC" && <p className="text-blue-600">系統將產生虛擬帳號，請於 3 天內至任意 ATM 轉帳，付款後自動確認。</p>}
                  {paymentMethod === "NEWEBPAY_CVS" && <p className="text-blue-600">系統將產生超商繳費代碼，可至 7-11、全家、萊爾富、OK 超商繳費，有效期 3 天。</p>}
                  <p className="text-blue-600">⚡ 付款完成後系統自動確認，無需上傳憑證。</p>
                </div>
              )}

              {/* Sinopac Info */}
              {["SINOPAC_CREDIT", "SINOPAC_VACC"].includes(paymentMethod) && (
                <div className="bg-purple-50 border border-purple-200 rounded-lg p-3 text-xs space-y-1.5">
                  <p className="font-semibold text-purple-700 flex items-center gap-1">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    永豐銀行豐收款安全支付
                  </p>
                  {paymentMethod === "SINOPAC_CREDIT" && <p className="text-purple-600">點擊「前往付款」後將跳轉至永豐銀行豐收款信用卡付款頁面，支援 VISA / MasterCard / JCB。</p>}
                  {paymentMethod === "SINOPAC_VACC" && <p className="text-purple-600">系統將產生永豐虛擬帳號，請於指定期限內至任意 ATM 轉帳，付款後自動確認。</p>}
                  <p className="text-purple-600">⚡ 付款完成後系統自動確認，無需上傳憑證。</p>
                </div>
              )}
            </div>

            {/* Order Summary */}
            <div className="border rounded-lg p-4 bg-muted/30 space-y-2">
              <h4 className="text-sm font-medium">訂單摘要</h4>
              <div className="flex justify-between text-sm">
                <span>運費</span>
                <span className="font-mono">{preview.totalCost == null ? "待打包核對（尚無報價）" : `NT$ ${preview.totalCost.toLocaleString()}`}</span>
              </div>
              {usePoints > 0 && (
                <div className="flex justify-between text-sm text-green-600">
                  <span>積分折抄</span>
                  <span className="font-mono">-NT$ {Math.floor(usePoints * (preview.pointsToCashRate || 1)).toLocaleString()}</span>
                </div>
              )}
              {paymentGatewaySurcharge > 0 && (
                <div className="flex justify-between text-sm text-orange-600">
                  <span>
                    {isNewebpayPayment ? "藍新金流" : isSinopacPayment ? "豐收款" : "綠界"}手續費
                    <span className="text-xs text-muted-foreground ml-1">({(activeShipmentFeeRate * 100).toFixed(0)}%)</span>
                  </span>
                  <span className="font-mono">+NT$ {paymentGatewaySurcharge.toLocaleString()}</span>
                </div>
              )}
              <div className="flex justify-between text-base font-bold border-t pt-2 mt-2">
                <span>實付金額</span>
                <span className="text-primary">NT$ {totalPayableWithFee.toLocaleString()}</span>
              </div>
            </div>

            <div className="flex justify-between gap-2 pt-2">
              <Button variant="outline" onClick={() => setStep("preview")}>
                <ArrowLeft className="h-4 w-4 mr-1" /> 上一步
              </Button>
              <Button
                onClick={handleSubmit}
                disabled={createMutation.isPending || (paymentMethod === "WALLET" && finalPayable > walletBalance)}
                className={["ECPAY_CREDIT", "ECPAY_ATM", "ECPAY_CVS"].includes(paymentMethod) ? "bg-green-600 hover:bg-green-700" : ["NEWEBPAY_CREDIT", "NEWEBPAY_VACC", "NEWEBPAY_CVS"].includes(paymentMethod) ? "bg-blue-600 hover:bg-blue-700" : ["SINOPAC_CREDIT", "SINOPAC_VACC"].includes(paymentMethod) ? "bg-purple-600 hover:bg-purple-700" : ""}
              >
                {createMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
                {paymentMethod === "WALLET" ? "確認付款並提交" :
                 ["ECPAY_CREDIT", "ECPAY_ATM", "ECPAY_CVS"].includes(paymentMethod) ? "前往綠界付款" :
                 ["NEWEBPAY_CREDIT", "NEWEBPAY_VACC", "NEWEBPAY_CVS"].includes(paymentMethod) ? "前往藍新付款" :
                 ["SINOPAC_CREDIT", "SINOPAC_VACC"].includes(paymentMethod) ? "前往豐收款付款" :
                 "提交訂單"}
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Proof Upload Section with Preview ───
function ProofUploadSection({ detail, proofInputRef, proofUploading, onUploadProof }: {
  detail: ShipmentDetail; proofInputRef: React.RefObject<HTMLInputElement | null>; proofUploading: boolean; onUploadProof: (id: number) => void;
}) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string>("");

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = (ev) => setPreviewUrl(ev.target?.result as string);
    reader.readAsDataURL(file);
  };

  return (
    <div className="border rounded-lg p-4 border-amber-200 bg-amber-50 space-y-3">
      <h4 className="font-medium text-sm text-amber-700">上傳付款憑證</h4>
      <p className="text-xs text-muted-foreground">請上傳轉帳截圖或存款證明，管理員審核後將更新集運單狀態</p>

      {/* File picker */}
      <div className="flex items-center gap-2">
        <input
          type="file"
          ref={proofInputRef}
          accept="image/*"
          className="hidden"
          onChange={handleFileChange}
        />
        <button
          type="button"
          onClick={() => proofInputRef.current?.click()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium bg-amber-500 hover:bg-amber-600 text-white rounded-md transition-colors cursor-pointer"
        >
          <Upload className="h-4 w-4" />
          選擇憑證檔案
        </button>
        {fileName && <span className="text-xs text-muted-foreground truncate max-w-[160px]">{fileName}</span>}
      </div>

      {/* Image preview */}
      {previewUrl && (
        <div className="relative">
          <p className="text-xs font-medium text-amber-700 mb-1.5">預覽：</p>
          <img
            src={previewUrl}
            alt="付款憑證預覽"
            className="max-w-full max-h-48 rounded-lg border border-amber-200 object-contain bg-white"
          />
        </div>
      )}

      <Button
        size="sm"
        onClick={() => onUploadProof(detail.id)}
        disabled={proofUploading || !previewUrl}
        className="bg-amber-600 hover:bg-amber-700 text-white"
      >
        {proofUploading ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Upload className="h-4 w-4 mr-1" />}
        {proofUploading ? "上傳中..." : "確認上傳憑證"}
      </Button>
    </div>
  );
}

// ─── Shipment Detail Component ───
function ShipmentDetail({ detail, proofInputRef, proofUploading, onUploadProof }: {
  detail: ShipmentDetail; proofInputRef: React.RefObject<HTMLInputElement | null>; proofUploading: boolean; onUploadProof: (id: number) => void;
}) {
  const { t } = useLanguage();
  const shipmentBoxNoFor = (packageId: number, sourceBoxNumber: number) => detail.shipmentBoxes?.find((box) => box.packageId === packageId && box.sourceBoxNumber === sourceBoxNumber)?.shipmentBoxNo;
  const [retryConfirmOpen, setRetryConfirmOpen] = useState(false);
  const [retryType, setRetryType] = useState<"ecpay" | "newebpay" | null>(null);
  const [pdfGenerating, setPdfGenerating] = useState(false);
  const pdfContentRef = useRef<HTMLDivElement>(null);

  const handleRetryClick = (type: "ecpay" | "newebpay") => {
    setRetryType(type);
    setRetryConfirmOpen(true);
  };

  const handleRetryConfirm = () => {
    setRetryConfirmOpen(false);
    if (retryType === "ecpay") {
      retryEcpayMutation.mutate({ shipmentId: detail.id, origin: window.location.origin });
    } else if (retryType === "newebpay") {
      retryNewebpayMutation.mutate({ shipmentId: detail.id, origin: window.location.origin });
    }
  };

  const handleCopyVirtualAccount = async () => {
    const virtualAccount = (detail as any).sinopacInfo?.vAccount;
    if (!virtualAccount) {
      toast.error("目前沒有可複製的虛擬帳號");
      return;
    }
    try {
      await navigator.clipboard.writeText(virtualAccount);
      toast.success("虛擬帳號已複製");
    } catch {
      toast.error("無法複製帳號，請長按或手動選取後複製");
    }
  };

  const handleDownloadFeePdf = async () => {
    const content = pdfContentRef.current;
    if (!content || pdfGenerating) return;
    setPdfGenerating(true);
    try {
      const canvas = await html2canvas(content, {
        backgroundColor: "#ffffff",
        scale: 2,
        useCORS: true,
        logging: false,
      });
      const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4", compress: true });
      const margin = 10;
      const contentWidth = 190;
      const pageContentHeight = 277;
      const imageHeight = (canvas.height * contentWidth) / canvas.width;
      const image = canvas.toDataURL("image/png");
      let renderedHeight = 0;
      while (renderedHeight < imageHeight) {
        if (renderedHeight > 0) pdf.addPage();
        pdf.addImage(image, "PNG", margin, margin - renderedHeight, contentWidth, imageHeight, undefined, "FAST");
        renderedHeight += pageContentHeight;
      }
      pdf.save(`${detail.shipmentNo}-費用明細.pdf`);
      toast.success("費用明細 PDF 已開始下載");
    } catch (error) {
      console.error("[shipment-pdf] Failed to generate fee statement", error);
      toast.error("PDF 產生失敗，請改用列印明細或稍後再試");
    } finally {
      setPdfGenerating(false);
    }
  };

  const handlePrintPdf = () => {
    const seaHtml = packingSnapshotHtml(detail.breakdownJson, detail.shipmentNo ?? `集運單 #${detail.id}`);
    if (seaHtml) {
      const seaWindow = window.open("", "_blank", "width=800,height=700");
      if (!seaWindow) { toast.error("無法開啟列印視窗"); return; }
      seaWindow.document.write(seaHtml.replaceAll("來源商品／入庫分箱不是最後出貨包，不逐來源商品加派送費；依歷史快照顯示，不依新設定回算。", "依最後打包的出貨包計費；已確認的費用不因新費率重新計算。").replaceAll("正式核對金額", "核對金額")); seaWindow.document.close(); seaWindow.focus(); setTimeout(() => seaWindow.print(), 300); return;
    }
    const bd = detail.breakdownJson;
    const pkgs = detail.packages ?? [];
    const win = window.open("", "_blank", "width=800,height=700");
    if (!win) { toast.error("無法開啟列印視窗，請允許彈出視窗"); return; }
    const pkgRows = pkgs.map((pkg: any, i: number) => {
      const bps = bd?.packages?.filter((bp: any) => bp.trackingNumber === pkg.trackingNumber) ?? [];
      if (bps.length > 1) {
        return bps.map((bp: any, bpIdx: number) => `
          <tr style="background:${bpIdx % 2 === 1 ? '#fafafa' : ''}">` +
          (bpIdx === 0 ? `<td rowspan="${bps.length}" style="border:1px solid #ccc;padding:4px 8px;text-align:center;vertical-align:middle">${i + 1}</td>` : '') +
          (bpIdx === 0 ? `<td rowspan="${bps.length}" style="border:1px solid #ccc;padding:4px 8px;font-family:monospace;font-size:11px;vertical-align:middle">${pkg.trackingNumber || '-'}</td>` : '') +
          (bpIdx === 0 ? `<td rowspan="${bps.length}" style="border:1px solid #ccc;padding:4px 8px;vertical-align:middle">${pkg.productName || '未命名'}</td>` : '') +
          `<td style="border:1px solid #ccc;padding:4px 8px;text-align:center">${pkg.quantity ?? 1}</td>` +
          `<td style="border:1px solid #ccc;padding:4px 8px;font-size:11px">${bp.shipmentBoxNo ? `${bp.shipmentBoxNo}<br/>` : ''}${bp.dims || '-'}</td>` +
          `<td style="border:1px solid #ccc;padding:4px 8px;text-align:center;font-size:11px">${bp.weight || '-'}</td>` +
          `<td style="border:1px solid #ccc;padding:4px 8px;font-size:11px">${bp.calcMethod || '-'}</td>` +
          `<td style="border:1px solid #ccc;padding:4px 8px;text-align:right;font-weight:600">${bp.rawFee != null ? 'NT$ ' + Number(bp.rawFee).toLocaleString() : '-'}</td>` +
          '</tr>'
        ).join('');
      }
      const bp = bps[0];
      return `<tr style="background:${i % 2 === 1 ? '#fafafa' : ''}">
        <td style="border:1px solid #ccc;padding:4px 8px;text-align:center">${i + 1}</td>
        <td style="border:1px solid #ccc;padding:4px 8px;font-family:monospace;font-size:11px">${pkg.trackingNumber || '-'}</td>
        <td style="border:1px solid #ccc;padding:4px 8px">${pkg.productName || '未命名'}</td>
        <td style="border:1px solid #ccc;padding:4px 8px;text-align:center">${pkg.quantity ?? 1}</td>
        <td style="border:1px solid #ccc;padding:4px 8px;font-size:11px">${bp?.shipmentBoxNo ? `${bp.shipmentBoxNo}<br/>` : ''}${bp?.dims || (pkg.arrivedBoxesJson?.[0] ? `${pkg.arrivedBoxesJson[0].length}×${pkg.arrivedBoxesJson[0].width}×${pkg.arrivedBoxesJson[0].height}` : '-')}</td>
        <td style="border:1px solid #ccc;padding:4px 8px;text-align:center;font-size:11px">${bp?.weight || (pkg.arrivedBoxesJson?.[0]?.weight ? pkg.arrivedBoxesJson[0].weight + ' kg' : '-')}</td>
        <td style="border:1px solid #ccc;padding:4px 8px;font-size:11px">${bp?.calcMethod || '-'}</td>
        <td style="border:1px solid #ccc;padding:4px 8px;text-align:right;font-weight:600">${bp?.rawFee != null ? 'NT$ ' + Number(bp.rawFee).toLocaleString() : (pkg.totalCalculatedFee != null ? 'NT$ ' + Number(pkg.totalCalculatedFee).toLocaleString() : '-')}</td>
      </tr>`;
    }).join('');
    const surchargeRows = bd?.surcharges?.map((s: any) => `<tr><td colspan="7" style="border:1px solid #ccc;padding:4px 8px;${s.amount < 0 ? 'color:#16a34a' : ''}">${s.name}</td><td style="border:1px solid #ccc;padding:4px 8px;text-align:right;font-weight:600;${s.amount < 0 ? 'color:#16a34a' : ''}">${s.amount < 0 ? '-' : '+'}NT$ ${Math.abs(s.amount).toLocaleString()}</td></tr>`).join('') ?? '';
    win.document.write(`<!DOCTYPE html><html><head><title>費用明細 - ${detail.shipmentNo}</title>
      <style>
        body{font-family:"Noto Sans TC","Microsoft JhengHei",sans-serif;padding:20px;color:#111;font-size:13px}
        table{width:100%;border-collapse:collapse;margin:8px 0}
        th{border:1px solid #333;padding:5px 8px;background:#e8e8e8;font-weight:700;font-size:12px}
        h1{font-size:18px;text-align:center;margin-bottom:4px}
        h2{font-size:13px;margin:12px 0 6px;background:#333;color:#fff;padding:3px 8px}
        .total-row{background:#fff3cd;font-weight:700;font-size:14px;color:#c00}
        @media print{body{padding:10px}}
      </style></head><body>
      <div style="text-align:center;border-bottom:2px solid #333;padding-bottom:8px;margin-bottom:12px">
        <div style="display:flex;align-items:center;justify-content:center;gap:8px;margin-bottom:4px">
          <img src="https://d2xsxph8kpxj0f.cloudfront.net/310519663310428667/guJA2aMrDmZE25QiduQWua/piggy-logo_b4776173.png" alt="小跑豬" style="height:32px;width:auto;object-fit:contain" />
          <h1>小跑豬物流 — 費用明細</h1>
        </div>
        <div style="display:flex;justify-content:space-between;font-size:11px;color:#555;margin-top:4px">
          <span>集運單號：<strong>${detail.shipmentNo}</strong></span>
          <span>收件人：${detail.recipientName}</span>
          <span>列印日期：${new Date().toLocaleDateString('zh-TW')}</span>
        </div>
      </div>
      <h2>▌ 包裹明細（共 ${pkgs.length} 件）</h2>
      <table><thead><tr>
        <th style="width:28px;text-align:center">#</th>
        <th style="width:130px">物流編號</th>
        <th>品名</th>
        <th style="width:40px;text-align:center">{t("數量")}</th>
        <th style="width:110px">尺寸 (cm)</th>
        <th style="width:55px;text-align:center">{t("重量")}</th>
        <th style="width:65px">計費方式</th>
        <th style="width:80px;text-align:right">費用</th>
      </tr></thead><tbody>${pkgRows}${surchargeRows}</tbody></table>
      <h2>▌ 費用明細</h2>
      <table style="width:55%;margin-left:auto"><tbody>
        ${bd?.baseFreight != null ? `<tr><td style="border:1px solid #ccc;padding:4px 8px;background:#f5f5f5;font-weight:600">基本運費</td><td style="border:1px solid #ccc;padding:4px 8px;text-align:right">NT$ ${Number(bd.baseFreight).toLocaleString()}</td></tr>` : ''}
        ${bd?.deliveryFee != null && bd.deliveryFee > 0 ? `<tr><td style="border:1px solid #ccc;padding:4px 8px;background:#f5f5f5;font-weight:600">配送費用</td><td style="border:1px solid #ccc;padding:4px 8px;text-align:right">NT$ ${Number(bd.deliveryFee).toLocaleString()}</td></tr>` : ''}
        ${bd?.additionalServicesFee != null && bd.additionalServicesFee > 0 ? `<tr><td style="border:1px solid #ccc;padding:4px 8px;background:#f5f5f5;font-weight:600">加值服務費</td><td style="border:1px solid #ccc;padding:4px 8px;text-align:right">NT$ ${Number(bd.additionalServicesFee).toLocaleString()}</td></tr>` : ''}
        ${bd?.totalCost != null ? `<tr style="border-top:2px solid #333"><td style="border:1px solid #ccc;padding:4px 8px;background:#f5f5f5;font-weight:600">小計</td><td style="border:1px solid #ccc;padding:4px 8px;text-align:right">NT$ ${Number(bd.totalCost).toLocaleString()}</td></tr>` : ''}
        ${bd?.pointsDiscount != null && bd.pointsDiscount > 0 ? `<tr><td style="border:1px solid #ccc;padding:4px 8px;background:#f5f5f5;font-weight:600;color:#16a34a">積分折抵</td><td style="border:1px solid #ccc;padding:4px 8px;text-align:right;color:#16a34a">-NT$ ${Number(bd.pointsDiscount).toLocaleString()}</td></tr>` : ''}
        ${(() => { const pmSurcharge = Number((detail as any).paymentSurcharge ?? 0); if (pmSurcharge <= 0) return ''; const pm = detail.paymentMethod ?? ''; const isNbp = ['NEWEBPAY_CREDIT','NEWEBPAY_VACC','NEWEBPAY_CVS'].includes(pm); const isEcp = ['ECPAY_CREDIT','ECPAY_ATM','ECPAY_CVS'].includes(pm); const label = isNbp ? '藍新金流手續費' : isEcp ? '綠界支付手續費' : '線上支付手續費'; return `<tr><td style="border:1px solid #ccc;padding:4px 8px;background:#fff7ed;font-weight:600;color:#c2410c">${label}</td><td style="border:1px solid #ccc;padding:4px 8px;text-align:right;color:#c2410c">+NT$ ${pmSurcharge.toLocaleString()}</td></tr>`; })()}
        ${(() => { const pmSurcharge = Number((detail as any).paymentSurcharge ?? 0); const base = bd?.finalPayable != null ? Number(bd.finalPayable) : (detail.totalCost ? Number(detail.totalCost) : null); if (base == null) return `<tr class="total-row"><td style="border:1px solid #ccc;padding:5px 8px;background:#fff3cd">實付金額</td><td style="border:1px solid #ccc;padding:5px 8px;text-align:right;font-size:15px;color:#c00;font-weight:700">待報價</td></tr>`; const total = base + pmSurcharge; return `<tr class="total-row"><td style="border:1px solid #ccc;padding:5px 8px;background:#fff3cd">實付金額</td><td style="border:1px solid #ccc;padding:5px 8px;text-align:right;font-size:15px;color:#c00;font-weight:700">NT$ ${total.toLocaleString()}</td></tr>`; })()}
      </tbody></table>
      <div style="margin-top:16px;font-size:10px;color:#888;text-align:center">本費用明細由系統自動產生，如有疑問請聯繫客服。</div>
    </body></html>`);
    win.document.close();
    win.focus();
    setTimeout(() => { win.print(); }, 300);
  };

  const retryNewebpayMutation = trpc.shipments.retryNewebpayPayment.useMutation({
    onSuccess: (result: any) => {
      if (result?.newebpayResult?.formHtml) {
        setTimeout(() => {
          const container = document.createElement("div");
          container.style.display = "none";
          const htmlWithoutScript = result.newebpayResult.formHtml.replace(/<script[\s\S]*?<\/script>/gi, "");
          container.innerHTML = htmlWithoutScript;
          document.body.appendChild(container);
          const form = container.querySelector("form") as HTMLFormElement | null;
          if (form) {
            form.submit();
          } else {
            document.body.removeChild(container);
            toast.error("藍新付款表單產生失敗，請聯繫客服");
          }
        }, 100);
      } else {
        toast.error("無法取得藍新付款連結，請聯繫客服");
      }
    },
    onError: (e) => toast.error(e.message),
  });

  const retryEcpayMutation = trpc.shipments.retryEcpayPayment.useMutation({
    onSuccess: (result: any) => {
      if (result?.ecpayResult?.formHtml) {
        const div = document.createElement("div");
        div.innerHTML = result.ecpayResult.formHtml;
        document.body.appendChild(div);
        const form = div.querySelector("form");
        if (form) {
          form.submit();
        } else {
          toast.error("綠界付款表單產生失敗，請聯繫客服");
        }
      } else {
        toast.error("無法取得付款連結，請聯繫客服");
      }
    },
    onError: (e) => toast.error(e.message),
  });

  return (
    <div className="space-y-5">
      <Timeline pending={readPackingSnapshot(detail.breakdownJson)?.pending} shipment={{ ...detail, statusEvents: (detail as ShipmentDetail & { statusEvents?: unknown }).statusEvents }} />
      <MemberShipmentCompletion key={detail.id} shipmentId={detail.id} shipmentNo={detail.shipmentNo} status={detail.status} />
      <SeaExpressShipmentSummary breakdown={detail.breakdownJson} />

      {/* Return reason */}
      {detail.status === "RETURNED" && detail.returnReason && (
        <div className="border border-red-200 rounded-lg p-4 bg-red-50">
          <h4 className="font-medium text-sm text-red-700 mb-1">退回原因</h4>
          <p className="text-sm text-red-600">{detail.returnReason}</p>
        </div>
      )}

      {/* Fee adjustment alert banner */}
      {detail.originalFee != null && Number(detail.originalFee) !== Number(detail.totalCost) && (
        <div className="border border-orange-300 rounded-lg p-4 bg-orange-50">
          <div className="flex items-start gap-2">
            <span className="text-orange-500 text-lg leading-none mt-0.5">⚠</span>
            <div className="flex-1">
              <h4 className="font-semibold text-sm text-orange-800 mb-1">費用已調整</h4>
              <div className="flex flex-wrap gap-4 text-sm">
                <div>
                  <span className="text-orange-600 text-xs">原始費用</span>
                  <p className="font-mono text-orange-700 line-through">NT$ {Number(detail.originalFee).toLocaleString()}</p>
                </div>
                <div>
                  <span className="text-orange-600 text-xs">調整後費用</span>
                  <p className="font-mono font-bold text-orange-900">NT$ {Number(detail.totalCost).toLocaleString()}</p>
                </div>
              </div>
              {detail.feeAdjustNote && (
                <p className="text-xs text-orange-700 mt-2">
                  <span className="font-medium">調整備註：</span>{detail.feeAdjustNote}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Basic Info */}
      <div className="grid grid-cols-2 gap-3 text-sm border rounded-lg p-4">
        <div><span className="text-muted-foreground">集運單號：</span><span className="font-mono">{detail.shipmentNo}</span></div>
        <div><span className="text-muted-foreground">狀態：</span>
          <span className={`text-xs px-2 py-0.5 rounded-full ${STATUS_MAP[detail.status]?.color ?? ""}`}>
            {shipmentDisplayLabel(detail.status, readPackingSnapshot(detail.breakdownJson)?.pending)}
          </span>
          {detail.status === "PROCESSING" && (detail as any).containerDate && (
            <span className="ml-1.5 text-xs text-muted-foreground">
              {new Date((detail as any).containerDate).toLocaleDateString("zh-TW", { year: "numeric", month: "2-digit", day: "2-digit" })}
            </span>
          )}
        </div>
        <div><span className="text-muted-foreground">收件人：</span>{detail.recipientName}</div>
        <div><span className="text-muted-foreground">電話：</span>{detail.phone}</div>
        <div className="col-span-2"><span className="text-muted-foreground">地址：</span>{detail.shippingAddress}</div>
        {detail.trackingNumberTW && <div className="col-span-2"><span className="text-muted-foreground">台灣物流編號：</span>{detail.trackingNumberTW}</div>}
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
            <p className="text-lg font-bold">{detail.packageCount ?? detail.packages?.length ?? 0} 件</p>
            <p className="text-xs text-muted-foreground">包裹數</p>
          </div>
        </div>
      )}

      {/* Cost with breakdown */}
      {detail.totalCost && (
        <div className="border rounded-lg overflow-hidden">
          <div className="p-4 bg-primary/5">
            <div className="flex justify-between items-center">
              <span className="text-sm text-muted-foreground">總費用</span>
              <div className="flex items-center gap-2">
                <span className="text-xl font-bold text-primary">NT$ {Number(detail.totalCost).toLocaleString()}</span>
                <Button variant="ghost" size="sm" className="h-7 px-2 text-muted-foreground hover:text-foreground" onClick={handleDownloadFeePdf} disabled={pdfGenerating} title="下載費用明細 PDF">
                  {pdfGenerating ? <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" /> : <FileDown className="h-3.5 w-3.5 mr-1" />}
                  <span className="text-xs">PDF</span>
                </Button>
                <Button variant="ghost" size="sm" className="h-7 px-2 text-muted-foreground hover:text-foreground" onClick={handlePrintPdf} title="列印費用明細">
                  <Printer className="h-3.5 w-3.5 mr-1" />
                  <span className="text-xs">列印</span>
                </Button>
              </div>
            </div>
            {detail.pointsDiscount && Number(detail.pointsDiscount) > 0 && (
              <div className="flex justify-between text-sm mt-1">
                <span className="text-green-600">積分折抄</span>
                <span className="text-green-600">-NT$ {Number(detail.pointsDiscount).toLocaleString()}</span>
              </div>
            )}
            {(detail as any).paymentSurcharge != null && Number((detail as any).paymentSurcharge) > 0 && (() => {
              const pm = detail.paymentMethod ?? "";
              const isNbp = ["NEWEBPAY_CREDIT", "NEWEBPAY_VACC", "NEWEBPAY_CVS", "newebpay_credit", "newebpay_vacc", "newebpay_cvs"].includes(pm);
              const isEcp = ["ECPAY_CREDIT", "ECPAY_ATM", "ECPAY_CVS", "credit_card", "atm", "cvs_code"].includes(pm);
              const surcharge = Number((detail as any).paymentSurcharge);
              const baseCost = Number(detail.totalCost) || 0;
              const totalWithFee = baseCost + surcharge;
              return (
                <>
                  <div className="flex justify-between text-sm mt-1">
                    <span className="text-orange-600">{isNbp ? "藍新金流" : isEcp ? "綠界" : "線上支付"}手續費</span>
                    <span className="text-orange-600 font-mono">+NT$ {surcharge.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between text-sm mt-1 pt-1 border-t border-dashed">
                    <span className="font-semibold">實付金額</span>
                    <span className="font-mono font-bold text-primary">NT$ {totalWithFee.toLocaleString()}</span>
                  </div>
                </>
              );
            })()}
            {detail.feeAdjustNote && (
              <div className="mt-2 pt-2 border-t border-dashed">
                <p className="text-xs text-muted-foreground">費用調整備註：<span className="text-foreground">{detail.feeAdjustNote}</span></p>
              </div>
            )}
          </div>
          {detail.breakdownJson?.packages?.length > 0 && (
            <div className="p-4 border-t space-y-2">
              <h4 className="text-xs font-medium text-muted-foreground mb-2">費用明細</h4>
              {detail.breakdownJson.packages.map((pkg: any, i: number) => (
                <div key={i} className="flex justify-between text-xs">
                  <span>{pkg.shipmentBoxNo || pkg.productName || pkg.trackingNumber} {!pkg.shipmentBoxNo && pkg.boxIndex ? `第${pkg.boxIndex}箱` : ""} {pkg.calcMethod ? `(${pkg.calcMethod})` : ""}</span>
                  <span className="font-mono">NT$ {(pkg.rawFee ?? pkg.finalFee ?? 0).toLocaleString()}</span>
                </div>
              ))}
              {detail.breakdownJson.surcharges?.map((s: any, i: number) => (
                <div key={`s-${i}`} className="flex justify-between text-xs">
                  <span className={s.amount < 0 ? "text-green-600" : ""}>{s.name}</span>
                  <span className={`font-mono ${s.amount < 0 ? "text-green-600" : ""}`}>
                    {s.amount < 0 ? "-" : "+"}NT$ {Math.abs(s.amount).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}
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
      {(detail.packages?.length ?? 0) > 0 && (
        <div className="border rounded-lg p-4">
          <h4 className="font-medium text-sm mb-2">{readPackingSnapshot(detail.breakdownJson) ? "入庫包裹（非最後外箱）" : "包含包裹"} ({detail.packages?.length ?? 0} 件)</h4>
          <div className="space-y-3">
            {detail.packages?.map((pkg: any) => (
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
                        <span className="font-medium text-foreground">{shipmentBoxNoFor(pkg.id, Number(box.boxNumber ?? box.boxNo ?? idx + 1)) || `第 ${box.boxNumber || idx + 1} 箱`}</span>
                        {(box.length || box.width || box.height) && (
                          <span className="flex items-center gap-0.5">
                            <Ruler className="h-3 w-3" />{box.length}x{box.width}x{box.height} cm
                          </span>
                        )}
                        {box.weight && (
                          <span className="flex items-center gap-0.5">
                            <Weight className="h-3 w-3" />{box.weight} kg
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ECPay ATM/CVS Payment Info */}
      {!readPackingSnapshot(detail.breakdownJson)?.pending && detail.ecpayInfo && (detail.ecpayInfo.vAccount || detail.ecpayInfo.paymentNo) && (
        <div className="border-2 border-green-400 rounded-lg p-4 bg-green-50">
          <div className="flex items-center gap-2 mb-3">
            <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
            <h4 className="font-semibold text-sm text-green-800">
              {detail.ecpayInfo.vAccount ? '🏧 ATM 虛擬帳號付款資訊' : '🏪 超商繳費代碼'}
            </h4>
          </div>
          {detail.ecpayInfo.vAccount ? (
            <div className="space-y-2 text-sm">
              <div className="flex justify-between items-center p-2 bg-white rounded border">
                <span className="text-muted-foreground">銀行代碼</span>
                <span className="font-mono font-bold text-lg">{detail.ecpayInfo.bankCode}</span>
              </div>
              <div className="flex justify-between items-center p-2 bg-white rounded border">
                <span className="text-muted-foreground">虛擬帳號</span>
                <span className="font-mono font-bold text-lg tracking-wider">{detail.ecpayInfo.vAccount}</span>
              </div>
              {detail.ecpayInfo.expireDate && (
                <div className="flex justify-between items-center p-2 bg-amber-50 rounded border border-amber-200">
                  <span className="text-amber-700">繳費期限</span>
                  <span className="font-medium text-amber-700">{new Date(detail.ecpayInfo.expireDate).toLocaleString('zh-TW')}</span>
                </div>
              )}
              <p className="text-xs text-green-700 mt-2">請於期限內至任意 ATM 轉帳，付款後系統將自動確認。</p>
            </div>
          ) : (
            <div className="space-y-2 text-sm">
              <div className="flex justify-between items-center p-2 bg-white rounded border">
                <span className="text-muted-foreground">繳費代碼</span>
                <span className="font-mono font-bold text-xl tracking-widest">{detail.ecpayInfo.paymentNo}</span>
              </div>
              {detail.ecpayInfo.expireDate && (
                <div className="flex justify-between items-center p-2 bg-amber-50 rounded border border-amber-200">
                  <span className="text-amber-700">繳費期限</span>
                  <span className="font-medium text-amber-700">{new Date(detail.ecpayInfo.expireDate).toLocaleString('zh-TW')}</span>
                </div>
              )}
              {detail.ecpayInfo.barcode1 && (
                <div className="space-y-1">
                  <p className="text-xs text-muted-foreground">條碼（可至 7-11、全家、萊爾富、OK 超商繳費）</p>
                  <div className="font-mono text-sm space-y-1">
                    <div className="p-1.5 bg-white rounded border text-center">{detail.ecpayInfo.barcode1}</div>
                    <div className="p-1.5 bg-white rounded border text-center">{detail.ecpayInfo.barcode2}</div>
                    <div className="p-1.5 bg-white rounded border text-center">{detail.ecpayInfo.barcode3}</div>
                  </div>
                </div>
              )}
              <p className="text-xs text-green-700 mt-2">請於期限內至超商繳費，付款後系統將自動確認。</p>
            </div>
          )}
        </div>
      )}

      {/* 豐收款 ATM 虛擬帳號顯示 */}
      {!readPackingSnapshot(detail.breakdownJson)?.pending && (detail as any).sinopacInfo && (detail as any).sinopacInfo.vAccount && (detail as any).sinopacInfo.paymentMethod === 'sinopac_vacc' && (
        <div className="border-2 border-purple-400 rounded-lg p-4 bg-purple-50 dark:bg-purple-950/30">
          <div className="flex items-center gap-2 mb-3">
            <div className="w-2 h-2 rounded-full bg-purple-500 animate-pulse" />
            <h4 className="font-semibold text-sm text-purple-800 dark:text-purple-300">
              🏦 豐收款（永豐銀行）ATM 虛擬帳號付款資訊
            </h4>
          </div>
          <div className="space-y-2 text-sm">
            {/* 虛擬帳號 */}
            <div className="flex justify-between items-center p-2 bg-white dark:bg-purple-900/40 rounded border border-purple-200">
              <span className="text-muted-foreground">虛擬帳號</span>
              <div className="flex items-center gap-2">
                <span className="font-mono font-bold text-lg tracking-wider">{(detail as any).sinopacInfo.vAccount}</span>
                <button
                  type="button"
                  className="text-xs text-purple-600 hover:text-purple-800 border border-purple-300 rounded px-1.5 py-0.5 transition-colors"
                  onClick={handleCopyVirtualAccount}
                  aria-label="複製虛擬帳號"
                >
                  複製
                </button>
              </div>
            </div>
            {/* 截止日 */}
            {(detail as any).sinopacInfo.expireDate && (
              <div className="flex justify-between items-center p-2 bg-amber-50 dark:bg-amber-900/20 rounded border border-amber-200">
                <span className="text-amber-700 dark:text-amber-400">繳費截止日</span>
                <span className="font-medium text-amber-700 dark:text-amber-400">
                  {new Date((detail as any).sinopacInfo.expireDate).toLocaleDateString('zh-TW', { year: 'numeric', month: '2-digit', day: '2-digit' })}
                </span>
              </div>
            )}
            {/* ATM 轉帳資訊 */}
            <div className="bg-white dark:bg-purple-900/40 rounded border border-purple-200 p-3 space-y-1.5">
              <p className="text-xs font-semibold text-foreground">▸ ATM 轉帳 / 網路銀行</p>
              <div className="flex justify-between text-xs">
                <span className="text-muted-foreground">銀行代碼</span>
                <span className="font-mono font-semibold">807 永豐商業銀行</span>
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-muted-foreground">帳號</span>
                <span className="font-mono font-semibold">輸入上方 14 碼虛擬帳號</span>
              </div>
            </div>
            {/* 臨櫃付款資訊 */}
            <div className="bg-white dark:bg-purple-900/40 rounded border border-purple-200 p-3 space-y-1.5">
              <p className="text-xs font-semibold text-foreground">▸ 各銀行臨櫃付款</p>
              <div className="flex justify-between text-xs">
                <span className="text-muted-foreground">銀行代碼</span>
                <span className="font-mono font-semibold">807 永豐商業銀行</span>
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-muted-foreground">分行代號</span>
                <span className="font-mono font-semibold">021 台北分行</span>
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-muted-foreground">帳號名稱</span>
                <span className="font-semibold">豐收款服務專戶</span>
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-muted-foreground">帳號號碼</span>
                <span className="font-mono font-semibold">填寫上方虛擬帳號</span>
              </div>
            </div>
            <p className="text-xs text-purple-700 dark:text-purple-400 mt-2">請於截止日前完成繳費，繳費完成後系統將自動更新集運單狀態。</p>
          </div>
        </div>
      )}

      {/* Payment Proof */}
      {readPackingSnapshot(detail.breakdownJson)?.pending ? null : detail.paymentProof ? (
        <div className="border rounded-lg p-4">
          <h4 className="font-medium text-sm mb-2">付款憑證</h4>
          {detail.paymentProof === "WALLET_PAY" ? (
            <p className="text-sm text-green-600 bg-green-50 p-2 rounded">此訂單已通過錢包結清</p>
          ) : detail.paymentProof?.startsWith("ECPAY:") ? (
            <p className="text-sm text-green-600 bg-green-50 p-2 rounded">✅ 綠界支付已完成，交易編號：{detail.paymentProof.replace("ECPAY:", "")}</p>
          ) : detail.paymentProof?.startsWith("NEWEBPAY:") ? (
            <p className="text-sm text-green-600 bg-green-50 p-2 rounded">✅ 藍新金流付款已完成，訂單號：{detail.paymentProof.replace("NEWEBPAY:", "")}</p>
          ) : detail.paymentProof?.startsWith("MANUAL:") ? (
            <p className="text-sm text-green-600 bg-green-50 p-2 rounded">✅ 付款已由工作人員確認，訂單已進入審核階段。</p>
          ) : (
            <a href={detail.paymentProof} target="_blank" rel="noopener noreferrer" className="block">
              <img src={detail.paymentProof} alt="付款憑證" className="max-w-full rounded-lg border max-h-60 object-contain" />
            </a>
          )}
        </div>
      ) : detail.status === "PENDING_PAYMENT" && (detail.ecpayInfo?.status === "pending" || ["NEWEBPAY_CREDIT", "NEWEBPAY_VACC", "NEWEBPAY_CVS"].includes(detail.paymentMethod ?? "")) ? (
        <div className="border rounded-lg p-4 border-blue-200 bg-blue-50 space-y-3">
          <p className="text-sm text-blue-700">⏳ 等待您完成付款，付款後系統將自動確認，無需上傳憑證。</p>
          {/* 綠界支付：若客戶不小心關閉綠界視窗，可重新取得付款連結 */}
          {["ECPAY_CREDIT", "ECPAY_ATM", "ECPAY_CVS"].includes(detail.paymentMethod ?? "") && (
            <div className="flex items-center gap-2">
              <p className="text-xs text-blue-600">如果您不小心關閉了綠界付款視窗，可點擊下方按鈕重新進入付款頁面。</p>
              <Button
                size="sm"
                variant="outline"
                className="shrink-0 border-blue-400 text-blue-700 hover:bg-blue-100"
                disabled={retryEcpayMutation.isPending}
                onClick={() => handleRetryClick("ecpay")}
              >
                {retryEcpayMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" /> : null}
                重新進入付款
              </Button>
            </div>
          )}
          {["NEWEBPAY_CREDIT", "NEWEBPAY_VACC", "NEWEBPAY_CVS"].includes(detail.paymentMethod ?? "") && (
            <div className="flex items-center gap-2">
              <p className="text-xs text-blue-600">如果您不小心關閉了藍新金流付款視窗，可點擊下方按鈕重新進入付款頁面。</p>
              <Button
                size="sm"
                variant="outline"
                className="shrink-0 border-blue-400 text-blue-700 hover:bg-blue-100"
                disabled={retryNewebpayMutation.isPending}
                onClick={() => handleRetryClick("newebpay")}
              >
                {retryNewebpayMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" /> : null}
                重新進入藍新付款
              </Button>
            </div>
          )}

          {/* 重新付款手續費確認對話框 */}
          {retryConfirmOpen && (() => {
            const surcharge = Number((detail as any).paymentSurcharge ?? 0);
            const baseCost = Number(detail.totalCost ?? 0);
            const totalWithFee = baseCost + surcharge;
            const gatewayName = retryType === "newebpay" ? "藍新金流" : "綠界支付";
            return (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={() => setRetryConfirmOpen(false)}>
                <div className="bg-white rounded-xl shadow-xl p-6 max-w-sm w-full mx-4 space-y-4" onClick={e => e.stopPropagation()}>
                  <h3 className="font-semibold text-base">確認{gatewayName}付款明細</h3>
                  <div className="space-y-2 text-sm">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">集運費用</span>
                      <span className="font-mono">NT$ {baseCost.toLocaleString()}</span>
                    </div>
                    {surcharge > 0 && (
                      <div className="flex justify-between">
                        <span className="text-orange-600">{gatewayName}手續費</span>
                        <span className="text-orange-600 font-mono">+NT$ {surcharge.toLocaleString()}</span>
                      </div>
                    )}
                    <div className="flex justify-between pt-2 border-t font-semibold">
                      <span>實付金額</span>
                      <span className="font-mono text-primary">NT$ {totalWithFee.toLocaleString()}</span>
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground">點擊「前往付款」將跳轉至{gatewayName}付款頁面，實付金額如上。</p>
                  <div className="flex gap-2 justify-end">
                    <Button variant="outline" size="sm" onClick={() => setRetryConfirmOpen(false)}>取消</Button>
                    <Button size="sm" className={retryType === "newebpay" ? "bg-blue-600 hover:bg-blue-700" : "bg-green-600 hover:bg-green-700"} onClick={handleRetryConfirm}>
                      前往{gatewayName}付款
                    </Button>
                  </div>
                </div>
              </div>
            );
          })()}
        </div>
      ) : detail.status === "PENDING_PAYMENT" && (
        <ProofUploadSection detail={detail} proofInputRef={proofInputRef} proofUploading={proofUploading} onUploadProof={onUploadProof} />
      )}

      <div ref={pdfContentRef} aria-hidden="true" className="pointer-events-none fixed left-[-10000px] top-0 w-[760px] bg-white p-8 text-slate-900">
        <div className="border-b-2 border-slate-900 pb-4">
          <h2 className="text-center text-2xl font-bold">小跑豬物流－集運單費用明細</h2>
          <div className="mt-3 grid grid-cols-2 gap-x-8 gap-y-1 text-sm">
            <p>集運單號：<strong>{detail.shipmentNo}</strong></p>
            <p>產生日期：{new Date().toLocaleDateString("zh-TW")}</p>
            <p>收件人：{detail.recipientName}</p>
            <p>聯絡電話：{detail.phone}</p>
            <p className="col-span-2">收件地址：{detail.shippingAddress}</p>
          </div>
        </div>

        {readPackingSnapshot(detail.breakdownJson) ? <SeaExpressShipmentSummary breakdown={detail.breakdownJson} /> : <>
        <section className="mt-5">
          <h3 className="border-l-4 border-primary pl-2 text-lg font-bold">包裹明細</h3>
          <table className="mt-2 w-full border-collapse text-xs">
            <thead><tr className="bg-slate-100 text-left"><th className="border p-2">物流編號</th><th className="border p-2">商品名稱</th><th className="border p-2 text-right">件數</th><th className="border p-2 text-right">費用</th></tr></thead>
            <tbody>
              {(detail.packages ?? []).map((pkg: any) => {
                const entries = detail.breakdownJson?.packages?.filter((item: any) => item.trackingNumber === pkg.trackingNumber) ?? [];
                const amount = entries.reduce((sum: number, item: any) => sum + Number(item.rawFee ?? item.finalFee ?? 0), 0) || Number(pkg.totalCalculatedFee ?? 0);
                return <tr key={pkg.id ?? pkg.trackingNumber}><td className="border p-2 font-mono">{pkg.trackingNumber || "－"}</td><td className="border p-2">{pkg.productName || "未命名商品"}</td><td className="border p-2 text-right">{pkg.quantity ?? 1}</td><td className="border p-2 text-right">NT$ {amount.toLocaleString()}</td></tr>;
              })}
              {(detail.packages?.length ?? 0) === 0 && <tr><td className="border p-2 text-center text-slate-500" colSpan={4}>目前沒有可列出的包裹明細</td></tr>}
              {detail.breakdownJson?.surcharges?.map((surcharge: any, index: number) => <tr key={`pdf-surcharge-${index}`}><td className="border p-2" colSpan={3}>{surcharge.name}</td><td className={`border p-2 text-right ${surcharge.amount < 0 ? "text-green-700" : ""}`}>{surcharge.amount < 0 ? "-" : "+"}NT$ {Math.abs(Number(surcharge.amount ?? 0)).toLocaleString()}</td></tr>)}
            </tbody>
          </table>
        </section>

        <section className="mt-5 ml-auto w-[55%]">
          <h3 className="border-l-4 border-primary pl-2 text-lg font-bold">費用總計</h3>
          <div className="mt-2 space-y-1 border p-3 text-sm">
            {detail.breakdownJson?.baseFreight != null && <div className="flex justify-between"><span>基本運費</span><span>NT$ {Number(detail.breakdownJson.baseFreight).toLocaleString()}</span></div>}
            {Number(detail.breakdownJson?.deliveryFee ?? 0) > 0 && <div className="flex justify-between"><span>配送費用</span><span>NT$ {Number(detail.breakdownJson?.deliveryFee).toLocaleString()}</span></div>}
            {Number(detail.breakdownJson?.additionalServicesFee ?? 0) > 0 && <div className="flex justify-between"><span>加值服務費</span><span>NT$ {Number(detail.breakdownJson?.additionalServicesFee).toLocaleString()}</span></div>}
            {Number(detail.pointsDiscount ?? 0) > 0 && <div className="flex justify-between text-green-700"><span>積分折抵</span><span>-NT$ {Number(detail.pointsDiscount).toLocaleString()}</span></div>}
            {Number((detail as any).paymentSurcharge ?? 0) > 0 && <div className="flex justify-between"><span>金流手續費</span><span>+NT$ {Number((detail as any).paymentSurcharge).toLocaleString()}</span></div>}
            <div className="mt-2 flex justify-between border-t pt-2 text-base font-bold"><span>實付金額</span><span>NT$ {(Number(detail.totalCost ?? 0) + Number((detail as any).paymentSurcharge ?? 0)).toLocaleString()}</span></div>
          </div>
        </section>
        </>}
        <p className="mt-6 text-center text-xs text-slate-500">本費用明細由系統自動產生，如有疑問請聯繫客服。</p>
      </div>

      <p className="text-xs text-muted-foreground">
        建立時間：{new Date(detail.createdAt).toLocaleString("zh-TW")}
      </p>
    </div>
  );
}

// ─── Shipment Card ───
function ShipmentCard({ shipment: s, onView, onCancel, selectMode, selected, onToggleSelect, bankInfo }: {
  shipment: any; onView: () => void; onCancel: () => void;
  selectMode?: boolean; selected?: boolean; onToggleSelect?: () => void;
  bankInfo?: any;
}) {
  const [expanded, setExpanded] = useState(false);
  const CANCELLABLE = ["AWAITING_REVIEW", "PENDING_PAYMENT", "PENDING"];
  const canSelect = selectMode && CANCELLABLE.includes(s.status);
  return (
    <Card className={selected ? "ring-2 ring-primary" : ""}>
      <CardContent className="p-4">
        <div className="flex items-start justify-between gap-4">
          {canSelect && (
            <Checkbox checked={selected} onCheckedChange={onToggleSelect} className="mt-1 shrink-0" />
          )}
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1 flex-wrap">
              <ShipmentIcon status={s.status} pending={readPackingSnapshot(s.breakdownJson)?.pending} />
              <span className="font-medium font-mono text-sm">{s.shipmentNo}</span>
              <span className={`text-xs px-2 py-0.5 rounded-full ${STATUS_MAP[s.status]?.color ?? "bg-gray-100 text-gray-700"}`}>
                {shipmentDisplayLabel(s.status, readPackingSnapshot(s.breakdownJson)?.pending)}
              </span>
            </div>
            <p className="text-sm text-muted-foreground">收件人：{s.recipientName} | {s.phone}</p>
            <div className="flex items-center gap-3 text-xs text-muted-foreground mt-1">
              <span>{formatDateShort(s.createdAt)}</span>
              {s.totalCost ? (
                (() => {
                  const surcharge = Number((s as any).paymentSurcharge ?? 0);
                  const base = Number(s.totalCost);
                  const total = base + surcharge;
                  return surcharge > 0 ? (
                    <span className="font-medium text-orange-700" title={`集運費 NT$${base.toLocaleString()} + 手續費 NT$${surcharge.toLocaleString()}`}>
                      實付 NT$ {total.toLocaleString()}
                    </span>
                  ) : (
                    <span className="font-medium text-foreground">NT$ {base.toLocaleString()}</span>
                  );
                })()
              ) : null}
              {s.packageCount ? <span>{s.packageCount} 件</span> : null}
            </div>
          </div>
          <div className="flex gap-1 shrink-0">
            <Button variant="ghost" size="icon" className="h-12 w-12" aria-label="查看集運單詳情" onClick={onView}>
              <Eye className="h-4 w-4" />
            </Button>
            {["AWAITING_REVIEW", "PENDING", "PENDING_PAYMENT"].includes(s.status) && (
              <Button variant="ghost" size="icon" className="h-12 w-12 text-destructive" aria-label="取消集運單" onClick={onCancel}>
                <XCircle className="h-4 w-4" />
              </Button>
            )}
            <Button variant="ghost" size="icon" className="h-12 w-12" aria-label={expanded ? "收起物流進度" : "展開物流進度"} aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
              {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </Button>
          </div>
        </div>
        {/* Pending Payment / Proof Upload Warning */}
        {readPackingSnapshot(s.breakdownJson)?.pending && <SeaExpressShipmentSummary breakdown={s.breakdownJson} />}
        {s.status === "PENDING_PAYMENT" && !readPackingSnapshot(s.breakdownJson)?.pending && (
          <div className="mt-3 bg-amber-50 border border-amber-300 rounded-lg p-3">
            <div className="flex items-start gap-2">
              <AlertCircle className="h-5 w-5 text-amber-500 shrink-0 mt-0.5" />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-amber-800">⚠️ 尚未付款</p>
                {s.paymentMethod === "TRANSFER" ? (
                  <p className="text-xs text-amber-700 mt-0.5">請完成銀行轉帳後，點擊「查看詳情」上傳付款憑證，管理員審核後將確認訂單。</p>
                ) : ["ECPAY_CREDIT", "ECPAY_ATM", "ECPAY_CVS"].includes(s.paymentMethod) ? (
                  <p className="text-xs text-amber-700 mt-0.5">請點擊「查看詳情」完成綠界支付，付款完成後系統自動確認。</p>
                ) : ["NEWEBPAY_CREDIT", "NEWEBPAY_VACC", "NEWEBPAY_CVS"].includes(s.paymentMethod) ? (
                  <p className="text-xs text-amber-700 mt-0.5">請點擊「查看詳情」完成藍新金流付款，付款完成後系統自動確認。</p>
                ) : (
                  <p className="text-xs text-amber-700 mt-0.5">請將訂單金額轉帳後上傳憑證，或選擇其他付款方式。</p>
                )}
              </div>
              <Button size="sm" variant="outline" className="shrink-0 text-amber-800 border-amber-400 hover:bg-amber-100" onClick={onView}>
                查看詳情
              </Button>
            </div>
            {/* Show bank info inline for TRANSFER payment */}
            {s.paymentMethod === "TRANSFER" && bankInfo && (
              <div className="mt-2 ml-7 bg-white border border-amber-200 rounded-md p-2.5">
                <p className="text-xs font-semibold text-gray-700 mb-1.5">🏦 匯款帳號資訊</p>
                <div className="space-y-1">
                  {[
                    { label: "銀行", value: bankInfo.bankName },
                    { label: "分行", value: bankInfo.branch },
                    { label: "帳號", value: bankInfo.account, mono: true, bold: true },
                    { label: "戶名", value: bankInfo.holder },
                  ].filter(r => r.value).map(row => (
                    <div key={row.label} className="flex items-center gap-1.5">
                      <span className="text-xs text-gray-500 w-8 shrink-0">{row.label}：</span>
                      <span className={`text-xs ${row.bold ? 'font-bold text-gray-900' : 'text-gray-700'} ${row.mono ? 'font-mono' : ''}`}>{row.value}</span>
                    </div>
                  ))}
                </div>
                {bankInfo.account && (
                  <button
                    type="button"
                    className="mt-2 w-full text-xs text-center text-amber-700 border border-amber-300 rounded py-1 hover:bg-amber-50 transition-colors"
                    onClick={() => {
                      const text = [
                        bankInfo.bankName && `銀行：${bankInfo.bankName}`,
                        bankInfo.branch && `分行：${bankInfo.branch}`,
                        bankInfo.account && `帳號：${bankInfo.account}`,
                        bankInfo.holder && `戶名：${bankInfo.holder}`,
                      ].filter(Boolean).join('\n');
                      navigator.clipboard.writeText(text).then(() => {
                        const btn = document.activeElement as HTMLButtonElement;
                        const orig = btn.textContent;
                        btn.textContent = '✅ 已複製';
                        setTimeout(() => { if (btn) btn.textContent = orig; }, 2000);
                      });
                    }}
                  >
                    📋 一鍵複製帳號資訊
                  </button>
                )}
              </div>
            )}
            {s.paymentMethod === "TRANSFER" && !bankInfo && (
              <p className="mt-1.5 ml-7 text-xs text-amber-600">請聯絡客服取得匯款帳號資訊</p>
            )}
          </div>
        )}
        {/* Awaiting Review but no proof (edge case: only show for TRANSFER payment, not for NEWEBPAY/ECPAY which auto-set paymentProof) */}
        {s.status === "AWAITING_REVIEW" && !s.paymentProof && s.paymentMethod === "TRANSFER" && (
          <div className="mt-3 flex items-start gap-2 bg-amber-50 border border-amber-300 rounded-lg p-3">
            <AlertCircle className="h-5 w-5 text-amber-500 shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-amber-700">⚠️ 尚未上傳付款憑證</p>
              <p className="text-xs text-amber-600 mt-0.5">請點擊「查看詳情」上傳轉帳憑證，管理員才能審核訂單。</p>
            </div>
            <Button size="sm" variant="outline" className="shrink-0 text-amber-700 border-amber-400 hover:bg-amber-100" onClick={onView}>
              上傳憑證
            </Button>
          </div>
        )}
        {expanded && (
          <div className="mt-3 pt-3 border-t">
            <Timeline pending={readPackingSnapshot(s.breakdownJson)?.pending} shipment={s} />
          </div>
        )}
      </CardContent>
    </Card>
  );
}

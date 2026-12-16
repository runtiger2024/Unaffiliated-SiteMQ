import { WarehouseMark } from "@/components/WarehouseMark";
import { UiText } from "@/components/UiText";
import { useLanguage } from "@/contexts/LanguageContext";
import UserDashboardLayout from "@/components/UserDashboardLayout";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogClose } from "@/components/ui/dialog";
import {
  Package, Truck, Wallet, Bell, ArrowRight, Loader2, Sofa,
  Search, BoxIcon, Upload, User, ChevronRight, FileText,
  Plus, Trash2, CheckCircle2, Crown, TrendingUp,
} from "lucide-react";
import { useLocation } from "wouter";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ImageUpload } from "@/components/ImageUpload";
import { OperationFeedback } from "@/components/OperationFeedback";
import { createOperationController, saveOperationIndex } from "@/lib/operationFeedback";
import { newPackageOperationKey } from "@/lib/v402WP/controller";
import { BatchPrealertForm, PrealertWarehouseField, usePrealertWarehouses, prealertDraftError, prealertPayload, prealertCustomerError } from "@/components/BatchPrealertForm";
import { PrealertSteps } from "@/components/PrealertSteps";
import { MeasurementGuide } from "@/components/MeasurementGuide";
import { formatDate, formatDateShort, formatCurrency } from "@/lib/format";
import { BRAND_ASSETS, BRAND_PALETTE } from "@shared/brandVisuals";
import { MemberWarehouseShareCard } from "@/components/MemberWarehouseShareCard";
import { MemberOnboardingEntry } from "@/components/MemberOnboarding";
import { useWHSession } from "@/lib/v402WH/useWHRead";
import { isCurrentWebSession } from "@/lib/v402W0/session";
import { Copy } from "lucide-react";

export default function Dashboard() {
  return (
    <UserDashboardLayout>
      <DashboardContent />
    </UserDashboardLayout>
  );
}

function DashboardContent() {
  const { t } = useLanguage();
  const { user } = useAuth();
  const shareScope = useWHSession();
  const [, setLocation] = useLocation();
  const { data: featureConfigSetting } = trpc.public.setting.useQuery({ key: "feature_config" });
  const { walletEnabled, furnitureEnabled } = (() => {
    try {
      const raw = (featureConfigSetting as any)?.value;
      const cfg = raw ? (typeof raw === "string" ? JSON.parse(raw) : raw) : {};
      return {
        walletEnabled: cfg?.walletEnabled === true,
        furnitureEnabled: cfg?.furnitureEnabled !== false,
      };
    } catch { return { walletEnabled: false, furnitureEnabled: true }; }
  })();
  const { data: wallet, isLoading: walletLoading } = trpc.wallet.my.useQuery(undefined, { enabled: walletEnabled });
  const { data: packages } = trpc.packages.list.useQuery({ page: 1, limit: 5 });
  const { data: shipments } = trpc.shipments.list.useQuery({ page: 1, limit: 5 });
  const { data: notifications } = trpc.notifications.list.useQuery({ page: 1, limit: 5 });
  const [showForecast, setShowForecast] = useState(false);
  const [showBatchForecast, setShowBatchForecast] = useState(false);
  const [showClaim, setShowClaim] = useState(false);
  const [copyingMemberNo, setCopyingMemberNo] = useState(false);
  const copyMemberNo = async () => {
    if (!user?.memberNo || copyingMemberNo || !isCurrentWebSession(shareScope)) return;
    setCopyingMemberNo(true);
    try {
      await navigator.clipboard.writeText(user.memberNo);
      if (isCurrentWebSession(shareScope)) toast.success("會員編號已複製");
    } catch { if (isCurrentWebSession(shareScope)) toast.error("無法複製會員編號，請長按或選取編號複製。"); }
    finally { setCopyingMemberNo(false); }
  };

  return (
    <div className="space-y-5">
      {/* ─── Hero Welcome + Wallet ─── */}
      <div className="rounded-xl text-white p-5 sm:p-6" style={{ backgroundColor: BRAND_PALETTE.blue }}>
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <img src={BRAND_ASSETS.logo} alt="小跑豬" className="h-14 w-14 object-contain rounded-xl bg-white mb-3" onError={(event) => { event.currentTarget.hidden = true; }} />
            <h1 className="text-xl sm:text-2xl font-bold">
              您好，{user?.name || "會員"}
            </h1>
            <div className="flex items-center gap-3 mt-2 text-base sm:text-sm flex-wrap">
              <span className="bg-white/15 border border-white/25 px-3 py-1 rounded font-mono">
                {user?.memberNo || "會員編號待更新"}
              </span>
              {user?.memberNo && <Button variant="ghost" className="min-h-12 text-base sm:min-h-9 sm:text-sm text-white hover:bg-white/10" aria-label="複製會員編號" disabled={copyingMemberNo} onClick={copyMemberNo}><Copy className="h-4 w-4 mr-1" />{copyingMemberNo ? "複製中…" : "複製編號"}</Button>}
              <DashboardLevelBadge />
              <span className="text-base sm:text-sm">
                {user?.email || ""}
              </span>
            </div>
            <Button
              variant="ghost"
              size="sm"
              className="mt-3 text-white hover:text-white hover:bg-white/10 border border-white/20 min-h-12 text-base sm:min-h-9 sm:text-sm"
              onClick={() => setLocation("/dashboard/profile")}
            >
              <User className="h-3.5 w-3.5 mr-1" /> 帳號設定
            </Button>
          </div>
          {walletEnabled && (
            <div
              className="bg-white/10 backdrop-blur rounded-lg p-4 cursor-pointer hover:bg-white/15 transition-colors min-w-[160px]"
              onClick={() => setLocation("/dashboard/wallet")}
            >
              <div className="text-xs opacity-80">可用餘額 (TWD)</div>
              <div className="text-2xl sm:text-3xl font-bold mt-1">
                {walletLoading ? (
                  <Loader2 className="h-6 w-6 animate-spin" />
                ) : (
                  `$${Number(wallet?.balance ?? 0).toLocaleString()}`
                )}
              </div>
              <div className="text-[11px] opacity-70 mt-1.5 flex items-center gap-1">
                上傳憑證或查看帳務 <ChevronRight className="h-3 w-3" />
              </div>
            </div>
          )}
        </div>
      </div>

      <details className="rounded-xl border p-4"><summary className="min-h-12 cursor-pointer">倉庫收件分享卡</summary><MemberWarehouseShareCard memberNo={user?.memberNo} memberReady={user?.id === shareScope.accountId} /></details>
      <MemberOnboardingEntry />
      {/* ─── Quick Actions ─── */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { icon: BoxIcon, label: "預報包裹", action: () => setShowForecast(!showForecast), color: "text-blue-500 bg-blue-50" },
          { icon: Truck, label: "申請集運", action: () => setLocation("/dashboard/shipments"), color: "text-green-500 bg-green-50" },
          ...(furnitureEnabled ? [{ icon: Sofa, label: "傢俱代採", action: () => setLocation("/dashboard/furniture"), color: "text-amber-500 bg-amber-50" }] : []),
          { icon: Search, label: "認領包裹", action: () => setShowClaim(true), color: "text-purple-500 bg-purple-50" },
        ].map((item) => (
          <button
            key={item.label}
            onClick={item.action}
            className="flex flex-col items-center gap-2 p-4 rounded-xl border bg-card hover:shadow-md transition-all"
          >
            <div className={`h-10 w-10 rounded-lg flex items-center justify-center ${item.color}`}>
              <item.icon className="h-5 w-5" />
            </div>
            <span className="text-sm font-medium">{item.label}</span>
          </button>
        ))}
      </div>

      {/* ─── Forecast Form (Collapsible) ─── */}
      <ForecastForm key={`${shareScope.accountId}:${shareScope.epoch}`} open={showForecast} onClose={() => setShowForecast(false)} onBatch={() => { setShowForecast(false); setShowBatchForecast(true); }} />

      {/* ─── Batch Forecast Dialog ─── */}
      <BatchPrealertForm open={showBatchForecast} onOpenChange={setShowBatchForecast} />

      {/* ─── Claim Package Dialog ─── */}
      <ClaimPackageDialog open={showClaim} onOpenChange={setShowClaim} />

      {/* ─── Stats Cards ─── */}
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="我的包裹"
          value={(packages)?.total ?? 0}
          icon={Package}
          onClick={() => setLocation("/dashboard/packages")}
        />
        <StatCard
          title="集運單"
          value={(shipments)?.total ?? 0}
          icon={Truck}
          onClick={() => setLocation("/dashboard/shipments")}
        />
        <StatCard
          title="未讀通知"
          value={(notifications)?.unread ?? 0}
          icon={Bell}
          onClick={() => setLocation("/dashboard/notifications")}
        />
        {walletEnabled && (
          <StatCard
            title="積分"
            value={wallet?.points ?? 0}
            icon={Wallet}
            onClick={() => setLocation("/dashboard/wallet")}
          />
        )}
      </div>

      {/* ─── Recent Packages ─── */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between pb-3">
          <CardTitle className="text-base">最近包裹</CardTitle>
          <Button variant="ghost" size="sm" onClick={() => setLocation("/dashboard/packages")} className="text-xs">
            查看全部 <ArrowRight className="h-3.5 w-3.5 ml-1" />
          </Button>
        </CardHeader>
        <CardContent>
          {(packages)?.data?.length ?? 0 > 0 ? (
            <div className="space-y-2">
              {(packages)?.data?.slice(0, 5).map((pkg: any) => (
                <div key={pkg.id} className="flex items-center justify-between py-2.5 border-b last:border-0">
                  <div className="min-w-0">
                    <p className="font-medium text-sm truncate">{pkg.productName || "未命名商品"}</p>
                    <p className="mt-1 text-xs text-muted-foreground"><WarehouseMark warehouse={pkg.warehouse?.id === pkg.warehouseId ? pkg.warehouse : null} /></p>
                    <p className="text-xs text-muted-foreground font-mono">{pkg.trackingNumber || "無物流編號"}</p>
                  </div>
                  <StatusBadge status={pkg.status} />
                </div>
              ))}
            </div>
          ) : (
            <div className="text-center py-10">
              <Package className="h-10 w-10 text-muted-foreground/30 mx-auto mb-3" />
              <p className="text-sm text-muted-foreground">暫無包裹記錄</p>
              <Button variant="outline" size="sm" className="mt-3" onClick={() => setShowForecast(true)}>
                預報第一個包裹
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {/* ─── Recent Shipments ─── */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between pb-3">
          <CardTitle className="text-base">最近集運單</CardTitle>
          <Button variant="ghost" size="sm" onClick={() => setLocation("/dashboard/shipments")} className="text-xs">
            查看全部 <ArrowRight className="h-3.5 w-3.5 ml-1" />
          </Button>
        </CardHeader>
        <CardContent>
          {(shipments)?.data?.length ?? 0 > 0 ? (
            <div className="space-y-2">
              {(shipments)?.data?.slice(0, 3).map((s: any) => (
                <div key={s.id} className="flex items-center justify-between py-2.5 border-b last:border-0">
                  <div className="min-w-0">
                    <p className="font-medium text-sm">集運單 #{s.id}</p>
                    <p className="text-xs text-muted-foreground">
                      {s.packageCount ?? 0} 個包裹 · NT$ {Number(s.totalAmount ?? 0).toLocaleString()}
                    </p>
                  </div>
                  <StatusBadge status={s.status} />
                </div>
              ))}
            </div>
          ) : (
            <div className="text-center py-8">
              <Truck className="h-10 w-10 text-muted-foreground/30 mx-auto mb-3" />
              <p className="text-sm text-muted-foreground">暫無集運單</p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

// ─── Stat Card ───
function StatCard({ title, value, icon: Icon, onClick }: { title: string; value: number | string; icon: any; onClick: () => void }) {
  return (
    <Card className="cursor-pointer hover:shadow-md transition-shadow" onClick={onClick}>
      <CardContent className="p-4">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs text-muted-foreground">{title}</span>
          <Icon className="h-4 w-4 text-muted-foreground/50" />
        </div>
        <div className="text-xl font-bold">{typeof value === "number" ? value.toLocaleString() : value}</div>
      </CardContent>
    </Card>
  );
}

// ─── Status Badge ───
function StatusBadge({ status }: { status: string }) {
  const config: Record<string, { bg: string; label: string }> = {
    PENDING: { bg: "bg-blue-100 text-blue-700", label: "待入庫" },
    RECEIVED: { bg: "bg-green-100 text-green-700", label: "已入庫" },
    ARRIVED: { bg: "bg-green-100 text-green-700", label: "已入庫" },
    SHIPPED: { bg: "bg-amber-100 text-amber-700", label: "已集運" },
    UNCLAIMED: { bg: "bg-purple-100 text-purple-700", label: "無人認領" },
    DELIVERED: { bg: "bg-emerald-100 text-emerald-700", label: "已送達" },
    CANCELLED: { bg: "bg-red-100 text-red-700", label: "已取消" },
    PROCESSING: { bg: "bg-yellow-100 text-yellow-700", label: "已裝櫃" },
    COMPLETED: { bg: "bg-emerald-100 text-emerald-700", label: "已完成" },
    PAID: { bg: "bg-green-100 text-green-700", label: "已付款" },
    UNPAID: { bg: "bg-orange-100 text-orange-700", label: "未付款" },
    AWAITING_REVIEW: { bg: "bg-yellow-100 text-yellow-700", label: "待審核" },
    PENDING_PAYMENT: { bg: "bg-orange-100 text-orange-700", label: "待付款" },
    RETURNED: { bg: "bg-red-100 text-red-700", label: "已退回" },
  };
  const c = config[status] || { bg: "bg-gray-100 text-gray-600", label: status };
  return <span className={`text-[11px] px-2 py-0.5 rounded-full font-medium whitespace-nowrap ${c.bg}`}>{c.label}</span>;
}

// ─── Forecast Form ───
function ForecastForm({ open, onClose, onBatch }: { open: boolean; onClose: () => void; onBatch: () => void }) {
  const { t } = useLanguage();
  const { user, sessionScope } = useAuth();
  const operation = useRef<ReturnType<typeof createOperationController> | null>(null);
  const [, refreshOperation] = useState(0);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; operation.current?.invalidate(); }; }, []);
  const current = () => alive.current && !!user && user.id === sessionScope.accountId && isCurrentWebSession(sessionScope);
  const selection = usePrealertWarehouses(open);
  const busy = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    trackingNumber: "",
    productName: "",
    quantity: 1,
    modelNumber: "",
    spec: "",
    productUrl: "",
    note: "",
  });
  const [imageUrls, setImageUrls] = useState<string[]>([]);
  const createPackage = trpc.packages.create.useMutation({ retry: false });
  const utils = trpc.useUtils();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!current() || busy.current || createPackage.isPending || operation.current) return;
    const draft = { ...form, productImages: imageUrls };
    const message = prealertDraftError(draft);
    if (message) {
      toast.error(message);
      return;
    }
    if (!selection.selected || selection.loading || selection.error) {
      toast.error("請先確認可用的收貨倉庫；可重新讀取倉庫或聯絡客服");
      return;
    }
    const operationKey = newPackageOperationKey();
    const controller = createOperationController({ kind: "package_create", key: operationKey }, sessionScope);
    if (!controller.dispatch()) return;
    operation.current = controller;
    saveOperationIndex(user!.id, controller.lookup);
    busy.current = true;
    setSubmitting(true);
    try {
      const result = await createPackage.mutateAsync({ ...prealertPayload(draft, selection.selected.id), operationKey });
      controller.success(Number.isSafeInteger(result?.id) && result.id > 0);
      if (!current() || controller.state !== "succeeded") return;
      toast.success("包裹預報成功！");
      try { await utils.packages.list.invalidate(); }
      catch { toast.error("預報已完成，包裹列表暫時未更新，請稍後重新查看。"); }
      if (!current()) return;
      setForm({ trackingNumber: "", productName: "", quantity: 1, modelNumber: "", spec: "", productUrl: "", note: "" });
      setImageUrls([]);
      onClose();
    } catch (err: unknown) {
      controller.fail();
      if (current()) toast.error(prealertCustomerError(err));
    } finally {
      busy.current = false;
      if (current()) { setSubmitting(false); refreshOperation(value => value + 1); }
    }
  };
  const confirmResult = async () => {
    const controller = operation.current;
    if (!current() || busy.current || !controller) return;
    busy.current = true;
    const confirmation = controller.confirm(input => utils.operationResults.get.fetch(input, { staleTime: 0, retry: false }));
    refreshOperation(value => value + 1);
    try { await confirmation; }
    finally { busy.current = false; if (current()) refreshOperation(value => value + 1); }
  };

  // Keep the draft and busy guard mounted when the quick action collapses the card.
  if (!open) return null;

  return (
    <Card className="border-primary/20">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="text-base flex items-center gap-2">
            <FileText className="h-4 w-4 text-primary" /> 快速預報包裹
          </CardTitle>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" disabled={submitting} onClick={() => { if (!busy.current) onBatch(); }} className="text-xs gap-1">
              <Plus className="h-3 w-3" /> 批量預報
            </Button>
            <Button variant="ghost" size="sm" disabled={submitting} onClick={() => { if (!busy.current) onClose(); }} className="text-xs">收起</Button>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <form aria-label="單筆預報表單" onSubmit={handleSubmit} className="space-y-3">
          <PrealertSteps />
          <PrealertWarehouseField selection={selection} disabled={submitting || !!operation.current} memberNo={user?.memberNo} />
          <fieldset disabled={submitting || !!operation.current} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label className="text-xs">物流編號 (選填)</Label>
              <Input placeholder="如有物流編號請填寫" value={form.trackingNumber} onChange={(e) => setForm({ ...form, trackingNumber: e.target.value })} className="h-9 mt-1" />
            </div>
            <div>
              <Label className="text-xs">{t("商品名稱")} <span className="text-destructive">*</span></Label>
              <Input placeholder="例：佛山傢俱" value={form.productName} onChange={(e) => setForm({ ...form, productName: e.target.value })} className="h-9 mt-1" required />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <Label className="text-xs">{t("數量")}</Label>
              <Input type="number" min={1} value={form.quantity} onChange={(e) => setForm({ ...form, quantity: parseInt(e.target.value) || 1 })} className="h-9 mt-1" />
            </div>
            <div>
              <Label className="text-xs"><UiText id="copy.1c419548d3e0c18ca9cd" fallback={"商品型號 (電器類必填)"} /></Label>
              <Input placeholder="例：V10 / BPL01DM" value={form.modelNumber} onChange={(e) => setForm({ ...form, modelNumber: e.target.value })} className="h-9 mt-1" />
            </div>
            <div>
              <Label className="text-xs"><UiText id="copy.60e2fdf63904fb0ef9c0" fallback={"商品規格 (電器類必填)"} /></Label>
              <Input placeholder="例：220V/500W" value={form.spec} onChange={(e) => setForm({ ...form, spec: e.target.value })} className="h-9 mt-1" />
            </div>
          </div>
          <div>
            <Label className="text-xs"><UiText id="copy.a01cf85e70e2cdda76db" fallback={"商品購買連結 (電器類報關必填)"} /></Label>
            <Input type="url" placeholder="請貼上商品網址 https://..." value={form.productUrl} onChange={(e) => setForm({ ...form, productUrl: e.target.value })} className="h-9 mt-1" />
          </div>
          <ImageUpload
            value={imageUrls}
            onChange={urls => { if (!busy.current) setImageUrls(urls); }}
            maxFiles={3}
            label="商品照片（必填，供報關與計價確認）"
          />
          <div>
            <Label className="text-xs">{t("備註")}</Label>
            <Input placeholder="如有特殊包裝需求請在此備註" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} className="h-9 mt-1" />
          </div>
          </fieldset>
          <details className="rounded-xl border p-3"><summary className="cursor-pointer text-sm font-medium"><UiText id="copy.bec474ce800db97a8bfb" fallback={"查看外箱量測說明（預報不用填尺寸）"} /></summary><div className="mt-3"><MeasurementGuide kind="furniture" /></div></details>
          {operation.current && <OperationFeedback operationIdentity={operation.current} state={operation.current.state} onConfirmResult={confirmResult} onViewRecord={() => { void utils.packages.list.invalidate(); }} />}
          {operation.current?.state === "succeeded" && <Button type="button" variant="outline" onClick={() => { if (!current() || busy.current) return; operation.current = null; setForm({ trackingNumber: "", productName: "", quantity: 1, modelNumber: "", spec: "", productUrl: "", note: "" }); setImageUrls([]); refreshOperation(value => value + 1); }}>新增另一筆預報</Button>}
          <div className="flex justify-end pt-1">
            <Button type="submit" disabled={submitting || !!operation.current || createPackage.isPending || selection.loading || selection.error || !selection.selected} className="gap-2">
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
              提交預報
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

// ─── Claim Package Dialog ───
function ClaimPackageDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { t } = useLanguage();
  const [searchTerm, setSearchTerm] = useState("");
  const [searched, setSearched] = useState(false);
  const utils = trpc.useUtils();

  const { data: results, isLoading: searching, refetch } = trpc.packages.searchUnclaimed.useQuery(
    { trackingNumber: searchTerm },
    { enabled: false }
  );

  const claimMutation = trpc.packages.claim.useMutation({
    onSuccess: () => {
      toast.success("包裹認領成功！已加入您的包裹列表");
      utils.packages.list.invalidate();
      onOpenChange(false);
      setSearchTerm("");
      setSearched(false);
    },
    onError: (e) => toast.error(e.message),
  });

  const handleSearch = () => {
    if (!searchTerm.trim()) {
      toast.error("請輸入物流編號");
      return;
    }
    setSearched(true);
    refetch();
  };

  const handleClaim = (packageId: number) => {
    claimMutation.mutate({ packageId });
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) { setSearchTerm(""); setSearched(false); } }}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Search className="h-5 w-5 text-primary" />
            認領包裹
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground"><UiText id="copy.a51acd530acefb1b1e60" fallback={"輸入您的包裹物流編號，搜尋倉庫中尚未認領的包裹並將其加入您的帳戶。"} /></p>
          <div className="flex gap-2">
            <Input
              placeholder="輸入物流編號..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleSearch()}
              className="flex-1"
            />
            <Button onClick={handleSearch} disabled={searching} className="gap-1 shrink-0">
              {searching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
              搜尋
            </Button>
          </div>

          {searched && (
            <div className="border rounded-lg">
              {searching ? (
                <div className="flex justify-center py-8">
                  <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                </div>
              ) : (results)?.length ?? 0 > 0 ? (
                <div className="divide-y max-h-60 overflow-y-auto">
                  {(results)?.map((pkg: any) => (
                    <div key={pkg.id} className="flex items-center justify-between p-3 hover:bg-muted/50">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium truncate">{pkg.productName || "未命名商品"}</p>
                    <p className="mt-1 text-xs text-muted-foreground"><WarehouseMark warehouse={pkg.warehouse?.id === pkg.warehouseId ? pkg.warehouse : null} /></p>
                        <p className="text-xs text-muted-foreground font-mono">{pkg.trackingNumber}</p>
                        <p className="text-xs text-muted-foreground">
                          到倉：{pkg.createdAt ? formatDateShort(pkg.createdAt) : "-"}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        onClick={() => handleClaim(pkg.id)}
                        disabled={claimMutation.isPending}
                        className="gap-1 shrink-0 ml-3"
                      >
                        {claimMutation.isPending ? <Loader2 className="h-3 w-3 animate-spin" /> : <CheckCircle2 className="h-3 w-3" />}
                        認領
                      </Button>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-center py-8">
                  <Package className="h-8 w-8 text-muted-foreground/30 mx-auto mb-2" />
                  <p className="text-sm text-muted-foreground"><UiText id="copy.e90645a57dd8ceed091c" fallback={"沒有找到符合的未認領包裹"} /></p>
                  <p className="text-xs text-muted-foreground mt-1"><UiText id="copy.809f86a4ea4415de9532" fallback={"請確認物流編號是否正確，或聯繫客服"} /></p>
                </div>
              )}
            </div>
          )}
        </div>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">{t("關閉")}</Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── Dashboard Level Badge ───
function DashboardLevelBadge() {
  const { user } = useAuth();
  const { data: summary, isLoading, isError } = trpc.memberSummary.current.useQuery(undefined, { enabled: !!user });
  const label = isLoading || isError || !summary || summary.levelState === "unknown"
    ? "會員等級待更新"
    : summary.levelState === "default" ? "一般會員" : summary.levelName?.trim() || "會員等級待更新";

  return (
    <span className="px-3 py-1 rounded-full text-base sm:text-sm flex items-center gap-1" style={{ backgroundColor: BRAND_PALETTE.cream, color: BRAND_PALETTE.ink }}>
      <Crown className="h-4 w-4" aria-hidden="true" />
      {label}
    </span>
  );
}

import { UiText } from "@/components/UiText";
import { ShipmentPrimaryStatus, ShipmentCancellationSummary } from "@/components/shipmentActions/ShipmentPrimaryStatus";
import { hasPrimaryCancellation, shipmentPrimaryStatus } from "@shared/shipmentCancellationDisplay";
import { AdditionalServices } from '@/components/AdditionalServices';
import { serviceSettingPriceText } from '@shared/additionalServiceDisplay';
import { CustomerFilterSelect } from "@/components/CustomerFilterSelect";
import { BILLING_MODE_CONFLICT_MESSAGE, isBillingModeConflict ,} from "@shared/billingModeConflict";
import { AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogAction ,} from "@/components/ui/alert-dialog";
import { useLanguage } from "@/contexts/LanguageContext";
import UserDashboardLayout from "@/components/UserDashboardLayout";
import { trpc } from "@/lib/trpc";
import { isPackageReadyToShip } from "@/lib/packageQuickFilter";
import { MemberShipmentCompletion } from "@/components/completionUI";
import { SeaExpressPendingCreate, SeaExpressShipmentSummary ,} from "@/components/SeaExpressShipmentPacking";
import { readPackingSnapshot } from "@shared/seaExpressPacking";
import { readTransportProtectionConfig, type TransportProtectionConfig } from "@shared/transportProtectionService";
import { PROTECTION_BASIS_TEXT, protectionRateText, savedProtection, savedProtectionTerms } from "@/lib/transportProtectionDisplay";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter, DialogClose, DialogDescription ,} from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";

import { Warehouse, Container, Ship, Search, Home, Clock, ExternalLink, Truck, Plus, Loader2, Eye, XCircle, Package, Upload, CheckCircle2, CreditCard, Wallet, ChevronDown, ChevronUp, MapPin, Boxes, Weight, Ruler, Coins, Calculator, ArrowRight, ArrowLeft, Trash2, Copy, Check, Smartphone, AlertCircle, ShieldAlert, FileDown, Printer, Landmark ,} from "lucide-react";
import { useAuth } from "@/_core/hooks/useAuth";
import { RemoteAreaBadge } from "@/components/RemoteAreaBadge";
import { useState, useMemo, useRef, useEffect } from "react";
import { toast } from "sonner";
import { useSearch, useLocation } from "wouter";
import { SHIPMENT_STATUS_MAP as STATUS_MAP } from "@/lib/statusMaps";
import { useBillingCategoryLabel } from "@/hooks/useBillingCategoryLabel";
import type { ShipmentDetail, PaginatedResponse, Recipient ,} from "@/types/shipment";
import { PaginationBar } from "@/components/StatusBadge";
import { formatDate, formatDateShort, formatCurrency } from "@/lib/format";
import { jsPDF } from "jspdf";
import html2canvas from "html2canvas";
import { preparePdfCanvasClone } from "@/lib/pdfCanvasCompat";
import { RecoverableSection } from "@/components/RecoverableSection";
import { AddressInput, type AddressDeliveryResolution ,} from "@/components/AddressInput";
import { OperationFeedback } from "@/components/OperationFeedback";
import { FeeSummary, FeeDocumentMeta, LogisticsInfo, ShipmentProofPanel, feeSummaryForShipment, wsFeeHtml, shipmentFeeDocument ,} from "@/lib/v402WS/components";
import { useWSRead, useWSSession, safeOperationError, togglePageSelection, revalidateShipmentSelection, validRemoteRevision, newWSKey ,} from "@/lib/v402WS/state";
import { isCurrentWebSession } from "@/lib/v402W0/session";
import { createOperationController, saveOperationIndex, loadLegacyOperationIndex, removeOperationIndex, type OperationResult, type SubmitState ,} from "@/lib/operationFeedback";
import { customerFeeSummary } from "@shared/customerFeeSummary";
import { formatShipmentInstant } from "@shared/shipmentFreshness";
import type { ShipmentListSort } from "@shared/shipmentListQuery";
import { shipmentPreviewFailure, type ShipmentPreviewFailure ,} from "@/lib/shipmentPreviewFeedback";

import { shipmentTimelineDisplay, shipmentDisplayLabel, shipmentDisplayIcon, type TimelineDisplayInput ,} from "@/lib/shipmentTimelineDisplay";
import { PackagePhoto, PackagePhotoGroups } from "@/components/PackagePhoto";
import { httpProductUrl } from "@/lib/packagePhotoDisplay";
import { applyRecipient1211, useRecipient1211Save } from "@/lib/recipient1211";
import { CashShipmentPayPanel1211 } from "@/components/CashShipmentPayPanel1211";
import { ShipmentPaymentPanel, ShipmentPaymentCTA } from "@/components/shipmentActions/ShipmentPaymentPanel";
import { ShipmentCancellationPanel } from "@/components/shipmentActions/ShipmentCancellationPanel";
import { cashMoney1211 } from "@/components/cashWallet1211";
import type { CashApplyResult } from "@shared/cashWallet";
const shipmentIcons = { warehouse: Warehouse, container: Container, ship: Ship, inspection: Search, truck: Truck, delivery: Home, clock: Clock ,};
function ShipmentIcon({ status, pending = false ,}: { status: string; pending?: boolean ;}) { const Icon = shipmentIcons[shipmentDisplayIcon(status, pending)]; return (<Icon className="h-5 w-5 text-primary shrink-0" aria-label={shipmentDisplayLabel(status, pending)} />); }
// ADDITIONAL_SERVICES is now fetched from backend (admin.serviceItems.list)

export default function Shipments() {
  return (
    <UserDashboardLayout>
      <SessionShipments />
    </UserDashboardLayout>
  );
}

function SessionShipments() { const session = useWSSession(); return session.accountId === null ? (<p><UiText id="copy.b1b3e7d295b41451bae9" fallback={"請登入後查看本人集運單。"} /></p> ): (<ShipmentsContent key={`${session.accountId}:${session.epoch}`} />); }
export function Timeline({ shipment, pending = false ,}: { shipment: TimelineDisplayInput & { cancellation?: import("@shared/shipmentCancellationDisplay").ShipmentCancellationDisplay }; pending?: boolean ;}) {
  const display = shipmentTimelineDisplay(shipment);
  return (<section aria-label="物流進度" className="space-y-3 py-2">
    <p className="text-sm">目前狀態：{shipmentPrimaryStatus(shipment, shipmentDisplayLabel(shipment.status, pending))}</p>
    <div className="flex flex-wrap gap-3">{display.stages.map(stage => { const Icon = shipmentIcons[stage.icon]; return (<div key={stage.status} className={`min-w-0 max-w-full rounded-lg border px-3 py-2 text-center ${stage.current ? "border-primary bg-primary/5 text-primary" : "text-muted-foreground"}`} aria-label={`${stage.label}，${stage.current ? "目前狀態" : stage.recorded ? "已有紀錄" : "尚無紀錄"}`}><Icon className="w-5 h-5 mx-auto" /><p className="text-xs mt-1">{stage.label}</p><p className="text-xs mt-1">{stage.current ? "目前狀態" : stage.recorded ? "已有紀錄" : "尚無紀錄"}</p></div>); })}</div>
    <h4 className="text-sm font-medium">物流歷程</h4>
    {display.events.length ? (<ol className="space-y-2">{display.events.map(event => (<li key={event.key} className="text-sm flex flex-wrap gap-2"><span>{event.label}</span><time dateTime={event.occurredAt} className="text-muted-foreground">{formatShipmentInstant(event.occurredAt) ?? "未提供"}</time>{event.publicReason && <span>{event.publicReason}</span>}</li>))}</ol> ): (<p className="text-sm text-muted-foreground"><UiText id="copy.856dc92f34bd621b1da1" fallback={"尚無可顯示的物流歷程，請依目前狀態查看進度。"} /></p>)}
    {["RETURNED", "CANCELLED"].includes(shipment.status) ? (<p className="text-sm"><UiText id="copy.64464869a852a8965853" fallback={"此集運單已退回或取消，請到包裹清單確認後續安排。"} /></p> ): null}
  </section>);
}

export function ShipmentsContent() {
  const { t } = useLanguage();
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState<string | undefined>();
  const [sort, setSort] = useState<ShipmentListSort>("created_desc");
  const session = useWSSession();
  const [showCreate, setShowCreate] = useState(false);
  const [viewId, setViewId] = useState<number | null>(null);
  const [focusPayment, setFocusPayment] = useState(false);
  const openPayment = (id: number) => { setFocusPayment(true); setViewId(id); };
  const [proofUploading, setProofUploading] = useState(false);
  const proofInputRef = useRef<HTMLInputElement>(null);
  const searchString = useSearch();
  const [, navigate] = useLocation();
  const [preSelectedPkgIds, setPreSelectedPkgIds] = useState<number[]>([]);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [selectMode, setSelectMode] = useState(false);
  const [showDisclaimer, setShowDisclaimer] = useState(false);
  const [disclaimerAgreed, setDisclaimerAgreed] = useState(false);
  const [cashLockedIds, setCashLockedIds] = useState<number[]>([]);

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
      setFocusPayment(params.get("pay") === "1");
      setViewId(shipmentId);
      navigate("/dashboard/shipments", { replace: true });
    }
    if (params.has("payment")) {
      toast.info("付款結果請以本單最新紀錄為準；返回頁面不代表核款完成。");
      navigate("/dashboard/shipments", { replace: true });
    }
  }, [searchString]);  // eslint-disable-line react-hooks/exhaustive-deps
  const list = useWSRead(`shipments:${statusFilter ?? "all"}:${sort}:${page}:20`, () => utils.shipments.list.fetch({ page, limit: 20, status: statusFilter, sort ,}), true, value => value.dataReadAt);
  const data = list.value;
  const detailRead = useWSRead(`shipment:${viewId}`, () => utils.shipments.getById.fetch({ id: viewId! }), viewId !== null, value => value.dataReadAt);
  const detail = detailRead.value;
  const batchCancelMutation = trpc.shipments.batchCancel.useMutation({ onSuccess: result => { if (!isCurrentWebSession(session)) return; toast.success(`本次已取消 ${result.cancelled.length} 筆，未取消 ${result.skipped.length} 筆；請查看最新紀錄。`); setSelectedIds([]); setSelectMode(false); void list.reload(); void utils.packages.list.invalidate(); }, onError: e => { if (isCurrentWebSession(session)) toast.error(safeOperationError(e)); } ,});
  const items = data?.data ?? [];
  const total = data?.total;
  useEffect(() => { if (total !== undefined && page > Math.max(1, Math.ceil(total / 20))) { setPage(Math.max(1, Math.ceil(total / 20))); toast.info("資料已更新，已返回可查看頁面。"); } }, [total, page]);
  useEffect(() => {
    if (!list.hasConfirmedData || !selectedIds.length) return;
    let active = true;
    void revalidateShipmentSelection(selectedIds, id => utils.shipments.getById.fetch({ id })).then(next => { if (active && isCurrentWebSession(session)) setSelectedIds(next); });
    return () => { active = false; };
  }, [data]);
  // Fetch disclaimer clauses dynamically from backend
  const { data: disclaimerData, isLoading: disclaimerLoading } = trpc.public.getDisclaimer.useQuery();
  const disclaimerClauses = disclaimerData?.clauses ?? [
    { num: 1, text: "請您誠實提供託運物品之真實品名、價值、數量等相關資訊，若因不實申報、隱瞞貨物性質導致貨物延誤、海關查驗、罰鍰或產生其他延伸費用，相關損失與費用均由您自行承擔。" ,},
    { num: 2, text: "傢俱、玻璃、陶瓷、大理石、岩板等易損物品，敬請託運人自行要求廠商加強包裝防護，運送過程中若發生破損，我方不予理賠。" ,},
    { num: 3, text: "海運服務僅配送至台灣指定地點，標準服務不含上樓、進門；如需上樓服務可另行加價，重物搬運請您主動協助配合。" ,},
    { num: 4, text: "超重貨物請您自行聯繫台灣當地堆高機業者協助作業，相關費用由您支付；如需堆高機聯繫資訊，可向配送司機詢問。" ,},
    { num: 5, text: "易碎品原則上不予承運，若您堅持託運並自行完善包裝，且自願承擔運送途中一切破碎、毀損風險，可視為例外情形。" ,},
    { num: 6, text: "本運送服務採保丟不保損約定，即僅對貨物遺失承擔約定責任，運送過程中因顛簸、碰撞等造成之破損、刮傷、變形等不在理賠範圍內。" ,},
  ];

  // Fetch bank info for unpaid shipment reminders
  const { data: bankSettingForList } = trpc.public.setting.useQuery({ key: "bank_info" ,});
  const bankInfoForList = (() => {
    const raw = (bankSettingForList as { value?: unknown } | null | undefined)?.value;
    if (!raw) return null;
    if (typeof raw === "object") return raw as Record<string, unknown>;
    if (typeof raw === "string") { try { return JSON.parse(raw); } catch { return null; } }
    return null;
  })();

  // Cancellable statuses for batch selection
  const CANCELLABLE = ["AWAITING_REVIEW", "PENDING_PAYMENT", "PENDING", "OCEAN_EXPRESS",];
  const cancellableItems = items.filter((s: any) => CANCELLABLE.includes(s.status));
  const toggleSelect = (id: number) => !list.pending && setSelectedIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  const toggleSelectAll = () => { if (!list.pending) setSelectedIds(prev => togglePageSelection(prev, cancellableItems.map(s => s.id))); };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{t("集運單")}</h1>
          <p className="text-muted-foreground">打包回台灣</p>
        </div>
        {/* Disclaimer Dialog */}
        <Dialog open={showDisclaimer} onOpenChange={o => { setShowDisclaimer(o); if (!o) setDisclaimerAgreed(false); }}>
          <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-amber-600">
                <ShieldAlert className="h-5 w-5" />
                免責聲明
              </DialogTitle>
              <DialogDescription><UiText id="copy.50c2bcbac0cddce3edd5" fallback={"下單前請務必詳閱以下條款，訂單提交並完成付款即視為您已充分閱讀、理解並同意本聲明全部內容。"} /></DialogDescription>
            </DialogHeader>
            <div className="space-y-3 text-sm">
              {disclaimerLoading ? (
                <div className="flex items-center justify-center py-4"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
              ) : (disclaimerClauses.map(({ num, text }) => (
                <div key={num} className="flex gap-3 p-3 rounded-lg bg-muted/50 border border-border">
                  <span className="flex-shrink-0 w-6 h-6 rounded-full bg-amber-100 text-amber-700 text-xs font-bold flex items-center justify-center mt-0.5">{num}</span>
                  <p className="text-muted-foreground leading-relaxed">{text}</p>
                </div>
              )))}
            </div>
            <div className="flex items-start gap-3 p-3 rounded-lg border border-primary/30 bg-primary/5 mt-2">
              <Checkbox
                id="disclaimer-agree"
                checked={disclaimerAgreed}
                onCheckedChange={v => setDisclaimerAgreed(!!v)}
                className="mt-0.5"
              />
              <label htmlFor="disclaimer-agree" className="text-sm font-medium cursor-pointer leading-relaxed"><UiText id="copy.49ef11150ff2409468a8" fallback={"我已詳細閱讀並充分理解以上免責聲明，同意接受上述所有條款約定。"} /></label>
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
        <Dialog open={showCreate} onOpenChange={o => { setShowCreate(o); }} key={showCreate ? `wizard-${preSelectedPkgIds.join("-")}` : "wizard-closed"}>
          <DialogContent className="w-[calc(100vw-2rem)] max-w-[42rem] sm:max-w-[42rem] min-w-0 max-h-[90dvh] overflow-y-auto p-0 [overflow-wrap:anywhere] [&>*]:min-w-0 [&>[data-slot=dialog-close]]:min-w-[44px] [&>[data-slot=dialog-close]]:min-h-[44px] [&>[data-slot=dialog-close]]:flex [&>[data-slot=dialog-close]]:items-center [&>[data-slot=dialog-close]]:justify-center">
            <DialogTitle className="sr-only">{t("建立集運單")}</DialogTitle>
            <DialogDescription className="sr-only"><UiText id="copy.df184864dc4f57d72b0d" fallback={"選擇包裹並填寫收件人資訊以建立集運單"} /></DialogDescription>
            <CreateShipmentWizard onClose={() => { setShowCreate(false); setPreSelectedPkgIds([]); }} initialPackageIds={preSelectedPkgIds} disclaimerAgreedByUser={true} />
          </DialogContent>
        </Dialog>
      </div>

      {/* Filters */}
      <CustomerFilterSelect label="集運狀態" value={statusFilter ?? ""} disabled={list.pending}
        options={[{ value: "", label: t("全部") }, ...Object.entries(STATUS_MAP).filter(([k]) => !["CANCELLED", "RETURNED"].includes(k)).map(([value, { label }]) => ({ value, label }))]}
        onChange={value => { setStatusFilter(value || undefined); setPage(1); }} />

      <div className="flex flex-wrap items-center gap-3"><label htmlFor="shipment-sort">排序</label><select id="shipment-sort" aria-label="集運單排序" value={sort} disabled={list.pending} className="min-h-11 border rounded px-3" onChange={e => { setSort(e.target.value as ShipmentListSort); setPage(1); }}><option value="created_desc">建立日期：新到舊</option><option value="created_asc">建立日期：舊到新</option><option value="updated_desc">集運資料最近更新</option><option value="progress_asc">物流進度：前到後</option></select><Button variant="outline" disabled={list.pending} onClick={() => { void list.reload(); }}>重新讀取集運單</Button></div>
      {/* Batch Actions */}
      {items.length > 0 && (
        <div className="flex items-center gap-2 flex-wrap">
          <Button variant="outline" size="sm" onClick={() => { setSelectMode(!selectMode); setSelectedIds([]); }}>
            {selectMode ? "取消選取" : "批量操作"}
          </Button>
          {selectMode && (
            <>
              <Button variant="outline" size="sm" onClick={toggleSelectAll}>
                {cancellableItems.length > 0 && cancellableItems.every(s => selectedIds.includes(s.id)) ? "取消全選" : "全選可取消"}
              </Button>
              <Button
                variant="destructive" size="sm"
                disabled={selectedIds.length === 0 || batchCancelMutation.isPending || list.pending || selectedIds.some(id=>cashLockedIds.includes(id))}
                onClick={() => {
                  if (confirm(`確定要批量取消 ${selectedIds.length} 筆集運單？取消後包裹會回到已入倉，已提交的匯款憑證會保留；取消不代表退款或付款撤銷，若已實際匯款，請聯絡客服核對款項。`)) {
                    batchCancelMutation.mutate({ ids: selectedIds });
                  }
                }}
              >
                {batchCancelMutation.isPending ? (<Loader2 className="h-3 w-3 animate-spin mr-1" /> ): (<Trash2 className="h-3 w-3 mr-1" />)}
                批量取消 ({selectedIds.length})
              </Button>
            </>
          )}
        </div>
      )}

      {/* Shipment List */}
      <RecoverableSection phase={list.hasConfirmedData ? "refresh" : "initial"} hasConfirmedData={list.hasConfirmedData} pending={list.pending} failureKind={list.failureKind} onRetryRead={list.reload} resourceLabel="集運單" resetKey={`${session.epoch}:${statusFilter}:${sort}:${page}`}>
        {items.length ? (<div className="space-y-3">{items.map(s => (<ShipmentCard key={s.id} shipment={s} cancelLocked={cashLockedIds.includes(s.id)} onView={() => { setFocusPayment(false); setViewId(s.id); }} onPay={openPayment} onCancel={() => { setFocusPayment(false); setViewId(s.id); }} selectMode={selectMode && !list.pending} selected={selectedIds.includes(s.id)} onToggleSelect={() => toggleSelect(s.id)} bankInfo={bankInfoForList} />))}</div> ): (<div className="text-center py-10"><p>{statusFilter ? "目前篩選沒有符合的集運單" : "目前沒有集運單紀錄"}</p><Button variant="outline" onClick={() => navigate("/dashboard/packages")}>前往包裹清單</Button></div>)}
      </RecoverableSection>
      {total !== undefined && (<PaginationBar page={page} total={total} limit={20} onPageChange={next => { if (!list.pending) setPage(next); }} />)}

      {/* Detail Dialog */}
      <Dialog open={viewId !== null} onOpenChange={o => !o && setViewId(null)}>
        <DialogContent className="w-[calc(100vw-2rem)] max-w-[42rem] sm:max-w-[42rem] min-w-0 max-h-[90dvh] overflow-y-auto p-4 sm:p-6 [overflow-wrap:anywhere] [&>*]:min-w-0 [&>[data-slot=dialog-close]]:min-w-[44px] [&>[data-slot=dialog-close]]:min-h-[44px] [&>[data-slot=dialog-close]]:flex [&>[data-slot=dialog-close]]:items-center [&>[data-slot=dialog-close]]:justify-center">
          <DialogHeader className="pr-[44px]"><DialogTitle>集運單詳情</DialogTitle></DialogHeader>
          <RecoverableSection phase={detailRead.hasConfirmedData ? "refresh" : "initial"} hasConfirmedData={detailRead.hasConfirmedData} pending={detailRead.pending} failureKind={detailRead.failureKind} onRetryRead={detailRead.reload} resourceLabel="集運單詳情" resetKey={`${session.epoch}:${viewId}`}>
            {detail && (<ShipmentDetail key={`${session.epoch}:${viewId}`} focusPayment={focusPayment} detail={detail} cashLocked={cashLockedIds.includes(detail.id)} onCashLock={locked=>setCashLockedIds(ids=>locked ? Array.from(new Set([...ids,detail.id])) : ids.filter(id=>id!==detail.id))} onCashRefresh={()=>{void detailRead.reload();void list.reload();}} />)}
          </RecoverableSection>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ─── Create Shipment Wizard (Step-by-step) ───
type WizardStep = "packages" | "recipient" | "preview" | "confirm";

// The shared controller accepts several operation kinds; packing may open only
// the single shipment proved by this authenticated original-key lookup.
function originalCreatedShipmentId(result: OperationResult | null): number | null {
  if (result?.state !== "confirmed" || result.resourceType !== "shipment" || !Array.isArray(result.resourceIds) || result.resourceIds.length !== 1) return null;
  const id = result.resourceIds[0];
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

export function CreateShipmentWizard({ onClose, initialPackageIds = [], disclaimerAgreedByUser = false ,}: { onClose: () => void; initialPackageIds?: number[]; disclaimerAgreedByUser?: boolean ;}) {
  const { t } = useLanguage();
  const billingCategoryLabel = useBillingCategoryLabel();
  const { user } = useAuth();
  const session = useWSSession();
  const [, navigate] = useLocation();
  const confirmedShipmentId = useRef<number | null>(null);
  const alive = useRef(true); const submitLock = useRef(false); const previewLock = useRef(false); const previewTurn = useRef(0);
  const current = () => alive.current && isCurrentWebSession(session);
  const attempt = useRef<ReturnType<typeof createOperationController> | null>(null);
  const [submitState, setSubmitState] = useState<|"not_sent" | "submitting" | "succeeded" | "rejected" | "unknown" | "checking">("not_sent");
  const coldLock = useRef(true);
  const [coldUnresolved, setColdUnresolved] = useState(false);
  const [indexNotice, setIndexNotice] = useState("");
  useEffect(() => { alive.current = true; return () => { alive.current = false; previewTurn.current++; attempt.current?.invalidate(); }; }, [session.epoch]);
  const restoreCreateIndex = (recovered: Exclude<ReturnType<typeof loadLegacyOperationIndex>, { state: "empty" }>) => {
    coldLock.current = true;
    const lookup = recovered.state === "found" ? recovered.lookup : recovered.reason === "expired" && recovered.lookups?.length === 1 ? recovered.lookups[0] : null;
    if (!lookup) {
      setColdUnresolved(true); setSubmitState("unknown");
      setIndexNotice("上次建立集運單的結果暫時無法確認，目前先暫停再次建立。請聯繫客服確認，勿重複送出。");
      return;
    }
    attempt.current = createOperationController(lookup, session, current);
    attempt.current.dispatch(); attempt.current.fail(); setSubmitState("unknown");
    if (recovered.state === "unresolved") setIndexNotice("上次建立集運單的查詢期限已過，但仍無法確認是否已建立。目前先暫停再次建立；請查看紀錄或聯繫客服，勿重複送出。");
  };
  useEffect(() => {
    attempt.current?.invalidate(); attempt.current = null; confirmedShipmentId.current = null;
    coldLock.current = true; setColdUnresolved(false); setSubmitState("not_sent"); setIndexNotice("");
    if (session.accountId === null) return;
    const recovered = loadLegacyOperationIndex(session.accountId, "shipment_create");
    if (recovered.state === "empty") { coldLock.current = false; return; }
    restoreCreateIndex(recovered);
  }, [session.epoch]);
  const clearConfirmedIndex = () => {
    if (current() && session.accountId !== null && attempt.current && !removeOperationIndex(session.accountId, attempt.current.lookup)) setIndexNotice("本次集運單已確認建立，請查看本單紀錄。因查詢紀錄暫時無法更新，請勿重複建立。");
  };
  const [confirmedPreview, setConfirmedPreview] = useState<{ signature: string; value: ReturnType<typeof previewMutation.mutateAsync> extends Promise<infer T> ? T : never ;} | null>(null);
  // Published auth.me helper output is delivery-only; it confers no identity verification.
  const invoiceDeliveryEmail = user?.effectiveInvoiceEmail;
  const [step, setStep] = useState<WizardStep>(initialPackageIds.length > 0 ? "recipient" : "packages");
  const [selectedPkgIds, setSelectedPkgIds] = useState<number[]>(initialPackageIds);
  const [recipientData, setRecipientData] = useState({
    recipientName: "", phone: "", shippingAddress: "", idNumber: "", taxId: "", invoiceTitle: "", note: "",
  });
  const [mixedDialog, setMixedDialog] = useState(false);
  const [previewError, setPreviewError] = useState<{ signature: string; failure: ShipmentPreviewFailure ;} | null>(null);
  const [addressRetry, setAddressRetry] = useState(0);
  const [deliveryRate, setDeliveryRate] = useState(0);
  const [deliveryLocationName, setDeliveryLocationName] = useState("");
  const [expectedProtectionConfig, setExpectedProtectionConfig] = useState<TransportProtectionConfig | undefined>();
  const [selectedServices, setSelectedServices] = useState<Record<string, { selected: boolean; note: string }>>({});
  const [paymentMethod, setPaymentMethod] = useState<|"TRANSFER" | "WALLET" | "ECPAY_CREDIT" | "ECPAY_ATM" | "ECPAY_CVS" | "NEWEBPAY_CREDIT" | "NEWEBPAY_VACC" | "NEWEBPAY_CVS" | "SINOPAC_CREDIT" | "SINOPAC_VACC">("TRANSFER");
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const copyToClipboard = (text: string, field: string) => {
    navigator.clipboard.writeText(text).then(() => {
      setCopiedField(field);
      toast.success(`已複製 ${field}`);
      setTimeout(() => setCopiedField(null), 2000);
    });
  };
  const [shipRemoteResult, setShipRemoteResult] = useState<AddressDeliveryResolution | null>(null);

  const utils = trpc.useUtils();
  // noShipment: true ensures only packages not yet assigned to a shipment are shown
  const packageRead = useWSRead("create-packages:RECEIVED:unassigned:1:100", () => utils.packages.list.fetch({ page: 1, limit: 100, status: "RECEIVED", noShipment: true ,}));
  const availablePackages = packageRead.value;
  const recipientRead = useWSRead("create-recipients", () => utils.recipients.list.fetch());
  const recipients = recipientRead.value;
  const recipientSave = useRecipient1211Save(recipientData, recipientRead.reload);
  const { data: bankSetting } = trpc.public.setting.useQuery({ key: "bank_info" ,});
  // These channels remain hidden regardless of returned config; this release adds no payment channel.
  const ecpayEnabled = false, walletEnabled = false, newebpayEnabled = false, sinopacEnabled = false;
  const walletData: { balance: string } | undefined = undefined;
  // Parse bank info - handle both string (JSON.stringify'd) and object (direct json field)
  const bankInfo = (() => {
    const raw = bankSetting?.value;
    if (!raw) return null;
    if (typeof raw === "object") return raw as Record<string, unknown>;
    if (typeof raw === "string") { try { return JSON.parse(raw); } catch { return null; } }
    return null;
  })();
  // Fetch service items from backend (replaces hardcoded ADDITIONAL_SERVICES)
  const { data: serviceItemsData } = trpc.shipments.listServiceItems.useQuery();
  const dynamicServiceItems = useMemo(() => (serviceItemsData ?? []).map(item => ({
    ...item, id: String(item.id),
    price: item.pricingBasis === "BASIC_FREIGHT_PERCENTAGE" ? null : item.price,
    protection: readTransportProtectionConfig(item.protection),
    description: item.description ?? "", remark: item.remark ?? undefined,
  })), [serviceItemsData]);
  // A refreshed name/config cannot silently replace the terms the member selected.
  const protectionService = dynamicServiceItems.find(item => item.pricingBasis === "BASIC_FREIGHT_PERCENTAGE");
  const liveProtectionSignature = JSON.stringify(protectionService ? [protectionService.name, protectionService.protection] : null);

  const previewMutation = trpc.shipments.preview.useMutation();
  const createMutation = trpc.shipments.create.useMutation();
  const inspectionConfig = trpc.warehouseOperations.getConfig.useQuery(undefined, {retry:false});
  const [inspectionAuthorized,setInspectionAuthorized] = useState(false);
  const inspectionSelection = inspectionAuthorized && inspectionConfig.data?.inspectionEnabled ? {packageIds:selectedPkgIds,expectedConfigRevision:inspectionConfig.data.revision,termsVersion:inspectionConfig.data.inspectionTermsVersion,authorized:true as const} : undefined;
  const previewSignature = JSON.stringify([selectedPkgIds, recipientData, selectedServices, shipRemoteResult, inspectionSelection, expectedProtectionConfig, liveProtectionSignature]);
  const signatureRef = useRef(previewSignature); signatureRef.current = previewSignature;
  // RECEIVED read filters also contain legacy ARRIVED; display aliases alone never authorize selection.
  const availPkgs: any[] = useMemo(() => ((availablePackages as PaginatedResponse<any> | undefined)?.data ?? [])
    .filter(pkg => pkg.userId === session.accountId && isPackageReadyToShip(pkg)), [availablePackages, session.accountId]);
  const walletBalance = 0;

  const validCompanyInvoice = () => {
    const taxId = recipientData.taxId.trim(), title = recipientData.invoiceTitle.trim();
    if (!taxId && !title) return true;
    if (!/^[0-9]{8}$/.test(taxId)) { toast.error("公司統一編號須為 8 碼數字"); return false; }
    if (!title) { toast.error("開立公司發票時，請填寫公司發票抬頭"); return false; }
    return true;
  };
  const goToPreview = async () => {
    if (!current() || coldLock.current || submitLock.current || submitState !== "not_sent" || previewLock.current) return;
    if (!recipientData.recipientName || !recipientData.phone || !recipientData.shippingAddress || !recipientData.idNumber) { toast.error("請填寫完整收件人資訊"); return; }
    if (!shipRemoteResult) { toast.error("派送費尚未確認，請補充完整地址或聯絡客服。"); return; }
    if (!validCompanyInvoice()) return;
    previewLock.current = true; const turn = ++previewTurn.current, signature = previewSignature; setConfirmedPreview(null); setPreviewError(null);
    try {
      const services = Object.entries(selectedServices).filter(([, value]) => value.selected).map(([key]) => key);
      const value = await previewMutation.mutateAsync({ packageIds: selectedPkgIds, shippingAddress: recipientData.shippingAddress, deliveryLocationRate: deliveryRate, deliveryLocationName: deliveryLocationName || undefined, selectedServiceIds: services.length ? services : undefined, remoteSelection: shipRemoteResult.remoteSelection, expectedRemoteRevision: shipRemoteResult.configRevision, inspectionSelection, expectedProtectionConfig });
      if (!current() || turn !== previewTurn.current || signatureRef.current !== signature) return;
      if (!validRemoteRevision(value.remoteDelivery?.configRevision) || value.remoteDelivery?.requiresConfirmation !== false) { toast.error("派送費尚未確認，請重新預覽。"); return; }
      setConfirmedPreview({ signature, value }); setStep("preview");
    } catch (error) { if (current() && turn === previewTurn.current && signatureRef.current === signature) { const failure = shipmentPreviewFailure(error); setPreviewError({ signature, failure }); if (isBillingModeConflict(error)) setMixedDialog(true); else toast.error(failure.message); } }
    finally { previewLock.current = false; }
  };
  const handleSubmit = async () => {
    if (!current() || coldLock.current || submitLock.current || submitState !== "not_sent" || (attempt.current && attempt.current.state !== "not_sent") || !confirmedPreview || confirmedPreview.signature !== previewSignature || signatureRef.current !== previewSignature || !validRemoteRevision(confirmedPreview.value.remoteDelivery?.configRevision)) { if (current()) toast.error("資料已變更，請重新預覽並確認。"); return; }
    if (!validCompanyInvoice()) return;
    if (session.accountId === null) return;
    // Recheck storage before even generating a key. Another pending operation may
    // have appeared while preview was open; it is not a failed local write.
    const recovered = loadLegacyOperationIndex(session.accountId, "shipment_create");
    const preparedLocally = attempt.current?.state === "not_sent" && recovered.state === "found" && JSON.stringify(recovered.lookup) === JSON.stringify(attempt.current.lookup);
    if (recovered.state !== "empty" && !preparedLocally) { restoreCreateIndex(recovered); return; }
    submitLock.current = true;
    // Retry of a proven local not-sent preparation retains its key; never replace unknown identity.
    const originalAttempt = attempt.current ?? createOperationController({ kind: "shipment_create", key: newWSKey() }, session, current);
    attempt.current = originalAttempt;
    const key = originalAttempt.lookup.key;
    if (session.accountId === null || !saveOperationIndex(session.accountId, originalAttempt.lookup)) {
      submitLock.current = false; setSubmitState("not_sent");
      setIndexNotice("尚未送出，也尚未建立集運單。填寫內容已保留，但本機無法保存查詢紀錄；請確認瀏覽器的儲存功能後再手動送出。");
      return;
    }
    if (!current() || attempt.current !== originalAttempt || !originalAttempt.dispatch()) { submitLock.current = false; return; }
    setIndexNotice(""); setSubmitState("submitting");
    const services: Record<string, { selected: boolean; name: string; note: string }> = {};
    for (const [id, svc] of Object.entries(selectedServices)) if (svc.selected) services[id] = { ...svc, name: dynamicServiceItems.find(item => item.id === id)?.name ?? "附加服務" ,};
    try {
      const result = await createMutation.mutateAsync({ ...recipientData, taxId: recipientData.taxId || undefined, invoiceTitle: recipientData.invoiceTitle || undefined, note: recipientData.note || undefined, packageIds: selectedPkgIds, additionalServices: Object.keys(services).length ? services : undefined, deliveryLocationRate: deliveryRate, deliveryLocationName: deliveryLocationName || undefined, expectedRemoteRevision: confirmedPreview.value.remoteDelivery.configRevision, remoteSelection: shipRemoteResult?.remoteSelection, paymentMethod: "TRANSFER", usePoints: 0, appRequestKey: key, disclaimerAgreed: disclaimerAgreedByUser, origin: window.location.origin, inspectionSelection, expectedProtectionConfig });
      if (!current() || attempt.current !== originalAttempt) return;
      const validResult = Number.isSafeInteger(result?.id) && result.id > 0 && typeof result.shipmentNo === "string" && !!result.shipmentNo.trim();
      originalAttempt.success(validResult);
      if (validResult) confirmedShipmentId.current = result.id;
      setSubmitState(originalAttempt.state);
      if (originalAttempt.state === "succeeded") { clearConfirmedIndex(); toast.success("集運單已建立，費用與付款資格請查看本單紀錄。"); void utils.shipments.list.invalidate(); void utils.packages.list.invalidate(); }
    } catch (error) { if (current() && attempt.current === originalAttempt) { originalAttempt.fail(); setSubmitState(originalAttempt.state); if (isBillingModeConflict(error)) { setMixedDialog(true); setConfirmedPreview(null); } } }
    finally { submitLock.current = false; }
  };
  const confirmCreateResult = async () => {
    const originalAttempt = attempt.current;
    if (!current() || submitLock.current || !originalAttempt || originalAttempt.lookup.kind !== "shipment_create" || originalAttempt.state !== "unknown") return;
    submitLock.current = true; setSubmitState("checking");
    try {
      const result = await originalAttempt.confirm(async input => {
        if (!current() || attempt.current !== originalAttempt) return { state: "unconfirmed" };
        const receipt = await utils.operationResults.get.fetch(input, { staleTime: 0, retry: false });
        if (!current() || attempt.current !== originalAttempt || originalCreatedShipmentId(receipt) === null) return { state: "unconfirmed" };
        return receipt;
      });
      if (!current() || attempt.current !== originalAttempt) return;
      const nextState = ((): SubmitState => originalAttempt.state)();
      if (nextState === "succeeded") {
        confirmedShipmentId.current = originalCreatedShipmentId(result);
        clearConfirmedIndex(); void utils.shipments.list.invalidate(); void utils.packages.list.invalidate();
      }
      setSubmitState(nextState);
    } finally { submitLock.current = false; }
  };
  const viewCreateRecord = async () => {
    if (!current() || submitLock.current || !attempt.current) return;
    if (attempt.current.state === "unknown") { await confirmCreateResult(); return; }
    const id = confirmedShipmentId.current;
    if (attempt.current.state !== "succeeded" || id === null || !Number.isSafeInteger(id) || id < 1) return;
    try { navigate(`/dashboard/shipments?shipmentId=${id}`); onClose(); }
    catch { if (current()) toast.info("集運單已建立，暫時無法開啟本單，請稍後再查看，勿重複建立。"); }
  };
  const preview = confirmedPreview?.signature === previewSignature ? confirmedPreview.value : undefined;
  const packingPending = readPackingSnapshot(preview?.breakdown)?.pending === true;
  const protectionSnapshot = savedProtection(preview?.breakdown);
  // Creation never redeems points. Only a saved, confirmed shipment can do so.
  const finalPayable = preview?.totalCost != null ? Math.max(0, preview.totalCost) : 0;

  // 計算線上支付手續費（從 preview API 取得手續費率）
  const isEcpayPayment = ["ECPAY_CREDIT", "ECPAY_ATM", "ECPAY_CVS"].includes(paymentMethod);
  const isNewebpayPayment = ["NEWEBPAY_CREDIT", "NEWEBPAY_VACC", "NEWEBPAY_CVS",].includes(paymentMethod);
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
    if (!current() || recipientRead.pending || recipientRead.failureKind || !recipientRead.hasConfirmedData) return;
    const r = (recipients as Recipient[] | undefined)?.find((r: Recipient) => String(r.id) === recipientId && r.userId === session.accountId);
    if (!r) return;
    setRecipientData(prev => ({ ...prev, ...applyRecipient1211(r) }));
    // Even the same address must discard a previous manual delivery choice and
    // automatically resolve through a fresh AddressInput, never a saved fee.
    handleAddressChange(r.address || "");
    setAddressRetry(previous => previous + 1);
  };

  const handleAddressChange = (addr: string) => { previewTurn.current++; setConfirmedPreview(null); setPreviewError(null); setShipRemoteResult(null); setDeliveryRate(0); setDeliveryLocationName(""); setRecipientData(prev => ({ ...prev, shippingAddress: addr })); };

  return (
    <div className="min-w-0 w-full max-w-full [overflow-wrap:anywhere]">
      <AlertDialog open={mixedDialog} onOpenChange={setMixedDialog}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>計費類型需確認</AlertDialogTitle><AlertDialogDescription>{BILLING_MODE_CONFLICT_MESSAGE}</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogAction>我知道了</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
      {/* Invoice delivery default and identity verification are independent. */}
      {user && (
        <div className="mx-6 mt-4 flex flex-wrap items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-800 px-3 py-2.5">
          <ShieldAlert className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0">
            <p className="text-xs font-medium text-amber-800 dark:text-amber-300">發票寄送 Email</p>
            <p className="text-xs text-amber-700 dark:text-amber-400 mt-0.5">{invoiceDeliveryEmail === undefined ? "暫時無法確認發票寄送 Email，請至個人資料確認。" : invoiceDeliveryEmail ? `新發票預設寄送至 ${invoiceDeliveryEmail}；請確認地址正確。` : "尚未設定發票寄送 Email，請至個人資料填寫並再次確認。"}<UiText id="copy.e01f2805c782c204b145" fallback={"寄送地址確認不等於身份 Email 驗證，亦不代表本單已付款或已開票。"} /></p>
          </div>
          <a href="/dashboard/profile" className="shrink-0 text-xs font-medium text-amber-700 dark:text-amber-300 underline underline-offset-2 hover:no-underline">
            確認寄送資料
          </a>
        </div>
      )}
      {/* Wizard Header */}
      <div className="px-6 pt-6 pb-4 border-b">
        <h2 className="text-lg font-bold">{t("建立集運單")}</h2>
        <div className="flex flex-wrap items-center gap-2 mt-3 min-w-0">
          {(["packages", "recipient", "preview", "confirm"] as WizardStep[]).map((s, i) => {
            const labels = ["選擇包裹", "收件資訊", "費用預覽", "確認集運"];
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
                {i < 3 && (<div className={`w-3 sm:w-6 h-0.5 mx-1 ${isActive && !isCurrent ? "bg-primary/30" : "bg-muted"}`} />)}
              </div>
            );
          })}
        </div>
      </div>

      <div className="px-6 py-5">
        <RecoverableSection phase={packageRead.hasConfirmedData ? "refresh" : "initial"} hasConfirmedData={packageRead.hasConfirmedData} pending={packageRead.pending} failureKind={packageRead.failureKind} onRetryRead={packageRead.reload} resourceLabel="可集運包裹" resetKey={session.epoch}><span className="sr-only">可集運包裹已取得</span></RecoverableSection>
        {submitState !== "not_sent" && !coldUnresolved && (<OperationFeedback operationIdentity={attempt.current} state={submitState} pending={submitState === "submitting" || submitState === "checking"} onViewRecord={viewCreateRecord} onConfirmResult={confirmCreateResult} successLabel="集運單已建立，費用與付款資格請查看本單紀錄。" />)}
        {indexNotice && <p role="alert">{indexNotice}</p>}
        <fieldset disabled={coldUnresolved || submitState !== "not_sent"} className="min-w-0 border-0 p-0 m-0" aria-label="集運建立資料">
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
                  <label key={pkg.id} className="customer-choice flex items-center gap-3 cursor-pointer hover:bg-accent/50 rounded-lg p-3 border transition-colors">
                    <Checkbox
                      checked={selectedPkgIds.includes(pkg.id)}
                      onCheckedChange={checked => {
                        if (!current() || packageRead.pending || packageRead.failureKind || !packageRead.hasConfirmedData || pkg.userId !== session.accountId || !isPackageReadyToShip(pkg)) return;
                        setSelectedPkgIds(prev => checked ? [...prev, pkg.id] : prev.filter(id => id !== pkg.id));
                      }}
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium">{pkg.productName || "未命名"}</span>
                        <span className="text-xs text-muted-foreground font-mono">{pkg.trackingNumber}</span>
                      </div>
                      {httpProductUrl(pkg.productUrl) ? (<a href={httpProductUrl(pkg.productUrl)!} target="_blank" rel="noopener noreferrer" className="text-primary text-sm min-h-12 inline-flex items-center gap-1"><ExternalLink className="h-4 w-4" />開啟商品連結</a> ): (<p className="text-xs text-muted-foreground mt-2">尚未提供有效的商品連結</p>)}
                <div className="mt-3"><PackagePhotoGroups item={pkg} /></div>
                {pkg.arrivedBoxesJson && Array.isArray(pkg.arrivedBoxesJson) && pkg.arrivedBoxesJson.length > 0 && (
                        <div className="text-xs text-muted-foreground mt-1">
                          {pkg.arrivedBoxesJson.length} 箱 | {" "}{pkg.arrivedBoxesJson.map((b: any) => `${b.weight || 0}kg`).join(" + ")}
                        </div>
                      )}
                    </div>
                  </label>
                ))}
              </div>
            ) : (
              <div className="text-center py-8">
                <Package className="h-10 w-10 text-muted-foreground/30 mx-auto mb-3" />
                <p className="text-sm text-muted-foreground"><UiText id="copy.7dda1e33fc3fd4139cc6" fallback={"目前沒有已入庫的包裹可以集運"} /></p>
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
            {previewError?.signature === previewSignature && (<section role="alert" aria-label="費用預覽尚未完成" className="rounded-lg border border-amber-300 bg-amber-50 p-4 space-y-3 text-amber-950">
              <p className="font-semibold">費用預覽尚未完成</p><p>{previewError.failure.message}</p>
              <div className="flex flex-wrap gap-2">
                {["packages", "supplement"].includes(previewError.failure.recovery) && (<Button type="button" variant="outline" onClick={() => { if (!current() || previewLock.current) return; setStep("packages"); void packageRead.reload(); }}>重新讀取並選擇包裹</Button>)}
                {previewError.failure.recovery === "supplement" && (<a className="inline-flex min-h-11 items-center rounded border px-3 underline" href="/dashboard/packages" target="_blank" rel="noopener noreferrer">另開包裹頁補交資料</a>)}
                {previewError.failure.recovery === "address" && (<Button type="button" variant="outline" onClick={() => { if (!current() || previewLock.current) return; previewTurn.current++; setConfirmedPreview(null); setPreviewError(null); setShipRemoteResult(null); setDeliveryRate(0); setDeliveryLocationName(""); setAddressRetry(previous => previous + 1); }}>重新確認派送地區</Button>)}
                {previewError.failure.recovery === "retry" && (<Button type="button" variant="outline" disabled={previewMutation.isPending} onClick={() => { void goToPreview(); }}>重試費用預覽</Button>)}
              </div>
            </section>)}
            <div className="flex flex-wrap items-center justify-between gap-3 min-w-0">
              <h3 className="font-semibold flex items-center gap-2 min-w-0">
                <Truck className="h-4 w-4 text-primary shrink-0" />
                收件人資訊
              </h3>
              <Button type="button" variant="outline" disabled={recipientSave.disabled} onClick={recipientSave.save} className="min-h-[44px] h-auto min-w-[44px] max-w-full whitespace-normal break-words rounded-lg border-primary/30 text-primary hover:bg-primary/5 px-3 py-2">
                {recipientSave.phase === "saving" ? <Loader2 className="h-4 w-4 shrink-0 animate-spin" /> : recipientSave.savedCurrent ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <Plus className="h-4 w-4 shrink-0" />}
                <span className="min-w-0">設定為常用收件人</span>
              </Button>
            </div>
            {recipientSave.savedCurrent && <p role="status" className="text-sm text-primary"><UiText id="copy.4ecb95bedbd08827f4f6" fallback={"已保存為常用收件人，未變更預設收件人。"} /></p>}
            {recipientSave.savedPrevious && <p role="status" className="text-sm text-primary"><UiText id="copy.f7a187caada7eba76363" fallback={"先前送出的收件資料已保存；目前表單內容不同，尚未保存。"} /></p>}
            {["unknown", "checking"].includes(recipientSave.phase) && <section role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-3 space-y-2 text-sm text-amber-950">
              <p>保存結果尚未確認，請勿重複新增。僅能重新讀取本人清單，確認剛才送出的完整收件資料；找不到也不會自動重送。</p>
              <Button type="button" variant="outline" disabled={recipientSave.phase === "checking"} onClick={recipientSave.confirm} className="min-h-[44px] h-auto max-w-full whitespace-normal break-words rounded-lg px-3 py-2">{recipientSave.phase === "checking" ? "確認中…" : "重新確認保存結果"}</Button>
            </section>}

            {Boolean((recipients as Recipient[] | undefined)?.length) && (
              <div>
                <Label htmlFor="shipment-recipient1211" className="text-xs text-muted-foreground">快速填入常用收件人</Label>
                <select id="shipment-recipient1211" aria-label="快速填入常用收件人" disabled={recipientRead.pending || !!recipientRead.failureKind || !recipientRead.hasConfirmedData} className="w-full min-w-0 min-h-[44px] border rounded-md px-3 py-2 text-sm bg-background mt-1" defaultValue="" onChange={e => {
                  if (e.target.value) fillFromRecipient(e.target.value);
                  e.target.value = "";
                }}>
                  <option value="">選擇常用收件人...</option>
                  {(recipients as Recipient[]).map((r: Recipient) => (
                    <option key={r.id} value={r.id}>{r.name} - {r.phone}</option>
                  ))}
                </select>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
              <div>
                <Label>收件人姓名 *</Label>
                <Input aria-label="集運收件人姓名" value={recipientData.recipientName} onChange={e => setRecipientData(prev => ({ ...prev, recipientName: e.target.value ,}))} required />
              </div>
              <div>
                <Label>電話 *</Label>
                <Input aria-label="集運收件人電話" value={recipientData.phone} onChange={e => setRecipientData(prev => ({ ...prev, phone: e.target.value ,}))} required />
              </div>
            </div>
            <div>
                <Label>身分證字號 *</Label>
              <Input aria-label="集運收件人身分證字號" value={recipientData.idNumber} onChange={e => setRecipientData(prev => ({ ...prev, idNumber: e.target.value ,}))} placeholder="A123456789" required />
            </div>
            <div>
              <Label className="flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5" />
                收件地址 * {" "}<span className="text-xs text-muted-foreground font-normal">（自動判別偏遠地區）</span>
              </Label>
              <AddressInput className="min-w-0 max-w-full [&_label]:min-w-0 [&_label]:max-w-full [&_input]:min-w-0 [&_input]:w-full [&_button]:min-w-0 [&_button]:max-w-full [&_button]:min-h-[44px] [&_button]:h-auto [&_button]:whitespace-normal" key={addressRetry} shipmentDelivery value={recipientData.shippingAddress} scopeKey={`${session.epoch}:create:${addressRetry}`} onAddressChange={handleAddressChange} onRemoteDetected={result => { if (!current()) return; previewTurn.current++; setConfirmedPreview(null); setPreviewError(null); setShipRemoteResult(result); setDeliveryRate(result?.fee ?? 0); setDeliveryLocationName(result?.label ?? ""); }} required />
            </div>
            <div className="rounded-lg border border-blue-100 bg-blue-50/60 p-3 space-y-3">
              <p className="text-sm font-medium text-blue-900"><UiText id="copy.a176687e06ad17078914" fallback={"企業發票資料（自然人免填）"} /></p>
              <p className="text-xs text-blue-800"><UiText id="copy.ff4fbe95805b226f705c" fallback={"只有需要開立公司發票時才填寫；統一編號須為 8 碼數字，並需同時填寫公司抬頭。"} /></p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
                <div><Label htmlFor="shipment-taxId1211">公司統一編號</Label><Input id="shipment-taxId1211" aria-label="公司統一編號" value={recipientData.taxId} inputMode="numeric" maxLength={8} placeholder="8 碼（選填）" onChange={e => setRecipientData(prev => ({ ...prev, taxId: e.target.value ,}))} /></div>
                <div><Label htmlFor="shipment-invoiceTitle1211">公司發票抬頭</Label><Input id="shipment-invoiceTitle1211" aria-label="公司發票抬頭" value={recipientData.invoiceTitle} placeholder="企業選填" onChange={e => setRecipientData(prev => ({ ...prev, invoiceTitle: e.target.value ,}))} /></div>
              </div>
            </div>

            {/* Additional Services */}
            <div className="border rounded-lg p-4 space-y-3">
              <h3 className="font-semibold text-sm">附加服務（選填）</h3>
              {inspectionConfig.data?.inspectionEnabled ? <label className="customer-choice flex items-start gap-3 border p-3 rounded"><Checkbox checked={inspectionAuthorized} onCheckedChange={v=>setInspectionAuthorized(v===true)} /><span>逐原包開箱驗貨：{new Set(selectedPkgIds).size} 原包 × NT${inspectionConfig.data.inspectionUnitMoneyCents/100}。<br/>{inspectionConfig.data.inspectionTerms}</span></label> : <p className="text-xs text-muted-foreground"><UiText id="copy.00dd1f1229dfad2a73c7" fallback={"逐包開箱價格／條款未配置或未啟用，現在不收開箱費。"} /></p>}
              <div className="space-y-2">
                {dynamicServiceItems.length === 0 ? (
                  <p className="text-sm text-muted-foreground text-center py-4"><UiText id="copy.66e9d646c9ec510b0484" fallback={"目前無可選附加服務，請聯繫客服"} /></p>
                ) : (dynamicServiceItems.map((svc: any) => (
                  <div key={svc.id} className="border rounded p-3 space-y-2">
                    <label className="customer-choice flex items-start gap-2 cursor-pointer">
                      <Checkbox
                        className="mt-0.5"
                        checked={selectedServices[svc.id]?.selected || false}
                        disabled={svc.pricingBasis === "BASIC_FREIGHT_PERCENTAGE" && !svc.protection}
                        onCheckedChange={checked => {
                          previewTurn.current++; setConfirmedPreview(null); setPreviewError(null);
                          setSelectedServices(prev => ({ ...prev, [svc.id]: { selected: checked === true, note: prev[svc.id]?.note || "" } }));
                          if (svc.pricingBasis === "BASIC_FREIGHT_PERCENTAGE") setExpectedProtectionConfig(checked === true && svc.protection ? { ...svc.protection } : undefined);
                        }}
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-medium">{svc.name}</span>
                          {svc.pricingBasis === "BASIC_FREIGHT_PERCENTAGE" ? (
                            <span className="text-xs font-semibold text-primary">{svc.protection ? protectionRateText(svc.protection) : "保障設定待確認"}</span>
                          ) : (<span className="text-xs font-semibold text-primary">{serviceSettingPriceText(svc)}</span>)}
                        </div>
                        {svc.pricingBasis === "BASIC_FREIGHT_PERCENTAGE" && svc.protection ? <div className="text-xs mt-2 space-y-1"><p>{PROTECTION_BASIS_TEXT}</p><p>保障／賠付標準（版本 {svc.protection.termsVersion}）</p><p className="whitespace-pre-wrap">{svc.protection.termsText}</p></div> : null}
                        {svc.pricingBasis !== "BASIC_FREIGHT_PERCENTAGE" && svc.description && svc.description !== `NT$ ${svc.price}` && (
                          <p className="text-xs text-muted-foreground mt-0.5">{svc.description}</p>
                        )}
                      </div>
                    </label>
                    {svc.pricingBasis !== "BASIC_FREIGHT_PERCENTAGE" && svc.remark && (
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
                        onChange={e => setSelectedServices(prev => ({
                          ...prev,
                          [svc.id]: { ...prev[svc.id], note: e.target.value ,},
                        }))}
                      />
                    )}
                  </div>
                )))}
              </div>
            </div>

            <div><Label>{t("備註")}</Label><Textarea value={recipientData.note} onChange={e => setRecipientData(prev => ({ ...prev, note: e.target.value }))} placeholder="其他需求或注意事項" /></div>

            <div className="flex flex-wrap justify-between gap-2 pt-2 min-w-0">
              <Button variant="outline" className="min-h-[44px] h-auto min-w-0 max-w-full whitespace-normal" onClick={() => setStep("packages")}>
                <ArrowLeft className="h-4 w-4 mr-1" /> 上一步
              </Button>
              <Button className="min-h-[44px] h-auto min-w-0 max-w-full whitespace-normal" onClick={goToPreview} disabled={previewMutation.isPending || !shipRemoteResult || submitState !== "not_sent"}>
                {previewMutation.isPending ? (<Loader2 className="h-4 w-4 animate-spin mr-1" /> ): (<Calculator className="h-4 w-4 mr-1" />)}
                預覽費用 <ArrowRight className="h-4 w-4 ml-1" />
              </Button>
            </div>
          </div>
        )}

        {(step === "preview" || step === "confirm") && !preview ? <div role="alert" className="space-y-3"><p><UiText id="copy.7920e9208a9828ca97e0" fallback={"資料或保障設定已變更，舊預覽不可送出。請重新核對服務與條款。"} /></p><Button variant="outline" onClick={() => { setConfirmedPreview(null); setExpectedProtectionConfig(undefined); if (protectionService) setSelectedServices(old => ({ ...old, [protectionService.id]: { selected: false, note: "" } })); setStep("recipient"); }}>返回重新確認</Button></div> : null}
        {/* Step 3: Cost Preview */}
        {step === "preview" && preview && packingPending && (<><SeaExpressPendingCreate busy={createMutation.isPending || submitState !== "not_sent"} onBack={() => setStep("recipient")} onCreate={handleSubmit} />{expectedProtectionConfig ? <section className="border rounded p-4 space-y-2"><h4>運輸保障費待確認</h4><p>{protectionRateText(savedProtectionTerms(preview.breakdown)?.config ?? expectedProtectionConfig)}</p><p>{PROTECTION_BASIS_TEXT}</p><p className="whitespace-pre-wrap">{savedProtectionTerms(preview.breakdown)?.config.termsText ?? expectedProtectionConfig.termsText}</p><p><UiText id="copy.b340d3997927cabfdf47" fallback={"待倉庫實測核定純基本運費後，由後端計算保障費；現在不是零元。"} /></p></section> : null}</>)}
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
                            {pkg.boxIndex && (<span className="text-xs bg-blue-100 text-blue-700 px-1.5 py-0.5 rounded">第{pkg.boxIndex}箱</span>)}
                          </div>
                          {pkg.trackingNumber && (
                            <p className="text-xs text-muted-foreground font-mono mt-0.5">物流編號：{pkg.trackingNumber}</p>
                          )}
                        </div>
                        <span className="font-mono font-bold text-sm ml-2">NT$ {" "}
                          {(pkg.rawFee ?? pkg.finalFee ?? 0).toLocaleString()}</span>
                      </div>
                      <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                        {pkg.type && (<div><span className="text-muted-foreground">品類：</span><span className="font-medium">{billingCategoryLabel(pkg.type)}</span></div>)}
                        {pkg.dims && (<div><span className="text-muted-foreground">尺寸：</span><span className="font-mono">{pkg.dims}</span></div>)}
                        {pkg.weight && (<div><span className="text-muted-foreground">重量：</span><span className="font-mono">{pkg.weight}</span></div>)}
                        {pkg.cai != null && (<div><span className="text-muted-foreground">材積：</span><span className="font-mono">{pkg.cai} 材</span></div>)}
                        {pkg.calcMethod && (
                          <div className="col-span-2">
                            <span className="text-muted-foreground">計費方式：</span>
                            <span className={`font-medium ${pkg.calcMethod === "材積計費" ? "text-orange-600" : "text-blue-600"}`}>{pkg.calcMethod}</span>
                            {pkg.appliedRate && (<span className="text-muted-foreground ml-1">（費率 NT${pkg.appliedRate}/{pkg.calcMethod === "材積計費" ? "材" : "kg"}）</span>)}
                          </div>
                        )}


                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <FeeSummary summary={customerFeeSummary({ phase: "estimate", breakdown: preview.breakdown, total: preview.totalCost ,})} />
            </div>

            {/* Selected Additional Services */}
            {(() => {
              const selectedSvcList = dynamicServiceItems.filter((svc: any) => selectedServices[svc.id]?.selected).map(svc => {
                const trusted = preview.additionalServiceItems?.find(item => item.id === svc.id);
                return trusted && !trusted.transportProtection ? { ...svc, name: trusted.name, price: trusted.price, description: trusted.description, remark: trusted.remark } : svc;
              });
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
                              {svc.pricingBasis !== "BASIC_FREIGHT_PERCENTAGE" && svc.description && svc.description !== `NT$ ${svc.price}` && (
                                <p className="text-xs text-muted-foreground mt-0.5">{svc.description}</p>
                              )}
                            </div>
                            <span className="text-sm font-mono font-semibold flex-shrink-0">
                              {svc.pricingBasis === "BASIC_FREIGHT_PERCENTAGE" ? (protectionSnapshot ? `NT$ ${(protectionSnapshot.feeMoneyCents / 100).toLocaleString("zh-TW")}` : "待確認") : serviceSettingPriceText(svc)}
                            </span>
                          </div>
                          {svc.pricingBasis === "BASIC_FREIGHT_PERCENTAGE" && protectionSnapshot ? <div className="text-xs space-y-1"><p>{PROTECTION_BASIS_TEXT}</p><p><UiText id="copy.7c169ce59e392f50c4c3" fallback={"本次保障／賠付標準（版本 "} />{protectionSnapshot.config.termsVersion}）</p><p className="whitespace-pre-wrap">{protectionSnapshot.config.termsText}</p></div> : null}
                          {svc.pricingBasis !== "BASIC_FREIGHT_PERCENTAGE" && svc.remark && (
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
              <p><UiText id="copy.b5c0ff35cd65f2128d3f" fallback={"• 每件包裹依「材積重量」與「實際重量」取較高者計費，確保公平計算。"} /></p>
              <p><UiText id="copy.608f1eed48f5988cca72" fallback={"• 材積計算公式：長(cm) × 寬(cm) × 高(cm) ÷ 28,317 = 材數"} /></p>
              <p><UiText id="copy.46eae61cd98e43321257" fallback={"• 偏遠地區附加費依派送地址自動判別，以實際材積(CBM)計算。偏遠地區費用僅供參考，實際派送依客服提供為準。"} /></p>
              <p>• 超重（單箱 ≥100kg）或超長（單邊 ≥300cm）將加收附加費。</p>
              <p><UiText id="copy.4cd11ceb01b0d4299c6c" fallback={"• 單筆低消：未達最低消費金額時，補足至低消金額。"} /></p>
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
                確認集運 <ArrowRight className="h-4 w-4 ml-1" />
              </Button>
            </div>
          </div>
        )}

        {/* Step 4: Confirm & Pay */}
        {step === "confirm" && preview && !packingPending && (
          <div className="space-y-4">
            <h3 className="font-semibold flex items-center gap-2">
              <Wallet className="h-4 w-4 text-primary" />
              確認集運
            </h3>

            {/* Payment Method */}
            <div className="border rounded-lg p-4 space-y-3">
              <h4 className="text-sm font-medium">選擇付款方式</h4>
              <div className="grid grid-cols-2 gap-2">
                {/* Bank Transfer */}
                <button type="button" aria-pressed={paymentMethod === "TRANSFER"}
                  className={`customer-option border rounded-lg p-3 text-center text-sm transition-all ${paymentMethod === "TRANSFER" ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:border-primary/50"}`}
                  onClick={() => setPaymentMethod("TRANSFER")}>
                  <CreditCard className="h-5 w-5 mx-auto mb-1" />
                  銀行轉帳
                  <p className="text-xs text-muted-foreground mt-1">需上傳付款憑證</p>
                </button>
                {/* Wallet */}
                {walletEnabled && (
                  <button type="button" aria-pressed={paymentMethod === "WALLET"}
                    className={`customer-option border rounded-lg p-3 text-center text-sm transition-all ${paymentMethod === "WALLET" ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:border-primary/50"}`}
                    onClick={() => setPaymentMethod("WALLET")}>
                    <Wallet className="h-5 w-5 mx-auto mb-1" />
                    錢包付款
                    <p className="text-xs text-muted-foreground mt-1">餘額：NT$ {walletBalance.toLocaleString()}</p>
                  </button>
                )}
                {/* ECPay Credit */}
                {ecpayEnabled && (<button type="button" aria-pressed={paymentMethod === "ECPAY_CREDIT"}
                  className={`customer-option border rounded-lg p-3 text-center text-sm transition-all ${paymentMethod === "ECPAY_CREDIT" ? "border-green-500 bg-green-50 ring-1 ring-green-500" : "hover:border-green-400/50"}`}
                  onClick={() => setPaymentMethod("ECPAY_CREDIT")}>
                  <Smartphone className="h-5 w-5 mx-auto mb-1 text-green-600" />
                  信用卡付款
                  <p className="text-xs text-muted-foreground mt-1">綠界線上刷卡</p>
                </button>)}
                {/* ECPay ATM */}
                {ecpayEnabled && (<button type="button" aria-pressed={paymentMethod === "ECPAY_ATM"}
                  className={`customer-option border rounded-lg p-3 text-center text-sm transition-all ${paymentMethod === "ECPAY_ATM" ? "border-green-500 bg-green-50 ring-1 ring-green-500" : "hover:border-green-400/50"}`}
                  onClick={() => setPaymentMethod("ECPAY_ATM")}>
                  <CreditCard className="h-5 w-5 mx-auto mb-1 text-green-600" />
                  ATM 轉帳
                  <p className="text-xs text-muted-foreground mt-1">綠界虛擬帳號</p>
                </button>)}
                {/* ECPay CVS */}
                {ecpayEnabled && (<button type="button" aria-pressed={paymentMethod === "ECPAY_CVS"}
                  className={`customer-option col-span-2 border rounded-lg p-3 text-center text-sm transition-all ${paymentMethod === "ECPAY_CVS" ? "border-green-500 bg-green-50 ring-1 ring-green-500" : "hover:border-green-400/50"}`}
                  onClick={() => setPaymentMethod("ECPAY_CVS")}>
                  <Smartphone className="h-5 w-5 mx-auto mb-1 text-green-600" />
                  超商代碼 (綠界)
                  <p className="text-xs text-muted-foreground mt-1"><UiText id="copy.6e1b068bf7a42f458d8d" fallback={"7-11 / 全家 / 萊爾富 / OK 超商"} /></p>
                </button>)}
                {/* NewebPay Credit */}
                {newebpayEnabled && (<button type="button" aria-pressed={paymentMethod === "NEWEBPAY_CREDIT"}
                  className={`customer-option border rounded-lg p-3 text-center text-sm transition-all ${paymentMethod === "NEWEBPAY_CREDIT" ? "border-blue-500 bg-blue-50 ring-1 ring-blue-500" : "hover:border-blue-400/50"}`}
                  onClick={() => setPaymentMethod("NEWEBPAY_CREDIT")}>
                  <CreditCard className="h-5 w-5 mx-auto mb-1 text-blue-600" />
                  信用卡 (藍新)
                  <p className="text-xs text-muted-foreground mt-1">藍新金流線上刷卡</p>
                </button>)}
                {/* NewebPay VACC 和 CVS 已隱藏，僅開放信用卡付款 */}
                {/* Sinopac Credit */}
                {sinopacEnabled && (<button type="button" aria-pressed={paymentMethod === "SINOPAC_CREDIT"}
                  className={`customer-option border rounded-lg p-3 text-center text-sm transition-all ${paymentMethod === "SINOPAC_CREDIT" ? "border-purple-500 bg-purple-50 ring-1 ring-purple-500" : "hover:border-purple-400/50"}`}
                  onClick={() => setPaymentMethod("SINOPAC_CREDIT")}>
                  <CreditCard className="h-5 w-5 mx-auto mb-1 text-purple-600" />
                  信用卡 (豐收款)
                  <p className="text-xs text-muted-foreground mt-1">永豐銀行線上刷卡</p>
                </button>)}
                {/* Sinopac VACC */}
                {sinopacEnabled && (<button type="button" aria-pressed={paymentMethod === "SINOPAC_VACC"}
                  className={`customer-option border rounded-lg p-3 text-center text-sm transition-all ${paymentMethod === "SINOPAC_VACC" ? "border-purple-500 bg-purple-50 ring-1 ring-purple-500" : "hover:border-purple-400/50"}`}
                  onClick={() => setPaymentMethod("SINOPAC_VACC")}>
                  <Landmark className="h-5 w-5 mx-auto mb-1 text-purple-600" />
                  ATM 轉帳 (豐收款)
                  <p className="text-xs text-muted-foreground mt-1">永豐虛擬帳號轉帳</p>
                </button>)}
              </div>

              {/* Wallet insufficient */}
              {paymentMethod === "WALLET" && finalPayable > walletBalance && (
                <p className="text-xs text-red-500"><UiText id="copy.108c7bd688110580368c" fallback={"錢包餘額不足，請先儲值或選擇其他付款方式"} /></p>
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
                        { label: "銀行", value: bankInfo.bankName, field: "bankName" ,},
                        { label: "分行", value: bankInfo.branch, field: "branch" ,},
                        { label: "帳號", value: bankInfo.account, field: "account", mono: true, bold: true ,},
                        { label: "戶名", value: bankInfo.holder, field: "holder" ,},
                        { label: "SWIFT", value: bankInfo.swiftCode, field: "swiftCode", mono: true ,},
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
                              {copiedField === f.label ? (<Check className="h-3 w-3 text-green-600" /> ): (<Copy className="h-3 w-3" />)}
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
                          {copiedField === "全部銀行資訊" ? (<Check className="h-3 w-3" /> ): (<Copy className="h-3 w-3" />)}
                          一鍵複製全部銀行資訊
                        </button>
                      )}
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground"><UiText id="copy.babe1a5b18c86f50a2b2" fallback={"請聯繫客服取得收款帳號資訊"} /></p>
                  )}
                  <p className="text-xs text-blue-600"><UiText id="copy.abbe46f71ab47956625a" fallback={"轉帳完成後，請在下方上傳轉帳憑證，管理員審核後將確認訂單"} /></p>
                </div>
              )}

              {/* ECPay Info */}
              {["ECPAY_CREDIT", "ECPAY_ATM", "ECPAY_CVS"].includes(paymentMethod) && (
                <div className="bg-green-50 border border-green-200 rounded-lg p-3 text-xs space-y-1.5">
                  <p className="font-semibold text-green-700 flex items-center gap-1">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    綠界科技安全支付
                  </p>
                  {paymentMethod === "ECPAY_CREDIT" && (<p className="text-green-600"><UiText id="copy.e6e7511da2672632f029" fallback={"點擊「前往付款」後將跳轉至綠界信用卡付款頁面，支援 VISA / MasterCard / JCB，可分期付款。"} /></p>)}
                  {paymentMethod === "ECPAY_ATM" && (<p className="text-green-600">系統將產生虛擬帳號，請於 3 天內至任意 ATM 轉帳，付款後自動確認。</p>)}
                  {paymentMethod === "ECPAY_CVS" && (<p className="text-green-600">系統將產生超商繳費代碼，可至 7-11、全家、萊爾富、OK 超商繳費，有效期 3 天。</p>)}
                  <p className="text-green-600"><UiText id="copy.9d44b5af914cdf096a56" fallback={"⚡ 付款完成後系統自動確認，無需上傳憑證。"} /></p>
                </div>
              )}

              {/* NewebPay Info */}
              {["NEWEBPAY_CREDIT", "NEWEBPAY_VACC", "NEWEBPAY_CVS"].includes(paymentMethod) && (
                <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 text-xs space-y-1.5">
                  <p className="font-semibold text-blue-700 flex items-center gap-1">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    藍新金流安全支付
                  </p>
                  {paymentMethod === "NEWEBPAY_CREDIT" && (<p className="text-blue-600"><UiText id="copy.d808db49c816a221a2b8" fallback={"點擊「前往付款」後將跳轉至藍新金流信用卡付款頁面，支援 VISA / MasterCard / JCB。"} /></p>)}
                  {paymentMethod === "NEWEBPAY_VACC" && (<p className="text-blue-600">系統將產生虛擬帳號，請於 3 天內至任意 ATM 轉帳，付款後自動確認。</p>)}
                  {paymentMethod === "NEWEBPAY_CVS" && (<p className="text-blue-600">系統將產生超商繳費代碼，可至 7-11、全家、萊爾富、OK 超商繳費，有效期 3 天。</p>)}
                  <p className="text-blue-600"><UiText id="copy.9d44b5af914cdf096a56" fallback={"⚡ 付款完成後系統自動確認，無需上傳憑證。"} /></p>
                </div>
              )}

              {/* Sinopac Info */}
              {["SINOPAC_CREDIT", "SINOPAC_VACC"].includes(paymentMethod) && (
                <div className="bg-purple-50 border border-purple-200 rounded-lg p-3 text-xs space-y-1.5">
                  <p className="font-semibold text-purple-700 flex items-center gap-1">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    永豐銀行豐收款安全支付
                  </p>
                  {paymentMethod === "SINOPAC_CREDIT" && (<p className="text-purple-600"><UiText id="copy.e4270edb072f6ae8f7d4" fallback={"點擊「前往付款」後將跳轉至永豐銀行豐收款信用卡付款頁面，支援 VISA / MasterCard / JCB。"} /></p>)}
                  {paymentMethod === "SINOPAC_VACC" && (<p className="text-purple-600"><UiText id="copy.551bd076512803161b30" fallback={"系統將產生永豐虛擬帳號，請於指定期限內至任意 ATM 轉帳，付款後自動確認。"} /></p>)}
                  <p className="text-purple-600"><UiText id="copy.9d44b5af914cdf096a56" fallback={"⚡ 付款完成後系統自動確認，無需上傳憑證。"} /></p>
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
                disabled={createMutation.isPending || submitState !== "not_sent" || !preview}
                className={["ECPAY_CREDIT", "ECPAY_ATM", "ECPAY_CVS"].includes(paymentMethod) ? "bg-green-600 hover:bg-green-700" : ["NEWEBPAY_CREDIT", "NEWEBPAY_VACC", "NEWEBPAY_CVS",].includes(paymentMethod) ? "bg-blue-600 hover:bg-blue-700" : ["SINOPAC_CREDIT", "SINOPAC_VACC"].includes(paymentMethod) ? "bg-purple-600 hover:bg-purple-700" : ""}
              >
                {createMutation.isPending ? (<Loader2 className="h-4 w-4 animate-spin mr-1" /> ): null}
                {paymentMethod === "WALLET" ? "確認付款並提交" :
                 ["ECPAY_CREDIT", "ECPAY_ATM", "ECPAY_CVS"].includes(paymentMethod) ? "前往綠界付款" :
                 ["NEWEBPAY_CREDIT", "NEWEBPAY_VACC", "NEWEBPAY_CVS",].includes(paymentMethod) ? "前往藍新付款" :
                 ["SINOPAC_CREDIT", "SINOPAC_VACC"].includes(paymentMethod) ? "前往豐收款付款" :
                 "建立集運單"}
              </Button>
            </div>
          </div>
        )}
        </fieldset>
      </div>
    </div>
  );
}

// ─── Shipment Detail Component ───
export function ShipmentDetail({ detail, focusPayment=false, cashLocked=false, onCashLock, onCashRefresh }: { detail: ShipmentDetail; focusPayment?:boolean; cashLocked?:boolean; onCashLock?:(locked:boolean)=>void; onCashRefresh?:()=>void }) {
  const { t } = useLanguage();
  const shipmentBoxNoFor = (packageId: number, sourceBoxNumber: number) => detail.shipmentBoxes?.find(box => box.packageId === packageId && box.sourceBoxNumber === sourceBoxNumber)?.shipmentBoxNo;
  const session = useWSSession(); const alive = useRef(true); const busy = useRef(false);
  const [pdfGenerating, setPdfGenerating] = useState(false); const [exportedAt, setExportedAt] = useState<Date | null>(null); const pdfContentRef = useRef<HTMLDivElement>(null);
  const pending = readPackingSnapshot(detail.breakdownJson)?.pending === true || detail.proofReview?.displayState === "NOT_PAYABLE" || ["packing_required", "unavailable"].includes(detail.customerFeeSummary?.phase ?? "");
  const cancellationActive = hasPrimaryCancellation(detail);
  const summary = feeSummaryForShipment(detail, pending);
  const protectionSnapshot = savedProtectionTerms(detail.breakdownJson);
  const utils = trpc.useUtils();
  const features = useWSRead("shipment-detail-features", () => utils.public.clientFeatures.fetch(undefined, { staleTime: 0, retry: false }));
  const meta = detail.feeDocument ?? detail.customerFeeDocument ?? shipmentFeeDocument(detail.shipmentNo);
  const identity = useRef(detail.id); identity.current = detail.id;
  const current = () => alive.current && identity.current === detail.id && isCurrentWebSession(session);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, [session.epoch, detail.id]);
  const [cashAttemptLocked,setCashAttemptLocked]=useState(cashLocked);
  const [proofAttemptLocked,setProofAttemptLocked]=useState(false);
  const [paymentAttemptLocked,setPaymentAttemptLocked]=useState(false);
  useEffect(() => { if (!focusPayment) return; const node = document.getElementById(`shipment-payment-${detail.id}`); node?.scrollIntoView?.({ block: "nearest" }); node?.focus(); }, [focusPayment, detail.id]);
  const cashFunding=detail.cashFunding;
  const cashFundingCurrent=cashFunding?.shipmentId===detail.id && cashFunding.userId===session.accountId && cashFunding.revision===detail.revision;
  const lockCash=(locked:boolean)=>{if(current()){setCashAttemptLocked(locked);onCashLock?.(locked);}};
  const refreshCash=async(result:CashApplyResult)=>{
    if(!current())return;
    onCashRefresh?.();void utils.cashWallet.invalidate();void utils.shipments.paymentProgress.invalidate({id:detail.id});
    try {
      const fresh=await utils.shipments.getById.fetch({id:detail.id},{staleTime:0,retry:false});
      const f=fresh.cashFunding;
      if(current() && fresh.userId===session.accountId && f.kind!=="NONE" && f.operationId===result.operationId && f.paymentId===result.paymentId && f.feeCents===result.feeCents && f.cashCents===result.cashAppliedCents && f.transferCents===result.remainingTransferCents && f.revision===fresh.revision && fresh.revision>=result.revision) {lockCash(false);onCashRefresh?.();}
    } catch { /* The original operation key stays locked until authoritative reads match. */ }
  };
  const handleDownloadFeePdf = async () => {
    if (!current() || busy.current || !pdfContentRef.current) return;
    busy.current = true; setPdfGenerating(true); setExportedAt(new Date());
    try {
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve())); if (!current()) return;
      const canvas = await html2canvas(pdfContentRef.current, { backgroundColor: "#ffffff", scale: 2, useCORS: true, logging: false, onclone: preparePdfCanvasClone ,}); if (!current()) return;
      const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4", compress: true ,}); const image = canvas.toDataURL("image/png"), height = (canvas.height * 190 )/ canvas.width;
      for (let offset = 0; offset < height; offset += 277) { if (offset) pdf.addPage(); pdf.addImage(image, "PNG", 10, 10 - offset, 190, height); }
      if (current()) { pdf.save(`${detail.shipmentNo}-費用明細.pdf`); toast.success("費用明細 PDF 已開始下載"); }
    } catch { if (current()) toast.error("PDF 產生失敗，請改用列印明細或稍後再試。"); }
    finally { busy.current = false; if (current()) setPdfGenerating(false); }
  };
  const handlePrintPdf = () => { if (!current()) return; const win = window.open("", "_blank", "width=800,height=700"); if (!win) { toast.error("無法開啟列印視窗，請允許彈出視窗。"); return; } win.document.write(wsFeeHtml(summary, meta, new Date())); win.document.close(); win.focus(); setTimeout(() => { if (current()) win.print(); else win.close(); }, 300); };
  return (
    <div className="min-w-0 space-y-5 [overflow-wrap:anywhere] [&>*]:min-w-0">
      <div className="space-y-2" aria-live="polite"><ShipmentPrimaryStatus row={detail} fallback={shipmentDisplayLabel(detail.status, pending)} className="rounded px-3 py-2" /><ShipmentCancellationSummary row={detail}/></div>
      <Timeline pending={readPackingSnapshot(detail.breakdownJson)?.pending} shipment={{ ...detail, statusEvents: (detail as ShipmentDetail & { statusEvents?: unknown }).statusEvents ,}} />
      <MemberShipmentCompletion key={detail.id} shipmentId={detail.id} shipmentNo={detail.shipmentNo} status={detail.status} />
      <SeaExpressShipmentSummary breakdown={detail.breakdownJson} />
      <AdditionalServices rows={detail.additionalServiceDisplay} raw={detail.additionalServices} />
      {readPackingSnapshot(detail.breakdownJson)?.pending === true && features.value?.seaExpressQuoteEnabled === true && !features.failureKind ? <a className="inline-flex min-h-11 items-center underline" href={`/dashboard/sea-express-quote?shipmentId=${detail.id}`}>海快報價確認</a> : null}
      {protectionSnapshot ? <section className="rounded border p-4 space-y-2" aria-label="本單運輸保障條款"><h4>{protectionSnapshot.name}・本單保障／賠付標準</h4>{!savedProtection(detail.breakdownJson) ? <p><UiText id="copy.80c9b80ddfa7c349c731" fallback={"保障費待確認；只保存本單所選條款，現在不是零元。"} /></p> : null}<p className="text-sm">條款版本 {protectionSnapshot.config.termsVersion}・{protectionRateText(protectionSnapshot.config)}</p><p className="text-sm">{PROTECTION_BASIS_TEXT}</p><p className="text-sm whitespace-pre-wrap">{protectionSnapshot.config.termsText}</p><p className="text-xs text-muted-foreground"><UiText id="copy.bcb73b53dedfb44fcdc3" fallback={"只讀本單保存快照，不以今日設定取代。"} /></p></section> : null}

      <LogisticsInfo shipment={detail} pending={pending} />
      {/* Basic Info */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm border rounded-lg p-4 [&>*]:min-w-0">
        <div><span className="text-muted-foreground">集運單號：</span><span className="font-mono">{detail.shipmentNo}</span></div>
        <div><span className="text-muted-foreground">狀態：</span>
          <span className={`text-xs px-2 py-0.5 rounded-full ${STATUS_MAP[detail.status]?.color ?? ""}`}>
            <ShipmentPrimaryStatus row={detail} fallback={shipmentDisplayLabel(detail.status, readPackingSnapshot(detail.breakdownJson)?.pending)} />
          </span>
          {detail.status === "PROCESSING" && (detail as any).containerDate && (
            <span className="ml-1.5 text-xs text-muted-foreground">
              {new Date((detail as any).containerDate).toLocaleDateString("zh-TW", { year: "numeric", month: "2-digit", day: "2-digit" })}
            </span>
          )}
        </div>
        <div><span className="text-muted-foreground">收件人：</span>{detail.recipientName}</div>
        <div><span className="text-muted-foreground">電話：</span>{detail.phone}</div>
        <div className="sm:col-span-2"><span className="text-muted-foreground">地址：</span>{detail.shippingAddress}</div>
        {detail.trackingNumberTW && (<div className="sm:col-span-2"><span className="text-muted-foreground">台灣物流編號：</span>{detail.trackingNumberTW}</div>)}
      </div>

      {/* Physical Stats */}
      {(detail.totalWeight || detail.totalCai || detail.packageCount) && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 [&>*]:min-w-0">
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

      <ShipmentPaymentPanel shipmentId={detail.id} shipmentNo={detail.shipmentNo} blocked={cancellationActive || cashAttemptLocked || cashLocked || proofAttemptLocked} onLock={setPaymentAttemptLocked} onChanged={onCashRefresh} />
      <FeeSummary summary={summary} /><FeeDocumentMeta meta={meta} />
      <ShipmentCancellationPanel shipmentId={detail.id} shipmentNo={detail.shipmentNo} refundLabel={detail.cancellation?.refundLabel} blocked={cashAttemptLocked || cashLocked || proofAttemptLocked} onChanged={onCashRefresh} />
      {cashFundingCurrent && cashFunding.kind!=="NONE" ? <section className="rounded-lg border p-4 space-y-2" aria-label="本單現金付款明細"><p>原應收：{cashMoney1211(cashFunding.feeCents)}</p><p>現金抵用：{cashMoney1211(cashFunding.cashCents)}</p><p>{cashFunding.releaseOperationId ? "取消後現金已退回錢包" : cashFunding.kind==="CASH_FULL" ? "本單已使用現金全額付款，不需轉帳或上傳轉帳憑證" : `剩餘應轉帳：${cashMoney1211(cashFunding.transferCents)}；憑證仍須人工核款`}</p></section> : null}
      {features.value?.walletEnabled===true ? <CashShipmentPayPanel1211 shipmentId={detail.id} revision={detail.revision} shipmentStatus={detail.status} packingPending={pending} writeEnabled={!cancellationActive && !features.failureKind && cashFundingCurrent && cashFunding.kind==="NONE" && !cashAttemptLocked && !cashLocked && !proofAttemptLocked && !paymentAttemptLocked} invalidationKey={JSON.stringify([detail.revision,detail.totalCost,detail.pointsUsed,detail.pointsDiscount,detail.proofReview.proofEventId,detail.cashFunding])} onLock={lockCash} onApplied={result=>{void refreshCash(result);}} /> : null}
      {/* Cash confirmation can rerender beneath a native double-click. Its
          second click must not become an unrelated export; keyboard/single
          clicks remain available once the original cash result is resolved. */}
      <div className="flex flex-wrap gap-2 [&>button]:min-w-0 [&>button]:max-w-full"><Button variant="outline" disabled={pdfGenerating || cashAttemptLocked || cashLocked} onClick={event => { if (event.detail > 1) return; void handleDownloadFeePdf(); }}>下載費用明細 PDF</Button><Button variant="outline" disabled={cashAttemptLocked || cashLocked} onClick={event => { if (event.detail > 1) return; handlePrintPdf(); }}>列印費用明細</Button></div>
      {/* Packages */}
      {(detail.packages?.length ?? 0) > 0 && (
        <div className="border rounded-lg p-4">
          <h4 className="font-medium text-sm mb-2">{readPackingSnapshot(detail.breakdownJson) ? "入庫包裹（非最後外箱）" : "包含包裹"} {" "}({detail.packages?.length ?? 0} 件)</h4>
          <div className="space-y-3">
            {detail.packages?.map((pkg: any) => (
              <div key={pkg.id} className="p-3 bg-muted/50 rounded-lg">
                <div className="flex flex-wrap items-center gap-2 text-sm [&>span]:min-w-0 [&>span]:max-w-full">
                  <Package className="h-4 w-4 text-muted-foreground shrink-0" />
                  <span className="font-medium">{pkg.productName || "未命名"}</span>
                  <span className="text-xs text-muted-foreground font-mono">{pkg.trackingNumber}</span>
                  {pkg.weight && (<span className="text-xs text-muted-foreground ml-auto">{pkg.weight} kg</span>)}
                </div>
                {pkg.arrivedBoxesJson && Array.isArray(pkg.arrivedBoxesJson) && pkg.arrivedBoxesJson.length > 0 && (
                  <div className="mt-2 pl-6 space-y-1">
                    <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                      <Boxes className="h-3 w-3" />
                      分箱明細（{pkg.arrivedBoxesJson.length} 箱）
                    </div>
                    {pkg.arrivedBoxesJson.map((box: any, idx: number) => (
                      <div key={idx} className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground [&>span]:min-w-0 [&>span]:max-w-full">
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

      {cashAttemptLocked || cashLocked ? <p role="status">現金操作結果確認中，請查詢原操作收據；暫停轉帳與憑證送出。</p> : null}
      <div id={`shipment-proof-${detail.id}`}>
      {cashFundingCurrent && cashFunding.kind==="CASH_FULL" ? null : <ShipmentProofPanel key={`${session.epoch}:${detail.id}`} id={detail.id} revision={detail.revision} paymentMethod={detail.paymentMethod} packingPending={pending || !cashFundingCurrent} blocked={cancellationActive || cashAttemptLocked || cashLocked || paymentAttemptLocked} onLock={setProofAttemptLocked} />}
      </div>
      <div ref={pdfContentRef} aria-hidden="true" className="pointer-events-none fixed left-[-10000px] top-0 w-[760px] bg-white p-8 text-slate-900"><h2>小跑豬集運單費用明細</h2><FeeDocumentMeta meta={meta} exportedAt={exportedAt ?? undefined} /><FeeSummary summary={summary} /></div>
      <p className="text-xs text-muted-foreground">
        建立日期：{new Date(detail.createdAt).toLocaleString("zh-TW")}
      </p>
    </div>
  );
}

// ─── Shipment Card ───
export function ShipmentCard({ shipment: s, onView, onPay, onCancel, selectMode, selected, onToggleSelect, bankInfo, cancelLocked=false ,}: {
  shipment: any; onView: () => void; onPay: (id: number) => void; onCancel: () => void;
  cancelLocked?:boolean;
  selectMode?: boolean; selected?: boolean; onToggleSelect?: () => void;
  bankInfo?: any;
}) {
  const [expanded, setExpanded] = useState(false);
  const CANCELLABLE = ["AWAITING_REVIEW", "PENDING_PAYMENT", "PENDING", "OCEAN_EXPRESS",];
  const canSelect = selectMode && CANCELLABLE.includes(s.status);
  return (
    <Card className={selected ? "ring-2 ring-primary" : ""}>
      <CardContent className="p-4 [overflow-wrap:anywhere]">
        <div className="flex flex-wrap items-start justify-between gap-4">
          {canSelect && (
            <Checkbox checked={selected} onCheckedChange={onToggleSelect} className="mt-1 shrink-0" />
          )}
          <div className="flex-1 basis-full sm:basis-0 min-w-0">
            <div className="flex items-center gap-2 mb-1 flex-wrap">
              <ShipmentIcon status={s.status} pending={readPackingSnapshot(s.breakdownJson)?.pending} />
              <span className="min-w-0 max-w-full font-medium font-mono text-sm">{s.shipmentNo}</span>
              <span className={`text-xs px-2 py-0.5 rounded-full ${STATUS_MAP[s.status]?.color ?? "bg-gray-100 text-gray-700"}`}>
                <ShipmentPrimaryStatus row={s} fallback={shipmentDisplayLabel(s.status, readPackingSnapshot(s.breakdownJson)?.pending)} />
              </span>
            </div>
            <p className="text-sm text-muted-foreground">收件人：{s.recipientName} | {s.phone}</p>
            <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground mt-1">
              <span>{formatDateShort(s.createdAt)}</span>
              <span>{feeSummaryForShipment(s, readPackingSnapshot(s.breakdownJson)?.pending === true).total === null ? "費用待確認" : `本單費用 NT$ ${feeSummaryForShipment(s, false).total?.toLocaleString()}`}</span>
              {s.packageCount ? <span>{s.packageCount} 件</span> : null}
            </div>
          </div>
          <div className="flex flex-wrap min-w-0 max-w-full gap-1">
            <Button variant="ghost" size="icon" className="h-12 w-12" aria-label="查看集運單詳情" onClick={onView}>
              <Eye className="h-4 w-4" />
            </Button>
            {["AWAITING_REVIEW", "PENDING", "PENDING_PAYMENT", "OCEAN_EXPRESS",].includes(s.status) && (
              <Button variant="ghost" size="icon" className="h-12 w-12 text-destructive" aria-label="查看本單取消與申請資格" disabled={cancelLocked} onClick={onCancel}>
                <XCircle className="h-4 w-4" />
              </Button>
            )}
            <Button variant="ghost" size="icon" className="h-12 w-12" aria-label={expanded ? "收起物流進度" : "展開物流進度"} aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
              {expanded ? (<ChevronUp className="h-4 w-4" /> ): (<ChevronDown className="h-4 w-4" />)}
            </Button>
          </div>
        </div>
        <LogisticsInfo shipment={s} pending={readPackingSnapshot(s.breakdownJson)?.pending} />
        {readPackingSnapshot(s.breakdownJson)?.pending && (<SeaExpressShipmentSummary breakdown={s.breakdownJson} />)}
        <ShipmentCancellationSummary row={s}/>
        {!hasPrimaryCancellation(s) && ["PENDING_PAYMENT", "AWAITING_REVIEW"].includes(s.status) && <ShipmentPaymentCTA shipmentId={s.id} onOpen={onPay} />}
        {expanded && (
          <div className="mt-3 pt-3 border-t">
            <Timeline pending={readPackingSnapshot(s.breakdownJson)?.pending} shipment={s} />
          </div>
        )}
      </CardContent>
    </Card>
  );
}

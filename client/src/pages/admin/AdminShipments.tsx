import { AdminRecordShell, AdminWorkSections, AdminActionBar, useAdminLeaveGuard } from "@/components/admin/AdminWorkspaces";
import { ShipmentWorkspaceSafety, shipmentDraftDirty, type ShipmentWorkspaceState } from "@/components/admin/workspace-3-shipment";
import { UiText } from "@/components/UiText";
import { formatMoney } from "@/lib/money";
import { shipmentDetailIdFromSearch } from "./v402WA/shipmentDeepLink";
import { ShipmentPrimaryStatus, ShipmentCancellationSummary } from "@/components/shipmentActions/ShipmentPrimaryStatus";
import { shipmentPrimaryStatus } from "@shared/shipmentCancellationDisplay";
import { AdminCancellationWorkspace } from "@/components/shipmentActions/AdminCancellationWorkspace";
import { ShipmentCancellationPanel } from "@/components/shipmentActions/ShipmentCancellationPanel";
import { AdditionalServices } from '@/components/AdditionalServices';
import { useWACurrent } from "./v402WA/core";
import { useWARead, useWASession, safeOperationError } from "./v402WA/core";
import { ShipmentFreshness, PublicReasonSelect } from "./v402WA/ShipmentDisplay";
import { V411ProofReviewDialog, type ShipmentProofRequest } from "./v411ProofReviewDialog";
import { ShipmentReasonDialog, type ShipmentReasonAction, type ShipmentCancelResult } from "./v402WA/ShipmentReasonDialog";
import type { ShipmentPublicReasonCode } from "@shared/shipmentCustomerGuidance";
import { shipmentLogisticsTargets, canSelectShipmentLogistics, batchShipmentLogisticsTargets, shipmentEditForm, buildShipmentEditPatch, shipmentBusinessError, shipmentLocalError, type ShipmentLogisticsTarget } from "@shared/shipmentStatusEdit";
import { RecoverableSection } from "@/components/RecoverableSection";
import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { trpc } from "@/lib/trpc";
import { ensureHttps } from "@/lib/utils";
import { StaffShipmentCompletion } from "@/components/completionUI";
import { readPackingSnapshot } from "@shared/seaExpressPacking";
import { SeaExpressPackingEditor } from "@/components/SeaExpressShipmentPacking";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogClose } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Truck, Loader2, Search, Edit, Eye, Package, Printer, FileSpreadsheet, XCircle, CheckCircle2, AlertTriangle, Trash2, ImageIcon, ZoomIn, Pencil, Save, X, Ruler, Weight, Tag, Calculator, Camera, ChevronDown, ChevronUp, DollarSign, Info, Boxes, Copy, Check, Wrench, UserRound } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Progress } from "@/components/ui/progress";
import { useState, useRef, useEffect, useCallback } from "react";
import { useReactToPrint } from "react-to-print";
import { toast } from "sonner";

import { SHIPMENT_STATUS_MAP as STATUS_MAP } from "@/lib/statusMaps";
import { PaginationBar } from "@/components/StatusBadge";
import { formatDate, formatDateShort, formatCurrency } from "@/lib/format";

export default function AdminShipments() {
  return <AdminDashboardLayout><ShipmentsSession /></AdminDashboardLayout>;
}

function ShipmentsSession(){const scope=useWASession();return <AdminShipmentsContent key={scope.epoch}/>;}
function AdminShipmentsContent() {
  const waCurrent = useWACurrent();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string | undefined>();
  const [hasProofFilter, setHasProofFilter] = useState(false);
  const [editItem, setEditItem] = useState<any>(null);
  const [editMode, setEditMode] = useState<"logistics" | "price">("logistics");
  const [viewId, setViewId] = useState<number | null>(() => typeof window === "undefined" ? null : shipmentDetailIdFromSearch(window.location.search));
  const [detailWork, setDetailWork] = useState("summary");
  const [listWork, setListWork] = useState("list");
  const [workSafety, setWorkSafety] = useState<Record<string, ShipmentWorkspaceState>>({});
  const reportWorkSafety = useCallback((source: string, state: ShipmentWorkspaceState) => {
    setWorkSafety(current => current[source]?.dirty === state.dirty && current[source]?.blocked === state.blocked ? current : { ...current, [source]: state });
  }, []);
  const reportCompletionSafety = useCallback((state: ShipmentWorkspaceState) => reportWorkSafety("completion", state), [reportWorkSafety]);
  const [printId, setPrintId] = useState<number | null>(null);
  const [editForm, setEditForm] = useState({
    status: "", adminNote: "", totalCost: "", totalWeight: "", totalCbm: "",
    trackingNumberTW: "", loadingDate: "", containerDate: "", feeAdjustNote: "",
  });

  const utils = trpc.useUtils();
  const listRead=useWARead(`admin-shipments:${page}:${statusFilter??''}:${search.trim()}:${hasProofFilter}`,()=>utils.admin.shipments.list.fetch({page,limit:20,status:statusFilter,search:search.trim()||undefined,hasProof:hasProofFilter||undefined}));
  const data=listRead.value; const isLoading=listRead.pending&&!listRead.hasConfirmedData; const isError=!!listRead.failureKind&&!listRead.hasConfirmedData; const refetchShipments=listRead.reload;
  useEffect(()=>{if(data&&page>Math.max(1,Math.ceil(data.total/20)))setPage(Math.max(1,Math.ceil(data.total/20)));},[data,page]);
  const { data: badgeCounts } = trpc.admin.badgeCounts.useQuery(undefined, { refetchInterval: 30000 });
  const proofPendingCount = (badgeCounts as Record<string, number> | undefined)?.shipmentsWithProof ?? 0;
  const detailRead=useWARead(`admin-shipment:${viewId}`,()=>utils.admin.shipments.getById.fetch({id:viewId!}),viewId!==null);
  const detail=detailRead.value; const detailLoading=detailRead.pending&&!detailRead.hasConfirmedData;
  const [publicReason,setPublicReason]=useState<ShipmentPublicReasonCode|''>('');
  const [batchPublicReason,setBatchPublicReason]=useState<ShipmentPublicReasonCode|''>('');
  useEffect(()=>{setPublicReason('');},[editItem?.id,editForm.status]);
  const { data: printDetail, isLoading: printLoading } = trpc.admin.shipments.getById.useQuery(
    { id: printId! }, { enabled: printId !== null }
  );

  const [reasonAction, setReasonAction] = useState<ShipmentReasonAction | null>(null);
  const [proofImageUrl, setProofImageUrl] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [proofRequest, setProofRequest] = useState<ShipmentProofRequest | null>(null);
  const openProofReview = (ids: number[], decision?: ShipmentProofRequest['decision']) => {
    if (!waCurrent() || !ids.length) return;
    if (viewId !== null && ids.length === 1 && ids[0] === viewId) { setDetailWork("proof"); return; }
    setEditItem(null);
    setProofRequest({ ids: Array.from(new Set(ids)), decision });
  };
  const proofChanged = async () => {
    if (!waCurrent()) return;
    await Promise.all([listRead.reload(), detailRead.reload(), utils.admin.shipments.list.invalidate(), utils.admin.shipments.getById.invalidate(), utils.admin.badgeCounts.invalidate()]);
  };
  const [selectMode, setSelectMode] = useState(false);
  const [batchPrintIds, setBatchPrintIds] = useState<number[]>([]);
  const [showBatchPrint, setShowBatchPrint] = useState(false);
  const { data: batchPrintData, isLoading: batchPrintLoading } = trpc.admin.shipments.getByIds.useQuery(
    { ids: batchPrintIds }, { enabled: batchPrintIds.length > 0 && showBatchPrint }
  );
  const [editingNote, setEditingNote] = useState(false);
  const [noteValue, setNoteValue] = useState("");

  const logisticsError = (error: unknown) => shipmentBusinessError(error) ?? safeOperationError(error);
  const refreshShipmentReads = async () => {
    await Promise.all([utils.admin.shipments.list.invalidate(), utils.admin.shipments.getById.invalidate(), utils.admin.badgeCounts.invalidate()]);
    if (!waCurrent()) return;
    await Promise.all([listRead.reload(), detailRead.reload()]);
  };
  const updateMutation = trpc.admin.shipments.updateStatus.useMutation({
    onSuccess: async () => {
      if (!waCurrent()) return;
      toast.success("集運單已更新");
      const keepOtherDraft = shipmentDraftDirty(editItem, editForm, editMode === "price" ? "logistics" : "price");
      if (!keepOtherDraft) setEditItem(null);
      await refreshShipmentReads();
      if (!waCurrent() || !keepOtherDraft || !editItem) return;
      try {
        const fresh = await utils.admin.shipments.getById.fetch({ id: editItem.id });
        if (waCurrent()) { setEditItem(fresh); toast.message("已儲存目前工作，另一工作的輸入仍保留，請另行核對與儲存。"); }
      } catch { if (waCurrent()) toast.error("目前工作已儲存，但最新版本暫時無法讀取；另一工作草稿仍保留，請先核對原單。"); }
    },
    onError: (e) => { if (waCurrent()) toast.error(logisticsError(e)); },
  });

  const saveNoteMutation = trpc.admin.shipments.updateStatus.useMutation({
    onSuccess: () => { if (!waCurrent()) return;
      toast.success("備註已儲存");
      setEditingNote(false);
      void refreshShipmentReads();
    },
    onError: (e) => { if (waCurrent()) toast.error(logisticsError(e)); },
  });

  const [batchStatusTarget, setBatchStatusTarget] = useState<string>("");
  useEffect(()=>{setBatchPublicReason('');},[batchStatusTarget]);
  const [batchContainerDate, setBatchContainerDate] = useState<string>("");
  const [batchProgress, setBatchProgress] = useState<{
    total: number;
    completed: number;
    succeeded: number;
    failed: Array<{ id: number; message: string }>;
    stopped: boolean;
  } | null>(null);
  const [isBatchUpdateRunning, setIsBatchUpdateRunning] = useState(false);
  const stopBatchUpdateRef = useRef(false);
  const batchStatusRunningRef = useRef(false);
  const { data: feeReasonsData } = trpc.admin.settings.get.useQuery({ key: "fee_adjust_reasons" });
  const feeAdjustPresets: string[] = (() => {
    try {
      const v = (feeReasonsData as { value?: unknown } | null | undefined)?.value;
      const arr = typeof v === "string" ? JSON.parse(v) : v;
      return Array.isArray(arr) && arr.length > 0 ? arr : ["超重補收", "尺寸重新計算", "體積計費調整", "偏遠地區加收", "特殊包裹加收", "客戶申請調整"];
    } catch { return ["超重補收", "尺寸重新計算", "體積計費調整", "偏遠地區加收", "特殊包裹加收", "客戶申請調整"]; }
  })();
  const batchSingleStatusMutation = trpc.admin.shipments.updateStatus.useMutation();

  const runBatchStatusUpdate = async (status: ShipmentLogisticsTarget) => {
    if (!waCurrent() || listRead.failureKind || listRead.pending || batchStatusRunningRef.current) return;
    const ids = [...selectedIds];
    const total = ids.length;
    if (total === 0) return;

    batchStatusRunningRef.current = true;
    stopBatchUpdateRef.current = false;
    setIsBatchUpdateRunning(true);
    let completed = 0;
    let succeeded = 0;
    const failed: Array<{ id: number; message: string }> = [];
    const updateProgress = (stopped = false) => setBatchProgress({ total, completed, succeeded, failed: [...failed], stopped });
    updateProgress();

    for (const id of ids) {
      if (!waCurrent() || stopBatchUpdateRef.current) break;
      try {
        const snapshot = items.find(row => row.id === id);
        const revision = snapshot?.revision;
        if (!snapshot || snapshot.completedAt || typeof revision !== "number" || !Number.isSafeInteger(revision) || revision < 1) throw { code: "LOCAL", message: "SHIPMENT_EDIT_STALE" };
        if (!shipmentLogisticsTargets(snapshot, false).includes(status)) throw { code: "BAD_REQUEST", message: "SHIPMENT_STATUS_TRANSITION_INVALID" };
        await batchSingleStatusMutation.mutateAsync({
          id,
          expectedRevision: revision,
          status,
          publicReasonCode:batchPublicReason||undefined,
          containerDate: status === "PROCESSING" && !snapshot.containerDate && batchContainerDate ? batchContainerDate : undefined,
        });
        if (!waCurrent()) return;
        succeeded++;
      } catch (error) {
        if (!waCurrent()) return;
        failed.push({ id, message: logisticsError(error) });
      } finally {
        completed++;
        if (waCurrent()) updateProgress();
      }
    }

    if (!waCurrent()) return;
    batchStatusRunningRef.current = false;
    const stopped = stopBatchUpdateRef.current && completed < total;
    updateProgress(stopped);
    setIsBatchUpdateRunning(false);
    stopBatchUpdateRef.current = false;
    const remainingIds = ids.slice(completed);
    const retryIds = [...failed.map((item) => item.id), ...remainingIds];
    setSelectedIds(retryIds);
    if (retryIds.length === 0) {
      setSelectMode(false);
      setBatchStatusTarget("");
    }
    await refreshShipmentReads();
    if (!waCurrent()) return;
    if (stopped) {
      toast.message(`已停止後續處理：完成 ${completed}/${total} 筆，保留 ${retryIds.length} 筆供後續處理`);
    } else if (failed.length > 0) {
      toast.error(`完成 ${succeeded}/${total} 筆；${failed.length} 筆失敗，可檢視原因後重試`);
    } else {
      toast.success(`已完成更新 ${succeeded}/${total} 筆集運單狀態`);
    }
  };

  const [overdueDays, setOverdueDays] = useState(3);
  const [showOverduePanel, setShowOverduePanel] = useState(false);
  const sendOverdueRemindersMutation = trpc.admin.shipments.sendOverdueReminders.useMutation({
    onSuccess: (result) => { if (!waCurrent()) return;
      toast.success(`已發送 ${result.sent} 封提醒（共 ${result.total} 筆逾期）${result.failed > 0 ? `，${result.failed} 封發送失敗` : ""}`);
      setShowOverduePanel(false);
    },
    onError: (e) => { if (waCurrent()) toast.error(safeOperationError(e)); },
  });

  const exportMutation = trpc.admin.shipments.export.useMutation({
    onSuccess: (result) => { if (!waCurrent()) return;
      // Convert base64 to blob and download
      const byteChars = atob(result.base64);
      const byteNums = new Array(byteChars.length);
      for (let i = 0; i < byteChars.length; i++) byteNums[i] = byteChars.charCodeAt(i);
      const byteArray = new Uint8Array(byteNums);
      const blob = new Blob([byteArray], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = result.filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success(`已匯出 ${result.count} 筆集運單`);
    },
    onError: (e) => { if (waCurrent()) toast.error(safeOperationError(e)); },
  });

  useEffect(()=>{setSelectedIds([]);},[search,statusFilter,hasProofFilter]);
  const items = (data as { data: { id: number; status: string; [key: string]: unknown }[]; total: number } | undefined)?.data ?? [];
  const total = (data as { data: unknown[]; total: number } | undefined)?.total ?? 0;

  const DELETABLE = ["CANCELLED", "RETURNED", "PENDING_PAYMENT", "AWAITING_REVIEW", "PENDING"];
  const selectableItems = items.filter((s: any) => DELETABLE.includes(s.status) || canSelectShipmentLogistics(s));
  const batchLogisticsTargets = batchShipmentLogisticsTargets(items.filter(row => selectedIds.includes(row.id)));
  useEffect(() => { if (batchStatusTarget && !batchLogisticsTargets.includes(batchStatusTarget as ShipmentLogisticsTarget)) setBatchStatusTarget(""); }, [batchStatusTarget, batchLogisticsTargets.join(":" )]);
  const toggleSelect = (id: number) => setSelectedIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  const toggleSelectAll = () => {
    const selectableIds = selectableItems.map((s: any) => s.id);
    setSelectedIds(prev => selectableIds.length > 0 && selectableIds.every(id => prev.includes(id)) ? prev.filter(id => !selectableIds.includes(id)) : selectableIds);
  };
  // Select all items on current page (for batch print by status)
  const selectAllCurrentPage = () => {
    const allIds = items.map((s: any) => s.id);
    setSelectedIds(prev => prev.length === allIds.length && allIds.every((id: number) => prev.includes(id)) ? [] : allIds);
  };
  const allCurrentPageSelected = items.length > 0 && items.every((s: any) => selectedIds.includes(s.id));

  const editDirty = shipmentDraftDirty(editItem, editForm) || !!publicReason;
  const noteDirty = editingNote && noteValue !== (detail?.adminNote ?? "");
  const detailDirty = noteDirty || Object.values(workSafety).some(state => state.dirty);
  const detailBlocked = saveNoteMutation.isPending || Object.values(workSafety).some(state => state.blocked);
  useAdminLeaveGuard(detailDirty, detailBlocked);
  const openShipment = (id: number, work = "summary") => { setWorkSafety({}); setDetailWork(work); setViewId(id); };
  const beginEdit = (mode: "logistics" | "price") => {
    if (!detail || detail.completedAt || detailRead.failureKind || detailRead.pending || detailBlocked) return;
    setEditMode(mode); setEditItem(detail); setEditForm(shipmentEditForm(detail));
  };
  return (
    <div className="space-y-6">
      {proofRequest && viewId === null && <V411ProofReviewDialog key={proofRequest.ids.join(':')} request={proofRequest} onClose={() => setProofRequest(null)} onChanged={proofChanged} />}
      <div hidden={viewId !== null || !!editItem || !!proofRequest} inert={viewId !== null || !!editItem || !!proofRequest ? true : undefined}>
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">集運單管理</h1>
          <p className="text-muted-foreground">管理所有集運單</p>
        </div>
        {proofPendingCount > 0 && (
          <div
            className="flex items-center gap-2 px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-red-700 cursor-pointer hover:bg-red-100 transition-colors"
            onClick={() => { setStatusFilter("AWAITING_REVIEW"); setHasProofFilter(false); setPage(1); }}
            title="有付款憑證待審核"
          >
            <ImageIcon className="h-4 w-4" />
            <span className="text-sm font-medium">付款憑證待審核</span>
            <span className="inline-flex items-center justify-center min-w-[1.25rem] h-5 px-1 rounded-full bg-red-500 text-white text-xs font-bold">
              {proofPendingCount > 99 ? "99+" : proofPendingCount}
            </span>
          </div>
        )}
      </div>

      <AdminWorkSections active={listWork} onSelect={setListWork} label="集運清單工作" sections={[
        { id: "cancellations", label: "取消申請待處理", content: <AdminCancellationWorkspace onOpenShipment={id => { openShipment(id, "cancel"); }} onChanged={() => { void refreshShipmentReads(); }} /> },
        { id: "list", label: "搜尋集運單", content: <>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input className="pl-9" placeholder="搜尋集運單號..." value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
        </div>
        <Button
          variant="outline" size="sm"
          disabled={exportMutation.isPending}
          onClick={() => exportMutation.mutate({ status: statusFilter, search: search || undefined })}
        >
          {exportMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <FileSpreadsheet className="h-4 w-4 mr-1" />}
          匯出 Excel
        </Button>
        <div className="flex gap-2 flex-wrap">
          <Button variant={!statusFilter && !hasProofFilter ? "default" : "outline"} size="sm" onClick={() => { setStatusFilter(undefined); setHasProofFilter(false); setPage(1); }}>全部</Button>
          {Object.entries(STATUS_MAP).slice(0, 5).map(([key, { label }]) => (
            <Button key={key} variant={statusFilter === key && !hasProofFilter ? "default" : "outline"} size="sm" onClick={() => { setStatusFilter(key); setHasProofFilter(false); setPage(1); }}>{label}</Button>
          ))}
          <Button
            variant={hasProofFilter ? "default" : "outline"}
            size="sm"
            className={hasProofFilter ? "" : "border-orange-300 text-orange-700 hover:bg-orange-50"}
            onClick={() => { setHasProofFilter(!hasProofFilter); setStatusFilter(undefined); setPage(1); }}
          >
            <ImageIcon className="h-3.5 w-3.5 mr-1" />
            有憑證
          </Button>
        </div>
      </div>

      {/* Batch Actions */}
      {items.length > 0 && !listRead.failureKind && !listRead.pending && (
        <div className="flex items-center gap-2 flex-wrap">
          <Button variant="outline" size="sm" disabled={isBatchUpdateRunning} onClick={() => { setSelectMode(!selectMode); setSelectedIds([]); }}>
            {selectMode ? "取消選取" : "批量操作"}
          </Button>
          {selectMode && <>
              <Button variant="outline" size="sm" onClick={toggleSelectAll}>
                {selectableItems.length > 0 && selectableItems.every(row => selectedIds.includes(row.id)) ? "取消全選" : "全選可作業"}
              </Button>
              <Button
                variant="outline" size="sm"
                className={`border-indigo-300 text-indigo-700 hover:bg-indigo-50 ${allCurrentPageSelected ? "bg-indigo-50" : ""}`}
                onClick={selectAllCurrentPage}
                title={statusFilter ? `全選當前「${statusFilter}」狀態的 ${items.length} 筆` : `全選當前頁 ${items.length} 筆`}
              >
                {allCurrentPageSelected ? "取消全選" : `全選本頁 (${items.length})`}
                {statusFilter && <span className="ml-1 text-[10px] bg-indigo-100 text-indigo-600 px-1 rounded">{statusFilter}</span>}
              </Button>
          </>}
          {selectMode && selectedIds.length > 0 && (
            <>
              <Button
                size="sm"
                className="bg-green-600 hover:bg-green-700 text-white"
                disabled={selectedIds.length === 0 || isBatchUpdateRunning}
                onClick={() => {
                  const awaitingIds = selectedIds.filter(id => items.find((s: any) => s.id === id)?.status === "AWAITING_REVIEW");
                  if (awaitingIds.length === 0) { toast.error("所選集運單中沒有待審核狀態的訂單"); return; }
                  openProofReview(awaitingIds);
                }}
              >
                <CheckCircle2 className="h-3 w-3 mr-1" />
                逐張核對 ({selectedIds.filter(id => items.find((s: any) => s.id === id)?.status === "AWAITING_REVIEW").length})
              </Button>
              {/* Logistics only; payment review and cancellation retain separate guarded entries. */}
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-xs text-muted-foreground"><UiText id="copy.e7932e7ba529f7bacd6e" fallback={"僅合法物流下一站；不核款、不取消；各筆不適用會列出原因"} /></span>
                <Select value={batchStatusTarget} onValueChange={(v) => { setBatchStatusTarget(v); if (v !== "PROCESSING") setBatchContainerDate(""); }}>
                  <SelectTrigger className="h-8 w-[130px] text-xs border-violet-300 text-violet-700">
                    <SelectValue placeholder="批量更新狀態" />
                  </SelectTrigger>
                  <SelectContent>
                    {batchLogisticsTargets.map(status => <SelectItem key={status} value={status}>{STATUS_MAP[status]?.label ?? status}</SelectItem>)}
                  </SelectContent>
                </Select>
                <PublicReasonSelect status={batchStatusTarget} value={batchPublicReason} onChange={setBatchPublicReason}/>
                {batchStatusTarget === "PROCESSING" && (
                  <div className="flex items-center gap-1">
                    <Label className="text-xs text-violet-700 whitespace-nowrap">裝櫃日期</Label>
                    <Input
                      type="date"
                      value={batchContainerDate}
                      onChange={(e) => setBatchContainerDate(e.target.value)}
                      className="h-8 w-[140px] text-xs border-violet-300"
                    />
                  </div>
                )}
                <Button
                  size="sm"
                  className="bg-violet-600 hover:bg-violet-700 text-white h-8 text-xs"
                  disabled={!!listRead.failureKind || listRead.pending || selectedIds.length === 0 || !batchStatusTarget || isBatchUpdateRunning}
                  onClick={() => {
                    const statusLabels: Record<string, string> = { PENDING: "待處理", PROCESSING: "已裝櫃", CUSTOMS_INSPECTION: "海關查驗", OCEAN_EXPRESS: "轉海快包裹", SHIPPED: "已出貨", DELIVERED: "已送達" };
                    const count = selectedIds.length;
                    const label = statusLabels[batchStatusTarget];
                    if (confirm(`確定將 ${count} 筆集運單狀態更新為「${label}」？${count >= 10 ? `\n\n此操作包含 ${count} 筆，系統將逐筆發送 LINE 通知並顯示處理進度。` : "系統將發送通知給客戶。"}`)) {
                      void runBatchStatusUpdate(batchStatusTarget as ShipmentLogisticsTarget);
                    }
                  }}
                >
                  {isBatchUpdateRunning ? (
                    <><Loader2 className="h-3 w-3 animate-spin mr-1" />更新中…</>
                  ) : `確認 (${selectedIds.length})`}
                </Button>
              </div>
              <Button
                variant="destructive" size="sm"
                disabled={selectedIds.length === 0 || isBatchUpdateRunning}
                onClick={() => {
                  setReasonAction({ kind: "cancel", ids: [...selectedIds], label: `${selectedIds.length} 筆集運單`, batch: true });
                }}
              >
                <Trash2 className="h-3 w-3 mr-1" />
                批量取消 ({selectedIds.length})
              </Button>
              <Button
                variant="outline" size="sm"
                disabled={selectedIds.length === 0 || isBatchUpdateRunning}
                className="border-blue-300 text-blue-700 hover:bg-blue-50"
                onClick={() => {
                  if (selectedIds.length > 50) {
                    toast.error("一次最多可列印 50 筆集運單，請分批處理");
                    return;
                  }
                  setBatchPrintIds(selectedIds);
                  setShowBatchPrint(true);
                }}
              >
                <Printer className="h-3 w-3 mr-1" />
                列印報關清單 ({selectedIds.length})
              </Button>

            </>
          )}
              {batchProgress && (
                <div className="w-full max-w-xl rounded-md border border-violet-200 bg-violet-50/60 px-3 py-2 space-y-1.5" role="status" aria-live="polite">
                  <div className="flex items-center justify-between gap-2 text-xs text-violet-900">
                    <span className="font-medium">
                      {isBatchUpdateRunning ? `正在更新 ${batchProgress.completed}/${batchProgress.total} 筆…` : batchProgress.stopped ? `已停止於 ${batchProgress.completed}/${batchProgress.total} 筆` : `批量更新完成：${batchProgress.completed}/${batchProgress.total} 筆`}
                    </span>
                    {isBatchUpdateRunning ? (
                      <Button type="button" size="sm" variant="outline" className="h-6 text-xs border-violet-300" onClick={() => { stopBatchUpdateRef.current = true; }}>
                        目前完成後停止
                      </Button>
                    ) : (
                      <span>成功 {batchProgress.succeeded} 筆／失敗 {batchProgress.failed.length} 筆</span>
                    )}
                  </div>
                  <Progress value={(batchProgress.completed / batchProgress.total) * 100} className="h-2" />
                  {batchProgress.failed.length > 0 && (
                    <details className="text-xs text-destructive">
                      <summary className="cursor-pointer">檢視 {batchProgress.failed.length} 筆失敗原因</summary>
                      <ul className="mt-1 list-disc pl-4 space-y-0.5">
                        {batchProgress.failed.map((item) => <li key={item.id}>#{item.id}：{item.message}</li>)}
                      </ul>
                    </details>
                  )}
                </div>
              )}
          {/* Overdue Reminder Button */}
          <Button
            variant="outline" size="sm"
            className="ml-auto border-amber-300 text-amber-700 hover:bg-amber-50"
            onClick={() => setShowOverduePanel(!showOverduePanel)}
          >
            逾期付款提醒
          </Button>
        </div>
      )}
      {/* Overdue Reminder Panel */}
      {showOverduePanel && (
        <div className="flex items-center gap-3 p-3 bg-amber-50 border border-amber-200 rounded-lg">
          <span className="text-sm text-amber-800">對 PENDING_PAYMENT 超過</span>
          <Input
            type="number"
            min={1} max={30}
            value={overdueDays}
            onChange={(e) => setOverdueDays(Number(e.target.value))}
            className="w-16 h-8 text-center"
          />
          <span className="text-sm text-amber-800"><UiText id="copy.d9354f4757a93fdfe94c" fallback={"天未上傳憑證的客戶發送 LINE 提醒"} /></span>
          <Button
            size="sm"
            className="bg-amber-600 hover:bg-amber-700 text-white"
            disabled={sendOverdueRemindersMutation.isPending}
            onClick={() => {
              if (confirm(`確定對所有超過 ${overdueDays} 天未付款的客戶發送 LINE 提醒？`)) {
                sendOverdueRemindersMutation.mutate({ overdueDays });
              }
            }}
          >
            {sendOverdueRemindersMutation.isPending ? <Loader2 className="h-3 w-3 animate-spin mr-1" /> : null}
            發送提醒
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setShowOverduePanel(false)}><X className="h-4 w-4" /></Button>
        </div>
      )}

      <RecoverableSection phase={listRead.hasConfirmedData?"refresh":"initial"} hasConfirmedData={listRead.hasConfirmedData} pending={listRead.pending} failureKind={listRead.failureKind} onRetryRead={refetchShipments} resourceLabel="管理集運"><span/></RecoverableSection>
      {listRead.hasConfirmedData && <ShipmentFreshness row={{dataReadAt:data?.dataReadAt}} showLogistics={false}/>}
      <PaginationBar page={page} total={total} limit={20} onPageChange={p=>{if(!listRead.pending)setPage(p);}}/>
      {isLoading ? (
        <div className="flex justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
      ) : isError ? (
        <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-8 text-center">
          <p className="font-medium text-destructive">無法載入集運單列表</p>
          <p className="mt-1 text-sm text-muted-foreground">暫時無法更新，請重試。</p>
          <Button variant="outline" className="mt-4" onClick={() => refetchShipments()}>
            重新載入
          </Button>
        </div>
      ) : items.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left">
                {selectMode && <th className="pb-2 w-8"></th>}
                <th className="pb-2 font-medium text-muted-foreground">集運單號</th>
                <th className="pb-2 font-medium text-muted-foreground">收件人</th>
                <th className="pb-2 font-medium text-muted-foreground">狀態</th>
                <th className="pb-2 font-medium text-muted-foreground">費用</th>
                <th className="pb-2 font-medium text-muted-foreground">建立時間</th>
                <th className="pb-2 font-medium text-muted-foreground">操作</th>
              </tr>
            </thead>
            <tbody>
              {items.map((s: any) => (
                <tr key={s.id} className={`border-b hover:bg-muted/50 ${selectedIds.includes(s.id) ? "bg-primary/5" : ""}`}>
                  {selectMode && (
                    <td className="py-3">
                      {(DELETABLE.includes(s.status) || canSelectShipmentLogistics(s)) && (
                        <Checkbox checked={selectedIds.includes(s.id)} onCheckedChange={() => toggleSelect(s.id)} />
                      )}
                    </td>
                  )}
                  <td className="py-3 font-mono text-xs">
                    <div className="flex items-center gap-1.5">
                      {s.shipmentNo}
                      {s.paymentProof && s.paymentProof !== "WALLET_PAY" && !s.paymentProof.startsWith("ECPAY:") && !s.paymentProof.startsWith("NEWEBPAY:") && !s.paymentProof.startsWith("MANUAL:") && s.status === "AWAITING_REVIEW" && (
                        <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-red-500 text-white text-[10px] font-bold" title="有付款憑證待審核">!</span>
                      )}
                    </div>
                  </td>
                  <td className="py-3">{s.recipientName}</td>
                  <td className="py-3">
                    <span className={`text-xs px-2 py-0.5 rounded-full ${STATUS_MAP[s.status]?.color ?? "bg-gray-100 text-gray-700"}`}>
                      <ShipmentPrimaryStatus row={s} fallback={STATUS_MAP[s.status]?.label ?? s.status} />
                    </span>
                    {s.completedAt && <p className="mt-1 text-xs font-semibold text-primary">已確認收貨 · 首次{ s.completedByRole === "MEMBER" ? "會員" : "工作人員" } {s.completedBy ?? "未提供"} · {formatDate(s.completedAt)}</p>}
                  </td>
                  <td className="py-3">{s.totalCost ? `NT$ ${formatMoney(s.totalCost)}` : "-"}</td>
                  <td className="py-3 text-muted-foreground text-xs">{formatDateShort(s.createdAt)}<ShipmentFreshness row={s}/></td>
                  <td className="py-3">
                    <Button variant="outline" size="sm" className="min-h-11" onClick={() => openShipment(s.id)}><Eye className="h-4 w-4 mr-1" />查看並選擇工作</Button>
                    <Button variant="ghost" size="sm" className="min-h-11" onClick={() => setPrintId(s.id)}><Printer className="h-4 w-4 mr-1" />列印／報關</Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

        </div>
      ) : (
        <div className="text-center py-20">
          <Truck className="h-12 w-12 text-muted-foreground/30 mx-auto mb-4" />
          <p className="text-muted-foreground">暫無集運單</p>
        </div>
      )}

      <p className="text-xs"><UiText id="copy.f4eb514c51f4cd0df026" fallback={"物流時間缺少可靠資料時顯示「未提供」；資料讀取不代表物流異動。"} /></p>
        </> },
      ]} />
      </div>
      {/* Shipment edit workspace */}
      {editItem && <AdminRecordShell title={`${editMode === "price" ? "調整費用" : "物流與量測"} · ${editItem.shipmentNo}`} summary={`目前狀態：${STATUS_MAP[editItem.status]?.label ?? editItem.status} · 收件人：${editItem.recipientName ?? "未提供"}`} onBack={() => setEditItem(null)} backLabel={viewId !== null ? "返回本單工作" : "返回集運清單"} dirty={editDirty} blocked={updateMutation.isPending}>
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant={editMode === "logistics" ? "default" : "outline"} onClick={() => setEditMode("logistics")}>物流與量測</Button>
              <Button type="button" variant={editMode === "price" ? "default" : "outline"} disabled={!!readPackingSnapshot(editItem.breakdownJson)} onClick={() => setEditMode("price")}>僅調整費用</Button>
            </div>
            <p className="text-xs text-muted-foreground">費用調整與物流分開儲存；已付款或已出貨單仍須通過原金融守衛。未改欄位不會送出。</p>
            {/* Status */}
            <div hidden={editMode === "price"} inert={editMode === "price" ? true : undefined}>
              <Label>狀態</Label>
              <Select disabled={editMode === "price"} value={editForm.status} onValueChange={(v) => setEditForm(f => ({ ...f, status: v }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {shipmentLogisticsTargets(editItem).map(key => (
                    <SelectItem key={key} value={key}>{STATUS_MAP[key]?.label ?? key}{key === editItem?.status ? "（目前）" : ""}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs"><UiText id="copy.839935d49299d23c040a" fallback={"退回與取消請使用原專用入口明選公開原因；不從內部備註推定，也不經此通用入口繞過核驗。"} /></p>
              {['PENDING_PAYMENT','AWAITING_REVIEW'].includes(editItem?.status) && <p className="text-xs"><UiText id="copy.4cd9f82ae7a6e90d82af" fallback={"物流編輯不會核款或退憑證；付款請關閉編輯後使用專用憑證核對入口，編輯內容不會帶入核款。"} /></p>}
            </div>
            {/* Cost & Weight */}
            <div className="grid grid-cols-3 gap-3">
              <div hidden={editMode !== "price"}><Label>費用 (NT$)</Label><Input disabled={editMode !== "price" || !!readPackingSnapshot(editItem?.breakdownJson)} value={editForm.totalCost} onChange={(e) => setEditForm(f => ({ ...f, totalCost: e.target.value }))} type="number" placeholder="0" /></div>
              <div hidden={editMode === "price"}><Label>總重 (kg)</Label><Input disabled={editMode === "price" || !!readPackingSnapshot(editItem?.breakdownJson)} value={editForm.totalWeight} onChange={(e) => setEditForm(f => ({ ...f, totalWeight: e.target.value }))} type="number" placeholder="0" /></div>
              <div hidden={editMode === "price"}><Label>總材積 (CBM)</Label><Input disabled={editMode === "price" || !!readPackingSnapshot(editItem?.breakdownJson)} value={editForm.totalCbm} onChange={(e) => setEditForm(f => ({ ...f, totalCbm: e.target.value }))} type="number" placeholder="0" /></div>
            </div>
            {/* Tracking & Loading Date */}
            <div hidden={editMode === "price"} inert={editMode === "price" ? true : undefined} className="grid grid-cols-2 gap-3">
              <div><Label>台灣物流編號</Label><Input disabled={editMode === "price"} value={editForm.trackingNumberTW} onChange={(e) => setEditForm(f => ({ ...f, trackingNumberTW: e.target.value }))} placeholder="如：9876543210" /></div>
              <div><Label>裝車日期</Label><Input disabled={editMode === "price"} value={editForm.loadingDate} onChange={(e) => setEditForm(f => ({ ...f, loadingDate: e.target.value }))} type="date" /></div>
            </div>
            {/* Container Date - only show when status is PROCESSING */}
            {editMode === "logistics" && editForm.status === "PROCESSING" && (
              <div className="border border-violet-200 bg-violet-50 rounded-lg p-3">
                <Label className="text-violet-700 text-sm font-medium">裝櫃日期 <span className="text-xs text-muted-foreground font-normal">（客戶端將顯示此日期）</span></Label>
                <Input
                  type="date"
                  value={editForm.containerDate}
                  onChange={(e) => setEditForm(f => ({ ...f, containerDate: e.target.value }))}
                  className="mt-1 border-violet-300"
                />
                <p className="text-xs text-violet-600 mt-1"><UiText id="copy.85486e5e684de6f27495" fallback={"原裝櫃日期未更動即保留；首次轉入已裝櫃且無日期時才記錄操作當下時間。"} /></p>
              </div>
            )}
            {/* Package Summary (read-only) */}
            {editItem?.packageCount > 0 && (
              <div className="bg-muted/50 rounded-lg p-3 text-sm">
                <p className="font-medium mb-1 flex items-center gap-1.5">
                  <Package className="h-4 w-4" />包裹概況
                </p>
                <p className="text-muted-foreground text-xs">共 {editItem.packageCount} 件包裹，收件人：{editItem.recipientName}</p>
                {editItem.totalCost && <p className="text-xs mt-1">目前費用：<span className="font-medium text-primary">NT$ {formatMoney(editItem.totalCost)}</span></p>}
              </div>
            )}
            {/* Fee Adjust Note - only show when cost is actually changed */}
            {(() => {
              const originalCost = editItem?.totalCost != null ? parseFloat(String(editItem.totalCost)) : NaN;
              const currentCost = editForm.totalCost !== "" ? parseFloat(editForm.totalCost) : NaN;
              const costChanged = !isNaN(originalCost) && !isNaN(currentCost) && originalCost !== currentCost;
              return editMode === "price" && costChanged;
            })() && (
              <div className="border border-amber-200 bg-amber-50 rounded-lg p-3 space-y-2">
                <div className="flex items-center gap-1.5 text-amber-700 text-sm font-medium">
                  <span>⚠</span> 價格調整備註
                </div>
                <div>
                  <Label className="text-xs text-amber-700">調整原因 <span className="text-destructive">*</span></Label>
                  <div className="flex flex-wrap gap-1.5 mt-1 mb-1.5">
                    {feeAdjustPresets.map(preset => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setEditForm(f => ({ ...f, feeAdjustNote: f.feeAdjustNote ? f.feeAdjustNote + "，" + preset : preset }))}
                        className="px-2 py-0.5 text-xs rounded-full border border-amber-300 bg-amber-50 text-amber-700 hover:bg-amber-100 hover:border-amber-400 transition-colors"
                      >
                        + {preset}
                      </button>
                    ))}
                  </div>
                  <Textarea
                    value={editForm.feeAdjustNote}
                    onChange={(e) => setEditForm(f => ({ ...f, feeAdjustNote: e.target.value }))}
                    rows={2}
                    placeholder="請說明調整價格的原因（客戶會收到通知）..."
                    className="mt-1 border-amber-300 focus:border-amber-500"
                  />
                </div>
              </div>
            )}
            {editMode === "logistics" && editForm.status !== editItem?.status && <PublicReasonSelect status={editForm.status} value={publicReason} onChange={setPublicReason}/>}
            {/* Admin Note */}
            <div hidden={editMode === "price"} inert={editMode === "price" ? true : undefined}><Label>管理員備註</Label><Textarea disabled={editMode === "price"} value={editForm.adminNote} onChange={(e) => setEditForm(f => ({ ...f, adminNote: e.target.value }))} rows={3} placeholder="內部備註，客戶看不到..." /></div>
            <AdminActionBar status={updateMutation.error ? logisticsError(updateMutation.error) : editDirty ? "有尚未儲存的變更；物流與費用各自儲存。" : "尚未變更資料"}>
              <Button onClick={() => {
                if (!waCurrent() || !editItem) return;
                try {
                  const patch = buildShipmentEditPatch(editItem, editForm, editMode, publicReason || undefined);
                  if (!patch) { toast.message("沒有實際更動，未送出更新。"); return; }
                  updateMutation.mutate(patch);
                } catch (error) { toast.error(shipmentLocalError(error)); }
              }} disabled={updateMutation.isPending}>
                {updateMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-1" />}{editMode === "price" ? "儲存費用調整" : "儲存物流與量測"}
              </Button>
            </AdminActionBar>
          </div>
      </AdminRecordShell>}

      {/* Shipment record workspace */}
      {viewId !== null && <div hidden={!!editItem} inert={editItem ? true : undefined}>
        <ShipmentWorkspaceSafety onChange={reportWorkSafety}>
        <AdminRecordShell title={`集運單 · ${detail?.shipmentNo ?? `#${viewId}`}`} summary={<><p>會員編號：{detail?.memberNo ?? detail?.userMemberNo ?? "未提供"} · 姓名：{detail?.userName ?? "未提供"}</p><p>目前狀態：{detail ? <ShipmentPrimaryStatus row={detail} fallback={STATUS_MAP[detail.status]?.label ?? detail.status} /> : "讀取中"}</p></>} onBack={() => { setViewId(null); setEditingNote(false); }} dirty={detailDirty} blocked={detailBlocked}>
          <RecoverableSection phase={detailRead.hasConfirmedData?"refresh":"initial"} hasConfirmedData={detailRead.hasConfirmedData} failureKind={detailRead.failureKind} pending={detailRead.pending} onRetryRead={detailRead.reload} resourceLabel="集運詳情"><span/></RecoverableSection>
          {detailLoading ? (
            <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin" /></div>
          ) : detail && !["unauthenticated","forbidden","not_found"].includes(detailRead.failureKind??"") ? (
            <div className="space-y-4">
              <ShipmentPrimaryStatus row={detail} fallback={STATUS_MAP[detail.status]?.label ?? detail.status} className="rounded px-3 py-2" />
              <ShipmentCancellationSummary row={detail}/>
              <ShipmentFreshness row={detail}/>
              <AdminWorkSections active={detailWork} onSelect={setDetailWork} label="本單工作與資料" sections={[
                { id: "cancel", label: "取消與退款", content: <>              <ShipmentCancellationPanel key={`admin-cancel-${detail.id}`} admin shipmentId={detail.id} shipmentNo={detail.shipmentNo} refundLabel={detail.cancellation?.refundLabel} onChanged={() => { void refreshShipmentReads(); }} /></> },
                { id: "completion", label: "收貨", content: <div className="sticky bottom-0">              <StaffShipmentCompletion key={detail.id} shipmentId={detail.id} shipmentNo={detail.shipmentNo} status={detail.status} onSafetyChange={reportCompletionSafety} /></div> },
                { id: "packing", label: "海快最後包裝", content: <>              <SeaExpressPackingEditor key={`packing-${detail.id}`} shipmentId={detail.id} revision={detail.revision} warehouseId={detail.warehouseId} breakdown={detail.breakdownJson} onConfirmed={() => { toast.success("倉庫終包量測已覆核，請核對正式金額"); void refreshShipmentReads(); }} /></> },
                { id: "proof", label: "核款", content: <V411ProofReviewDialog embedded request={{ ids: [detail.id] }} onClose={() => setDetailWork("summary")} onChanged={proofChanged} /> },
                { id: "summary", label: "本單資料", content: <>
              {/* Basic Info */}
              <div className="border rounded-lg p-3 bg-muted/20">
                <h4 className="font-semibold text-sm mb-2 flex items-center gap-1.5"><Info className="h-3.5 w-3.5 text-primary" />集運單基本資訊</h4>
                <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
                  <div><span className="text-muted-foreground">集運單號：</span><span className="font-mono font-medium">{detail.shipmentNo}</span></div>
                  <div><span className="text-muted-foreground">狀態：</span>
                    <span className={`text-xs px-2 py-0.5 rounded-full ${STATUS_MAP[detail.status]?.color ?? ""}`}>
                      <ShipmentPrimaryStatus row={detail} fallback={STATUS_MAP[detail.status]?.label ?? detail.status} />
                    </span>
                  </div>
                  <div><span className="text-muted-foreground">建立時間：</span>{detail.createdAt ? new Date(detail.createdAt).toLocaleString("zh-TW") : "-"}</div>
                  <div><span className="text-muted-foreground">免責聲明同意時間：</span>{detail.disclaimerAgreedAt ? <span className="text-green-600 font-medium">{new Date(detail.disclaimerAgreedAt).toLocaleString("zh-TW")}</span> : <span className="text-muted-foreground italic">未記錄</span>}</div>
                  {detail.containerDate && <div><span className="text-muted-foreground">裝櫃日期：</span>{formatDateShort(detail.containerDate)}</div>}
                  {detail.loadingDate && <div><span className="text-muted-foreground">裝車日期：</span>{formatDateShort(detail.loadingDate)}</div>}
                  {detail.carrierType && <div><span className="text-muted-foreground">配送方式：</span>{detail.carrierType}</div>}
                  {detail.paymentMethod && <div><span className="text-muted-foreground">付款方式：</span>{
                    detail.paymentMethod === "TRANSFER" ? "銀行轉帳" :
                    detail.paymentMethod === "WALLET" ? "錢包扣款" :
                    detail.paymentMethod === "ECPAY_CREDIT" ? "綠界信用卡" :
                    detail.paymentMethod === "ECPAY_ATM" ? "綠界ATM" :
                    detail.paymentMethod === "ECPAY_CVS" ? "綠界超商" :
                    detail.paymentMethod === "NEWEBPAY_CREDIT" ? "藍新信用卡" :
                    detail.paymentMethod === "NEWEBPAY_VACC" ? "藍新ATM" :
                    detail.paymentMethod === "NEWEBPAY_CVS" ? "藍新超商" :
                    detail.paymentMethod
                  }</div>}
                </div>
              </div>
              {/* Order Owner — distinct from recipient because a shipment may be delivered to another person. */}
              <div className="border border-primary/25 rounded-lg p-3 bg-primary/5">
                <h4 className="font-semibold text-sm mb-2 flex items-center gap-1.5"><UserRound className="h-3.5 w-3.5 text-primary" />下單會員</h4>
                <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
                  <div><span className="text-muted-foreground">會員編號：</span><span className="font-mono font-medium">{detail.memberNo ?? detail.userMemberNo ?? "未設定"}</span></div>
                  <div><span className="text-muted-foreground">會員姓名：</span><span className="font-medium">{detail.userName ?? "未設定"}</span></div>
                  <div className="col-span-2"><span className="text-muted-foreground">會員 Email：</span>{detail.userEmail ?? "未設定"}</div>
                </div>
                <p className="text-xs text-muted-foreground mt-2"><UiText id="copy.7442ec17ae517a6a6115" fallback={"此為建立集運單的會員帳戶，與下方收件人資訊分開顯示。"} /></p>
              </div>
              {/* Recipient Info */}
              <div className="border rounded-lg p-3">
                <h4 className="font-semibold text-sm mb-2 flex items-center gap-1.5"><Tag className="h-3.5 w-3.5 text-primary" />收件人資訊</h4>
                <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
                  <div><span className="text-muted-foreground">收件人：</span><span className="font-medium">{detail.recipientName}</span></div>
                  <div><span className="text-muted-foreground">電話：</span>{detail.phone}</div>
                  <div className="col-span-2"><span className="text-muted-foreground">地址：</span>{detail.shippingAddress}</div>
                  {detail.idNumber && <div><span className="text-muted-foreground">身分證：</span><span className="font-mono">{detail.idNumber}</span></div>}
                  {detail.taxId && <div><span className="text-muted-foreground">統一編號：</span><span className="font-mono">{detail.taxId}</span></div>}
                  {detail.note && <div className="col-span-2"><span className="text-muted-foreground">備註：</span>{detail.note}</div>}
                </div>
              </div>
                </> },
                { id: "payment", label: "原付款與發票", content: <>
              {/* Payment Proof Section */}
              {detail.paymentProof && (
                <div className="border rounded-lg p-3">
                  <h4 className="font-medium mb-2 flex items-center gap-2">
                    <ImageIcon className="h-4 w-4" />
                    付款憑證
                    {detail.paymentProof === "WALLET_PAY" && (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-green-100 text-green-700 font-normal">錢包付款</span>
                    )}
                    {detail.paymentProof?.startsWith("ECPAY:") && (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 font-normal">綠界支付</span>
                    )}
                    {detail.paymentProof?.startsWith("NEWEBPAY:") && (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-purple-100 text-purple-700 font-normal">藍新金流</span>
                    )}
                    {detail.paymentProof?.startsWith("MANUAL:") && (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-orange-100 text-orange-700 font-normal">手動確認</span>
                    )}
                    {detail.paymentProof && !detail.paymentProof.startsWith("ECPAY:") && !detail.paymentProof.startsWith("NEWEBPAY:") && !detail.paymentProof.startsWith("MANUAL:") && detail.paymentProof !== "WALLET_PAY" && (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 font-normal">銀行轉帳</span>
                    )}
                  </h4>
                  {detail.paymentProof === "WALLET_PAY" ? (
                    <p className="text-sm text-green-600 flex items-center gap-1.5"><CheckCircle2 className="h-4 w-4" /><UiText id="copy.f58af43b80096083aa30" fallback={"此訂單已通過錢包餘額付款"} /></p>
                  ) : detail.paymentProof?.startsWith("ECPAY:") ? (
                    <div className="space-y-1.5 text-sm">
                      <p className="text-green-600 flex items-center gap-1.5"><CheckCircle2 className="h-4 w-4" /><UiText id="copy.9235b5ed5ff4e09dcbcf" fallback={"綠界線上付款成功（自動確認）"} /></p>
                      <p className="text-xs text-muted-foreground font-mono">交易編號：{detail.paymentProof.replace("ECPAY:", "")}</p>
                      {detail.paymentProofUploadedAt && (
                        <p className="text-xs text-muted-foreground">
                          付款時間：{new Date(detail.paymentProofUploadedAt).toLocaleString("zh-TW")}
                        </p>
                      )}
                    </div>
                  ) : detail.paymentProof?.startsWith("NEWEBPAY:") ? (
                    <div className="space-y-1.5 text-sm">
                      <p className="text-green-600 flex items-center gap-1.5"><CheckCircle2 className="h-4 w-4" /><UiText id="copy.7a3bab0aac88c578902d" fallback={"藍新金流線上付款成功（自動確認）"} /></p>
                      <p className="text-xs text-muted-foreground font-mono">訂單編號：{detail.paymentProof.replace("NEWEBPAY:", "")}</p>
                      {detail.paymentProofUploadedAt && (
                        <p className="text-xs text-muted-foreground">
                          付款時間：{new Date(detail.paymentProofUploadedAt).toLocaleString("zh-TW")}
                        </p>
                      )}
                    </div>
                  ) : detail.paymentProof?.startsWith("MANUAL:") ? (
                    <div className="space-y-1.5 text-sm">
                      <p className="text-green-600 flex items-center gap-1.5"><CheckCircle2 className="h-4 w-4" />管理員手動確認付款</p>
                      <p className="text-xs text-muted-foreground">確認人：{detail.paymentProof.replace("MANUAL:", "")}</p>
                      {detail.paymentProofUploadedAt && (
                        <p className="text-xs text-muted-foreground">
                          確認時間：{new Date(detail.paymentProofUploadedAt).toLocaleString("zh-TW")}
                        </p>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <div
                        className="relative cursor-pointer group"
                        onClick={() => setProofImageUrl(detail.paymentProof)}
                      >
                        <img
                          src={detail.paymentProof}
                          alt="付款憑證"
                          className="max-w-full rounded-lg border max-h-48 object-contain"
                        />
                        <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 rounded-lg transition-colors flex items-center justify-center">
                          <ZoomIn className="h-6 w-6 text-white opacity-0 group-hover:opacity-100 transition-opacity" />
                        </div>
                      </div>
                      <p className="text-xs text-muted-foreground">點擊圖片可放大查看</p>
                      {detail.paymentProofUploadedAt && (
                        <p className="text-xs text-muted-foreground">
                          上傳時間：{new Date(detail.paymentProofUploadedAt).toLocaleString("zh-TW")}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}
              <Button variant="outline" disabled={!!detailRead.failureKind || detailRead.pending} onClick={() => setDetailWork("proof")}><UiText id="copy.f036ba6565d280760b31" fallback={"付款憑證／原操作結果核對"} /></Button>
              <div className="rounded-lg border p-3"><h4 className="font-semibold">原發票</h4><p>發票號碼：{detail.invoiceNumber ?? "未提供"}</p><p>取消進度：{detail.cancellation?.label ?? "依原取消與發票紀錄核對"}</p><a className="underline" href="/admin/invoices">前往原發票管理核對</a><p className="text-sm">查閱本頁不會開立、作廢發票或重新付款。</p></div>
                </> },
                { id: "logistics", label: "物流與量測", content: <>
                  <AdminActionBar><Button disabled={!!detail.completedAt || !!detailRead.failureKind || detailRead.pending} onClick={() => beginEdit("logistics")}>編輯物流與量測</Button></AdminActionBar>
              {/* Admin Note Inline Edit */}
              <div className="border rounded-lg p-3">
                <div className="flex items-center justify-between mb-2">
                  <h4 className="font-medium text-sm flex items-center gap-1.5">
                    <Pencil className="h-3.5 w-3.5" />
                    管理員備註
                  </h4>
                  {!editingNote && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 px-2 text-xs"
                      disabled={!!detail.completedAt}
                      onClick={() => { setNoteValue(detail.adminNote ?? ""); setEditingNote(true); }}
                    >
                      <Pencil className="h-3 w-3 mr-1" />
                      編輯
                    </Button>
                  )}
                </div>
                {editingNote ? (
                  <div className="space-y-2">
                    <Textarea
                      value={noteValue}
                      onChange={(e) => setNoteValue(e.target.value)}
                      placeholder="輸入管理員備註..."
                      rows={3}
                      className="text-sm"
                      autoFocus
                    />
                    <div className="sticky bottom-0 z-10 flex gap-2 justify-end rounded-lg border bg-background p-3">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 px-2 text-xs"
                        onClick={() => setEditingNote(false)}
                        disabled={saveNoteMutation.isPending}
                      >
                        <X className="h-3 w-3 mr-1" />
                        取消
                      </Button>
                      <Button
                        size="sm"
                        className="h-7 px-3 text-xs"
                        onClick={() => {
                          if (detail.completedAt || !Number.isSafeInteger(detail.revision) || detail.revision < 1) { toast.error("缺少實際版本或已完成，請重新載入。"); return; }
                          saveNoteMutation.mutate({ id: detail.id, expectedRevision: detail.revision, adminNote: noteValue });
                        }}
                        disabled={saveNoteMutation.isPending}
                      >
                        {saveNoteMutation.isPending ? <Loader2 className="h-3 w-3 animate-spin mr-1" /> : <Save className="h-3 w-3 mr-1" />}
                        儲存管理員備註
                      </Button>
                    </div>
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground min-h-[2rem]">
                    {detail.adminNote || <span className="italic">尚無備註</span>}
                  </p>
                )}
              </div>
                </> },
                { id: "fees", label: "費用", content: <>
                  <AdminActionBar><Button disabled={!!detail.completedAt || !!detailRead.failureKind || detailRead.pending || !!readPackingSnapshot(detail.breakdownJson)} onClick={() => beginEdit("price")}>調整費用</Button></AdminActionBar>
              {/* Cost Summary */}
              <div className="border rounded-lg p-3">
                <h4 className="font-semibold text-sm mb-2 flex items-center gap-1.5"><DollarSign className="h-3.5 w-3.5 text-primary" />費用摘要</h4>
                <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
                  {detail.totalWeight && <div><span className="text-muted-foreground">總重量：</span><span className="font-medium">{detail.totalWeight} kg</span></div>}
                  {detail.totalCbm && <div><span className="text-muted-foreground">總材積：</span><span className="font-medium">{detail.totalCbm} CBM</span></div>}
                  {detail.totalCost && <div><span className="text-muted-foreground">集運費用：</span><span className="font-bold text-primary">NT$ {formatMoney(detail.totalCost)}</span></div>}
                  {(detail as any).paymentSurcharge != null && Number((detail as any).paymentSurcharge) > 0 && (() => {
                    const pm = detail.paymentMethod ?? "";
                    const isNbp = ["NEWEBPAY_CREDIT", "NEWEBPAY_VACC", "NEWEBPAY_CVS"].includes(pm);
                    const isEcp = ["ECPAY_CREDIT", "ECPAY_ATM", "ECPAY_CVS"].includes(pm);
                    const surcharge = Number((detail as any).paymentSurcharge);
                    const baseCost = Number(detail.totalCost ?? 0);
                    return (
                      <>
                        <div><span className="text-muted-foreground">{isNbp ? "藍新" : isEcp ? "綠界" : "線上"}手續費：</span><span className="text-orange-600 font-medium">NT$ {formatMoney(surcharge)}</span></div>
                        <div><span className="text-muted-foreground">實付金額：</span><span className="font-bold text-orange-700">NT$ {formatMoney((baseCost + surcharge))}</span></div>
                      </>
                    );
                  })()}
                  {detail.trackingNumberTW && <div className="col-span-2"><span className="text-muted-foreground">台灣物流編號：</span><span className="font-mono">{detail.trackingNumberTW}</span></div>}
                  {detail.feeAdjustNote && (
                    <div className="col-span-2 mt-1 bg-amber-50 border border-amber-200 rounded p-2">
                      <span className="text-amber-700 text-xs font-medium">⚠ 價格調整備註：</span>
                      <span className="text-amber-800 text-xs ml-1">{detail.feeAdjustNote}</span>
                    </div>
                  )}
                </div>
              </div>
                      {/* Cost Breakdown */}
              {detail.breakdownJson && (
                <div className="border rounded-lg p-3">
                  <h4 className="font-medium text-sm mb-2 flex items-center gap-1.5">
                    <Calculator className="h-4 w-4 text-primary" />
                    費用明細
                  </h4>
                  <div className="space-y-1.5 text-xs">
                    {(() => {
                      const bd = detail.breakdownJson;
                      const rows: { label: string; value: string; highlight?: boolean }[] = [];
                      if (bd?.baseFreight != null) rows.push({ label: "基本運費", value: `NT$ ${formatMoney(bd.baseFreight)}` });
                      if (bd?.deliveryFee != null && bd.deliveryFee > 0) rows.push({ label: "配送費用", value: `NT$ ${formatMoney(bd.deliveryFee)}` });
                      if (bd?.additionalServicesFee != null && bd.additionalServicesFee > 0) rows.push({ label: "加值服務費", value: `NT$ ${formatMoney(bd.additionalServicesFee)}` });
                      if (bd?.totalCost != null) rows.push({ label: "小計", value: `NT$ ${formatMoney(bd.totalCost)}`, highlight: true });
                      if (bd?.pointsDiscount != null && bd.pointsDiscount > 0) rows.push({ label: "積分折抵", value: `-NT$ ${formatMoney(bd.pointsDiscount)}` });
                      if (bd?.finalPayable != null) rows.push({ label: "實付金額", value: `NT$ ${formatMoney(bd.finalPayable)}`, highlight: true });
                      if (rows.length === 0 && detail.totalCost) rows.push({ label: "總費用", value: `NT$ ${formatMoney(detail.totalCost)}`, highlight: true });
                      return rows.map((r, i) => (
                        <div key={i} className={`flex justify-between ${r.highlight ? "font-semibold border-t pt-1 mt-1" : ""}`}>
                          <span className="text-muted-foreground">{r.label}</span>
                          <span className={r.highlight ? "text-primary" : ""}>{r.value}</span>
                        </div>
                      ));
                    })()}
                    {detail.breakdownJson?.packages?.map((bp: any, i: number) => (
                      <div key={i} className="mt-2 pt-2 border-t space-y-0.5">
                        <div className="font-medium text-foreground">{bp.productName || `包裹 ${i + 1}`}</div>
                        {bp.calcMethod && <div className="flex justify-between"><span className="text-muted-foreground">計費方式</span><span>{bp.calcMethod === "volumetric" ? "材積重" : bp.calcMethod === "actual" ? "實重" : bp.calcMethod}</span></div>}
                        {bp.billingWeight != null && <div className="flex justify-between"><span className="text-muted-foreground">計費重量</span><span>{bp.billingWeight} kg</span></div>}
                        {bp.unitRate != null && <div className="flex justify-between"><span className="text-muted-foreground">單價</span><span>NT$ {formatMoney(bp.unitRate)}/kg</span></div>}
                        {bp.subtotal != null && <div className="flex justify-between font-medium"><span>小計</span><span>NT$ {formatMoney(bp.subtotal)}</span></div>}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <AdditionalServices rows={detail.additionalServiceDisplay} raw={detail.additionalServices} />

                </> },
                { id: "packages", label: "包裹與分箱", content: <>
              {/* Packages Detail */}
              {detail.packages?.length > 0 && (
                <div className="border rounded-lg p-3">
                  <h4 className="font-medium text-sm mb-3 flex items-center gap-1.5">
                    <Boxes className="h-4 w-4 text-primary" />
                    包裹明細 ({detail.packages.length} 件)
                  </h4>
                  <div className="space-y-3">
                    {detail.packages.map((pkg: any, pkgIdx: number) => {
                      // Find matching breakdown entries for this package
                      const bdPkgs = (detail.breakdownJson?.packages || []).filter(
                        (bp: any) => bp.trackingNumber === pkg.trackingNumber
                      );
                      return (
                      <div key={pkg.id} className="border rounded-lg p-3 bg-muted/30">
                        {/* Package Header */}
                        <div className="flex items-start justify-between gap-2 mb-2">
                          <div className="flex-1 min-w-0">
                            <p className="font-medium text-sm">{pkg.productName || "未命名"}</p>
                            <div className="flex items-center gap-2 mt-0.5">
                              <p className="text-xs text-muted-foreground font-mono">{pkg.trackingNumber}</p>
                              {pkg.productUrl && (
                                <div className="flex flex-col gap-0.5">
                                  <a href={ensureHttps(pkg.productUrl)} target="_blank" rel="noopener noreferrer"
                                    className="text-xs text-blue-600 hover:underline">商品連結 ↗</a>
                                  <span className="text-xs text-muted-foreground font-mono break-all select-all" title={pkg.productUrl}>
                                    {pkg.productUrl.length > 80 ? pkg.productUrl.substring(0, 80) + '…' : pkg.productUrl}
                                  </span>
                                </div>
                              )}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {pkg.status && (
                              <span className="text-xs px-1.5 py-0.5 rounded bg-green-100 text-green-700">
                                {pkg.status === "SHIPPED" ? "已集運" : pkg.status === "IN_WAREHOUSE" ? "在庫" : pkg.status === "PENDING" ? "待入庫" : pkg.status}
                              </span>
                            )}
                            <span className="text-xs px-1.5 py-0.5 rounded bg-blue-100 text-blue-700">第 {pkgIdx + 1} 件</span>
                          </div>
                        </div>
                        {/* Package Fields Grid */}
                        <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs mb-2">
                          {pkg.quantity > 1 && <div><span className="text-muted-foreground">數量：</span><span className="font-medium">{pkg.quantity} 件</span></div>}
                          {pkg.spec && <div className="col-span-2"><span className="text-muted-foreground">規格：</span>{pkg.spec}</div>}
                          {pkg.modelNumber && <div className="col-span-2"><span className="text-muted-foreground">型號：</span>{pkg.modelNumber}</div>}
                          {pkg.note && <div className="col-span-2"><span className="text-muted-foreground">備註：</span>{pkg.note}</div>}
                          {pkg.warehouseRemark && <div className="col-span-2"><span className="text-muted-foreground">入庫備註：</span><span className="text-amber-700">{pkg.warehouseRemark}</span></div>}
                          {pkg.exceptionStatus && <div className="col-span-2"><span className="text-muted-foreground">異常：</span><span className="text-red-600">{pkg.exceptionStatus} - {pkg.exceptionNote}</span></div>}
                          {pkg.totalCalculatedFee != null && bdPkgs.length === 0 && (
                            <div><span className="text-muted-foreground">計費：</span><span className="font-medium text-primary">NT$ {formatMoney(pkg.totalCalculatedFee)}</span></div>
                          )}
                        </div>
                        {/* Breakdown per box from breakdownJson */}
                        {bdPkgs.length > 0 && (
                          <div className="mt-2 pt-2 border-t">
                            <p className="text-xs font-medium text-muted-foreground mb-1.5">計費明細</p>
                            <div className="space-y-1.5">
                              {bdPkgs.map((bp: any, bpIdx: number) => (
                                <div key={bpIdx} className="bg-white border rounded p-2 text-xs">
                                  <div className="flex items-center justify-between mb-1">
                                    <div className="flex items-center gap-1.5">
                                      {(bp.shipmentBoxNo || bp.boxIndex) && <span className="font-medium">{bp.shipmentBoxNo || `第 ${bp.boxIndex} 箱`}</span>}
                                      {bp.type && (
                                        <span className="px-1.5 py-0.5 rounded bg-purple-50 text-purple-700 font-medium">{bp.type}</span>
                                      )}
                                    </div>
                                    {bp.rawFee != null && (
                                      <span className="font-bold text-primary">NT$ {formatMoney(bp.rawFee)}</span>
                                    )}
                                  </div>
                                  <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-muted-foreground">
                                    {bp.dims && <div><span>尺寸：</span><span className="text-foreground">{bp.dims}</span></div>}
                                    {bp.weight && <div><span>重量：</span><span className="text-foreground">{bp.weight}</span></div>}
                                    {bp.cai != null && <div><span>材積（才）：</span><span className="text-foreground">{bp.cai} 才</span></div>}
                                    {bp.calcMethod && (
                                      <div><span>計費：</span>
                                        <span className={`font-medium ${bp.calcMethod.includes("材積") ? "text-blue-600" : "text-orange-600"}`}>
                                          {bp.calcMethod}
                                        </span>
                                      </div>
                                    )}
                                    {bp.categoryWeightRate != null && <div><span>重量費率：</span><span className="text-foreground">NT$ {formatMoney(bp.categoryWeightRate)}/kg</span></div>}
                                    {bp.categoryVolumeRate != null && <div><span>材積費率：</span><span className="text-foreground">NT$ {formatMoney(bp.categoryVolumeRate)}/才</span></div>}
                                    {bp.appliedRate != null && <div><span>適用費率：</span><span className="font-medium text-foreground">NT$ {formatMoney(bp.appliedRate)}</span></div>}
                                    {bp.notes && <div className="col-span-2"><span className="text-red-600">注意：{bp.notes}</span></div>}
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                        {/* Arrived Boxes */}
                        {pkg.arrivedBoxesJson?.length > 0 && (
                          <div className="mt-2">
                            <p className="text-xs font-medium text-muted-foreground mb-1.5 flex items-center gap-1">
                              <Boxes className="h-3 w-3" />分箱入庫明細（{pkg.arrivedBoxesJson.length} 箱）
                            </p>
                            <div className="space-y-1.5">
                              {pkg.arrivedBoxesJson.map((box: any, idx: number) => {
                                const shipmentBoxNo = detail.shipmentBoxes?.find((shipmentBox: any) => shipmentBox.packageId === pkg.id && shipmentBox.sourceBoxNumber === Number(box.boxNumber ?? box.boxNo ?? idx + 1))?.shipmentBoxNo;
                                return <div key={idx} className="bg-white border rounded p-2 text-xs">
                                  <div className="flex items-center justify-between mb-1">
                                    <span className="font-medium">{shipmentBoxNo || `箱 ${box.boxNumber || idx + 1}`}</span>
                                    {box.weight && (
                                      <span className="flex items-center gap-0.5 text-muted-foreground">
                                        <Weight className="h-3 w-3" />{box.weight} kg
                                      </span>
                                    )}
                                  </div>
                                  <div className="flex flex-wrap gap-3 text-muted-foreground">
                                    {(box.length || box.width || box.height) && (
                                      <span className="flex items-center gap-0.5">
                                        <Ruler className="h-3 w-3" />{box.length} × {box.width} × {box.height} cm
                                      </span>
                                    )}
                                    {box.volumetricWeight && (
                                      <span>材積重：{box.volumetricWeight} kg</span>
                                    )}
                                    {box.billingWeight && (
                                      <span className="font-medium text-foreground">計費：{box.billingWeight} kg</span>
                                    )}
                                    {box.calcMethod && (
                                      <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700">
                                        {box.calcMethod === "volumetric" ? "材積重計費" : box.calcMethod === "actual" ? "實重計費" : box.calcMethod}
                                      </span>
                                    )}
                                  </div>
                                  {box.fee != null && (
                                    <div className="mt-1 text-right font-medium text-primary">NT$ {formatMoney(box.fee)}</div>
                                  )}
                                </div>;
                              })}
                            </div>
                          </div>
                        )}
                        {/* Product URL */}
                        {pkg.productUrl && (
                          <div className="mt-1 space-y-0.5">
                            <a href={ensureHttps(pkg.productUrl)} target="_blank" rel="noopener noreferrer" className="text-xs text-blue-600 hover:underline">
                              🔗 商品連結 ↗
                            </a>
                            <p className="text-xs text-muted-foreground font-mono break-all select-all" title={pkg.productUrl}>
                              {pkg.productUrl.length > 100 ? pkg.productUrl.substring(0, 100) + '…' : pkg.productUrl}
                            </p>
                          </div>
                        )}
                      </div>
                    );
                    })}
                  </div>
                </div>
              )}
                </> },
                { id: "photos", label: "照片", content: <>
                  {detail.packages?.map((pkg: any) => <div key={pkg.id} className="rounded-lg border p-3"><h4>{pkg.productName ?? "包裹"} · {pkg.trackingNumber}</h4>
                        {/* Warehouse Images */}
                        {pkg.warehouseImages?.length > 0 && (
                          <div className="mt-2">
                            <p className="text-xs font-medium text-muted-foreground mb-1.5 flex items-center gap-1">
                              <Camera className="h-3 w-3" />入庫照片（{pkg.warehouseImages.length} 張）
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                              {pkg.warehouseImages.map((url: string, imgIdx: number) => (
                                <img
                                  key={imgIdx}
                                  src={url}
                                  alt={`入庫照片 ${imgIdx + 1}`}
                                  className="h-16 w-16 object-cover rounded border cursor-pointer hover:opacity-80 transition-opacity"
                                  onClick={() => setProofImageUrl(url)}
                                />
                              ))}
                            </div>
                          </div>
                        )}
                        {/* Product Images */}
                        {pkg.productImages?.length > 0 && (
                          <div className="mt-2">
                            <p className="text-xs font-medium text-muted-foreground mb-1.5 flex items-center gap-1">
                              <ImageIcon className="h-3 w-3" />商品圖片（{pkg.productImages.length} 張）
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                              {pkg.productImages.map((url: string, imgIdx: number) => (
                                <img
                                  key={imgIdx}
                                  src={url}
                                  alt={`商品圖片 ${imgIdx + 1}`}
                                  className="h-16 w-16 object-cover rounded border cursor-pointer hover:opacity-80 transition-opacity"
                                  onClick={() => setProofImageUrl(url)}
                                />
                              ))}
                            </div>
                          </div>
                        )}
                  </div>)}
                </> },
                { id: "history", label: "處理紀錄", content: <>
                  <h4 className="font-semibold">物流處理紀錄</h4>
                  {detail.statusEvents?.length ? detail.statusEvents.map((event: any) => <article className="rounded-lg border p-3" key={event.id}><p>{STATUS_MAP[event.previousStatus]?.label ?? event.previousStatus ?? "未提供"} → {STATUS_MAP[event.status]?.label ?? event.status ?? "未提供"}</p><p>{formatDate(event.createdAt)} · {event.actorUserId ?? "未提供"}</p>{event.reason && <p className="whitespace-pre-wrap">原因：{event.reason}</p>}</article>) : <p>目前沒有物流處理紀錄。</p>}
                  <h4 className="font-semibold">付款憑證歷史</h4>
                  {detail.proofReview?.history?.map((event: any) => <article className="rounded-lg border p-3" key={event.id}><p>{({ SUBMITTED: "憑證送審", LEGACY_CAPTURE: "原憑證紀錄", REVIEW_STARTED: "開始核對", APPROVED: "核准", REJECTED: "退回" } as Record<string, string>)[event.eventType] ?? event.eventType} · {formatDate(event.createdAt)}</p>{event.customerReason && <p>{event.customerReason}</p>}</article>)}
                </> },
              ]} />
              <AdminActionBar><Button variant="outline" onClick={() => setPrintId(detail.id)}>列印集運單／報關明細</Button><Button variant="outline" disabled={detailRead.pending} onClick={() => { void detailRead.reload(); }}>更新原單資料（只讀）</Button></AdminActionBar>
            </div>
          ) : null}
        </AdminRecordShell>
        </ShipmentWorkspaceSafety>
      </div>}

      {/* Payment Proof Lightbox */}
      <Dialog open={!!proofImageUrl} onOpenChange={(o) => !o && setProofImageUrl(null)}>
        <DialogContent className="max-w-3xl">
          <DialogHeader><DialogTitle>付款憑證</DialogTitle></DialogHeader>
          {proofImageUrl && (
            <div className="flex justify-center">
              <img
                src={proofImageUrl}
                alt="付款憑證"
                className="max-w-full max-h-[70vh] object-contain rounded-lg"
              />
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Print / Customs Dialog */}
      <PrintCustomsDialog
        open={printId !== null}
        onOpenChange={(o) => !o && setPrintId(null)}
        detail={printDetail}
        loading={printLoading}
      />

      {/* Batch Print Customs Dialog */}
      <BatchPrintCustomsDialog
        open={showBatchPrint}
        onOpenChange={(o) => { if (!o) { setShowBatchPrint(false); } }}
        details={batchPrintData ?? []}
        loading={batchPrintLoading}
      />

      <ShipmentReasonDialog action={reasonAction} onClose={() => setReasonAction(null)} onConfirmed={(action, result) => {
        if (!waCurrent()) return;
        if (action.kind === "reject") toast.success("集運單已退回，請查看實際紀錄");
        else {
          const cancelled = result as ShipmentCancelResult;
          if (cancelled.cancelled.length > 0) toast.success(`已取消並釋放包裹 ${cancelled.cancelled.length} 筆`);
          if (cancelled.skipped.length > 0) toast.error(`略過 ${cancelled.skipped.length} 筆：${cancelled.skipped.slice(0, 2).map(row => row.reason).join("；")}`);
          if (action.batch) { setSelectedIds([]); setSelectMode(false); }
          utils.admin.badgeCounts.invalidate();
        }
        void refreshShipmentReads();
      }} />
    </div>
  );
}

// ─── Print / Customs Declaration Dialog ───
function PrintCustomsDialog({ open, onOpenChange, detail, loading }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  detail: any;
  loading: boolean;
}) {
  const printRef = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<"shipment" | "customs">("shipment");
  const handlePrint = useReactToPrint({
    contentRef: printRef,
    documentTitle: `${mode === "shipment" ? "集運單" : "報關明細"} - ${detail?.shipmentNo ?? ""}`,
    pageStyle: `
      @page { size: A4; margin: 15mm; }
      @media print {
        body { font-family: "Noto Sans TC", "Microsoft JhengHei", sans-serif; color: #111; font-size: 12px; }
        table { width: 100%; border-collapse: collapse; margin: 8px 0; }
        th, td { border: 1px solid #333; padding: 5px 8px; text-align: left; font-size: 11px; }
        tr { break-inside: avoid; page-break-inside: avoid; }
        th { background: #f0f0f0 !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; font-weight: 600; }
        h1 { font-size: 18px; text-align: center; margin-bottom: 4px; }
        h2 { font-size: 14px; margin: 12px 0 6px; border-bottom: 1px solid #ccc; padding-bottom: 3px; }
        .header-info { display: flex; justify-content: space-between; font-size: 11px; color: #555; margin-bottom: 12px; }
        .stamp-area { margin-top: 30px; display: flex; justify-content: space-around; }
        .stamp-box { text-align: center; width: 120px; }
        .stamp-box .line { border-top: 1px solid #333; margin-top: 50px; padding-top: 4px; font-size: 11px; }
        img { max-width: 60px; max-height: 60px; object-fit: contain; }
      }
    `,
  });

  const pkgs = (detail)?.packages ?? [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {mode === "shipment" ? <Printer className="h-5 w-5" /> : <FileSpreadsheet className="h-5 w-5" />}
            {mode === "shipment" ? "集運單列印" : "報關明細"}
          </DialogTitle>
        </DialogHeader>

        {/* Mode Toggle */}
        <div className="flex gap-2 mb-2">
          <Button variant={mode === "shipment" ? "default" : "outline"} size="sm" onClick={() => setMode("shipment")} className="gap-1">
            <Printer className="h-3.5 w-3.5" /> 集運單
          </Button>
          <Button variant={mode === "customs" ? "default" : "outline"} size="sm" onClick={() => setMode("customs")} className="gap-1">
            <FileSpreadsheet className="h-3.5 w-3.5" /> 報關明細
          </Button>
        </div>

        {loading ? (
          <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin" /></div>
        ) : detail ? (
          <>
            {/* Printable Content */}
            <div ref={printRef} className="border rounded-lg p-4 bg-white text-black text-sm">
              {mode === "shipment" ? (
                <ShipmentPrintContent detail={detail} pkgs={pkgs} />
              ) : (
                <CustomsPrintContent detail={detail} pkgs={pkgs} />
              )}
            </div>

            <DialogFooter className="gap-2">
              <DialogClose asChild><Button variant="outline">關閉</Button></DialogClose>
              <Button onClick={handlePrint} className="gap-1">
                <Printer className="h-4 w-4" /> 列印
              </Button>
            </DialogFooter>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function ShipmentPrintContent({ detail, pkgs }: { detail: any; pkgs: any[] }) {
  const bd = detail.breakdownJson;
  const shipmentBoxNoFor = (packageId: number, sourceBoxNumber: number) => detail.shipmentBoxes?.find((box: any) => box.packageId === packageId && box.sourceBoxNumber === sourceBoxNumber)?.shipmentBoxNo;
  const bdPkgMap: Record<string, any[]> = {};
  if (bd?.packages) {
    for (const bp of bd.packages) {
      if (!bdPkgMap[bp.trackingNumber]) bdPkgMap[bp.trackingNumber] = [];
      bdPkgMap[bp.trackingNumber].push(bp);
    }
  }
  const S = (v: string | number | undefined | null) => v != null ? String(v) : "-";
  const cell = (content: React.ReactNode, opts?: { bold?: boolean; center?: boolean; bg?: boolean; colSpan?: number; w?: string; right?: boolean }) => (
    <td style={{ border: "1px solid #ccc", padding: "5px 8px", background: opts?.bg ? "#f5f5f5" : undefined, fontWeight: '400', textAlign: opts?.center ? "center" : opts?.right ? "right" : "left", width: opts?.w, fontSize: "12px" }} colSpan={opts?.colSpan}>{content}</td>
  );
  const hcell = (content: React.ReactNode, opts?: { w?: string; center?: boolean }) => (
    <th style={{ border: "1px solid #ccc", padding: "5px 8px", background: "#333", color: "#fff", fontWeight: '400', textAlign: opts?.center ? "center" : "left", width: opts?.w, fontSize: "11px" }}>{content}</th>
  );

  // Build per-package display rows using arrivedBoxesJson as primary source
  const buildPkgRows = (pkg: any, idx: number) => {
    const bps = bdPkgMap[pkg.trackingNumber] || [];
    const boxes: any[] = pkg.arrivedBoxesJson || [];

    // If breakdownJson has detailed box data, use it
    if (bps.length > 0) {
      if (bps.length > 1) {
        return bps.map((bp: any, bpIdx: number) => (
          <tr key={`${pkg.id}-bp-${bpIdx}`} style={{ background: bpIdx % 2 === 1 ? "#fafafa" : undefined }}>
            {bpIdx === 0 ? <td rowSpan={bps.length} style={{ border: "1px solid #ccc", padding: "5px 8px", textAlign: "center", fontSize: "12px", verticalAlign: "middle" }}>{idx + 1}</td> : null}
            {bpIdx === 0 ? <td rowSpan={bps.length} style={{ border: "1px solid #ccc", padding: "5px 8px", fontFamily: "monospace", fontSize: "11px", verticalAlign: "middle" }}>{pkg.trackingNumber || "-"}</td> : null}
            {bpIdx === 0 ? <td rowSpan={bps.length} style={{ border: "1px solid #ccc", padding: "5px 8px", fontSize: "12px", verticalAlign: "middle" }}>{pkg.productName || "未命名"}</td> : null}
            {bpIdx === 0 ? <td rowSpan={bps.length} style={{ border: "1px solid #ccc", padding: "5px 8px", textAlign: "center", fontSize: "12px", verticalAlign: "middle" }}>{pkg.quantity ?? 1}</td> : null}
            <td style={{ border: "1px solid #ccc", padding: "5px 8px", fontSize: "11px", textAlign: "center" }}>{bp.shipmentBoxNo || shipmentBoxNoFor(pkg.id, Number(bp.sourceBoxNumber ?? bp.boxIndex ?? bpIdx + 1)) || `箱${bp.boxIndex || bpIdx + 1}`}</td>
            <td style={{ border: "1px solid #ccc", padding: "5px 8px", fontSize: "11px" }}>{bp.dims || "-"}</td>
            <td style={{ border: "1px solid #ccc", padding: "5px 8px", textAlign: "center", fontSize: "11px" }}>{bp.weight || "-"}</td>
            <td style={{ border: "1px solid #ccc", padding: "5px 8px", fontSize: "11px" }}>{bp.calcMethod || "-"}</td>
            <td style={{ border: "1px solid #ccc", padding: "5px 8px", textAlign: "right", fontSize: "11px", fontWeight: '400' }}>{bp.rawFee != null ? `NT$ ${formatMoney(bp.rawFee)}` : "-"}</td>
          </tr>
        ));
      }
      const bp = bps[0];
      return [(
        <tr key={pkg.id} style={{ background: idx % 2 === 1 ? "#fafafa" : undefined }}>
          <td style={{ border: "1px solid #ccc", padding: "5px 8px", textAlign: "center", fontSize: "12px" }}>{idx + 1}</td>
          <td style={{ border: "1px solid #ccc", padding: "5px 8px", fontFamily: "monospace", fontSize: "11px" }}>{pkg.trackingNumber || "-"}</td>
          <td style={{ border: "1px solid #ccc", padding: "5px 8px", fontSize: "12px" }}>{pkg.productName || "未命名"}</td>
          <td style={{ border: "1px solid #ccc", padding: "5px 8px", textAlign: "center", fontSize: "12px" }}>{pkg.quantity ?? 1}</td>
          <td style={{ border: "1px solid #ccc", padding: "5px 8px", fontSize: "11px", textAlign: "center" }}>{bp?.shipmentBoxNo || shipmentBoxNoFor(pkg.id, Number(bp?.sourceBoxNumber ?? bp?.boxIndex ?? 1)) || "-"}</td>
          <td style={{ border: "1px solid #ccc", padding: "5px 8px", fontSize: "11px" }}>{bp?.dims || (boxes[0] ? `${boxes[0].length ?? "-"}×${boxes[0].width ?? "-"}×${boxes[0].height ?? "-"} cm` : "-")}</td>
          <td style={{ border: "1px solid #ccc", padding: "5px 8px", textAlign: "center", fontSize: "11px" }}>{bp?.weight || (boxes[0]?.weight ? `${boxes[0].weight} kg` : "-")}</td>
          <td style={{ border: "1px solid #ccc", padding: "5px 8px", fontSize: "11px" }}>{bp?.calcMethod || "-"}</td>
          <td style={{ border: "1px solid #ccc", padding: "5px 8px", textAlign: "right", fontSize: "11px", fontWeight: '400' }}>{bp?.rawFee != null ? `NT$ ${formatMoney(bp.rawFee)}` : (pkg.totalCalculatedFee != null ? `NT$ ${formatMoney(pkg.totalCalculatedFee)}` : "-")}</td>
        </tr>
      )];
    }

    // Fallback: use arrivedBoxesJson directly (no breakdownJson)
    if (boxes.length > 1) {
      return boxes.map((box: any, boxIdx: number) => (
        <tr key={`${pkg.id}-box-${boxIdx}`} style={{ background: boxIdx % 2 === 1 ? "#fafafa" : undefined }}>
          {boxIdx === 0 ? <td rowSpan={boxes.length} style={{ border: "1px solid #ccc", padding: "5px 8px", textAlign: "center", fontSize: "12px", verticalAlign: "middle" }}>{idx + 1}</td> : null}
          {boxIdx === 0 ? <td rowSpan={boxes.length} style={{ border: "1px solid #ccc", padding: "5px 8px", fontFamily: "monospace", fontSize: "11px", verticalAlign: "middle" }}>{pkg.trackingNumber || "-"}</td> : null}
          {boxIdx === 0 ? <td rowSpan={boxes.length} style={{ border: "1px solid #ccc", padding: "5px 8px", fontSize: "12px", verticalAlign: "middle" }}>{pkg.productName || "未命名"}</td> : null}
          {boxIdx === 0 ? <td rowSpan={boxes.length} style={{ border: "1px solid #ccc", padding: "5px 8px", textAlign: "center", fontSize: "12px", verticalAlign: "middle" }}>{pkg.quantity ?? 1}</td> : null}
          <td style={{ border: "1px solid #ccc", padding: "5px 8px", fontSize: "11px", textAlign: "center" }}>{shipmentBoxNoFor(pkg.id, Number(box.boxNumber ?? box.boxNo ?? boxIdx + 1)) || `箱${boxIdx + 1}`}</td>
          <td style={{ border: "1px solid #ccc", padding: "5px 8px", fontSize: "11px" }}>{box.length && box.width && box.height ? `${box.length}×${box.width}×${box.height} cm` : "-"}</td>
          <td style={{ border: "1px solid #ccc", padding: "5px 8px", textAlign: "center", fontSize: "11px" }}>{box.weight ? `${box.weight} kg` : "-"}</td>
          <td style={{ border: "1px solid #ccc", padding: "5px 8px", fontSize: "11px" }}>-</td>
          <td style={{ border: "1px solid #ccc", padding: "5px 8px", textAlign: "right", fontSize: "11px", fontWeight: '400' }}>{pkg.totalCalculatedFee != null && boxIdx === 0 ? `NT$ ${formatMoney(pkg.totalCalculatedFee)}` : "-"}</td>
        </tr>
      ));
    }

    const box = boxes[0];
    return [(
      <tr key={pkg.id} style={{ background: idx % 2 === 1 ? "#fafafa" : undefined }}>
        <td style={{ border: "1px solid #ccc", padding: "5px 8px", textAlign: "center", fontSize: "12px" }}>{idx + 1}</td>
        <td style={{ border: "1px solid #ccc", padding: "5px 8px", fontFamily: "monospace", fontSize: "11px" }}>{pkg.trackingNumber || "-"}</td>
        <td style={{ border: "1px solid #ccc", padding: "5px 8px", fontSize: "12px" }}>{pkg.productName || "未命名"}</td>
        <td style={{ border: "1px solid #ccc", padding: "5px 8px", textAlign: "center", fontSize: "12px" }}>{pkg.quantity ?? 1}</td>
        <td style={{ border: "1px solid #ccc", padding: "5px 8px", fontSize: "11px", textAlign: "center" }}>-</td>
        <td style={{ border: "1px solid #ccc", padding: "5px 8px", fontSize: "11px" }}>{box ? (box.length && box.width && box.height ? `${box.length}×${box.width}×${box.height} cm` : "-") : "-"}</td>
        <td style={{ border: "1px solid #ccc", padding: "5px 8px", textAlign: "center", fontSize: "11px" }}>{box?.weight ? `${box.weight} kg` : "-"}</td>
        <td style={{ border: "1px solid #ccc", padding: "5px 8px", fontSize: "11px" }}>-</td>
        <td style={{ border: "1px solid #ccc", padding: "5px 8px", textAlign: "right", fontSize: "11px", fontWeight: '400' }}>{pkg.totalCalculatedFee != null ? `NT$ ${formatMoney(pkg.totalCalculatedFee)}` : "-"}</td>
      </tr>
    )];
  };

  const STATUS_LABEL: Record<string, string> = {
    PENDING: "已審核", PROCESSING: "已裝櫃", SHIPPED: "派送中",
    DELIVERED: "已送達", CANCELLED: "已取消", RETURNED: "已退回",
    PENDING_PAYMENT: "待付款", AWAITING_REVIEW: "審核中",
  };

  // Compute totals from packages if breakdownJson missing
  const totalWeight = detail.totalWeight || pkgs.reduce((sum: number, p: any) => {
    const boxes: any[] = p.arrivedBoxesJson || [];
    return sum + boxes.reduce((s: number, b: any) => s + (b.weight || 0), 0);
  }, 0);
  const totalCbm = detail.totalCbm || 0;

  return (
    <div style={{ fontFamily: "'Noto Sans TC', 'Microsoft JhengHei', sans-serif", color: "#111", fontSize: "13px" }}>
      {/* Header */}
      <div style={{ textAlign: "center", borderBottom: "3px solid #333", paddingBottom: "10px", marginBottom: "14px" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: "10px", marginBottom: "6px" }}>
          <img src="https://d2xsxph8kpxj0f.cloudfront.net/310519663310428667/guJA2aMrDmZE25QiduQWua/piggy-logo_b4776173.png" alt="小跑豬" style={{ height: "40px", width: "auto", objectFit: "contain" }} />
          <div>
            <h1 style={{ fontSize: "22px", margin: "0", letterSpacing: "2px", fontWeight: '400' }}><UiText id="copy.9fc6a67401bc304dc4d9" fallback={"小跑豬家具專線 — 集運單"} /></h1>
            <div style={{ fontSize: "11px", color: "#666", marginTop: "2px" }}>PIGGY EXPRESS LOGISTICS — SHIPMENT ORDER</div>
          </div>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: "4px", fontSize: "11px", color: "#444", marginTop: "6px", background: "#f5f5f5", padding: "6px 10px", borderRadius: "4px" }}>
          <span>集運單號：<strong style={{ color: "#111" }}>{detail.shipmentNo || "-"}</strong></span>
          <span>狀態：<strong style={{ color: "#111" }}>{shipmentPrimaryStatus(detail, STATUS_LABEL[detail.status] || detail.status)}</strong></span>
          <span>建立日期：<strong style={{ color: "#111" }}>{formatDateShort(detail.createdAt)}</strong></span>
          <span>裝櫃日期：<strong style={{ color: "#111" }}>{detail.loadingDate ? formatDateShort(detail.loadingDate) : "-"}</strong></span>
        </div>
      </div>

      {/* Recipient Info */}
      <h2 style={{ fontSize: "12px", margin: "10px 0 5px", background: "#333", color: "#fff", padding: "3px 8px", letterSpacing: "1px" }}>▌ 收件人資訊</h2>
      <table style={{ width: "100%", borderCollapse: "collapse", margin: "0 0 10px" }}>
        <tbody>
          <tr>
            {cell("收件人", { bg: true, bold: true, w: "90px" })}{cell(detail.recipientName || "-")}
            {cell("聯絡電話", { bg: true, bold: true, w: "80px" })}{cell(detail.phone || "-")}
          </tr>
          <tr>
            {cell("身分證號", { bg: true, bold: true })}{cell(S(detail.idNumber))}
            {cell("統一編號", { bg: true, bold: true })}{cell(S(detail.taxId))}
          </tr>
          <tr>
            {cell("配送方式", { bg: true, bold: true })}{cell(detail.carrierType || "專車派送")}
            {cell("台灣物流編號", { bg: true, bold: true })}{cell(S(detail.trackingNumberTW))}
          </tr>
          {detail.deliveryLocationName && (
            <tr>
              {cell("配送地點", { bg: true, bold: true })}{cell(detail.deliveryLocationName, { colSpan: 3 })}
            </tr>
          )}
          <tr>{cell("收件地址", { bg: true, bold: true })}{cell(detail.shippingAddress || "-", { colSpan: 3 })}</tr>
          {detail.invoiceTitle && <tr>{cell("發票抬頭", { bg: true, bold: true })}{cell(detail.invoiceTitle, { colSpan: 3 })}</tr>}
          {detail.note && <tr>{cell("客戶備註", { bg: true, bold: true })}{cell(detail.note, { colSpan: 3 })}</tr>}
          {detail.adminNote && <tr>{cell("管理備註", { bg: true, bold: true })}{cell(detail.adminNote, { colSpan: 3 })}</tr>}
        </tbody>
      </table>

      {/* Packages Detail */}
      <h2 style={{ fontSize: "12px", margin: "10px 0 5px", background: "#333", color: "#fff", padding: "3px 8px", letterSpacing: "1px" }}>▌ 包裹明細（共 {pkgs.length > 0 ? pkgs.length : (detail.packageCount ?? 0)} 件）</h2>
      {pkgs.length === 0 ? (
        <div style={{ color: "#666", fontSize: "12px", padding: "10px", background: "#fafafa", border: "1px solid #eee", borderRadius: "4px", marginBottom: "10px" }}>
          <p style={{ margin: "0 0 4px", fontWeight: '400' }}>包裹資料尚未同步</p>
          <p style={{ margin: "0", color: "#888" }}>此集運單包含 {detail.packageCount ?? 0}<UiText id="copy.4e350f670c909261bb87" fallback={"件包裹，包裹詳細資料將在系統完成同步後顯示。如需查看包裹明細，請至集運單詳情頁確認。"} /></p>
        </div>
      ) : (
        <>
        {/* Package Photos */}
        {pkgs.some((p: any) => (p.warehouseImages?.length > 0) || (p.productImages?.length > 0)) && (
          <div style={{ marginBottom: "10px" }}>
            <div style={{ fontSize: "11px", color: "#555", marginBottom: "6px", fontWeight: '400' }}>包裹照片</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
              {pkgs.flatMap((pkg: any) => [
                ...(pkg.warehouseImages ?? []).slice(0, 2).map((url: string, i: number) => (
                  <div key={`wh-${pkg.id}-${i}`} style={{ textAlign: "center" }}>
                    <img src={url} alt="倉庫照" style={{ width: "80px", height: "80px", objectFit: "cover", border: "1px solid #ccc", borderRadius: "3px" }} />
                    <div style={{ fontSize: "9px", color: "#888", marginTop: "2px" }}>{pkg.trackingNumber?.slice(-6) || pkg.id}</div>
                  </div>
                )),
                ...(pkg.productImages ?? []).slice(0, 1).map((url: string, i: number) => (
                  <div key={`pi-${pkg.id}-${i}`} style={{ textAlign: "center" }}>
                    <img src={url} alt="商品照" style={{ width: "80px", height: "80px", objectFit: "cover", border: "1px solid #ccc", borderRadius: "3px" }} />
                    <div style={{ fontSize: "9px", color: "#888", marginTop: "2px" }}>{pkg.trackingNumber?.slice(-6) || pkg.id}</div>
                  </div>
                )),
              ])}
            </div>
          </div>
        )}
        <table style={{ width: "100%", borderCollapse: "collapse", margin: "0 0 10px" }}>
          <thead>
            <tr>
              {hcell("#", { w: "24px", center: true })}
              {hcell("物流編號", { w: "120px" })}
              {hcell("商品名稱")}
              {hcell("數量", { w: "36px", center: true })}
              {hcell("箱號", { w: "36px", center: true })}
              {hcell("尺寸 (cm)", { w: "110px" })}
              {hcell("重量", { w: "55px", center: true })}
              {hcell("計費方式", { w: "60px" })}
              {hcell("費用", { w: "70px", center: true })}
            </tr>
          </thead>
          <tbody>
            {pkgs.flatMap((pkg: any, idx: number) => buildPkgRows(pkg, idx))}
          </tbody>
        </table>
        </>
      )}

      {/* Summary Row */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: "6px", margin: "0 0 10px", fontSize: "12px" }}>
        <div style={{ border: "1px solid #ccc", padding: "6px 10px", background: "#f9f9f9", borderRadius: "3px" }}>
          <div style={{ color: "#888", fontSize: "10px" }}>包裹件數</div>
          <div style={{ fontWeight: '400', fontSize: "14px" }}>{pkgs.length} 件</div>
        </div>
        <div style={{ border: "1px solid #ccc", padding: "6px 10px", background: "#f9f9f9", borderRadius: "3px" }}>
          <div style={{ color: "#888", fontSize: "10px" }}>總重量</div>
          <div style={{ fontWeight: '400', fontSize: "14px" }}>{totalWeight ? `${Number(totalWeight).toFixed(2)} kg` : "-"}</div>
        </div>
        <div style={{ border: "1px solid #ccc", padding: "6px 10px", background: "#f9f9f9", borderRadius: "3px" }}>
          <div style={{ color: "#888", fontSize: "10px" }}>總材積</div>
          <div style={{ fontWeight: '400', fontSize: "14px" }}>{totalCbm ? `${Number(totalCbm).toFixed(4)} m³` : "-"}</div>
        </div>
        <div style={{ border: "1px solid #ccc", padding: "6px 10px", background: "#fff3cd", borderRadius: "3px" }}>
          <div style={{ color: "#888", fontSize: "10px" }}>實付金額</div>
          <div style={{ fontWeight: '400', fontSize: "14px", color: "#c00" }}>
            {bd?.finalPayable != null ? `NT$ ${formatMoney(bd.finalPayable)}` : (detail.totalCost ? `NT$ ${formatMoney(detail.totalCost)}` : "待報價")}
          </div>
        </div>
      </div>

      {/* Cost Breakdown (if available) */}
      {bd && (
        <>
          <h2 style={{ fontSize: "12px", margin: "10px 0 5px", background: "#333", color: "#fff", padding: "3px 8px", letterSpacing: "1px" }}>▌ 費用明細</h2>
          <table style={{ width: "50%", borderCollapse: "collapse", margin: "0 0 10px", marginLeft: "auto" }}>
            <tbody>
              {bd.baseFreight != null && <tr>{cell("基本運費", { bg: true, bold: true })}{cell(`NT$ ${formatMoney(bd.baseFreight)}`, { right: true })}</tr>}
              {bd.deliveryFee != null && bd.deliveryFee > 0 && <tr>{cell("配送費用", { bg: true, bold: true })}{cell(`NT$ ${formatMoney(bd.deliveryFee)}`, { right: true })}</tr>}
              {bd.additionalServicesFee != null && bd.additionalServicesFee > 0 && <tr>{cell("加值服務費", { bg: true, bold: true })}{cell(`NT$ ${formatMoney(bd.additionalServicesFee)}`, { right: true })}</tr>}
              {bd.totalCost != null && <tr style={{ borderTop: "2px solid #333" }}>{cell("小計", { bg: true, bold: true })}{cell(`NT$ ${formatMoney(bd.totalCost)}`, { right: true })}</tr>}
              {bd.pointsDiscount != null && Number(bd.pointsDiscount) > 0 && <tr>{cell("積分折抵", { bg: true, bold: true })}{cell(`-NT$ ${formatMoney(bd.pointsDiscount)}`, { right: true })}</tr>}
              {detail.feeAdjustNote && <tr>{cell("調整備註", { bg: true, bold: true })}{cell(detail.feeAdjustNote, { right: false })}</tr>}
              <tr style={{ background: "#fff3cd" }}>
                {cell("實付金額", { bold: true })}
                <td style={{ border: "1px solid #ccc", padding: "5px 8px", textAlign: "right", fontWeight: '400', fontSize: "14px", color: "#c00" }}>
                  {bd.finalPayable != null ? `NT$ ${formatMoney(bd.finalPayable)}` : (detail.totalCost ? `NT$ ${formatMoney(detail.totalCost)}` : "待報價")}
                </td>
              </tr>
            </tbody>
          </table>
        </>
      )}

      {/* Payment Info */}
      {detail.paymentMethod && (
        <div style={{ fontSize: "11px", color: "#555", marginBottom: "10px", padding: "5px 8px", background: "#f9f9f9", border: "1px solid #eee", borderRadius: "3px" }}>
          付款方式：{detail.paymentMethod === "TRANSFER" ? "銀行轉帳" : detail.paymentMethod === "WALLET" ? "錢包付款" : detail.paymentMethod === "ECPAY_CREDIT" ? "信用卡（綠界）" : detail.paymentMethod === "ECPAY_ATM" ? "ATM（綠界）" : detail.paymentMethod === "ECPAY_CVS" ? "超商代繳（綠界）" : detail.paymentMethod === "NEWEBPAY_CREDIT" ? "信用卡（藍新）" : detail.paymentMethod === "NEWEBPAY_VACC" ? "ATM（藍新）" : detail.paymentMethod === "NEWEBPAY_CVS" ? "超商代繳（藍新）" : detail.paymentMethod}
          {detail.invoiceNumber && <span style={{ marginLeft: "16px" }}>發票號：{detail.invoiceNumber}</span>}
        </div>
      )}

      {/* Signatures */}
      <div style={{ marginTop: "28px", display: "flex", justifyContent: "space-around", borderTop: "1px dashed #aaa", paddingTop: "14px" }}>
        {["倉庫確認", "客戶簽收", "業務確認"].map(label => (
          <div key={label} style={{ textAlign: "center", width: "120px" }}>
            <div style={{ height: "48px" }} />
            <div style={{ borderTop: "1px solid #333", paddingTop: "4px", fontSize: "11px" }}>{label}</div>
          </div>
        ))}
      </div>
      <div style={{ marginTop: "8px", fontSize: "10px", color: "#888", textAlign: "center" }}><UiText id="copy.0df30c0e12daf87694ad" fallback={"本單據由系統自動產生 · 列印日期："} />{new Date().toLocaleDateString("zh-TW")} · 如有疑問請聯繫客服</div>
    </div>
  );
}

function CustomsPrintContent({ detail, pkgs }: { detail: any; pkgs: any[] }) {
  const cell = (content: React.ReactNode, opts?: { bold?: boolean; bg?: boolean; colSpan?: number; w?: string; center?: boolean; right?: boolean }) => (
    <td style={{ border: "1px solid #ccc", padding: "5px 8px", background: opts?.bg ? "#f5f5f5" : undefined, fontWeight: '400', textAlign: opts?.center ? "center" : opts?.right ? "right" : "left", width: opts?.w, fontSize: "12px" }} colSpan={opts?.colSpan}>{content}</td>
  );
  const hcell = (content: React.ReactNode, opts?: { w?: string; center?: boolean }) => (
    <th style={{ border: "1px solid #ccc", padding: "5px 8px", background: "#444", color: "#fff", fontWeight: '400', textAlign: opts?.center ? "center" : "left", width: opts?.w, fontSize: "11px" }}>{content}</th>
  );

  // Compute total weight from arrivedBoxesJson if not set
  const totalWeight = detail.totalWeight || pkgs.reduce((sum: number, p: any) => {
    const boxes: any[] = p.arrivedBoxesJson || [];
    return sum + boxes.reduce((s: number, b: any) => s + (Number(b.weight) || 0), 0);
  }, 0);

  // Build per-package rows with box-level detail
  const buildCustomsRows = (pkg: any, idx: number) => {
    const boxes: any[] = pkg.arrivedBoxesJson || [];
    if (boxes.length > 1) {
      return boxes.map((box: any, boxIdx: number) => (
        <tr key={`${pkg.id}-box-${boxIdx}`} style={{ background: boxIdx % 2 === 1 ? "#fafafa" : undefined }}>
          {boxIdx === 0 ? <td rowSpan={boxes.length} style={{ border: "1px solid #ccc", padding: "5px 8px", textAlign: "center", fontSize: "12px", verticalAlign: "middle" }}>{idx + 1}</td> : null}
          {boxIdx === 0 ? <td rowSpan={boxes.length} style={{ border: "1px solid #ccc", padding: "5px 8px", fontFamily: "monospace", fontSize: "11px", verticalAlign: "middle" }}>{pkg.trackingNumber || "-"}</td> : null}
          {boxIdx === 0 ? <td rowSpan={boxes.length} style={{ border: "1px solid #ccc", padding: "5px 8px", fontSize: "12px", verticalAlign: "middle" }}>{pkg.productName || "未命名"}</td> : null}
          {boxIdx === 0 ? <td rowSpan={boxes.length} style={{ border: "1px solid #ccc", padding: "5px 8px", textAlign: "center", fontSize: "12px", verticalAlign: "middle" }}>{pkg.quantity ?? 1}</td> : null}
          <td style={{ border: "1px solid #ccc", padding: "5px 8px", textAlign: "center", fontSize: "11px" }}>箱{boxIdx + 1}</td>
          <td style={{ border: "1px solid #ccc", padding: "5px 8px", fontSize: "11px" }}>{box.length && box.width && box.height ? `${box.length}×${box.width}×${box.height}` : "-"}</td>
          <td style={{ border: "1px solid #ccc", padding: "5px 8px", textAlign: "center", fontSize: "11px" }}>{box.weight ? `${box.weight} kg` : "-"}</td>
          {boxIdx === 0 ? <td rowSpan={boxes.length} style={{ border: "1px solid #ccc", padding: "5px 8px", fontSize: "11px", wordBreak: "break-all", verticalAlign: "middle" }}>{pkg.productUrl || "-"}</td> : null}
          {boxIdx === 0 ? <td rowSpan={boxes.length} style={{ border: "1px solid #ccc", padding: "5px 8px", fontSize: "11px", verticalAlign: "middle" }}>{pkg.spec || pkg.modelNumber || "-"}</td> : null}
        </tr>
      ));
    }
    const box = boxes[0];
    return [(
      <tr key={pkg.id} style={{ background: idx % 2 === 1 ? "#fafafa" : undefined }}>
        <td style={{ border: "1px solid #ccc", padding: "5px 8px", textAlign: "center", fontSize: "12px" }}>{idx + 1}</td>
        <td style={{ border: "1px solid #ccc", padding: "5px 8px", fontFamily: "monospace", fontSize: "11px" }}>{pkg.trackingNumber || "-"}</td>
        <td style={{ border: "1px solid #ccc", padding: "5px 8px", fontSize: "12px" }}>{pkg.productName || "未命名"}</td>
        <td style={{ border: "1px solid #ccc", padding: "5px 8px", textAlign: "center", fontSize: "12px" }}>{pkg.quantity ?? 1}</td>
        <td style={{ border: "1px solid #ccc", padding: "5px 8px", textAlign: "center", fontSize: "11px" }}>-</td>
        <td style={{ border: "1px solid #ccc", padding: "5px 8px", fontSize: "11px" }}>{box ? (box.length && box.width && box.height ? `${box.length}×${box.width}×${box.height}` : "-") : "-"}</td>
        <td style={{ border: "1px solid #ccc", padding: "5px 8px", textAlign: "center", fontSize: "11px" }}>{box?.weight ? `${box.weight} kg` : "-"}</td>
        <td style={{ border: "1px solid #ccc", padding: "5px 8px", fontSize: "11px", wordBreak: "break-all" }}>{pkg.productUrl || "-"}</td>
        <td style={{ border: "1px solid #ccc", padding: "5px 8px", fontSize: "11px" }}>{pkg.spec || pkg.modelNumber || "-"}</td>
      </tr>
    )];
  };

  return (
    <div style={{ fontFamily: "'Noto Sans TC', 'Microsoft JhengHei', sans-serif", color: "#111", fontSize: "13px" }}>
      {/* Header */}
      <div style={{ textAlign: "center", borderBottom: "3px solid #333", paddingBottom: "10px", marginBottom: "14px" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: "10px", marginBottom: "6px" }}>
          <img src="https://d2xsxph8kpxj0f.cloudfront.net/310519663310428667/guJA2aMrDmZE25QiduQWua/piggy-logo_b4776173.png" alt="小跑豬" style={{ height: "40px", width: "auto", objectFit: "contain" }} />
          <div>
            <h1 style={{ fontSize: "22px", margin: "0", letterSpacing: "2px", fontWeight: '400' }}><UiText id="copy.c13a00cbb14bfc481cb1" fallback={"小跑豬家具專線 — 報關明細表"} /></h1>
            <div style={{ fontSize: "11px", color: "#666", marginTop: "2px" }}>PIGGY EXPRESS LOGISTICS — CUSTOMS DECLARATION</div>
          </div>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "4px", fontSize: "11px", color: "#444", marginTop: "6px", background: "#f5f5f5", padding: "6px 10px", borderRadius: "4px" }}>
          <span>集運單號：<strong style={{ color: "#111" }}>{detail.shipmentNo || "-"}</strong></span>
          <span>報關日期：<strong style={{ color: "#111" }}>{new Date().toLocaleDateString("zh-TW")}</strong></span>
          <span>包裹件數：<strong style={{ color: "#111" }}>{pkgs.length} 件</strong></span>
        </div>
      </div>

      {/* Importer Info */}
      <h2 style={{ fontSize: "12px", margin: "10px 0 5px", background: "#333", color: "#fff", padding: "3px 8px", letterSpacing: "1px" }}>▌ 進口人資訊</h2>
      <table style={{ width: "100%", borderCollapse: "collapse", margin: "0 0 10px" }}>
        <tbody>
          <tr>
            {cell("進口人", { bg: true, bold: true, w: "90px" })}{cell(detail.recipientName || "-")}
            {cell("身分證號", { bg: true, bold: true, w: "80px" })}{cell(detail.idNumber || "-")}
          </tr>
          <tr>
            {cell("聯絡電話", { bg: true, bold: true })}{cell(detail.phone || "-")}
            {cell("統一編號", { bg: true, bold: true })}{cell(detail.taxId || "-")}
          </tr>
          {detail.invoiceTitle && (
            <tr>{cell("發票抬頭", { bg: true, bold: true })}{cell(detail.invoiceTitle, { colSpan: 3 })}</tr>
          )}
          <tr>{cell("進口地址", { bg: true, bold: true })}{cell(detail.shippingAddress || "-", { colSpan: 3 })}</tr>
        </tbody>
      </table>

      {/* Goods Detail */}
      <h2 style={{ fontSize: "12px", margin: "10px 0 5px", background: "#333", color: "#fff", padding: "3px 8px", letterSpacing: "1px" }}>▌ 貨物明細（共 {pkgs.length > 0 ? pkgs.length : (detail.packageCount ?? 0)} 件）</h2>
      {pkgs.length === 0 ? (
        <div style={{ color: "#666", fontSize: "12px", padding: "10px", background: "#fafafa", border: "1px solid #eee", borderRadius: "4px", marginBottom: "10px" }}>
          <p style={{ margin: "0 0 4px", fontWeight: '400' }}>包裹資料尚未同步</p>
          <p style={{ margin: "0", color: "#888" }}>此集運單包含 {detail.packageCount ?? 0}<UiText id="copy.f560819706fb92b507cd" fallback={"件包裹，包裹詳細資料將在系統完成同步後顯示。"} /></p>
        </div>
      ) : (
        <>
        {/* Package Photos for customs */}
        {pkgs.some((p: any) => (p.warehouseImages?.length > 0) || (p.productImages?.length > 0)) && (
          <div style={{ marginBottom: "10px" }}>
            <div style={{ fontSize: "11px", color: "#555", marginBottom: "6px", fontWeight: '400' }}>包裹照片（報關參考）</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
              {pkgs.flatMap((pkg: any) => [
                ...(pkg.warehouseImages ?? []).slice(0, 2).map((url: string, i: number) => (
                  <div key={`cwh-${pkg.id}-${i}`} style={{ textAlign: "center" }}>
                    <img src={url} alt="倉庫照" style={{ width: "70px", height: "70px", objectFit: "cover", border: "1px solid #ccc", borderRadius: "3px" }} />
                    <div style={{ fontSize: "9px", color: "#888", marginTop: "2px" }}>{pkg.trackingNumber?.slice(-6) || pkg.id}</div>
                  </div>
                )),
                ...(pkg.productImages ?? []).slice(0, 1).map((url: string, i: number) => (
                  <div key={`cpi-${pkg.id}-${i}`} style={{ textAlign: "center" }}>
                    <img src={url} alt="商品照" style={{ width: "70px", height: "70px", objectFit: "cover", border: "1px solid #ccc", borderRadius: "3px" }} />
                    <div style={{ fontSize: "9px", color: "#888", marginTop: "2px" }}>{pkg.trackingNumber?.slice(-6) || pkg.id}</div>
                  </div>
                )),
              ])}
            </div>
          </div>
        )}
        <table style={{ width: "100%", borderCollapse: "collapse", margin: "0 0 10px" }}>
          <thead>
            <tr>
              {hcell("序號", { w: "28px", center: true })}
              {hcell("物流編號", { w: "120px" })}
              {hcell("品名 / 詳細說明")}
              {hcell("數量", { w: "36px", center: true })}
              {hcell("箱號", { w: "36px", center: true })}
              {hcell("尺寸 L×W×H (cm)", { w: "110px" })}
              {hcell("重量 (kg)", { w: "65px", center: true })}
              {hcell("商品連結", { w: "140px" })}
              {hcell("規格/型號", { w: "80px" })}
            </tr>
          </thead>
          <tbody>
            {pkgs.flatMap((pkg: any, idx: number) => buildCustomsRows(pkg, idx))}
          </tbody>
        </table>
        </>
      )}

      {/* Transport Info */}
      <h2 style={{ fontSize: "12px", margin: "10px 0 5px", background: "#333", color: "#fff", padding: "3px 8px", letterSpacing: "1px" }}>▌ 運輸資訊</h2>
      <table style={{ width: "100%", borderCollapse: "collapse", margin: "0 0 10px" }}>
        <tbody>
          <tr>
            {cell("包裹件數", { bg: true, bold: true, w: "120px" })}{cell(`${pkgs.length} 件`)}
            {cell("總重量", { bg: true, bold: true, w: "100px" })}{cell(totalWeight ? `${Number(totalWeight).toFixed(2)} kg` : "待秤重")}
          </tr>
          <tr>
            {cell("配送方式", { bg: true, bold: true })}{cell(detail.carrierType || "專車派送")}
            {cell("申報金額", { bg: true, bold: true })}{cell(detail.totalCost ? `NT$ ${formatMoney(detail.totalCost)}` : "待報價")}
          </tr>
          <tr>
            {cell("裝櫃日期", { bg: true, bold: true })}{cell(detail.loadingDate ? new Date(detail.loadingDate).toLocaleDateString("zh-TW") : "-")}
            {cell("台灣物流編號", { bg: true, bold: true })}{cell(detail.trackingNumberTW || "-")}
          </tr>
          {detail.deliveryLocationName && (
            <tr>{cell("配送地點", { bg: true, bold: true })}{cell(detail.deliveryLocationName, { colSpan: 3 })}</tr>
          )}
        </tbody>
      </table>

      {/* Notes */}
      <div style={{ marginTop: "12px", fontSize: "11px", color: "#555", padding: "6px 10px", background: "#f9f9f9", border: "1px solid #eee", borderRadius: "3px" }}>
        <p style={{ margin: "2px 0" }}><UiText id="copy.dfe2675f1609714d1c6d" fallback={"* 本報關明細僅供參考，實際報關以海關核定為準。"} /></p>
        <p style={{ margin: "2px 0" }}><UiText id="copy.ed03dacf798eb2d75d4a" fallback={"* 所有進口貨物均依中華民國海關規定辦理報關手續。"} /></p>
      </div>

      {/* Signatures */}
      <div style={{ marginTop: "36px", display: "flex", justifyContent: "space-around", borderTop: "1px dashed #aaa", paddingTop: "14px" }}>
        {["報關行", "進口人", "業務確認"].map(label => (
          <div key={label} style={{ textAlign: "center", width: "120px" }}>
            <div style={{ height: "48px" }} />
            <div style={{ borderTop: "1px solid #333", paddingTop: "4px", fontSize: "11px" }}>{label}</div>
          </div>
        ))}
      </div>
      <div style={{ marginTop: "8px", fontSize: "10px", color: "#888", textAlign: "center" }}>列印日期：{new Date().toLocaleDateString("zh-TW")} · 小跑豬家具專線</div>
    </div>
  );
}

// ─── Batch Print Customs Declaration Dialog ───
function BatchPrintCustomsDialog({ open, onOpenChange, details, loading }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  details: any[];
  loading: boolean;
}) {
  const printRef = useRef<HTMLDivElement>(null);

  const handlePrint = useReactToPrint({
    contentRef: printRef,
    documentTitle: `批量報關清單 - ${details.length} 筆集運單`,
    pageStyle: `
      @page { size: A4; margin: 12mm; }
      @media print {
        body { font-family: "Noto Sans TC", "Microsoft JhengHei", sans-serif; color: #111; font-size: 11px; }
        table { width: 100%; border-collapse: collapse; margin: 6px 0; }
        th, td { border: 1px solid #333; padding: 4px 7px; text-align: left; font-size: 10px; }
        tr { break-inside: avoid; page-break-inside: avoid; }
        th { background: #e8e8e8 !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; font-weight: 700; }
        h1 { font-size: 16px; text-align: center; margin-bottom: 4px; }
        h2 { font-size: 12px; margin: 8px 0 5px; background: #333 !important; color: #fff !important; padding: 3px 8px; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        .shipment-block { break-inside: avoid; page-break-inside: avoid; break-after: page; page-break-after: always; border: 1px solid #aaa; padding: 8px; border-radius: 4px; }
        .shipment-block:last-child { break-after: auto; page-break-after: avoid; }
        img { max-width: 50px; max-height: 50px; object-fit: contain; }
      }
    `,
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Printer className="h-5 w-5" />
            批量報關清單 ({details.length} 筆集運單)
          </DialogTitle>
        </DialogHeader>

        {loading ? (
          <div className="flex flex-col items-center justify-center py-12 gap-3">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            <p className="text-sm text-muted-foreground">載入集運單資料中...</p>
          </div>
        ) : details.length === 0 ? (
          <div className="text-center py-8 text-muted-foreground">無資料</div>
        ) : (
          <>
            <div className="text-sm text-muted-foreground mb-2">
              共 {details.length} 筆集運單，包含 {details.reduce((acc, d) => acc + (d.packages?.length ?? 0), 0)} 件包裹
            </div>
            <div ref={printRef} className="border rounded-lg p-4 bg-white text-black text-sm space-y-4">
              {/* Print header */}
              <div style={{ textAlign: "center", borderBottom: "2px solid #333", paddingBottom: "8px", marginBottom: "12px" }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: "8px", marginBottom: "4px" }}>
                  <img src="https://d2xsxph8kpxj0f.cloudfront.net/310519663310428667/guJA2aMrDmZE25QiduQWua/piggy-logo_b4776173.png" alt="小跑豬" style={{ height: "32px", width: "auto", objectFit: "contain" }} />
                  <h1 style={{ fontSize: "18px", margin: "0", letterSpacing: "2px" }}><UiText id="copy.63bfad3ac5b9fb87c1ed" fallback={"小跑豬物流 — 批量報關清單"} /></h1>
                </div>
                <div style={{ fontSize: "11px", color: "#555" }}>
                  列印日期：{new Date().toLocaleDateString("zh-TW")} &nbsp;|&nbsp; 共 {details.length} 筆集運單
                </div>
              </div>

              {details.map((detail, idx) => {
                const pkgs = detail.packages ?? [];
                return (
                  <div key={detail.id} className="shipment-block" style={{ marginBottom: "16px" }}>
                    {/* Shipment header */}
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px", paddingBottom: "6px", borderBottom: "1px solid #ccc" }}>
                      <span style={{ fontSize: "14px", fontWeight: '400' }}>
                        #{idx + 1} &nbsp; 集運單：{detail.shipmentNo}
                      </span>
                      <span style={{ fontSize: "11px", color: "#666" }}>
                        狀態：{shipmentPrimaryStatus(detail, STATUS_MAP[detail.status]?.label ?? detail.status)}
                      </span>
                    </div>

                    {/* Recipient */}
                    <h2 style={{ fontSize: "12px", margin: "8px 0 5px", background: "#555", color: "#fff", padding: "2px 6px" }}>收件人資訊</h2>
                    <table style={{ width: "100%", borderCollapse: "collapse", marginBottom: "8px" }}>
                      <tbody>
                        <tr>
                          <td style={{ border: "1px solid #ccc", padding: "4px 7px", background: "#f5f5f5", fontWeight: '400', width: "90px", fontSize: "11px" }}>收件人</td>
                          <td style={{ border: "1px solid #ccc", padding: "4px 7px", fontSize: "11px" }}>{detail.recipientName}</td>
                          <td style={{ border: "1px solid #ccc", padding: "4px 7px", background: "#f5f5f5", fontWeight: '400', width: "70px", fontSize: "11px" }}>電話</td>
                          <td style={{ border: "1px solid #ccc", padding: "4px 7px", fontSize: "11px" }}>{detail.phone}</td>
                        </tr>
                        <tr>
                          <td style={{ border: "1px solid #ccc", padding: "4px 7px", background: "#f5f5f5", fontWeight: '400', fontSize: "11px" }}>身分證號</td>
                          <td style={{ border: "1px solid #ccc", padding: "4px 7px", fontSize: "11px" }}>{detail.idNumber || "-"}</td>
                          <td style={{ border: "1px solid #ccc", padding: "4px 7px", background: "#f5f5f5", fontWeight: '400', fontSize: "11px" }}>統一編號</td>
                          <td style={{ border: "1px solid #ccc", padding: "4px 7px", fontSize: "11px" }}>{detail.taxId || "-"}</td>
                        </tr>
                        <tr>
                          <td style={{ border: "1px solid #ccc", padding: "4px 7px", background: "#f5f5f5", fontWeight: '400', fontSize: "11px" }}>收件地址</td>
                          <td colSpan={3} style={{ border: "1px solid #ccc", padding: "4px 7px", fontSize: "11px" }}>{detail.shippingAddress}</td>
                        </tr>
                      </tbody>
                    </table>

                    {/* Packages */}
                    <h2 style={{ fontSize: "12px", margin: "8px 0 5px", background: "#555", color: "#fff", padding: "2px 6px" }}>品項明細（共 {pkgs.length} 件）</h2>
                    <table style={{ width: "100%", borderCollapse: "collapse" }}>
                      <thead>
                        <tr>
                          <th style={{ border: "1px solid #ccc", padding: "4px 7px", background: "#e8e8e8", fontSize: "11px", width: "28px", textAlign: "center" }}>#</th>
                          <th style={{ border: "1px solid #ccc", padding: "4px 7px", background: "#e8e8e8", fontSize: "11px", width: "130px" }}>物流編號</th>
                          <th style={{ border: "1px solid #ccc", padding: "4px 7px", background: "#e8e8e8", fontSize: "11px" }}>品名</th>
                          <th style={{ border: "1px solid #ccc", padding: "4px 7px", background: "#e8e8e8", fontSize: "11px", width: "40px", textAlign: "center" }}>數量</th>
                          <th style={{ border: "1px solid #ccc", padding: "4px 7px", background: "#e8e8e8", fontSize: "11px", width: "100px" }}>尺寸 (cm)</th>
                          <th style={{ border: "1px solid #ccc", padding: "4px 7px", background: "#e8e8e8", fontSize: "11px", width: "60px", textAlign: "center" }}>重量</th>
                          <th style={{ border: "1px solid #ccc", padding: "4px 7px", background: "#e8e8e8", fontSize: "11px", width: "120px" }}>商品連結</th>
                        </tr>
                      </thead>
                      <tbody>
                        {pkgs.map((pkg: any, pIdx: number) => (
                          <tr key={pkg.id} style={{ background: pIdx % 2 === 1 ? "#fafafa" : undefined }}>
                            <td style={{ border: "1px solid #ccc", padding: "4px 7px", textAlign: "center", fontSize: "11px" }}>{pIdx + 1}</td>
                            <td style={{ border: "1px solid #ccc", padding: "4px 7px", fontFamily: "monospace", fontSize: "10px" }}>{pkg.trackingNumber || "-"}</td>
                            <td style={{ border: "1px solid #ccc", padding: "4px 7px", fontSize: "11px" }}>{pkg.productName || "未命名"}</td>
                            <td style={{ border: "1px solid #ccc", padding: "4px 7px", textAlign: "center", fontSize: "11px" }}>{pkg.quantity ?? 1}</td>
                            <td style={{ border: "1px solid #ccc", padding: "4px 7px", fontSize: "10px" }}>
                              {pkg.arrivedBoxesJson?.[0] ? `${pkg.arrivedBoxesJson[0].length}×${pkg.arrivedBoxesJson[0].width}×${pkg.arrivedBoxesJson[0].height}` : "-"}
                            </td>
                            <td style={{ border: "1px solid #ccc", padding: "4px 7px", textAlign: "center", fontSize: "10px" }}>
                              {pkg.arrivedBoxesJson?.[0]?.weight ? `${pkg.arrivedBoxesJson[0].weight} kg` : "-"}
                            </td>
                            <td style={{ border: "1px solid #ccc", padding: "4px 7px", fontSize: "9px", wordBreak: "break-all" }}>
                              {pkg.productUrl ? pkg.productUrl.substring(0, 40) + (pkg.productUrl.length > 40 ? "..." : "") : "-"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                );
              })}

              <div style={{ marginTop: "8px", fontSize: "10px", color: "#888", textAlign: "center" }}><UiText id="copy.9faef00c6be4847be84b" fallback={"* 本報關清單由系統自動產生，如有疑問請聯繫客服。"} /></div>
            </div>

            <DialogFooter className="gap-2">
              <DialogClose asChild><Button variant="outline">關閉</Button></DialogClose>
              <Button onClick={handlePrint} className="gap-1">
                <Printer className="h-4 w-4" /> 列印全部 ({details.length} 筆)
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

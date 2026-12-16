import { UiText } from "@/components/UiText";
import { useWACurrent, useWARead, useWASession, safeOperationError, reliableTime } from "./v402WA/core";
import { PaginationBar } from "@/components/StatusBadge";
import { RecoverableSection } from "@/components/RecoverableSection";
import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { AdminActionBar, AdminRecordShell, AdminRuleHelp, AdminWorkSections } from "@/components/admin/AdminWorkspaces";
import { UNCLAIMED_QUEUES, UnclaimedRecordWorkspace, claimStatusLabel, retainUnclaimedRecord, unclaimedQueueInput, type OpenUnclaimedRecord, type UnclaimedQueue, type UnclaimedRecord, type UnclaimedWork } from "@/components/admin/workspace-5-unclaimed";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { PackageSearch, Loader2, Search, UserPlus, Package, Plus, Trash2, Eye, CheckCircle2 } from "lucide-react";
import { useMemo, useState, useEffect, type FormEvent } from "react";
import { toast } from "sonner";
import { Textarea } from "@/components/ui/textarea";
import { ImageUpload } from "@/components/ImageUpload";

function maskTrackingNumber(tracking: string | null | undefined): string {
  if (!tracking) return "-";
  const t = tracking.trim();
  if (t.length <= 7) return t.slice(0, 2) + "****";
  return `${t.slice(0, 4)}****${t.slice(-3)}`;
}
type BillingCategoryConfig = { name?: string; description?: string };
const emptyCreateDraft = { trackingNumber: "", productName: "", quantity: "1", note: "" };
const emptyBox = { length: "", width: "", height: "", weight: "" };

export default function AdminUnclaimed() {
  return <AdminDashboardLayout><AdminUnclaimedSession /></AdminDashboardLayout>;
}
function AdminUnclaimedSession() { const scope = useWASession(); return <AdminUnclaimedContent key={scope.epoch} />; }
function AdminUnclaimedContent() {
  const waCurrent = useWACurrent();
  const utils = trpc.useUtils();
  const [activeTab, setActiveTab] = useState<UnclaimedQueue>("unclaimed");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [warehouseId, setWarehouseId] = useState("");
  const warehouseList = trpc.warehouse.selectableWarehouses.useQuery();
  const [showCreate, setShowCreate] = useState(false);
  const [createDraft, setCreateDraft] = useState(emptyCreateDraft);
  const [warehouseImages, setWarehouseImages] = useState<string[]>([]);
  const [createBoxes, setCreateBoxes] = useState([{ ...emptyBox }]);
  const [openedRecords, setOpenedRecords] = useState<OpenUnclaimedRecord[]>([]);
  const [savedMessage, setSavedMessage] = useState("");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const queue = useWARead(`claim-queue:${activeTab}:${search.trim()}:${warehouseId}:${page}`, () => utils.admin.packages.claimQueue.fetch(unclaimedQueueInput(activeTab, search, warehouseId, page)));
  const data = queue.value;
  const isLoading = queue.pending && !queue.hasConfirmedData;
  const { data: calculatorConfig, isLoading: calculatorConfigLoading } = trpc.calculator.config.useQuery();
  const billingCategories = useMemo<Record<string, BillingCategoryConfig>>(() => {
    const categories = calculatorConfig?.rates?.categories;
    return categories && typeof categories === "object" ? categories as Record<string, BillingCategoryConfig> : {};
  }, [calculatorConfig]);
  const billingCategoryLabel = (categoryKey: string | null | undefined) => !categoryKey ? calculatorConfigLoading ? "載入中…" : "未設定" : billingCategories[categoryKey]?.name || categoryKey;
  const queueTotal = data?.total;
  useEffect(() => { if (queueTotal !== undefined && page > Math.max(1, Math.ceil(queueTotal / 30))) setPage(Math.max(1, Math.ceil(queueTotal / 30))); }, [queueTotal, page]);
  const createPkg = trpc.admin.packages.create.useMutation({
    onSuccess: () => { if (!waCurrent()) return;
      toast.success("無人認領包裹已新增");
      setShowCreate(false); setCreateDraft(emptyCreateDraft); setWarehouseImages([]); setCreateBoxes([{ ...emptyBox }]);
      setSavedMessage("無人認領包裹已新增。請在原清單找到案件後，分別核對歸戶會員與計費審核。");
      utils.admin.packages.list.invalidate(); void queue.reload();
    },
    onError: e => { if (waCurrent()) toast.error(safeOperationError(e)); },
  });
  const deletePkg = trpc.admin.packages.delete.useMutation({
    onSuccess: () => { if (!waCurrent()) return;
      toast.success("包裹已刪除"); utils.admin.packages.list.invalidate(); void queue.reload();
    },
    onError: e => { if (waCurrent()) toast.error(safeOperationError(e)); },
  });
  const handleCreate = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const trackingNumber = (fd.get("trackingNumber") as string)?.trim();
    const productName = (fd.get("productName") as string)?.trim();
    if (!trackingNumber) { toast.error("請填寫物流編號"); return; }
    createPkg.mutate({
      userId: 0, trackingNumber, productName: productName || "未知商品", quantity: parseInt(fd.get("quantity") as string) || 1,
      note: (fd.get("note") as string) || undefined, status: "UNCLAIMED",
      warehouseImages: warehouseImages.length > 0 ? warehouseImages : undefined,
      boxes: createBoxes.filter(b => b.length || b.width || b.height || b.weight).map(b => ({
        length: b.length ? parseFloat(b.length) : undefined, width: b.width ? parseFloat(b.width) : undefined,
        height: b.height ? parseFloat(b.height) : undefined, weight: b.weight ? parseFloat(b.weight) : undefined,
      })),
    });
  };
  const openRecord = (record: UnclaimedRecord, initial: UnclaimedWork = "data") => {
    setOpenedRecords(records => retainUnclaimedRecord(records, record, initial));
    setSelectedId(record.id);
  };
  const canStartAction = queue.hasConfirmedData && !queue.failureKind && !queue.pending;
  const createDirty = createDraft.trackingNumber !== "" || createDraft.productName !== "" || createDraft.quantity !== "1" || createDraft.note !== "" || warehouseImages.length > 0 || createBoxes.length !== 1 || createBoxes.some(box => Object.values(box).some(Boolean));
  const list = <div className="space-y-4">
    <div className="sticky top-20 z-10 rounded-lg border bg-background p-3 space-y-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="relative flex-1 min-w-0">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input aria-label="搜尋認領案件" placeholder="搜尋物流編號、商品名、會員編號或姓名..." value={search} onChange={e => { setSearch(e.target.value); setPage(1); }} className="min-h-11 pl-9" />
        </div>
        <label className="space-y-1 text-sm">原倉篩選
          <select aria-label="認領原倉篩選" className="block min-h-11 w-full rounded-md border bg-background px-3" value={warehouseId} onChange={e => { setWarehouseId(e.target.value); setPage(1); }}>
            <option value="">全部原倉</option>{warehouseList.data?.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
          </select>
        </label>
      </div>
      <p className="text-sm text-muted-foreground">共 {queueTotal ?? "待確認"} 筆 · 每頁 30 筆</p>
    </div>
    <RecoverableSection phase={queue.hasConfirmedData ? 'refresh' : 'initial'} hasConfirmedData={queue.hasConfirmedData} failureKind={queue.failureKind} pending={queue.pending} onRetryRead={queue.reload} resourceLabel="認領佇列"><span /></RecoverableSection>
    {isLoading ? <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div> : queue.hasConfirmedData && !['unauthenticated', 'forbidden', 'not_found'].includes(queue.failureKind ?? '') ? <div className="space-y-3">
      {data?.data.map((pkg: any) => <article key={pkg.id} className="min-w-0 rounded-lg border p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2"><p className="break-all font-mono">{activeTab === 'unclaimed' ? maskTrackingNumber(pkg.trackingNumber) : pkg.trackingNumber}</p><Badge variant="outline">{claimStatusLabel(pkg.status)}</Badge></div>
        <p className="font-medium break-words">{pkg.productName || "未知商品"}</p>
        <p className="text-sm break-words">會員編號：{pkg.memberNo || "未提供"} · 姓名：{pkg.userName || "未提供"} · 原倉：{pkg.warehouseName || "未提供"}</p>
        <p className="text-sm text-muted-foreground">建檔：{reliableTime(pkg.createdAt)} · 提出認領：{reliableTime(pkg.claimRequestedAt)}</p>
        {pkg.claimPublicRejectReason && <p className="text-sm">補件原因：{pkg.claimPublicRejectReason}</p>}
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" className="min-h-11" onClick={() => openRecord(pkg as UnclaimedRecord, activeTab === 'notification_failed' || activeTab === 'notification_unnotified' ? 'result' : 'data')}><Eye className="mr-1 h-4 w-4" />查看案件</Button>
          {activeTab === "unclaimed" && <>
            <Button type="button" className="min-h-11" disabled={!canStartAction} onClick={() => openRecord(pkg as UnclaimedRecord, 'member')}><UserPlus className="mr-1 h-4 w-4" />指派會員</Button>
            <Button type="button" variant="outline" className="min-h-11 text-destructive" disabled={deletePkg.isPending} onClick={() => { if (confirm("確定要刪除此無人包裹？")) deletePkg.mutate({ id: pkg.id }); }}><Trash2 className="mr-1 h-4 w-4" />刪除包裹</Button>
          </>}
          {activeTab === "review" && (pkg.status === "PENDING_REVIEW" ? <Button type="button" className="min-h-11" disabled={!canStartAction} onClick={() => openRecord(pkg as UnclaimedRecord, 'billing')}><CheckCircle2 className="mr-1 h-4 w-4" />計費審核</Button> : <Button type="button" variant="outline" disabled title="客戶尚未補充商品資訊，暫不可審核">等待補充</Button>)}
        </div>
      </article>)}
      {data?.data.length === 0 && <div className="py-10 text-center text-muted-foreground"><Package className="mx-auto mb-3 h-10 w-10" /><p>{search ? "沒有符合搜尋條件的案件" : "此清單目前沒有案件"}</p></div>}
    </div> : null}
    <AdminActionBar><PaginationBar page={page} total={data?.total ?? 0} limit={30} onPageChange={p => { if (!queue.pending) setPage(p); }} /></AdminActionBar>
  </div>;
  return <div className="min-w-0 space-y-5">
    <div hidden={selectedId !== null || showCreate} inert={selectedId !== null || showCreate ? true : undefined} className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div><h1 className="text-2xl font-bold tracking-tight flex items-center gap-2"><PackageSearch className="h-6 w-6 text-primary" />無人認領包裹管理</h1><p className="text-muted-foreground text-sm mt-1"><UiText id="copy.728267f442a2ac9f808d" fallback={"管理無人認領包裹，以及審核客戶認領後補充的商品資訊與計費類型"} /></p></div>
        {activeTab === "unclaimed" && <Button type="button" className="min-h-11 gap-1" onClick={() => setShowCreate(true)}><Plus className="h-4 w-4" />新增無人包裹{createDirty ? "（草稿）" : ""}</Button>}
      </div>
      {savedMessage && <p role="status" className="rounded-lg border p-3 text-sm">{savedMessage}</p>}
      <AdminWorkSections active={activeTab} onSelect={id => { setActiveTab(id as UnclaimedQueue); setPage(1); }} label="選擇認領案件清單" sections={UNCLAIMED_QUEUES.map(entry => ({ ...entry, label: `${entry.label}（${entry.id === 'unclaimed' ? data?.counts.unclaimed ?? '待確認' : entry.id === 'review' ? data?.counts.pending_review ?? '待確認' : entry.id === 'pending_info' ? data?.counts.pending_info ?? '待確認' : data?.notificationCounts[entry.id] ?? '待確認'}）`, content: entry.id === activeTab ? list : null }))} />
      <AdminRuleHelp title="案件清單說明">
        <p><UiText id="copy.b467ea8bea3072e07594" fallback={"等待最久優先；未知等待時間如實留空，未設定處理時限。"} /></p>
        <p><UiText id="copy.a4bbfcc3c18adfb0786b" fallback={"以下包裹已到達倉庫但尚未被任何用戶認領。客戶可在「我的包裹」頁面透過完整物流單號搜尋認領，或由管理員手動指派。"} /></p>
        <p><UiText id="copy.b9cdef42369bd8dab978" fallback={"此列表包含兩種狀態的認領包裹："} /></p>
        <p><UiText id="copy.6dc1be6fe3e58f0dcd16" fallback={"《等待客戶補充》 — 客戶已認領但尚未填寫商品資訊，請聯絡客戶盡快補充。"} /></p>
        <p><UiText id="copy.5d00b2c2e93cec8e54f8" fallback={"《待審核計費》 — 客戶已補充商品資訊，請審核計費類型後核准入庫或拒絕。"} /></p>
        <p>五種清單分別查詢。通知待處理與通知結果待確認不代表無人認領；請開啟原案核對，不重發 LINE。</p>
      </AdminRuleHelp>
    </div>
    {openedRecords.map(({ record, initial, selection }) => <div key={record.id} hidden={selectedId !== record.id} inert={selectedId !== record.id ? true : undefined}>
      <UnclaimedRecordWorkspace record={record} initial={initial} selection={selection} onBack={() => setSelectedId(null)} onCompleted={() => void queue.reload()} canStartAction={canStartAction} billingLabel={billingCategoryLabel} />
    </div>)}
    <div hidden={!showCreate} inert={!showCreate ? true : undefined}>
      <AdminRecordShell title="新增無人認領包裹" summary="登記物流編號、入庫照片與分箱；保存後仍須由原認領流程分別確認會員與計費。" dirty={createDirty} blocked={createPkg.isPending} onBack={() => setShowCreate(false)}>
        <form id="create-unclaimed-package" onSubmit={handleCreate} className="space-y-4">
          <div><Label htmlFor="unclaimed-tracking">物流編號 <span className="text-destructive">*</span></Label><Input id="unclaimed-tracking" name="trackingNumber" required placeholder="輸入物流編號" value={createDraft.trackingNumber} onChange={e => setCreateDraft(d => ({ ...d, trackingNumber: e.target.value }))} /></div>
          <div><Label htmlFor="unclaimed-product">商品名稱</Label><Input id="unclaimed-product" name="productName" placeholder="例：辦公桌、沙發（選填）" value={createDraft.productName} onChange={e => setCreateDraft(d => ({ ...d, productName: e.target.value }))} /></div>
          <div><Label htmlFor="unclaimed-quantity">數量</Label><Input id="unclaimed-quantity" name="quantity" type="number" min="1" value={createDraft.quantity} onChange={e => setCreateDraft(d => ({ ...d, quantity: e.target.value }))} /></div>
          <div><Label>入庫照片（選填）</Label><ImageUpload value={warehouseImages} onChange={setWarehouseImages} maxFiles={5} /></div>
          <div><Label htmlFor="unclaimed-note">備註</Label><Textarea id="unclaimed-note" name="note" placeholder="包裹外觀描述、特殊標記等" value={createDraft.note} onChange={e => setCreateDraft(d => ({ ...d, note: e.target.value }))} /></div>
          <div className="rounded-md border border-dashed p-3 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-medium">分箱規格（選填）</p><Button type="button" variant="outline" className="min-h-11" onClick={() => setCreateBoxes(boxes => [...boxes, { ...emptyBox }])}>新增第 {createBoxes.length + 1} 箱</Button></div>
            {createBoxes.map((box, idx) => <div key={idx} className="space-y-2">
              <div className="flex justify-between items-center"><span>第 {idx + 1} 箱</span>{createBoxes.length > 1 && <Button type="button" variant="outline" className="min-h-11 text-destructive" onClick={() => setCreateBoxes(boxes => boxes.filter((_, i) => i !== idx))}>刪除第 {idx + 1} 箱</Button>}</div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {(['length', 'width', 'height', 'weight'] as const).map(key => <div key={key}><Label htmlFor={`unclaimed-box-${idx}-${key}`}>{key === 'length' ? '長 (cm)' : key === 'width' ? '寬 (cm)' : key === 'height' ? '高 (cm)' : '重量 (kg)'}</Label><Input id={`unclaimed-box-${idx}-${key}`} type="number" min="0" step={key === 'weight' ? '0.01' : '0.1'} value={box[key]} onChange={e => setCreateBoxes(boxes => boxes.map((value, i) => i === idx ? { ...value, [key]: e.target.value } : value))} /></div>)}
              </div>
            </div>)}
          </div>
        </form>
        <AdminActionBar status={createPkg.isPending ? "新增中，請稍候。" : createDirty ? "尚有未儲存內容。" : undefined}><Button type="submit" form="create-unclaimed-package" disabled={createPkg.isPending} className="min-h-11 gap-1">{createPkg.isPending && <Loader2 className="h-4 w-4 animate-spin" />}新增無人認領包裹</Button></AdminActionBar>
      </AdminRecordShell>
    </div>
  </div>;
}

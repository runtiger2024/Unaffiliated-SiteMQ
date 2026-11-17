import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import type { PublicWarehouse } from "@shared/warehouse";
import { BRAND_PALETTE } from "@shared/brandVisuals";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { WarehousePicker } from "@/components/WarehousePicker";
import { PrealertSteps } from "@/components/PrealertSteps";
import { MeasurementGuide } from "@/components/MeasurementGuide";
import { ImageUpload } from "@/components/ImageUpload";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { FileText, Plus, Trash2, Loader2, Upload } from "lucide-react";
import { toast } from "sonner";

export const MAX_BATCH_PREALERT_ROWS = 20;

// The public list is already active-only; never consult an admin list or guess by code/default.
export function usePrealertWarehouses(enabled: boolean) {
  const query = trpc.warehouses.list.useQuery(undefined, { enabled });
  const [requestedId, setRequestedId] = useState<number | null>(null);
  const loading = query.isLoading || query.isFetching;
  const warehouses: PublicWarehouse[] = !loading && !query.isError && Array.isArray(query.data)
    ? query.data.filter(row => Number.isSafeInteger(row.id) && row.id > 0 && (row as PublicWarehouse & { isActive?: boolean }).isActive !== false)
    : [];
  const singletonId = warehouses.length === 1 ? warehouses[0].id : null;
  // Persist the first auto-selection exactly like an explicit selection. A vanished
  // warehouse stays invalid even when a different singleton replaces the list.
  useEffect(() => {
    if (enabled && !loading && !query.isError && requestedId === null && singletonId !== null) {
      setRequestedId(singletonId);
    }
  }, [enabled, loading, query.isError, requestedId, singletonId]);
  const warehouseId = requestedId;
  const selected = warehouses.find(row => row.id === warehouseId);
  return { warehouses, warehouseId, selected, loading, error: query.isError, select: setRequestedId, refetch: query.refetch };
}

export function PrealertWarehouseField({ selection, disabled = false, memberNo }: {
  selection: ReturnType<typeof usePrealertWarehouses>;
  disabled?: boolean;
  memberNo?: string | null;
}) {
  const { warehouses, warehouseId, selected, loading, error, select, refetch } = selection;
  return <div className="space-y-2">
    <WarehousePicker warehouses={warehouses} value={selected ? warehouseId : null} onChange={select} loading={loading} error={error} disabled={disabled} memberNo={memberNo} />
    {loading && <p role="status" className="text-sm text-muted-foreground">正在讀取倉庫，請稍候；尚未送出預報。</p>}
    {!loading && !error && warehouses.length > 0 && !selected && <p role="alert" className="text-sm text-amber-800">請選擇可用的收貨倉庫後再提交；原選倉若已停用，請聯絡客服確認。</p>}
    <Button type="button" variant="outline" size="sm" disabled={disabled || loading} onClick={() => { void refetch(); }}>重新讀取倉庫</Button>
  </div>;
}

export interface PrealertDraft {
  trackingNumber: string;
  productName: string;
  quantity: number;
  modelNumber: string;
  spec: string;
  productUrl: string;
  productImages: string[];
  note: string;
}

// Match existing create field bounds; name stays required in this customer form.
const draftSchema = z.object({
  trackingNumber: z.string().max(128),
  productName: z.string().max(256).refine(value => !!value.trim(), "請填寫商品名稱"),
  quantity: z.number().int().min(1),
  modelNumber: z.string().max(128),
  spec: z.string().max(256),
  productUrl: z.string().max(512).refine(value => !value || z.string().url().safeParse(value).success, "請填寫有效的商品連結"),
  productImages: z.array(z.string().url()).min(1).max(5),
  note: z.string().max(500),
});

export function prealertDraftError(draft: PrealertDraft): string | null {
  if (!draft.productName.trim()) return "請填寫商品名稱";
  if (draft.productImages.length < 1) return "請至少上傳 1 張商品照片，供報關與客服確認計價類別";
  const parsed = draftSchema.safeParse(draft);
  if (parsed.success) return null;
  const field = parsed.error.issues[0]?.path[0];
  if (field === "productImages") return "請確認商品照片網址有效，且最多 5 張";
  if (field === "productUrl") return "請填寫有效的商品連結，且不超過 512 字";
  if (field === "quantity") return "數量須為至少 1 的整數";
  return "商品資料過長，請縮短後再提交";
}

export function prealertPayload(draft: PrealertDraft, warehouseId: number) {
  return {
    trackingNumber: draft.trackingNumber || "",
    productName: draft.productName,
    quantity: draft.quantity,
    modelNumber: draft.modelNumber || undefined,
    spec: draft.spec || undefined,
    productUrl: draft.productUrl || undefined,
    productImages: [...draft.productImages],
    remark: draft.note || undefined,
    warehouseId,
  };
}

export function prealertCustomerError(error: unknown): string {
  const message = error instanceof Error ? error.message : (error as { message?: unknown })?.message;
  return typeof message === "string" && message.trim() && !/source|server|schema|sql|database|stack|version|工程|伺服器|版本|來源|数据库|資料庫|exception|rawsecret/i.test(message)
    ? message.slice(0, 300)
    : "預報暫時未完成，請確認資料後重試或聯絡客服。";
}

type BatchRow = PrealertDraft & {
  id: string;
  status: "draft" | "sending" | "success" | "error";
  error?: string;
  packageId?: number;
  warehouseId?: number;
};
const emptyDraft = (): PrealertDraft => ({ trackingNumber: "", productName: "", quantity: 1, modelNumber: "", spec: "", productUrl: "", productImages: [], note: "" });

export function BatchPrealertForm({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { user } = useAuth();
  const selection = usePrealertWarehouses(open);
  const sequence = useRef(3);
  const [items, setItems] = useState<BatchRow[]>(() => [1, 2, 3].map(id => ({ ...emptyDraft(), id: String(id), status: "draft" })));
  const [expandedRows, setExpandedRows] = useState<Set<string>>(new Set());
  const [submitting, setSubmitting] = useState(false);
  const busy = useRef(false);
  const completedIds = useRef(new Set<string>());
  const [batchWarehouseId, setBatchWarehouseId] = useState<number | null>(null);
  const createPackage = trpc.packages.create.useMutation();
  const utils = trpc.useUtils();
  const completed = items.filter(item => item.status === "success").length;
  const failed = items.filter(item => item.status === "error").length;
  const lockedWarehouse = batchWarehouseId !== null;
  const warehouseId = batchWarehouseId ?? selection.warehouseId;
  const warehouseReady = !selection.loading && !selection.error && selection.warehouses.some(row => row.id === warehouseId);
  const changeOpen = (next: boolean) => { if (!busy.current) onOpenChange(next); };

  const updateRow = (id: string, patch: Partial<PrealertDraft>) => {
    if (busy.current) return;
    setItems(prev => prev.map(item => item.id === id && item.status !== "success" ? { ...item, ...patch } : item));
  };
  const addRow = () => {
    if (busy.current || lockedWarehouse) return;
    const id = String(++sequence.current);
    setItems(prev => prev.length >= MAX_BATCH_PREALERT_ROWS ? prev : [...prev, { ...emptyDraft(), id, status: "draft" }]);
  };
  const removeRow = (id: string) => {
    if (busy.current || lockedWarehouse) return;
    setItems(prev => prev.length <= 1 ? prev : prev.filter(item => item.id !== id));
  };
  const toggleExpand = (id: string) => setExpandedRows(prev => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  const submitRows = async (onlyId?: string) => {
    if (busy.current || createPackage.isPending) return;
    if (items.length < 1 || items.length > MAX_BATCH_PREALERT_ROWS) {
      toast.error("每次批量預報限 1 至 20 筆，請調整列數後再提交");
      return;
    }
    const pending = items.filter(item => item.status !== "success" && !completedIds.current.has(item.id) && (!onlyId || item.id === onlyId));
    if (!pending.length) return;
    if (!warehouseReady || warehouseId === null) {
      toast.error("請先確認可用的收貨倉庫；可重新讀取倉庫或聯絡客服");
      return;
    }
    // Validate the entire pending set before the first non-atomic create.
    for (const item of pending) {
      const message = prealertDraftError(item);
      if (message) {
        setExpandedRows(prev => new Set([...Array.from(prev), item.id]));
        setItems(prev => prev.map(row => row.id === item.id ? { ...row, status: "error", error: message } : row));
        toast.error(`第 ${items.findIndex(row => row.id === item.id) + 1} 筆：${message}`);
        return;
      }
      if (item.warehouseId !== undefined && item.warehouseId !== warehouseId) {
        toast.error("本批收貨倉庫已固定，請聯絡客服確認後再重試");
        return;
      }
    }
    busy.current = true;
    setSubmitting(true);
    setBatchWarehouseId(warehouseId);
    selection.select(warehouseId);
    let successes = 0;
    let failures = 0;
    try {
      for (const item of pending) {
        setItems(prev => prev.map(row => row.id === item.id ? { ...row, warehouseId, status: "sending", error: undefined } : row));
        try {
          const result = await createPackage.mutateAsync(prealertPayload(item, warehouseId));
          completedIds.current.add(item.id);
          successes++;
          setItems(prev => prev.map(row => row.id === item.id ? { ...row, warehouseId, status: "success", packageId: result.id, error: undefined } : row));
        } catch (error) {
          failures++;
          setItems(prev => prev.map(row => row.id === item.id ? { ...row, warehouseId, status: "error", error: prealertCustomerError(error) } : row));
          setExpandedRows(prev => new Set([...Array.from(prev), item.id]));
        }
      }
      if (successes) {
        // A cache refresh failure must never turn a created row into a retryable failure.
        try { await utils.packages.list.invalidate(); }
        catch { toast.error("預報結果已保留，包裹列表暫時未更新，請稍後重新查看。"); }
      }
      if (failures) toast.error(`本次已完成 ${successes} 筆，另 ${failures} 筆未完成；請查看各筆結果後重試。`);
      else toast.success(`本次已完成 ${successes} 筆預報。`);
    } finally {
      busy.current = false;
      setSubmitting(false);
    }
  };

  return <Dialog open={open} onOpenChange={changeOpen}>
    <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto" onEscapeKeyDown={event => { if (busy.current) event.preventDefault(); }} onInteractOutside={event => { if (busy.current) event.preventDefault(); }}>
      <DialogHeader><DialogTitle className="flex items-center gap-2"><FileText className="h-5 w-5 text-primary" />批量預報包裹</DialogTitle></DialogHeader>
      <form aria-label="批量預報表單" onSubmit={event => { event.preventDefault(); void submitRows(); }} className="space-y-4">
        <PrealertSteps />
        <PrealertWarehouseField selection={selection} disabled={submitting || lockedWarehouse} memberNo={user?.memberNo} />
        {lockedWarehouse && <p className="text-sm text-amber-800">本批收貨倉庫已固定；未完成的資料會保留，重試不會再送出已完成的包裹。</p>}
        {lockedWarehouse && !warehouseReady && !selection.loading && <Button type="button" variant="outline" onClick={() => { void selection.refetch(); }} disabled={submitting}>更新本批倉庫狀態</Button>}
        <p className="text-sm text-muted-foreground">一次最多 20 筆，每筆均須商品名稱與至少 1 張照片。收起或關閉不會清除本次結果與未完成資料。</p>
        <p role="status" className="rounded-xl border p-3 text-sm" style={{ backgroundColor: BRAND_PALETTE.creamSoft }}>已完成 {completed} 筆，另 {items.length - completed} 筆未完成{failed > 0 ? `（${failed} 筆需確認）` : ""}。</p>
        {items.map((item, index) => {
          const success = item.status === "success";
          const expanded = expandedRows.has(item.id);
          return <section key={item.id} aria-label={`第 ${index + 1} 筆預報`} data-row-id={item.id} className="rounded-xl border bg-white p-3 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-semibold">第 {index + 1} 筆 · {success ? "已完成，不會重送" : item.status === "sending" ? "提交中…" : item.status === "error" ? "未完成" : "待提交"}</p>
              <div className="flex gap-1">
                <Button type="button" variant="ghost" size="sm" onClick={() => toggleExpand(item.id)} aria-label={`第 ${index + 1} 筆${expanded ? "收起" : "展開"}`}>{expanded ? "收起" : "展開"}</Button>
                <Button type="button" variant="ghost" size="icon" aria-label={`刪除第 ${index + 1} 筆`} onClick={() => removeRow(item.id)} disabled={submitting || lockedWarehouse || items.length <= 1}><Trash2 className="h-4 w-4" /></Button>
              </div>
            </div>
            <fieldset disabled={submitting || success} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_5rem] gap-2">
                <Input aria-label={`第 ${index + 1} 筆商品名稱`} placeholder="商品名稱 *" required maxLength={256} value={item.productName} onChange={event => updateRow(item.id, { productName: event.target.value })} />
                <Input aria-label={`第 ${index + 1} 筆物流編號`} placeholder="物流編號 (選填)" maxLength={128} value={item.trackingNumber} onChange={event => updateRow(item.id, { trackingNumber: event.target.value })} />
                <Input aria-label={`第 ${index + 1} 筆數量`} type="number" min={1} step={1} value={item.quantity} onChange={event => updateRow(item.id, { quantity: Number(event.target.value) })} />
              </div>
              {expanded && <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div><Label>商品型號 (電器類必填)</Label><Input aria-label={`第 ${index + 1} 筆商品型號`} maxLength={128} value={item.modelNumber} onChange={event => updateRow(item.id, { modelNumber: event.target.value })} /></div>
                <div><Label>商品規格 (電器類必填)</Label><Input aria-label={`第 ${index + 1} 筆商品規格`} maxLength={256} value={item.spec} onChange={event => updateRow(item.id, { spec: event.target.value })} /></div>
                <div className="sm:col-span-2"><Label>商品購買連結 (電器類報關必填)</Label><Input aria-label={`第 ${index + 1} 筆商品連結`} type="url" maxLength={512} value={item.productUrl} onChange={event => updateRow(item.id, { productUrl: event.target.value })} /></div>
                <div className="sm:col-span-2">{success ? <div className="flex gap-2">{item.productImages.map((url, photo) => <img key={url} src={url} alt={`第 ${index + 1} 筆商品照片 ${photo + 1}`} className="h-20 w-20 rounded-lg object-cover" />)}</div> : <ImageUpload value={item.productImages} onChange={productImages => updateRow(item.id, { productImages })} maxFiles={3} label={`第 ${index + 1} 筆商品照片（必填）`} />}</div>
                <div className="sm:col-span-2"><Label>備註</Label><Input aria-label={`第 ${index + 1} 筆備註`} maxLength={500} value={item.note} onChange={event => updateRow(item.id, { note: event.target.value })} /></div>
              </div>}
            </fieldset>
            {item.error && <p role="alert" className="text-sm text-destructive">{item.error}</p>}
            {item.status === "error" && <Button type="button" variant="outline" disabled={submitting || !warehouseReady} onClick={() => { void submitRows(item.id); }}>重試第 {index + 1} 筆</Button>}
          </section>;
        })}
        <Button type="button" variant="outline" onClick={addRow} disabled={submitting || lockedWarehouse || items.length >= MAX_BATCH_PREALERT_ROWS} className="w-full gap-1"><Plus className="h-4 w-4" />新增一行</Button>
        {items.length >= MAX_BATCH_PREALERT_ROWS && <p className="text-sm text-amber-800">已達每次 20 筆上限，請完成本次預報後另開一批。</p>}
        <details className="rounded-xl border p-3"><summary className="cursor-pointer text-sm font-medium">查看外箱量測說明（預報不用填尺寸）</summary><div className="mt-3"><MeasurementGuide kind="furniture" /></div></details>
        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" disabled={submitting} onClick={() => changeOpen(false)}>關閉並保留</Button>
          {completed === items.length && <Button type="button" variant="outline" disabled={submitting} onClick={() => {
            if (busy.current) return;
            setItems([1, 2, 3].map(() => ({ ...emptyDraft(), id: String(++sequence.current), status: "draft" })));
            setExpandedRows(new Set());
            setBatchWarehouseId(null);
            completedIds.current = new Set();
          }}>另開新一批</Button>}
          <Button type="submit" disabled={submitting || !warehouseReady || completed === items.length} className="gap-2">{submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}{lockedWarehouse ? "提交未完成列" : `提交 (${items.length} 個)`}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}

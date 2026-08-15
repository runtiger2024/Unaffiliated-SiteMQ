import { useState } from "react";
import { trpc } from "@/lib/trpc";
import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import {
  FileText, Search, Ban, Receipt, RefreshCw, Plus, ChevronDown, ChevronRight,
  AlertCircle, CheckCircle2, XCircle, Clock, TrendingUp, DollarSign, AlertTriangle,
} from "lucide-react";

import { INVOICE_STATUS_MAP as STATUS_MAP } from "@/lib/statusMaps";
import { PaginationBar } from "@/components/StatusBadge";
import { formatDate, formatDateShort, formatCurrency } from "@/lib/format";

// ─── 折讓明細行 ───
interface AllowanceItem {
  description: string;
  quantity: number;
  unitPrice: number;
  amount: number;
}

// ─── 統計卡片 ───
function InvoiceStatsCards() {
  const { data: stats, isError, error, refetch } = trpc.admin.invoices.stats.useQuery();
  if (isError) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center gap-3 py-6 text-center">
          <AlertCircle className="h-8 w-8 text-destructive/70" />
          <div>
            <p className="text-sm font-medium">發票統計載入失敗</p>
            <p className="mt-1 text-xs text-muted-foreground">
              {error.message || "暫時無法取得發票統計，請稍後再試。"}
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={() => void refetch()}>
            <RefreshCw className="mr-1.5 h-3.5 w-3.5" />重新載入
          </Button>
        </CardContent>
      </Card>
    );
  }
  if (!stats) return null;
  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
      <Card>
        <CardContent className="p-4">
          <div className="flex items-center gap-2 mb-1">
            <CheckCircle2 className="w-4 h-4 text-green-500" />
            <span className="text-xs text-muted-foreground">已開立</span>
          </div>
          <p className="text-2xl font-bold text-green-600">{stats.issued.toLocaleString()}</p>
        </CardContent>
      </Card>
      <Card>
        <CardContent className="p-4">
          <div className="flex items-center gap-2 mb-1">
            <AlertCircle className="w-4 h-4 text-red-500" />
            <span className="text-xs text-muted-foreground">開立失敗</span>
          </div>
          <p className="text-2xl font-bold text-red-600">{stats.error.toLocaleString()}</p>
        </CardContent>
      </Card>
      <Card>
        <CardContent className="p-4">
          <div className="flex items-center gap-2 mb-1">
            <TrendingUp className="w-4 h-4 text-blue-500" />
            <span className="text-xs text-muted-foreground">本月開立</span>
          </div>
          <p className="text-2xl font-bold">{stats.monthCount.toLocaleString()}</p>
          <p className="text-xs text-muted-foreground">NT$ {stats.monthAmount.toLocaleString()}</p>
        </CardContent>
      </Card>
      <Card>
        <CardContent className="p-4">
          <div className="flex items-center gap-2 mb-1">
            <DollarSign className="w-4 h-4 text-purple-500" />
            <span className="text-xs text-muted-foreground">累計金額</span>
          </div>
          <p className="text-2xl font-bold">NT$ {stats.totalAmount.toLocaleString()}</p>
        </CardContent>
      </Card>
    </div>
  );
}

// ─── 折讓明細編輯 ───
function AllowanceItemsEditor({ items, onChange }: {
  items: AllowanceItem[];
  onChange: (items: AllowanceItem[]) => void;
}) {
  const addItem = () => onChange([...items, { description: "", quantity: 1, unitPrice: 0, amount: 0 }]);
  const removeItem = (idx: number) => onChange(items.filter((_, i) => i !== idx));
  const updateItem = (idx: number, field: keyof AllowanceItem, value: string | number) => {
    const updated = [...items];
    updated[idx] = { ...updated[idx], [field]: value };
    if (field === "quantity" || field === "unitPrice") {
      updated[idx].amount = updated[idx].quantity * updated[idx].unitPrice;
    }
    onChange(updated);
  };
  return (
    <div className="space-y-2">
      {items.map((item, idx) => (
        <div key={idx} className="grid grid-cols-12 gap-1 items-center">
          <Input className="col-span-4" placeholder="品項說明" value={item.description}
            onChange={(e) => updateItem(idx, "description", e.target.value)} />
          <Input className="col-span-2" type="number" placeholder="數量" value={item.quantity}
            onChange={(e) => updateItem(idx, "quantity", Number(e.target.value))} />
          <Input className="col-span-2" type="number" placeholder="單價" value={item.unitPrice}
            onChange={(e) => updateItem(idx, "unitPrice", Number(e.target.value))} />
          <Input className="col-span-2" type="number" placeholder="金額" value={item.amount}
            onChange={(e) => updateItem(idx, "amount", Number(e.target.value))} />
          <Button variant="ghost" size="sm" className="col-span-2" onClick={() => removeItem(idx)}>
            <XCircle className="w-4 h-4 text-destructive" />
          </Button>
        </div>
      ))}
      <Button variant="outline" size="sm" onClick={addItem}>
        <Plus className="w-3 h-3 mr-1" /> 新增品項
      </Button>
    </div>
  );
}

export default function AdminInvoices() {
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [expandedId, setExpandedId] = useState<number | null>(null);

  // Dialogs
  const [voidDialog, setVoidDialog] = useState<{ open: boolean; id: number | null; invoiceNumber?: string }>({ open: false, id: null });
  const [voidReason, setVoidReason] = useState("");
  const [allowanceDialog, setAllowanceDialog] = useState<{ open: boolean; id: number | null; invoiceNumber?: string; totalAmount?: number }>({ open: false, id: null });
  const [allowanceItems, setAllowanceItems] = useState<AllowanceItem[]>([{ description: "", quantity: 1, unitPrice: 0, amount: 0 }]);
  const [allowanceReason, setAllowanceReason] = useState("");
  const [issueDialog, setIssueDialog] = useState(false);
  const [issueForm, setIssueForm] = useState({
    orderId: "", buyerIdentifier: "", buyerName: "", buyerEmail: "",
    description: "", amount: "", mainRemark: "",
  });

  const utils = trpc.useUtils();
  const { data: result, isLoading, isError, error, refetch } = trpc.admin.invoices.list.useQuery({
    page, limit: 20,
    status: statusFilter === "all" ? undefined : statusFilter,
    search: search || undefined,
  });

  // Allowances for expanded invoice
  const { data: allowancesData } = trpc.admin.invoices.allowances.useQuery(
    { invoiceId: expandedId! },
    { enabled: !!expandedId }
  );

  const voidMutation = trpc.admin.invoices.void.useMutation({
    onSuccess: () => {
      toast.success("發票已作廢");
      setVoidDialog({ open: false, id: null });
      setVoidReason("");
      utils.admin.invoices.list.invalidate();
      utils.admin.invoices.stats.invalidate();
    },
    onError: (err) => toast.error(err.message),
  });

  const allowanceMutation = trpc.admin.invoices.allowance.useMutation({
    onSuccess: (data) => {
      toast.success(`折讓已開立，折讓號：${data.allowanceNumber}`);
      setAllowanceDialog({ open: false, id: null });
      setAllowanceItems([{ description: "", quantity: 1, unitPrice: 0, amount: 0 }]);
      setAllowanceReason("");
      utils.admin.invoices.list.invalidate();
      utils.admin.invoices.stats.invalidate();
      if (expandedId) utils.admin.invoices.allowances.invalidate({ invoiceId: expandedId });
    },
    onError: (err) => toast.error(err.message),
  });

  const retryMutation = trpc.admin.invoices.retry.useMutation({
    onSuccess: (data) => {
      toast.success(`重試成功！發票號：${data.invoiceNumber}`);
      utils.admin.invoices.list.invalidate();
      utils.admin.invoices.stats.invalidate();
    },
    onError: (err) => toast.error(err.message),
  });

  const issueMutation = trpc.admin.invoices.issue.useMutation({
    onSuccess: (data) => {
      toast.success(`發票開立成功！發票號：${data.invoiceNumber}`);
      setIssueDialog(false);
      setIssueForm({ orderId: "", buyerIdentifier: "", buyerName: "", buyerEmail: "", description: "", amount: "", mainRemark: "" });
      utils.admin.invoices.list.invalidate();
      utils.admin.invoices.stats.invalidate();
    },
    onError: (err) => toast.error(err.message),
  });

  const invoices = result?.data || [];
  const total = result?.total || 0;

  const handleIssueSubmit = () => {
    const amt = Number(issueForm.amount);
    if (!issueForm.orderId || !amt) {
      toast.error("請填寫訂單編號和金額");
      return;
    }
    issueMutation.mutate({
      orderId: issueForm.orderId,
      buyerIdentifier: issueForm.buyerIdentifier || "",
      buyerName: issueForm.buyerName || "",
      buyerEmail: issueForm.buyerEmail || "",
      mainRemark: issueForm.mainRemark || "",
      items: [{ description: "理貨費", quantity: 1, unitPrice: amt, amount: amt }],
    });
  };

  const openAllowanceDialog = (inv: any) => {
    setAllowanceDialog({ open: true, id: inv.id, invoiceNumber: inv.invoiceNumber, totalAmount: Number(inv.totalAmount) });
    setAllowanceItems([{ description: "折讓", quantity: 1, unitPrice: Number(inv.totalAmount), amount: Number(inv.totalAmount) }]);
    setAllowanceReason("");
  };

  return (
    <AdminDashboardLayout>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold">發票管理</h1>
            <p className="text-muted-foreground mt-1">管理電子發票開立、作廢、折讓</p>
          </div>
          <Button onClick={() => setIssueDialog(true)}>
            <Plus className="w-4 h-4 mr-2" /> 手動開立發票
          </Button>
        </div>

        {/* Stats */}
        <InvoiceStatsCards />

        {/* Filters */}
        <div className="flex flex-wrap gap-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              placeholder="搜尋發票號碼、訂單編號..."
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              className="pl-9"
            />
          </div>
          <Select value={statusFilter} onValueChange={(v) => { setStatusFilter(v); setPage(1); }}>
            <SelectTrigger className="w-[150px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">全部狀態</SelectItem>
              <SelectItem value="issued">已開立</SelectItem>
              <SelectItem value="voided">已作廢</SelectItem>
              <SelectItem value="allowance">已折讓</SelectItem>
              <SelectItem value="error">開立失敗</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {/* Invoice List */}
        {isLoading ? (
          <div className="text-center py-12 text-muted-foreground">載入中...</div>
        ) : isError ? (
          <Card>
            <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
              <FileText className="h-10 w-10 text-destructive/70" />
              <div>
                <p className="font-medium">發票紀錄載入失敗</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {error.message || "暫時無法取得發票紀錄，請稍後再試。"}
                </p>
              </div>
              <Button variant="outline" size="sm" onClick={() => void refetch()}>
                <RefreshCw className="mr-1.5 h-3.5 w-3.5" />重新載入
              </Button>
            </CardContent>
          </Card>
        ) : invoices.length === 0 ? (
          <Card>
            <CardContent className="py-12 text-center text-muted-foreground">
              <FileText className="w-12 h-12 mx-auto mb-3 opacity-50" />
              <p>尚無發票紀錄</p>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-2">
            {invoices.map((inv: any) => {
              const isExpanded = expandedId === inv.id;
              return (
                <Card key={inv.id} className={inv.status === "error" ? "border-red-200 dark:border-red-900" : ""}>
                  <CardContent className="p-0">
                    {/* Main Row */}
                    <div className="p-4 flex items-center justify-between gap-3">
                      <button
                        className="flex items-center gap-2 text-left flex-shrink-0"
                        onClick={() => setExpandedId(isExpanded ? null : inv.id)}
                      >
                        {isExpanded
                          ? <ChevronDown className="w-4 h-4 text-muted-foreground" />
                          : <ChevronRight className="w-4 h-4 text-muted-foreground" />
                        }
                      </button>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono font-semibold text-sm">
                            {inv.invoiceNumber || "未開立"}
                          </span>
                          <Badge variant={STATUS_MAP[inv.status]?.variant || "outline"} className="text-xs">
                            {STATUS_MAP[inv.status]?.label || inv.status}
                          </Badge>
                          {inv.randomNumber && (
                            <span className="text-xs text-muted-foreground">亂碼：{inv.randomNumber}</span>
                          )}
                        </div>
                        <p className="text-sm text-muted-foreground mt-0.5 truncate">
                          訂單：{inv.orderId}
                          {inv.buyerName && ` · ${inv.buyerName}`}
                          {inv.buyerIdentifier && inv.buyerIdentifier !== "0000000000" && ` · 統編：${inv.buyerIdentifier}`}
                        </p>
                        {inv.invoiceDate && (
                          <p className="text-xs text-muted-foreground">{formatDateShort(inv.invoiceDate)}</p>
                        )}
                        {/* Error message */}
                        {inv.status === "error" && inv.errorMessage && (
                          <div className="flex items-start gap-1.5 mt-1.5 p-2 rounded bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900">
                            <AlertTriangle className="w-3.5 h-3.5 text-red-500 flex-shrink-0 mt-0.5" />
                            <p className="text-xs text-red-700 dark:text-red-400 break-all">{inv.errorMessage}</p>
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-2 flex-shrink-0">
                        <span className="font-bold">NT$ {Number(inv.totalAmount).toLocaleString()}</span>
                        {inv.status === "error" && (
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={retryMutation.isPending}
                            onClick={() => retryMutation.mutate({ id: inv.id })}
                          >
                            <RefreshCw className={`w-3 h-3 mr-1 ${retryMutation.isPending ? "animate-spin" : ""}`} />
                            重試
                          </Button>
                        )}
                        {inv.status === "issued" && (
                          <>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => setVoidDialog({ open: true, id: inv.id, invoiceNumber: inv.invoiceNumber })}
                            >
                              <Ban className="w-3 h-3 mr-1" /> 作廢
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => openAllowanceDialog(inv)}
                            >
                              <Receipt className="w-3 h-3 mr-1" /> 折讓
                            </Button>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Expanded Details */}
                    {isExpanded && (
                      <div className="border-t px-4 py-3 bg-muted/30 space-y-3">
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
                          <div>
                            <p className="text-xs text-muted-foreground">稅額</p>
                            <p>NT$ {Number(inv.taxAmount).toLocaleString()}</p>
                          </div>
                          <div>
                            <p className="text-xs text-muted-foreground">未稅金額</p>
                            <p>NT$ {Number(inv.salesAmount).toLocaleString()}</p>
                          </div>
                          <div>
                            <p className="text-xs text-muted-foreground">買受人 Email</p>
                            <p className="truncate">{inv.buyerEmail || "-"}</p>
                          </div>
                          <div>
                            <p className="text-xs text-muted-foreground">載具類型</p>
                            <p>{inv.carrierType ? `類型 ${inv.carrierType}` : "無載具"}</p>
                          </div>
                        </div>
                        {/* Items */}
                        {inv.items && inv.items.length > 0 && (
                          <div>
                            <p className="text-xs font-medium text-muted-foreground mb-1">品項明細</p>
                            <div className="space-y-1">
                              {inv.items.map((item: any, idx: number) => (
                                <div key={idx} className="flex justify-between text-sm">
                                  <span>{item.description} × {item.quantity}</span>
                                  <span>NT$ {Number(item.amount).toLocaleString()}</span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                        {/* Allowances */}
                        {allowancesData && allowancesData.length > 0 && (
                          <div>
                            <p className="text-xs font-medium text-muted-foreground mb-1">折讓記錄</p>
                            {allowancesData.map((a: any) => (
                              <div key={a.id} className="flex justify-between text-sm py-1 border-b last:border-0">
                                <span className="text-muted-foreground">
                                  {a.allowanceNumber || "折讓號待取得"} · {a.reason || "-"}
                                </span>
                                <span className="text-red-600">-NT$ {Number(a.amount).toLocaleString()}</span>
                              </div>
                            ))}
                          </div>
                        )}
                        {/* Amego Response (for debugging) */}
                        {inv.status === "error" && inv.amegoResponse && (
                          <details className="text-xs">
                            <summary className="cursor-pointer text-muted-foreground hover:text-foreground">API 回應詳情</summary>
                            <pre className="mt-1 p-2 bg-muted rounded overflow-auto max-h-32 text-xs">
                              {JSON.stringify(inv.amegoResponse, null, 2)}
                            </pre>
                          </details>
                        )}
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}

        <PaginationBar page={page} total={total} limit={20} onPageChange={setPage} />
      </div>

      {/* ─── 作廢 Dialog ─── */}
      <Dialog open={voidDialog.open} onOpenChange={(o) => setVoidDialog({ open: o, id: o ? voidDialog.id : null })}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>作廢發票</DialogTitle>
            <DialogDescription>
              確認作廢發票 <span className="font-mono font-semibold">{voidDialog.invoiceNumber}</span>？此操作不可復原。
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label>作廢原因 <span className="text-destructive">*</span></Label>
            <Textarea
              placeholder="請填寫作廢原因..."
              value={voidReason}
              onChange={(e) => setVoidReason(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setVoidDialog({ open: false, id: null })}>取消</Button>
            <Button
              variant="destructive"
              disabled={!voidReason || voidMutation.isPending}
              onClick={() => voidDialog.id && voidMutation.mutate({ id: voidDialog.id, reason: voidReason })}
            >
              {voidMutation.isPending ? "處理中..." : "確認作廢"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ─── 折讓 Dialog ─── */}
      <Dialog open={allowanceDialog.open} onOpenChange={(o) => setAllowanceDialog({ open: o, id: o ? allowanceDialog.id : null })}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>開立折讓</DialogTitle>
            <DialogDescription>
              針對發票 <span className="font-mono font-semibold">{allowanceDialog.invoiceNumber}</span> 開立折讓。
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label className="mb-2 block">折讓品項 <span className="text-destructive">*</span></Label>
              <div className="grid grid-cols-12 gap-1 mb-1 text-xs text-muted-foreground px-1">
                <span className="col-span-4">說明</span>
                <span className="col-span-2">數量</span>
                <span className="col-span-2">單價</span>
                <span className="col-span-2">金額</span>
                <span className="col-span-2"></span>
              </div>
              <AllowanceItemsEditor items={allowanceItems} onChange={setAllowanceItems} />
              <p className="text-sm text-right mt-2 font-semibold">
                折讓總計：NT$ {allowanceItems.reduce((s, i) => s + i.amount, 0).toLocaleString()}
              </p>
            </div>
            <div>
              <Label className="mb-1 block">折讓原因 <span className="text-destructive">*</span></Label>
              <Textarea
                placeholder="請填寫折讓原因..."
                value={allowanceReason}
                onChange={(e) => setAllowanceReason(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAllowanceDialog({ open: false, id: null })}>取消</Button>
            <Button
              disabled={allowanceItems.every(i => !i.description || !i.amount) || !allowanceReason || allowanceMutation.isPending}
              onClick={() => allowanceDialog.id && allowanceMutation.mutate({
                invoiceId: allowanceDialog.id,
                items: allowanceItems.filter(i => i.description && i.amount > 0),
                reason: allowanceReason,
              })}
            >
              {allowanceMutation.isPending ? "處理中..." : "確認開立折讓"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ─── 手動開立 Dialog ─── */}
      <Dialog open={issueDialog} onOpenChange={setIssueDialog}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>手動開立發票</DialogTitle>
            <DialogDescription>填寫發票資訊，直接呼叫光茂 API 開立電子發票。</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="mb-1 block">訂單編號 <span className="text-destructive">*</span></Label>
                <Input
                  placeholder="例：MANUAL-20260325-001"
                  value={issueForm.orderId}
                  onChange={(e) => setIssueForm(f => ({ ...f, orderId: e.target.value }))}
                />
              </div>
              <div>
                <Label className="mb-1 block">金額 <span className="text-destructive">*</span></Label>
                <Input
                  type="number"
                  placeholder="0"
                  value={issueForm.amount}
                  onChange={(e) => setIssueForm(f => ({ ...f, amount: e.target.value }))}
                />
              </div>
            </div>
            <div>
              <Label className="mb-1 block">品項說明 <span className="text-destructive">*</span></Label>
              <div className="px-3 py-2 border border-input rounded-md bg-muted text-sm">
                理貨費
              </div>
              <input type="hidden" value="理貨費" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="mb-1 block">統一編號（選填）</Label>
                <Input
                  placeholder="8 碼統編"
                  value={issueForm.buyerIdentifier}
                  onChange={(e) => setIssueForm(f => ({ ...f, buyerIdentifier: e.target.value }))}
                />
              </div>
              <div>
                <Label className="mb-1 block">買受人名稱（選填）</Label>
                <Input
                  placeholder="消費者"
                  value={issueForm.buyerName}
                  onChange={(e) => setIssueForm(f => ({ ...f, buyerName: e.target.value }))}
                />
              </div>
            </div>
            <div>
              <Label className="mb-1 block">買受人 Email（選填）</Label>
              <Input
                type="email"
                placeholder="用於寄送發票通知"
                value={issueForm.buyerEmail}
                onChange={(e) => setIssueForm(f => ({ ...f, buyerEmail: e.target.value }))}
              />
            </div>
            <div>
              <Label className="mb-1 block">備註（選填）</Label>
              <Input
                placeholder="發票備註"
                value={issueForm.mainRemark}
                onChange={(e) => setIssueForm(f => ({ ...f, mainRemark: e.target.value }))}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIssueDialog(false)}>取消</Button>
            <Button
              disabled={!issueForm.orderId || !issueForm.amount || issueMutation.isPending}
              onClick={handleIssueSubmit}
            >
              {issueMutation.isPending ? "開立中..." : "確認開立"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AdminDashboardLayout>
  );
}

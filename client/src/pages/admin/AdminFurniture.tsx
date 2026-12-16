import { UiText } from "@/components/UiText";
import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogClose } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sofa, Loader2, Edit, Search, ChevronDown, ChevronUp, ExternalLink, ImageIcon, ZoomIn } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { FURNITURE_STATUS_MAP as STATUS_MAP } from "@/lib/statusMaps";
import { PaginationBar } from "@/components/StatusBadge";
import { formatDate, formatDateShort } from "@/lib/format";

export default function AdminFurniture() {
  return <AdminDashboardLayout><AdminFurnitureContent /></AdminDashboardLayout>;
}

function AdminFurnitureContent() {
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState<string | undefined>();
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [editItem, setEditItem] = useState<any>(null);
  const [editForm, setEditForm] = useState({ status: "", adminRemark: "", quotedPrice: "" });
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);
  const utils = trpc.useUtils();

  const { data, isLoading } = trpc.admin.furnitureOrders.list.useQuery({
    page, limit: 20, status: statusFilter, search: search || undefined
  });

  const updateMutation = trpc.admin.furnitureOrders.update.useMutation({
    onSuccess: () => {
      toast.success("訂單已更新");
      setEditItem(null);
      utils.admin.furnitureOrders.list.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });

  const handleSearch = () => { setSearch(searchInput); setPage(1); };

  const items = (data)?.data ?? [];
  const total = (data)?.total ?? 0;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold tracking-tight">傢俱訂單管理</h1>
        <p className="text-muted-foreground"><UiText id="copy.726e47bee23755aa3a59" fallback={"管理用戶的傢俱代購需求，更新狀態與報價"} /></p>
      </div>

      {/* Search */}
      <div className="flex gap-2">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="搜尋用戶姓名、會員編號、商品名、工廠..."
            className="pl-8"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleSearch()}
          />
        </div>
        <Button variant="outline" onClick={handleSearch}>搜尋</Button>
        {search && <Button variant="ghost" onClick={() => { setSearch(""); setSearchInput(""); setPage(1); }}>清除</Button>}
      </div>

      {/* Status Filter */}
      <div className="flex gap-2 flex-wrap">
        <Button variant={!statusFilter ? "default" : "outline"} size="sm" onClick={() => { setStatusFilter(undefined); setPage(1); }}>全部</Button>
        {Object.entries(STATUS_MAP).map(([key, { label }]) => (
          <Button key={key} variant={statusFilter === key ? "default" : "outline"} size="sm" onClick={() => { setStatusFilter(key); setPage(1); }}>{label}</Button>
        ))}
      </div>

      {/* Table */}
      {isLoading ? (
        <div className="flex justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
      ) : items.length > 0 ? (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50">
              <tr className="border-b text-left">
                <th className="px-3 py-2.5 font-medium text-muted-foreground w-8"></th>
                <th className="px-3 py-2.5 font-medium text-muted-foreground">商品名</th>
                <th className="px-3 py-2.5 font-medium text-muted-foreground">用戶</th>
                <th className="px-3 py-2.5 font-medium text-muted-foreground">數量</th>
                <th className="px-3 py-2.5 font-medium text-muted-foreground">預算 (TWD)</th>
                <th className="px-3 py-2.5 font-medium text-muted-foreground">報價 (TWD)</th>
                <th className="px-3 py-2.5 font-medium text-muted-foreground">狀態</th>
                <th className="px-3 py-2.5 font-medium text-muted-foreground">時間</th>
                <th className="px-3 py-2.5 font-medium text-muted-foreground">操作</th>
              </tr>
            </thead>
            <tbody>
              {items.map((o: any) => (
                <>
                  <tr
                    key={o.id}
                    className={`border-b hover:bg-muted/30 transition-colors cursor-pointer ${expandedId === o.id ? "bg-muted/20" : ""}`}
                    onClick={() => setExpandedId(expandedId === o.id ? null : o.id)}
                  >
                    <td className="px-3 py-3 text-muted-foreground">
                      {expandedId === o.id ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                    </td>
                    <td className="px-3 py-3">
                      <div className="font-medium">{o.productName}</div>
                      <div className="text-xs text-muted-foreground">{o.factoryName}</div>
                    </td>
                    <td className="px-3 py-3">
                      <div className="text-sm">{o.userName ?? "—"}</div>
                      {o.memberNo && <div className="text-xs text-muted-foreground font-mono">{o.memberNo}</div>}
                    </td>
                    <td className="px-3 py-3">{o.quantity}</td>
                    <td className="px-3 py-3 text-sm">
                      NT$ {Number(o.totalAmountTWD).toLocaleString()}
                      <div className="text-xs text-muted-foreground">¥{Number(o.priceRMB).toLocaleString()} × {o.exchangeRate}</div>
                    </td>
                    <td className="px-3 py-3">
                      {o.quotedPrice ? (
                        <span className="font-semibold text-green-700">NT$ {Number(o.quotedPrice).toLocaleString()}</span>
                      ) : (
                        <span className="text-muted-foreground/50 text-xs">待報價</span>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${STATUS_MAP[o.status]?.color ?? "bg-gray-100 text-gray-700"}`}>
                        {STATUS_MAP[o.status]?.label ?? o.status}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-muted-foreground text-xs whitespace-nowrap">{formatDateShort(o.createdAt)}</td>
                    <td className="px-3 py-3" onClick={(e) => e.stopPropagation()}>
                      <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => {
                        setEditItem(o);
                        setEditForm({ status: o.status, adminRemark: o.adminRemark ?? "", quotedPrice: o.quotedPrice ?? "" });
                      }}><Edit className="h-4 w-4" /></Button>
                    </td>
                  </tr>
                  {/* Expanded Detail Row */}
                  {expandedId === o.id && (
                    <tr key={`${o.id}-detail`} className="border-b bg-muted/10">
                      <td colSpan={9} className="px-6 py-4">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                          <div className="space-y-2">
                            <div className="font-semibold text-muted-foreground text-xs uppercase tracking-wide">訂單詳情</div>
                            <div className="grid grid-cols-2 gap-x-4 gap-y-1.5">
                              <span className="text-muted-foreground">工廠名稱</span>
                              <span>{o.factoryName}</span>
                              <span className="text-muted-foreground">商品名稱</span>
                              <span>{o.productName}</span>
                              <span className="text-muted-foreground">數量</span>
                              <span>{o.quantity}</span>
                              <span className="text-muted-foreground">人民幣單價</span>
                              <span>¥{Number(o.priceRMB).toLocaleString()}</span>
                              <span className="text-muted-foreground">服務費</span>
                              <span>¥{Number(o.serviceFeeRMB).toLocaleString()} ({(o.serviceFeeRate * 100).toFixed(1)}%)</span>
                              <span className="text-muted-foreground">匯率</span>
                              <span>{o.exchangeRate}</span>
                              <span className="text-muted-foreground">預算金額</span>
                              <span className="font-medium">NT$ {Number(o.totalAmountTWD).toLocaleString()}</span>
                              {o.quotedPrice && (
                                <>
                                  <span className="text-muted-foreground">報價金額</span>
                                  <span className="font-semibold text-green-700">NT$ {Number(o.quotedPrice).toLocaleString()}</span>
                                </>
                              )}
                            </div>
                            {o.productUrl && (
                              <a href={o.productUrl} target="_blank" rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-blue-600 hover:underline text-xs mt-1">
                                <ExternalLink className="h-3 w-3" /> 商品連結
                              </a>
                            )}
                          </div>
                          <div className="space-y-2">
                            {o.note && (
                              <div>
                                <div className="font-semibold text-muted-foreground text-xs uppercase tracking-wide mb-1">客戶備註</div>
                                <p className="text-sm bg-muted/50 rounded p-2">{o.note}</p>
                              </div>
                            )}
                            {o.adminRemark && (
                              <div>
                                <div className="font-semibold text-muted-foreground text-xs uppercase tracking-wide mb-1">管理員備註</div>
                                <p className="text-sm bg-amber-50 border border-amber-200 rounded p-2">{o.adminRemark}</p>
                              </div>
                            )}
                            {o.refImageUrl && (
                              <div>
                                <div className="font-semibold text-muted-foreground text-xs uppercase tracking-wide mb-1">參考圖片</div>
                                <button
                                  type="button"
                                  onClick={() => setPreviewImageUrl(o.refImageUrl)}
                                  className="group relative"
                                >
                                  <img
                                    src={o.refImageUrl}
                                    alt="參考圖片"
                                    className="h-24 w-24 object-cover rounded-lg border border-border group-hover:border-primary transition-colors"
                                  />
                                  <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity bg-black/20 rounded-lg">
                                    <ZoomIn className="h-5 w-5 text-white" />
                                  </div>
                                </button>
                              </div>
                            )}
                            {o.invoiceUrl && (
                              <div>
                                <div className="font-semibold text-muted-foreground text-xs uppercase tracking-wide mb-1">發票</div>
                                <a href={o.invoiceUrl} target="_blank" rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-blue-600 hover:underline text-xs">
                                  <ExternalLink className="h-3 w-3" /> 查看發票
                                </a>
                              </div>
                            )}
                            <div className="text-xs text-muted-foreground">
                              建立時間：{formatDate(o.createdAt)} · 更新：{formatDate(o.updatedAt)}
                            </div>
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </>
              ))}
            </tbody>
          </table>
          <div className="px-3 py-2 border-t bg-muted/20">
            <PaginationBar page={page} total={total} limit={20} onPageChange={setPage} />
          </div>
        </div>
      ) : (
        <div className="text-center py-20 border border-dashed rounded-lg">
          <Sofa className="h-12 w-12 text-muted-foreground/30 mx-auto mb-4" />
          <p className="text-muted-foreground">暫無傢俱訂單</p>
        </div>
      )}

      {/* Edit Dialog */}
      <Dialog open={!!editItem} onOpenChange={(o) => !o && setEditItem(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>更新傢俱訂單</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div className="text-sm space-y-0.5">
              <div><span className="text-muted-foreground">商品：</span>{editItem?.productName}</div>
              <div><span className="text-muted-foreground">用戶：</span>{editItem?.userName ?? editItem?.userId}</div>
            </div>
            <div>
              <Label>狀態</Label>
              <Select value={editForm.status} onValueChange={(v) => setEditForm(f => ({ ...f, status: v }))}>
                <SelectTrigger className="mt-1.5"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Object.entries(STATUS_MAP).map(([key, { label }]) => (
                    <SelectItem key={key} value={key}>{label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>報價金額 (NT$)</Label>
              <Input
                className="mt-1.5"
                value={editForm.quotedPrice}
                onChange={(e) => setEditForm(f => ({ ...f, quotedPrice: e.target.value }))}
                type="number"
                placeholder="輸入報價金額..."
              />
            </div>
            <div>
              <Label>管理員備註</Label>
              <Textarea
                className="mt-1.5"
                value={editForm.adminRemark}
                onChange={(e) => setEditForm(f => ({ ...f, adminRemark: e.target.value }))}
                placeholder="輸入備註（會透過 LINE 通知客戶）..."
                rows={3}
              />
            </div>
            <DialogFooter>
              <DialogClose asChild><Button variant="outline">取消</Button></DialogClose>
              <Button onClick={() => {
                updateMutation.mutate({
                  id: editItem.id,
                  status: editForm.status || undefined,
                  quotedPrice: editForm.quotedPrice || undefined,
                  adminNote: editForm.adminRemark || undefined,
                });
              }} disabled={updateMutation.isPending}>
                {updateMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-1" />}更新
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>

      {/* Image Preview Dialog */}
      <Dialog open={previewImageUrl !== null} onOpenChange={(o) => { if (!o) setPreviewImageUrl(null); }}>
        <DialogContent className="max-w-2xl">
          <DialogHeader><DialogTitle className="flex items-center gap-2"><ImageIcon className="h-4 w-4" />參考圖片</DialogTitle></DialogHeader>
          {previewImageUrl && (
            <div className="flex justify-center">
              <img
                src={previewImageUrl}
                alt="參考圖片"
                className="max-h-[70vh] max-w-full object-contain rounded-lg border border-border"
              />
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" asChild>
              <a href={previewImageUrl ?? "#"} target="_blank" rel="noopener noreferrer">在新分頁開啟</a>
            </Button>
            <DialogClose asChild><Button>關閉</Button></DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

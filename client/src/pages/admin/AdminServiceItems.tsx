import { UiText } from "@/components/UiText";
import { formatMoney } from "@/lib/money";
import { useAuth } from '@/_core/hooks/useAuth';
import { TransportProtectionServiceSettings } from '@/components/TransportProtectionServiceSettings';
import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { AdminRuleHelp, useAdminLeaveGuard } from "@/components/admin/AdminWorkspaces";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Wrench, Plus, Loader2, Save, Edit, Trash2, AlertTriangle } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

export default function AdminServiceItems() {
  return <AdminDashboardLayout><ServiceItemsContent /></AdminDashboardLayout>;
}

function ServiceItemsContent() {
  const { user } = useAuth();
  const [showForm, setShowForm] = useState(false);
  const [protectionOpen, setProtectionOpen] = useState(false);
  const [editItem, setEditItem] = useState<any>(null);
  const utils = trpc.useUtils();
  const deleteMutation = trpc.admin.serviceItems.delete.useMutation({
    onSuccess: () => { toast.success("已刪除服務項目"); utils.admin.serviceItems.list.invalidate(); },
    onError: (e) => toast.error(e.message),
  });

  const protection = trpc.transportProtectionService.adminGet.useQuery(undefined, { retry: false, enabled: user?.role === "admin" });
  const protectionReadFailed = user?.role === "admin" && (protection.isLoading || protection.isError || !protection.data || protection.data.invalid === true);
  const protectionItemId = user?.role === "admin" ? protection.data?.serviceItem?.id ?? protection.data?.config?.serviceItemId : undefined;
  const { data: items, isLoading, isError } = trpc.admin.serviceItems.list.useQuery();
  const generalItems = items?.filter((item: any) => item.id !== protectionItemId && item.pricingBasis !== "BASIC_FREIGHT_PERCENTAGE") ?? [];

  return (
    <div className="min-w-0 space-y-6">
      <div hidden={protectionOpen} inert={protectionOpen ? true : undefined} style={protectionOpen ? { display: 'none' } : undefined} className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">附加服務管理</h1>
          <p className="text-muted-foreground"><UiText id="copy.909321e8d7d85f333669" fallback={"管理集運附加服務項目（如加固包裝、拍照驗貨等）"} /></p>
        </div>
        <Button disabled={protectionReadFailed} onClick={() => { if (protectionReadFailed) return; setEditItem(null); setShowForm(true); }}>
          <Plus className="h-4 w-4 mr-1" /> 新增服務
        </Button>
      </div>

      {user?.role === "admin" ? <TransportProtectionServiceSettings workspaceOpen={protectionOpen} onOpen={() => setProtectionOpen(true)} onBack={() => setProtectionOpen(false)} /> : null}

      <div hidden={protectionOpen} inert={protectionOpen ? true : undefined} className="min-w-0 space-y-4">
        <AdminRuleHelp title="客戶提示備註">
          <p><strong>備註提示功能：</strong><UiText id="copy.76040bac0e96c0334df1" fallback={"若某項附加服務的費用需由客戶現場直接支付給司機或師傅（非由本司收取），請在「客戶提示備註」欄位填寫說明，系統會在客戶選擇該服務時以橙色警示框顯示。"} /></p>
        </AdminRuleHelp>
        {protectionReadFailed ? <p role="alert" className="text-sm text-destructive">保障設定尚未確認，一般服務暫時不能新增、編輯或刪除。請先唯讀重新讀取保障設定。</p> : null}
        {deleteMutation.error ? <p role="alert" className="text-sm text-destructive">{deleteMutation.error.message}</p> : null}
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><Wrench className="h-5 w-5" />一般附加服務</CardTitle></CardHeader>
          <CardContent>
            {isLoading ? (
              <div className="flex justify-center py-8"><Loader2 className="h-5 w-5 animate-spin text-primary" /></div>
            ) : isError ? <p role="alert">附加服務讀取失敗，請重新整理後再核對。</p> : !generalItems.length ? (
              <div className="text-center py-8 text-muted-foreground"><UiText id="copy.8e86d9528795935fa13b" fallback={"尚無服務項目，點擊「新增服務」建立第一個服務項目。"} /></div>
            ) : (
              <div className="space-y-3">
                {generalItems.map((item: any) => (
                  <div key={item.id} className="flex min-w-0 flex-wrap items-start gap-4 p-4 border rounded-lg hover:bg-muted/30 transition-colors">
                    <div className="flex-1 min-w-0 basis-48">
                      <div className="flex flex-wrap items-center gap-2 mb-1">
                        <span className="break-words font-medium">{item.name}</span>
                        <Badge variant={item.isActive ? "default" : "secondary"}>{item.isActive ? "已啟用" : "未啟用"}</Badge>
                      </div>
                      <p className="text-sm">收費方式：固定金額 <span className="font-mono font-medium text-primary">NT$ {formatMoney(item.price)}</span></p>
                      {item.description && <p className="break-words text-sm text-muted-foreground">{item.description}</p>}
                      {item.remark && <div className="flex items-start gap-1.5 mt-1.5 bg-amber-50 border border-amber-200 rounded px-2.5 py-1.5"><AlertTriangle className="h-3.5 w-3.5 text-amber-500 mt-0.5 flex-shrink-0" /><p className="break-words text-xs text-amber-800">{item.remark}</p></div>}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button variant="outline" className="min-h-11" disabled={protectionReadFailed} onClick={() => { if (protectionReadFailed || item.id === protectionItemId || item.pricingBasis === "BASIC_FREIGHT_PERCENTAGE") return; setEditItem(item); setShowForm(true); }}><Edit className="h-4 w-4 mr-1" />編輯</Button>
                      <Button variant="ghost" className="min-h-11 text-destructive hover:text-destructive" onClick={() => { if (protectionReadFailed || item.id === protectionItemId || item.pricingBasis === "BASIC_FREIGHT_PERCENTAGE") return; if (confirm(`確定要刪除「${item.name}」嗎？`)) deleteMutation.mutate({ id: item.id }); }} disabled={deleteMutation.isPending || protectionReadFailed}><Trash2 className="h-4 w-4 mr-1" />刪除</Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
      {showForm && (
        <ServiceItemForm item={editItem} blocked={protectionReadFailed || !!editItem && (editItem.id === protectionItemId || editItem.pricingBasis === "BASIC_FREIGHT_PERCENTAGE")} onClose={() => setShowForm(false)} onSaved={() => { setShowForm(false); utils.admin.serviceItems.list.invalidate(); }} />
      )}
    </div>
  );
}

function ServiceItemForm({ item, blocked, onClose, onSaved }: { item: any; blocked: boolean; onClose: () => void; onSaved: () => void }) {
  const initial = { name: item?.name ?? "", price: item?.price ?? 0, description: item?.description ?? "", remark: item?.remark ?? "", isActive: item?.isActive ?? true };
  const [form, setForm] = useState(initial);
  const upsertMutation = trpc.admin.serviceItems.upsert.useMutation({
    onSuccess: () => { toast.success(item ? "服務已更新" : "服務已新增"); onSaved(); },
    onError: (e) => toast.error(e.message),
  });
  const canLeave = useAdminLeaveGuard(JSON.stringify(form) !== JSON.stringify(initial), upsertMutation.isPending);
  const close = () => { if (canLeave()) onClose(); };

  return (
    <Dialog open onOpenChange={open => { if (!open) close(); }}>
      <DialogContent>
        <DialogHeader><DialogTitle>{item ? "編輯服務項目" : "新增服務項目"}</DialogTitle></DialogHeader>
        <div className="space-y-4">
          <div><Label htmlFor="service-name">服務名稱 *</Label><Input id="service-name" value={form.name} onChange={(e) => setForm(f => ({ ...f, name: e.target.value }))} placeholder="例：加固包裝" /></div>
          <div><Label htmlFor="service-price">價格 (NT$) *</Label><Input id="service-price" type="number" value={form.price} onChange={(e) => setForm(f => ({ ...f, price: Number(e.target.value) }))} placeholder="0" /></div>
          <div><Label htmlFor="service-description">描述</Label><Textarea id="service-description" value={form.description} onChange={(e) => setForm(f => ({ ...f, description: e.target.value }))} placeholder="服務說明..." rows={2} /></div>
          <div>
            <Label htmlFor="service-remark" className="flex items-center gap-1.5"><AlertTriangle className="h-3.5 w-3.5 text-amber-500" />客戶提示備註（選填）</Label>
            <Textarea id="service-remark" value={form.remark} onChange={(e) => setForm(f => ({ ...f, remark: e.target.value }))} placeholder="例：此服務費用需由客戶現場直接支付給搬運師傅，本司不代收。" rows={3} />
            <p className="text-xs text-muted-foreground mt-1"><UiText id="copy.ea295d04b1b877964974" fallback={"填寫後，客戶在集運精靈選擇此服務時會看到橙色警示提示。"} /></p>
          </div>
          <div className="flex items-center gap-2"><Switch id="service-active" checked={form.isActive} onCheckedChange={(v) => setForm(f => ({ ...f, isActive: v }))} /><Label htmlFor="service-active">啟用此服務（{form.isActive ? "本次設定為啟用" : "本次設定為停用"}）</Label></div>
          {upsertMutation.error ? <p role="alert" className="text-sm text-destructive">{upsertMutation.error.message}</p> : null}
          {blocked ? <p role="alert" className="text-sm text-destructive">保障資料尚未確認或本項屬比例保障，暫時不能儲存；已保留輸入，請先核對原設定。</p> : null}
        </div>
        <DialogFooter>
          <Button variant="outline" disabled={upsertMutation.isPending} onClick={close}>取消</Button>
          <Button onClick={() => { if (blocked || upsertMutation.isPending) return; upsertMutation.mutate({ ...(item?.id ? { id: item.id } : {}), name: form.name, price: form.price, description: form.description || undefined, remark: form.remark || undefined, isActive: form.isActive }); }} disabled={blocked || !form.name || upsertMutation.isPending}>
            {upsertMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-1" />}<Save className="h-4 w-4 mr-1" />{item ? "更新" : "新增"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

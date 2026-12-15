import { formatMoney } from "@/lib/money";
import { useAuth } from '@/_core/hooks/useAuth';
import { TransportProtectionServiceSettings } from '@/components/TransportProtectionServiceSettings';
import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Wrench, Plus, Loader2, Save, Edit, DollarSign, Trash2, AlertTriangle } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

export default function AdminServiceItems() {
  return <AdminDashboardLayout><ServiceItemsContent /></AdminDashboardLayout>;
}

function ServiceItemsContent() {
  const { user } = useAuth();
  const [showForm, setShowForm] = useState(false);
  const [editItem, setEditItem] = useState<any>(null);
  const utils = trpc.useUtils();
  const deleteMutation = trpc.admin.serviceItems.delete.useMutation({
    onSuccess: () => { toast.success("已刪除服務項目"); utils.admin.serviceItems.list.invalidate(); },
    onError: (e) => toast.error(e.message),
  });

  const protection = trpc.transportProtectionService.adminGet.useQuery(undefined, { retry: false, enabled: user?.role === "admin" });
  const protectionReadFailed = user?.role === "admin" && (protection.isLoading || protection.isError || !protection.data || protection.data.invalid === true);
  const protectionItemId = user?.role === "admin" ? protection.data?.serviceItem?.id ?? protection.data?.config?.serviceItemId : undefined;
  const { data: items, isLoading } = trpc.admin.serviceItems.list.useQuery();

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">服務項目管理</h1>
          <p className="text-muted-foreground">管理集運附加服務項目（如加固包裝、拍照驗貨等）</p>
        </div>
        <Button disabled={protectionReadFailed} onClick={() => { if (protectionReadFailed) return; setEditItem(null); setShowForm(true); }}>
          <Plus className="h-4 w-4 mr-1" /> 新增服務
        </Button>
      </div>

      {user?.role === "admin" ? <TransportProtectionServiceSettings /> : null}
      {/* Remark hint */}
      <div className="flex items-start gap-2 bg-amber-50 border border-amber-200 rounded-lg px-4 py-3">
        <AlertTriangle className="h-4 w-4 text-amber-500 mt-0.5 flex-shrink-0" />
        <p className="text-sm text-amber-800">
          <strong>備註提示功能：</strong>若某項附加服務的費用需由客戶現場直接支付給司機或師傅（非由本司收取），請在「客戶提示備註」欄位填寫說明，系統會在客戶選擇該服務時以橙色警示框顯示。
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Wrench className="h-5 w-5" />
            服務項目列表
          </CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="flex justify-center py-8"><Loader2 className="h-5 w-5 animate-spin text-primary" /></div>
          ) : !(items)?.length ? (
            <div className="text-center py-8 text-muted-foreground">
              尚無服務項目，點擊「新增服務」建立第一個服務項目。
            </div>
          ) : (
            <div className="space-y-3">
              {(items).filter((item: any) => item.id !== protectionItemId && item.pricingBasis !== "BASIC_FREIGHT_PERCENTAGE").map((item: any) => (
                <div key={item.id} className="flex items-start gap-4 p-4 border rounded-lg hover:bg-muted/30 transition-colors">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="font-medium">{item.name}</span>
                      <Badge variant={item.isActive ? "default" : "secondary"}>
                        {item.isActive ? "啟用" : "停用"}
                      </Badge>
                    </div>
                    {item.description && (
                      <p className="text-sm text-muted-foreground">{item.description}</p>
                    )}
                    {item.remark && (
                      <div className="flex items-start gap-1.5 mt-1.5 bg-amber-50 border border-amber-200 rounded px-2.5 py-1.5">
                        <AlertTriangle className="h-3.5 w-3.5 text-amber-500 mt-0.5 flex-shrink-0" />
                        <p className="text-xs text-amber-800">{item.remark}</p>
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-3 flex-shrink-0">
                    <span className="font-mono font-medium text-primary">
                      <DollarSign className="h-3.5 w-3.5 inline" />
                      {formatMoney(item.price)}
                    </span>
                    <Button variant="ghost" size="icon" disabled={protectionReadFailed} onClick={() => { if (protectionReadFailed || item.id === protectionItemId || item.pricingBasis === "BASIC_FREIGHT_PERCENTAGE") return; setEditItem(item); setShowForm(true); }}>
                      <Edit className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="text-destructive hover:text-destructive"
                      onClick={() => { if (protectionReadFailed || item.id === protectionItemId || item.pricingBasis === "BASIC_FREIGHT_PERCENTAGE") return; if (confirm(`確定要刪除「${item.name}」嗎？`)) deleteMutation.mutate({ id: item.id }); }}
                      disabled={deleteMutation.isPending || protectionReadFailed}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {showForm && !protectionReadFailed && (!editItem || (editItem.id !== protectionItemId && editItem.pricingBasis !== "BASIC_FREIGHT_PERCENTAGE")) && (
        <ServiceItemForm
          item={editItem}
          onClose={() => setShowForm(false)}
          onSaved={() => { setShowForm(false); utils.admin.serviceItems.list.invalidate(); }}
        />
      )}
    </div>
  );
}

function ServiceItemForm({ item, onClose, onSaved }: { item: any; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState({
    name: item?.name ?? "",
    price: item?.price ?? 0,
    description: item?.description ?? "",
    remark: item?.remark ?? "",
    isActive: item?.isActive ?? true,
  });

  const upsertMutation = trpc.admin.serviceItems.upsert.useMutation({
    onSuccess: () => { toast.success(item ? "服務已更新" : "服務已新增"); onSaved(); },
    onError: (e) => toast.error(e.message),
  });

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{item ? "編輯服務項目" : "新增服務項目"}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div>
            <Label>服務名稱 *</Label>
            <Input value={form.name} onChange={(e) => setForm(f => ({ ...f, name: e.target.value }))} placeholder="例：加固包裝" />
          </div>
          <div>
            <Label>價格 (NT$) *</Label>
            <Input type="number" value={form.price} onChange={(e) => setForm(f => ({ ...f, price: Number(e.target.value) }))} placeholder="0" />
          </div>
          <div>
            <Label>描述</Label>
            <Textarea value={form.description} onChange={(e) => setForm(f => ({ ...f, description: e.target.value }))} placeholder="服務說明..." rows={2} />
          </div>
          <div>
            <Label className="flex items-center gap-1.5">
              <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
              客戶提示備註（選填）
            </Label>
            <Textarea
              value={form.remark}
              onChange={(e) => setForm(f => ({ ...f, remark: e.target.value }))}
              placeholder="例：此服務費用需由客戶現場直接支付給搬運師傅，本司不代收。"
              rows={3}
            />
            <p className="text-xs text-muted-foreground mt-1">填寫後，客戶在集運精靈選擇此服務時會看到橙色警示提示。</p>
          </div>
          <div className="flex items-center gap-2">
            <Switch checked={form.isActive} onCheckedChange={(v) => setForm(f => ({ ...f, isActive: v }))} />
            <Label>啟用此服務</Label>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>取消</Button>
          <Button
            onClick={() => upsertMutation.mutate({
              ...(item?.id ? { id: item.id } : {}),
              name: form.name,
              price: form.price,
              description: form.description || undefined,
              remark: form.remark || undefined,
              isActive: form.isActive,
            })}
            disabled={!form.name || upsertMutation.isPending}
          >
            {upsertMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
            <Save className="h-4 w-4 mr-1" /> {item ? "更新" : "新增"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

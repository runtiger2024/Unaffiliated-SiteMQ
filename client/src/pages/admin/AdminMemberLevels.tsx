import { UiText } from "@/components/UiText";
import { formatMoney } from "@/lib/money";
import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogClose } from "@/components/ui/dialog";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Crown, Loader2, Plus, Edit, Trash2, Star, Shield, Zap, Gift } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { BusinessMembershipAdmin } from "./BusinessMembershipAdmin";
import { isArchivedNeutralGoldLevel } from "@shared/legacyMemberLevel";
import { AdminActionBar, AdminRecordShell } from "@/components/admin/AdminWorkspaces";

export default function AdminMemberLevels() {
  return <AdminDashboardLayout><AdminMemberLevelsContent /></AdminDashboardLayout>;
}

interface LevelForm {
  id?: number;
  name: string;
  code: string;
  sortOrder: number;
  color: string;
  icon: string;
  minShipments: number;
  minSpending: string;
  discountRate: string;
  pointsMultiplier: string;
  freeInsurance: boolean;
  prioritySupport: boolean;
  description: string;
  benefits: string[];
  isDefault: boolean;
  isActive: boolean;
}

const emptyForm: LevelForm = {
  name: "", code: "", sortOrder: 0, color: "#6B7280", icon: "⭐",
  minShipments: 0, minSpending: "0", discountRate: "0", pointsMultiplier: "1.00",
  freeInsurance: false, prioritySupport: false, description: "", benefits: [],
  isDefault: false, isActive: true,
};

function AdminMemberLevelsContent() {
  const [editItem, setEditItem] = useState<LevelForm | null>(null);
  const [showDialog, setShowDialog] = useState(false);
  const [benefitInput, setBenefitInput] = useState("");
  const [deleteConfirm, setDeleteConfirm] = useState<number | null>(null);
  const [originalForm, setOriginalForm] = useState("");
  const [saveError, setSaveError] = useState("");
  const [saveNotice, setSaveNotice] = useState("");
  const dirty = !!editItem && (JSON.stringify(editItem) !== originalForm || !!benefitInput.trim());

  const utils = trpc.useUtils();
  const { data: levels, isLoading } = trpc.memberLevels.adminList.useQuery();
  const visibleLevels = levels?.filter(level => !isArchivedNeutralGoldLevel(level));

  const upsertMutation = trpc.memberLevels.upsert.useMutation({
    onSuccess: () => {
      toast.success(editItem?.id ? "等級已更新" : "等級已建立");
      setShowDialog(false);
      setEditItem(null);
      setBenefitInput("");
      setSaveError("");
      setSaveNotice("會員等級已儲存");
      utils.memberLevels.adminList.invalidate();
    },
    onError: (e) => { setSaveError(e.message); toast.error(e.message); },
  });

  const deleteMutation = trpc.memberLevels.delete.useMutation({
    onSuccess: () => {
      toast.success("等級已刪除");
      setDeleteConfirm(null);
      utils.memberLevels.adminList.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });

  const openCreate = () => {
    const next = { ...emptyForm, sortOrder: (levels?.length ?? 0) * 10 };
    setEditItem(next);
    setOriginalForm(JSON.stringify(next));
    setBenefitInput("");
    setSaveError("");
    setSaveNotice("");
    setShowDialog(true);
  };

  const openEdit = (level: any) => {
    const next: LevelForm = {
      id: level.id,
      name: level.name,
      code: level.code,
      sortOrder: level.sortOrder,
      color: level.color,
      icon: level.icon,
      minShipments: level.minShipments,
      minSpending: level.minSpending,
      discountRate: level.discountRate,
      pointsMultiplier: level.pointsMultiplier,
      freeInsurance: level.freeInsurance,
      prioritySupport: level.prioritySupport,
      description: level.description ?? "",
      benefits: level.benefits ?? [],
      isDefault: level.isDefault,
      isActive: level.isActive,
    };
    setEditItem(next);
    setOriginalForm(JSON.stringify(next));
    setBenefitInput("");
    setSaveError("");
    setSaveNotice("");
    setShowDialog(true);
  };

  const addBenefit = () => {
    if (!benefitInput.trim() || !editItem) return;
    setEditItem({ ...editItem, benefits: [...editItem.benefits, benefitInput.trim()] });
    setBenefitInput("");
  };

  const removeBenefit = (idx: number) => {
    if (!editItem) return;
    setEditItem({ ...editItem, benefits: editItem.benefits.filter((_, i) => i !== idx) });
  };

  const handleSave = () => {
    if (!editItem) return;
    upsertMutation.mutate(editItem);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight">會員等級管理</h1>
          <p className="text-muted-foreground"><UiText id="copy.95676f96df707be649c6" fallback={"設定會員等級、升級門檻和等級權益"} /></p>
        </div>
      </div>

      <BusinessMembershipAdmin levelDirty={dirty} levelBusy={upsertMutation.isPending} levelSettings={<>
      <div hidden={showDialog} inert={showDialog ? true : undefined} className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold">等級設定</h2>
        <Button onClick={openCreate}><Plus className="h-4 w-4 mr-1" />新增等級</Button>
      </div>
      {saveNotice ? <p role="status">{saveNotice}</p> : null}
      {isLoading ? (
        <div className="flex justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
      ) : !visibleLevels || visibleLevels.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center py-16">
            <Crown className="h-12 w-12 text-muted-foreground/30 mb-4" />
            <p className="text-muted-foreground mb-4">尚未建立任何會員等級</p>
            <Button onClick={openCreate}><Plus className="h-4 w-4 mr-1" />建立第一個等級</Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {visibleLevels.map((level: any) => (
            <Card key={level.id} className={`relative ${!level.isActive ? "opacity-60" : ""}`}>
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-2xl">{level.icon}</span>
                    <div>
                      <CardTitle className="text-lg" style={{ color: level.color }}>{level.name}</CardTitle>
                      <p className="text-xs text-muted-foreground font-mono">{level.code}</p>
                    </div>
                  </div>
                  <div className="flex gap-1">
                    <Button variant="ghost" className="min-h-11" onClick={() => openEdit(level)}>
                      <Edit className="h-4 w-4 mr-1" />編輯
                    </Button>
                    {!level.isDefault && (
                      <Button variant="ghost" className="min-h-11 text-destructive" onClick={() => setDeleteConfirm(level.id)}>
                        <Trash2 className="h-4 w-4 mr-1" />刪除
                      </Button>
                    )}
                  </div>
                </div>
                {level.isDefault && (
                  <span className="absolute top-2 right-2 text-xs bg-primary/10 text-primary px-2 py-0.5 rounded-full">預設</span>
                )}
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <div className="grid grid-cols-2 gap-2">
                  <div className="bg-muted/50 rounded-lg p-2">
                    <p className="text-xs text-muted-foreground">升級門檻</p>
                    <p className="font-medium">{level.minShipments} 單 / ${formatMoney(level.minSpending)}</p>
                  </div>
                  <div className="bg-muted/50 rounded-lg p-2">
                    <p className="text-xs text-muted-foreground">運費折扣</p>
                    <p className="font-medium">{parseFloat(level.discountRate) > 0 ? `${level.discountRate}%` : "無"}</p>
                  </div>
                  <div className="bg-muted/50 rounded-lg p-2">
                    <p className="text-xs text-muted-foreground">積分倍率</p>
                    <p className="font-medium">{level.pointsMultiplier}x</p>
                  </div>
                  <div className="bg-muted/50 rounded-lg p-2">
                    <p className="text-xs text-muted-foreground">排序</p>
                    <p className="font-medium">{level.sortOrder}</p>
                  </div>
                </div>
                <div className="flex gap-2">
                  {level.freeInsurance && (
                    <span className="text-xs bg-green-100 text-green-700 px-2 py-0.5 rounded-full flex items-center gap-1">
                      <Shield className="h-3 w-3" />免費保險
                    </span>
                  )}
                  {level.prioritySupport && (
                    <span className="text-xs bg-blue-100 text-blue-700 px-2 py-0.5 rounded-full flex items-center gap-1">
                      <Zap className="h-3 w-3" />優先客服
                    </span>
                  )}
                </div>
                {level.benefits && level.benefits.length > 0 && (
                  <div className="space-y-1">
                    <p className="text-xs text-muted-foreground">等級權益</p>
                    {level.benefits.map((b: string, i: number) => (
                      <div key={i} className="flex items-center gap-1 text-xs">
                        <Gift className="h-3 w-3 text-primary" />
                        <span>{b}</span>
                      </div>
                    ))}
                  </div>
                )}
                {!level.isActive && (
                  <p className="text-xs text-destructive">已停用</p>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
      </div>

          {showDialog && editItem && (
            <AdminRecordShell title={editItem.id ? "編輯會員等級" : "新增會員等級"}
              summary={`${editItem.name || "尚未填寫名稱"} · ${editItem.code || "尚未填寫代碼"} · 本次儲存只更新此等級`}
              dirty={dirty} blocked={upsertMutation.isPending}
              onBack={() => { setShowDialog(false); setEditItem(null); setBenefitInput(""); }}>
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <Label>等級名稱 *</Label>
                  <Input value={editItem.name} onChange={(e) => setEditItem({ ...editItem, name: e.target.value })} placeholder="例：金卡會員" />
                </div>
                <div>
                  <Label>等級代碼 *</Label>
                  <Input value={editItem.code} onChange={(e) => setEditItem({ ...editItem, code: e.target.value.toUpperCase() })} placeholder="例：GOLD" />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <Label>圖示</Label>
                  <Input value={editItem.icon} onChange={(e) => setEditItem({ ...editItem, icon: e.target.value })} />
                </div>
                <div>
                  <Label>顏色</Label>
                  <div className="flex gap-2">
                    <Input type="color" value={editItem.color} onChange={(e) => setEditItem({ ...editItem, color: e.target.value })} className="w-12 h-9 p-1" />
                    <Input value={editItem.color} onChange={(e) => setEditItem({ ...editItem, color: e.target.value })} className="flex-1" />
                  </div>
                </div>
                <div>
                  <Label>排序</Label>
                  <Input type="number" value={editItem.sortOrder} onChange={(e) => setEditItem({ ...editItem, sortOrder: parseInt(e.target.value) || 0 })} />
                </div>
              </div>

              <div className="border-t pt-4">
                <h4 className="font-medium mb-3">升級門檻</h4>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label>最低集運單數</Label>
                    <Input type="number" value={editItem.minShipments} onChange={(e) => setEditItem({ ...editItem, minShipments: parseInt(e.target.value) || 0 })} />
                  </div>
                  <div>
                    <Label><UiText id="copy.f5c48791ecdaf83cac5c" fallback={"最低累計消費 (NT$)"} /></Label>
                    <Input value={editItem.minSpending} onChange={(e) => setEditItem({ ...editItem, minSpending: e.target.value })} />
                  </div>
                </div>
              </div>

              <div className="border-t pt-4">
                <h4 className="font-medium mb-3">等級權益</h4>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label>運費折扣 (%)</Label>
                    <Input value={editItem.discountRate} onChange={(e) => setEditItem({ ...editItem, discountRate: e.target.value })} placeholder="例：5 表示 5% 折扣" />
                  </div>
                  <div>
                    <Label>積分倍率</Label>
                    <Input value={editItem.pointsMultiplier} onChange={(e) => setEditItem({ ...editItem, pointsMultiplier: e.target.value })} placeholder="例：1.5 表示 1.5 倍" />
                  </div>
                </div>
                <div className="flex flex-wrap gap-6 mt-3">
                  <div className="flex items-center gap-2">
                    <Switch checked={editItem.freeInsurance} onCheckedChange={(v) => setEditItem({ ...editItem, freeInsurance: v })} />
                    <Label>免費保險</Label>
                  </div>
                  <div className="flex items-center gap-2">
                    <Switch checked={editItem.prioritySupport} onCheckedChange={(v) => setEditItem({ ...editItem, prioritySupport: v })} />
                    <Label>優先客服</Label>
                  </div>
                </div>
              </div>

              <div className="border-t pt-4">
                <h4 className="font-medium mb-3">權益說明</h4>
                <Textarea value={editItem.description} onChange={(e) => setEditItem({ ...editItem, description: e.target.value })} placeholder="等級描述..." rows={2} />
                <div className="mt-3">
                  <Label>權益列表</Label>
                  <div className="flex gap-2 mt-1">
                    <Input value={benefitInput} onChange={(e) => setBenefitInput(e.target.value)} placeholder="輸入權益項目" onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addBenefit())} />
                    <Button type="button" variant="outline" size="sm" onClick={addBenefit}>新增</Button>
                  </div>
                  {editItem.benefits.length > 0 && (
                    <div className="flex flex-wrap gap-2 mt-2">
                      {editItem.benefits.map((b, i) => (
                        <span key={i} className="inline-flex items-center gap-1 bg-muted px-2 py-1 rounded text-xs">
                          {b}
                          <button onClick={() => removeBenefit(i)} className="text-muted-foreground hover:text-destructive">×</button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="border-t pt-4 flex flex-wrap gap-6">
                <div className="flex items-center gap-2">
                  <Switch checked={editItem.isDefault} onCheckedChange={(v) => setEditItem({ ...editItem, isDefault: v })} />
                  <Label><UiText id="copy.74ccbb07675fa975115a" fallback={"預設等級（新用戶自動指派）"} /></Label>
                </div>
                <div className="flex items-center gap-2">
                  <Switch checked={editItem.isActive} onCheckedChange={(v) => setEditItem({ ...editItem, isActive: v })} />
                  <Label>啟用</Label>
                </div>
              </div>

              {saveError ? <p role="alert" className="text-destructive">{saveError}</p> : null}
              <AdminActionBar status={dirty ? "此等級有未儲存內容" : "本次儲存只更新此等級"}>
                <Button onClick={handleSave} disabled={upsertMutation.isPending || !editItem.name || !editItem.code}>
                  {upsertMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
                  {editItem.id ? "儲存會員等級" : "建立會員等級"}
                </Button>
              </AdminActionBar>
            </div>
            </AdminRecordShell>
          )}

      {/* Delete Confirm */}
      <Dialog open={deleteConfirm !== null} onOpenChange={(o) => !o && setDeleteConfirm(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>確認刪除</DialogTitle></DialogHeader>
          <p className="text-muted-foreground"><UiText id="copy.c593ef2d664a97a53f13" fallback={"確定要刪除此會員等級嗎？此操作無法復原。已指派此等級的用戶將需要重新指派。"} /></p>
          <DialogFooter>
            <DialogClose asChild><Button variant="outline">取消</Button></DialogClose>
            <Button variant="destructive" onClick={() => deleteConfirm && deleteMutation.mutate({ id: deleteConfirm })} disabled={deleteMutation.isPending}>
              {deleteMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-1" />}刪除
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      </>} />
    </div>
  );
}

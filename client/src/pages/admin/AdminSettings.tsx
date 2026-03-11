import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Settings, Loader2, Save, Plus, Trash2 } from "lucide-react";
import { useState, useEffect } from "react";
import { toast } from "sonner";

export default function AdminSettings() {
  return <AdminDashboardLayout><AdminSettingsContent /></AdminDashboardLayout>;
}

function AdminSettingsContent() {
  const utils = trpc.useUtils();
  const { data: settings, isLoading } = trpc.admin.settings.list.useQuery({});
  const [editValues, setEditValues] = useState<Record<string, string>>({});
  const [newKey, setNewKey] = useState("");
  const [newValue, setNewValue] = useState("");
  const [newCategory, setNewCategory] = useState("");

  const upsertMutation = trpc.admin.settings.upsert.useMutation({
    onSuccess: () => { toast.success("設定已儲存"); utils.admin.settings.list.invalidate(); },
    onError: (e) => toast.error(e.message),
  });

  useEffect(() => {
    if (settings) {
      const vals: Record<string, string> = {};
      (settings as any[]).forEach((s: any) => {
        vals[s.key] = typeof s.value === "string" ? s.value : JSON.stringify(s.value);
      });
      setEditValues(vals);
    }
  }, [settings]);

  const handleSave = (key: string, category?: string) => {
    const val = editValues[key];
    let parsed: any = val;
    try { parsed = JSON.parse(val); } catch { parsed = val; }
    upsertMutation.mutate({ key, value: parsed, category });
  };

  const handleAddNew = () => {
    if (!newKey.trim()) { toast.error("請輸入設定鍵名"); return; }
    let parsed: any = newValue;
    try { parsed = JSON.parse(newValue); } catch { parsed = newValue; }
    upsertMutation.mutate({ key: newKey, value: parsed, category: newCategory || undefined });
    setNewKey(""); setNewValue(""); setNewCategory("");
  };

  const items = (settings as any[]) ?? [];
  const grouped = items.reduce((acc: Record<string, any[]>, s: any) => {
    const cat = s.category || "general";
    if (!acc[cat]) acc[cat] = [];
    acc[cat].push(s);
    return acc;
  }, {});

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">系統設定</h1>
        <p className="text-muted-foreground">管理系統配置參數</p>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
      ) : (
        <>
          {Object.entries(grouped).map(([category, catSettings]) => (
            <Card key={category}>
              <CardHeader>
                <CardTitle className="text-lg capitalize">{category === "general" ? "一般設定" : category}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {(catSettings as any[]).map((s: any) => (
                  <div key={s.key} className="flex items-end gap-3">
                    <div className="flex-1">
                      <Label className="text-xs text-muted-foreground">{s.key}{s.description ? ` - ${s.description}` : ""}</Label>
                      <Input
                        value={editValues[s.key] ?? ""}
                        onChange={(e) => setEditValues(v => ({ ...v, [s.key]: e.target.value }))}
                      />
                    </div>
                    <Button size="sm" onClick={() => handleSave(s.key, s.category)} disabled={upsertMutation.isPending}>
                      <Save className="h-3.5 w-3.5 mr-1" />儲存
                    </Button>
                  </div>
                ))}
              </CardContent>
            </Card>
          ))}

          {/* Add new setting */}
          <Card>
            <CardHeader>
              <CardTitle className="text-lg flex items-center gap-2">
                <Plus className="h-5 w-5" />新增設定
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-3 gap-3">
                <div><Label>鍵名 *</Label><Input value={newKey} onChange={(e) => setNewKey(e.target.value)} placeholder="setting_key" /></div>
                <div><Label>值 *</Label><Input value={newValue} onChange={(e) => setNewValue(e.target.value)} placeholder="設定值" /></div>
                <div><Label>分類</Label><Input value={newCategory} onChange={(e) => setNewCategory(e.target.value)} placeholder="general" /></div>
              </div>
              <Button onClick={handleAddNew} disabled={upsertMutation.isPending}>
                {upsertMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-1" />}新增
              </Button>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}

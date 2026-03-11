import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  PackageSearch, Loader2, Search, UserPlus, Trash2, Package, AlertCircle,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";

export default function AdminUnclaimed() {
  return <AdminDashboardLayout><AdminUnclaimedContent /></AdminDashboardLayout>;
}

function AdminUnclaimedContent() {
  const utils = trpc.useUtils();
  const [search, setSearch] = useState("");
  const { data, isLoading } = trpc.admin.packages.list.useQuery({
    page: 1,
    limit: 100,
    status: "UNCLAIMED",
  });

  const updatePkg = trpc.admin.packages.update.useMutation({
    onSuccess: () => {
      toast.success("操作成功");
      utils.admin.packages.list.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });

  const [assignDialog, setAssignDialog] = useState<{ open: boolean; packageId: number | null }>({ open: false, packageId: null });
  const [assignUserId, setAssignUserId] = useState("");

  const items = ((data as any)?.data ?? []) as any[];
  const filtered = search
    ? items.filter((p: any) =>
        (p.trackingNumber || "").toLowerCase().includes(search.toLowerCase()) ||
        (p.productName || "").toLowerCase().includes(search.toLowerCase())
      )
    : items;

  const handleAssign = () => {
    if (!assignDialog.packageId || !assignUserId.trim()) {
      toast.error("請填寫用戶 ID");
      return;
    }
    updatePkg.mutate({
      id: assignDialog.packageId,
      status: "PENDING",
      warehouseRemark: `由管理員指派給用戶 ${assignUserId}`,
    });
    setAssignDialog({ open: false, packageId: null });
    setAssignUserId("");
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
          <PackageSearch className="h-6 w-6 text-primary" /> 無人認領包裹
        </h1>
        <p className="text-muted-foreground text-sm mt-1">
          管理到倉但無人認領的包裹，可指派給用戶或標記處理
        </p>
      </div>

      {/* Search */}
      <div className="relative max-w-sm">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          placeholder="搜尋追蹤號或商品名..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="pl-9"
        />
      </div>

      {/* Info Banner */}
      <div className="flex items-start gap-2 p-3 rounded-lg bg-amber-50 text-amber-700 text-sm">
        <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
        <p>
          以下包裹已到達倉庫但尚未被任何用戶認領。您可以將包裹指派給對應用戶，或在超過保留期限後進行處理。
        </p>
      </div>

      {/* Package List */}
      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="flex justify-center py-12">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
            </div>
          ) : filtered.length > 0 ? (
            <>
              <div className="hidden sm:block overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b bg-muted/30">
                      <th className="text-left px-4 py-3 font-medium text-muted-foreground">追蹤號</th>
                      <th className="text-left px-4 py-3 font-medium text-muted-foreground">商品名稱</th>
                      <th className="text-left px-4 py-3 font-medium text-muted-foreground">到倉日期</th>
                      <th className="text-left px-4 py-3 font-medium text-muted-foreground">重量</th>
                      <th className="text-right px-4 py-3 font-medium text-muted-foreground">操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((pkg: any) => (
                      <tr key={pkg.id} className="border-b last:border-0 hover:bg-muted/20">
                        <td className="px-4 py-3 font-mono text-xs">{pkg.trackingNumber || "-"}</td>
                        <td className="px-4 py-3">{pkg.productName || "未知商品"}</td>
                        <td className="px-4 py-3 text-muted-foreground text-xs">
                          {pkg.createdAt ? new Date(pkg.createdAt).toLocaleDateString("zh-TW") : "-"}
                        </td>
                        <td className="px-4 py-3 text-muted-foreground">
                          {pkg.weight ? `${pkg.weight} kg` : "-"}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="flex items-center justify-end gap-2">
                            <Button
                              variant="outline"
                              size="sm"
                              className="gap-1 text-xs"
                              onClick={() => setAssignDialog({ open: true, packageId: pkg.id })}
                            >
                              <UserPlus className="h-3 w-3" /> 指派
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {/* Mobile */}
              <div className="sm:hidden space-y-3 p-4">
                {filtered.map((pkg: any) => (
                  <div key={pkg.id} className="border rounded-lg p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs">{pkg.trackingNumber || "-"}</span>
                      <Button
                        variant="outline"
                        size="sm"
                        className="gap-1 text-xs h-7"
                        onClick={() => setAssignDialog({ open: true, packageId: pkg.id })}
                      >
                        <UserPlus className="h-3 w-3" /> 指派
                      </Button>
                    </div>
                    <p className="text-sm font-medium">{pkg.productName || "未知商品"}</p>
                    <div className="flex justify-between text-xs text-muted-foreground">
                      <span>{pkg.createdAt ? new Date(pkg.createdAt).toLocaleDateString("zh-TW") : "-"}</span>
                      <span>{pkg.weight ? `${pkg.weight} kg` : "-"}</span>
                    </div>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="text-center py-12">
              <Package className="h-10 w-10 text-muted-foreground/30 mx-auto mb-3" />
              <p className="text-sm text-muted-foreground">
                {search ? "沒有符合搜尋條件的包裹" : "目前沒有無人認領的包裹"}
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Assign Dialog */}
      <Dialog open={assignDialog.open} onOpenChange={(open) => setAssignDialog({ ...assignDialog, open })}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>指派包裹給用戶</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div>
              <label className="text-sm font-medium">用戶 ID 或 Email</label>
              <Input
                placeholder="輸入用戶 ID 或 Email"
                value={assignUserId}
                onChange={(e) => setAssignUserId(e.target.value)}
                className="mt-1"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAssignDialog({ open: false, packageId: null })}>
              取消
            </Button>
            <Button onClick={handleAssign} disabled={updatePkg.isPending} className="gap-2">
              {updatePkg.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              確認指派
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

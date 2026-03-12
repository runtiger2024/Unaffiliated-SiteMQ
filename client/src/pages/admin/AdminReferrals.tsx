import { useState } from "react";
import { trpc } from "@/lib/trpc";
import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { Gift, Users } from "lucide-react";
import { format } from "date-fns";

const STATUS_MAP: Record<string, { label: string; variant: "default" | "secondary" | "destructive" | "outline" }> = {
  pending: { label: "待發放", variant: "secondary" },
  credited: { label: "已發放", variant: "default" },
  expired: { label: "已過期", variant: "destructive" },
};

export default function AdminReferrals() {
  const [page, setPage] = useState(1);

  const utils = trpc.useUtils();
  const { data: result, isLoading } = trpc.admin.referrals.list.useQuery({ page, limit: 20 });

  const updateStatusMutation = trpc.admin.referrals.updateStatus.useMutation({
    onSuccess: () => { toast.success("狀態已更新"); utils.admin.referrals.list.invalidate(); },
    onError: (err) => toast.error(err.message),
  });

  const rewards = result?.data || [];
  const total = result?.total || 0;

  return (
    <AdminDashboardLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold">推薦獎勵管理</h1>
            <p className="text-muted-foreground mt-1">管理用戶推薦獎勵和積分發放</p>
          </div>
          <Badge variant="outline" className="text-lg px-3 py-1">共 {total} 筆</Badge>
        </div>

        {isLoading ? (
          <div className="text-center py-12 text-muted-foreground">載入中...</div>
        ) : rewards.length === 0 ? (
          <Card><CardContent className="py-12 text-center text-muted-foreground">
            <Gift className="w-12 h-12 mx-auto mb-3 opacity-50" />
            <p>尚無推薦獎勵紀錄</p>
          </CardContent></Card>
        ) : (
          <div className="space-y-2">
            {rewards.map((r: any) => {
              const status = STATUS_MAP[r.status] || { label: r.status, variant: "outline" as const };
              return (
                <Card key={r.id}>
                  <CardContent className="p-4">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center">
                          <Users className="w-5 h-5 text-primary" />
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-medium">推薦獎勵 #{r.id}</span>
                            <Badge variant={status.variant}>{status.label}</Badge>
                            <Badge variant="outline">{r.type === "referrer" ? "推薦者獎勵" : "被推薦者獎勵"}</Badge>
                          </div>
                          <p className="text-sm text-muted-foreground">
                            推薦者 ID：{r.referrerId} · 被推薦者 ID：{r.referredId}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {format(new Date(r.createdAt), "yyyy/MM/dd HH:mm")}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="font-bold text-lg text-primary">{r.points} 積分</span>
                        {r.status === "pending" && (
                          <>
                            <Button size="sm" onClick={() => updateStatusMutation.mutate({ id: r.id, status: "credited" })}>
                              發放
                            </Button>
                            <Button variant="destructive" size="sm"
                              onClick={() => updateStatusMutation.mutate({ id: r.id, status: "expired" })}>
                              過期
                            </Button>
                          </>
                        )}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}

        {total > 20 && (
          <div className="flex justify-center gap-2">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>上一頁</Button>
            <span className="text-sm text-muted-foreground self-center">第 {page} 頁</span>
            <Button variant="outline" size="sm" disabled={page * 20 >= total} onClick={() => setPage(p => p + 1)}>下一頁</Button>
          </div>
        )}
      </div>
    </AdminDashboardLayout>
  );
}

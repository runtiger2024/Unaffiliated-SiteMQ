import { useState } from "react";
import { trpc } from "@/lib/trpc";
import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";
import { Gift, Users, Search, ArrowRight, UserCheck } from "lucide-react";
import { format } from "date-fns";

const STATUS_MAP: Record<string, { label: string; variant: "default" | "secondary" | "destructive" | "outline" }> = {
  pending: { label: "待發放", variant: "secondary" },
  credited: { label: "已發放", variant: "default" },
  expired: { label: "已過期", variant: "destructive" },
};

export default function AdminReferrals() {
  const [page, setPage] = useState(1);
  const [networkPage, setNetworkPage] = useState(1);
  const [networkSearch, setNetworkSearch] = useState("");
  const [networkSearchInput, setNetworkSearchInput] = useState("");
  const utils = trpc.useUtils();

  const { data: result, isLoading } = trpc.admin.referrals.list.useQuery({ page, limit: 20 });
  const { data: networkResult, isLoading: networkLoading } = trpc.admin.referrals.network.useQuery({
    page: networkPage,
    limit: 20,
    search: networkSearch || undefined,
  });

  const updateStatusMutation = trpc.admin.referrals.updateStatus.useMutation({
    onSuccess: () => { toast.success("狀態已更新"); utils.admin.referrals.list.invalidate(); },
    onError: (err) => toast.error(err.message),
  });

  const rewards = result?.data || [];
  const total = result?.total || 0;
  const networkData = networkResult?.data || [];
  const networkTotal = networkResult?.total || 0;

  return (
    <AdminDashboardLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold">推薦獎勵管理</h1>
            <p className="text-muted-foreground mt-1">管理用戶推薦獎勵和查看介紹人網絡</p>
          </div>
        </div>

        <Tabs defaultValue="rewards">
          <TabsList>
            <TabsTrigger value="rewards" className="gap-2">
              <Gift className="w-4 h-4" />
              獎勵紀錄
              <Badge variant="secondary">{total}</Badge>
            </TabsTrigger>
            <TabsTrigger value="network" className="gap-2">
              <Users className="w-4 h-4" />
              介紹人網絡
              <Badge variant="secondary">{networkTotal}</Badge>
            </TabsTrigger>
          </TabsList>

          {/* 獎勵紀錄 Tab */}
          <TabsContent value="rewards" className="space-y-3 mt-4">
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
                        <div className="flex items-center justify-between flex-wrap gap-3">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center">
                              <Users className="w-5 h-5 text-primary" />
                            </div>
                            <div>
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-medium">推薦獎勵 #{r.id}</span>
                                <Badge variant={status.variant}>{status.label}</Badge>
                                <Badge variant="outline">{r.type === "referrer" ? "推薦者獎勵" : "被推薦者獎勵"}</Badge>
                              </div>
                              <p className="text-sm text-muted-foreground">
                                推薦者 ID：{r.referrerId}
                                {r.referredName && (
                                  <span className="ml-2">
                                    · 被推薦者：<span className="font-medium">{r.referredName}</span>
                                    {r.referredMemberNo && <span className="ml-1 font-mono text-xs">({r.referredMemberNo})</span>}
                                  </span>
                                )}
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
                <span className="text-sm text-muted-foreground self-center">第 {page} 頁 / 共 {Math.ceil(total / 20)} 頁</span>
                <Button variant="outline" size="sm" disabled={page * 20 >= total} onClick={() => setPage(p => p + 1)}>下一頁</Button>
              </div>
            )}
          </TabsContent>

          {/* 介紹人網絡 Tab */}
          <TabsContent value="network" className="space-y-4 mt-4">
            <div className="flex gap-2">
              <div className="relative flex-1 max-w-sm">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <Input
                  placeholder="搜尋姓名、會員編號..."
                  value={networkSearchInput}
                  onChange={(e) => setNetworkSearchInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      setNetworkSearch(networkSearchInput);
                      setNetworkPage(1);
                    }
                  }}
                  className="pl-9"
                />
              </div>
              <Button onClick={() => { setNetworkSearch(networkSearchInput); setNetworkPage(1); }}>搜尋</Button>
              {networkSearch && (
                <Button variant="outline" onClick={() => { setNetworkSearch(""); setNetworkSearchInput(""); setNetworkPage(1); }}>清除</Button>
              )}
            </div>

            {networkLoading ? (
              <div className="text-center py-12 text-muted-foreground">載入中...</div>
            ) : networkData.length === 0 ? (
              <Card><CardContent className="py-12 text-center text-muted-foreground">
                <Users className="w-12 h-12 mx-auto mb-3 opacity-50" />
                <p>尚無介紹人網絡資料</p>
                <p className="text-sm mt-1">當有用戶使用推薦碼加入後，介紹關係將顯示於此</p>
              </CardContent></Card>
            ) : (
              <div className="space-y-2">
                {networkData.map((u: any) => (
                  <Card key={u.id}>
                    <CardContent className="p-4">
                      <div className="flex items-center gap-3 flex-wrap">
                        {/* 介紹人 */}
                        {u.referrer ? (
                          <div className="flex items-center gap-2 bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 rounded-lg px-3 py-2">
                            <UserCheck className="w-4 h-4 text-blue-600 dark:text-blue-400 flex-shrink-0" />
                            <div>
                              <p className="text-xs text-blue-600 dark:text-blue-400 font-medium">介紹人</p>
                              <p className="text-sm font-semibold text-blue-900 dark:text-blue-200">{u.referrer.name || "用戶"}</p>
                              {u.referrer.memberNo && (
                                <p className="text-xs font-mono text-blue-700 dark:text-blue-400">{u.referrer.memberNo}</p>
                              )}
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2 bg-muted rounded-lg px-3 py-2">
                            <UserCheck className="w-4 h-4 text-muted-foreground flex-shrink-0" />
                            <p className="text-sm text-muted-foreground">介紹人不明</p>
                          </div>
                        )}

                        {/* 箭頭 */}
                        <ArrowRight className="w-5 h-5 text-muted-foreground flex-shrink-0" />

                        {/* 被介紹人 */}
                        <div className="flex items-center gap-2 bg-green-50 dark:bg-green-950/30 border border-green-200 dark:border-green-800 rounded-lg px-3 py-2">
                          <Users className="w-4 h-4 text-green-600 dark:text-green-400 flex-shrink-0" />
                          <div>
                            <p className="text-xs text-green-600 dark:text-green-400 font-medium">被介紹人</p>
                            <p className="text-sm font-semibold text-green-900 dark:text-green-200">{u.name || "用戶"}</p>
                            {u.memberNo && (
                              <p className="text-xs font-mono text-green-700 dark:text-green-400">{u.memberNo}</p>
                            )}
                          </div>
                        </div>

                        {/* 統計資訊 */}
                        <div className="ml-auto flex items-center gap-3 text-sm text-muted-foreground">
                          {u.rewardCount > 0 && (
                            <Badge variant="secondary" className="gap-1">
                              <Gift className="w-3 h-3" />
                              {u.rewardCount} 筆獎勵
                            </Badge>
                          )}
                          <span className="text-xs">{format(new Date(u.createdAt), "yyyy/MM/dd")} 加入</span>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}

            {networkTotal > 20 && (
              <div className="flex justify-center gap-2">
                <Button variant="outline" size="sm" disabled={networkPage <= 1} onClick={() => setNetworkPage(p => p - 1)}>上一頁</Button>
                <span className="text-sm text-muted-foreground self-center">第 {networkPage} 頁 / 共 {Math.ceil(networkTotal / 20)} 頁</span>
                <Button variant="outline" size="sm" disabled={networkPage * 20 >= networkTotal} onClick={() => setNetworkPage(p => p + 1)}>下一頁</Button>
              </div>
            )}
          </TabsContent>
        </Tabs>
      </div>
    </AdminDashboardLayout>
  );
}

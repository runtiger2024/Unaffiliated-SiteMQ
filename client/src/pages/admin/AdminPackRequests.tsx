import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogClose } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Combine, Loader2, Search, Eye, CheckCircle2, XCircle, Clock, Package, Box, Ruler, Weight, User } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

/** Safely extract packageIds array from Drizzle JSON column (already parsed) or string */
function parsePackageIds(raw: unknown): number[] {
  if (Array.isArray(raw)) return raw;
  if (typeof raw === "string") {
    try { const parsed = JSON.parse(raw); return Array.isArray(parsed) ? parsed : []; } catch { return []; }
  }
  return [];
}

const STATUS_MAP: Record<string, { label: string; color: string; icon: any }> = {
  pending: { label: "待處理", color: "bg-amber-100 text-amber-700", icon: Clock },
  approved: { label: "已核准", color: "bg-blue-100 text-blue-700", icon: CheckCircle2 },
  processing: { label: "處理中", color: "bg-purple-100 text-purple-700", icon: Package },
  completed: { label: "已完成", color: "bg-green-100 text-green-700", icon: CheckCircle2 },
  rejected: { label: "已拒絕", color: "bg-red-100 text-red-700", icon: XCircle },
};

export default function AdminPackRequests() {
  return <AdminDashboardLayout><AdminPackRequestsContent /></AdminDashboardLayout>;
}

function AdminPackRequestsContent() {
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState<string | undefined>("pending");
  const [detailItem, setDetailItem] = useState<any>(null);
  const [adminNote, setAdminNote] = useState("");

  const utils = trpc.useUtils();
  const { data, isLoading } = trpc.packRequests.list.useQuery({
    page,
    limit: 20,
    status: statusFilter,
  });

  const updateMutation = trpc.packRequests.updateStatus.useMutation({
    onSuccess: (result: any) => {
      if (result.shipmentId) {
        toast.success(`合併打包已完成，已自動建立集運單 ${result.shipmentNo || ""}`);
      } else {
        toast.success("合併打包申請已更新");
      }
      setDetailItem(null);
      utils.packRequests.list.invalidate();
      utils.admin.badgeCounts.invalidate();
    },
    onError: (e: any) => toast.error(e.message),
  });

  const items = (data as any)?.data ?? [];
  const total = (data as any)?.total ?? 0;

  const handleStatusUpdate = (id: number, status: string) => {
    updateMutation.mutate({ id, status: status as any, adminNote: adminNote || undefined });
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">合併打包管理</h1>
        <p className="text-muted-foreground">處理客戶提交的合併打包申請</p>
      </div>

      <div className="flex gap-2 flex-wrap">
        <Button variant={!statusFilter ? "default" : "outline"} size="sm" onClick={() => { setStatusFilter(undefined); setPage(1); }}>全部</Button>
        {Object.entries(STATUS_MAP).map(([key, { label }]) => (
          <Button key={key} variant={statusFilter === key ? "default" : "outline"} size="sm" onClick={() => { setStatusFilter(key); setPage(1); }}>{label}</Button>
        ))}
      </div>

      {isLoading ? (
        <div className="flex justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
      ) : items.length > 0 ? (
        <div className="space-y-3">
          {items.map((req: any) => {
            const statusInfo = STATUS_MAP[req.status] || STATUS_MAP.pending;
            const StatusIcon = statusInfo.icon;
            const packageIds = parsePackageIds(req.packageIds);
            return (
              <Card key={req.id} className="hover:shadow-md transition-shadow">
                <CardContent className="p-4">
                  <div className="flex items-start justify-between">
                    <div className="space-y-2 flex-1">
                      <div className="flex items-center gap-3">
                        <Badge variant="outline" className="font-mono text-xs">#{req.id}</Badge>
                        <span className={`inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full ${statusInfo.color}`}>
                          <StatusIcon className="h-3 w-3" />
                          {statusInfo.label}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {new Date(req.createdAt).toLocaleString("zh-TW")}
                        </span>
                      </div>
                      <div className="flex items-center gap-4 text-sm">
                        <span className="text-muted-foreground flex items-center gap-1"><User className="h-3.5 w-3.5" />{req.userName ? <><strong className="text-foreground">{req.userName}</strong>{req.userEmail && <span className="text-xs">({req.userEmail})</span>}</> : <strong className="text-foreground">ID: {req.userId}</strong>}</span>
                        <span className="text-muted-foreground">包裹數：<strong className="text-foreground">{packageIds.length}</strong></span>
                      </div>
                      {req.note && (
                        <p className="text-sm text-muted-foreground bg-muted/50 rounded p-2">
                          客戶備註：{req.note}
                        </p>
                      )}
                    </div>
                    <div className="flex gap-2 ml-4">
                      <Button variant="outline" size="sm" onClick={() => { setDetailItem(req); setAdminNote(req.adminNote || ""); }}>
                        <Eye className="h-3.5 w-3.5 mr-1" />詳情
                      </Button>
                      {req.status === "pending" && (
                        <>
                          <Button
                            size="sm"
                            variant="default"
                            onClick={() => handleStatusUpdate(req.id, "approved")}
                            disabled={updateMutation.isPending}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5 mr-1" />核准
                          </Button>
                          <Button
                            size="sm"
                            variant="destructive"
                            onClick={() => {
                              if (confirm("確定要拒絕此申請？包裹將退回客戶的「我的包裹」")) {
                                handleStatusUpdate(req.id, "rejected");
                              }
                            }}
                            disabled={updateMutation.isPending}
                          >
                            <XCircle className="h-3.5 w-3.5 mr-1" />拒絕
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}

          {total > 20 && (
            <div className="flex justify-center gap-2 pt-4">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>上一頁</Button>
              <span className="text-sm text-muted-foreground self-center">第 {page} / {Math.ceil(total / 20)} 頁</span>
              <Button variant="outline" size="sm" disabled={items.length < 20} onClick={() => setPage(p => p + 1)}>下一頁</Button>
            </div>
          )}
        </div>
      ) : (
        <div className="text-center py-20">
          <Combine className="h-12 w-12 text-muted-foreground/30 mx-auto mb-4" />
          <p className="text-muted-foreground">暫無合併打包申請</p>
        </div>
      )}

      {/* Detail Dialog */}
      <Dialog open={!!detailItem} onOpenChange={(o) => !o && setDetailItem(null)}>
        <DialogContent className="max-w-lg max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Combine className="h-5 w-5" />
              合併打包申請 #{detailItem?.id}
            </DialogTitle>
          </DialogHeader>
          {detailItem && (
            <PackRequestDetail
              request={detailItem}
              adminNote={adminNote}
              setAdminNote={setAdminNote}
              onUpdate={(status: string) => handleStatusUpdate(detailItem.id, status)}
              isPending={updateMutation.isPending}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function PackRequestDetail({
  request,
  adminNote,
  setAdminNote,
  onUpdate,
  isPending,
}: {
  request: any;
  adminNote: string;
  setAdminNote: (v: string) => void;
  onUpdate: (status: string) => void;
  isPending: boolean;
}) {
  const packageIds = parsePackageIds(request.packageIds);

  // Fetch package details for each package in the request
  const { data: requestDetail } = trpc.packRequests.getById.useQuery(
    { id: request.id },
    { enabled: packageIds.length > 0 }
  );
  const packages = (requestDetail as any)?.packages ?? [];

  const statusInfo = STATUS_MAP[request.status] || STATUS_MAP.pending;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 text-sm">
        <div>
          <span className="text-muted-foreground">狀態：</span>
          <span className={`inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full ml-1 ${statusInfo.color}`}>
            {statusInfo.label}
          </span>
        </div>
        <div>
          <span className="text-muted-foreground">用戶：</span>
          <strong>{request.userName || `ID: ${request.userId}`}</strong>
          {request.userEmail && <span className="text-xs text-muted-foreground block">{request.userEmail}</span>}
        </div>
        <div>
          <span className="text-muted-foreground">提交時間：</span>
          {new Date(request.createdAt).toLocaleString("zh-TW")}
        </div>
        <div>
          <span className="text-muted-foreground">包裹數量：</span>
          <strong>{packageIds.length}</strong>
        </div>
      </div>

      {request.note && (
        <div className="bg-muted/50 rounded-lg p-3">
          <p className="text-xs text-muted-foreground mb-1">客戶備註</p>
          <p className="text-sm">{request.note}</p>
        </div>
      )}

      {/* Package list */}
      <div>
        <p className="text-sm font-medium mb-2">包含包裹</p>
        {packages && packages.length > 0 ? (
          <div className="space-y-2">
            {packages.map((pkg: any) => (
              <Card key={pkg.id} className="border">
                <CardContent className="p-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="font-mono text-xs text-primary">{pkg.trackingNumber}</p>
                      <p className="text-sm">{pkg.productName || "未命名"}</p>
                    </div>
                    <div className="text-right text-xs text-muted-foreground">
                      {pkg.spec && <p>{pkg.spec}</p>}
                      <p>數量：{pkg.quantity}</p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">載入中...</p>
        )}
      </div>

      {/* Admin note */}
      <div>
        <Label>管理員備註</Label>
        <Textarea
          value={adminNote}
          onChange={(e) => setAdminNote(e.target.value)}
          placeholder="填寫處理備註（選填）"
          disabled={request.status === "completed" || request.status === "rejected"}
        />
      </div>

      {/* Action buttons */}
      {(request.status === "pending" || request.status === "approved") && (
        <div className="flex gap-2 justify-end">
          {request.status === "pending" && (
            <>
              <Button variant="destructive" size="sm" onClick={() => {
                if (confirm("確定要拒絕此申請？包裹將退回客戶的「我的包裹」")) {
                  onUpdate("rejected");
                }
              }} disabled={isPending}>
                <XCircle className="h-3.5 w-3.5 mr-1" />拒絕（退回包裹）
              </Button>
              <Button size="sm" onClick={() => onUpdate("approved")} disabled={isPending}>
                <CheckCircle2 className="h-3.5 w-3.5 mr-1" />核准
              </Button>
            </>
          )}
          {request.status === "approved" && (
            <>
              <Button variant="outline" size="sm" onClick={() => onUpdate("processing")} disabled={isPending}>
                處理中
              </Button>
              <Button size="sm" onClick={() => {
                if (confirm("確定要完成此合併打包申請？\n\n系統將自動：\n• 建立新集運單\n• 將包裹綁定到集運單\n• 通知客戶前往集運單頁面查看")) {
                  onUpdate("completed");
                }
              }} disabled={isPending}>
                <CheckCircle2 className="h-3.5 w-3.5 mr-1" />完成並建立集運單
              </Button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

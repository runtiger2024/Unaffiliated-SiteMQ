import { UiText } from "@/components/UiText";
import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { trpc } from "@/lib/trpc";
import { ensureHttps } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Search, ExternalLink, Copy, Check, Link2, Loader2 } from "lucide-react";
import { useState, useCallback } from "react";
import { toast } from "sonner";
import { PaginationBar } from "@/components/StatusBadge";
import { formatDateShort } from "@/lib/format";
import { PACKAGE_STATUS_MAP } from "@/lib/statusMaps";

export default function AdminProductLinks() {
  return (
    <AdminDashboardLayout>
      <AdminProductLinksContent />
    </AdminDashboardLayout>
  );
}

function AdminProductLinksContent() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [copiedId, setCopiedId] = useState<number | null>(null);

  const { data, isLoading, isError } = trpc.admin.packages.listWithUrl.useQuery(
    { page, limit: 50, search: search || undefined }
  );

  const items = (data as any)?.data ?? [];
  const total = (data as any)?.total ?? 0;

  const handleCopy = useCallback((id: number, url: string) => {
    navigator.clipboard.writeText(url).then(() => {
      setCopiedId(id);
      toast.success("已複製商品連結");
      setTimeout(() => setCopiedId(null), 2000);
    }).catch(() => {
      toast.error("複製失敗，請手動複製");
    });
  }, []);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
          <Link2 className="h-6 w-6 text-blue-600" />
          商品連結一覽
        </h1>
        <p className="text-muted-foreground mt-1"><UiText id="copy.8101ad4684bc4f3ea93b" fallback={"列出所有客戶填寫了商品連結的包裹，共 "} /><span className="font-semibold text-foreground">{total}</span> 筆
        </p>
      </div>

      {/* Search */}
      <div className="sticky top-0 z-10 rounded-lg bg-background py-2 relative max-w-md">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          className="pl-9"
          placeholder="搜尋物流編號、商品名稱、會員編號或姓名..."
          value={search}
          onChange={(e) => { setSearch(e.target.value); setPage(1); }}
        />
      </div>

      {/* Table */}
      {isLoading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : isError ? (
        <p role="alert" className="text-sm">商品連結讀取失敗，請稍後再試。</p>
      ) : items.length === 0 ? (
        <div className="text-center py-16 text-muted-foreground">
          <Link2 className="h-10 w-10 mx-auto mb-3 opacity-30" />
          <p>{search ? "找不到符合條件的包裹" : "目前沒有包裹填寫商品連結"}</p>
        </div>
      ) : (
        <div className="space-y-2">
          {items.map((pkg: any) => {
            const statusInfo = (PACKAGE_STATUS_MAP as any)?.[pkg.status];
            return (
              <div
                key={pkg.id}
                className="border rounded-lg p-4 bg-card hover:bg-muted/30 transition-colors"
              >
                <div className="flex flex-col sm:flex-row sm:items-start gap-3">
                  {/* Left: Package info */}
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-sm font-semibold text-foreground">
                        {pkg.trackingNumber}
                      </span>
                      {statusInfo && (
                        <Badge
                          variant="outline"
                          className="text-xs"
                          style={{ color: statusInfo.color, borderColor: statusInfo.color + "55" }}
                        >
                          {statusInfo.label}
                        </Badge>
                      )}
                    </div>
                    {pkg.productName && (
                      <p className="text-sm text-muted-foreground">{pkg.productName}</p>
                    )}
                    <div className="flex items-center gap-3 text-xs text-muted-foreground flex-wrap">
                      {pkg.memberNo && (
                        <span>會員 <span className="font-mono font-medium text-foreground">{pkg.memberNo}</span></span>
                      )}
                      {pkg.userName && (
                        <span>{pkg.userName}</span>
                      )}
                      <span>{formatDateShort(pkg.createdAt)}</span>
                    </div>
                  </div>

                  {/* Right: URL + actions */}
                  <div className="flex-1 min-w-0 space-y-2">
                    {/* Full URL text (selectable) */}
                    <p
                      className="text-xs font-mono text-muted-foreground break-all select-all bg-muted/50 rounded px-2 py-1.5 border"
                      title={pkg.productUrl}
                    >
                      {pkg.productUrl}
                    </p>
                    {/* Action buttons */}
                    <div className="flex items-center gap-2">
                      <a
                        href={ensureHttps(pkg.productUrl)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs text-blue-600 hover:text-blue-800 hover:underline"
                      >
                        <ExternalLink className="h-3 w-3" />
                        開啟連結
                      </a>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="min-h-11 px-2 text-xs"
                        onClick={() => handleCopy(pkg.id, pkg.productUrl)}
                      >
                        {copiedId === pkg.id ? (
                          <><Check className="h-3 w-3 mr-1 text-green-600" />已複製</>
                        ) : (
                          <><Copy className="h-3 w-3 mr-1" />複製商品連結</>
                        )}
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Pagination */}
      {total > 50 && (
        <PaginationBar page={page} total={total} limit={50} onPageChange={setPage} />
      )}
    </div>
  );
}

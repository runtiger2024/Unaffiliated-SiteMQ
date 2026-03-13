import { useState } from "react";
import { trpc } from "@/lib/trpc";
import UserDashboardLayout from "@/components/UserDashboardLayout";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FileText, Search, Receipt, ShieldAlert } from "lucide-react";
import { format } from "date-fns";
import { useAuth } from "@/_core/hooks/useAuth";
import { Link } from "wouter";

const STATUS_MAP: Record<string, { label: string; variant: "default" | "secondary" | "destructive" | "outline" }> = {
  issued: { label: "已開立", variant: "default" },
  voided: { label: "已作廢", variant: "destructive" },
  allowance: { label: "已折讓", variant: "secondary" },
  failed: { label: "開立失敗", variant: "destructive" },
};

export default function Invoices() {
  const [search, setSearch] = useState("");
  const { user } = useAuth();
  const { data: result, isLoading } = trpc.invoice.list.useQuery({});
  const { data: emailVerifyStatus } = trpc.auth.emailVerifyStatus.useQuery(undefined, {
    enabled: !!user,
    staleTime: 60_000,
  });
  const invoices = result?.data || [];

  const filtered = invoices.filter((inv: any) =>
    !search || inv.invoiceNumber?.includes(search) || inv.buyerName?.includes(search)
  );

  return (
    <UserDashboardLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold">我的發票</h1>
            <p className="text-muted-foreground mt-1">查看電子發票開立紀錄</p>
          </div>
          <div className="flex items-center gap-2">
            <Receipt className="w-8 h-8 text-primary" />
          </div>
        </div>

        {/* Email Verification Warning */}
        {user?.email && emailVerifyStatus && !emailVerifyStatus.emailVerified && (
          <div className="flex items-start gap-3 rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-800 px-4 py-3">
            <ShieldAlert className="h-5 w-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-amber-800 dark:text-amber-300">Email 尚未驗證</p>
              <p className="text-sm text-amber-700 dark:text-amber-400 mt-0.5">
                電子發票將無法寄送至您的信箱（{user.email}），請先完成 Email 驗證，確保發票正常送達。
              </p>
            </div>
            <Link href="/dashboard/profile">
              <Button size="sm" variant="outline" className="shrink-0 border-amber-400 text-amber-700 hover:bg-amber-100 dark:text-amber-300 dark:border-amber-700 dark:hover:bg-amber-900/30">
                前往驗證
              </Button>
            </Link>
          </div>
        )}

        {/* 搜尋 */}
        <div className="relative max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder="搜尋發票號碼或買受人..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>

        {/* 統計 */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <Card>
            <CardContent className="p-4 text-center">
              <p className="text-2xl font-bold text-primary">{invoices.length}</p>
              <p className="text-sm text-muted-foreground">總發票數</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4 text-center">
              <p className="text-2xl font-bold text-green-600">
                {invoices.filter((i: any) => i.status === "issued").length}
              </p>
              <p className="text-sm text-muted-foreground">已開立</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4 text-center">
              <p className="text-2xl font-bold text-red-600">
                {invoices.filter((i: any) => i.status === "voided").length}
              </p>
              <p className="text-sm text-muted-foreground">已作廢</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4 text-center">
              <p className="text-2xl font-bold text-amber-600">
                {invoices.filter((i: any) => i.status === "allowance").length}
              </p>
              <p className="text-sm text-muted-foreground">已折讓</p>
            </CardContent>
          </Card>
        </div>

        {/* 發票列表 */}
        {isLoading ? (
          <div className="text-center py-12 text-muted-foreground">載入中...</div>
        ) : filtered.length === 0 ? (
          <Card>
            <CardContent className="py-12 text-center text-muted-foreground">
              <FileText className="w-12 h-12 mx-auto mb-3 opacity-50" />
              <p>尚無發票紀錄</p>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-3">
            {filtered.map((inv: any) => (
              <Card key={inv.id} className="hover:shadow-md transition-shadow">
                <CardContent className="p-4">
                  <div className="flex items-center justify-between">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <FileText className="w-4 h-4 text-primary" />
                        <span className="font-mono font-semibold">
                          {inv.invoiceNumber || "待開立"}
                        </span>
                        <Badge variant={STATUS_MAP[inv.status]?.variant || "outline"}>
                          {STATUS_MAP[inv.status]?.label || inv.status}
                        </Badge>
                      </div>
                      <div className="text-sm text-muted-foreground">
                        <span>買受人：{inv.buyerName || "個人"}</span>
                        {inv.buyerTaxId && <span className="ml-3">統編：{inv.buyerTaxId}</span>}
                      </div>
                      <div className="text-sm text-muted-foreground">
                        開立日期：{inv.invoiceDate ? format(new Date(inv.invoiceDate), "yyyy/MM/dd") : "-"}
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="text-lg font-bold text-primary">
                        NT$ {Number(inv.totalAmount).toLocaleString()}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        稅額 NT$ {Number(inv.taxAmount).toLocaleString()}
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    </UserDashboardLayout>
  );
}

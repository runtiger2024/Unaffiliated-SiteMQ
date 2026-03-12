import { useState } from "react";
import { trpc } from "@/lib/trpc";
import UserDashboardLayout from "@/components/UserDashboardLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FileText, Search, Download, Receipt } from "lucide-react";
import { format } from "date-fns";

const STATUS_MAP: Record<string, { label: string; variant: "default" | "secondary" | "destructive" | "outline" }> = {
  issued: { label: "已開立", variant: "default" },
  voided: { label: "已作廢", variant: "destructive" },
  allowance: { label: "已折讓", variant: "secondary" },
  failed: { label: "開立失敗", variant: "destructive" },
};

export default function Invoices() {
  const [search, setSearch] = useState("");
  const { data: result, isLoading } = trpc.invoice.list.useQuery({});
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

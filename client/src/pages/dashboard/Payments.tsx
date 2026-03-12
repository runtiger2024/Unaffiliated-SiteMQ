import { trpc } from "@/lib/trpc";
import UserDashboardLayout from "@/components/UserDashboardLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { CreditCard, Building2, Store, ArrowLeftRight, Clock, CheckCircle2, XCircle } from "lucide-react";
import { format } from "date-fns";

const STATUS_MAP: Record<string, { label: string; variant: "default" | "secondary" | "destructive" | "outline" }> = {
  pending: { label: "處理中", variant: "secondary" },
  paid: { label: "已付款", variant: "default" },
  failed: { label: "付款失敗", variant: "destructive" },
  refunded: { label: "已退款", variant: "outline" },
  expired: { label: "已過期", variant: "destructive" },
};

const METHOD_MAP: Record<string, { label: string; icon: any }> = {
  credit_card: { label: "信用卡", icon: CreditCard },
  atm: { label: "ATM 轉帳", icon: Building2 },
  cvs_code: { label: "超商代碼", icon: Store },
  barcode: { label: "超商條碼", icon: Store },
  transfer: { label: "銀行轉帳", icon: ArrowLeftRight },
};

export default function Payments() {
  const { data: result, isLoading } = trpc.payment.list.useQuery({});
  const payments = (result as any)?.data || result || [];

  return (
    <UserDashboardLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold">付款紀錄</h1>
          <p className="text-muted-foreground mt-1">查看所有付款和交易紀錄</p>
        </div>

        {isLoading ? (
          <div className="text-center py-12 text-muted-foreground">載入中...</div>
        ) : payments.length === 0 ? (
          <Card>
            <CardContent className="py-12 text-center text-muted-foreground">
              <CreditCard className="w-12 h-12 mx-auto mb-3 opacity-50" />
              <p>尚無付款紀錄</p>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-3">
            {payments.map((p: any) => {
              const method = METHOD_MAP[p.paymentMethod] || { label: p.paymentMethod, icon: CreditCard };
              const MethodIcon = method.icon;
              const status = STATUS_MAP[p.status] || { label: p.status, variant: "outline" as const };

              return (
                <Card key={p.id} className="hover:shadow-md transition-shadow">
                  <CardContent className="p-4">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center">
                          <MethodIcon className="w-5 h-5 text-primary" />
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-medium">{method.label}</span>
                            <Badge variant={status.variant}>{status.label}</Badge>
                          </div>
                          <p className="text-sm text-muted-foreground">
                            {p.relatedType === "shipment" ? "集運單付款" :
                             p.relatedType === "wallet_topup" ? "錢包儲值" : "傢俱訂單"}
                            {" · "}
                            {format(new Date(p.createdAt), "yyyy/MM/dd HH:mm")}
                          </p>
                          <p className="text-xs text-muted-foreground font-mono">
                            {p.merchantTradeNo}
                          </p>
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="text-lg font-bold">NT$ {Number(p.amount).toLocaleString()}</p>
                        {p.bankCode && p.vAccount && (
                          <p className="text-xs text-muted-foreground">
                            {p.bankCode} - {p.vAccount}
                          </p>
                        )}
                        {p.paymentNo && (
                          <p className="text-xs text-muted-foreground">
                            代碼：{p.paymentNo}
                          </p>
                        )}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </UserDashboardLayout>
  );
}

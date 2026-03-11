import UserDashboardLayout from "@/components/UserDashboardLayout";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter, DialogClose } from "@/components/ui/dialog";
import { Wallet as WalletIcon, Plus, Minus, Loader2, ArrowUpRight, ArrowDownRight } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

const TX_TYPE_MAP: Record<string, { label: string; icon: any; color: string }> = {
  DEPOSIT: { label: "儲值", icon: ArrowDownRight, color: "text-green-600" },
  WITHDRAWAL: { label: "提款", icon: ArrowUpRight, color: "text-red-600" },
  PAYMENT: { label: "付款", icon: ArrowUpRight, color: "text-red-600" },
  REFUND: { label: "退款", icon: ArrowDownRight, color: "text-green-600" },
  REWARD: { label: "獎勵", icon: ArrowDownRight, color: "text-green-600" },
};

const TX_STATUS_MAP: Record<string, { label: string; color: string }> = {
  PENDING: { label: "待審核", color: "bg-yellow-100 text-yellow-700" },
  APPROVED: { label: "已通過", color: "bg-green-100 text-green-700" },
  REJECTED: { label: "已拒絕", color: "bg-red-100 text-red-700" },
  COMPLETED: { label: "已完成", color: "bg-blue-100 text-blue-700" },
};

export default function Wallet() {
  return (
    <UserDashboardLayout>
      <WalletContent />
    </UserDashboardLayout>
  );
}

function WalletContent() {
  const [page, setPage] = useState(1);
  const [showDeposit, setShowDeposit] = useState(false);
  const [showWithdraw, setShowWithdraw] = useState(false);

  const utils = trpc.useUtils();
  const { data: wallet, isLoading: walletLoading } = trpc.wallet.my.useQuery();
  const { data: transactions, isLoading: txLoading } = trpc.wallet.transactions.useQuery({ page, limit: 20 });

  const depositMutation = trpc.wallet.deposit.useMutation({
    onSuccess: () => { toast.success("儲值申請已提交，等待審核"); setShowDeposit(false); utils.wallet.my.invalidate(); utils.wallet.transactions.invalidate(); },
    onError: (e) => toast.error(e.message),
  });
  const withdrawMutation = trpc.wallet.withdraw.useMutation({
    onSuccess: () => { toast.success("提款申請已提交，等待審核"); setShowWithdraw(false); utils.wallet.my.invalidate(); utils.wallet.transactions.invalidate(); },
    onError: (e) => toast.error(e.message),
  });

  const handleDeposit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    depositMutation.mutate({
      amount: fd.get("amount") as string,
      paymentMethod: "BANK_TRANSFER",
      note: (fd.get("note") as string) || undefined,
    });
  };

  const handleWithdraw = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    withdrawMutation.mutate({
      amount: fd.get("amount") as string,
      bankInfo: fd.get("bankInfo") as string,
      note: (fd.get("note") as string) || undefined,
    });
  };

  const txItems = (transactions as any)?.data ?? [];
  const txTotal = (transactions as any)?.total ?? 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">我的錢包</h1>
        <p className="text-muted-foreground">管理您的錢包餘額和交易紀錄</p>
      </div>

      {/* Balance Card */}
      <Card className="bg-gradient-to-br from-primary/10 to-primary/5">
        <CardContent className="p-6">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-muted-foreground mb-1">錢包餘額</p>
              {walletLoading ? (
                <Loader2 className="h-6 w-6 animate-spin" />
              ) : (
                <p className="text-4xl font-bold">NT$ {wallet?.balance ?? "0"}</p>
              )}
              <p className="text-sm text-muted-foreground mt-2">點數：{wallet?.points ?? "0"}</p>
            </div>
            <WalletIcon className="h-12 w-12 text-primary/30" />
          </div>
          <div className="flex gap-3 mt-6">
            <Dialog open={showDeposit} onOpenChange={setShowDeposit}>
              <DialogTrigger asChild>
                <Button><Plus className="h-4 w-4 mr-1" />儲值</Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader><DialogTitle>儲值</DialogTitle></DialogHeader>
                <form onSubmit={handleDeposit} className="space-y-4">
                  <div><Label>金額 (NT$) *</Label><Input name="amount" type="number" min="1" step="1" required /></div>
                  <div><Label>備註</Label><Textarea name="note" placeholder="轉帳後五碼等資訊" /></div>
                  <p className="text-sm text-muted-foreground">請先轉帳至指定帳戶，提交後等待管理員審核。</p>
                  <DialogFooter>
                    <DialogClose asChild><Button variant="outline">取消</Button></DialogClose>
                    <Button type="submit" disabled={depositMutation.isPending}>
                      {depositMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-1" />}提交儲值
                    </Button>
                  </DialogFooter>
                </form>
              </DialogContent>
            </Dialog>

            <Dialog open={showWithdraw} onOpenChange={setShowWithdraw}>
              <DialogTrigger asChild>
                <Button variant="outline"><Minus className="h-4 w-4 mr-1" />提款</Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader><DialogTitle>提款</DialogTitle></DialogHeader>
                <form onSubmit={handleWithdraw} className="space-y-4">
                  <div><Label>金額 (NT$) *</Label><Input name="amount" type="number" min="1" step="1" required /></div>
                  <div><Label>銀行帳戶資訊 *</Label><Textarea name="bankInfo" required placeholder="銀行名稱、分行、帳號" /></div>
                  <div><Label>備註</Label><Textarea name="note" /></div>
                  <DialogFooter>
                    <DialogClose asChild><Button variant="outline">取消</Button></DialogClose>
                    <Button type="submit" disabled={withdrawMutation.isPending}>
                      {withdrawMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-1" />}提交提款
                    </Button>
                  </DialogFooter>
                </form>
              </DialogContent>
            </Dialog>
          </div>
        </CardContent>
      </Card>

      {/* Transactions */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">交易紀錄</CardTitle>
        </CardHeader>
        <CardContent>
          {txLoading ? (
            <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin" /></div>
          ) : txItems.length > 0 ? (
            <div className="space-y-3">
              {txItems.map((tx: any) => {
                const typeInfo = TX_TYPE_MAP[tx.type] ?? { label: tx.type, color: "text-gray-600" };
                const statusInfo = TX_STATUS_MAP[tx.status] ?? { label: tx.status, color: "bg-gray-100 text-gray-700" };
                const Icon = typeInfo.icon ?? ArrowUpRight;
                return (
                  <div key={tx.id} className="flex items-center justify-between py-2 border-b last:border-0">
                    <div className="flex items-center gap-3">
                      <div className={`h-8 w-8 rounded-full flex items-center justify-center bg-muted ${typeInfo.color}`}>
                        <Icon className="h-4 w-4" />
                      </div>
                      <div>
                        <p className="text-sm font-medium">{typeInfo.label}</p>
                        <p className="text-xs text-muted-foreground">{new Date(tx.createdAt).toLocaleDateString("zh-TW")}</p>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className={`font-medium ${parseFloat(tx.amount) >= 0 ? "text-green-600" : "text-red-600"}`}>
                        {parseFloat(tx.amount) >= 0 ? "+" : ""}NT$ {tx.amount}
                      </p>
                      <span className={`text-xs px-1.5 py-0.5 rounded ${statusInfo.color}`}>{statusInfo.label}</span>
                    </div>
                  </div>
                );
              })}
              {txTotal > 20 && (
                <div className="flex justify-center gap-2 pt-4">
                  <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>上一頁</Button>
                  <span className="text-sm text-muted-foreground self-center">第 {page} 頁</span>
                  <Button variant="outline" size="sm" disabled={txItems.length < 20} onClick={() => setPage(p => p + 1)}>下一頁</Button>
                </div>
              )}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground text-center py-8">暫無交易紀錄</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

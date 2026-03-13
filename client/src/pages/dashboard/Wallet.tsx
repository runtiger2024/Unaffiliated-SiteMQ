import UserDashboardLayout from "@/components/UserDashboardLayout";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter, DialogClose } from "@/components/ui/dialog";
import { Wallet as WalletIcon, Plus, Loader2, ArrowUpRight, ArrowDownRight, Star, Copy, Image as ImageIcon, Info, AlertTriangle, CreditCard, Building2 } from "lucide-react";
import { useState, useRef } from "react";
import { toast } from "sonner";

const TX_TYPE_MAP: Record<string, { label: string; icon: any; color: string }> = {
  DEPOSIT: { label: "儲值", icon: ArrowDownRight, color: "text-green-600" },
  WITHDRAWAL: { label: "提款", icon: ArrowUpRight, color: "text-red-600" },
  PAYMENT: { label: "付款", icon: ArrowUpRight, color: "text-red-600" },
  REFUND: { label: "退款", icon: ArrowDownRight, color: "text-green-600" },
  REWARD: { label: "推薦獎勵", icon: ArrowDownRight, color: "text-amber-600" },
  POINTS_REWARD: { label: "積分獎勵", icon: ArrowDownRight, color: "text-purple-600" },
  POINTS_EARN: { label: "積分退還", icon: ArrowDownRight, color: "text-purple-600" },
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
  const [txFilter, setTxFilter] = useState<string | undefined>();
  const [showDeposit, setShowDeposit] = useState(false);
  const [depositMethod, setDepositMethod] = useState<"BANK_TRANSFER" | "ECPAY_CREDIT" | "ECPAY_ATM" | "ECPAY_CVS">("BANK_TRANSFER");
  const [depositAmount, setDepositAmount] = useState("");
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofPreview, setProofPreview] = useState<string | null>(null);
  const proofRef = useRef<HTMLInputElement>(null);

  const utils = trpc.useUtils();
  const { data: wallet, isLoading: walletLoading } = trpc.wallet.my.useQuery();
  const { data: transactions, isLoading: txLoading } = trpc.wallet.transactions.useQuery({ page, limit: 20, type: txFilter });
  const { data: bankSetting } = trpc.public.setting.useQuery({ key: "bank_info" });
  const { data: featureConfigSetting } = trpc.public.setting.useQuery({ key: "feature_config" });

  // Parse feature config
  const featureConfig = (() => {
    try {
      const raw = (featureConfigSetting as any)?.value;
      return raw ? (typeof raw === "string" ? JSON.parse(raw) : raw) : { walletEnabled: true, ecpayFeeRate: 0.03 };
    } catch { return { walletEnabled: true, ecpayFeeRate: 0.03 }; }
  })();
  const ecpayFeeRate: number = featureConfig.ecpayFeeRate ?? 0.03;
  const isEcpayMethod = depositMethod !== "BANK_TRANSFER";
  const parsedAmount = parseFloat(depositAmount) || 0;
  const ecpayFee = isEcpayMethod ? Math.round(parsedAmount * ecpayFeeRate) : 0;
  const totalAmount = parsedAmount + ecpayFee;

  const depositMutation = trpc.wallet.deposit.useMutation({
    onSuccess: () => {
      toast.success("儲值申請已提交，等待管理員審核");
      setShowDeposit(false);
      setProofFile(null);
      setProofPreview(null);
      setDepositAmount("");
      utils.wallet.my.invalidate();
      utils.wallet.transactions.invalidate();
    },
    onError: (e) => toast.error(e.message),
  });

  const ecpayDepositMutation = trpc.payment.createEcpayOrder.useMutation({
    onSuccess: (data: any) => {
      if (data?.paymentUrl) {
        window.location.href = data.paymentUrl;
      } else if (data?.formHtml) {
        // POST form submission
        const div = document.createElement("div");
        div.innerHTML = data.formHtml;
        document.body.appendChild(div);
        const form = div.querySelector("form");
        if (form) form.submit();
      } else {
        toast.error("無法建立綠界支付訂單");
      }
    },
    onError: (e) => toast.error(e.message),
  });

  const handleProofChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setProofFile(file);
      const reader = new FileReader();
      reader.onload = () => setProofPreview(reader.result as string);
      reader.readAsDataURL(file);
    }
  };

  const handleDeposit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const amount = fd.get("amount") as string;

    // Handle ECPay payment methods
    if (depositMethod !== "BANK_TRANSFER") {
      const ecpayMethodMap: Record<string, "credit_card" | "atm" | "cvs_code"> = {
        ECPAY_CREDIT: "credit_card",
        ECPAY_ATM: "atm",
        ECPAY_CVS: "cvs_code",
      };
      const paymentMethod = ecpayMethodMap[depositMethod] ?? "credit_card";
      const returnUrl = `${window.location.origin}/api/ecpay/callback`;
      const clientBackUrl = `${window.location.origin}/dashboard/wallet?payment=success`;
      ecpayDepositMutation.mutate({
        amount: totalAmount,
        relatedType: "wallet_topup",
        paymentMethod,
        itemName: `小跑豬錢包儲值 NT$${totalAmount}`,
        returnUrl,
        clientBackUrl,
      });
      return;
    }

    // Bank transfer
    let proofBase64: string | undefined;
    if (proofFile) {
      const reader = new FileReader();
      proofBase64 = await new Promise<string>((resolve) => {
        reader.onload = () => {
          const base64 = (reader.result as string).split(",")[1];
          resolve(base64);
        };
        reader.readAsDataURL(proofFile);
      });
    }
    depositMutation.mutate({
      amount,
      paymentMethod: "BANK_TRANSFER",
      proofImageBase64: proofBase64,
      note: (fd.get("note") as string) || undefined,
    });
  };

  const copyText = (text: string) => {
    navigator.clipboard.writeText(text).then(() => toast.success("已複製到剪貼簿"));
  };

  const txItems = (transactions as any)?.data ?? [];
  const txTotal = (transactions as any)?.total ?? 0;
  const balance = wallet ? parseFloat(wallet.balance as string) : 0;
  const points = wallet ? parseFloat(wallet.points as string) : 0;

  // Parse bank info
  const bankInfo = bankSetting?.value ? (() => {
    try { return JSON.parse(bankSetting.value); } catch { return null; }
  })() : null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">我的錢包</h1>
        <p className="text-muted-foreground">管理您的錢包餘額、積分和交易紀錄</p>
      </div>

      {/* Balance & Points Cards */}
      <div className="grid sm:grid-cols-2 gap-4">
        <Card className="bg-gradient-to-br from-primary/10 to-primary/5 border-primary/20">
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground mb-1">錢包餘額</p>
                {walletLoading ? (
                  <Loader2 className="h-6 w-6 animate-spin" />
                ) : (
                  <p className="text-3xl font-bold">NT$ {balance.toLocaleString()}</p>
                )}
              </div>
              <WalletIcon className="h-10 w-10 text-primary/30" />
            </div>
            <div className="flex gap-2 mt-4">
              <Dialog open={showDeposit} onOpenChange={(o) => { setShowDeposit(o); if (!o) { setProofFile(null); setProofPreview(null); } }}>
                <DialogTrigger asChild>
                  <Button size="sm"><Plus className="h-4 w-4 mr-1" />儲值</Button>
                </DialogTrigger>
                <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
                  <DialogHeader><DialogTitle>錢包儲值</DialogTitle></DialogHeader>
                  <form onSubmit={handleDeposit} className="space-y-4">
                    {/* Important Notice */}
                    <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-sm space-y-1.5">
                      <p className="font-semibold text-amber-700 flex items-center gap-1.5">
                        <AlertTriangle className="h-4 w-4 flex-shrink-0" />重要聲明
                      </p>
                      <ul className="text-amber-700 space-y-1 text-xs list-disc list-inside">
                        <li>錢包餘額<strong>僅限消費使用</strong>，不可提現或轉出</li>
                        <li>儲值後<strong>不可轉讓</strong>給其他帳號</li>
                        <li>儲值金額<strong>不可兌換現金</strong>，亦不計息</li>
                        <li>帳號停用時，未使用餘額依本公司條款處理</li>
                      </ul>
                    </div>

                    {/* Payment Method Selection */}
                    <div>
                      <Label className="text-sm font-medium">儲值方式</Label>
                      <div className="grid grid-cols-2 gap-2 mt-2">
                        {[
                          { value: "BANK_TRANSFER", icon: Building2, label: "銀行轉帳", desc: "管理員審核後入帳" },
                          { value: "ECPAY_CREDIT", icon: CreditCard, label: "信用卡", desc: `加收 ${(ecpayFeeRate * 100).toFixed(0)}% 手續費` },
                          { value: "ECPAY_ATM", icon: Building2, label: "ATM 轉帳", desc: `加收 ${(ecpayFeeRate * 100).toFixed(0)}% 手續費` },
                          { value: "ECPAY_CVS", icon: CreditCard, label: "超商代碼", desc: `加收 ${(ecpayFeeRate * 100).toFixed(0)}% 手續費` },
                        ].map(opt => (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => setDepositMethod(opt.value as any)}
                            className={`flex items-center gap-2 p-3 rounded-lg border-2 text-left transition-all ${
                              depositMethod === opt.value
                                ? "border-primary bg-primary/5"
                                : "border-border hover:border-primary/40"
                            }`}
                          >
                            <opt.icon className="h-4 w-4 shrink-0 text-muted-foreground" />
                            <div>
                              <p className="text-xs font-semibold">{opt.label}</p>
                              <p className="text-[10px] text-muted-foreground">{opt.desc}</p>
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Bank Info - only show for bank transfer */}
                    {depositMethod === "BANK_TRANSFER" && bankInfo ? (
                      <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 text-sm space-y-2">
                        <p className="font-semibold text-blue-700 flex items-center gap-1.5">
                          <Info className="h-4 w-4 flex-shrink-0" />請轉帳至以下帳戶
                        </p>
                        <div className="space-y-1.5">
                          {bankInfo.bankName && (
                            <div className="flex items-center justify-between">
                              <span className="text-muted-foreground text-xs">銀行</span>
                              <span className="font-medium text-sm">{bankInfo.bankName}</span>
                            </div>
                          )}
                          {bankInfo.branch && (
                            <div className="flex items-center justify-between">
                              <span className="text-muted-foreground text-xs">分行</span>
                              <span className="font-medium text-sm">{bankInfo.branch}</span>
                            </div>
                          )}
                          {bankInfo.account && (
                            <div className="flex items-center justify-between">
                              <span className="text-muted-foreground text-xs">帳號</span>
                              <div className="flex items-center gap-1.5">
                                <span className="font-mono font-semibold text-sm tracking-wider">{bankInfo.account}</span>
                                <button type="button" onClick={() => copyText(bankInfo.account)}
                                  className="text-blue-600 hover:text-blue-800 transition-colors">
                                  <Copy className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                          )}
                          {bankInfo.holder && (
                            <div className="flex items-center justify-between">
                              <span className="text-muted-foreground text-xs">戶名</span>
                              <span className="font-medium text-sm">{bankInfo.holder}</span>
                            </div>
                          )}
                          {bankInfo.swiftCode && (
                            <div className="flex items-center justify-between">
                              <span className="text-muted-foreground text-xs">SWIFT</span>
                              <span className="font-mono font-medium text-sm">{bankInfo.swiftCode}</span>
                            </div>
                          )}
                        </div>
                        <p className="text-xs text-blue-600 mt-1">轉帳完成後，請填寫金額並上傳轉帳截圖，管理員審核後將自動入帳</p>
                      </div>
                    ) : depositMethod === "BANK_TRANSFER" ? (
                      <div className="bg-muted/50 border rounded-lg p-3 text-sm text-center text-muted-foreground">
                        <Info className="h-4 w-4 mx-auto mb-1" />
                        請聯絡客服取得收款帳號資訊
                      </div>
                    ) : null}

                    {/* ECPay notice */}
                    {depositMethod !== "BANK_TRANSFER" && (
                      <div className="bg-green-50 border border-green-200 rounded-lg p-3 text-sm">
                        <p className="font-semibold text-green-700 flex items-center gap-1.5 mb-1">
                          <CreditCard className="h-4 w-4 flex-shrink-0" />綠界支付
                        </p>
                        <p className="text-green-700 text-xs">使用綠界支付將加收 <strong>{(ecpayFeeRate * 100).toFixed(0)}% 手續費</strong>，點擊「前往付款」後將跳轉至綠界付款頁面，付款完成後錢包將自動儲入儲值金額（不含手續費）。</p>
                      </div>
                    )}

                    <div>
                      <Label>儲值金額 (NT$) <span className="text-red-500">*</span></Label>
                      <Input
                        name="amount"
                        type="number"
                        min="1"
                        step="1"
                        required
                        placeholder="請輸入儲值金額"
                        className="mt-1"
                        value={depositAmount}
                        onChange={(e) => setDepositAmount(e.target.value)}
                      />
                      {/* Fee breakdown for ECPay */}
                      {isEcpayMethod && parsedAmount > 0 && (
                        <div className="mt-2 p-2.5 rounded-lg bg-muted/50 text-xs space-y-1">
                          <div className="flex justify-between">
                            <span className="text-muted-foreground">儲值金額</span>
                            <span>NT$ {parsedAmount.toLocaleString()}</span>
                          </div>
                          <div className="flex justify-between text-orange-600">
                            <span>手續費 ({(ecpayFeeRate * 100).toFixed(0)}%)</span>
                            <span>+ NT$ {ecpayFee.toLocaleString()}</span>
                          </div>
                          <div className="flex justify-between font-semibold border-t pt-1">
                            <span>實際付款金額</span>
                            <span className="text-primary">NT$ {totalAmount.toLocaleString()}</span>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Proof Upload - only for bank transfer */}
                    {depositMethod === "BANK_TRANSFER" && (
                      <>
                        <div>
                          <Label>轉帳憑證截圖 <span className="text-muted-foreground text-xs">（建議上傳）</span></Label>
                          <div className="mt-1">
                            <input type="file" ref={proofRef} accept="image/*" onChange={handleProofChange} className="hidden" />
                            {proofPreview ? (
                              <div className="relative">
                                <img src={proofPreview} alt="憑證預覽" className="w-full max-h-40 object-contain rounded-lg border" />
                                <button type="button"
                                  className="absolute top-1 right-1 bg-red-500 text-white rounded-full w-5 h-5 flex items-center justify-center text-xs hover:bg-red-600"
                                  onClick={() => { setProofFile(null); setProofPreview(null); if (proofRef.current) proofRef.current.value = ""; }}>
                                  ×
                                </button>
                              </div>
                            ) : (
                              <button type="button" onClick={() => proofRef.current?.click()}
                                className="w-full border-2 border-dashed rounded-lg p-4 text-center text-sm text-muted-foreground hover:border-primary/50 hover:bg-primary/5 transition-colors">
                                <ImageIcon className="h-6 w-6 mx-auto mb-1 text-muted-foreground/50" />
                                點擊上傳轉帳截圖
                              </button>
                            )}
                          </div>
                        </div>
                        <div>
                          <Label>備註 <span className="text-muted-foreground text-xs">（轉帳後五碼、轉帳時間等）</span></Label>
                          <Textarea name="note" placeholder="例：轉帳後五碼 12345，轉帳時間 14:30" className="mt-1" />
                        </div>
                      </>
                    )}

                    <DialogFooter>
                      <DialogClose asChild><Button variant="outline" type="button">取消</Button></DialogClose>
                      <Button type="submit" disabled={depositMutation.isPending || ecpayDepositMutation.isPending}>
                        {(depositMutation.isPending || ecpayDepositMutation.isPending) && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
                        {depositMethod === "BANK_TRANSFER" ? "提交儲值申請" : "前往綠界付款"}
                      </Button>
                    </DialogFooter>
                  </form>
                </DialogContent>
              </Dialog>
            </div>
          </CardContent>
        </Card>

        <Card className="bg-gradient-to-br from-amber-500/10 to-amber-500/5 border-amber-500/20">
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground mb-1">可用積分</p>
                {walletLoading ? (
                  <Loader2 className="h-6 w-6 animate-spin" />
                ) : (
                  <p className="text-3xl font-bold text-amber-600">{points.toLocaleString()}</p>
                )}
              </div>
              <Star className="h-10 w-10 text-amber-500/30" />
            </div>
            <p className="text-xs text-muted-foreground mt-3">
              積分可在建立集運單時折抵運費，1 積分 = NT$ 1
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Transactions */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between flex-wrap gap-2">
            <CardTitle className="text-lg">交易紀錄</CardTitle>
            <div className="flex gap-1 flex-wrap">
              <Button variant={!txFilter ? "default" : "outline"} size="sm" className="text-xs h-7"
                onClick={() => { setTxFilter(undefined); setPage(1); }}>全部</Button>
              {Object.entries(TX_TYPE_MAP).map(([key, { label }]) => (
                <Button key={key} variant={txFilter === key ? "default" : "outline"} size="sm" className="text-xs h-7"
                  onClick={() => { setTxFilter(key); setPage(1); }}>{label}</Button>
              ))}
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {txLoading ? (
            <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin" /></div>
          ) : txItems.length > 0 ? (
            <div className="space-y-2">
              {txItems.map((tx: any) => {
                const typeInfo = TX_TYPE_MAP[tx.type] ?? { label: tx.type, icon: ArrowUpRight, color: "text-gray-600" };
                const statusInfo = TX_STATUS_MAP[tx.status] ?? { label: tx.status, color: "bg-gray-100 text-gray-700" };
                const Icon = typeInfo.icon ?? ArrowUpRight;
                const amount = parseFloat(tx.amount);
                const pointsChange = tx.pointsChange ? parseFloat(tx.pointsChange) : 0;
                return (
                  <div key={tx.id} className="flex items-center justify-between py-3 border-b last:border-0">
                    <div className="flex items-center gap-3">
                      <div className={`h-9 w-9 rounded-full flex items-center justify-center bg-muted ${typeInfo.color}`}>
                        <Icon className="h-4 w-4" />
                      </div>
                      <div>
                        <p className="text-sm font-medium">{typeInfo.label}</p>
                        <p className="text-xs text-muted-foreground">
                          {new Date(tx.createdAt).toLocaleString("zh-TW", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })}
                        </p>
                        {tx.description && <p className="text-xs text-muted-foreground truncate max-w-[200px]">{tx.description}</p>}
                      </div>
                    </div>
                    <div className="text-right">
                      {pointsChange !== 0 ? (
                        <p className={`font-semibold text-sm ${pointsChange > 0 ? "text-purple-600" : "text-red-600"}`}>
                          {pointsChange > 0 ? "+" : ""}{pointsChange.toLocaleString()} 積分
                        </p>
                      ) : (
                        <p className={`font-semibold text-sm ${amount >= 0 ? "text-green-600" : "text-red-600"}`}>
                          {amount >= 0 ? "+" : ""}NT$ {Math.abs(amount).toLocaleString()}
                        </p>
                      )}
                      <span className={`text-[10px] px-1.5 py-0.5 rounded ${statusInfo.color}`}>{statusInfo.label}</span>
                    </div>
                  </div>
                );
              })}
              {txTotal > 20 && (
                <div className="flex justify-center gap-2 pt-4">
                  <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>上一頁</Button>
                  <span className="text-sm text-muted-foreground self-center">第 {page} 頁，共 {Math.ceil(txTotal / 20)} 頁</span>
                  <Button variant="outline" size="sm" disabled={txItems.length < 20} onClick={() => setPage(p => p + 1)}>下一頁</Button>
                </div>
              )}
            </div>
          ) : (
            <div className="text-center py-10">
              <WalletIcon className="h-10 w-10 text-muted-foreground/30 mx-auto mb-3" />
              <p className="text-sm text-muted-foreground">暫無交易紀錄</p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

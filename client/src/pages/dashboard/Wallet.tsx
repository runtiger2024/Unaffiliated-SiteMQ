import { useLanguage } from "@/contexts/LanguageContext";
import UserDashboardLayout from "@/components/UserDashboardLayout";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter, DialogClose } from "@/components/ui/dialog";
import { Wallet as WalletIcon, Plus, Loader2, ArrowUpRight, ArrowDownRight, Star, Copy, Image as ImageIcon, Info, AlertTriangle, CreditCard, Building2, Shield, Zap } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { useState, useRef, useEffect } from "react";
import { toast } from "sonner";
import { TX_STATUS_MAP } from "@/lib/statusMaps";
import { PaginationBar } from "@/components/StatusBadge";
import { formatDate, formatDateShort, formatCurrency } from "@/lib/format";
import { useLocation } from "wouter";

const TX_TYPE_MAP: Record<string, { label: string; icon: any; color: string }> = {
  DEPOSIT: { label: "儲值", icon: ArrowDownRight, color: "text-green-600" },
  WITHDRAWAL: { label: "提款", icon: ArrowUpRight, color: "text-red-600" },
  PAYMENT: { label: "付款", icon: ArrowUpRight, color: "text-red-600" },
  REFUND: { label: "退款", icon: ArrowDownRight, color: "text-green-600" },
  REWARD: { label: "推薦獎勵", icon: ArrowDownRight, color: "text-amber-600" },
  POINTS_REWARD: { label: "積分獎勵", icon: ArrowDownRight, color: "text-purple-600" },
  POINTS_EARN: { label: "積分退還", icon: ArrowDownRight, color: "text-purple-600" },
};

const DEFAULT_WALLET_DEPOSIT_DISCLAIMER_CLAUSES = [
  { num: 1, text: "錢包餘額僅限消費使用，不可提現或轉出至任何外部帳戶。" },
  { num: 2, text: "儲值後不可轉讓給其他帳號，也不可用於任何商業目的。" },
  { num: 3, text: "儲值金額不可兌換現金，亦不計息。" },
  { num: 4, text: "帳號停用時，未使用餘額依本公司服務條款處理，不保證退款。" },
  { num: 5, text: "儲值實際入帳時間依審核流程而定，一般為 1 至 3 個工作日。" },
  { num: 6, text: "本公司保留對儲值金額進行審核的權利，如發現異常儲值將不予入帳。" },
];

// TX_STATUS_MAP imported from @/lib/statusMaps

export default function Wallet() {
  return (
    <UserDashboardLayout>
      <WalletContent />
    </UserDashboardLayout>
  );
}

function WalletContent() {
  const { t } = useLanguage();
  const [page, setPage] = useState(1);
  const [txFilter, setTxFilter] = useState<string | undefined>();
  const [showDeposit, setShowDeposit] = useState(false);
  const [showDisclaimerDialog, setShowDisclaimerDialog] = useState(false);
  const [disclaimerAgreed, setDisclaimerAgreed] = useState(false);
  const [depositDisclaimerAccepted, setDepositDisclaimerAccepted] = useState(false);
  const [depositMethod, setDepositMethod] = useState<"BANK_TRANSFER" | "ECPAY_CREDIT" | "ECPAY_ATM" | "ECPAY_CVS" | "NEWEBPAY_CREDIT" | "NEWEBPAY_VACC" | "NEWEBPAY_CVS" | "SINOPAC_CREDIT" | "SINOPAC_VACC">("BANK_TRANSFER");
  const [depositAmount, setDepositAmount] = useState("");
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofPreview, setProofPreview] = useState<string | null>(null);
  const proofRef = useRef<HTMLInputElement>(null);
  // 發票資訊（非必填）
  const [depositTaxId, setDepositTaxId] = useState("");
  const [depositInvoiceTitle, setDepositInvoiceTitle] = useState("");

  const utils = trpc.useUtils();
  const [, setLocation] = useLocation();
  const { data: featureConfigSetting } = trpc.public.setting.useQuery({ key: "feature_config" });

  // Parse feature config
  const featureConfig = (() => {
    try {
      const raw = (featureConfigSetting)?.value;
      return raw ? (typeof raw === "string" ? JSON.parse(raw) : raw) : { walletEnabled: false, ecpayEnabled: false, ecpayFeeRate: 0.03 };
    } catch { return { walletEnabled: false, ecpayEnabled: false, ecpayFeeRate: 0.03 }; }
  })();
  const onlinePaymentsEnabled: boolean = featureConfig.onlinePaymentsEnabled === true;
  const walletEnabled: boolean = featureConfig.walletEnabled === true;
  const ecpayEnabled: boolean = onlinePaymentsEnabled && featureConfig.ecpayEnabled === true;
  const newebpayEnabled: boolean = onlinePaymentsEnabled && featureConfig.newebpayEnabled === true;
  const sinopacEnabled: boolean = onlinePaymentsEnabled && featureConfig.sinopacEnabled === true;
  const ecpayFeeRate: number = Number(featureConfig.ecpayFeeRate ?? 0.03);
  // 藍新手續費率：讀取 newebpayFeeRate，若未設定則預設與綠界相同
  const newebpayFeeRate: number = Number(featureConfig.newebpayFeeRate ?? ecpayFeeRate);
  // 豐收款手續費率：讀取 sinopacFeeRate，若未設定則預設與綠界相同
  const sinopacFeeRate: number = Number(featureConfig.sinopacFeeRate ?? ecpayFeeRate);

  const { data: wallet, isLoading: walletLoading } = trpc.wallet.my.useQuery(undefined, { enabled: walletEnabled });
  const { data: transactions, isLoading: txLoading } = trpc.wallet.transactions.useQuery({ page, limit: 20, type: txFilter }, { enabled: walletEnabled });
  const { data: bankSetting } = trpc.public.setting.useQuery({ key: "bank_info" }, { enabled: walletEnabled });
  const { data: walletDisclaimerData, isLoading: walletDisclaimerLoading } = trpc.public.getWalletDepositDisclaimer.useQuery(undefined, { enabled: walletEnabled });
  const walletDisclaimerClauses = walletDisclaimerData?.clauses?.length
    ? walletDisclaimerData.clauses
    : DEFAULT_WALLET_DEPOSIT_DISCLAIMER_CLAUSES;

  // Redirect if wallet is disabled
  useEffect(() => {
    if (featureConfigSetting !== undefined && !walletEnabled) {
      setLocation("/dashboard");
    }
  }, [walletEnabled, featureConfigSetting, setLocation]);

  // 處理藍新金流付款完成後的 URL 參數通知
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const paymentStatus = params.get("payment");
    if (paymentStatus === "success") {
      toast.success("儲值成功！金額將在幾分鐘內更新至您的錢包。");
      // 刷新錢包和交易記錄
      utils.wallet.my.invalidate();
      utils.wallet.transactions.invalidate();
      // 清除 URL 參數，避免重整後再次觸發
      window.history.replaceState({}, "", window.location.pathname);
    } else if (paymentStatus === "failed") {
      toast.error("付款失敗或已取消，請重試或改用其他付款方式。");
      window.history.replaceState({}, "", window.location.pathname);
    }
  }, [utils]);
  const isEcpayMethod = depositMethod.startsWith("ECPAY_");
  const isNewebpayMethod = depositMethod.startsWith("NEWEBPAY_");
  const isSinopacMethod = depositMethod.startsWith("SINOPAC_");
  const isOnlinePayment = isEcpayMethod || isNewebpayMethod || isSinopacMethod;
  const parsedAmount = parseFloat(depositAmount) || 0;
  // 依付款方式選擇對應的手續費率
  const activeFeeRate = isNewebpayMethod ? newebpayFeeRate : isSinopacMethod ? sinopacFeeRate : ecpayFeeRate;
  const ecpayFee = isOnlinePayment ? Math.round(parsedAmount * activeFeeRate) : 0;
  // 確保 totalAmount 為整數（藍新規格：Amt 必須為正整數）
  const totalAmount = Math.round(parsedAmount + ecpayFee);

  const depositMutation = trpc.wallet.deposit.useMutation({
    onSuccess: () => {
      toast.success("儲值申請已提交，等待管理員審核");
      setShowDeposit(false);
      setProofFile(null);
      setProofPreview(null);
      setDepositAmount("");
      setDepositTaxId("");
      setDepositInvoiceTitle("");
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

  const sinopacDepositMutation = trpc.payment.createSinopacOrder.useMutation({
    onSuccess: (data: any) => {
      if (data?.payUrl) {
        // 豐收款信用卡：直接跳轉到付款頁面
        window.location.href = data.payUrl;
      } else if (data?.virtualAccount) {
        // 豐收款號號轉帳：顯示號號帳號
        toast.success(`號號帳號已產生：${data.virtualAccount}，請於 ${data.expireDate ?? "3 天"} 內完成轉帳`);
      } else {
        toast.error("無法建立豐收款訂單");
      }
    },
    onError: (e) => toast.error(e.message),
  });

  const newebpayDepositMutation = trpc.payment.createNewebpayOrder.useMutation({
    onSuccess: (data: any) => {
      if (data?.formHtml) {
        // 藍新金流需要以 POST 表單提交至 gateway
        // 使用 setTimeout 確保在 React render cycle 完成後再提交
        setTimeout(() => {
          const container = document.createElement("div");
          container.style.display = "none";
          // 將 formHtml 中的 script 標籤移除，改用原生 JS 提交
          const htmlWithoutScript = data.formHtml.replace(/<script[\s\S]*?<\/script>/gi, "");
          container.innerHTML = htmlWithoutScript;
          document.body.appendChild(container);
          const form = container.querySelector("form") as HTMLFormElement | null;
          if (form) {
            form.submit();
          } else {
            document.body.removeChild(container);
            toast.error("藍新付款表單產生失敗，請重試");
          }
        }, 100);
      } else {
        toast.error("無法建立藍新支付訂單");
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

    if (!depositDisclaimerAccepted) {
      toast.error("請先閱讀並同意儲值免責聲明");
      setShowDeposit(false);
      setShowDisclaimerDialog(true);
      return;
    }

    if (depositMethod === "BANK_TRANSFER" && !proofFile) {
      toast.error("銀行轉帳儲值必須先上傳轉帳憑證截圖");
      return;
    }

    // Handle ECPay payment methods
    if (isEcpayMethod) {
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

    // Handle Sinopac (豐收款) payment methods
    if (isSinopacMethod) {
      const sinopacPayTypeMap: Record<string, "C" | "A"> = {
        SINOPAC_CREDIT: "C",
        SINOPAC_VACC: "A",
      };
      const payType = sinopacPayTypeMap[depositMethod] ?? "C";
      sinopacDepositMutation.mutate({
        amount: totalAmount,
        relatedType: "wallet_topup",
        payType,
        itemDesc: `小跑豬錢包儲値 NT$${totalAmount}`,
        origin: window.location.origin,
      });
      return;
    }

    // Handle NewebPay payment methods
    if (isNewebpayMethod) {
      const newebpayMethodMap: Record<string, "CREDIT" | "VACC" | "CVS"> = {
        NEWEBPAY_CREDIT: "CREDIT",
        NEWEBPAY_VACC: "VACC",
        NEWEBPAY_CVS: "CVS",
      };
      const paymentType = newebpayMethodMap[depositMethod] ?? "CREDIT";
      newebpayDepositMutation.mutate({
        amount: totalAmount,
        relatedType: "wallet_topup",
        paymentType,
        itemDesc: `小跑豬錢包儲值 NT$${totalAmount}`,
        origin: window.location.origin,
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
      taxId: depositTaxId.trim() || undefined,
      invoiceTitle: depositInvoiceTitle.trim() || undefined,
    });
  };

  const copyText = (text: string) => {
    navigator.clipboard.writeText(text).then(() => toast.success("已複製到剪貼簿"));
  };

  const txItems = (transactions)?.data ?? [];
  const txTotal = (transactions)?.total ?? 0;
  const balance = wallet ? parseFloat(wallet.balance as string) : 0;
  const points = wallet ? parseFloat(wallet.points as string) : 0;

  // Parse bank info - handle both string (JSON.stringify'd) and object (direct json field)
  const bankInfo = (() => {
    const raw = bankSetting?.value;
    if (!raw) return null;
    if (typeof raw === "object") return raw;
    if (typeof raw === "string") {
      try { return JSON.parse(raw); } catch { return null; }
    }
    return null;
  })();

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
              {/* Disclaimer Dialog - shown before deposit dialog */}
              <Dialog open={showDisclaimerDialog} onOpenChange={(o) => { setShowDisclaimerDialog(o); if (!o) setDisclaimerAgreed(false); }}>
                <DialogContent className="max-w-md">
                  <DialogHeader>
                    <DialogTitle className="flex items-center gap-2">
                      <Shield className="h-5 w-5 text-amber-500" />
                      儲値免責聲明
                    </DialogTitle>
                  </DialogHeader>
                  <div className="space-y-4">
                    <div className="bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800 rounded-lg p-4 text-sm">
                      <p className="font-semibold text-amber-800 dark:text-amber-200 mb-2">請仔細閱讀以下條款：</p>
                      {walletDisclaimerLoading ? (
                        <div className="flex items-center justify-center py-5 text-xs text-amber-700">
                          <Loader2 className="h-4 w-4 animate-spin mr-2" />載入條款中...
                        </div>
                      ) : (
                        <ol className="text-amber-700 dark:text-amber-300 space-y-2 text-xs list-decimal list-inside">
                          {walletDisclaimerClauses.map((clause: { num: number; text: string }, index: number) => (
                            <li key={`${clause.num}-${index}`}>{clause.text}</li>
                          ))}
                        </ol>
                      )}
                    </div>
                    <div className="flex items-start gap-3 p-3 border rounded-lg">
                      <Checkbox
                        id="disclaimer-agree"
                        checked={disclaimerAgreed}
                        onCheckedChange={(v) => setDisclaimerAgreed(v === true)}
                        className="mt-0.5"
                      />
                      <label htmlFor="disclaimer-agree" className="text-sm cursor-pointer">
                        我已閱讀並同意上述免責聲明，確認儲値金額不可提現且不可轉讓
                      </label>
                    </div>
                    <div className="flex gap-2 justify-end">
                      <Button variant="outline" onClick={() => setShowDisclaimerDialog(false)}>{t("取消")}</Button>
                      <Button
                        disabled={!disclaimerAgreed || walletDisclaimerLoading}
                        onClick={() => {
                          setShowDisclaimerDialog(false);
                          setDisclaimerAgreed(false);
                          setDepositDisclaimerAccepted(true);
                          setShowDeposit(true);
                        }}
                      >
                        同意並繼續儲値
                      </Button>
                    </div>
                  </div>
                </DialogContent>
              </Dialog>

              <Dialog open={showDeposit} onOpenChange={(o) => { setShowDeposit(o); if (!o) { setProofFile(null); setProofPreview(null); setDepositDisclaimerAccepted(false); } }}>
                <DialogTrigger asChild>
                  <Button size="sm" onClick={(e) => { e.preventDefault(); setDepositDisclaimerAccepted(false); setDisclaimerAgreed(false); setShowDisclaimerDialog(true); }}><Plus className="h-4 w-4 mr-1" />儲値</Button>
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
                          { value: "BANK_TRANSFER", icon: Building2, label: "銀行轉帳", desc: "管理員審核後入帳", group: "" },
                          ...(ecpayEnabled ? [
                            { value: "ECPAY_CREDIT", icon: CreditCard, label: "信用卡 (綠界)", desc: `加收 ${(ecpayFeeRate * 100).toFixed(0)}% 手續費`, group: "ecpay" },
                            { value: "ECPAY_ATM", icon: Building2, label: "ATM 轉帳 (綠界)", desc: `加收 ${(ecpayFeeRate * 100).toFixed(0)}% 手續費`, group: "ecpay" },
                            { value: "ECPAY_CVS", icon: CreditCard, label: "超商代碼 (綠界)", desc: `加收 ${(ecpayFeeRate * 100).toFixed(0)}% 手續費`, group: "ecpay" },
                          ] : []),
                          ...(newebpayEnabled ? [
                            { value: "NEWEBPAY_CREDIT", icon: Zap, label: "信用卡 (藍新)", desc: `加收 ${(newebpayFeeRate * 100).toFixed(0)}% 手續費`, group: "newebpay" },
                            // NEWEBPAY_VACC 和 NEWEBPAY_CVS 已隱藏，僅開放信用卡付款
                          ] : []),
                          ...(sinopacEnabled ? [
                            { value: "SINOPAC_CREDIT", icon: CreditCard, label: "信用卡 (豐收款)", desc: `加收 ${(sinopacFeeRate * 100).toFixed(0)}% 手續費`, group: "sinopac" },
                            { value: "SINOPAC_VACC", icon: Building2, label: "號號轉帳 (豐收款)", desc: `加收 ${(sinopacFeeRate * 100).toFixed(0)}% 手續費`, group: "sinopac" },
                          ] : []),
                        ].map(opt => (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => setDepositMethod(opt.value as "ECPAY_CREDIT" | "ECPAY_ATM" | "ECPAY_CVS" | "BANK_TRANSFER")}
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
                    {isEcpayMethod && (
                      <div className="bg-green-50 border border-green-200 rounded-lg p-3 text-sm">
                        <p className="font-semibold text-green-700 flex items-center gap-1.5 mb-1">
                          <CreditCard className="h-4 w-4 flex-shrink-0" />綠界支付
                        </p>
                        <p className="text-green-700 text-xs">使用綠界支付將加收 <strong>{(ecpayFeeRate * 100).toFixed(0)}% 手續費</strong>，點擊「前往付款」後將跳轉至綠界付款頁面，付款完成後錢包將自動儲入儲值金額（不含手續費）。</p>
                      </div>
                    )}

                    {/* NewebPay notice */}
                    {isNewebpayMethod && (
                      <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 text-sm">
                        <p className="font-semibold text-blue-700 flex items-center gap-1.5 mb-1">
                          <Zap className="h-4 w-4 flex-shrink-0" />藍新金流支付
                        </p>
                        <p className="text-blue-700 text-xs">使用藍新金流將加收 <strong>{(newebpayFeeRate * 100).toFixed(0)}% 手續費</strong>，點擊「前往付款」後將跳轉至藍新金流付款頁面，付款完成後錢包將自動儲入儲値金額（不含手續費）。</p>
                      </div>
                    )}

                    {/* Sinopac notice */}
                    {isSinopacMethod && (
                      <div className="bg-purple-50 border border-purple-200 rounded-lg p-3 text-sm">
                        <p className="font-semibold text-purple-700 flex items-center gap-1.5 mb-1">
                          <CreditCard className="h-4 w-4 flex-shrink-0" />永豐銀行豐收款
                        </p>
                        {depositMethod === "SINOPAC_CREDIT" ? (
                          <p className="text-purple-700 text-xs">使用豐收款信用卡將加收 <strong>{(sinopacFeeRate * 100).toFixed(0)}% 手續費</strong>，點擊「前往付款」後將跳轉至永豐銀行付款頁面，付款完成後錢包將自動儲入儲値金額（不含手續費）。</p>
                        ) : (
                          <p className="text-purple-700 text-xs">使用豐收款號號轉帳將加收 <strong>{(sinopacFeeRate * 100).toFixed(0)}% 手續費</strong>，點擊「產生號號帳號」後將顯示號號轉帳帳號，請於期限內完成轉帳，入帳後錢包將自動更新。</p>
                        )}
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
                            <span>手續費 ({(activeFeeRate * 100).toFixed(0)}%)</span>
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
                          <Label>轉帳憑證截圖 <span className="text-destructive text-xs ml-1">（必填）</span></Label>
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
                          <Label>{t("備註")} <span className="text-muted-foreground text-xs">（轉帳後五碼、轉帳時間等）</span></Label>
                          <Textarea name="note" placeholder="例：轉帳後五碼 12345，轉帳時間 14:30" className="mt-1" />
                        </div>
                        {/* 發票資訊（非必填） */}
                        <div className="border rounded-lg p-3 space-y-3 bg-muted/30">
                          <p className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
                            🧧 發票資訊（非必填）
                          </p>
                          <div>
                            <Label className="text-xs">統一編號</Label>
                            <Input
                              value={depositTaxId}
                              onChange={(e) => setDepositTaxId(e.target.value)}
                              placeholder="如需打統編請填寫，留空則以 email 為載具"
                              maxLength={10}
                              className="mt-1 text-sm"
                            />
                          </div>
                          <div>
                            <Label className="text-xs">發票抬頭</Label>
                            <Input
                              value={depositInvoiceTitle}
                              onChange={(e) => setDepositInvoiceTitle(e.target.value)}
                              placeholder="公司名稱或姓名（預設為會員姓名）"
                              maxLength={128}
                              className="mt-1 text-sm"
                            />
                          </div>
                          <p className="text-[11px] text-muted-foreground">
                            • 有填統編：發票打統編，發票抬頭為填寫的公司名稱<br />
                            • 無統編：發票自動存入會員 email 載具
                          </p>
                        </div>
                      </>
                    )}

                    <DialogFooter>
                      <DialogClose asChild><Button variant="outline" type="button">{t("取消")}</Button></DialogClose>
                      <Button type="submit" disabled={depositMutation.isPending || ecpayDepositMutation.isPending || newebpayDepositMutation.isPending || sinopacDepositMutation.isPending || (depositMethod === "BANK_TRANSFER" && !proofPreview)}>
                        {(depositMutation.isPending || ecpayDepositMutation.isPending || newebpayDepositMutation.isPending || sinopacDepositMutation.isPending) && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
                        {depositMethod === "BANK_TRANSFER" ? "提交儲値申請" : isNewebpayMethod ? "前往藍新付款" : isSinopacMethod ? (depositMethod === "SINOPAC_VACC" ? "產生號號帳號" : "前往豐收款付款") : "前往綠界付款"}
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
                onClick={() => { setTxFilter(undefined); setPage(1); }}>{t("全部")}</Button>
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
              {true && (
                <div className="pt-2">
                  <PaginationBar page={page} total={txTotal} limit={20} onPageChange={setPage} />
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

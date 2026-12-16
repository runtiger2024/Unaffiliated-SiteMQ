import { UiText } from "@/components/UiText";
import { useEffect, useState } from "react";
import { useSearch, useLocation } from "wouter";
import { CheckCircle2, XCircle, AlertCircle, Home, ArrowRight, Loader2, Clock, Copy, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { trpc } from "@/lib/trpc";

/**
 * 付款結果頁面 - 藍新金流 / 綠界金流 / 豐收款 ReturnURL 重導後的顯示頁面
 * URL 格式：/payment/result?status=success|failed|error&gateway=newebpay|ecpay|sinopac&shipmentNo=...&tradeNo=...
 * 豐收款 ATM 虛擬帳號：status 不一定是 success，而是顯示待繳費資訊
 */
export default function PaymentResult() {
  const searchString = useSearch();
  const [, navigate] = useLocation();
  const utils = trpc.useUtils();

  const params = new URLSearchParams(searchString);
  const status = params.get("status") ?? "";
  const gateway = params.get("gateway") ?? "";
  const shipmentNo = params.get("shipmentNo") ?? "";
  const tradeNo = params.get("tradeNo") ?? "";
  const relatedType = params.get("type") ?? "shipment"; // shipment | wallet

  const [countdown, setCountdown] = useState<number | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  // 豐收款 ATM 虛擬帳號：從集運單查詢
  const isSinopac = gateway === "sinopac";
  const isSinopacVacc = isSinopac && !!shipmentNo;

  // 查詢集運單以取得豐收款虛擬帳號（僅在豐收款 ATM 情境下）
  const { data: shipmentsData } = trpc.shipments.list.useQuery(
    { page: 1, limit: 50 },
    { enabled: isSinopacVacc }
  );
  const sinopacShipment = (shipmentsData as any)?.data?.find(
    (s: any) => s.shipmentNo === shipmentNo
  );
  const sinopacShipmentId = sinopacShipment?.id;

  const { data: shipmentDetail } = trpc.shipments.getById.useQuery(
    { id: sinopacShipmentId! },
    { enabled: !!sinopacShipmentId }
  );
  const sinopacInfo = (shipmentDetail as any)?.sinopacInfo;
  const isSinopacVaccPending = isSinopacVacc && sinopacInfo?.paymentMethod === "sinopac_vacc" && sinopacInfo?.vAccount;

  const gatewayLabel =
    gateway === "newebpay" ? "藍新金流" :
    gateway === "ecpay" ? "綠界金流" :
    gateway === "sinopac" ? "豐收款（永豐銀行）" :
    "線上付款";

  // 豐收款 ATM 虛擬帳號情境下，不依賴 status 參數
  const isSuccess = status === "success";
  const isFailed = status === "failed";
  const isError = status === "error" || (!isSuccess && !isFailed && !isSinopacVaccPending);

  // 備援機制：藍新金流付款成功後，主動呼叫後端確認付款狀態並更新集運單
  const confirmNewebpayPayment = trpc.payment.confirmNewebpayPayment.useMutation();

  // 付款成功時刷新相關資料
  useEffect(() => {
    if (isSuccess) {
      if (gateway === "newebpay" && tradeNo) {
        confirmNewebpayPayment.mutate(
          { merchantOrderNo: tradeNo },
          {
            onSuccess: () => {
              utils.shipments.list.invalidate();
              utils.shipments.getById.invalidate();
              utils.wallet.my.invalidate();
            },
            onError: () => {
              utils.shipments.list.invalidate();
              utils.shipments.getById.invalidate();
              utils.wallet.my.invalidate();
            },
          }
        );
      } else {
        utils.shipments.list.invalidate();
        utils.shipments.getById.invalidate();
        utils.wallet.my.invalidate();
      }
    }
  }, [isSuccess, gateway, tradeNo]);

  // 付款成功時 8 秒後自動跳轉（豐收款 ATM 待繳費不自動跳轉）
  useEffect(() => {
    if (isSuccess && !isSinopacVaccPending) {
      setCountdown(8);
      const interval = setInterval(() => {
        setCountdown(prev => {
          if (prev === null || prev <= 1) {
            clearInterval(interval);
            navigate(relatedType === "wallet" ? "/dashboard/wallet" : "/dashboard/shipments", { replace: true });
            return null;
          }
          return prev - 1;
        });
      }, 1000);
      return () => clearInterval(interval);
    }
  }, [isSuccess, isSinopacVaccPending, relatedType]);

  const handleGoHome = () => navigate("/", { replace: false });
  const handleGoOrders = () => navigate(
    relatedType === "wallet" ? "/dashboard/wallet" : "/dashboard/shipments",
    { replace: false }
  );

  const handleCopy = (text: string, field: string) => {
    navigator.clipboard.writeText(text).then(() => {
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 2000);
    });
  };

  // ─── 豐收款 ATM 虛擬帳號顯示（待繳費） ───
  if (isSinopacVaccPending) {
    const expireDate = sinopacInfo.expireDate
      ? new Date(sinopacInfo.expireDate).toLocaleDateString("zh-TW", {
          year: "numeric", month: "2-digit", day: "2-digit",
        })
      : null;

    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center px-4">
        <div className="w-full max-w-md bg-card border border-border rounded-2xl shadow-lg overflow-hidden">
          {/* 頂部色條 - 藍色表示待繳費 */}
          <div className="h-2 w-full bg-blue-500" />

          <div className="p-8 flex flex-col items-center gap-6 text-center">
            {/* 圖示 */}
            <div className="w-20 h-20 rounded-full bg-blue-500/10 flex items-center justify-center">
              <Clock className="w-12 h-12 text-blue-500" />
            </div>

            {/* 標題 */}
            <div className="space-y-2">
              <h1 className="text-2xl font-bold text-foreground">ATM 虛擬帳號已建立</h1>
              <p className="text-muted-foreground text-sm"><UiText id="copy.e2875b387f1cdabe10c4" fallback={"請至 ATM 或網路銀行轉帳，完成繳費後系統將自動確認"} /></p>
            </div>

            {/* 集運單號 */}
            {shipmentNo && (
              <div className="w-full bg-muted/50 rounded-lg p-3 text-left">
                <div className="flex justify-between items-center text-sm">
                  <span className="text-muted-foreground">集運單號</span>
                  <span className="font-mono font-semibold text-foreground">{shipmentNo}</span>
                </div>
              </div>
            )}

            {/* 虛擬帳號資訊 */}
            <div className="w-full bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 rounded-xl p-5 space-y-4 text-left">
              <div className="flex items-center gap-2 text-blue-700 dark:text-blue-400 font-semibold text-sm">
                <Clock className="w-4 h-4" /><UiText id="copy.52b38765237a9a02d585" fallback={"豐收款（永豐銀行）ATM 繳費資訊"} /></div>

              {/* 虛擬帳號 */}
              <div className="space-y-1">
                <p className="text-xs text-muted-foreground">虛擬帳號</p>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xl font-bold text-foreground tracking-wider flex-1">
                    {sinopacInfo.vAccount}
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-8 w-8 p-0 shrink-0"
                    onClick={() => handleCopy(sinopacInfo.vAccount, "vAccount")}
                  >
                    {copiedField === "vAccount" ? (
                      <Check className="w-4 h-4 text-emerald-500" />
                    ) : (
                      <Copy className="w-4 h-4" />
                    )}
                  </Button>
                </div>
              </div>

              {/* 截止日期 */}
              {expireDate && (
                <div className="flex justify-between items-center text-sm border-t border-blue-200 dark:border-blue-800 pt-3">
                  <span className="text-muted-foreground">繳費截止日</span>
                  <span className="font-semibold text-amber-600 dark:text-amber-400">{expireDate}</span>
                </div>
              )}
            </div>

            {/* 繳費說明 */}
            <div className="w-full bg-muted/30 rounded-lg p-4 text-left space-y-3">
              <p className="text-xs font-semibold text-foreground">繳費方式</p>
              {/* ATM 轉帳 */}
              <div className="space-y-1">
                <p className="text-xs font-medium text-foreground"><UiText id="copy.a200085a64cc01eea5ef" fallback={"▸ ATM 轉帳 / 網路銀行"} /></p>
                <ul className="text-xs text-muted-foreground space-y-0.5 list-disc list-inside ml-2">
                  <li>選擇「轉帳」功能</li>
                  <li>銀行代碼：<span className="font-mono font-semibold text-foreground">807</span>（永豐商業銀行）</li>
                  <li><UiText id="copy.cd225db62703997f9d84" fallback={"帳號：輸入上方 14 碼虛擬帳號（854 開頭）"} /></li>
                </ul>
              </div>
              {/* 臨櫃付款 */}
              <div className="space-y-1">
                <p className="text-xs font-medium text-foreground">▸ 各銀行臨櫃付款</p>
                <ul className="text-xs text-muted-foreground space-y-0.5 list-disc list-inside ml-2">
                  <li>銀行代碼：<span className="font-mono font-semibold text-foreground">807</span> 永豐商業銀行</li>
                  <li>分行代號：<span className="font-mono font-semibold text-foreground">021</span> 台北分行</li>
                  <li><UiText id="copy.cdda745b50db623e0533" fallback={"帳號名稱：豐收款服務專戶"} /></li>
                  <li><UiText id="copy.d96d0f43993923e67e11" fallback={"帳號號碼：填寫上方虛擬帳號"} /></li>
                </ul>
              </div>
              {/* 注意事項 */}
              <div className="border-t border-border pt-2">
                <ul className="text-xs text-muted-foreground space-y-0.5 list-disc list-inside">
                  <li><UiText id="copy.5c19c98018b30e27f079" fallback={"繳費完成後系統將自動確認並更新集運單狀態"} /></li>
                  <li><UiText id="copy.2f72f7cea53de430a40e" fallback={"如逾期未繳費，集運單將自動取消"} /></li>
                </ul>
              </div>
            </div>

            {/* 按鈕區 */}
            <div className="w-full space-y-3">
              <Button
                className="w-full gap-2"
                size="lg"
                onClick={handleGoOrders}
              >
                查看集運單
                <ArrowRight className="w-4 h-4" />
              </Button>
              <Button
                className="w-full gap-2"
                size="lg"
                variant="outline"
                onClick={handleGoHome}
              >
                <Home className="w-4 h-4" />
                返回首頁
              </Button>
            </div>
          </div>
        </div>

        <p className="mt-6 text-xs text-muted-foreground text-center max-w-sm"><UiText id="copy.dc77fde1d243c6fbf09f" fallback={"如有任何問題，請透過 LINE 官方帳號或客服信箱與我們聯繫"} /></p>
      </div>
    );
  }

  // ─── 一般付款結果顯示 ───
  return (
    <div className="min-h-screen bg-background flex flex-col items-center justify-center px-4">
      {/* 結果卡片 */}
      <div className="w-full max-w-md bg-card border border-border rounded-2xl shadow-lg overflow-hidden">

        {/* 頂部色條 */}
        <div className={`h-2 w-full ${isSuccess ? "bg-emerald-500" : isFailed ? "bg-amber-500" : "bg-destructive"}`} />

        <div className="p-8 flex flex-col items-center gap-6 text-center">
          {/* 圖示 */}
          {isSuccess && (
            <div className="w-20 h-20 rounded-full bg-emerald-500/10 flex items-center justify-center">
              <CheckCircle2 className="w-12 h-12 text-emerald-500" />
            </div>
          )}
          {isFailed && (
            <div className="w-20 h-20 rounded-full bg-amber-500/10 flex items-center justify-center">
              <XCircle className="w-12 h-12 text-amber-500" />
            </div>
          )}
          {isError && (
            <div className="w-20 h-20 rounded-full bg-destructive/10 flex items-center justify-center">
              <AlertCircle className="w-12 h-12 text-destructive" />
            </div>
          )}

          {/* 標題 */}
          <div className="space-y-2">
            <h1 className="text-2xl font-bold text-foreground">
              {isSuccess ? "付款成功" : isFailed ? "付款未完成" : "付款發生錯誤"}
            </h1>
            <p className="text-muted-foreground text-sm">
              {isSuccess
                ? `${gatewayLabel}交易已完成，您的訂單正在處理中`
                : isFailed
                ? `${gatewayLabel}付款未完成，請重試或改用其他付款方式`
                : "付款處理發生錯誤，請聯繫客服"}
            </p>
          </div>

          {/* 訂單資訊 */}
          {(shipmentNo || tradeNo) && (
            <div className="w-full bg-muted/50 rounded-lg p-4 space-y-2 text-left">
              {shipmentNo && (
                <div className="flex justify-between items-center text-sm">
                  <span className="text-muted-foreground">集運單號</span>
                  <span className="font-mono font-semibold text-foreground">{shipmentNo}</span>
                </div>
              )}
              {tradeNo && (
                <div className="flex justify-between items-center text-sm">
                  <span className="text-muted-foreground">交易序號</span>
                  <span className="font-mono text-xs text-muted-foreground">{tradeNo}</span>
                </div>
              )}
              {isSuccess && (
                <div className="flex justify-between items-center text-sm">
                  <span className="text-muted-foreground">付款狀態</span>
                  <span className="text-emerald-500 font-semibold">已付款</span>
                </div>
              )}
            </div>
          )}

          {/* 成功提示 */}
          {isSuccess && (
            <p className="text-xs text-muted-foreground"><UiText id="copy.fd45ab83cc1091076d0d" fallback={"發票將於付款確認後自動開立，可至「我的發票」查詢"} /></p>
          )}

          {/* 按鈕區 */}
          <div className="w-full space-y-3">
            {/* 返回商店首頁（主要按鈕） */}
            <Button
              className="w-full gap-2"
              size="lg"
              variant={isSuccess ? "outline" : "default"}
              onClick={handleGoHome}
            >
              <Home className="w-4 h-4" />
              返回首頁
            </Button>

            {/* 查看訂單（次要按鈕） */}
            <Button
              className="w-full gap-2"
              size="lg"
              variant={isSuccess ? "default" : "outline"}
              onClick={handleGoOrders}
            >
              {relatedType === "wallet" ? "查看錢包" : "查看集運單"}
              <ArrowRight className="w-4 h-4" />
            </Button>
          </div>

          {/* 自動跳轉倒數 */}
          {isSuccess && countdown !== null && (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="w-3 h-3 animate-spin" />
              <span>{countdown} 秒後自動跳轉至{relatedType === "wallet" ? "錢包" : "集運單"}頁面</span>
            </div>
          )}
        </div>
      </div>

      {/* 底部說明 */}
      <p className="mt-6 text-xs text-muted-foreground text-center max-w-sm"><UiText id="copy.dc77fde1d243c6fbf09f" fallback={"如有任何問題，請透過 LINE 官方帳號或客服信箱與我們聯繫"} /></p>
    </div>
  );
}

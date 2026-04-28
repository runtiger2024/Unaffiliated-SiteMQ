import { useEffect, useState } from "react";
import { useSearch, useLocation } from "wouter";
import { CheckCircle2, XCircle, AlertCircle, Home, ArrowRight, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { trpc } from "@/lib/trpc";

/**
 * 付款結果頁面 - 藍新金流 / 綠界金流 ReturnURL 重導後的顯示頁面
 * URL 格式：/payment/result?status=success|failed|error&gateway=newebpay|ecpay&shipmentNo=...&tradeNo=...
 */
export default function PaymentResult() {
  const searchString = useSearch();
  const [, navigate] = useLocation();
  const utils = trpc.useUtils();

  const params = new URLSearchParams(searchString);
  const status = params.get("status") ?? "error";
  const gateway = params.get("gateway") ?? "";
  const shipmentNo = params.get("shipmentNo") ?? "";
  const tradeNo = params.get("tradeNo") ?? "";
  const relatedType = params.get("type") ?? "shipment"; // shipment | wallet

  const [countdown, setCountdown] = useState<number | null>(null);

  const gatewayLabel =
    gateway === "newebpay" ? "藍新金流" :
    gateway === "ecpay" ? "綠界金流" :
    "線上付款";

  const isSuccess = status === "success";
  const isFailed = status === "failed";
  const isError = status === "error";

  // 備援機制：藍新金流付款成功後，主動呼叫後端確認付款狀態並更新集運單
  // 當 ReturnURL handler 的 handleNewebpaySuccess 失敗時，此機制可確保集運單狀態正確更新
  const confirmNewebpayPayment = trpc.payment.confirmNewebpayPayment.useMutation();

  // 付款成功時刷新相關資料
  useEffect(() => {
    if (isSuccess) {
      // 如果是藍新金流且有 tradeNo，主動確認付款狀態（備援機制）
      if (gateway === "newebpay" && tradeNo) {
        confirmNewebpayPayment.mutate(
          { merchantOrderNo: tradeNo },
          {
            onSuccess: () => {
              // 確認後刷新前端資料
              utils.shipments.list.invalidate();
              utils.shipments.getById.invalidate();
              utils.wallet.my.invalidate();
            },
            onError: () => {
              // 即使備援機制失敗，也刷新前端資料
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

  // 付款成功時 8 秒後自動跳轉
  useEffect(() => {
    if (isSuccess) {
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
  }, [isSuccess, relatedType]);

  const handleGoHome = () => navigate("/", { replace: false });
  const handleGoOrders = () => navigate(
    relatedType === "wallet" ? "/dashboard/wallet" : "/dashboard/shipments",
    { replace: false }
  );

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
            <p className="text-xs text-muted-foreground">
              發票將於付款確認後自動開立，可至「我的發票」查詢
            </p>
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
              返回商店首頁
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
      <p className="mt-6 text-xs text-muted-foreground text-center max-w-sm">
        如有任何問題，請透過 LINE 官方帳號或客服信箱與我們聯繫
      </p>
    </div>
  );
}

/**
 * 藍新金流（NewebPay）付款回調端點
 * NotifyURL: 伺服器端接收付款結果通知（POST）
 * ReturnURL: 前端付款結果頁面重導（POST → redirect）
 */
import { Router } from "express";
import { parseNewebpayCallback } from "./services/newebpay";
import {
  getPaymentByMerchantTradeNo, updatePayment,
  getOrCreateWallet, atomicAddBalance, createTransaction,
  getShipmentById, updateShipment, createNotification,
} from "./db";

export const newebpayCallbackRouter = Router();

// ─── 付款結果通知（NotifyURL）─── 藍新以 POST 通知後端
newebpayCallbackRouter.post("/api/newebpay/notify", async (req, res) => {
  try {
    const body = req.body as Record<string, string>;
    console.log("[NewebPay Notify]", JSON.stringify(body));

    const parsed = await parseNewebpayCallback(body);

    if (!parsed.isValid) {
      console.error("[NewebPay Notify] TradeSha 驗證失敗");
      return res.send("FAIL");
    }

    const { status, merchantOrderNo, tradeNo, amt, paymentType, bankCode, vAccount, cvsPaymentNo, cvsExpireDate } = parsed;

    const payment = await getPaymentByMerchantTradeNo(merchantOrderNo);
    if (!payment) {
      console.error("[NewebPay Notify] 找不到付款記錄:", merchantOrderNo);
      return res.send("FAIL");
    }

    if (status === "SUCCESS") {
      // 冪等性檢查
      if (payment.status === "paid") {
        console.log(`[NewebPay Notify] 重複回調已忽略 (${merchantOrderNo})`);
        return res.send("OK");
      }

      // 更新付款記錄
      await updatePayment(payment.id, {
        status: "paid",
        newebpayTradeNo: tradeNo,
        paymentDate: new Date(),
        newebpayResponse: parsed.raw,
        paymentGateway: "newebpay",
      });

      // 如果是錢包儲值，原子加值
      if (payment.relatedType === "wallet_topup" && payment.userId) {
        const wallet = await getOrCreateWallet(payment.userId);
        const balanceBefore = wallet.balance;
        const updated = await atomicAddBalance(wallet.id, String(amt));
        await createTransaction({
          walletId: wallet.id,
          type: "DEPOSIT",
          amount: String(amt),
          balanceBefore,
          balanceAfter: updated?.balance ?? String(Number(balanceBefore) + amt),
          description: `藍新金流付款儲值 (${paymentType})`,
          status: "COMPLETED",
          referenceId: merchantOrderNo,
          referenceType: "newebpay",
        });
      }

      // 如果是集運單付款，更新集運單狀態
      if (payment.relatedType === "shipment" && payment.relatedId && payment.userId) {
        const shipment = await getShipmentById(payment.relatedId);
        if (shipment && shipment.status === "PENDING_PAYMENT") {
          await updateShipment(payment.relatedId, {
            status: "AWAITING_REVIEW",
            paymentProof: `NEWEBPAY:${merchantOrderNo}`,
            paymentProofUploadedAt: new Date(),
          } as any);
          await createNotification({
            userId: payment.userId,
            title: "集運單付款成功",
            message: `集運單 ${shipment.shipmentNo} 藍新金流付款成功，已進入審核階段。交易序號：${tradeNo}`,
            type: "SHIPMENT",
          });
          console.log(`[NewebPay Notify] 集運單 ${shipment.shipmentNo} 付款成功，已更新為 AWAITING_REVIEW`);
        }
      }
    } else {
      // 付款失敗或取消
      if (payment.status === "paid" || payment.status === "failed") {
        return res.send("OK");
      }
      await updatePayment(payment.id, {
        status: "failed",
        newebpayResponse: parsed.raw,
        errorMessage: `藍新金流付款失敗 (Status: ${status})`,
      });
    }

    // ATM/CVS 取號通知（status 為 SUCCESS 但 vAccount 或 cvsPaymentNo 存在時）
    if (vAccount || cvsPaymentNo) {
      const updateData: any = { newebpayResponse: parsed.raw };
      if (bankCode) updateData.bankCode = bankCode;
      if (vAccount) updateData.vAccount = vAccount;
      if (cvsPaymentNo) updateData.paymentNo = cvsPaymentNo;
      if (cvsExpireDate) {
        // 格式：YYYYMMDD → Date
        const y = cvsExpireDate.substring(0, 4);
        const m = cvsExpireDate.substring(4, 6);
        const d = cvsExpireDate.substring(6, 8);
        updateData.expireDate = new Date(`${y}-${m}-${d}`);
      }
      updateData.status = "pending";
      await updatePayment(payment.id, updateData);
    }

    res.send("OK");
  } catch (error) {
    console.error("[NewebPay Notify] Error:", error);
    res.send("FAIL");
  }
});

// ─── 前端付款結果頁面重導（ReturnURL）─── 藍新以 POST 重導前端
newebpayCallbackRouter.post("/api/newebpay/return", async (req, res) => {
  try {
    const body = req.body as Record<string, string>;
    const parsed = await parseNewebpayCallback(body);

    const merchantOrderNo = parsed.merchantOrderNo;
    const payment = merchantOrderNo
      ? await getPaymentByMerchantTradeNo(merchantOrderNo)
      : null;
    const isShipment = payment?.relatedType === "shipment";

    if (parsed.status === "SUCCESS") {
      if (isShipment) {
        const shipment = payment?.relatedId ? await getShipmentById(payment.relatedId) : null;
        const shipmentNo = shipment?.shipmentNo ?? "";
        res.redirect(`/dashboard/shipments?payment=success&gateway=newebpay&shipmentNo=${encodeURIComponent(shipmentNo)}`);
      } else {
        res.redirect(`/dashboard/wallet?payment=success&tradeNo=${merchantOrderNo}`);
      }
    } else {
      if (isShipment) {
        res.redirect(`/dashboard/shipments?payment=failed&gateway=newebpay&tradeNo=${merchantOrderNo}`);
      } else {
        res.redirect(`/dashboard/wallet?payment=failed&tradeNo=${merchantOrderNo}`);
      }
    }
  } catch (e) {
    console.error("[NewebPay Return Redirect] Error:", e);
    res.redirect("/dashboard/shipments?payment=error");
  }
});

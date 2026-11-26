/**
 * 綠界 ECPay 付款回調端點
 * ReturnURL: 伺服器端接收付款結果通知
 * PaymentInfoURL: ATM/CVS 取號結果通知
 */
import { Router } from "express";
import { verifyCallback, getEcpayConfig } from "./services/ecpay";
import {
  getPaymentByMerchantTradeNo, updatePayment,
  getOrCreateWallet, atomicAddBalance, createTransaction,
  getShipmentById, updateShipment, createNotification,
} from "./db";

import { approveSeaCallback, readSeaCallbackReference, updateSeaCallback } from "./services/seaExpressProviderCallbacks";
import type { InsertPayment } from "../drizzle/schema";

export const ecpayCallbackRouter = Router();

// ─── 付款結果通知（ReturnURL）───
ecpayCallbackRouter.post("/api/ecpay/return", async (req, res) => {
  try {
    const body = req.body as Record<string, string>;
    console.log("[ECPay Return]", JSON.stringify(body));

    // 驗證 CheckMacValue
    const isValid = await verifyCallback(body);
    if (!isValid) {
      console.error("[ECPay Return] CheckMacValue 驗證失敗");
      return res.send("0|CheckMacValue Error");
    }

    const merchantTradeNo = body.MerchantTradeNo;
    const rtnCode = body.RtnCode; // 1 = 付款成功
    const tradeNo = body.TradeNo;
    const tradeAmt = body.TradeAmt;
    const paymentDate = body.PaymentDate;
    const paymentType = body.PaymentType;

    const payment = await getPaymentByMerchantTradeNo(merchantTradeNo);
    if (!payment) {
      console.error("[ECPay Return] 找不到付款記錄:", merchantTradeNo);
      return res.send("0|Order Not Found");
    }

    if (rtnCode === "1") {
      const sea = await approveSeaCallback(payment, "ecpay", merchantTradeNo, tradeNo, tradeAmt);
      if (sea.handled) return res.send("1|OK");
    } else if (await updateSeaCallback(payment, "ecpay", merchantTradeNo, { kind: "failure", amount: tradeAmt })) {
      return res.send("1|OK");
    }

    if (rtnCode === "1") {
      // 冪等性檢查：如果已經處理過，直接回傳成功不重複加值
      if (payment.status === "paid") {
        console.log(`[ECPay Return] 重複回調已忽略 (${merchantTradeNo})，付款已為 paid 狀態`);
        return res.send("1|OK");
      }

      // 付款成功
      await updatePayment(payment.id, {
        status: "paid",
        ecpayTradeNo: tradeNo,
        paymentDate: new Date(paymentDate),
        ecpayResponse: body,
        paymentGateway:"ecpay",
      }, {gateway:"ecpay",merchantTradeNo,providerTradeNo:tradeNo,amount:tradeAmt});

      // 如果是錢包儲值，原子加值（防止並發 Race Condition）
      if (payment.relatedType === "wallet_topup" && payment.userId) {
        const wallet = await getOrCreateWallet(payment.userId);
        const balanceBefore = wallet.balance;
        const updated = await atomicAddBalance(wallet.id, tradeAmt);
        await createTransaction({
          walletId: wallet.id,
          type: "DEPOSIT",
          amount: tradeAmt,
          balanceBefore,
          balanceAfter: updated?.balance ?? String(Number(balanceBefore) + Number(tradeAmt)),
          description: `綠界付款儲値 (${paymentType})`,
          status: "COMPLETED",
          referenceId: merchantTradeNo,
          referenceType: "ecpay",
        });
      }

      // 如果是集運單付款，更新集運單狀態為待審核
      if (payment.relatedType === "shipment" && payment.relatedId && payment.userId) {
        const shipment = await getShipmentById(payment.relatedId);
        if (shipment && shipment.status === "PENDING_PAYMENT") {
          await updateShipment(payment.relatedId, {
            status: "AWAITING_REVIEW",
            paymentProof: `ECPAY:${merchantTradeNo}`,
            paymentProofUploadedAt: new Date(),
          } as any);
          await createNotification({
            userId: payment.userId,
            title: "集運單付款成功",
            message: `集運單 ${shipment.shipmentNo} 綠界付款成功，已進入審核階段。交易編號：${tradeNo}`,
            type: "SHIPMENT",
          });
          console.log(`[ECPay Return] 集運單 ${shipment.shipmentNo} 付款成功，已更新為 AWAITING_REVIEW`);
        }
      }
    } else {
      // 冪等性檢查：如果已經處理過，不重複更新
      if (payment.status === "paid" || payment.status === "failed") {
        console.log(`[ECPay Return] 重複回調已忽略 (${merchantTradeNo})，付款狀態已為 ${payment.status}`);
        return res.send("1|OK");
      }

      // 付款失敗
      await updatePayment(payment.id, {
        status: "failed",
        ecpayResponse: body,
        errorMessage: body.RtnMsg,
      });
    }

    // 回傳 1|OK 告知綠界已收到
    res.send("1|OK");
  } catch (error) {
    console.error("[ECPay Return] Error:", error);
    res.send("0|Error");
  }
});

// ─── ATM/CVS 取號通知（PaymentInfoURL）───
ecpayCallbackRouter.post("/api/ecpay/payment-info", async (req, res) => {
  try {
    const body = req.body as Record<string, string>;
    console.log("[ECPay PaymentInfo]", JSON.stringify(body));

    const merchantTradeNo = body.MerchantTradeNo;
    const payment = await getPaymentByMerchantTradeNo(merchantTradeNo);
    if (!payment) {
      return res.send("0|Order Not Found");
    }

    // V398 account information is financial metadata and must be authenticated too.
    if (payment.relatedType === "shipment") {
      const sea = await readSeaCallbackReference(payment, "ecpay", merchantTradeNo);
      if (sea.handled) {
        if (!await verifyCallback(body)) return res.send("0|CheckMacValue Error");
        const fields: Pick<Partial<InsertPayment>, "bankCode" | "vAccount" | "paymentNo" | "expireDate"> = {};
        if (body.BankCode) { fields.bankCode = body.BankCode; fields.vAccount = body.vAccount; }
        else if (body.PaymentNo) fields.paymentNo = body.PaymentNo;
        if (body.ExpireDate) fields.expireDate = new Date(body.ExpireDate);
        await updateSeaCallback(payment, "ecpay", merchantTradeNo, { kind: "information", amount: body.TradeAmt, fields });
        return res.send("1|OK");
      }
    }

    // 更新付款資訊（ATM 虛擬帳號或超商代碼）
    const updateData: any = {
      ecpayResponse: body,
    };

    if (body.BankCode) {
      // ATM 虛擬帳號
      updateData.bankCode = body.BankCode;
      updateData.vAccount = body.vAccount;
      updateData.expireDate = body.ExpireDate ? new Date(body.ExpireDate) : null;
      updateData.status = "pending";
    } else if (body.PaymentNo) {
      // 超商代碼
      updateData.paymentNo = body.PaymentNo;
      updateData.expireDate = body.ExpireDate ? new Date(body.ExpireDate) : null;
      updateData.status = "pending";
    }

    await updatePayment(payment.id, updateData);
    res.send("1|OK");
  } catch (error) {
    console.error("[ECPay PaymentInfo] Error:", error);
    res.send("0|Error");
  }
});

// ─── 前端付款結果頁面重導（OrderResultURL）───
ecpayCallbackRouter.post("/api/ecpay/result", async (req, res) => {
  try {
    const body = req.body as Record<string, string>;
    const merchantTradeNo = body.MerchantTradeNo;
    const rtnCode = body.RtnCode;
    // Look up payment to determine redirect destination
    const payment = await getPaymentByMerchantTradeNo(merchantTradeNo);
    const isShipment = payment?.relatedType === "shipment";
    // 取得前端 origin（優先從付款記錄取得儲存的 frontendOrigin）
    const origin = payment?.frontendOrigin || "";
    const buildUrl = (path: string) => origin ? `${origin}${path}` : path;
    if (rtnCode === "1") {
      if (isShipment) {
        const shipment = payment?.relatedId ? await getShipmentById(payment.relatedId) : null;
        const shipmentNo = shipment?.shipmentNo ?? "";
        res.redirect(buildUrl(`/dashboard/shipments?payment=success&gateway=ecpay&shipmentNo=${encodeURIComponent(shipmentNo)}`));
      } else {
        res.redirect(buildUrl(`/dashboard/wallet?payment=success&tradeNo=${merchantTradeNo}`));
      }
    } else {
      if (isShipment) {
        res.redirect(buildUrl(`/dashboard/shipments?payment=failed&gateway=ecpay&tradeNo=${merchantTradeNo}`));
      } else {
        res.redirect(buildUrl(`/dashboard/wallet?payment=failed&tradeNo=${merchantTradeNo}`));
      }
    }
  } catch (e) {
    console.error("[ECPay Result Redirect] Error:", e);
    res.redirect("/dashboard/shipments?payment=error&gateway=ecpay");
  }
});

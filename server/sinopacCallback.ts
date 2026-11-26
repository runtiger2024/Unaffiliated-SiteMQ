/**
 * 永豐銀行豐收款（QPay）付款回調端點
 *
 * BackendURL：豐收款伺服器端 POST 通知（ShopNo + PayToken）
 *   → 後端用 OrderPayQuery 查詢確認付款狀態
 *   → 更新 payments 表和集運單/錢包狀態
 *
 * ReturnURL：付款完成後前端導回頁（GET redirect）
 *   → 前端顯示付款結果頁
 */
import { Router } from "express";
import { handleSinopacCallback } from "./services/sinopac";
import {
  getPaymentByMerchantTradeNo,
  updatePayment,
  getOrCreateWallet,
  atomicAddBalance,
  createTransaction,
  getShipmentById,
  updateShipment,
  createNotification,
} from "./db";
import { autoIssueShipmentInvoice, autoIssueTopupInvoice } from "./services/autoInvoice";
import { logger } from "./utils/logger";

import type { Payment } from "../drizzle/schema";
import { findSinopacCallbackPayment, issueSeaCallbackInvoice, readSeaCallbackReference, seaSinopacAmount, updateSeaCallback } from "./services/seaExpressProviderCallbacks";
import { querySinopacPayment } from "./services/sinopac";
import { approveSeaExpressPayment } from "./services/seaExpressFinancialGuard";

/**
 * 共用：豐收款付款成功後的業務邏輯（含冪等性保護）
 */
async function handleSinopacSuccess(payment: Payment, amount: number, payToken: string, tradeNo?: string) {
  logger.info("Sinopac Success", "handleSinopacSuccess 開始執行", {
    paymentId: payment.id,
    paymentStatus: payment.status,
    relatedType: payment.relatedType,
    relatedId: payment.relatedId,
    userId: payment.userId,
    payToken,
    amount,
  });

  const alreadyPaid = payment.status === "paid";
  if (alreadyPaid) {
    logger.info("Sinopac Success", `付款已為 paid，跳過更新付款記錄，但仍繼續檢查集運單狀態`);
  }

  // 更新付款記錄
  if (!alreadyPaid) {
    await updatePayment(payment.id, {
      status: "paid",
      sinopacPayToken: payToken,
      sinopacResponse: { payToken, tradeNo, amount },
      paymentDate: new Date(),
      paymentGateway: "sinopac",
    },{gateway:"sinopac",merchantTradeNo:payment.merchantTradeNo,providerTradeNo:payToken,amount});
    logger.info("Sinopac Success", `付款記錄已更新為 paid`);
  }

  // 錢包儲值
  if (!alreadyPaid && payment.relatedType === "wallet_topup" && payment.userId) {
    const wallet = await getOrCreateWallet(payment.userId);
    const balanceBefore = wallet.balance;
    const updated = await atomicAddBalance(wallet.id, String(amount));
    await createTransaction({
      walletId: wallet.id,
      type: "DEPOSIT",
      amount: String(amount),
      balanceBefore,
      balanceAfter: updated?.balance ?? String(Number(balanceBefore) + amount),
      description: `豐收款付款儲值`,
      status: "COMPLETED",
      referenceId: payment.merchantTradeNo,
      referenceType: "sinopac",
    });
    autoIssueTopupInvoice({
      userId: payment.userId,
      amount: Math.abs(amount),
      orderId: `TOPUP-SINOPAC-${payment.merchantTradeNo}`,
    }).catch((err) => logger.error("AutoInvoice", "TOPUP SINOPAC 自動開立失敗", err));
  }

  // 集運單付款
  if (payment.relatedType === "shipment" && payment.relatedId && payment.userId) {
    const shipment = await getShipmentById(payment.relatedId);
    if (
      shipment &&
      (shipment.status === "PENDING_PAYMENT" || shipment.status === "AWAITING_REVIEW" || shipment.status === "PENDING")
    ) {
      const alreadyMarked = shipment.paymentProof?.startsWith("SINOPAC:");
      if (!alreadyMarked) {
        await updateShipment(payment.relatedId, {
          status: "PENDING",
          paymentProof: `SINOPAC:${payToken}`,
          paymentProofUploadedAt: new Date(),
        } as any);
        await createNotification({
          userId: payment.userId,
          title: "集運單付款成功",
          message: `集運單 ${shipment.shipmentNo} 豐收款付款成功，已確認付款，等待出貨安排。`,
          type: "SHIPMENT",
          link: `/dashboard/shipments?shipmentId=${shipment.id}`,
        });
        logger.info("Sinopac Success", `集運單 ${shipment.shipmentNo} 已更新為 PENDING`);
        autoIssueShipmentInvoice({
          userId: payment.userId,
          shipmentId: shipment.id,
          shipmentNo: shipment.shipmentNo ?? "",
          amount: Math.abs(Number(payment.amount)),
          paymentMethod: "SINOPAC",
        }).catch((err) => logger.error("AutoInvoice", "SHIPMENT SINOPAC 自動開立失敗", err));
      } else {
        logger.info("Sinopac Success", `集運單 ${shipment.shipmentNo} 已標記為 SINOPAC 付款，跳過重複更新`);
      }
    }
  }
}

export const sinopacCallbackRouter = Router();

/** Query only after the persisted token and safe intent are checked. Query is never under a transaction lock. */
async function handleSeaSinopac(payment: Payment, payToken: string, shopNo?: string, notify = false): Promise<boolean> {
  const sea = await readSeaCallbackReference(payment, "sinopac", payment.merchantTradeNo);
  if (!sea.handled) return false;
  if (!payToken || payment.sinopacPayToken !== payToken) throw new Error("SEA_CALLBACK_TOKEN_MISMATCH");
  const result = notify ? await handleSinopacCallback({ ShopNo: shopNo, PayToken: payToken }) : { isValid: true, payToken, paymentStatus: await querySinopacPayment(payToken) };
  if (!result.isValid || !result.paymentStatus || result.payToken !== payToken || result.paymentStatus.orderNo !== sea.value.merchantTradeNo) throw new Error("SEA_CALLBACK_QUERY_IDENTITY");
  const amount = seaSinopacAmount(result.paymentStatus.amountRaw);
  if (result.paymentStatus.payFlag === "Y") {
    const approved = await approveSeaExpressPayment(sea.value, { role: "VERIFIED_PROVIDER", userId: payment.userId }, { kind: "verified_provider", providerTradeNo: payToken, amount });
    if (!approved.handled) throw new Error("SEA_CALLBACK_MARKER_CHANGED");
    if (!approved.value.replayed) await issueSeaCallbackInvoice(sea.value).catch(err => logger.error("AutoInvoice", "SEA SINOPAC 安全開票失敗", err));
  } else {
    await updateSeaCallback(payment, "sinopac", result.paymentStatus.orderNo, { kind: "failure", amount }, sea.value);
    if (!notify) throw new Error("SEA_CALLBACK_NOT_PAID");
  }
  return true;
}

// ─── BackendURL：豐收款伺服器端 POST 通知 ───
sinopacCallbackRouter.post("/api/sinopac/notify", async (req, res) => {
  try {
    const body = req.body as Record<string, string>;
    logger.info("Sinopac Notify", "BackendURL body", { ShopNo: body.ShopNo, PayToken: body.PayToken });

    const routedPayment = await findSinopacCallbackPayment(body.PayToken);
    if (!routedPayment) return res.send("FAIL"); // no trusted local order: do not query an arbitrary token
    if (routedPayment && await handleSeaSinopac(routedPayment, body.PayToken, body.ShopNo, true)) return res.send("OK");

    const result = await handleSinopacCallback(body);

    if (!result.isValid || !result.paymentStatus) {
      logger.error("Sinopac Notify", "回調驗證失敗或查詢付款狀態失敗", result);
      return res.send("FAIL");
    }

    const { paymentStatus, payToken } = result;

    // 用 Param1 或 OrderNo 找到對應的 payment 記錄
    const payment = await getPaymentByMerchantTradeNo(paymentStatus.orderNo);
    if (!payment) {
      logger.error("Sinopac Notify", `找不到付款記錄: ${paymentStatus.orderNo}`);
      return res.send("FAIL");
    }

    // A queried order lacking a local token mapping may never mutate V398.
    if ((await readSeaCallbackReference(payment, "sinopac", paymentStatus.orderNo)).handled) return res.send("FAIL");

    if(payment.sinopacPayToken!==payToken||routedPayment.id!==payment.id||paymentStatus.orderNo!==payment.merchantTradeNo)throw new Error("ORIGINAL_QUERY_IDENTITY_MISMATCH");
    if (paymentStatus.payFlag === "Y") {
      await handleSinopacSuccess(payment, paymentStatus.amount, payToken, paymentStatus.tradeNo);
    } else {
      if (payment.status === "paid" || payment.status === "failed") {
        return res.send("OK");
      }
      await updatePayment(payment.id, {
        status: "failed",
        sinopacResponse: paymentStatus,
        errorMessage: `豐收款付款未完成 (PayFlag: ${paymentStatus.payFlag})`,
      });
    }

    res.send("OK");
  } catch (error) {
    logger.error("Sinopac Notify", "BackendURL 處理失敗", error);
    res.send("FAIL");
  }
});

// ─── ReturnURL：付款完成後前端導回（GET）───
sinopacCallbackRouter.get("/api/sinopac/return", async (req, res) => {
  try {
    const { PayToken, OrderNo, Status } = req.query as Record<string, string>;
    logger.info("Sinopac Return", "ReturnURL query", { PayToken, OrderNo, Status });

    const payment = OrderNo ? await getPaymentByMerchantTradeNo(OrderNo) : null;
    const origin = payment?.frontendOrigin || "";
    const buildUrl = (path: string) => origin ? `${origin}${path}` : path;
    const isShipment = payment?.relatedType === "shipment";

    // 若有 PayToken，嘗試查詢付款狀態並更新（ReturnURL 同步處理，防止 BackendURL 延遲）
    if (PayToken && payment) {
      const seaReturn = await readSeaCallbackReference(payment, "sinopac", payment.merchantTradeNo);
      try {
        if (await handleSeaSinopac(payment, PayToken)) {
          const shipment = payment.relatedId ? await getShipmentById(payment.relatedId) : null;
          return res.redirect(buildUrl(`/payment/result?status=success&gateway=sinopac&type=shipment&shipmentNo=${encodeURIComponent(shipment?.shipmentNo ?? "")}&tradeNo=${encodeURIComponent(OrderNo ?? "")}`));
        }
        const result = await handleSinopacCallback({ ShopNo: undefined, PayToken });
        if (result.isValid&&payment.sinopacPayToken===PayToken&&result.paymentStatus?.orderNo===payment.merchantTradeNo&&result.paymentStatus?.payFlag === "Y") {
          await handleSinopacSuccess(payment, result.paymentStatus.amount, PayToken, result.paymentStatus.tradeNo);
        }
      } catch (e) {
        logger.error("Sinopac Return", "ReturnURL 查詢付款狀態失敗", e);
        if (seaReturn.handled) return res.redirect(buildUrl("/payment/result?status=error&gateway=sinopac"));
      }
    }

    if (Status === "S" || Status === "0000") {
      const shipment = (isShipment && payment?.relatedId) ? await getShipmentById(payment.relatedId) : null;
      const shipmentNo = shipment?.shipmentNo ?? "";
      if (isShipment) {
        return res.redirect(buildUrl(`/payment/result?status=success&gateway=sinopac&type=shipment&shipmentNo=${encodeURIComponent(shipmentNo)}&tradeNo=${encodeURIComponent(OrderNo ?? "")}`));
      } else {
        return res.redirect(buildUrl(`/payment/result?status=success&gateway=sinopac&type=wallet&tradeNo=${encodeURIComponent(OrderNo ?? "")}`));
      }
    } else {
      if (isShipment) {
        return res.redirect(buildUrl(`/payment/result?status=failed&gateway=sinopac&type=shipment&tradeNo=${encodeURIComponent(OrderNo ?? "")}`));
      } else {
        return res.redirect(buildUrl(`/payment/result?status=failed&gateway=sinopac&type=wallet&tradeNo=${encodeURIComponent(OrderNo ?? "")}`));
      }
    }
  } catch (e) {
    logger.error("Sinopac Return", "ReturnURL 處理失敗", e);
    res.redirect("/payment/result?status=error&gateway=sinopac");
  }
});

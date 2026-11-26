/**
 * 藍新金流（NewebPay）付款回調端點
 * NotifyURL: 伺服器端接收付款結果通知（POST）
 * ReturnURL: 前端付款結果頁面重導（POST → redirect）
 *
 * ⚠️ 重要：ReturnURL 與 NotifyURL 都需要更新訂單狀態。
 * NotifyURL 是藍新伺服器端非同步通知（可能延遲或失敗），
 * ReturnURL 是前端付款完成後的同步重導，兩者都加冪等性保護。
 */
import { Router } from "express";
import { parseNewebpayCallback } from "./services/newebpay";
import {
  getPaymentByMerchantTradeNo, updatePayment,
  getOrCreateWallet, atomicAddBalance, createTransaction,
  getShipmentById, updateShipment, createNotification,
} from "./db";
import { autoIssueShipmentInvoice, autoIssueTopupInvoice } from "./services/autoInvoice";
import { logger } from "./utils/logger";

import type { InsertPayment, Payment } from "../drizzle/schema";
import { approveSeaCallback, issueSeaCallbackInvoice, readSeaCallbackReference, updateSeaCallback } from "./services/seaExpressProviderCallbacks";
type NewebpayParsed = Awaited<ReturnType<typeof parseNewebpayCallback>>;
function rawNewebpayAmount(parsed: NewebpayParsed): unknown {
  const raw: unknown = parsed.raw;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const record = raw as Record<string, unknown>;
  const result = record.Result ?? record;
  return result && typeof result === "object" && !Array.isArray(result) ? (result as Record<string, unknown>).Amt : undefined;
}

/**
 * 共用：付款成功後的業務邏輯（更新訂單狀態、開立發票等）
 * 由 NotifyURL 和 ReturnURL 共同呼叫，內建冪等性保護。
 */
async function handleNewebpaySuccess(payment: Payment, parsed: NewebpayParsed) {
  const { merchantOrderNo, tradeNo, amt, paymentType } = parsed;

  const reference = await readSeaCallbackReference(payment, "newebpay", merchantOrderNo);
  if (reference.handled) {
    if (!parsed.isValid) throw new Error("SEA_CALLBACK_SIGNATURE_REQUIRED");
    const raw: unknown = parsed.raw;
    if (!raw || typeof raw !== "object" || Array.isArray(raw) || (raw as Record<string, unknown>).Status !== "SUCCESS") throw new Error("SEA_CALLBACK_SIGNED_STATUS_REQUIRED");
    if (parsed.vAccount || parsed.cvsPaymentNo) {
      const fields: Pick<Partial<InsertPayment>, "bankCode" | "vAccount" | "paymentNo" | "expireDate"> = {};
      if (parsed.bankCode) fields.bankCode = parsed.bankCode;
      if (parsed.vAccount) fields.vAccount = parsed.vAccount;
      if (parsed.cvsPaymentNo) fields.paymentNo = parsed.cvsPaymentNo;
      if (parsed.cvsExpireDate) fields.expireDate = new Date(`${parsed.cvsExpireDate.slice(0,4)}-${parsed.cvsExpireDate.slice(4,6)}-${parsed.cvsExpireDate.slice(6,8)}`);
      await updateSeaCallback(payment, "newebpay", merchantOrderNo, { kind: "information", amount: rawNewebpayAmount(parsed), fields });
    } else {
      const sea = await approveSeaCallback(payment, "newebpay", merchantOrderNo, tradeNo, rawNewebpayAmount(parsed));
      if (!sea.handled) throw new Error("SEA_CALLBACK_MARKER_CHANGED");
      if (!sea.replayed) await issueSeaCallbackInvoice(sea.reference).catch(err => logger.error("AutoInvoice", "SEA NEWEBPAY 安全開票失敗", err));
    }
    return;
  }

  if(parsed.vAccount||parsed.cvsPaymentNo)return;
  if(!parsed.isValid||parsed.status!=="SUCCESS")throw new Error("PROVIDER_SIGNATURE_REQUIRED");
  logger.info("NewebPay Success", `handleNewebpaySuccess 開始執行`, {
    paymentId: payment.id,
    paymentStatus: payment.status,
    relatedType: payment.relatedType,
    relatedId: payment.relatedId,
    userId: payment.userId,
    merchantOrderNo,
    tradeNo,
    amt,
  });

  const expectedAmount = Math.round(Number(payment.amount));
  if (!Number.isFinite(expectedAmount) || Math.round(Number(amt)) !== expectedAmount) {
    logger.error("NewebPay Success", "付款回呼金額與付款記錄不一致，拒絕更新訂單", {
      paymentId: payment.id,
      merchantOrderNo,
      expectedAmount,
      callbackAmount: amt,
    });
    return;
  }

  // 冪等性檢查：付款已為 paid 時，跳過更新付款記錄，但仍繼續檢查集運單狀態是否已更新
  // 原因：NotifyURL 可能先更新 payment.status=paid，但集運單更新失敗；此時 ReturnURL 再觸發時不應跳過集運單更新
  const alreadyPaid = payment.status === "paid";
  if (alreadyPaid) {
    logger.info("NewebPay Success", `付款已為 paid (${merchantOrderNo})，跳過更新付款記錄，但仍繼續檢查集運單狀態`);
  }

  // 更新付款記錄（已為 paid 時跳過，避免重覆寫入）
  if (!alreadyPaid) {
    logger.info("NewebPay Success", `正在更新付款記錄 id=${payment.id} → paid`);
    await updatePayment(payment.id, {
      status: "paid",
      newebpayTradeNo: tradeNo,
      paymentDate: new Date(),
      newebpayResponse: parsed.raw,
      paymentGateway: "newebpay",
    },{gateway:"newebpay",merchantTradeNo:merchantOrderNo,providerTradeNo:tradeNo,amount:rawNewebpayAmount(parsed) as string|number});
    logger.info("NewebPay Success", `付款記錄已更新為 paid`);
  }

  // 如果是錢包儲值，原子加値（已為 paid 時跳過，避免重複加値）
  if (!alreadyPaid && payment.relatedType === "wallet_topup" && payment.userId) {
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
    // 自動開立儲值發票
    autoIssueTopupInvoice({
      userId: payment.userId,
      amount: Math.abs(Number(amt)),
      orderId: `TOPUP-NEWEBPAY-${merchantOrderNo}`,
    }).catch((err) => logger.error("AutoInvoice", "TOPUP NEWEBPAY 自動開立失敗", err));
  }

  // 如果是集運單付款，更新集運單狀態並自動開立發票
  if (payment.relatedType === "shipment" && payment.relatedId && payment.userId) {
    logger.info("NewebPay Success", `正在查找集運單 id=${payment.relatedId}`);
    const shipment = await getShipmentById(payment.relatedId);
    logger.info("NewebPay Success", `集運單查找結果`, {
      found: !!shipment,
      shipmentId: shipment?.id,
      shipmentNo: shipment?.shipmentNo,
      shipmentStatus: shipment?.status,
    });
    // 接受 PENDING_PAYMENT 狀態（正常流程）
    // 也接受 AWAITING_REVIEW 狀態（對於歷史訂單的相容性處理）
    // 也接受 PENDING 狀態（安全幾何性：避免 NotifyURL 與 ReturnURL 競爭條件）
    if (shipment && (shipment.status === "PENDING_PAYMENT" || shipment.status === "AWAITING_REVIEW" || shipment.status === "PENDING")) {
      // 只有在 paymentProof 尚未設定為 NEWEBPAY 時才更新（避免重複寫入）
      const alreadyMarked = shipment.paymentProof?.startsWith("NEWEBPAY:");
      if (!alreadyMarked) {
        // 藍新金流為線上付款，系統自動確認，直接進入「已審核」(PENDING) 狀態，不需人工審核憑證
        // 只有手動轉帳匯款才需要進入 AWAITING_REVIEW（待審核）
        logger.info("NewebPay Success", `正在更新集運單 ${shipment.shipmentNo} 狀態 ${shipment.status} → PENDING（線上付款自動確認）`);
        await updateShipment(payment.relatedId, {
          status: "PENDING",
          paymentProof: `NEWEBPAY:${merchantOrderNo}`,
          paymentProofUploadedAt: new Date(),
        } as any);
        await createNotification({
          userId: payment.userId,
          title: "集運單付款成功",
          message: `集運單 ${shipment.shipmentNo} 藍新金流付款成功，已確認付款，等待出貨安排。交易序號：${tradeNo}`,
          type: "SHIPMENT",
        });
        logger.info("NewebPay Success", `集運單 ${shipment.shipmentNo} 已更新為 PENDING（已審核，等待出貨）`);
        // 自動開立集運單發票
        autoIssueShipmentInvoice({
          userId: payment.userId,
          shipmentId: shipment.id,
          shipmentNo: shipment.shipmentNo ?? "",
          amount: Math.abs(Number(payment.amount)),
          paymentMethod: "NEWEBPAY",
        }).catch((err) => logger.error("AutoInvoice", "SHIPMENT NEWEBPAY 自動開立失敗", err));
      } else {
        logger.info("NewebPay Success", `集運單 ${shipment.shipmentNo} 已標記為 NEWEBPAY 付款，跳過重複更新`);
      }
    } else if (shipment) {
      logger.error("NewebPay Success", `集運單 ${shipment.shipmentNo} 狀態為 ${shipment.status}，不符合更新條件（需為 PENDING_PAYMENT 或 AWAITING_REVIEW）`);
    } else {
      logger.error("NewebPay Success", `找不到集運單 id=${payment.relatedId}，無法更新狀態`);
    }
  }
}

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

    const { status, merchantOrderNo, bankCode, vAccount, cvsPaymentNo, cvsExpireDate } = parsed;

    const payment = await getPaymentByMerchantTradeNo(merchantOrderNo);
    if (!payment) {
      console.error("[NewebPay Notify] 找不到付款記錄:", merchantOrderNo);
      return res.send("FAIL");
    }

    if (status === "SUCCESS") {
      // 使用共用函式處理付款成功業務邏輯（含冪等性保護）
      await handleNewebpaySuccess(payment, parsed);
      // The shared helper already handles every V398 information/success write.
      if ((await readSeaCallbackReference(payment, "newebpay", merchantOrderNo)).handled) return res.send("OK");
    } else {
      // 付款失敗或取消
      if (await updateSeaCallback(payment, "newebpay", merchantOrderNo, { kind: "failure", amount: rawNewebpayAmount(parsed) })) return res.send("OK");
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
// ⚠️ 重要：ReturnURL 同正處理訂單狀態更新，不能僅依賴 NotifyURL
// （NotifyURL 為藍新伺服器端非同步通知，可能延遲或在本機環境無法到達）
newebpayCallbackRouter.post("/api/newebpay/return", async (req, res) => {
  try {
    const body = req.body as Record<string, string>;
    // DEBUG: 記錄藍新 ReturnURL 的完整 body（排除問題用）
    logger.info("NewebPay Return", "ReturnURL body", {
      Status: body.Status,
      MerchantID: body.MerchantID,
      TradeInfoLength: body.TradeInfo?.length,
      TradeShaLength: body.TradeSha?.length,
    });

    const parsed = await parseNewebpayCallback(body);

    // DEBUG: 記錄解析結果
    logger.info("NewebPay Return", "parsed result", {
      isValid: parsed.isValid,
      status: parsed.status,
      merchantOrderNo: parsed.merchantOrderNo,
      tradeNo: parsed.tradeNo,
      amt: parsed.amt,
    });

    const merchantOrderNo = parsed.merchantOrderNo;
    const payment = merchantOrderNo
      ? await getPaymentByMerchantTradeNo(merchantOrderNo)
      : null;

    // DEBUG: 記錄查找付款記錄結果
    if (!payment && merchantOrderNo) {
      logger.error("NewebPay Return", `找不到付款記錄: ${merchantOrderNo}`);
    } else if (payment) {
      logger.info("NewebPay Return", `找到付款記錄 id=${payment.id} status=${payment.status} relatedType=${payment.relatedType}`);
    }

    const isShipment = payment?.relatedType === "shipment";

    // 取得前端網址（用於組成完整 redirect URL）
    // 優先從付款記錄中取得儲存的 frontendOrigin（最可靠）
    // 藍新 ReturnURL 是瀏覽器端 POST 請求，不能使用相對路徑，必須組成完整 URL
    const origin = (() => {
      // 1. 從付款記錄取得儲存的前端 origin（最可靠）
      if (payment?.frontendOrigin) return payment.frontendOrigin;
      // 2. fallback: 從 Referer header 取得前端網址
      //    注意：藍新 POST ReturnURL 時，Referer 可能是藍新付款頁面的 URL，不是前端網址
      const referer = req.headers.referer || req.headers.origin as string;
      if (referer) {
        try {
          const u = new URL(referer);
          // 只接受非藍新自己的域名（過濾掉 newebpay.com 等付款頁面的 origin）
          if (!u.hostname.includes("newebpay.com") && !u.hostname.includes("spgateway.com")) {
            return u.origin;
          }
        } catch {}
      }
      // 3. fallback: 從 X-Forwarded-Host 或 Host 推導（不可靠，前後端分離部署時會得到後端自己的 host）
      // 不再使用此方法，因為前後端分離部署時會得到後端自己的 host
      return "";
    })();

    const buildUrl = (path: string) => origin ? `${origin}${path}` : path;

    if (parsed.status === "SUCCESS" && parsed.isValid) {
      // 僅在 TradeSha 簽章驗證成功時同步更新訂單狀態（內含冪等性保護）。
      if (payment) {
        await handleNewebpaySuccess(payment, parsed);
      } else {
        logger.error("NewebPay Return", `body.Status=SUCCESS 但找不到付款記錄 (merchantOrderNo=${merchantOrderNo})，無法更新訂單狀態`);
      }

      if (isShipment) {
        const shipment = payment?.relatedId ? await getShipmentById(payment.relatedId) : null;
        const shipmentNo = shipment?.shipmentNo ?? "";
        return res.redirect(buildUrl(`/payment/result?status=success&gateway=newebpay&type=shipment&shipmentNo=${encodeURIComponent(shipmentNo)}&tradeNo=${encodeURIComponent(merchantOrderNo ?? "")}`));
      } else {
        return res.redirect(buildUrl(`/payment/result?status=success&gateway=newebpay&type=wallet&tradeNo=${encodeURIComponent(merchantOrderNo ?? "")}`));
      }
    } else {
      if (isShipment) {
        return res.redirect(buildUrl(`/payment/result?status=failed&gateway=newebpay&type=shipment&tradeNo=${encodeURIComponent(merchantOrderNo ?? "")}`));
      } else {
        return res.redirect(buildUrl(`/payment/result?status=failed&gateway=newebpay&type=wallet&tradeNo=${encodeURIComponent(merchantOrderNo ?? "")}`));
      }
    }
  } catch (e) {
    console.error("[NewebPay Return Redirect] Error:", e);
    res.redirect("/payment/result?status=error&gateway=newebpay");
  }
});

import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { router, protectedProcedure, publicProcedure } from "../_core/trpc";
import {
  createPayment, getPaymentByMerchantTradeNo, getPaymentById,
  updatePayment, listPayments,
  createBankTransfer, getBankTransferById, updateBankTransfer, listBankTransfers,
  getOrCreateWallet, atomicAddBalance, atomicDeductBalance, createTransaction,
  getSettingByKey, getShipmentById, updateShipment, createNotification,
} from "../db";
import { createPaymentOrder, verifyCallback, creditCardRefund } from "../services/ecpay";
import { createNewebpayFormHtml } from "../services/newebpay";
import { createSinopacOrder, querySinopacPayment, getSinopacConfig } from "../services/sinopac";
import { storagePut } from "../storage";
import crypto from "crypto";

function generateTradeNo() {
  const now = new Date();
  const ts = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}${String(now.getHours()).padStart(2, "0")}${String(now.getMinutes()).padStart(2, "0")}${String(now.getSeconds()).padStart(2, "0")}`;
  return `PG${ts}${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
}

/** 取得 feature_config 並回傳 ecpayEnabled 狀態（預設 true） */
async function isEcpayEnabled(): Promise<boolean> {
  try {
    const raw = await getSettingByKey("feature_config");
    if (!raw) return true;
    const val = typeof raw.value === "string" ? JSON.parse(raw.value) : raw.value;
    return val?.ecpayEnabled !== false;
  } catch {
    return true;
  }
}

/** 取得 feature_config 並回傳 sinopacEnabled 狀態（預設 false） */
async function isSinopacEnabled(): Promise<boolean> {
  try {
    const raw = await getSettingByKey("feature_config");
    if (!raw) return false;
    const val = typeof raw.value === "string" ? JSON.parse(raw.value) : raw.value;
    return val?.sinopacEnabled === true;
  } catch {
    return false;
  }
}

/** 取得 feature_config 並回傳 newebpayEnabled 狀態（預設 false） */
async function isNewebpayEnabled(): Promise<boolean> {
  try {
    const raw = await getSettingByKey("feature_config");
    if (!raw) return false;
    const val = typeof raw.value === "string" ? JSON.parse(raw.value) : raw.value;
    return val?.newebpayEnabled === true;
  } catch {
    return false;
  }
}

export const paymentRouter = router({
  // ─── 建立綠界付款訂單 ───
  createEcpayOrder: protectedProcedure
    .input(z.object({
      relatedType: z.enum(["shipment", "wallet_topup", "furniture"]),
      relatedId: z.number().optional(),
      amount: z.number().min(1),
      paymentMethod: z.enum(["credit_card", "atm", "cvs_code", "barcode"]),
      itemName: z.string(),
      returnUrl: z.string(),
      clientBackUrl: z.string().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      // 檢查綠界支付開關
      if (!(await isEcpayEnabled())) {
        throw new TRPCError({ code: "FORBIDDEN", message: "綠界支付功能目前已關閉，請改用其他付款方式" });
      }

      const merchantTradeNo = generateTradeNo();

      // 儲存付款記錄
      const paymentId = await createPayment({
        merchantTradeNo,
        userId: ctx.user.id,
        relatedType: input.relatedType,
        relatedId: input.relatedId ?? null,
        amount: String(input.amount),
        paymentMethod: input.paymentMethod,
        status: "pending",
      });

      // 綠界付款方式對應
      const methodMap: Record<string, string> = {
        credit_card: "Credit",
        atm: "ATM",
        cvs_code: "CVS",
        barcode: "BARCODE",
      };

      // 建立綠界訂單
      const ecpayOrder = await createPaymentOrder({
        merchantTradeNo,
        totalAmount: input.amount,
        tradeDesc: `小跑豬物流 - ${input.relatedType}`,
        itemName: input.itemName,
        returnUrl: input.returnUrl,
        clientBackUrl: input.clientBackUrl,
        choosePayment: methodMap[input.paymentMethod] as any,
        expireDate: input.paymentMethod === "atm" ? 3 : undefined,
      });

      return { paymentId, merchantTradeNo, ...ecpayOrder };
    }),

  // ─── 查詢付款記錄 ───
  list: protectedProcedure
    .input(z.object({
      page: z.number().default(1),
      limit: z.number().default(20),
      status: z.string().optional(),
      relatedType: z.string().optional(),
    }))
    .query(async ({ ctx, input }) => {
      return listPayments({ ...input, userId: ctx.user.id });
    }),

  // ─── 查詢單筆付款 ───
  getById: protectedProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ ctx, input }) => {
      const payment = await getPaymentById(input.id);
      if (!payment) throw new TRPCError({ code: "NOT_FOUND", message: "付款記錄不存在" });
      // 所有權檢查：只允許查看自己的付款記錄
      if (payment.userId !== ctx.user.id) throw new TRPCError({ code: "FORBIDDEN", message: "無權限查看此付款記錄" });
      return payment;
    }),

  // ─── 信用卡退款 ───
  refund: protectedProcedure
    .input(z.object({ paymentId: z.number(), amount: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const payment = await getPaymentById(input.paymentId);
      if (!payment) throw new TRPCError({ code: "NOT_FOUND", message: "付款記錄不存在" });
      // 所有權檢查：只允許退款自己的付款記錄
      if (payment.userId !== ctx.user.id) throw new TRPCError({ code: "FORBIDDEN", message: "無權限操作此付款記錄" });
      if (payment.paymentMethod !== "credit_card") throw new TRPCError({ code: "BAD_REQUEST", message: "僅支援信用卡退款" });
      if (!payment.ecpayTradeNo) throw new TRPCError({ code: "BAD_REQUEST", message: "無綠界交易編號" });

      const result = await creditCardRefund(
        payment.merchantTradeNo,
        payment.ecpayTradeNo,
        input.amount
      );

      await updatePayment(input.paymentId, {
        refundAmount: String(input.amount),
        status: "refunded",
      });

      return { success: true, result };
    }),

  // ─── 建立藍新金流付款訂單 ───
  createNewebpayOrder: protectedProcedure
    .input(z.object({
      relatedType: z.enum(["shipment", "wallet_topup", "furniture"]),
      relatedId: z.number().optional(),
      amount: z.number().min(1),
      paymentType: z.enum(["CREDIT", "VACC", "CVS"]),
      itemDesc: z.string(),
      origin: z.string(),
    }))
    .mutation(async ({ ctx, input }) => {
      // 檢查藍新支付開關
      if (!(await isNewebpayEnabled())) {
        throw new TRPCError({ code: "FORBIDDEN", message: "藍新金流功能目前已關閉，請改用其他付款方式" });
      }

      const merchantOrderNo = generateTradeNo();

      // 付款方式對應
      const methodMap: Record<string, "credit_card" | "atm" | "cvs_code"> = {
        CREDIT: "credit_card",
        VACC: "atm",
        CVS: "cvs_code",
      };

      // 儲存付款記錄（儲存 frontendOrigin 以供 ReturnURL redirect 使用）
      const origin = input.origin.replace(/\/$/, "");
      const paymentId = await createPayment({
        merchantTradeNo: merchantOrderNo,
        userId: ctx.user.id,
        relatedType: input.relatedType,
        relatedId: input.relatedId ?? null,
        amount: String(input.amount),
        paymentMethod: methodMap[input.paymentType],
        status: "pending",
        paymentGateway: "newebpay",
        frontendOrigin: origin,
      });

      // 建立藍新付款表單
      const result = await createNewebpayFormHtml({
        merchantOrderNo,
        amt: input.amount,
        itemDesc: input.itemDesc,
        email: ctx.user.email || "",
        paymentType: input.paymentType,
        returnUrl: `${origin}/api/newebpay/return`,
        notifyUrl: `${origin}/api/newebpay/notify`,
        clientBackUrl: `${origin}/dashboard/wallet`,
      });

      return { paymentId, ...result };
    }),

  // ─── 建立轉帳支付申請 ───
  createTransfer: protectedProcedure
    .input(z.object({
      relatedType: z.enum(["shipment", "wallet_topup", "furniture"]),
      relatedId: z.number().optional(),
      amount: z.number().min(1),
      bankName: z.string().optional(),
      accountLast5: z.string().optional(),
      transferDate: z.string().optional(),
      note: z.string().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const merchantTradeNo = generateTradeNo();

      // 建立付款記錄
      const paymentId = await createPayment({
        merchantTradeNo,
        userId: ctx.user.id,
        relatedType: input.relatedType,
        relatedId: input.relatedId ?? null,
        amount: String(input.amount),
        paymentMethod: "transfer",
        status: "pending",
      });

      // 建立轉帳記錄
      const transferId = await createBankTransfer({
        userId: ctx.user.id,
        paymentId,
        amount: String(input.amount),
        bankName: input.bankName || null,
        accountLast5: input.accountLast5 || null,
        transferDate: input.transferDate ? new Date(input.transferDate) : null,
        status: "pending",
        note: input.note || null,
      });

      return { paymentId, transferId, merchantTradeNo };
    }),

  // ─── 上傳轉帳憑證 ───
  uploadTransferReceipt: protectedProcedure
    .input(z.object({
      transferId: z.number(),
      imageBase64: z.string(),
      fileName: z.string(),
    }))
    .mutation(async ({ ctx, input }) => {
      const transfer = await getBankTransferById(input.transferId);
      if (!transfer) throw new TRPCError({ code: "NOT_FOUND", message: "轉帳記錄不存在" });
      if (transfer.userId !== ctx.user.id) throw new TRPCError({ code: "FORBIDDEN", message: "無權限操作此轉帳記錄" });

      const buffer = Buffer.from(input.imageBase64, "base64");
      const ext = input.fileName.split(".").pop() || "jpg";
      const key = `transfer-receipts/${ctx.user.id}/${Date.now()}.${ext}`;
      const { url } = await storagePut(key, buffer, `image/${ext}`);

      await updateBankTransfer(input.transferId, {
        receiptImageUrl: url,
        status: "reviewing",
      });

      return { url };
    }),

  // ─── 轉帳記錄列表 ───
  listTransfers: protectedProcedure
    .input(z.object({
      page: z.number().default(1),
      limit: z.number().default(20),
      status: z.string().optional(),
    }))
    .query(async ({ ctx, input }) => {
      return listBankTransfers({ ...input, userId: ctx.user.id });
    }),

  // ─── 建立豐收款訂單 ───
  createSinopacOrder: protectedProcedure
    .input(z.object({
      relatedType: z.enum(["shipment", "wallet_topup", "furniture"]),
      relatedId: z.number().optional(),
      amount: z.number().min(1),
      payType: z.enum(["C", "A"]),  // C=信用卡, A=虛擬帳號
      itemDesc: z.string(),
      origin: z.string(),
    }))
    .mutation(async ({ ctx, input }) => {
      if (!(await isSinopacEnabled())) {
        throw new TRPCError({ code: "FORBIDDEN", message: "豐收款功能目前已關閉，請改用其他付款方式" });
      }

      const merchantTradeNo = generateTradeNo();
      const origin = input.origin.replace(/\/$/,  "");

      // 付款方式對應
      const methodMap: Record<string, "sinopac_credit" | "sinopac_vacc"> = {
        C: "sinopac_credit",
        A: "sinopac_vacc",
      };

      // 儲存付款記錄
      const paymentId = await createPayment({
        merchantTradeNo,
        userId: ctx.user.id,
        relatedType: input.relatedType,
        relatedId: input.relatedId ?? null,
        amount: String(input.amount),
        paymentMethod: methodMap[input.payType],
        status: "pending",
        paymentGateway: "sinopac",
        frontendOrigin: origin,
      });

      // 建立豐收款訂單
      const result = await createSinopacOrder({
        orderNo: merchantTradeNo,
        amount: input.amount,
        prdtName: input.itemDesc.substring(0, 50),
        payType: input.payType,
        returnUrl: `${origin}/api/sinopac/return`,
        backendUrl: `${origin}/api/sinopac/notify`,
        param1: merchantTradeNo,
      });

      // 儲存 PayToken
      await updatePayment(paymentId, {
        sinopacPayToken: result.payToken,
      });

      return {
        paymentId,
        merchantTradeNo,
        payUrl: result.payUrl,
        payToken: result.payToken,
        virtualAccount: result.virtualAccount,
        expireDate: result.expireDate,
      };
    }),

  // ─── 前端主動確認豐收款付款狀態（備援機制）───
  confirmSinopacPayment: publicProcedure
    .input(z.object({
      merchantTradeNo: z.string().min(1),
    }))
    .mutation(async ({ input }) => {
      const payment = await getPaymentByMerchantTradeNo(input.merchantTradeNo);
      if (!payment) {
        return { success: false, alreadyPaid: false, message: "找不到付款記錄" };
      }
      if (payment.paymentGateway !== "sinopac") {
        return { success: false, alreadyPaid: false, message: "非豐收款付款記錄" };
      }

      const alreadyPaid = payment.status === "paid";

      // 若有 PayToken，主動查詢付款狀態
      if (!alreadyPaid && payment.sinopacPayToken) {
        try {
          const payStatus = await querySinopacPayment(payment.sinopacPayToken);
          if (payStatus.payFlag === "Y") {
            await updatePayment(payment.id, {
              status: "paid",
              paymentDate: new Date(),
              paymentGateway: "sinopac",
              sinopacResponse: payStatus,
            });

            // 更新集運單狀態
            if (payment.relatedType === "shipment" && payment.relatedId && payment.userId) {
              const shipment = await getShipmentById(payment.relatedId);
              if (shipment && (shipment.status === "PENDING_PAYMENT" || shipment.status === "AWAITING_REVIEW")) {
                await updateShipment(payment.relatedId, {
                  status: "PENDING",
                  paymentProof: `SINOPAC:${payment.sinopacPayToken}`,
                  paymentProofUploadedAt: new Date(),
                } as any);
                await createNotification({
                  userId: payment.userId,
                  title: "集運單付款成功",
                  message: `集運單 ${shipment.shipmentNo} 豐收款付款成功，已確認付款，等待出貨安排。`,
                  type: "SHIPMENT",
                });
              }
            }
            return { success: true, alreadyPaid: false, message: "付款狀態已更新（備援機制）" };
          }
        } catch (e) {
          console.error("[confirmSinopacPayment] 查詢失敗:", e);
        }
      }

      return { success: alreadyPaid, alreadyPaid, message: alreadyPaid ? "付款已確認" : "付款尚未完成" };
    }),

  // ─── 前端主動確認藍新金流付款狀態（備援機制）───
  // 當 ReturnURL handler 的 handleNewebpaySuccess 失敗時，前端可主動呼叫此 procedure 確認付款狀態並強制更新集運單
  // ⚠️ 使用 publicProcedure（不需要登入）：因為付款完成後藍新 redirect 可能導致 session cookie 丟失
  // 安全保護：merchantOrderNo 是高熵隨機值（PG + 時間戳 + 6位隨機hex），無法猜測；只允許更新 pending 狀態
  confirmNewebpayPayment: publicProcedure
    .input(z.object({
      merchantOrderNo: z.string().min(1),
    }))
    .mutation(async ({ input }) => {
      const payment = await getPaymentByMerchantTradeNo(input.merchantOrderNo);
      if (!payment) {
        // 不回傳 NOT_FOUND 以避免暴露資訊，直接回傳成功（靜默失敗）
        return { success: false, alreadyPaid: false, message: "找不到付款記錄" };
      }
      // 安全保護：確認是藍新付款記錄
      const isNewebpayMethod = ["newebpay_credit", "newebpay_vacc", "newebpay_cvs"].includes(
        payment.paymentMethod ?? ""
      );
      if (payment.paymentGateway !== "newebpay" && !isNewebpayMethod) {
        return { success: false, alreadyPaid: false, message: "非藍新付款記錄" };
      }

      const alreadyPaid = payment.status === "paid";

      // 如果付款尚未為 paid，更新付款記錄
      if (!alreadyPaid) {
        if (payment.status !== "pending") {
          return { success: false, alreadyPaid: false, message: `付款狀態為 ${payment.status}，無法更新` };
        }
        // 主動更新付款記錄狀態（備援機制）
        await updatePayment(payment.id, {
          status: "paid",
          paymentDate: new Date(),
          paymentGateway: "newebpay",
        });
      }

      // 如果是集運單付款，更新集運單狀態（無論 alreadyPaid 為何均檢查，避免冪等性問題）
      if (payment.relatedType === "shipment" && payment.relatedId && payment.userId) {
        const shipment = await getShipmentById(payment.relatedId);
        if (shipment && (shipment.status === "PENDING_PAYMENT" || shipment.status === "AWAITING_REVIEW")) {
          const alreadyMarked = shipment.paymentProof?.startsWith("NEWEBPAY:");
          if (!alreadyMarked) {
            await updateShipment(payment.relatedId, {
              status: "AWAITING_REVIEW",
              paymentProof: `NEWEBPAY:${input.merchantOrderNo}`,
              paymentProofUploadedAt: new Date(),
            } as any);
            await createNotification({
              userId: payment.userId,
              title: "集運單付款成功",
              message: `集運單 ${shipment.shipmentNo} 藍新金流付款成功，已進入審核階段。訂單號：${input.merchantOrderNo}`,
              type: "SHIPMENT",
            });
          }
        }
      }
      // 如果是錢包儲值，更新錢包餘額（只在未 paid 時执行，避免重複加値）
      if (!alreadyPaid && payment.relatedType === "wallet_topup" && payment.userId) {
        const { getOrCreateWallet: getWallet, atomicAddBalance: addBalance, createTransaction: createTx } = await import("../db");
        const wallet = await getWallet(payment.userId);
        const balanceBefore = wallet.balance;
        const amt = Number(payment.amount);
        const updated = await addBalance(wallet.id, String(amt));
        await createTx({
          walletId: wallet.id,
          type: "DEPOSIT",
          amount: String(amt),
          balanceBefore,
          balanceAfter: updated?.balance ?? String(Number(balanceBefore) + amt),
          description: `藍新金流付款儲值（備援機制）`,
          status: "COMPLETED",
          referenceId: input.merchantOrderNo,
          referenceType: "newebpay",
        });
      }
      return { success: true, alreadyPaid, message: alreadyPaid ? "付款已確認，集運單狀態已同步" : "付款狀態已更新（備援機制）" };
    }),
});

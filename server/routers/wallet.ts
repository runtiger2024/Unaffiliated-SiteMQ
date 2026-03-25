import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { protectedProcedure, router } from "../_core/trpc";
import {
  getOrCreateWallet, createTransaction, listTransactions, updateTransaction,
  atomicAddBalance, atomicDeductBalance, getAdminUsersWithLine,
} from "../db";
import { storagePut } from "../storage";
import { nanoid } from "nanoid";
import { sendLinePush } from "../linePush";

export const walletRouter = router({
  my: protectedProcedure.query(async ({ ctx }) => {
    const wallet = await getOrCreateWallet(ctx.user.id);
    return wallet;
  }),

  transactions: protectedProcedure
    .input(z.object({ page: z.number().min(1).default(1), limit: z.number().min(1).max(100).default(20), type: z.string().optional() }))
    .query(async ({ ctx, input }) => {
      const wallet = await getOrCreateWallet(ctx.user.id);
      return listTransactions(wallet.id, input);
    }),

  deposit: protectedProcedure
    .input(
      z.object({
        amount: z.string().refine((v) => parseFloat(v) > 0, "金額必須大於 0"),
        paymentMethod: z.string().max(32).default("BANK_TRANSFER"),
        proofImageBase64: z.string().optional(),
        note: z.string().max(500).optional(),
        origin: z.string().optional(),
        /** 統一編號（非必填），如填寫則發票打統編，否則以 email 為載具 */
        taxId: z.string().max(32).optional(),
        /** 發票抬頭（非必填） */
        invoiceTitle: z.string().max(128).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const wallet = await getOrCreateWallet(ctx.user.id);
      let proofUrl: string | undefined;
      if (input.proofImageBase64) {
        const buf = Buffer.from(input.proofImageBase64, "base64");
        const key = `deposits/${ctx.user.id}/${nanoid()}.jpg`;
        const { url } = await storagePut(key, buf, "image/jpeg");
        proofUrl = url;
      }
      const txId = await createTransaction({
        walletId: wallet.id,
        type: "DEPOSIT",
        amount: input.amount,
        status: "PENDING",
        paymentMethod: input.paymentMethod,
        proofImage: proofUrl,
        note: input.note,
        taxId: input.taxId || null,
        invoiceTitle: input.invoiceTitle || null,
      });
      // Notify admins via LINE push
      try {
        const adminUsers = await getAdminUsersWithLine();
        if (adminUsers.length > 0) {
          const customerName = ctx.user.name || ctx.user.openId || "未知會員";
          const adminMsg = [
            `💰 新儲值申請`,
            `客戶：${customerName}`,
            `金額：NT$${parseFloat(input.amount).toLocaleString()}`,
            `付款方式：${input.paymentMethod === "BANK_TRANSFER" ? "銀行轉帳" : input.paymentMethod}`,
            proofUrl ? `憑證：已上傳` : `憑證：未上傳`,
          ].join("\n");
          for (const admin of adminUsers) {
            sendLinePush({
              lineUserId: admin.lineUserId,
              event: "topup_request_admin",
              userId: admin.id,
              message: adminMsg,
              actionUrl: `${input.origin || ""}/admin/payments`,
            }).catch(err => console.error("[LINE Push] Admin topup notify failed:", err));
          }
        }
      } catch (err) {
        console.error("[LINE Push] Admin topup notify error:", err);
      }
      return { transactionId: txId };
    }),

  // withdraw endpoint is disabled - wallet balance is non-refundable per business policy
  withdraw: protectedProcedure
    .input(
      z.object({
        amount: z.string().optional(),
        bankInfo: z.string().optional(),
        note: z.string().optional(),
      })
    )
    .mutation(async () => {
      throw new TRPCError({
        code: "FORBIDDEN",
        message: "錢包餘額僅限消費使用，不支援提款功能。如有疑問請聯繫客服。",
      });
    }),
});

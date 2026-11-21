import { z } from "zod";
import { readAvailablePoints, readPointsLedger } from "../services/shipmentPoints";
import { TRPCError } from "@trpc/server";
import { protectedProcedure, router } from "../_core/trpc";
import {
  getOrCreateWallet, createTransaction, listTransactions, updateTransaction,
  atomicAddBalance, atomicDeductBalance, getAdminUsersWithLine,
} from "../db";
import { storagePut } from "../storage";
import { nanoid } from "nanoid";
import { sendLinePush, getSiteUrl } from "../linePush";
import { logger } from "../utils/logger";
import { isBankTransferProofMissing } from "../utils/paymentProofPolicy";
import { isClientFeatureEnabled } from "../services/clientFeatureFlags";

/** Max Base64 string length for 5MB image (base64 overhead ~1.37x) */
const MAX_PROOF_BASE64_LEN = 7_000_000;

async function ensureWalletEnabled() {
  if (!(await isClientFeatureEnabled("walletEnabled"))) {
    throw new TRPCError({ code: "FORBIDDEN", message: "錢包功能目前暫停使用，請稍後再試" });
  }
}

export const walletRouter = router({
  points: protectedProcedure.query(({ctx}) => readAvailablePoints(ctx.user.id)),
  pointsLedger: protectedProcedure.input(z.object({page:z.number().int().min(1).default(1),limit:z.number().int().min(1).max(100).default(20)}).strict()).query(({ctx,input}) => readPointsLedger(ctx.user.id,input)),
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
        proofImageBase64: z.string().max(MAX_PROOF_BASE64_LEN, `圖片 Base64 不可超過 5MB（目前上限 ${MAX_PROOF_BASE64_LEN} 字元）`).optional(),
        note: z.string().max(500).optional(),
        origin: z.string().optional(),
        /** 統一編號（非必填），如填寫則發票打統編，否則以 email 為載具 */
        taxId: z.string().max(32).optional(),
        /** 發票抬頭（非必填） */
        invoiceTitle: z.string().max(128).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      await ensureWalletEnabled();
      if (isBankTransferProofMissing(input.paymentMethod, input.proofImageBase64)) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "銀行轉帳儲值必須上傳轉帳憑證截圖",
        });
      }

      const wallet = await getOrCreateWallet(ctx.user.id);
      let proofUrl: string | undefined;
      const proofImageBase64 = input.proofImageBase64?.trim();
      if (proofImageBase64) {
        const buf = Buffer.from(proofImageBase64, "base64");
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
          // Parallel LINE push to all admins
          const siteBaseUrl = await getSiteUrl();
          await Promise.allSettled(adminUsers.map(admin =>
            sendLinePush({
              lineUserId: admin.lineUserId,
              event: "topup_request_admin",
              userId: admin.id,
              message: adminMsg,
              actionUrl: `${siteBaseUrl}/admin/wallet`,
            }).catch(err => logger.error("LINE Push", "Admin topup notify failed", err))
          ));
        }
      } catch (err) {
        logger.error("LINE Push", "Admin topup notify error", err);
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

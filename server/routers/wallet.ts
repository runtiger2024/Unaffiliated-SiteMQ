import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { protectedProcedure, router } from "../_core/trpc";
import {
  getOrCreateWallet, createTransaction, listTransactions, updateTransaction,
  atomicAddBalance, atomicDeductBalance,
} from "../db";
import { storagePut } from "../storage";
import { nanoid } from "nanoid";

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
      });
      return { transactionId: txId };
    }),

  withdraw: protectedProcedure
    .input(
      z.object({
        amount: z.string().refine((v) => parseFloat(v) > 0, "金額必須大於 0"),
        bankInfo: z.string().min(1),
        note: z.string().max(500).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const wallet = await getOrCreateWallet(ctx.user.id);
      if (parseFloat(wallet.balance) < parseFloat(input.amount)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "餘額不足" });
      }
      const txId = await createTransaction({
        walletId: wallet.id,
        type: "WITHDRAWAL",
        amount: `-${input.amount}`,
        status: "PENDING",
        note: `${input.bankInfo}\n${input.note ?? ""}`,
      });
      return { transactionId: txId };
    }),
});

import { z } from "zod";
import { readAvailablePoints, readPointsLedger } from "../services/shipmentPoints";
import { TRPCError } from "@trpc/server";
import { protectedProcedure, router } from "../_core/trpc";
import { getOrCreateWallet, listTransactions } from "../db";

export const walletRouter = router({
  points: protectedProcedure.query(({ctx}) => readAvailablePoints(ctx.user.id)),
  pointsLedger: protectedProcedure.input(z.object({page:z.number().int().min(1).default(1),limit:z.number().int().min(1).max(100).default(20)}).strict()).query(({ctx,input}) => readPointsLedger(ctx.user.id,input)),
  my: protectedProcedure.query(({ctx}) => getOrCreateWallet(ctx.user.id)),
  transactions: protectedProcedure
    .input(z.object({page:z.number().min(1).default(1),limit:z.number().min(1).max(100).default(20),type:z.string().optional()}))
    .query(async({ctx,input}) => listTransactions((await getOrCreateWallet(ctx.user.id)).id,input)),
  // Compatibility input only: no wallet creation, upload, transaction, notification or provider call.
  deposit: protectedProcedure.input(z.object({
    amount:z.string().refine(v=>parseFloat(v)>0,"金額必須大於 0"),
    paymentMethod:z.string().max(32).default("BANK_TRANSFER"),
    proofImageBase64:z.string().max(7_000_000).optional(),note:z.string().max(500).optional(),
    origin:z.string().optional(),taxId:z.string().max(32).optional(),invoiceTitle:z.string().max(128).optional(),
  })).mutation(async():Promise<{transactionId:number}> => {
    throw new TRPCError({code:"FORBIDDEN",message:"現金錢包僅接受客服核對原集運單的溢繳結轉，請聯絡客服；此儲值入口已停用"});
  }),
  withdraw: protectedProcedure.input(z.object({amount:z.string().optional(),bankInfo:z.string().optional(),note:z.string().optional()}))
    .mutation(async() => { throw new TRPCError({code:"FORBIDDEN",message:"錢包餘額僅限消費使用，不支援提款功能。如有疑問請聯繫客服。"}); }),
});

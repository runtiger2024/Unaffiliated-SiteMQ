/**
 * server/routers/admin/finance.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Admin procedures for financial management:
 *   transactions, invoices, payments, transfers, referrals
 */

import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { adminProcedure, router } from "../../_core/trpc";
import { sendLinePush } from "../../linePush";
import { autoIssueTopupInvoice, autoIssueShipmentInvoice } from "../../services/autoInvoice";
import {
  testAmegoConnection,
  getAmegoServerTime,
  listAmegoInvoices,
  issueInvoice,
  isAmegoSuccess,
  voidInvoice,
  issueAllowance,
  isAmegoAllowanceSuccess,
  getAllowanceNumber,
} from "../../services/amego";
import {
  listAllTransactions,
  getTransactionById,
  updateTransaction,
  getOrCreateWallet,
  getWalletById,
  atomicAddBalance,
  atomicDeductBalance,
  createTransaction,
  getUserById,
  getUsersByIds,
  createNotification,
  createActivityLog,
  listInvoices,
  getInvoiceById,
  updateInvoice,
  createInvoice,
  createInvoiceAllowance,
  listInvoiceAllowances,
  getInvoiceStats,
  listPayments,
  getPaymentById,
  updatePayment,
  listBankTransfers,
  getBankTransferById,
  updateBankTransfer,
  listReferralRewards,
  createReferralReward,
  updateReferralReward,
  listAllReferralRewards,
  getReferralNetwork,
  getUserReferrerInfo,
  getReferredByUser,
  getShipmentById,
  updateShipment,
} from "../../db";
import { logger } from "../../utils/logger";
import { issueMallInvoice, retryMallInvoiceSameKey, markMallInvoiceNotSent } from "../../services/mallInvoice";
import { isMallInvoiceKey, mallOrderIdFromKey, voidMallInvoice, allowanceMallInvoice, mallInvoiceFinanceState } from "../../services/mallInvoiceAdjustments";
import { issueV398SeaInvoice, resolveV398InvoiceShipment, assertLegacyInvoiceAdjustmentAllowed } from "../../services/v398Invoice";
import { eq } from "drizzle-orm";
import { payments as paymentTable, type Payment, type BankTransfer } from "../../../drizzle/schema";
import {
  approveSeaExpressPayment,
  withSeaExpressFinancialTransaction,
  type SeaFinancialActor,
  type SeaPaymentReference,
} from "../../services/seaExpressFinancialGuard";

/** Preliminary unlocked records are routing hints only. Every V398 writer takes
 * the shared shipment mutex and rechecks the exact locked payment/transfer.
 * approveSeaExpressPayment reacquires that mutex and commits paid, review,
 * lifecycle, audit and PAID intent together; there is no provider under a lock. */
export async function updateSeaFinancePayment(
  routing: Payment,
  actor: SeaFinancialActor,
  status: Payment["status"],
  routingTransfer?: BankTransfer,
  proof?: {operationKey?:string;expectedRevision?:number;expectedProofEventId?:number|null},
) {
  const guarded = await withSeaExpressFinancialTransaction(
    { relatedType: routing.relatedType, relatedId: routing.relatedId }, actor,
    async context => {
      const payment = context.payments.find(row => row.id === routing.id);
      if (context.payments.length !== 1 || !payment ||
          payment.userId !== routing.userId || payment.relatedId !== routing.relatedId ||
          payment.merchantTradeNo !== routing.merchantTradeNo ||
          payment.paymentMethod !== routing.paymentMethod || payment.paymentGateway !== routing.paymentGateway)
        throw new TRPCError({ code: "CONFLICT", message: "SEA_FINANCE_PAYMENT_IDENTITY_MISMATCH" });
      const transfer = context.transfers[0];
      if (context.transfers.length > 1 || routingTransfer && (!transfer ||
          transfer.id !== routingTransfer.id || transfer.paymentId !== routingTransfer.paymentId ||
          transfer.userId !== routingTransfer.userId || transfer.amount !== routingTransfer.amount))
        throw new TRPCError({ code: "CONFLICT", message: "SEA_FINANCE_TRANSFER_IDENTITY_MISMATCH" });
      if (status !== "paid") {
        // No raw status reversal of a financial intent/invoice. Refunds and
        // failed remote dispatch require a separately verified controlled flow.
        if (payment.status !== "pending" || status !== "pending")
          throw new TRPCError({ code: "CONFLICT", message: "SEA_FINANCE_CONTROLLED_STATUS_REQUIRED" });
        await context.tx.update(paymentTable).set({ status: "pending", updatedAt: new Date() }).where(eq(paymentTable.id, payment.id));
        return { reference: null, transferId: undefined, payment };
      }
      const gateway = payment.paymentMethod === "transfer" ? "transfer" : payment.paymentGateway;
      if (gateway !== "transfer")
        throw new TRPCError({ code: "FORBIDDEN", message: "SEA_FINANCE_VERIFIED_PROVIDER_REQUIRED" });
      const reference: SeaPaymentReference = {
        ...context.identity, paymentId: payment.id,
        merchantTradeNo: payment.merchantTradeNo, gateway,
      };
      return { reference, transferId: transfer?.id, payment };
    },
  );
  if (!guarded.handled) return guarded;
  if (!guarded.value.reference) return { handled: true as const, value: { replayed: false, payment: guarded.value.payment } };
  const approved = await approveSeaExpressPayment(guarded.value.reference, actor, {
    kind: "manual_review", reason: routingTransfer ? "財務確認銀行轉帳入帳" : "財務人工確認全額入帳",
    transferId: guarded.value.transferId, ...proof,
  });
  if (!approved.handled)
    throw new TRPCError({ code: "CONFLICT", message: "SEA_FINANCE_SNAPSHOT_CHANGED" });
  return approved;
}

/** Called only after a successful guarded paid commit, never on replay. The
 * invoice owner's auto helper preserves config/buyer/carrier behavior and uses
 * issueV398SeaInvoice to commit its own intent before transaction-external IO. */
export async function autoInvoiceSeaFinancePayment(payment: Payment, paymentMethod: "MANUAL" | "BANK_TRANSFER") {
  if (payment.relatedId === null) return;
  const shipment = await getShipmentById(payment.relatedId);
  if (!shipment) return;
  const { taxId, invoiceTitle } = shipment;
  await autoIssueShipmentInvoice({
    userId: payment.userId, shipmentId: shipment.id, shipmentNo: shipment.shipmentNo ?? "",
    amount: Number(payment.amount), paymentMethod,
    overrideTaxId: taxId ?? undefined, overrideInvoiceTitle: invoiceTitle ?? undefined,
  });
}

import { readInvoiceReview, recordInvoiceReview } from "../../services/invoiceReview";
import { invoiceRecordReviewSchema, adminInvoice } from "../../../shared/invoiceReview";
export const financeRouter = router({
  // ─── Transactions ───
  transactions: router({
    list: adminProcedure
      .input(
        z.object({
          page: z.number().min(1).default(1),
          limit: z.number().min(1).max(100).default(20),
          status: z.string().optional(),
          type: z.string().optional(),
          search: z.string().optional(),
        })
      )
      .query(({ input }) => listAllTransactions(input)),

    approve: adminProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        const tx = await getTransactionById(input.id);
        if (!tx) throw new TRPCError({ code: "NOT_FOUND", message: "交易記錄不存在" });
        if (tx.status !== "PENDING")
          throw new TRPCError({ code: "BAD_REQUEST", message: `交易狀態為 ${tx.status}，無法核准` });

        if (tx.type === "WITHDRAWAL") {
          const absAmount = Math.abs(tx.amount).toFixed(2);
          const updated = await atomicDeductBalance(tx.walletId, absAmount);
          if (!updated)
            throw new TRPCError({ code: "BAD_REQUEST", message: "用戶錢包餘額不足，無法核准提現" });
        }

        if (tx.type === "DEPOSIT") {
          const absAmount = Math.abs(tx.amount).toFixed(2);
          const updated = await atomicAddBalance(tx.walletId, absAmount);
          if (!updated)
            throw new TRPCError({
              code: "INTERNAL_SERVER_ERROR",
              message: "錢包餘額更新失敗，請重試",
            });
        }

        await updateTransaction(input.id, { status: "APPROVED" });
        await createActivityLog({
          action: "APPROVE_TRANSACTION",
          targetId: String(input.id),
          details: `type:${tx.type} amount:${tx.amount}`,
          userId: ctx.user.id,
          userEmail: ctx.user.email ?? "",
        });

        if (tx.type === "DEPOSIT") {
          const wallet = await getWalletById(tx.walletId);
          if (wallet?.userId) {
            autoIssueTopupInvoice({
              userId: wallet.userId,
              amount: Math.abs(Number(tx.amount)),
              orderId: `TOPUP-${input.id}`,
              overrideTaxId: tx.taxId ?? undefined,
              overrideInvoiceTitle: tx.invoiceTitle ?? undefined,
            }).catch((err) => logger.error("AutoInvoice", "DEPOSIT 自動開立失敗", err));
          }
        }

        if (tx.type === "DEPOSIT" || tx.type === "WITHDRAWAL") {
          const wallet = await getWalletById(tx.walletId);
          if (wallet) {
            if (tx.type === "DEPOSIT") {
              await createNotification({
                userId: wallet.userId,
                title: "儲値審核通過",
                message: `您的儲値申請 NT$${Number(tx.amount).toLocaleString()} 已審核通過，目前錢包餘額為 NT$${Number(wallet.balance).toLocaleString()}。`,
                type: "wallet",
                link: "/dashboard/wallet",
              });
              try {
                const userRecord = await getUserById(wallet.userId);
                if (userRecord?.lineUserId) {
                  const lineMsg = `【小跑豬家具專線】儲值審核通過\n\n您的儲值申請 NT$${Number(tx.amount).toLocaleString()} 已審核通過。\n目前錢包餘額：NT$${Number(wallet.balance).toLocaleString()}\n\n請登入系統查看詳情。`;
                  await sendLinePush({
                    lineUserId: userRecord.lineUserId,
                    message: lineMsg,
                    event: "deposit_approved",
                    actionUrl: "/dashboard/wallet",
                  });
                }
              } catch (lineErr) {
                logger.error("LINE Push", "Deposit approval notification failed", lineErr);
              }
            } else {
              await createNotification({
                userId: wallet.userId,
                title: "提款申請已核准",
                message: `您的提款申請 NT$${Math.abs(Number(tx.amount)).toLocaleString()} 已核准處理。`,
                type: "wallet",
                link: "/dashboard/wallet",
              });
            }
          }
        }
        return { success: true };
      }),

    reject: adminProcedure
      .input(z.object({ id: z.number(), reason: z.string().optional() }))
      .mutation(async ({ ctx, input }) => {
        const tx = await getTransactionById(input.id);
        if (!tx) throw new TRPCError({ code: "NOT_FOUND", message: "交易記錄不存在" });
        if (tx.status !== "PENDING")
          throw new TRPCError({ code: "BAD_REQUEST", message: `交易狀態為 ${tx.status}，無法拒絕` });

        await updateTransaction(input.id, { status: "REJECTED", note: input.reason });
        await createActivityLog({
          action: "REJECT_TRANSACTION",
          targetId: String(input.id),
          details: input.reason,
          userId: ctx.user.id,
          userEmail: ctx.user.email ?? "",
        });

        if (tx.type === "DEPOSIT" || tx.type === "WITHDRAWAL") {
          const wallet = await getWalletById(tx.walletId);
          if (wallet) {
            if (tx.type === "DEPOSIT") {
              const reasonText = input.reason ? `原因：${input.reason}` : "請聯絡客服了解詳情。";
              await createNotification({
                userId: wallet.userId,
                title: "儲値審核未通過",
                message: `您的儲値申請 NT$${Number(tx.amount).toLocaleString()} 審核未通過。${reasonText}`,
                type: "wallet",
                link: "/dashboard/wallet",
              });
              try {
                const userRecord = await getUserById(wallet.userId);
                if (userRecord?.lineUserId) {
                  const lineMsg = `【小跑豬家具專線】儲值審核未通過\n\n您的儲值申請 NT$${Number(tx.amount).toLocaleString()} 審核未通過。\n${reasonText}\n\n請登入系統查看詳情。`;
                  await sendLinePush({
                    lineUserId: userRecord.lineUserId,
                    message: lineMsg,
                    event: "deposit_rejected",
                    actionUrl: "/dashboard/wallet",
                  });
                }
              } catch (lineErr) {
                logger.error("LINE Push", "Deposit rejection notification failed", lineErr);
              }
            } else {
              const reasonText = input.reason ? `原因：${input.reason}` : "";
              await createNotification({
                userId: wallet.userId,
                title: "提款申請未通過",
                message: `您的提款申請 NT$${Math.abs(Number(tx.amount)).toLocaleString()} 未通過審核。${reasonText}`,
                type: "wallet",
                link: "/dashboard/wallet",
              });
            }
          }
        }
        return { success: true };
      }),
  }),

  // ─── Invoices ───
  invoices: router({
    recordReview: adminProcedure.input(invoiceRecordReviewSchema).mutation(({ctx,input})=>recordInvoiceReview(ctx.user.id,input)),
    review: adminProcedure.input(z.object({invoiceId:z.number().int().positive()}).strict()).query(({ctx,input})=>readInvoiceReview(ctx.user.id,input.invoiceId)),
    list: adminProcedure
      .input(
        z.object({
          page: z.number().default(1),
          limit: z.number().default(20),
          status: z.string().optional(),
          search: z.string().optional(),
        })
      )
      .query(async ({ input }) => {const result=await listInvoices(input);return {...result,data:result.data.map(adminInvoice)};}),

    getById: adminProcedure
      .input(z.object({ id: z.number() }))
      .query(async ({ input }) => {const invoice=await getInvoiceById(input.id);if(!invoice)throw new TRPCError({code:"NOT_FOUND"});return adminInvoice(invoice);}),

    mallState: adminProcedure
      .input(z.object({ orderId: z.number().int().positive() }))
      .query(({ input }) => mallInvoiceFinanceState(input.orderId)),

    stats: adminProcedure.query(() => getInvoiceStats()),

    allowances: adminProcedure
      .input(z.object({ invoiceId: z.number() }))
      .query(({ input }) => listInvoiceAllowances(input.invoiceId)),

    testConnection: adminProcedure.mutation(async () => testAmegoConnection()),

    amegoServerTime: adminProcedure.query(async () => getAmegoServerTime()),

    amegoList: adminProcedure
      .input(z.object({
        dateSelect: z.union([z.literal(1), z.literal(2)]),
        dateStart: z.string().regex(/^\d{8}$/, "開始日期須為 YYYYMMDD"),
        dateEnd: z.string().regex(/^\d{8}$/, "結束日期須為 YYYYMMDD"),
        limit: z.number().int().min(20).max(500).default(20),
        page: z.number().int().min(1).max(10000).default(1),
      }))
      .query(({ input }) => listAmegoInvoices(input)),

    issue: adminProcedure
      .input(
        z.object({
          orderId: z.string().min(1),
          userId: z.number().optional(),
          shipmentId: z.number().optional(),
          buyerIdentifier: z.string().optional(),
          buyerName: z.string().optional(),
          buyerEmail: z.string().optional(),
          carrierType: z.string().optional(),
          carrierId: z.string().optional(),
          npoban: z.string().optional(),
          taxType: z.number().optional(),
          items: z.array(
            z.object({
              description: z.string().min(1).max(256),
              quantity: z.number().finite().positive().max(10_000),
              unitPrice: z.number().finite().positive().max(10_000_000),
              amount: z.number().finite().positive().max(100_000_000),
            })
          ).min(1).max(100),
          mainRemark: z.string().max(1000).optional(),
        })
      )
      .mutation(async ({ input, ctx }) => {
        if (isMallInvoiceKey(input.orderId))
          throw new TRPCError({ code: "BAD_REQUEST", message: "商城發票須從商城訂單受控入口開立／查詢，不接受手動金額" });
        const totalAmount = input.items.reduce((sum, item) => sum + item.amount, 0);
        const seaShipmentId = await resolveV398InvoiceShipment(input);
        if (seaShipmentId !== undefined) {
          const routingShipment = await getShipmentById(seaShipmentId);
          if (!routingShipment) throw new TRPCError({ code: "NOT_FOUND", message: "集運單不存在" });
          // STAFF is from the authenticated admin procedure, not client data.
          // The supplied userId is only an identity assertion, never new ownership.
          const sea = await issueV398SeaInvoice({
            relatedType: "shipment", relatedId: seaShipmentId, amount: totalAmount,
            orderId: input.orderId, buyerIdentifier: input.buyerIdentifier,
            buyerName: input.buyerName, buyerEmail: input.buyerEmail,
            carrierType: input.carrierType, carrierId: input.carrierId, npoban: input.npoban,
          }, { role: "STAFF", id: ctx.user.id, userId: input.userId ?? routingShipment.userId });
          if (sea.handled) {
            if (!sea.value.success) throw new TRPCError({ code: "CONFLICT", message: sea.value.message });
            return { success: true, invoiceId: sea.value.invoice.id, invoiceNumber: sea.value.invoice.invoiceNumber };
          }
        }
        const hasTaxId = !!input.buyerIdentifier && input.buyerIdentifier !== "0000000000";
        const taxAmount = hasTaxId ? totalAmount - Math.round(totalAmount / 1.05) : 0;
        const salesAmount = totalAmount - taxAmount;
        if (seaShipmentId !== undefined) {
          const routing=await getShipmentById(seaShipmentId);if(!routing)throw new TRPCError({code:'NOT_FOUND'});
          if(input.userId!==undefined&&input.userId!==routing.userId)throw new TRPCError({code:'CONFLICT',message:'INVOICE_OWNER_MISMATCH'});
          const {issueOriginalShipmentInvoice}=await import('../../services/originalShipmentInvoice');
          const saved=await issueOriginalShipmentInvoice({orderId:input.orderId,userId:routing.userId,shipmentId:seaShipmentId,buyerIdentifier:input.buyerIdentifier||'0000000000',buyerName:input.buyerName||'消費者',buyerEmail:input.buyerEmail||null,carrierType:input.carrierType||null,carrierId:input.carrierId||null,npoban:input.npoban||null,salesAmount:String(salesAmount),taxAmount:String(taxAmount),totalAmount:String(totalAmount),items:input.items},async()=>{
            const result=await issueInvoice({...input,carrierId1:input.carrierId,carrierId2:input.carrierId});const accepted=isAmegoSuccess(result);
            return {status:accepted?'issued':'error',invoiceNumber:accepted?(result?.invoice_number??null):null,invoiceDate:accepted?new Date():null,randomNumber:accepted?(result?.random_number??null):null,amegoResponse:result,errorMessage:accepted?null:(result?.msg||'ORIGINAL_INVOICE_RESULT_UNKNOWN')};
          });
          if(saved.status!=='issued')throw new TRPCError({code:'CONFLICT',message:'原發票結果未知；查原單，不重開'});
          return {success:true,invoiceId:saved.id,invoiceNumber:saved.invoiceNumber};
        }
        const result = await issueInvoice({
          orderId: input.orderId,
          buyerIdentifier: input.buyerIdentifier,
          buyerName: input.buyerName,
          buyerEmail: input.buyerEmail,
          carrierType: input.carrierType,
          carrierId1: input.carrierId,
          carrierId2: input.carrierId,
          npoban: input.npoban,
          taxType: input.taxType,
          items: input.items,
          mainRemark: input.mainRemark,
        });
        const isSuccess = isAmegoSuccess(result);
        const invoiceId = await createInvoice({
          orderId: input.orderId,
          userId: input.userId ?? ctx.user.id,
          shipmentId: input.shipmentId ?? null,
          invoiceNumber: isSuccess ? (result?.invoice_number ?? null) : null,
          invoiceDate: isSuccess ? new Date() : null,
          randomNumber: isSuccess ? (result?.random_number ?? null) : null,
          buyerIdentifier: input.buyerIdentifier || "0000000000",
          buyerName: input.buyerName || "消費者",
          buyerEmail: input.buyerEmail || null,
          carrierType: input.carrierType || null,
          carrierId: input.carrierId || null,
          npoban: input.npoban || null,
          salesAmount: String(salesAmount),
          taxAmount: String(taxAmount),
          totalAmount: String(totalAmount),
          items: input.items,
          status: isSuccess ? "issued" : "error",
          amegoResponse: result,
          errorMessage: isSuccess ? null : result?.msg || JSON.stringify(result),
        });
        await createActivityLog({
          action: "ISSUE_INVOICE",
          targetId: String(invoiceId),
          details: `orderId:${input.orderId} amount:${totalAmount}`,
          userId: ctx.user.id,
          userEmail: ctx.user.email ?? "",
        });
        if (!isSuccess)
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: `發票開立失敗：${result?.msg || "光茂 API 回應異常"}`,
          });
        return { success: true, invoiceId, invoiceNumber: result?.invoice_number };
      }),

    void: adminProcedure
      .input(z.object({ id: z.number(), reason: z.string().min(1).max(1000), orderId: z.number().int().positive().optional(), expectedRevision: z.number().int().positive().optional() }))
      .mutation(async ({ input, ctx }) => {
        const invoice = await getInvoiceById(input.id);
        if (!invoice) throw new TRPCError({ code: "NOT_FOUND", message: "發票不存在" });
        if (isMallInvoiceKey(invoice.orderId) || input.orderId !== undefined)
          return voidMallInvoice(ctx.user.id, { invoiceId: input.id, orderId: input.orderId, expectedRevision: input.expectedRevision, reason: input.reason });
        await assertLegacyInvoiceAdjustmentAllowed(invoice, { role: "STAFF", id: ctx.user.id, userId: invoice.userId ?? 0 });
        if (invoice.status === "voided")
          throw new TRPCError({ code: "BAD_REQUEST", message: "發票已經作廢" });
        if (!invoice.invoiceNumber)
          throw new TRPCError({ code: "BAD_REQUEST", message: "發票編號不存在，無法作廢" });
        const result = await voidInvoice([invoice.invoiceNumber]);
        if (result?.code !== 0) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: `作廢失敗：${result?.msg || "光茂 API 回應異常"}`,
          });
        }
        await updateInvoice(input.id, { status: "voided" as any, amegoResponse: result });
        await createActivityLog({
          action: "VOID_INVOICE",
          targetId: String(input.id),
          details: input.reason,
          userId: ctx.user.id,
          userEmail: ctx.user.email ?? "",
        });
        return { success: true };
      }),

    allowance: adminProcedure
      .input(
        z.object({
          invoiceId: z.number(),
          items: z.array(
            z.object({
              description: z.string().min(1).max(256),
              sourceLineIndex: z.number().int().nonnegative().optional(),
              quantity: z.number().finite().positive().max(10_000),
              unitPrice: z.number().finite().positive().max(10_000_000),
              amount: z.number().finite().positive().max(100_000_000),
            })
          ).min(1).max(100),
          reason: z.string().min(1).max(1000),
          orderId: z.number().int().positive().optional(),
          expectedRevision: z.number().int().positive().optional(),
        })
      )
      .mutation(async ({ input, ctx }) => {
        const invoice = await getInvoiceById(input.invoiceId);
        if (!invoice) throw new TRPCError({ code: "NOT_FOUND", message: "發票不存在" });
        if (isMallInvoiceKey(invoice.orderId) || input.orderId !== undefined)
          return allowanceMallInvoice(ctx.user.id, { invoiceId: input.invoiceId, orderId: input.orderId, expectedRevision: input.expectedRevision, items: input.items, reason: input.reason });
        await assertLegacyInvoiceAdjustmentAllowed(invoice, { role: "STAFF", id: ctx.user.id, userId: invoice.userId ?? 0 });
        if (invoice.status === "voided")
          throw new TRPCError({ code: "BAD_REQUEST", message: "已作廢發票無法開立折讓" });
        if (!invoice.invoiceNumber)
          throw new TRPCError({ code: "BAD_REQUEST", message: "發票編號不存在，無法開立折讓" });
        const invoiceDateNum = invoice.invoiceDate
          ? parseInt(invoice.invoiceDate.toISOString().slice(0, 10).replace(/-/g, ""))
          : parseInt(new Date().toISOString().slice(0, 10).replace(/-/g, ""));
        const result = await issueAllowance({
          invoiceNumber: invoice.invoiceNumber,
          invoiceDate: invoiceDateNum,
          buyerIdentifier: invoice.buyerIdentifier ?? undefined,
          buyerName: invoice.buyerName ?? undefined,
          items: input.items,
        });
        const isSuccess = isAmegoAllowanceSuccess(result);
        const totalAmount = input.items.reduce((sum, item) => sum + item.amount, 0);
        await createInvoiceAllowance({
          invoiceId: input.invoiceId,
          invoiceNumber: invoice.invoiceNumber,
          allowanceNumber: isSuccess ? (getAllowanceNumber(result) ?? null) : null,
          amount: String(totalAmount),
          reason: input.reason,
          status: isSuccess ? "issued" : "error",
          amegoResponse: result,
        });
        if (isSuccess) {
          await updateInvoice(input.invoiceId, { status: "allowance" as any });
        }
        await createActivityLog({
          action: "CREATE_ALLOWANCE",
          targetId: String(input.invoiceId),
          details: `amount:${totalAmount} reason:${input.reason}`,
          userId: ctx.user.id,
          userEmail: ctx.user.email ?? "",
        });
        if (!isSuccess)
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: `折讓開立失敗：${result?.msg || "光茂 API 回應異常"}`,
          });
        return { success: true, allowanceNumber: getAllowanceNumber(result) };
      }),

    retryMallSameKey: adminProcedure
      .input(z.object({ orderId: z.number().int().positive(), expectedRevision: z.number().int().positive(), expectedIntentRevision: z.number().int().positive(), reason: z.string().trim().min(1).max(1000) }).strict())
      .mutation(({ ctx, input }) => retryMallInvoiceSameKey(ctx.user.id, input)),
    markMallNotSent: adminProcedure
      .input(z.object({ orderId: z.number().int().positive(), expectedIntentRevision: z.number().int().positive(), reason: z.string().trim().min(1).max(1000) }).strict())
      .mutation(({ ctx, input }) => markMallInvoiceNotSent(ctx.user.id, input)),
    retry: adminProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input, ctx }) => {
        const invoice = await getInvoiceById(input.id);
        if (!invoice) throw new TRPCError({ code: "NOT_FOUND", message: "發票不存在" });
        if (isMallInvoiceKey(invoice.orderId)) {
          const result = await issueMallInvoice(ctx.user.id, { orderId: mallOrderIdFromKey(invoice.orderId) }, undefined, input.id);
          return { success: result.status === "ISSUED", invoiceNumber: result.invoiceNumber, status: result.status };
        }
        const seaShipmentId = await resolveV398InvoiceShipment({
          shipmentId: invoice.shipmentId ?? undefined, orderId: invoice.orderId,
        });
        if (seaShipmentId !== undefined) {
          const sea = await issueV398SeaInvoice({
            relatedType: "shipment", relatedId: seaShipmentId,
            amount: invoice.totalAmount, orderId: invoice.orderId, existingInvoiceId: invoice.id,
          }, { role: "STAFF", id: ctx.user.id, userId: invoice.userId ?? 0 });
          if (sea.handled) {
            if (!sea.value.success) throw new TRPCError({ code: "CONFLICT", message: sea.value.message });
            return { success: true, invoiceNumber: sea.value.invoice.invoiceNumber };
          }
        }
        if (invoice.status !== "error")
          throw new TRPCError({ code: "BAD_REQUEST", message: "只能重試狀態為 error 的發票" });
        const items = (invoice.items as any[]) || [
          {
            description: "理貨費",
            quantity: 1,
            unitPrice: Number(invoice.totalAmount),
            amount: Number(invoice.totalAmount),
          },
        ];
        const result = await issueInvoice({
          orderId: invoice.orderId,
          buyerIdentifier: invoice.buyerIdentifier ?? undefined,
          buyerName: invoice.buyerName ?? undefined,
          buyerEmail: invoice.buyerEmail ?? undefined,
          carrierType: invoice.carrierType ?? undefined,
          npoban: invoice.npoban ?? undefined,
          items,
        });
        const isSuccess = isAmegoSuccess(result);
        await updateInvoice(input.id, {
          invoiceNumber: isSuccess ? (result?.invoice_number ?? null) : null,
          invoiceDate: isSuccess ? new Date() : null,
          randomNumber: isSuccess ? (result?.random_number ?? null) : null,
          status: isSuccess ? "issued" : "error",
          amegoResponse: result,
          errorMessage: isSuccess ? null : result?.msg || JSON.stringify(result),
        });
        await createActivityLog({
          action: "RETRY_INVOICE",
          targetId: String(input.id),
          details: `success:${isSuccess}`,
          userId: ctx.user.id,
          userEmail: ctx.user.email ?? "",
        });
        if (!isSuccess)
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: `重試失敗：${result?.msg || "光茂 API 回應異常"}`,
          });
        return { success: true, invoiceNumber: result?.invoice_number };
      }),
  }),

  // ─── Payments ───
  payments: router({
    list: adminProcedure
      .input(
        z.object({
          page: z.number().default(1),
          limit: z.number().default(20),
          status: z.string().optional(),
          relatedType: z.string().optional(),
          search: z.string().optional(),
          startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
          endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        })
      )
      .query(({ input }) => listPayments(input)),

    getById: adminProcedure
      .input(z.object({ id: z.number() }))
      .query(({ input }) => getPaymentById(input.id)),

    updateStatus: adminProcedure
      .input(
        z.object({
          id: z.number(),
          status: z.enum(["pending", "paid", "failed", "refunded", "expired"]),
        })
      )
      .mutation(async ({ input, ctx }) => {
        // 取得付款記錄以便後續處理
        const payment = await getPaymentById(input.id);
        if (!payment) throw new TRPCError({ code: "NOT_FOUND", message: "找不到付款記錄" });

        const sea = await updateSeaFinancePayment(payment,
          { role: "STAFF", id: ctx.user.id, userId: payment.userId }, input.status);
        if (sea.handled) {
          if (input.status === "paid" && !sea.value.replayed)
            autoInvoiceSeaFinancePayment(sea.value.payment, "MANUAL").catch(err => logger.error("AutoInvoice", "海快財務核款開立失敗", err));
          return { success: true, ...(sea.value.replayed ? { skipped: true } : {}) };
        }

        // 冪等性檢查：已是 paid 且要改為 paid，跳過
        if (payment.status === "paid" && input.status === "paid") {
          return { success: true, skipped: true };
        }

        await updatePayment(input.id, { status: input.status as any, paymentDate: input.status === "paid" ? new Date() : undefined });
        await createActivityLog({
          action: "UPDATE_PAYMENT_STATUS",
          targetId: String(input.id),
          details: `status:${input.status}`,
          userId: ctx.user.id,
          userEmail: ctx.user.email ?? "",
        });

        // 當手動標記為「已付款」時，觸發後續業務邏輯
        if (input.status === "paid") {
          // 如果是集運單付款，更新集運單狀態並自動開立發票
          if (payment.relatedType === "shipment" && payment.relatedId && payment.userId) {
            const shipment = await getShipmentById(payment.relatedId);
            if (shipment && (shipment.status === "PENDING_PAYMENT" || shipment.status === "AWAITING_REVIEW" || shipment.status === "PENDING")) {
              await updateShipment(payment.relatedId, {
                status: "PENDING",
                paymentProof: `MANUAL:${ctx.user.email}`,
                paymentProofUploadedAt: new Date(),
              } as any);
              await createNotification({
                userId: payment.userId,
                title: "集運單付款確認",
                message: `集運單 ${shipment.shipmentNo} 已由管理員確認付款，等待出貨安排。`,
                type: "SHIPMENT",
              });
              // 自動開立集運單發票
              autoIssueShipmentInvoice({
                userId: payment.userId,
                shipmentId: shipment.id,
                shipmentNo: shipment.shipmentNo ?? "",
                amount: Math.abs(Number(payment.amount)),
                paymentMethod: "MANUAL",
                overrideTaxId: shipment.taxId ?? undefined,
                overrideInvoiceTitle: shipment.invoiceTitle ?? undefined,
              }).catch((err) => logger.error("AutoInvoice", "手動標記付款自動開立發票失敗", err));
              // LINE 推播通知客戶
              const userRecord = await getUserById(payment.userId);
              if (userRecord?.lineUserId) {
                const lineMsg = `您的集運單 ${shipment.shipmentNo} 已確認付款，等待出貨安排。`;
                sendLinePush({
                  lineUserId: userRecord.lineUserId,
                  message: lineMsg,
                  event: "status_pending",
                  userId: payment.userId,
                  actionUrl: "/dashboard/shipments",
                }).catch(() => {});
              }
            }
          }

          // 如果是錢包儲值，自動開立儲值發票
          if (payment.relatedType === "wallet_topup" && payment.userId) {
            autoIssueTopupInvoice({
              userId: payment.userId,
              amount: Math.abs(Number(payment.amount)),
              orderId: `TOPUP-MANUAL-${input.id}`,
            }).catch((err) => logger.error("AutoInvoice", "手動標記儲值發票失敗", err));
          }
        }

        return { success: true };
      }),
  }),

  // ─── Bank Transfers ───
  transfers: router({
    list: adminProcedure
      .input(
        z.object({
          page: z.number().default(1),
          limit: z.number().default(20),
          status: z.string().optional(),
          search: z.string().optional(),
        })
      )
      .query(({ input }) => listBankTransfers(input)),

    getById: adminProcedure
      .input(z.object({ id: z.number() }))
      .query(({ input }) => getBankTransferById(input.id)),

    approve: adminProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input, ctx }) => {
        const transfer = await getBankTransferById(input.id);
        if (!transfer) throw new TRPCError({ code: "NOT_FOUND" });
        if (transfer.paymentId) {
          const routingPayment = await getPaymentById(transfer.paymentId);
          if (routingPayment) {
            const sea = await updateSeaFinancePayment(routingPayment,
              { role: "STAFF", id: ctx.user.id, userId: transfer.userId }, "paid", transfer);
            if (sea.handled) {
              if (!sea.value.replayed)
                autoInvoiceSeaFinancePayment(sea.value.payment, "BANK_TRANSFER").catch(err => logger.error("AutoInvoice", "海快轉帳核款開立失敗", err));
              return { success: true, ...(sea.value.replayed ? { message: "該轉帳已經核准過" } : {}) };
            }
          }
        }
        if (transfer.status === "approved") {
          return { success: true, message: "該轉帳已經核准過" };
        }
        if (transfer.status === "rejected") {
          throw new TRPCError({ code: "BAD_REQUEST", message: "該轉帳已被拒絕，無法核准" });
        }
        await updateBankTransfer(input.id, { status: "approved" });
        if (transfer.paymentId) {
          await updatePayment(transfer.paymentId, { status: "paid" as any, paymentDate: new Date() });
          const payment = await getPaymentById(transfer.paymentId);
          if (payment?.relatedType === "wallet_topup" && payment.userId) {
            const wallet = await getOrCreateWallet(payment.userId);
            await atomicAddBalance(wallet.id, String(payment.amount));
            autoIssueTopupInvoice({
              userId: payment.userId,
              amount: Math.abs(Number(payment.amount)),
              orderId: `TOPUP-TRANSFER-${input.id}`,
            }).catch((err) =>
              logger.error("AutoInvoice", "TOPUP TRANSFER 自動開立失敗", err)
            );
          } else if (
            payment?.relatedType === "shipment" &&
            payment.userId &&
            payment.relatedId
          ) {
            const shipment = await getShipmentById(payment.relatedId);
            if (shipment) {
              autoIssueShipmentInvoice({
                userId: payment.userId,
                shipmentId: shipment.id,
                shipmentNo: shipment.shipmentNo ?? "",
                amount: Math.abs(Number(payment.amount)),
                paymentMethod: "BANK_TRANSFER",
                overrideTaxId: shipment.taxId ?? undefined,
                overrideInvoiceTitle: shipment.invoiceTitle ?? undefined,
              }).catch((err) =>
                logger.error("AutoInvoice", "SHIPMENT TRANSFER 自動開立失敗", err)
              );
            }
          }
        }
        await createActivityLog({
          action: "APPROVE_TRANSFER",
          targetId: String(input.id),
          details: `amount:${transfer.amount}`,
          userId: ctx.user.id,
          userEmail: ctx.user.email ?? "",
        });
        return { success: true };
      }),

    reject: adminProcedure
      .input(z.object({ id: z.number(), reason: z.string() }))
      .mutation(async ({ input, ctx }) => {
        const routingTransfer = await getBankTransferById(input.id);
        if (routingTransfer?.paymentId) {
          const routingPayment = await getPaymentById(routingTransfer.paymentId);
          if (routingPayment) await withSeaExpressFinancialTransaction(
            { relatedType: routingPayment.relatedType, relatedId: routingPayment.relatedId },
            { role: "STAFF", id: ctx.user.id, userId: routingTransfer.userId },
            async () => { throw new TRPCError({ code: "PRECONDITION_FAILED", message: "SEA_FINANCE_CONTROLLED_TRANSFER_REQUIRED" }); },
          );
        }
        await updateBankTransfer(input.id, { status: "rejected" as any, rejectReason: input.reason });
        await createActivityLog({
          action: "REJECT_TRANSFER",
          targetId: String(input.id),
          details: input.reason,
          userId: ctx.user.id,
          userEmail: ctx.user.email ?? "",
        });
        return { success: true };
      }),
  }),

  // ─── Referrals ───
  referrals: router({
    list: adminProcedure
      .input(
        z.object({
          page: z.number().int().min(1).default(1),
          limit: z.number().int().min(1).max(100).default(20),
          status: z.string().optional(),
        })
      )
      .query(async ({ input }) => {
        const result = await listAllReferralRewards({
          page: input.page,
          limit: input.limit,
          status: input.status,
        });
        const referredUsers = await getUsersByIds(result.data.map((r: any) => r.referredId));
        const referredById = new Map(referredUsers.map((user) => [user.id, user]));
        const enriched = result.data.map((r: any) => {
          const referred = referredById.get(r.referredId);
          return {
            ...r,
            referredName: referred?.name || "用戶",
            referredMemberNo: referred?.memberNo || "",
          };
        });
        return { data: enriched, total: result.total };
      }),

    updateStatus: adminProcedure
      .input(
        z.object({
          id: z.number(),
          status: z.enum(["pending", "credited", "expired"]),
        })
      )
      .mutation(async ({ input, ctx }) => {
        await updateReferralReward(input.id, { status: input.status as any });
        await createActivityLog({
          action: "UPDATE_REFERRAL_STATUS",
          targetId: String(input.id),
          details: `status:${input.status}`,
          userId: ctx.user.id,
          userEmail: ctx.user.email ?? "",
        });
        return { success: true };
      }),

    network: adminProcedure
      .input(
        z.object({
          page: z.number().int().min(1).default(1),
          limit: z.number().int().min(1).max(100).default(20),
          search: z.string().optional(),
        })
      )
      .query(({ input }) => getReferralNetwork(input)),

    getReferrer: adminProcedure
      .input(z.object({ userId: z.number() }))
      .query(({ input }) => getUserReferrerInfo(input.userId)),

    getReferredUsers: adminProcedure
      .input(z.object({ referrerId: z.number() }))
      .query(({ input }) => getReferredByUser(input.referrerId)),
  }),
});

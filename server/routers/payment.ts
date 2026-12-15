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
import { createPaymentOrder, verifyCallback } from "../services/ecpay";
import { refundOriginalPayment } from "../services/paymentRefund";
import { createNewebpayFormHtml } from "../services/newebpay";
import { createSinopacOrder, querySinopacPayment, getSinopacConfig } from "../services/sinopac";
import { storagePut } from "../storage";
import crypto from "crypto";
import { assertLegacySeaReceiptUploadAllowed } from "../services/seaExpressPaymentLegacyGuards";
import { getClientPaymentFeatureFlags } from "../services/clientFeatureFlags";
import { and, eq } from "drizzle-orm";
import { payments, shipmentStatusEvents } from "../../drizzle/schema";
import { reserveOriginalCashTransfer } from "../services/cashTransferIntegration";
import { assertLegacyCashReceiptUploadAllowed } from "../services/cashFundingIntegration";
import {
  approveSeaExpressPayment, assertSeaFinancialAmount, finishSeaExpressPaymentIntent,
  readSeaExpressPaymentReference, reserveSeaExpressPayment, withSeaExpressFinancialTransaction,
  type ReserveSeaPaymentInput, type SeaFinancialActor, type SeaFinancialContext,
  type SeaPaymentGateway, type SeaPaymentProviderResult, type SeaPaymentReference,
  type SeaPaymentReservation,
} from "../services/seaExpressFinancialGuard";

const ecpayMethods = {
  credit_card: "Credit", atm: "ATM", cvs_code: "CVS", barcode: "BARCODE",
} as const;

function seaPaymentReference(r: SeaPaymentReservation, gateway: SeaPaymentGateway): SeaPaymentReference {
  return { ...r.identity, paymentId: r.payment.id, merchantTradeNo: r.payment.merchantTradeNo, gateway };
}

function seaSinopacExpiry(value: string | undefined): Date | undefined {
  if (value === undefined) return undefined;
  if (!/^\d{8}$/.test(value)) throw new TRPCError({ code: "BAD_REQUEST", message: "SEA_PROVIDER_EXPIRY_INVALID" });
  const year = Number(value.slice(0, 4)), month = Number(value.slice(4, 6)), day = Number(value.slice(6, 8));
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "SEA_PROVIDER_EXPIRY_INVALID" });
  }
  return date;
}

/** Recheck every identity under the shared shipment mutex before a local write/query.
 * An earlier lookup only routes the request; it is never mutation authorization. */
function seaReferenceRow(c: SeaFinancialContext, ref: SeaPaymentReference) {
  const i = c.identity, p = c.payments[0];
  if (i.shipmentId !== ref.shipmentId || i.userId !== ref.userId ||
      i.confirmedRevision !== ref.confirmedRevision || i.snapshotHash !== ref.snapshotHash ||
      i.amount !== ref.amount || i.paymentIdentityVersion !== ref.paymentIdentityVersion || i.surchargeReceiptHash !== ref.surchargeReceiptHash || c.payments.length !== 1 || !p ||
      p.id !== ref.paymentId || p.merchantTradeNo !== ref.merchantTradeNo ||
      p.paymentGateway !== ref.gateway || p.userId !== ref.userId ||
      p.relatedType !== "shipment" || p.relatedId !== ref.shipmentId) {
    throw new TRPCError({ code: "CONFLICT", message: "SEA_PAYMENT_REFERENCE_MISMATCH" });
  }
  assertSeaFinancialAmount(p.amount, i.amount);
  return p;
}

/** Existing gateway adapters round to whole TWD. Reject unsupported canonical cents
 * without rounding/repricing. The later reservation ALSO rechecks under the mutex. */
async function reserveSeaGatewayPayment(input: ReserveSeaPaymentInput, actor: SeaFinancialActor) {
  if((input as any).seaFunding && !input.canonicalSurcharge)throw new TRPCError({code:"BAD_REQUEST",message:"SEA_FUNDING_ORIGINAL_OPERATION_REQUIRED"});
  if (input.relatedType === "shipment" && input.relatedId == null) return { handled: false } as const;
  const checked = await withSeaExpressFinancialTransaction(input, actor, async c => {
    const p=c.payments[0];
    const events=p ? await c.tx.select().from(shipmentStatusEvents).where(and(eq(shipmentStatusEvents.shipmentId,c.shipment.id),eq(shipmentStatusEvents.dedupeKey,`sea_fin_payment_${p.id}`))).for("update") : [];
    // Frozen historical intent is never repriced. New checkout explicitly opts into
    // the server-configured v2 receipt; a pre-existing UNKNOWN remains query-only.
    const canonical = !!c.surchargeReceipt || events.length===0;
    if(!canonical && !Number.isSafeInteger(Number(c.identity.amount))) throw new TRPCError({code:"BAD_REQUEST",message:"SEA_GATEWAY_WHOLE_TWD_REQUIRED"});
    return {canonical,originalKey:p?.merchantTradeNo,existingPaymentId:p?.id};
  });
  if (!checked.handled) return { handled: false } as const;
  return reserveSeaExpressPayment({...input,
    merchantTradeNo:checked.value.originalKey ?? input.merchantTradeNo,
    existingPaymentId:checked.value.existingPaymentId,
    ...(checked.value.canonical ? {canonicalSurcharge:{operationKey:input.canonicalSurcharge?.operationKey ?? input.merchantTradeNo,...input.canonicalSurcharge}} : {}),
  }, actor);
}

/** Intent is committed BEFORE provider IO. No remote call runs in a DB transaction.
 * Any ambiguous response/local completion failure stays UNKNOWN (or DISPATCHING if
 * that guarded persistence also fails); a repeated create cannot dispatch again. */
async function dispatchSeaPayment<T>(
  r: SeaPaymentReservation, actor: SeaFinancialActor, gateway: SeaPaymentGateway,
  origin: string | undefined,
  dispatch: (amount: number, key: string) => Promise<{ response: T; fields?: Extract<SeaPaymentProviderResult, { outcome: "ready" }>["fields"] }>,
): Promise<T> {
  if (!r.mayDispatch) throw new TRPCError({ code: "CONFLICT", message: "SEA_PAYMENT_ALREADY_RESERVED" });
  const ref = seaPaymentReference(r, gateway);
  const checked = await withSeaExpressFinancialTransaction({ relatedType: "shipment", relatedId: ref.shipmentId }, actor, async c => {
    const p = seaReferenceRow(c, ref);
    const events = await c.tx.select().from(shipmentStatusEvents).where(and(
      eq(shipmentStatusEvents.shipmentId, ref.shipmentId),
      eq(shipmentStatusEvents.dedupeKey, `sea_fin_payment_${ref.paymentId}`),
    )).for("update");
    const metadata: unknown = events[0]?.metadata;
    const intent = metadata !== null && typeof metadata === "object" && !Array.isArray(metadata)
      ? metadata as Record<string, unknown> : {};
    if (events.length !== 1 || events[0].action !== "SEA_FINANCIAL_INTENT" || events[0].userId !== ref.userId ||
        intent.version !== 398 || intent.kind !== "payment" || intent.state !== "DISPATCHING" ||
        intent.recordId !== ref.paymentId || intent.key !== ref.merchantTradeNo || intent.gateway !== gateway ||
        intent.shipmentId !== ref.shipmentId || intent.userId !== ref.userId || intent.amount !== ref.amount ||
        intent.confirmedRevision !== ref.confirmedRevision || intent.snapshotHash !== ref.snapshotHash || intent.paymentIdentityVersion !== ref.paymentIdentityVersion || intent.surchargeReceiptHash !== ref.surchargeReceiptHash) {
      throw new TRPCError({ code: "CONFLICT", message: "SEA_SAFE_PROVIDER_INTENT_REQUIRED" });
    }
    const dispatchAmount=c.cashFunding.kind!=="NONE"&&c.cashFunding.version===2?Number(c.cashFunding.transferCents)/100:Number(ref.amount);
    if (p.status !== "pending" || p.paymentDate || p.refundAmount || !Number.isSafeInteger(dispatchAmount)) {
      throw new TRPCError({ code: "CONFLICT", message: "SEA_PAYMENT_DISPATCH_STATE_CONFLICT" });
    }
    if (origin !== undefined) {
      const rows = await c.tx.update(payments).set({ frontendOrigin: origin }).where(eq(payments.id, p.id)).returning();
      if (rows.length !== 1) throw new TRPCError({ code: "CONFLICT", message: "SEA_PAYMENT_WRITE_FAILED" });
    }
    return dispatchAmount;
  });
  if (!checked.handled) throw new TRPCError({ code: "CONFLICT", message: "SEA_PAYMENT_REFERENCE_STALE" });
  try {
    const result = await dispatch(checked.value, ref.merchantTradeNo);
    const finished = await finishSeaExpressPaymentIntent(ref, actor, { outcome: "ready", fields: result.fields });
    if (!finished.handled) throw new TRPCError({ code: "CONFLICT", message: "SEA_PAYMENT_REFERENCE_STALE" });
    return result.response;
  } catch {
    try {
      await finishSeaExpressPaymentIntent(ref, actor, { outcome: "unknown" });
    } catch {
      // A failed/stale guard leaves the durable DISPATCHING intent closed to retry.
    }
    // Never expose provider errors, payment tokens or credentials to logs/client.
    throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "SEA_PAYMENT_RECONCILIATION_REQUIRED" });
  }
}

function generateTradeNo() {
  const now = new Date();
  const ts = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}${String(now.getHours()).padStart(2, "0")}${String(now.getMinutes()).padStart(2, "0")}${String(now.getSeconds()).padStart(2, "0")}`;
  return `PG${ts}${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
}

/** 取得 feature_config 並回傳 ecpayEnabled 狀態（預設 true） */
async function isEcpayEnabled(): Promise<boolean> {
  return (await getClientPaymentFeatureFlags()).ecpayEnabled;
}

/** 取得 feature_config 並回傳 sinopacEnabled 狀態（預設 false） */
async function isSinopacEnabled(): Promise<boolean> {
  return (await getClientPaymentFeatureFlags()).sinopacEnabled;
}

/** 取得 feature_config 並回傳 newebpayEnabled 狀態（預設 false） */
async function isNewebpayEnabled(): Promise<boolean> {
  return (await getClientPaymentFeatureFlags()).newebpayEnabled;
}

export const paymentRouter = router({
  // ─── 建立綠界付款訂單 ───
  createEcpayOrder: protectedProcedure
    .input(z.object({
      relatedType: z.enum(["shipment", "wallet_topup", "furniture"]),
      relatedId: z.number().optional(),
      protectionSelectionId: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/).optional(),
      amount: z.number().min(1),
      paymentMethod: z.enum(["credit_card", "atm", "cvs_code", "barcode"]),
      seaFunding: z.object({coins:z.number().int().positive().optional(),inventoryId:z.string().uuid().optional(),cashCents:z.string().regex(/^(0|[1-9]\d{0,11})$/).optional()}).strict().optional(),
      seaOperationKey: z.string().regex(/^[A-Za-z0-9_-]{8,128}$/).optional(),
      seaExpectedRevision: z.number().int().positive().optional(),
      itemName: z.string(),
      returnUrl: z.string(),
      clientBackUrl: z.string().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      // 檢查綠界支付開關
      if (!(await isEcpayEnabled())) {
        throw new TRPCError({ code: "FORBIDDEN", message: "綠界支付功能目前已關閉，請改用其他付款方式" });
      }

      if(input.protectionSelectionId){const {withTransaction}=await import("../db");const {lockShipmentRow}=await import("../services/shipmentCompletion");const {assertOriginalProtectionCheckout}=await import("../services/transportProtectionOriginalBridge");if(input.relatedType!=="shipment"||input.relatedId==null)throw new TRPCError({code:"BAD_REQUEST"});await withTransaction(async tx=>{const row=await lockShipmentRow(tx,input.relatedId!);if(row.userId!==ctx.user.id)throw new TRPCError({code:"FORBIDDEN"});await assertOriginalProtectionCheckout(tx,row,input.protectionSelectionId!);});}
      const merchantTradeNo = generateTradeNo();

      const actor: SeaFinancialActor = { role: "MEMBER", id: ctx.user.id };
      const reserved = await reserveSeaGatewayPayment({ ...input, merchantTradeNo, canonicalSurcharge: input.seaOperationKey ? {operationKey:input.seaOperationKey,expectedRevision:input.seaExpectedRevision,funding:input.seaFunding} : undefined, gateway: "ecpay" }, actor);
      if (reserved.handled) {
        const r = reserved.value;
        const order = await dispatchSeaPayment(r, actor, "ecpay", undefined, async (amount, key) => ({
          response: await createPaymentOrder({
            merchantTradeNo: key, totalAmount: amount, tradeDesc: "小跑豬物流 - shipment",
            itemName: "海快理貨費", returnUrl: input.returnUrl, clientBackUrl: input.clientBackUrl,
            choosePayment: ecpayMethods[input.paymentMethod],
            expireDate: input.paymentMethod === "atm" ? 3 : undefined,
          }),
        }));
        return { paymentId: r.payment.id, merchantTradeNo: r.payment.merchantTradeNo, ...order };
      }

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
    .input(z.object({ paymentId: z.number().int().positive(), amount: z.number().finite().positive(), operationKey: z.string().regex(/^[A-Za-z0-9_-]{16,128}$/).optional() }))
    .mutation(({ ctx, input }) => refundOriginalPayment(input, ctx.user.id)),

  // ─── 建立藍新金流付款訂單 ───
  createNewebpayOrder: protectedProcedure
    .input(z.object({
      relatedType: z.enum(["shipment", "wallet_topup", "furniture"]),
      relatedId: z.number().optional(),
      protectionSelectionId: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/).optional(),
      amount: z.number().min(1),
      paymentType: z.enum(["CREDIT", "VACC", "CVS"]),
      seaFunding: z.object({coins:z.number().int().positive().optional(),inventoryId:z.string().uuid().optional(),cashCents:z.string().regex(/^(0|[1-9]\d{0,11})$/).optional()}).strict().optional(),
      seaOperationKey: z.string().regex(/^[A-Za-z0-9_-]{8,128}$/).optional(),
      seaExpectedRevision: z.number().int().positive().optional(),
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
      const actor: SeaFinancialActor = { role: "MEMBER", id: ctx.user.id };
      const reserved = await reserveSeaGatewayPayment({
        ...input, merchantTradeNo: merchantOrderNo, canonicalSurcharge: input.seaOperationKey ? {operationKey:input.seaOperationKey,expectedRevision:input.seaExpectedRevision,funding:input.seaFunding} : undefined, gateway: "newebpay", paymentMethod: methodMap[input.paymentType],
      }, actor);
      if (reserved.handled) {
        const r = reserved.value;
        const result = await dispatchSeaPayment(r, actor, "newebpay", origin, async (amount, key) => ({
          response: await createNewebpayFormHtml({
            merchantOrderNo: key, amt: amount, itemDesc: "海快理貨費", email: ctx.user.email || "",
            paymentType: input.paymentType, returnUrl: `${origin}/api/newebpay/return`,
            notifyUrl: `${origin}/api/newebpay/notify`, clientBackUrl: `${origin}/dashboard/wallet`,
          }),
        }));
        return { paymentId: r.payment.id, ...result };
      }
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
      protectionSelectionId: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/).optional(),
      seaOperationKey: z.string().regex(/^[A-Za-z0-9_-]{8,128}$/).optional(),
      seaExpectedRevision: z.number().int().positive().optional(),
      seaFunding: z.object({coins:z.number().int().positive().optional(),inventoryId:z.string().uuid().optional(),cashCents:z.string().regex(/^(0|[1-9]\d{0,11})$/).optional()}).strict().optional(),
      amount: z.number().min(0),
      bankName: z.string().optional(),
      accountLast5: z.string().optional(),
      transferDate: z.string().optional(),
      note: z.string().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      if(input.protectionSelectionId){const {withTransaction}=await import("../db");const {lockShipmentRow}=await import("../services/shipmentCompletion");const {assertOriginalProtectionCheckout}=await import("../services/transportProtectionOriginalBridge");if(input.relatedType!=="shipment"||input.relatedId==null)throw new TRPCError({code:"BAD_REQUEST"});await withTransaction(async tx=>{const row=await lockShipmentRow(tx,input.relatedId!);if(row.userId!==ctx.user.id)throw new TRPCError({code:"FORBIDDEN"});await assertOriginalProtectionCheckout(tx,row,input.protectionSelectionId!);});}
      if(input.relatedType==="wallet_topup")throw new TRPCError({code:"FORBIDDEN",message:"現金錢包請由客服核對原集運单的溢繳結轉"});
      if(input.seaFunding && !input.seaOperationKey)throw new TRPCError({code:"BAD_REQUEST",message:"SEA_FUNDING_ORIGINAL_OPERATION_REQUIRED"});
      const originalCash=input.seaFunding ? {handled:false} as const : await reserveOriginalCashTransfer(input,ctx.user.id);
      if(originalCash.handled)return originalCash.value;
      const merchantTradeNo = generateTradeNo();

      const reserved = input.relatedType === "shipment" && input.relatedId == null
        ? { handled: false } as const : await (input.seaFunding?reserveSeaGatewayPayment:reserveSeaExpressPayment)({
        ...input, merchantTradeNo, paymentMethod: "transfer", gateway: "transfer", canonicalSurcharge:input.seaOperationKey ? {operationKey:input.seaOperationKey,expectedRevision:input.seaExpectedRevision,funding:input.seaFunding}:undefined,
        transfer: {
          bankName: input.bankName, accountLast5: input.accountLast5,
          transferDate: input.transferDate ? new Date(input.transferDate) : undefined, note: input.note,
        },
      }, { role: "MEMBER", id: ctx.user.id });
      if (reserved.handled) {
        const r = reserved.value;
        if (!r.transfer && r.state!=="PAID") throw new TRPCError({ code: "CONFLICT", message: "SEA_TRANSFER_RESERVATION_REQUIRED" });
        return { paymentId: r.payment.id, transferId: r.transfer?.id??null, merchantTradeNo: r.payment.merchantTradeNo };
      }

      if(input.amount<1)throw new TRPCError({code:"BAD_REQUEST",message:"付款金額須大於零"});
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

      // Resolve payment -> shipment for routing only; V398 rechecks both locked rows
      // and refuses this old upload entry before storage. Use shipments.submitProof.
      const payment = transfer.paymentId == null ? null : await getPaymentById(transfer.paymentId);
      if (payment) {
        await assertLegacyCashReceiptUploadAllowed(payment,transfer,ctx.user.id);
        await assertLegacySeaReceiptUploadAllowed(payment, transfer, { role: "MEMBER", id: ctx.user.id });
      }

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
      protectionSelectionId: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/).optional(),
      amount: z.number().min(1),
      payType: z.enum(["C", "A"]),  // C=信用卡, A=虛擬帳號
      seaFunding: z.object({coins:z.number().int().positive().optional(),inventoryId:z.string().uuid().optional(),cashCents:z.string().regex(/^(0|[1-9]\d{0,11})$/).optional()}).strict().optional(),
      seaOperationKey: z.string().regex(/^[A-Za-z0-9_-]{8,128}$/).optional(),
      seaExpectedRevision: z.number().int().positive().optional(),
      itemDesc: z.string(),
      origin: z.string(),
    }))
    .mutation(async ({ ctx, input }) => {
      if (!(await isSinopacEnabled())) {
        throw new TRPCError({ code: "FORBIDDEN", message: "豐收款功能目前已關閉，請改用其他付款方式" });
      }

      if(input.protectionSelectionId){const {withTransaction}=await import("../db");const {lockShipmentRow}=await import("../services/shipmentCompletion");const {assertOriginalProtectionCheckout}=await import("../services/transportProtectionOriginalBridge");if(input.relatedType!=="shipment"||input.relatedId==null)throw new TRPCError({code:"BAD_REQUEST"});await withTransaction(async tx=>{const row=await lockShipmentRow(tx,input.relatedId!);if(row.userId!==ctx.user.id)throw new TRPCError({code:"FORBIDDEN"});await assertOriginalProtectionCheckout(tx,row,input.protectionSelectionId!);});}
      const merchantTradeNo = generateTradeNo();
      const origin = input.origin.replace(/\/$/,  "");

      // 付款方式對應
      const methodMap: Record<string, "sinopac_credit" | "sinopac_vacc"> = {
        C: "sinopac_credit",
        A: "sinopac_vacc",
      };

      const actor: SeaFinancialActor = { role: "MEMBER", id: ctx.user.id };
      const reserved = await reserveSeaGatewayPayment({
        ...input, merchantTradeNo, canonicalSurcharge: input.seaOperationKey ? {operationKey:input.seaOperationKey,expectedRevision:input.seaExpectedRevision,funding:input.seaFunding} : undefined, gateway: "sinopac", paymentMethod: methodMap[input.payType],
      }, actor);
      if (reserved.handled) {
        const r = reserved.value;
        const result = await dispatchSeaPayment<Awaited<ReturnType<typeof createSinopacOrder>>>(r, actor, "sinopac", origin, async (amount, key) => {
          const response = await createSinopacOrder({
            orderNo: key, amount, prdtName: "海快理貨費", payType: input.payType,
            returnUrl: `${origin}/api/sinopac/return`, backendUrl: `${origin}/api/sinopac/notify`, param1: key,
          });
          if (response.orderNo !== key || !response.payToken ||
              input.payType === "C" && !response.payUrl || input.payType === "A" && !response.virtualAccount) {
            throw new TRPCError({ code: "CONFLICT", message: "SEA_PROVIDER_ORDER_IDENTITY_MISMATCH" });
          }
          return { response, fields: { sinopacPayToken: response.payToken, vAccount: response.virtualAccount, expireDate: seaSinopacExpiry(response.expireDate) } };
        });
        return {
          paymentId: r.payment.id, merchantTradeNo: r.payment.merchantTradeNo,
          payUrl: result.payUrl, payToken: result.payToken, virtualAccount: result.virtualAccount, expireDate: result.expireDate,
        };
      }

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
    .mutation(async ({ ctx, input }) => {
      const payment = await getPaymentByMerchantTradeNo(input.merchantTradeNo);
      if (!payment) {
        return { success: false, alreadyPaid: false, message: "找不到付款記錄" };
      }

      // Unlocked payment lookup routes ONLY. For V398, anonymous users cannot query
      // or approve a member's payment; unmarked historical public behavior stays below.
      const actor: SeaFinancialActor = { role: "MEMBER", id: ctx.user?.id ?? 0 };
      const target = { relatedType: payment.relatedType, relatedId: payment.relatedId };
      const routed = target.relatedType === "shipment" && target.relatedId == null
        ? { handled: false } as const : await withSeaExpressFinancialTransaction(target, actor, async c => {
        const p = c.payments[0];
        if (c.payments.length !== 1 || !p || p.id !== payment.id || p.merchantTradeNo !== input.merchantTradeNo ||
            p.paymentGateway !== "sinopac" || !["sinopac_credit", "sinopac_vacc"].includes(p.paymentMethod)) {
          throw new TRPCError({ code: "CONFLICT", message: "SEA_PAYMENT_REFERENCE_MISMATCH" });
        }
      });
      if (routed.handled) {
        const reference = await readSeaExpressPaymentReference(target, actor, {
          paymentId: payment.id, merchantTradeNo: input.merchantTradeNo, gateway: "sinopac",
        });
        if (!reference.handled) throw new TRPCError({ code: "CONFLICT", message: "SEA_PAYMENT_REFERENCE_STALE" });
        const ref = reference.value;
        const lookup = await withSeaExpressFinancialTransaction(target, actor, async c => {
          const p = seaReferenceRow(c, ref);
          if (!["pending", "paid"].includes(p.status) || p.refundAmount ||
              p.status === "paid" && !p.paymentDate) {
            throw new TRPCError({ code: "CONFLICT", message: "SEA_PAYMENT_QUERY_STATE_CONFLICT" });
          }
          return { token: p.sinopacPayToken, method: p.paymentMethod, alreadyPaid: p.status === "paid" };
        });
        if (!lookup.handled) throw new TRPCError({ code: "CONFLICT", message: "SEA_PAYMENT_REFERENCE_STALE" });
        const { token, method, alreadyPaid } = lookup.value;
        if (!token) return { success: false, alreadyPaid: false, message: "付款結果需人工核對" };
        let status: Awaited<ReturnType<typeof querySinopacPayment>>;
        try {
          status = await querySinopacPayment(token);
        } catch {
          return { success: false, alreadyPaid: false, message: "付款結果確認中，請稍後重新整理" };
        }
        if (status.orderNo !== ref.merchantTradeNo || status.payType !== (method === "sinopac_credit" ? "C" : "A") ||
            !Number.isSafeInteger(status.amount) || status.amount < 0) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "SEA_PROVIDER_PAYMENT_IDENTITY_MISMATCH" });
        }
        // OrderPayQuery Amount is integer cents; never heuristically accept either
        // cents or dollars and never trust a client amount/payFlag as paid evidence.
        const cents = BigInt(status.amount);
        const hundred = BigInt(100);
        const amount = `${cents / hundred}.${String(cents % hundred).padStart(2, "0")}`;
        const due=await withSeaExpressFinancialTransaction(target,actor,async c=>c.cashFunding.kind!=="NONE"&&c.cashFunding.version===2?Number(c.cashFunding.transferCents)/100:ref.amount);
        if(!due.handled)throw new TRPCError({code:"CONFLICT"});assertSeaFinancialAmount(amount,due.value.toString());
        if (status.payFlag !== "Y") {
          if (alreadyPaid) throw new TRPCError({ code: "CONFLICT", message: "SEA_PAID_PROVIDER_EVIDENCE_MISMATCH" });
          return { success: false, alreadyPaid: false, message: "付款尚未完成" };
        }
        const approved = await approveSeaExpressPayment(ref, { role: "VERIFIED_PROVIDER", userId: ref.userId }, {
          kind: "verified_provider", providerTradeNo: token, amount,
        });
        if (!approved.handled) throw new TRPCError({ code: "CONFLICT", message: "SEA_PAYMENT_REFERENCE_STALE" });
        return {
          success: true, alreadyPaid: approved.value.replayed,
          message: approved.value.replayed ? "付款已確認" : "付款狀態已更新（備援機制）",
        };
      }
      if (payment.paymentGateway !== "sinopac") {
        return { success: false, alreadyPaid: false, message: "非豐收款付款記錄" };
      }

      const alreadyPaid = payment.status === "paid";

      // 若有 PayToken，主動查詢付款狀態
      if (!alreadyPaid && payment.sinopacPayToken) {
        try {
          const payStatus = await querySinopacPayment(payment.sinopacPayToken);
          if(payment.sinopacPayToken&&payStatus.orderNo!==payment.merchantTradeNo)throw new Error("ORIGINAL_QUERY_IDENTITY_MISMATCH");
          if (payStatus.payFlag === "Y") {
            await updatePayment(payment.id, {
              status: "paid",
              paymentDate: new Date(),
              paymentGateway: "sinopac",
              sinopacResponse: payStatus,
            },{gateway:"sinopac",merchantTradeNo:payment.merchantTradeNo,providerTradeNo:payment.sinopacPayToken,amount:payStatus.amount});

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
                  link: `/dashboard/shipments?shipmentId=${shipment.id}`,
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

  // ─── 前端查詢藍新金流付款狀態（付款跳轉遺失 session 的相容端點）───
  // 此端點可公開讀取已知高熵訂單號的目前狀態，但絕不可依客戶端輸入直接標記付款成功。
  // 真正的付款狀態更新只允許由簽章與金額均驗證通過的藍新 NotifyURL／ReturnURL 回呼執行。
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
      return {
        success: alreadyPaid,
        alreadyPaid,
        message: alreadyPaid ? "付款已確認" : "付款結果確認中，請稍後重新整理",
      };
    }),
});

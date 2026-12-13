import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { router, protectedProcedure } from "../_core/trpc";
import {
  createInvoice, getInvoiceById, updateInvoice, listInvoices,
  createInvoiceAllowance, listInvoiceAllowances,
} from "../db";
import {
  issueInvoice, voidInvoice, queryInvoice, getInvoiceStatus,
  issueAllowance, voidAllowance, queryBarcode,
} from "../services/amego";
import { issueV398SeaInvoice, resolveV398InvoiceShipment, assertLegacyInvoiceAdjustmentAllowed } from "../services/v398Invoice";

import { publicInvoice } from "../../shared/invoiceReview";
export const invoiceRouter = router({
  // ─── 開立發票 ───
  issue: protectedProcedure
    .input(z.object({
      orderId: z.string(),
      shipmentId: z.number().optional(),
      buyerIdentifier: z.string().optional(),
      buyerName: z.string().optional(),
      buyerEmail: z.string().optional(),
      carrierType: z.string().optional(),
      carrierId: z.string().optional(),
      npoban: z.string().optional(),
      items: z.array(z.object({
        description: z.string(),
        quantity: z.number(),
        unitPrice: z.number(),
        amount: z.number(),
      })),
    }))
    .mutation(async ({ ctx, input }) => {
      const totalAmount = input.items.reduce((sum, item) => sum + item.amount, 0);
      // An SH key without shipmentId is routing only, not a way around ownership.
      const shipmentId = await resolveV398InvoiceShipment(input);
      if (shipmentId !== undefined) {
        const {withTransaction}=await import('../db');const {assertShipmentCancellationOpenTx}=await import('../services/shipmentCancellationFence');
        await withTransaction(tx=>assertShipmentCancellationOpenTx(tx,shipmentId));
        const sea = await issueV398SeaInvoice({
          relatedType: "shipment", relatedId: shipmentId, amount: totalAmount,
          orderId: input.orderId, buyerIdentifier: input.buyerIdentifier,
          buyerName: input.buyerName, buyerEmail: input.buyerEmail,
          carrierType: input.carrierType, carrierId: input.carrierId, npoban: input.npoban,
        }, { role: "MEMBER", id: ctx.user.id });
        if (sea.handled) return {
          id: sea.value.invoice.id, success: sea.value.success,
          invoiceNumber: sea.value.invoice.invoiceNumber, message: sea.value.message,
        };
      }
      const taxAmount = input.buyerIdentifier && input.buyerIdentifier !== "0000000000"
        ? Math.round(totalAmount / 1.05 * 0.05) : 0;
      const salesAmount = totalAmount - taxAmount;

      if (shipmentId !== undefined) {
        const {issueOriginalShipmentInvoice}=await import('../services/originalShipmentInvoice');
        const saved=await issueOriginalShipmentInvoice({orderId:input.orderId,userId:ctx.user.id,shipmentId,buyerIdentifier:input.buyerIdentifier||'0000000000',buyerName:input.buyerName||'消費者',buyerEmail:input.buyerEmail||null,carrierType:input.carrierType||null,carrierId:input.carrierId||null,npoban:input.npoban||null,salesAmount:String(salesAmount),taxAmount:String(taxAmount),totalAmount:String(totalAmount),items:input.items},async(merchantIdentity)=>{
          const result=await issueInvoice({...input},merchantIdentity);
          return {status:result.code===0?'issued':'error',invoiceNumber:result.code===0?result.invoice_number:null,invoiceDate:result.code===0?new Date(result.invoice_time*1000):null,randomNumber:result.code===0?result.random_number:null,amegoResponse:result,errorMessage:result.code===0?null:result.msg};
        });
        return {id:saved.id,success:saved.status==='issued',invoiceNumber:saved.invoiceNumber,message:saved.errorMessage??'原發票開立結果已保存'};
      }
      // 呼叫光茂 API
      const result = await issueInvoice({
        orderId: input.orderId,
        buyerIdentifier: input.buyerIdentifier,
        buyerName: input.buyerName,
        buyerEmail: input.buyerEmail,
        carrierType: input.carrierType,
        carrierId1: input.carrierId,
        carrierId2: input.carrierId,
        npoban: input.npoban,
        items: input.items,
      });

      // 儲存發票記錄
      const invoiceId = await createInvoice({
        orderId: input.orderId,
        userId: ctx.user.id,
        shipmentId: input.shipmentId ?? null,
        invoiceNumber: result.code === 0 ? result.invoice_number : null,
        invoiceDate: result.code === 0 ? new Date(result.invoice_time * 1000) : null,
        randomNumber: result.code === 0 ? result.random_number : null,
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
        status: result.code === 0 ? "issued" : "error",
        amegoResponse: result,
        errorMessage: result.code !== 0 ? result.msg : null,
      });

      return { id: invoiceId, success: result.code === 0, invoiceNumber: result.invoice_number, message: result.msg };
    }),

  // ─── 作廢發票 ───
  void: protectedProcedure
    .input(z.object({ invoiceId: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const invoice = await getInvoiceById(input.invoiceId);
      if (!invoice) throw new TRPCError({ code: "NOT_FOUND", message: "發票不存在" });
      // 所有權檢查：只允許作廢自己的發票
      if (invoice.userId !== ctx.user.id) throw new TRPCError({ code: "FORBIDDEN", message: "無權限作廢此發票" });
      if (invoice.shipmentId != null || /^SH-/i.test(invoice.orderId)) throw new TRPCError({code:"FORBIDDEN",message:"集運發票須從原集運單提出取消申請，由管理端審核並確認作廢"});
      if (!invoice.invoiceNumber) throw new TRPCError({ code: "BAD_REQUEST", message: "發票編號不存在，無法作廢" });

      await assertLegacyInvoiceAdjustmentAllowed(invoice, { role: "MEMBER", id: ctx.user.id });
      const result = await voidInvoice([invoice.invoiceNumber]);
      if (result.code === 0) {
        await updateInvoice(input.invoiceId, { status: "voided" });
      }
      return { success: result.code === 0, message: result.msg };
    }),

  // ─── 查詢發票狀態 ───
  status: protectedProcedure
    .input(z.object({ invoiceId: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      const invoice = await getInvoiceById(input.invoiceId);
      if (!invoice || invoice.userId !== ctx.user.id) throw new TRPCError({ code: "NOT_FOUND", message: "發票不存在" });
      return publicInvoice(invoice);
    }),

  // ─── 查詢發票詳情 ───
  query: protectedProcedure
    .input(z.object({ invoiceId: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      const invoice = await getInvoiceById(input.invoiceId);
      if (!invoice || invoice.userId !== ctx.user.id) throw new TRPCError({ code: "NOT_FOUND", message: "發票不存在" });
      return publicInvoice(invoice);
    }),

  // ─── 列出發票 ───
  list: protectedProcedure
    .input(z.object({
      page: z.number().default(1),
      limit: z.number().default(20),
      status: z.string().optional(),
      search: z.string().optional(),
    }))
    .query(async ({ ctx, input }) => {
      const result=await listInvoices({ ...input, userId: ctx.user.id });
      return {...result,data:result.data.map(publicInvoice)};
    }),

  // ─── 開立折讓 ───
  issueAllowance: protectedProcedure
    .input(z.object({
      invoiceId: z.number(),
      items: z.array(z.object({
        description: z.string(),
        quantity: z.number(),
        unitPrice: z.number(),
        amount: z.number(),
      })),
      reason: z.string().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const invoice = await getInvoiceById(input.invoiceId);
      if (!invoice) throw new TRPCError({ code: "NOT_FOUND", message: "發票不存在" });
      // 所有權檢查：只允許操作自己的發票
      if (invoice.userId !== ctx.user.id) throw new TRPCError({ code: "FORBIDDEN", message: "無權限操作此發票" });
      if (!invoice.invoiceNumber) throw new TRPCError({ code: "BAD_REQUEST", message: "發票編號不存在，無法開立折讓" });

      await assertLegacyInvoiceAdjustmentAllowed(invoice, { role: "MEMBER", id: ctx.user.id });
      const invoiceDateNum = invoice.invoiceDate
        ? parseInt(invoice.invoiceDate.toISOString().slice(0, 10).replace(/-/g, ''))
        : parseInt(new Date().toISOString().slice(0, 10).replace(/-/g, ''));
      const result = await issueAllowance({
        invoiceNumber: invoice.invoiceNumber,
        invoiceDate: invoiceDateNum,
        buyerIdentifier: invoice.buyerIdentifier ?? undefined,
        buyerName: invoice.buyerName ?? undefined,
        items: input.items,
      });

      const totalAmount = input.items.reduce((sum, item) => sum + item.amount, 0);
      await createInvoiceAllowance({
        invoiceId: input.invoiceId,
        invoiceNumber: invoice.invoiceNumber,
        amount: String(totalAmount),
        reason: input.reason || null,
        status: result.code === 0 ? "issued" : "error",
        amegoResponse: result,
      });

      if (result.code === 0) {
        await updateInvoice(input.invoiceId, { status: "allowance" });
      }

      return { success: result.code === 0, message: result.msg };
    }),

  // ─── 折讓列表 ───
  allowances: protectedProcedure
    .input(z.object({ invoiceId: z.number() }))
    .query(async ({ ctx, input }) => {
      // 所有權檢查：確認發票屬於當前用戶
      const invoice = await getInvoiceById(input.invoiceId);
      if (!invoice) throw new TRPCError({ code: "NOT_FOUND", message: "發票不存在" });
      if (invoice.userId !== ctx.user.id) throw new TRPCError({ code: "FORBIDDEN", message: "無權限查看此發票的折讓記錄" });
      return listInvoiceAllowances(input.invoiceId);
    }),

  // ─── 手機條碼查詢 ───
  verifyBarcode: protectedProcedure
    .input(z.object({ barcode: z.string() }))
    .query(async ({ input }) => {
      return queryBarcode(input.barcode);
    }),
});

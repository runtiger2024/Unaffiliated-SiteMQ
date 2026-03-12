import { z } from "zod";
import { router, protectedProcedure } from "../_core/trpc";
import {
  createInvoice, getInvoiceById, updateInvoice, listInvoices,
  createInvoiceAllowance, listInvoiceAllowances,
} from "../db";
import {
  issueInvoice, voidInvoice, queryInvoice, getInvoiceStatus,
  issueAllowance, voidAllowance, queryBarcode,
} from "../services/amego";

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
      const taxAmount = input.buyerIdentifier && input.buyerIdentifier !== "0000000000"
        ? Math.round(totalAmount / 1.05 * 0.05) : 0;
      const salesAmount = totalAmount - taxAmount;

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
    .mutation(async ({ input }) => {
      const invoice = await getInvoiceById(input.invoiceId);
      if (!invoice || !invoice.invoiceNumber) throw new Error("發票不存在");

      const result = await voidInvoice([invoice.invoiceNumber]);
      if (result.code === 0) {
        await updateInvoice(input.invoiceId, { status: "voided" });
      }
      return { success: result.code === 0, message: result.msg };
    }),

  // ─── 查詢發票狀態 ───
  status: protectedProcedure
    .input(z.object({ invoiceNumber: z.string() }))
    .query(async ({ input }) => {
      return getInvoiceStatus([input.invoiceNumber]);
    }),

  // ─── 查詢發票詳情 ───
  query: protectedProcedure
    .input(z.object({ type: z.enum(["order", "invoice"]), id: z.string() }))
    .query(async ({ input }) => {
      return queryInvoice(input.type, input.id);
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
      return listInvoices({ ...input, userId: ctx.user.id });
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
    .mutation(async ({ input }) => {
      const invoice = await getInvoiceById(input.invoiceId);
      if (!invoice || !invoice.invoiceNumber) throw new Error("發票不存在");

      const result = await issueAllowance({
        invoiceNumber: invoice.invoiceNumber,
        buyerIdentifier: invoice.buyerIdentifier,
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
    .query(async ({ input }) => {
      return listInvoiceAllowances(input.invoiceId);
    }),

  // ─── 手機條碼查詢 ───
  verifyBarcode: protectedProcedure
    .input(z.object({ barcode: z.string() }))
    .query(async ({ input }) => {
      return queryBarcode(input.barcode);
    }),
});

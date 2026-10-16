import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { protectedProcedure, router } from "../_core/trpc";
import { listRecipientsByUser, createRecipient, updateRecipient, deleteRecipient } from "../db";
import { CompanyInvoiceValidationError, normalizeCompanyInvoiceDetails } from "../services/companyInvoice";

function normalizeRecipientCompanyInvoice(input: { taxId?: string; invoiceTitle?: string }) {
  try {
    return normalizeCompanyInvoiceDetails(input);
  } catch (error) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: error instanceof CompanyInvoiceValidationError ? error.message : "公司發票資料無效",
    });
  }
}

export const recipientsRouter = router({
  list: protectedProcedure.query(({ ctx }) => listRecipientsByUser(ctx.user.id)),

  create: protectedProcedure
    .input(
      z.object({
        name: z.string().min(1).max(128),
        phone: z.string().min(1).max(32),
        address: z.string().min(1),
        idNumber: z.string().min(1).max(32),
        taxId: z.string().max(32).optional(),
        invoiceTitle: z.string().max(128).optional(),
        isDefault: z.boolean().default(false),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const companyInvoice = normalizeRecipientCompanyInvoice(input);
      const id = await createRecipient({
        ...input,
        taxId: companyInvoice.taxId || undefined,
        invoiceTitle: companyInvoice.invoiceTitle || undefined,
        userId: ctx.user.id,
      });
      return { id };
    }),

  update: protectedProcedure
    .input(
      z.object({
        id: z.number(),
        name: z.string().min(1).max(128).optional(),
        phone: z.string().min(1).max(32).optional(),
        address: z.string().min(1).optional(),
        idNumber: z.string().min(1).max(32).optional(),
        taxId: z.string().max(32).optional(),
        invoiceTitle: z.string().max(128).optional(),
        isDefault: z.boolean().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const { id, ...data } = input;
      const updatesCompanyInvoice = data.taxId !== undefined || data.invoiceTitle !== undefined;
      if (updatesCompanyInvoice) {
        const existing = (await listRecipientsByUser(ctx.user.id)).find((recipient) => recipient.id === id);
        if (!existing) throw new TRPCError({ code: "NOT_FOUND", message: "常用收件人不存在" });
        const companyInvoice = normalizeRecipientCompanyInvoice({
          taxId: data.taxId ?? existing.taxId ?? "",
          invoiceTitle: data.invoiceTitle ?? existing.invoiceTitle ?? "",
        });
        await updateRecipient(id, ctx.user.id, {
          ...data,
          taxId: companyInvoice.taxId,
          invoiceTitle: companyInvoice.invoiceTitle,
        });
      } else {
        await updateRecipient(id, ctx.user.id, data);
      }
      return { success: true };
    }),

  delete: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      await deleteRecipient(input.id, ctx.user.id);
      return { success: true };
    }),
});

import { z } from "zod";
import { protectedProcedure, router } from "../_core/trpc";
import { listRecipientsByUser, createRecipient, updateRecipient, deleteRecipient } from "../db";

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
      const id = await createRecipient({ ...input, userId: ctx.user.id });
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
      await updateRecipient(id, ctx.user.id, data);
      return { success: true };
    }),

  delete: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      await deleteRecipient(input.id, ctx.user.id);
      return { success: true };
    }),
});

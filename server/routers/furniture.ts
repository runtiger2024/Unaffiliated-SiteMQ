import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { protectedProcedure, router } from "../_core/trpc";
import { createFurnitureOrder, listFurnitureOrdersByUser } from "../db";
import { isClientFeatureEnabled } from "../services/clientFeatureFlags";

async function ensureFurnitureEnabled() {
  if (!(await isClientFeatureEnabled("furnitureEnabled"))) {
    throw new TRPCError({ code: "FORBIDDEN", message: "傢俱代採購功能目前暫停使用，請稍後再試" });
  }
}

export const furnitureRouter = router({
  list: protectedProcedure.query(async ({ ctx }) => {
    await ensureFurnitureEnabled();
    return listFurnitureOrdersByUser(ctx.user.id);
  }),

  create: protectedProcedure
    .input(
      z.object({
        productName: z.string().min(1).max(256),
        productUrl: z.string().url().optional(),
        imageUrl: z.string().url().optional(),
        quantity: z.number().int().min(1).default(1),
        budget: z.string().optional(),
        description: z.string().max(2000).optional(),
        contactInfo: z.string().max(256).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      await ensureFurnitureEnabled();
      const id = await createFurnitureOrder({
        ...input,
        userId: ctx.user.id,
        status: "PENDING",
      });
      return { id };
    }),
});

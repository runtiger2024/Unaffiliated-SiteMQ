import { z } from "zod";
import { protectedProcedure, router } from "../_core/trpc";
import { createFurnitureOrder, listFurnitureOrdersByUser } from "../db";

export const furnitureRouter = router({
  list: protectedProcedure.query(({ ctx }) => listFurnitureOrdersByUser(ctx.user.id)),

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
      const id = await createFurnitureOrder({
        ...input,
        userId: ctx.user.id,
        status: "PENDING",
      });
      return { id };
    }),
});

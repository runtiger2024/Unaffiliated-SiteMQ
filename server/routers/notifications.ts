import { z } from "zod";
import { protectedProcedure, router } from "../_core/trpc";
import { listNotifications, markNotificationRead, markAllNotificationsRead } from "../db";

export const notificationsRouter = router({
  list: protectedProcedure
    .input(z.object({ page: z.number().min(1).default(1), limit: z.number().min(1).max(100).default(20) }))
    .query(({ ctx, input }) => listNotifications(ctx.user.id, input)),

  markRead: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      await markNotificationRead(input.id, ctx.user.id);
      return { success: true };
    }),

  markAllRead: protectedProcedure.mutation(async ({ ctx }) => {
    await markAllNotificationsRead(ctx.user.id);
    return { success: true };
  }),
});

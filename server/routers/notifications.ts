import { z } from "zod";
import { protectedProcedure, router } from "../_core/trpc";
import { listNotifications, markNotificationRead, markAllNotificationsRead, getUserBadgeCounts } from "../db";
import { getUnreadNotificationSummary } from "../services/notificationSummary";

export const notificationsRouter = router({
  unreadCount: protectedProcedure.query(({ ctx }) => getUnreadNotificationSummary(ctx.user.id)),

  list: protectedProcedure
    .input(z.object({ page: z.number().min(1).default(1), limit: z.number().min(1).max(100).default(20) }))
    .query(({ ctx, input }) => listNotifications(ctx.user.id, input)),

  // 客戶端紅點提醒計數（未讀通知、待付款、推薦獎勵等）
  badgeCounts: protectedProcedure.query(({ ctx }) => getUserBadgeCounts(ctx.user.id)),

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

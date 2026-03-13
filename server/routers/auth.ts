import { z } from "zod";
import { COOKIE_NAME } from "@shared/const";
import { getSessionCookieOptions } from "../_core/cookies";
import { publicProcedure, protectedProcedure, router } from "../_core/trpc";
import { updateUserProfile, getOrCreateWallet } from "../db";

export const authRouter = router({
  me: publicProcedure.query(async (opts) => {
    if (!opts.ctx.user) return null;
    const wallet = await getOrCreateWallet(opts.ctx.user.id);
    return { ...opts.ctx.user, wallet };
  }),

  logout: publicProcedure.mutation(({ ctx }) => {
    const cookieOptions = getSessionCookieOptions(ctx.req);
    ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
    return { success: true } as const;
  }),

  updateProfile: protectedProcedure
    .input(
      z.object({
        name: z.string().min(1).max(50).optional(),
        phone: z.string().max(32).optional(),
        defaultAddress: z.string().max(500).optional(),
        defaultTaxId: z.string().max(32).optional(),
        defaultInvoiceTitle: z.string().max(128).optional(),
        avatar: z.string().url().optional(),
        notificationPrefs: z.record(z.string(), z.boolean()).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const { notificationPrefs, ...rest } = input;
      await updateUserProfile(ctx.user.id, {
        ...rest,
        ...(notificationPrefs !== undefined ? { notificationPrefs: notificationPrefs as Record<string, boolean> } : {}),
      });
      return { success: true };
    }),
});

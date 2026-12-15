import { z } from "zod";
import { router, adminProcedure, protectedProcedure, publicProcedure } from "../_core/trpc";
import { getDb } from "../db";
import { TRPCError } from "@trpc/server";
import { archiveUnusedGoldSchema, archiveUnusedGoldTx } from "../services/legacyMemberLevel";
import {
  listMemberLevels, getMemberLevelById, upsertMemberLevel, deleteMemberLevel,
  getUserLevelStats, evaluateUserLevel, updateUserProfile, createActivityLog,
} from "../db";

export const memberLevelsRouter = router({
  archiveUnusedGold: protectedProcedure
    .input(archiveUnusedGoldSchema)
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "暫時無法保存會員等級" });
      return db.transaction(tx => archiveUnusedGoldTx(tx, ctx.user.id, input));
    }),

  // Public: list active levels
  list: publicProcedure.query(() => listMemberLevels(false)),

  // Protected: get current user's level stats and progress
  myProgress: protectedProcedure.query(async ({ ctx }) => {
    const stats = await getUserLevelStats(ctx.user.id);
    const levels = await listMemberLevels(false);
    const currentLevel = levels.find(l => l.code === (ctx.user as any).level) || levels.find(l => l.isDefault) || levels[0];
    // Find next level
    const sortedLevels = [...levels].sort((a, b) => a.sortOrder - b.sortOrder);
    const currentIdx = sortedLevels.findIndex(l => l.id === currentLevel?.id);
    const nextLevel = currentIdx >= 0 && currentIdx < sortedLevels.length - 1 ? sortedLevels[currentIdx + 1] : null;
    return {
      currentLevel,
      nextLevel,
      stats,
      allLevels: sortedLevels,
    };
  }),

  // Admin: list all levels including inactive
  adminList: adminProcedure.query(() => listMemberLevels(true)),

  // Admin: get level by id
  getById: adminProcedure
    .input(z.object({ id: z.number() }))
    .query(({ input }) => getMemberLevelById(input.id)),

  // Admin: create or update level
  upsert: adminProcedure
    .input(z.object({
      id: z.number().optional(),
      name: z.string().min(1).max(64),
      code: z.string().min(1).max(32),
      sortOrder: z.number().int().default(0),
      color: z.string().default("#6B7280"),
      icon: z.string().default("⭐"),
      minShipments: z.number().int().min(0).default(0),
      minSpending: z.string().default("0"),
      discountRate: z.string().default("0"),
      pointsMultiplier: z.string().default("1.00"),
      freeInsurance: z.boolean().default(false),
      prioritySupport: z.boolean().default(false),
      description: z.string().optional(),
      benefits: z.array(z.string()).optional(),
      isDefault: z.boolean().default(false),
      isActive: z.boolean().default(true),
    }))
    .mutation(async ({ ctx, input }) => {
      const id = await upsertMemberLevel(input as any);
      await createActivityLog({
        action: input.id ? "UPDATE_MEMBER_LEVEL" : "CREATE_MEMBER_LEVEL",
        targetId: String(id),
        details: JSON.stringify(input),
        userId: ctx.user.id,
        userEmail: ctx.user.email ?? "",
      });
      return { id };
    }),

  // Admin: delete level
  delete: adminProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      await deleteMemberLevel(input.id);
      await createActivityLog({
        action: "DELETE_MEMBER_LEVEL",
        targetId: String(input.id),
        userId: ctx.user.id,
        userEmail: ctx.user.email ?? "",
      });
      return { success: true };
    }),

  // Admin: manually set user level
  setUserLevel: adminProcedure
    .input(z.object({ userId: z.number(), levelCode: z.string() }))
    .mutation(async ({ ctx, input }) => {
      await updateUserProfile(input.userId, { level: input.levelCode } as any);
      await createActivityLog({
        action: "SET_USER_LEVEL",
        targetId: String(input.userId),
        details: `level:${input.levelCode}`,
        userId: ctx.user.id,
        userEmail: ctx.user.email ?? "",
      });
      return { success: true };
    }),

  // Admin: evaluate and auto-upgrade user level
  evaluateUser: adminProcedure
    .input(z.object({ userId: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const newLevel = await evaluateUserLevel(input.userId);
      if (newLevel) {
        await updateUserProfile(input.userId, { level: newLevel.code } as any);
        await createActivityLog({
          action: "AUTO_UPGRADE_USER_LEVEL",
          targetId: String(input.userId),
          details: `level:${newLevel.code}`,
          userId: ctx.user.id,
          userEmail: ctx.user.email ?? "",
        });
      }
      return { newLevel };
    }),
});

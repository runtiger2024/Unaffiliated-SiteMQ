/**
 * server/routers/admin/users.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Admin procedures for user management:
 *   list, getById, getByMemberNo, searchByKeyword, update, adjustWallet,
 *   delete, resetPassword, exportData, regenerateMemberNo, mergeAccounts
 */

import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { adminProcedure, router } from "../../_core/trpc";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { sendEmail, buildAdminResetPasswordHtml } from "../../services/email";
import crypto from "node:crypto";
import { warehouseAccountInput, provisionWarehouseAccount, requireAccountManager } from "../../services/warehouseAccountProvisioning";
import {
  listUsers,
  getUserById,
  updateUserProfile,
  deleteUserById,
  getDb,
  generateMemberNo,
  getOrCreateWallet,
  atomicAddBalance,
  atomicDeductBalance,
  atomicAddPoints,
  createTransaction,
  createNotification,
  createActivityLog,
  getUserByMemberNo,
  searchUserByKeyword,
  exportUserDataAsCsv,
  getUserPermissions,
} from "../../db";
import {
  users,
  packages as packagesSchema,
  shipments as shipmentsSchema,
  recipients,
  notifications as notificationsSchema,
  furnitureOrders as furnitureOrdersSchema,
  wallets,
  transactions as transactionsSchema,
} from "../../../drizzle/schema";

export const usersRouter = router({
  provisionWarehouseAccount: adminProcedure.input(warehouseAccountInput)
    .mutation(({ ctx, input }) => provisionWarehouseAccount(ctx.user.id, input)),

  list: adminProcedure
    .input(
      z.object({
        page: z.number().min(1).default(1),
        limit: z.number().min(1).max(100).default(20),
        search: z.string().optional(),
        hasLine: z.boolean().optional(),
      })
    )
    .query(({ input }) => listUsers(input)),

  getById: adminProcedure
    .input(z.object({ id: z.number() }))
    .query(({ input }) => getUserById(input.id)),

  getByMemberNo: adminProcedure
    .input(z.object({ memberNo: z.string().min(1) }))
    .query(async ({ input }) => {
      const user = await getUserByMemberNo(input.memberNo.trim().toUpperCase());
      if (!user) throw new TRPCError({ code: "NOT_FOUND", message: "找不到此會員編號" });
      return user;
    }),

  searchByKeyword: adminProcedure
    .input(z.object({ keyword: z.string().min(1) }))
    .query(async ({ input }) => {
      const results = await searchUserByKeyword(input.keyword);
      return results;
    }),

  update: adminProcedure
    .input(
      z.object({
        id: z.number(),
        name: z.string().optional(),
        phone: z.string().optional(),
        isActive: z.boolean().optional(),
        role: z.enum(["user", "admin"]).optional(),
        level: z.string().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const { id, ...data } = input;
      if (input.role !== undefined) {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "暫時無法確認管理權限" });
        await requireAccountManager(db, ctx.user.id);
      }
      await updateUserProfile(id, data as any);
      await createActivityLog({
        action: "UPDATE_USER",
        targetId: String(id),
        details: JSON.stringify(data),
        userId: ctx.user.id,
        userEmail: ctx.user.email ?? "",
      });
      return { success: true };
    }),

  adjustWallet: adminProcedure
    .input(
      z.object({
        userId: z.number(),
        amount: z.number().refine((v) => v !== 0, { message: "調整金額不可為 0" }),
        note: z.string().min(1, "請填寫調整原因"),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const { userId, amount, note } = input;
      const user = await getUserById(userId);
      if (!user) throw new TRPCError({ code: "NOT_FOUND", message: "用戶不存在" });
      const wallet = await getOrCreateWallet(userId);
      const absAmount = Math.abs(amount).toFixed(2);
      let updatedWallet;
      if (amount > 0) {
        updatedWallet = await atomicAddBalance(wallet.id, absAmount);
      } else {
        updatedWallet = await atomicDeductBalance(wallet.id, absAmount);
        if (!updatedWallet)
          throw new TRPCError({ code: "BAD_REQUEST", message: "用戶錢包餘額不足，無法扣款" });
      }
      const balanceBefore = wallet.balance;
      const balanceAfter = updatedWallet!.balance;
      await createTransaction({
        walletId: wallet.id,
        type: "ADMIN_ADJUST",
        amount: amount.toFixed(2),
        status: "COMPLETED",
        description: `管理員調整：${note}`,
        balanceBefore: String(balanceBefore),
        balanceAfter: String(balanceAfter),
      });
      await createNotification({
        userId,
        title: amount > 0 ? "錢包餘額增加" : "錢包餘額調整",
        message: `管理員已調整您的錢包餘額 ${amount > 0 ? "+" : ""}NT$${amount.toLocaleString()}。原因：${note}`,
        type: "wallet",
        link: "/dashboard/wallet",
      });
      await createActivityLog({
        action: "ADJUST_WALLET",
        targetId: String(userId),
        details: JSON.stringify({ amount, note, balanceBefore, balanceAfter }),
        userId: ctx.user.id,
        userEmail: ctx.user.email ?? "",
      });
      return { success: true, newBalance: balanceAfter };
    }),

  delete: adminProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      if (input.id === ctx.user.id) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "無法刪除自己的帳號" });
      }
      const user = await getUserById(input.id);
      if (!user) throw new TRPCError({ code: "NOT_FOUND", message: "用戶不存在" });
      await deleteUserById(input.id);
      await createActivityLog({
        action: "DELETE_USER",
        targetId: String(input.id),
        details: JSON.stringify({ deletedUser: { id: user.id, name: user.name, email: user.email } }),
        userId: ctx.user.id,
        userEmail: ctx.user.email ?? "",
      });
      return { success: true };
    }),

  resetPassword: adminProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const user = await getUserById(input.id);
      if (!user) throw new TRPCError({ code: "NOT_FOUND", message: "用戶不存在" });
      const targetPermissions = await getUserPermissions(user.id);
      if (user.role === "admin" || targetPermissions.length > 0) {
        const db = await getDb();
        if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "暫時無法確認管理權限" });
        await requireAccountManager(db, ctx.user.id);
      }
      if (!user.email)
        throw new TRPCError({ code: "BAD_REQUEST", message: "此用戶沒有設定 Email，無法發送通知" });
      const chars = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
      const tempPassword = Array.from({ length: 16 }, () =>
        chars[crypto.randomInt(chars.length)]
      ).join("");
      const passwordHash = await bcrypt.hash(tempPassword, 12);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      await db.update(users).set({ passwordHash, updatedAt: new Date() }).where(eq(users.id, input.id));
      const emailResult = await sendEmail({
        to: user.email,
        subject: "【小跑豬家具專線】密碼已重設通知",
        html: buildAdminResetPasswordHtml({
          userName: user.name || user.email.split("@")[0],
          email: user.email,
          tempPassword,
        }),
        text: `您的密碼已被管理員重設為臨時密碼: ${tempPassword}，請登入後立即修改。`,
      });
      await createActivityLog({
        action: "ADMIN_RESET_PASSWORD",
        targetId: String(input.id),
        details: JSON.stringify({ userId: input.id, email: user.email, emailSent: emailResult.success }),
        userId: ctx.user.id,
        userEmail: ctx.user.email ?? "",
      });
      return { success: true, emailSent: emailResult.success };
    }),

  exportData: adminProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ input }) => {
      const user = await getUserById(input.id);
      if (!user) throw new TRPCError({ code: "NOT_FOUND", message: "用戶不存在" });
      const data = await exportUserDataAsCsv(input.id);
      return data;
    }),

  regenerateMemberNo: adminProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const user = await getUserById(input.id);
      if (!user) throw new TRPCError({ code: "NOT_FOUND", message: "用戶不存在" });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });
      let newMemberNo: string | null = null;
      for (let attempt = 0; attempt < 10; attempt++) {
        const candidate = await generateMemberNo(attempt);
        const existing = await db
          .select({ id: users.id })
          .from(users)
          .where(eq(users.memberNo, candidate))
          .limit(1);
        if (existing.length === 0) {
          newMemberNo = candidate;
          break;
        }
      }
      if (!newMemberNo)
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "無法產生唯一會員編號，請稍後再試",
        });
      await db
        .update(users)
        .set({ memberNo: newMemberNo, updatedAt: new Date() })
        .where(eq(users.id, input.id));
      await createActivityLog({
        action: "REGENERATE_MEMBER_NO",
        targetId: String(input.id),
        details: JSON.stringify({ oldMemberNo: user.memberNo, newMemberNo }),
        userId: ctx.user.id,
        userEmail: ctx.user.email ?? "",
      });
      return { success: true, newMemberNo, oldMemberNo: user.memberNo };
    }),

  mergeAccounts: adminProcedure
    .input(
      z.object({
        sourceId: z.number().describe("來源帳號 ID（將被刪除）"),
        targetId: z.number().describe("目標帳號 ID（保留）"),
      })
    )
    .mutation(async ({ ctx, input }) => {
      if (input.sourceId === input.targetId) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "來源帳號與目標帳號不能相同" });
      }
      if (input.sourceId === ctx.user.id || input.targetId === ctx.user.id) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "不能將自己的帳號列入合併操作" });
      }
      const sourceUser = await getUserById(input.sourceId);
      const targetUser = await getUserById(input.targetId);
      if (!sourceUser) throw new TRPCError({ code: "NOT_FOUND", message: "來源帳號不存在" });
      if (!targetUser) throw new TRPCError({ code: "NOT_FOUND", message: "目標帳號不存在" });
      if (sourceUser.role === "admin" || targetUser.role === "admin") {
        throw new TRPCError({ code: "BAD_REQUEST", message: "管理員帳號不可進行合併操作" });
      }
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "資料庫連線失敗" });

      // 1. Transfer packages
      await db
        .update(packagesSchema)
        .set({ userId: input.targetId, updatedAt: new Date() })
        .where(eq(packagesSchema.userId, input.sourceId));
      // 2. Transfer shipments
      await db
        .update(shipmentsSchema)
        .set({ userId: input.targetId, updatedAt: new Date() })
        .where(eq(shipmentsSchema.userId, input.sourceId));
      // 3. Transfer recipients
      await db
        .update(recipients)
        .set({ userId: input.targetId })
        .where(eq(recipients.userId, input.sourceId));
      // 4. Transfer notifications
      await db
        .update(notificationsSchema)
        .set({ userId: input.targetId })
        .where(eq(notificationsSchema.userId, input.sourceId));
      // 5. Preserve activity logs under their original actor/owner.
      // Historical audit records must never be rewritten to the target account.
      // 6. Transfer furnitureOrders
      await db
        .update(furnitureOrdersSchema)
        .set({ userId: input.targetId })
        .where(eq(furnitureOrdersSchema.userId, input.sourceId));
      // 7. Merge wallets
      const sourceWallets = await db
        .select()
        .from(wallets)
        .where(eq(wallets.userId, input.sourceId))
        .limit(1);
      const targetWallet = await getOrCreateWallet(input.targetId);
      if (sourceWallets.length > 0 && sourceWallets[0]) {
        const srcWallet = sourceWallets[0];
        await db
          .update(transactionsSchema)
          .set({ walletId: targetWallet.id })
          .where(eq(transactionsSchema.walletId, srcWallet.id));
        const srcBalance = parseFloat(srcWallet.balance ?? "0");
        const srcPoints = parseFloat(srcWallet.points ?? "0");
        if (srcBalance > 0) await atomicAddBalance(targetWallet.id, srcBalance.toFixed(2));
        if (srcPoints > 0) await atomicAddPoints(targetWallet.id, srcPoints.toFixed(2));
        await db.delete(wallets).where(eq(wallets.id, srcWallet.id));
      }
      // 8. Delete source user
      await db.delete(users).where(eq(users.id, input.sourceId));

      await createActivityLog({
        action: "MERGE_ACCOUNTS",
        targetId: String(input.targetId),
        details: JSON.stringify({
          sourceId: input.sourceId,
          sourceName: sourceUser.name,
          sourceEmail: sourceUser.email,
          sourceMemberNo: sourceUser.memberNo,
          targetId: input.targetId,
          targetName: targetUser.name,
          targetEmail: targetUser.email,
          targetMemberNo: targetUser.memberNo,
        }),
        userId: ctx.user.id,
        userEmail: ctx.user.email ?? "",
      });
      return {
        success: true,
        message: `已成功將 ${sourceUser.name || sourceUser.email || `ID:${input.sourceId}`} 的資料合併至 ${targetUser.name || targetUser.email || `ID:${input.targetId}`}`,
      };
    }),
});

import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { adminProcedure, router } from "../_core/trpc";
import * as XLSX from "xlsx";
import bcrypt from "bcryptjs";
import { eq, or } from "drizzle-orm";
import { sendLinePush, writePushLog } from "../linePush";
import { sendEmail, buildAdminResetPasswordHtml } from "../services/email";
import { autoIssueTopupInvoice, autoIssueShipmentInvoice } from "../services/autoInvoice";
import { testAmegoConnection, issueInvoice, isAmegoSuccess, voidInvoice, issueAllowance, isAmegoAllowanceSuccess, getAllowanceNumber } from "../services/amego";
import { testCloudinaryConnection } from "../storage";
import {
  listUsers, getUserById, updateUserProfile, deleteUserById, getDb, generateMemberNo,
  listAllPackages, getPackageById, updatePackage, deletePackage, createPackage, getPackagesByIds, createPackageBox,
  listPackageBoxes, updatePackageBox, deletePackageBox, listPendingReviewPackages,
  listAllShipments, getShipmentById, getShipmentsByIds, updateShipment, deleteShipment, getShipmentPackages, exportAllShipments,
  listAllTransactions, getTransactionById, updateTransaction, getOrCreateWallet, getWalletById,
  atomicAddBalance, atomicDeductBalance, atomicAddPoints, createTransaction,
  listSettings, upsertSetting, getSettingByKey,
  listActivityLogs, createActivityLog,
  getAdminDashboardStats,
  getAdminBadgeCounts,
  listAllNews, createNews, updateNews, deleteNews,
  listAllFaqs, upsertFaq, deleteFaq,
  getStaticContent, upsertStaticContent,
  listServiceItems, upsertServiceItem, deleteServiceItem,
  listAllFurnitureOrders, getFurnitureOrderById, updateFurnitureOrder,
  createNotification,
  createLineBroadcast, listLineBroadcasts, getLineBroadcastById,
  updateLineBroadcast, deleteLineBroadcast, getLineLinkedUsers,
  listInvoices, getInvoiceById, updateInvoice, createInvoice, createInvoiceAllowance, listInvoiceAllowances, getInvoiceStats,
  listPayments, getPaymentById, updatePayment,
  listBankTransfers, getBankTransferById, updateBankTransfer,
  listReferralRewards, createReferralReward, updateReferralReward, listAllReferralRewards, getReferralNetwork,
  getUserReferrerInfo, getReferredByUser,
  listLinePushLogs,
  getUserByMemberNo,
  searchUserByKeyword,
  getLinePushStats,
  listAllNotes, deleteNote, updateNote, getNoteById,
  exportUserDataAsCsv, getAdminUsersWithLine,
  listLinePushTemplates, upsertLinePushTemplate, deleteLinePushTemplate,
} from "../db";
import {
  users, packages as packagesSchema, shipments as shipmentsSchema,
  recipients, notifications as notificationsSchema, activityLogs as activityLogsSchema,
  furnitureOrders as furnitureOrdersSchema, wallets, transactions as transactionsSchema,
} from "../../drizzle/schema";
import { logger } from "../utils/logger";

// ─── Shared Status Constants ───
export const SHIPMENT_STATUS_MESSAGES: Record<string, string> = {
  PENDING: "您的集運單已審核通過，正在安排處理",
  PROCESSING: "您的集運單已裝櫃，正在運輸中",
  SHIPPED: "您的集運單已出貨，正在派送中",
  DELIVERED: "您的集運單已送達，請確認收貨",
  CANCELLED: "您的集運單已取消",
  RETURNED: "您的集運單已退回，請登入系統查看原因並重新操作",
  PENDING_PAYMENT: "您的集運單已建立，請完成付款以繼續處理",
  AWAITING_REVIEW: "您的付款已收到，正在審核中，請耐心等候",
};
export const SHIPMENT_STATUS_LABELS: Record<string, string> = {
  PENDING: "已審核",
  PROCESSING: "已裝櫃",
  SHIPPED: "派送中",
  DELIVERED: "已送達",
  CANCELLED: "已取消",
  RETURNED: "已退回",
  PENDING_PAYMENT: "待付款",
  AWAITING_REVIEW: "審核中",
};
export const FURNITURE_STATUS_LABELS: Record<string, string> = {
  PENDING: "待處理",
  QUOTED: "已報價",
  CONFIRMED: "已確認",
  PROCESSING: "處理中",
  SHIPPED: "已發貨",
  COMPLETED: "已完成",
  CANCELLED: "已取消",
};

// ─── Default Disclaimer Clauses ───
export const DEFAULT_DISCLAIMER_CLAUSES = [
  { num: 1, text: "請您誠實提供託運物品之真實品名、價值、數量等相關資訊，若因不實申報、隱瞞貨物性質導致貨物延誤、海關查驗、罰鍰或產生其他延伸費用，相關損失與費用均由您自行承擔。" },
  { num: 2, text: "傢俱、玻璃、陶瓷、大理石、岩板等易損物品，敬請託運人自行要求廠商加強包裝防護，運送過程中若發生破損，我方不予理賠。" },
  { num: 3, text: "海運服務僅配送至台灣指定地點，標準服務不含上樓、進門；如需上樓服務可另行加價，重物搬運請您主動協助配合。" },
  { num: 4, text: "超重貨物請您自行聯繫台灣當地堆高機業者協助作業，相關費用由您支付；如需堆高機聯繫資訊，可向配送司機詢問。" },
  { num: 5, text: "易碎品原則上不予承運，若您堅持託運並自行完善包裝，且自願承擔運送途中一切破碎、毀損風險，可視為例外情形。" },
  { num: 6, text: "本運送服務採保丟不保損約定，即僅對貨物遺失承擔約定責任，運送過程中因顛簸、碰撞等造成之破損、刮傷、變形等不在理賠範圍內。" },
];

export const adminRouter = router({
  dashboard: adminProcedure.query(() => getAdminDashboardStats()),
  badgeCounts: adminProcedure.query(() => getAdminBadgeCounts()),

  users: router({
    list: adminProcedure
      .input(z.object({ page: z.number().min(1).default(1), limit: z.number().min(1).max(100).default(20), search: z.string().optional(), hasLine: z.boolean().optional() }))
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
      .input(z.object({
        id: z.number(),
        name: z.string().optional(),
        phone: z.string().optional(),
        isActive: z.boolean().optional(),
        role: z.enum(["user", "admin"]).optional(),
        level: z.string().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        const { id, ...data } = input;
        await updateUserProfile(id, data as any);
        await createActivityLog({ action: "UPDATE_USER", targetId: String(id), details: JSON.stringify(data), userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
        return { success: true };
      }),
    adjustWallet: adminProcedure
      .input(z.object({
        userId: z.number(),
        amount: z.number().refine(v => v !== 0, { message: "調整金額不可為 0" }),
        note: z.string().min(1, "請填寫調整原因"),
      }))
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
          if (!updatedWallet) throw new TRPCError({ code: "BAD_REQUEST", message: "用戶錢包餘額不足，無法扣款" });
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
        // Check self-delete first (before DB lookup) so tests without DB still work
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
        if (!user.email) throw new TRPCError({ code: "BAD_REQUEST", message: "此用戶沒有設定 Email，無法發送通知" });
        // Generate a random 10-character temporary password
        const chars = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
        const tempPassword = Array.from({ length: 10 }, () => chars[Math.floor(Math.random() * chars.length)]).join("");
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
        // Generate a new unique member number
        let newMemberNo: string | null = null;
        for (let attempt = 0; attempt < 10; attempt++) {
          const candidate = await generateMemberNo(attempt);
          // Check if already taken
          const existing = await db.select({ id: users.id }).from(users).where(eq(users.memberNo, candidate)).limit(1);
          if (existing.length === 0) { newMemberNo = candidate; break; }
        }
        if (!newMemberNo) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "無法產生唯一會員編號，請稍後再試" });
        await db.update(users).set({ memberNo: newMemberNo, updatedAt: new Date() }).where(eq(users.id, input.id));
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
      .input(z.object({
        sourceId: z.number().describe("來源帳號 ID（將被刪除）"),
        targetId: z.number().describe("目標帳號 ID（保留）"),
      }))
       .mutation(async ({ ctx, input }) => {
        if (input.sourceId === input.targetId) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "來源帳號與目標帳號不能相同" });
        }
        // Prevent merging self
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
        await db.update(packagesSchema)
          .set({ userId: input.targetId, updatedAt: new Date() })
          .where(eq(packagesSchema.userId, input.sourceId));

        // 2. Transfer shipments
        await db.update(shipmentsSchema)
          .set({ userId: input.targetId, updatedAt: new Date() })
          .where(eq(shipmentsSchema.userId, input.sourceId));

        // 3. Transfer recipients
        await db.update(recipients)
          .set({ userId: input.targetId })
          .where(eq(recipients.userId, input.sourceId));

        // 4. Transfer notifications
        await db.update(notificationsSchema)
          .set({ userId: input.targetId })
          .where(eq(notificationsSchema.userId, input.sourceId));

        // 5. Transfer activityLogs
        await db.update(activityLogsSchema)
          .set({ userId: input.targetId })
          .where(eq(activityLogsSchema.userId, input.sourceId));

        // 6. Transfer furnitureOrders
        await db.update(furnitureOrdersSchema)
          .set({ userId: input.targetId })
          .where(eq(furnitureOrdersSchema.userId, input.sourceId));

        // 7. Merge wallets: transfer transactions + add balance/points
        const sourceWallets = await db.select().from(wallets).where(eq(wallets.userId, input.sourceId)).limit(1);
        const targetWallet = await getOrCreateWallet(input.targetId);

        if (sourceWallets.length > 0 && sourceWallets[0]) {
          const srcWallet = sourceWallets[0];
          // Transfer transactions from source wallet to target wallet
          await db.update(transactionsSchema)
            .set({ walletId: targetWallet.id })
            .where(eq(transactionsSchema.walletId, srcWallet.id));
          // Add source balance/points to target
          const srcBalance = parseFloat(srcWallet.balance ?? "0");
          const srcPoints = parseFloat(srcWallet.points ?? "0");
          if (srcBalance > 0) await atomicAddBalance(targetWallet.id, srcBalance.toFixed(2));
          if (srcPoints > 0) await atomicAddPoints(targetWallet.id, srcPoints.toFixed(2));
          // Delete source wallet
          await db.delete(wallets).where(eq(wallets.id, srcWallet.id));
        }

        // 8. Delete source user
        await db.delete(users).where(eq(users.id, input.sourceId));

        await createActivityLog({
          action: "MERGE_ACCOUNTS",
          targetId: String(input.targetId),
          details: JSON.stringify({
            sourceId: input.sourceId, sourceName: sourceUser.name, sourceEmail: sourceUser.email,
            targetId: input.targetId, targetName: targetUser.name, targetEmail: targetUser.email,
          }),
          userId: ctx.user.id,
          userEmail: ctx.user.email ?? "",
        });

        return {
          success: true,
          message: `已成功將 ${sourceUser.name || sourceUser.email || `ID:${input.sourceId}`} 的資料合併至 ${targetUser.name || targetUser.email || `ID:${input.targetId}`}`,
        };
      }),
  }),

  packages: router({
    list: adminProcedure
      .input(z.object({ page: z.number().min(1).default(1), limit: z.number().min(1).max(100).default(20), status: z.string().optional(), search: z.string().optional() }))
      .query(({ input }) => listAllPackages(input)),
    create: adminProcedure
      .input(z.object({
        userId: z.number(),
        trackingNumber: z.string().min(1),
        productName: z.string().min(1),
        quantity: z.number().min(1).default(1),
        note: z.string().optional(),
        productUrl: z.string().optional(),
        modelNumber: z.string().optional(),
        spec: z.string().optional(),
        status: z.string().default("RECEIVED"),
        warehouseImages: z.array(z.string()).optional(),
        // Optional single box (legacy support)
        boxLength: z.number().positive().optional(),
        boxWidth: z.number().positive().optional(),
        boxHeight: z.number().positive().optional(),
        boxWeight: z.number().positive().optional(),
        // Optional multiple boxes array
        boxes: z.array(z.object({
          length: z.number().positive().optional(),
          width: z.number().positive().optional(),
          height: z.number().positive().optional(),
          weight: z.number().positive().optional(),
        })).optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        const { boxLength, boxWidth, boxHeight, boxWeight, boxes, ...packageData } = input;
        const id = await createPackage({ ...packageData, warehouseImages: packageData.warehouseImages ?? [] } as any);
        // If boxes array provided, create multiple box records
        if (boxes && boxes.length > 0) {
          for (let i = 0; i < boxes.length; i++) {
            const b = boxes[i];
            if (b.length || b.width || b.height || b.weight) {
              await createPackageBox({
                packageId: id,
                boxNumber: i + 1,
                length: b.length ?? null,
                width: b.width ?? null,
                height: b.height ?? null,
                weight: b.weight ?? null,
              } as any);
            }
          }
        } else if (boxLength || boxWidth || boxHeight || boxWeight) {
          // Legacy single box support
          await createPackageBox({
            packageId: id,
            boxNumber: 1,
            length: boxLength ?? null,
            width: boxWidth ?? null,
            height: boxHeight ?? null,
            weight: boxWeight ?? null,
          } as any);
        }
        await createActivityLog({ action: "CREATE_PACKAGE", targetId: String(id), details: JSON.stringify({ trackingNumber: input.trackingNumber, userId: input.userId }), userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
        return { success: true, id };
      }),
    update: adminProcedure
      .input(z.object({
        id: z.number(),
        userId: z.number().optional(),
        trackingNumber: z.string().optional(),
        productName: z.string().optional(),
        quantity: z.number().optional(),
        note: z.string().optional(),
        productUrl: z.string().optional(),
        modelNumber: z.string().optional(),
        spec: z.string().optional(),
        status: z.string().optional(),
        warehouseRemark: z.string().optional(),
        warehouseImages: z.array(z.string()).optional(),
        warehouseThumbnails: z.array(z.string()).optional(),
        arrivedBoxesJson: z.any().optional(),
        totalCalculatedFee: z.number().optional(),
        exceptionStatus: z.string().optional(),
        exceptionNote: z.string().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        const { id, ...data } = input;
        // Check if status is changing to RECEIVED for push notification
        const pkgBefore = data.status === "RECEIVED" ? await getPackageById(id) : null;
        const wasNotReceived = pkgBefore?.status !== "RECEIVED";
        await updatePackage(id, data as any);
        await createActivityLog({ action: "UPDATE_PACKAGE", targetId: String(id), details: JSON.stringify(data), userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
        // Send LINE push when package status changes to RECEIVED (入庫通知)
        // Use input.userId if provided (admin assigning unclaimed package), else use pkgBefore.userId
        const notifyUserId = data.userId ?? pkgBefore?.userId;
        if (data.status === "RECEIVED" && wasNotReceived && notifyUserId && notifyUserId !== 0) {
          try {
            const user = await getUserById(notifyUserId);
            if (user?.lineUserId) {
              const trackingNo = pkgBefore?.trackingNumber || `#${id}`;
              const productName = pkgBefore?.productName || "";
              await sendLinePush({
                lineUserId: user.lineUserId,
                event: "package_received",
                userId: notifyUserId,
                message: `📦 包裹已入庫\n\n物流單號：${trackingNo}${productName ? `\n商品：${productName}` : ""}\n狀態：已入庫，等待您安排集運`,
              });
            }
          } catch (err) {
            logger.error("LINE Push", "Failed to send package_received push", err);
          }
        }
        return { success: true };
      }),
    delete: adminProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        const pkg = await getPackageById(input.id);
        if (!pkg) throw new TRPCError({ code: "NOT_FOUND", message: "包裹不存在" });
        if (pkg.shipmentId) throw new TRPCError({ code: "BAD_REQUEST", message: "已加入集運單的包裹請先從集運單中移除" });
        await deletePackage(input.id);
        await createActivityLog({ action: "DELETE_PACKAGE", targetId: String(input.id), details: JSON.stringify({ trackingNumber: pkg.trackingNumber, status: pkg.status, userId: pkg.userId }), userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
        return { success: true };
      }),
    batchUpdateStatus: adminProcedure
      .input(z.object({
        ids: z.array(z.number()).min(1).max(500),
        status: z.string(),
      }))
      .mutation(async ({ ctx, input }) => {
        const pkgs = await getPackagesByIds(input.ids);
        let updated = 0;
        for (const pkg of pkgs) {
          const wasNotReceived = pkg.status !== "RECEIVED";
          await updatePackage(pkg.id, { status: input.status } as any);
          updated++;
          // Send LINE push when status changes to RECEIVED (入庫通知)
          if (input.status === "RECEIVED" && wasNotReceived && pkg.userId) {
            try {
              const user = await getUserById(pkg.userId);
              if (user?.lineUserId) {
                const trackingNo = pkg.trackingNumber || `#${pkg.id}`;
                const productName = pkg.productName || "";
                await sendLinePush({
                  lineUserId: user.lineUserId,
                  event: "package_received",
                  userId: pkg.userId,
                  message: `📦 包裹已入庫\n\n物流單號：${trackingNo}${productName ? `\n商品：${productName}` : ""}\n狀態：已入庫，等待您安排集運`,
                });
              }
            } catch (err) {
              logger.error("LINE Push", "Failed to send package_received push", err);
            }
          }
        }
        await createActivityLog({ action: "BATCH_UPDATE_PACKAGE_STATUS", targetId: String(input.ids.length) + "_packages", details: JSON.stringify({ ids: input.ids, count: updated, status: input.status }), userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
        return { success: true, updated };
      }),
    batchDelete: adminProcedure
      .input(z.object({
        ids: z.array(z.number()).min(1).max(500),
      }))
      .mutation(async ({ ctx, input }) => {
        const pkgs = await getPackagesByIds(input.ids);
        let deleted = 0;
        const skipped: number[] = [];
        for (const pkg of pkgs) {
          if (pkg.shipmentId) { skipped.push(pkg.id); continue; }
          await deletePackage(pkg.id);
          deleted++;
        }
        await createActivityLog({ action: "BATCH_DELETE_PACKAGES", targetId: String(input.ids.length) + "_packages", details: JSON.stringify({ ids: input.ids, deleted, skipped: skipped.length }), userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
        return { success: true, deleted, skipped: skipped.length };
      }),
    // ─── Package Boxes CRUD ───
    boxes: router({
      list: adminProcedure
        .input(z.object({ packageId: z.number() }))
        .query(({ input }) => listPackageBoxes(input.packageId)),
      create: adminProcedure
        .input(z.object({
          packageId: z.number(),
          boxNumber: z.number().min(1).optional(),
          length: z.number().positive().optional(),
          width: z.number().positive().optional(),
          height: z.number().positive().optional(),
          weight: z.number().positive().optional(),
        }))
        .mutation(async ({ ctx, input }) => {
          // Auto-assign boxNumber if not provided
          const existingBoxes = await listPackageBoxes(input.packageId);
          const boxNumber = input.boxNumber ?? (existingBoxes.length + 1);
          const id = await createPackageBox({ ...input, boxNumber } as any);
          await createActivityLog({ action: "CREATE_BOX", targetId: String(input.packageId), details: JSON.stringify({ boxNumber }), userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
          return { success: true, id };
        }),
      update: adminProcedure
        .input(z.object({
          id: z.number(),
          length: z.number().positive().optional(),
          width: z.number().positive().optional(),
          height: z.number().positive().optional(),
          weight: z.number().positive().optional(),
        }))
        .mutation(async ({ ctx, input }) => {
          const { id, ...data } = input;
          await updatePackageBox(id, data as any);
          await createActivityLog({ action: "UPDATE_BOX", targetId: String(id), details: JSON.stringify(data), userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
          return { success: true };
        }),
      delete: adminProcedure
        .input(z.object({ id: z.number() }))
        .mutation(async ({ ctx, input }) => {
          await deletePackageBox(input.id);
          await createActivityLog({ action: "DELETE_BOX", targetId: String(input.id), details: "", userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
          return { success: true };
        }),
    }),
    reviewClaim: adminProcedure
      .input(z.object({
        packageId: z.number(),
        billingCategory: z.enum(["general", "special_a", "special_b", "special_c"]),
        action: z.enum(["approve", "reject"]),
        rejectReason: z.string().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        const pkg = await getPackageById(input.packageId);
        if (!pkg) throw new TRPCError({ code: "NOT_FOUND", message: "包裹不存在" });
        if (pkg.status !== "PENDING_REVIEW") throw new TRPCError({ code: "BAD_REQUEST", message: "此包裹不在待審核狀態" });
        if (input.action === "approve") {
          await updatePackage(input.packageId, {
            billingCategory: input.billingCategory,
            status: "ARRIVED",
            claimReviewStatus: "approved",
          });
          await createActivityLog({ action: "APPROVE_CLAIM_REVIEW", targetId: String(input.packageId), details: JSON.stringify({ billingCategory: input.billingCategory }), userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
          try {
            const user = await getUserById(pkg.userId);
            if (user?.lineUserId) {
              await sendLinePush({ lineUserId: user.lineUserId, event: "claim_review_approved", userId: pkg.userId, message: `✅ 包裹認領審核通過\n\n物流單號：${pkg.trackingNumber}\n計費類型已確認，包裹已到倉，可安排集運單` });
            }
          } catch {}
        } else {
          await updatePackage(input.packageId, { status: "PENDING_INFO", claimReviewStatus: "rejected", exceptionNote: input.rejectReason });
          await createActivityLog({ action: "REJECT_CLAIM_REVIEW", targetId: String(input.packageId), details: JSON.stringify({ reason: input.rejectReason }), userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
          try {
            const user = await getUserById(pkg.userId);
            if (user?.lineUserId) {
              await sendLinePush({ lineUserId: user.lineUserId, event: "claim_review_rejected", userId: pkg.userId, message: `⚠️ 包裹認領審核需修正\n\n物流單號：${pkg.trackingNumber}\n${input.rejectReason ? `原因：${input.rejectReason}\n` : ""}請重新補充商品資訊` });
            }
          } catch {}
        }
        return { success: true };
      }),
    listPendingReview: adminProcedure
      .query(() => listPendingReviewPackages()),
  }),
  shipments: router({
    list: adminProcedure
      .input(z.object({ page: z.number().min(1).default(1), limit: z.number().min(1).max(100).default(20), status: z.string().optional(), search: z.string().optional(), hasProof: z.boolean().optional() }))
      .query(({ input }) => listAllShipments(input)),
    getById: adminProcedure
      .input(z.object({ id: z.number() }))
      .query(async ({ input }) => {
        const shipment = await getShipmentById(input.id);
        if (!shipment) throw new TRPCError({ code: "NOT_FOUND" });
        const pkgs = await getShipmentPackages(input.id);
        return { ...shipment, packages: pkgs };
      }),
    getByIds: adminProcedure
      .input(z.object({ ids: z.array(z.number()).min(1).max(100) }))
      .query(async ({ input }) => {
        const shipmentsData = await getShipmentsByIds(input.ids);
        const results = await Promise.all(
          shipmentsData.map(async (s) => {
            const pkgs = await getShipmentPackages(s.id);
            return { ...s, packages: pkgs };
          })
        );
        return results;
      }),
    updateStatus: adminProcedure
      .input(z.object({
        id: z.number(),
        status: z.string().optional(),
        adminNote: z.string().optional(),
        totalCost: z.number().optional(),
        totalWeight: z.number().optional(),
        totalCbm: z.number().optional(),
        trackingNumberTW: z.string().optional(),
        loadingDate: z.string().optional(),
        returnReason: z.string().optional(),
        feeAdjustNote: z.string().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        const { id, loadingDate, ...data } = input;
        const updateData: any = { ...data };
        if (loadingDate) updateData.loadingDate = new Date(loadingDate);
        // Log fee adjustment if totalCost changed and note provided
        const shipmentBefore = await getShipmentById(id);
        const feeChanged = input.totalCost !== undefined && shipmentBefore && Number(shipmentBefore.totalCost) !== input.totalCost;
        // Save originalFee only on first adjustment (if not already set)
        if (feeChanged && shipmentBefore && !shipmentBefore.originalFee) {
          updateData.originalFee = Number(shipmentBefore.totalCost || 0);
        }

        const shipment = await getShipmentById(id);
        if (shipment && input.status && SHIPMENT_STATUS_MESSAGES[input.status]) {
          // In-app notification
          await createNotification({
            userId: shipment.userId,
            title: "集運單狀態更新",
            message: `${SHIPMENT_STATUS_MESSAGES[input.status]}（${shipment.shipmentNo}）`,
            type: "SHIPMENT",
            link: "/dashboard/shipments",
          });
          // LINE push notification if user has LINE linked
          try {
            const userRecord = await getUserById(shipment.userId);
            if (userRecord?.lineUserId) {
              const eventKey = `status_${input.status.toLowerCase()}` as any;
              const lineMsg = `【小跑豬家具專線】集運單狀態更新\n\n集運單編號：${shipment.shipmentNo}\n狀態：${SHIPMENT_STATUS_LABELS[input.status] || input.status}\n\n${SHIPMENT_STATUS_MESSAGES[input.status]}\n\n請登入系統查看詳情。`;
              await sendLinePush({ lineUserId: userRecord.lineUserId, message: lineMsg, event: eventKey });
            }
          } catch (lineErr) {
            logger.error("LINE Push", "Status change notification failed", lineErr);
          }
        }

        await updateShipment(id, updateData);

        // Notify user if fee was changed
        if (feeChanged && shipmentBefore) {
          const oldFee = Number(shipmentBefore.totalCost || 0);
          const newFee = input.totalCost!;
          const noteText = input.feeAdjustNote ? `（備註：${input.feeAdjustNote}）` : "";
          await createNotification({
            userId: shipmentBefore.userId,
            title: "集運單費用已調整",
            message: `您的集運單 ${shipmentBefore.shipmentNo} 費用已由 NT$${oldFee.toLocaleString()} 調整為 NT$${newFee.toLocaleString()}${noteText}`,
            type: "SHIPMENT",
            link: "/dashboard/shipments",
          });
          // Also send LINE push notification if user has LINE linked
          try {
            const userRecord = await getUserById(shipmentBefore.userId);
            if (userRecord?.lineUserId) {
              const lineMsg = `【小跑豬家具專線】集運單費用調整通知\n集運單：${shipmentBefore.shipmentNo}\n原始費用：NT$${oldFee.toLocaleString()}\n調整後費用：NT$${newFee.toLocaleString()}${noteText}\n請登入系統查看詳情。`;
              await sendLinePush({ lineUserId: userRecord.lineUserId, message: lineMsg, event: "fee_adjusted" });
            }
          } catch (lineErr) {
            logger.error("LINE Push", "Fee adjustment notification failed", lineErr);
          }
          await createActivityLog({
            action: "ADJUST_SHIPMENT_FEE",
            targetId: String(id),
            details: JSON.stringify({ shipmentNo: shipmentBefore.shipmentNo, oldFee, newFee, note: input.feeAdjustNote }),
            userId: ctx.user.id,
            userEmail: ctx.user.email ?? "",
          });
        }

        // When admin cancels a shipment, release packages back to RECEIVED
        if (input.status === "CANCELLED" && shipment) {
          const pkgs = await getShipmentPackages(id);
          for (const pkg of pkgs) {
            await updatePackage(pkg.id, { shipmentId: null, status: "RECEIVED" } as any);
          }
          // Refund to wallet regardless of payment method (WALLET or TRANSFER)
          if (shipment.totalCost && Number(shipment.totalCost) > 0) {
            const wallet = await getOrCreateWallet(shipment.userId);
            const refundNote = shipment.paymentProof === "WALLET_PAY"
              ? `管理員取消集運單退款: ${shipment.shipmentNo}`
              : `管理員取消集運單退款（轉帳退入錢包）: ${shipment.shipmentNo}`;
            await atomicAddBalance(wallet.id, String(shipment.totalCost));
            await createTransaction({
              walletId: wallet.id,
              type: "REFUND",
              amount: String(shipment.totalCost),
              balanceBefore: wallet.balance,
              balanceAfter: String(Number(wallet.balance) + Number(shipment.totalCost)),
              description: refundNote,
              status: "COMPLETED",
            });
          }
          // Refund points if used
          const pointsUsed = parseFloat(shipment.pointsUsed as string) || 0;
          if (pointsUsed > 0) {
            const wallet = await getOrCreateWallet(shipment.userId);
            await atomicAddPoints(wallet.id, String(pointsUsed));
            await createTransaction({
              walletId: wallet.id,
              type: "POINTS_EARN",
              amount: "0",
              pointsChange: pointsUsed,
              balanceBefore: wallet.points,
              balanceAfter: String(Number(wallet.points) + pointsUsed),
              description: `管理員取消集運單退還積分: ${shipment.shipmentNo}`,
              status: "COMPLETED",
            });
          }
        }

        // When shipment status changes to PENDING (審核通過), trigger auto invoice issuance
        // Guard: only trigger if previous status was AWAITING_REVIEW (payment proof submitted and under review)
        // Note: Admin approval sets status to PENDING (not PROCESSING)
        if (input.status === "PENDING" && shipment && shipmentBefore?.status === "AWAITING_REVIEW") {
          const payMethod = (shipment as any).paymentMethod || "";
          // Only issue invoice for non-wallet payments (wallet topup already issued invoice at topup time)
          if (payMethod !== "WALLET") {
            autoIssueShipmentInvoice({
              userId: shipment.userId,
              shipmentId: shipment.id,
              shipmentNo: (shipment as any).shipmentNo ?? "",
              amount: Math.abs(Number((shipment as any).totalCost || 0)),
              paymentMethod: payMethod,
            }).catch(err => logger.error("AutoInvoice", "SHIPMENT updateStatus PENDING 審核通過自動開立失敗", err));
          }
        }

        // When shipment is DELIVERED, trigger referral reward (pointsPerShipment) for referrer
        // Guard: only trigger if the previous status was NOT already DELIVERED (prevent duplicate rewards on re-save)
        if (input.status === "DELIVERED" && shipment && shipmentBefore?.status !== "DELIVERED") {
          try {
            const shipmentUser = await getUserById(shipment.userId);
            if (shipmentUser?.referrerId) {
              // Get member_config for pointsPerShipment setting
              const memberConfigSetting = await getSettingByKey("member_config");
              let memberConfig: any = {};
              if (memberConfigSetting?.value) {
                try { memberConfig = typeof memberConfigSetting.value === "string" ? JSON.parse(memberConfigSetting.value) : memberConfigSetting.value; } catch {}
              }
              const pointsPerShipment = Number(memberConfig.pointsPerShipment) || 0;
              if (pointsPerShipment > 0) {
                const referrer = await getUserById(shipmentUser.referrerId);
                if (referrer) {
                  // Check monthly cap if configured
                  const monthlyMax = Number(memberConfig.monthlyMaxPoints) || 0;
                  let canGiveReward = true;
                  if (monthlyMax > 0) {
                    const thisMonth = new Date();
                    const monthStart = new Date(thisMonth.getFullYear(), thisMonth.getMonth(), 1);
                    const monthlyRewards = await listReferralRewards(referrer.id, "referrer");
                    const shipmentRewardsThisMonth = monthlyRewards.filter((r: any) =>
                      r.rewardType === "shipment" && r.referredId === shipmentUser.id && new Date(r.createdAt) >= monthStart
                    );
                    const totalThisMonth = shipmentRewardsThisMonth.reduce((sum: number, r: any) => sum + Number(r.points || 0), 0);
                    if (totalThisMonth >= monthlyMax) canGiveReward = false;
                  }
                  if (canGiveReward) {
                    await createReferralReward({
                      referrerId: referrer.id,
                      referredId: shipmentUser.id,
                      rewardType: "shipment",
                      points: String(pointsPerShipment),
                      status: "credited",
                    });
                    const referrerWallet = await getOrCreateWallet(referrer.id);
                    const pointsBefore = referrerWallet.points;
                    await atomicAddPoints(referrerWallet.id, String(pointsPerShipment));
                    await createTransaction({
                      walletId: referrerWallet.id,
                      type: "POINTS_EARN",
                      amount: String(pointsPerShipment),
                      balanceBefore: pointsBefore,
                      balanceAfter: String(Number(pointsBefore) + pointsPerShipment),
                      description: `推薦好友集運完成獎勵 (${shipmentUser.name || shipmentUser.memberNo || ""} - ${shipment.shipmentNo})`,
                      status: "COMPLETED",
                    });
                    // Notify referrer
                    await createNotification({
                      userId: referrer.id,
                      title: "推薦好友集運獎勵",
                      message: `您推薦的好友 ${shipmentUser.name || ""} 集運單已送達，您獲得 ${pointsPerShipment} 積分獎勵！`,
                      type: "REWARD",
                      link: "/dashboard/referral",
                    });
                    // LINE push if referrer has LINE linked
                    if (referrer.lineUserId) {
                      sendLinePush({
                        lineUserId: referrer.lineUserId,
                        message: `【推薦好友集運獎勵】\n\n您推薦的好友 ${shipmentUser.name || ""} 集運單已送達！\n\n獎勵積分：+${pointsPerShipment} 點\n\n感謝您的推薦，繼續推薦好友可獲得更多獎勵！`,
                        event: "status_delivered",
                        userId: referrer.id,
                      }).catch(err => logger.error("LINE Push", "Referral reward push failed", err));
                    }
                  }
                }
              }
            }
          } catch (referralErr) {
            logger.error("Referral", "DELIVERED reward trigger failed", referralErr);
          }
        }
        await createActivityLog({ action: "UPDATE_SHIPMENT_STATUS", targetId: String(id), details: JSON.stringify(input), userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
        return { success: true };
      }),
    reject: adminProcedure
      .input(z.object({
        id: z.number(),
        returnReason: z.string().min(1, "請填寫退回原因"),
      }))
      .mutation(async ({ ctx, input }) => {
        const shipment = await getShipmentById(input.id);
        if (!shipment) throw new TRPCError({ code: "NOT_FOUND", message: "集運單不存在" });
        if (!["AWAITING_REVIEW", "PROCESSING", "PENDING"].includes(shipment.status)) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "此狀態的集運單無法退回" });
        }

        // 1. Refund to wallet regardless of payment method (WALLET or TRANSFER)
        // If paid by transfer, refund goes to wallet as store credit
        if (shipment.totalCost && Number(shipment.totalCost) > 0) {
          const wallet = await getOrCreateWallet(shipment.userId);
          const refundNote = shipment.paymentProof === "WALLET_PAY"
            ? `集運單退回退款: ${shipment.shipmentNo}`
            : `集運單退回退款（轉帳退入錢包）: ${shipment.shipmentNo}`;
          await atomicAddBalance(wallet.id, String(shipment.totalCost));
          await createTransaction({
            walletId: wallet.id,
            type: "REFUND",
            amount: String(shipment.totalCost),
            balanceBefore: wallet.balance,
            balanceAfter: String(Number(wallet.balance) + Number(shipment.totalCost)),
            description: refundNote,
            status: "COMPLETED",
          });
        }

        // 2. Refund points if used
        const pointsUsed = parseFloat(shipment.pointsUsed as string) || 0;
        if (pointsUsed > 0) {
          const wallet = await getOrCreateWallet(shipment.userId);
          await atomicAddPoints(wallet.id, String(pointsUsed));
          await createTransaction({
            walletId: wallet.id,
            type: "POINTS_EARN",
            amount: "0",
            pointsChange: pointsUsed,
            balanceBefore: wallet.points,
            balanceAfter: String(Number(wallet.points) + pointsUsed),
            description: `集運單退回退還積分: ${shipment.shipmentNo}`,
            status: "COMPLETED",
          });
        }

        // 3. Update shipment status to RETURNED
        await updateShipment(input.id, {
          status: "RETURNED",
          returnReason: input.returnReason,
          adminNote: `退回原因: ${input.returnReason}`,
        } as any);

        // 4. Release packages back to ARRIVED
        const pkgs = await getShipmentPackages(input.id);
        for (const pkg of pkgs) {
          await updatePackage(pkg.id, { shipmentId: null, status: "RECEIVED" } as any);
        }

        // 5. Notify user
        await createNotification({
          userId: shipment.userId,
          title: "集運單已退回",
          message: `您的集運單 ${shipment.shipmentNo} 已被退回，原因：${input.returnReason}。包裹已退回您的包裹清單，費用已退還。`,
          type: "SHIPMENT",
        });

        await createActivityLog({ action: "REJECT_SHIPMENT", targetId: String(input.id), details: JSON.stringify({ reason: input.returnReason }), userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
        return { success: true };
      }),
    delete: adminProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        const shipment = await getShipmentById(input.id);
        if (!shipment) throw new TRPCError({ code: "NOT_FOUND", message: "集運單不存在" });
        // Only allow deleting CANCELLED, RETURNED, or pre-payment statuses
        if (!["CANCELLED", "RETURNED", "PENDING_PAYMENT", "AWAITING_REVIEW", "PENDING"].includes(shipment.status)) {
          throw new TRPCError({ code: "BAD_REQUEST", message: `無法刪除狀態為「${shipment.status}」的集運單，只能刪除已取消、已退回或付款前的集運單` });
        }
        // Release packages and refund if pre-payment status
        if (["PENDING_PAYMENT", "AWAITING_REVIEW", "PENDING"].includes(shipment.status)) {
          if (shipment.totalCost && Number(shipment.totalCost) > 0) {
            const wallet = await getOrCreateWallet(shipment.userId);
            const refundNote = shipment.paymentProof === "WALLET_PAY"
              ? `管理員刪除集運單退款: ${shipment.shipmentNo}`
              : `管理員刪除集運單退款（轉帳退入錢包）: ${shipment.shipmentNo}`;
            await atomicAddBalance(wallet.id, String(shipment.totalCost));
            await createTransaction({
              walletId: wallet.id, type: "REFUND", amount: String(shipment.totalCost),
              balanceBefore: wallet.balance,
              balanceAfter: String(Number(wallet.balance) + Number(shipment.totalCost)),
              description: refundNote, status: "COMPLETED",
            });
          }
          const pointsUsed = parseFloat(shipment.pointsUsed as string) || 0;
          if (pointsUsed > 0) {
            const wallet = await getOrCreateWallet(shipment.userId);
            await atomicAddPoints(wallet.id, String(pointsUsed));
            await createTransaction({
              walletId: wallet.id, type: "POINTS_EARN", amount: "0", pointsChange: pointsUsed,
              balanceBefore: wallet.points,
              balanceAfter: String(Number(wallet.points) + pointsUsed),
              description: `管理員刪除集運單退還積分: ${shipment.shipmentNo}`, status: "COMPLETED",
            });
          }
        }
        // Release all packages
        const pkgs = await getShipmentPackages(input.id);
        for (const pkg of pkgs) {
          await updatePackage(pkg.id, { shipmentId: null, status: "RECEIVED" } as any);
        }
        // Actually delete from database
        await deleteShipment(input.id);
        await createActivityLog({ action: "DELETE_SHIPMENT", targetId: String(input.id), details: JSON.stringify({ shipmentNo: shipment.shipmentNo, status: shipment.status, userId: shipment.userId }), userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
        return { success: true };
      }),
    batchDelete: adminProcedure
      .input(z.object({ ids: z.array(z.number()).min(1).max(50) }))
      .mutation(async ({ ctx, input }) => {
        let deleted = 0;
        const skipped: number[] = [];
        for (const id of input.ids) {
          const shipment = await getShipmentById(id);
          if (!shipment) { skipped.push(id); continue; }
          // Only allow deleting CANCELLED, RETURNED, or pre-payment statuses
          if (!["CANCELLED", "RETURNED", "PENDING_PAYMENT", "AWAITING_REVIEW", "PENDING"].includes(shipment.status)) {
            skipped.push(id);
            continue;
          }
          // If not already cancelled/returned, release packages and refund
          if (["PENDING_PAYMENT", "AWAITING_REVIEW", "PENDING"].includes(shipment.status)) {
            // Refund to wallet regardless of payment method (WALLET or TRANSFER)
            if (shipment.totalCost && Number(shipment.totalCost) > 0) {
              const wallet = await getOrCreateWallet(shipment.userId);
              const refundNote = shipment.paymentProof === "WALLET_PAY"
                ? `管理員刪除集運單退款: ${shipment.shipmentNo}`
                : `管理員刪除集運單退款（轉帳退入錢包）: ${shipment.shipmentNo}`;
              await atomicAddBalance(wallet.id, String(shipment.totalCost));
              await createTransaction({
                walletId: wallet.id,
                type: "REFUND",
                amount: String(shipment.totalCost),
                balanceBefore: wallet.balance,
                balanceAfter: String(Number(wallet.balance) + Number(shipment.totalCost)),
                description: refundNote,
                status: "COMPLETED",
              });
            }
            // Refund points
            const pointsUsed = parseFloat(shipment.pointsUsed as string) || 0;
            if (pointsUsed > 0) {
              const wallet = await getOrCreateWallet(shipment.userId);
              await atomicAddPoints(wallet.id, String(pointsUsed));
              await createTransaction({
                walletId: wallet.id,
                type: "POINTS_EARN",
                amount: "0",
                pointsChange: pointsUsed,
                balanceBefore: wallet.points,
                balanceAfter: String(Number(wallet.points) + pointsUsed),
                description: `管理員刪除集運單退還積分: ${shipment.shipmentNo}`,
                status: "COMPLETED",
              });
            }
            // Release packages
            const pkgs = await getShipmentPackages(id);
            for (const pkg of pkgs) {
              await updatePackage(pkg.id, { shipmentId: null, status: "RECEIVED" } as any);
            }
          }
          // Actually delete the shipment from database
          await deleteShipment(id);
          deleted++;
        }
        await createActivityLog({ action: "BATCH_DELETE_SHIPMENTS", targetId: input.ids.join(","), details: JSON.stringify({ deleted, skipped: skipped.length }), userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
        return { success: true, deleted, skipped: skipped.length };
      }),
    export: adminProcedure
      .input(z.object({
        status: z.string().optional(),
        search: z.string().optional(),
        dateFrom: z.string().optional(),
        dateTo: z.string().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        const opts: any = {};
        if (input.status) opts.status = input.status;
        if (input.search) opts.search = input.search;
        if (input.dateFrom) opts.dateFrom = new Date(input.dateFrom);
        if (input.dateTo) opts.dateTo = new Date(input.dateTo);
        const data = await exportAllShipments(opts);

        const STATUS_MAP: Record<string, string> = {
          PENDING_PAYMENT: "待付款", AWAITING_REVIEW: "待審核", PENDING: "待處理",
          PROCESSING: "處理中", SHIPPED: "已出貨", DELIVERED: "已送達",
          CANCELLED: "已取消", RETURNED: "已退回",
        };

        const rows = data.map(s => ({
          "集運單號": s.shipmentNo ?? "",
          "收件人": s.recipientName,
          "電話": s.phone,
          "地址": s.shippingAddress,
          "身分證字號": s.idNumber,
          "統一編號": s.taxId ?? "",
          "發票抬頭": s.invoiceTitle ?? "",
          "狀態": STATUS_MAP[s.status] ?? s.status,
          "費用": s.totalCost ?? 0,
          "總重量(kg)": s.totalWeight ?? 0,
          "總材積(CBM)": s.totalCbm ?? 0,
          "總才數": s.totalCai ?? 0,
          "包裹數": s.packageCount ?? 0,
          "國內物流單號": s.trackingNumberTW ?? "",
          "運送方式": s.carrierType ?? "",
          "配送地區": s.deliveryLocationName ?? "",
          "配送費率": s.deliveryLocationRate ?? 0,
          "付款方式": s.paymentMethod ?? "",
          "使用積分": s.pointsUsed ?? "0",
          "積分折抵": s.pointsDiscount ?? "0",
          "發票號碼": s.invoiceNumber ?? "",
          "發票日期": s.invoiceDate ? new Date(s.invoiceDate).toLocaleDateString("zh-TW") : "",
          "裝貨日期": s.loadingDate ? new Date(s.loadingDate).toLocaleDateString("zh-TW") : "",
          "備註": s.note ?? "",
          "管理員備註": s.adminNote ?? "",
          "建立時間": s.createdAt ? new Date(s.createdAt).toLocaleString("zh-TW") : "",
        }));

        const wb = XLSX.utils.book_new();
        const ws = XLSX.utils.json_to_sheet(rows);
        // Set column widths
        ws["!cols"] = [
          { wch: 18 }, { wch: 10 }, { wch: 14 }, { wch: 30 }, { wch: 12 },
          { wch: 12 }, { wch: 16 }, { wch: 8 }, { wch: 10 }, { wch: 10 },
          { wch: 10 }, { wch: 10 }, { wch: 8 }, { wch: 18 }, { wch: 10 },
          { wch: 10 }, { wch: 8 }, { wch: 10 }, { wch: 8 }, { wch: 8 },
          { wch: 14 }, { wch: 12 }, { wch: 12 }, { wch: 20 }, { wch: 20 },
          { wch: 18 },
        ];
        XLSX.utils.book_append_sheet(wb, ws, "集運單");
        const buf = XLSX.write(wb, { type: "base64", bookType: "xlsx" });

        await createActivityLog({ action: "EXPORT_SHIPMENTS", targetId: "-", details: JSON.stringify({ count: rows.length, filters: input }), userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
        return { base64: buf, filename: `集運單匯出_${new Date().toISOString().slice(0, 10)}.xlsx`, count: rows.length };
      }),
    batchApprove: adminProcedure
      .input(z.object({ ids: z.array(z.number()).min(1).max(200) }))
      .mutation(async ({ ctx, input }) => {
        let approved = 0, skipped = 0;
        for (const id of input.ids) {
          const shipment = await getShipmentById(id);
          if (!shipment || shipment.status !== "AWAITING_REVIEW") { skipped++; continue; }
          await updateShipment(id, { status: "PENDING" } as any);
          await createNotification({
            userId: shipment.userId,
            title: "集運單審核通過",
            message: `您的集運單已審核通過，正在安排處理（${shipment.shipmentNo}）`,
            type: "SHIPMENT",
          });
          // Auto-issue invoice for non-wallet payments
          const payMethod = (shipment as any).paymentMethod || "";
          if (payMethod !== "WALLET") {
            autoIssueShipmentInvoice({
              userId: shipment.userId,
              shipmentId: shipment.id,
              shipmentNo: (shipment as any).shipmentNo ?? "",
              amount: Math.abs(Number((shipment as any).totalCost || 0)),
              paymentMethod: payMethod,
            }).catch(err => logger.error("AutoInvoice", `batchApprove 自動開立失敗 id=${id}`, err));
          }
          approved++;
        }
        await createActivityLog({ action: "BATCH_APPROVE_SHIPMENTS", targetId: input.ids.join(","), details: JSON.stringify({ approved, skipped }), userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
        return { success: true, approved, skipped };
      }),
    batchUpdateStatus: adminProcedure
      .input(z.object({
        ids: z.array(z.number()).min(1).max(200),
        status: z.enum(["PENDING", "PROCESSING", "SHIPPED", "DELIVERED", "CANCELLED"]),
      }))
      .mutation(async ({ ctx, input }) => {
        let updated = 0;
        const skipped: number[] = [];
        // Process all shipments in parallel for LINE push; DB updates are sequential to avoid lock contention
        const tasks = input.ids.map(async (id) => {
          const shipment = await getShipmentById(id);
          if (!shipment) { skipped.push(id); return; }
          await updateShipment(id, { status: input.status } as any);
          updated++;
          // In-app notification
          await createNotification({
            userId: shipment.userId,
            title: "集運單狀態更新",
            message: `${SHIPMENT_STATUS_MESSAGES[input.status] ?? input.status}（${shipment.shipmentNo}）`,
            type: "SHIPMENT",
            link: "/dashboard/shipments",
          });
          // LINE push (fire-and-forget, non-blocking)
          const userRecord = await getUserById(shipment.userId);
          if (userRecord?.lineUserId) {
            const lineMsg = `【小跑豬家具專線】集運單狀態更新\n\n集運單編號：${shipment.shipmentNo}\n狀態：${SHIPMENT_STATUS_LABELS[input.status] || input.status}\n\n${SHIPMENT_STATUS_MESSAGES[input.status] ?? ""}\n\n請登入系統查看詳情。`;
            sendLinePush({ lineUserId: userRecord.lineUserId, message: lineMsg, event: `status_${input.status.toLowerCase()}` as any })
              .catch(err => logger.error("LINE Push", "Batch status notification failed", err));
          }
        });
        await Promise.all(tasks);
        await createActivityLog({ action: "BATCH_UPDATE_SHIPMENT_STATUS", targetId: input.ids.join(","), details: JSON.stringify({ ids: input.ids, status: input.status, updated, skipped: skipped.length }), userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
        return { success: true, updated, skipped: skipped.length };
      }),
    sendOverdueReminders: adminProcedure
      .input(z.object({ overdueDays: z.number().min(1).max(30).default(3) }))
      .mutation(async ({ ctx, input }) => {
        const channelToken = await getSettingByKey("line_channel_access_token");
        if (!channelToken?.value) throw new TRPCError({ code: "BAD_REQUEST", message: "LINE Channel Access Token 尚未設定" });
        const cutoffDate = new Date();
        cutoffDate.setDate(cutoffDate.getDate() - input.overdueDays);
        // Find PENDING_PAYMENT shipments older than overdueDays
        const overdueShipments = await listAllShipments({ page: 1, limit: 500, status: "PENDING_PAYMENT" });
        const overdue = overdueShipments.data.filter((s: any) => new Date(s.updatedAt) < cutoffDate);
        let sent = 0, failed = 0;
        // LINE push in parallel (concurrent HTTP requests instead of serial)
        const results = await Promise.allSettled(overdue.map(async (s: any) => {
          const userRecord = await getUserById(s.userId);
          if (!userRecord?.lineUserId) throw new Error("no_line");
          const res = await fetch("https://api.line.me/v2/bot/message/push", {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${channelToken.value}` },
            body: JSON.stringify({
              to: userRecord.lineUserId,
              messages: [{ type: "text", text: `【小跑豬家具專線】付款提醒\n您的集運單 ${s.shipmentNo} 已等候付款 ${input.overdueDays} 天，請盡早上傳付款憑證以完成審核。\n如有問題請聯繫客服，謝謝。` }],
            }),
          });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
        }));
        for (const r of results) {
          if (r.status === "fulfilled") sent++; else failed++;
        }
        await createActivityLog({ action: "SEND_OVERDUE_REMINDERS", targetId: "-", details: JSON.stringify({ overdueDays: input.overdueDays, total: overdue.length, sent, failed }), userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
        return { success: true, total: overdue.length, sent, failed };
      }),
  }),
  transactions: router({
    list: adminProcedure
      .input(z.object({ page: z.number().min(1).default(1), limit: z.number().min(1).max(100).default(20), status: z.string().optional(), type: z.string().optional(), search: z.string().optional() }))
      .query(({ input }) => listAllTransactions(input)),
    approve: adminProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        const tx = await getTransactionById(input.id);
        if (!tx) throw new TRPCError({ code: "NOT_FOUND", message: "交易記錄不存在" });
        if (tx.status !== "PENDING") throw new TRPCError({ code: "BAD_REQUEST", message: `交易狀態為 ${tx.status}，無法核准` });

        // 如果是提現交易，使用原子扣款確保餘額安全
        if (tx.type === "WITHDRAWAL") {
          const absAmount = Math.abs(tx.amount).toFixed(2);
          const updated = await atomicDeductBalance(tx.walletId, absAmount);
          if (!updated) {
            throw new TRPCError({ code: "BAD_REQUEST", message: "用戶錢包餘額不足，無法核准提現" });
          }
        }

        // 如果是儲值交易，審核通過後增加錢包餘額
        if (tx.type === "DEPOSIT") {
          const absAmount = Math.abs(tx.amount).toFixed(2);
          const updated = await atomicAddBalance(tx.walletId, absAmount);
          if (!updated) {
            throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "錢包餘額更新失敗，請重試" });
          }
        }

        await updateTransaction(input.id, { status: "APPROVED" });
        await createActivityLog({ action: "APPROVE_TRANSACTION", targetId: String(input.id), details: `type:${tx.type} amount:${tx.amount}`, userId: ctx.user.id, userEmail: ctx.user.email ?? "" });

        // 自動開立儲值發票（fire-and-forget，不影響主流程）
        if (tx.type === "DEPOSIT") {
          const wallet = await getWalletById(tx.walletId);
          if (wallet?.userId) {
            autoIssueTopupInvoice({
              userId: wallet.userId,
              amount: Math.abs(Number(tx.amount)),
              orderId: `TOPUP-${input.id}`,
              // 將儲值申請時填寫的統編/抬頭傳入，優先於會員預設
              overrideTaxId: tx.taxId ?? undefined,
              overrideInvoiceTitle: tx.invoiceTitle ?? undefined,
            }).catch(err => logger.error("AutoInvoice", "DEPOSIT 自動開立失敗", err));
          }
        }

        // Send notification to user based on transaction type
        if (tx.type === "DEPOSIT" || tx.type === "WITHDRAWAL") {
          const wallet = await getWalletById(tx.walletId);
          if (wallet) {
            if (tx.type === "DEPOSIT") {
              await createNotification({
                userId: wallet.userId,
                title: "儲値審核通過",
                message: `您的儲値申請 NT$${Number(tx.amount).toLocaleString()} 已審核通過，目前錢包餘額為 NT$${Number(wallet.balance).toLocaleString()}。`,
                type: "wallet",
                link: "/dashboard/wallet",
              });
              // LINE push for deposit approval
              try {
                const userRecord = await getUserById(wallet.userId);
                if (userRecord?.lineUserId) {
                  const lineMsg = `【小跑豬家具專線】儲值審核通過\n\n您的儲值申請 NT$${Number(tx.amount).toLocaleString()} 已審核通過。\n目前錢包餘額：NT$${Number(wallet.balance).toLocaleString()}\n\n請登入系統查看詳情。`;
                  await sendLinePush({ lineUserId: userRecord.lineUserId, message: lineMsg, event: "deposit_approved" });
                }
              } catch (lineErr) {
                logger.error("LINE Push", "Deposit approval notification failed", lineErr);
              }
            } else {
              await createNotification({
                userId: wallet.userId,
                title: "提款申請已核准",
                message: `您的提款申請 NT$${Math.abs(Number(tx.amount)).toLocaleString()} 已核准處理。`,
                type: "wallet",
                link: "/dashboard/wallet",
              });
            }
          }
        }

        return { success: true };
      }),
    reject: adminProcedure
      .input(z.object({ id: z.number(), reason: z.string().optional() }))
      .mutation(async ({ ctx, input }) => {
        const tx = await getTransactionById(input.id);
        if (!tx) throw new TRPCError({ code: "NOT_FOUND", message: "交易記錄不存在" });
        if (tx.status !== "PENDING") throw new TRPCError({ code: "BAD_REQUEST", message: `交易狀態為 ${tx.status}，無法拒絕` });

        await updateTransaction(input.id, { status: "REJECTED", note: input.reason });
        await createActivityLog({ action: "REJECT_TRANSACTION", targetId: String(input.id), details: input.reason, userId: ctx.user.id, userEmail: ctx.user.email ?? "" });

        // Send notification to user based on transaction type
        if (tx.type === "DEPOSIT" || tx.type === "WITHDRAWAL") {
          const wallet = await getWalletById(tx.walletId);
          if (wallet) {
            if (tx.type === "DEPOSIT") {
              const reasonText = input.reason ? `原因：${input.reason}` : "請聯絡客服了解詳情。";
              await createNotification({
                userId: wallet.userId,
                title: "儲値審核未通過",
                message: `您的儲値申請 NT$${Number(tx.amount).toLocaleString()} 審核未通過。${reasonText}`,
                type: "wallet",
                link: "/dashboard/wallet",
              });
              // LINE push for deposit rejection
              try {
                const userRecord = await getUserById(wallet.userId);
                if (userRecord?.lineUserId) {
                  const lineMsg = `【小跑豬家具專線】儲值審核未通過\n\n您的儲值申請 NT$${Number(tx.amount).toLocaleString()} 審核未通過。\n${reasonText}\n\n請登入系統查看詳情。`;
                  await sendLinePush({ lineUserId: userRecord.lineUserId, message: lineMsg, event: "deposit_rejected" });
                }
              } catch (lineErr) {
                logger.error("LINE Push", "Deposit rejection notification failed", lineErr);
              }
            } else {
              const reasonText = input.reason ? `原因：${input.reason}` : "";
              await createNotification({
                userId: wallet.userId,
                title: "提款申請未通過",
                message: `您的提款申請 NT$${Math.abs(Number(tx.amount)).toLocaleString()} 未通過審核。${reasonText}`,
                type: "wallet",
                link: "/dashboard/wallet",
              });
            }
          }
        }

        return { success: true };
      }),
  }),

  settings: router({
    list: adminProcedure
      .input(z.object({ category: z.string().optional() }))
      .query(({ input }) => listSettings(input.category)),
    get: adminProcedure
      .input(z.object({ key: z.string() }))
      .query(({ input }) => getSettingByKey(input.key)),
    upsert: adminProcedure
      .input(z.object({
        key: z.string().min(1),
        value: z.any(),
        category: z.string().optional(),
        group: z.string().optional(),
        type: z.string().optional(),
        description: z.string().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        const { key, value, ...opts } = input;
        await upsertSetting(key, value, opts);
        await createActivityLog({ action: "UPDATE_SETTING", targetId: key, details: JSON.stringify(value), userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
        return { success: true };
      }),
    getDisclaimer: adminProcedure
      .query(async () => {
        const raw = await getSettingByKey("disclaimer_clauses");
        if (!raw) return { clauses: DEFAULT_DISCLAIMER_CLAUSES };
        const val = typeof raw === "string" ? JSON.parse(raw) : raw;
        return { clauses: Array.isArray(val) ? val : DEFAULT_DISCLAIMER_CLAUSES };
      }),
    upsertDisclaimer: adminProcedure
      .input(z.object({
        clauses: z.array(z.object({
          num: z.number(),
          text: z.string().min(1),
        })).min(1),
      }))
      .mutation(async ({ ctx, input }) => {
        await upsertSetting("disclaimer_clauses", input.clauses, { category: "legal", description: "集運單免責聲明條款" });
        await createActivityLog({ action: "UPDATE_SETTING", targetId: "disclaimer_clauses", details: `更新免責聲明，共 ${input.clauses.length} 條`, userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
        return { success: true };
      }),
    testEmail: adminProcedure
      .input(z.object({ to: z.string().email() }))
      .mutation(async ({ input }) => {
        const ok = await sendEmail({
          to: input.to,
          subject: "【小跑豬家具專線】SMTP 測試信件",
          html: `<div style="font-family:sans-serif;max-width:480px;margin:auto;padding:24px">
            <h2 style="color:#e67e22">✅ SMTP 設定測試成功</h2>
            <p>此信件由系統自動發送，用於確認 SMTP 設定是否正確。</p>
            <p>若您收到此信，代表 SMTP 設定已完成，系統可正常寄送郵件。</p>
            <hr style="border:none;border-top:1px solid #eee;margin:16px 0"/>
            <p style="color:#999;font-size:12px">小跑豬家具專線 · 系統自動發送，請勿回覆</p>
          </div>`,
        });
        if (!ok) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "SMTP 設定有誤或伺服器連線失敗，請確認設定後再試。" });
        return { success: true };
      }),
  }),

  news: router({
    list: adminProcedure
      .input(z.object({ page: z.number().min(1).default(1), limit: z.number().min(1).max(100).default(20) }))
      .query(({ input }) => listAllNews(input)),
    create: adminProcedure
      .input(z.object({ title: z.string().min(1), content: z.string().min(1), isImportant: z.boolean().default(false), isPublished: z.boolean().default(true) }))
      .mutation(async ({ input }) => { const id = await createNews(input); return { id }; }),
    update: adminProcedure
      .input(z.object({ id: z.number(), title: z.string().optional(), content: z.string().optional(), isImportant: z.boolean().optional(), isPublished: z.boolean().optional() }))
      .mutation(async ({ input }) => { const { id, ...data } = input; await updateNews(id, data); return { success: true }; }),
    delete: adminProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input }) => { await deleteNews(input.id); return { success: true }; }),
  }),

  faqs: router({
    list: adminProcedure.query(() => listAllFaqs()),
    upsert: adminProcedure
      .input(z.object({ id: z.number().optional(), question: z.string().min(1), answer: z.string().min(1), order: z.number().int().default(0), isActive: z.boolean().default(true) }))
      .mutation(async ({ input }) => { const id = await upsertFaq(input); return { id }; }),
    delete: adminProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input }) => { await deleteFaq(input.id); return { success: true }; }),
  }),

  staticContent: router({
    get: adminProcedure
      .input(z.object({ key: z.string() }))
      .query(({ input }) => getStaticContent(input.key)),
    upsert: adminProcedure
      .input(z.object({ key: z.string().min(1), title: z.string().min(1), content: z.string().min(1) }))
      .mutation(async ({ input }) => { await upsertStaticContent(input.key, input.title, input.content); return { success: true }; }),
  }),

  serviceItems: router({
    list: adminProcedure.query(() => listServiceItems()),
    upsert: adminProcedure
      .input(z.object({ id: z.number().optional(), name: z.string().min(1), price: z.number(), description: z.string().optional(), remark: z.string().optional(), isActive: z.boolean().default(true) }))
      .mutation(async ({ input }) => { const id = await upsertServiceItem(input); return { id }; }),
    delete: adminProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        await deleteServiceItem(input.id);
        await createActivityLog({ action: "DELETE_SERVICE_ITEM", targetId: String(input.id), userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
        return { success: true };
      }),
  }),

  furnitureOrders: router({
    list: adminProcedure
      .input(z.object({ page: z.number().min(1).default(1), limit: z.number().min(1).max(100).default(20), status: z.string().optional(), search: z.string().optional() }))
      .query(({ input }) => listAllFurnitureOrders(input)),
    update: adminProcedure
      .input(z.object({ id: z.number(), status: z.string().optional(), adminNote: z.string().optional(), quotedPrice: z.string().optional() }))
      .mutation(async ({ ctx, input }) => {
        const { id, ...data } = input;
        // P-01 Fix: use getFurnitureOrderById instead of limit:1000 scan
        const order = await getFurnitureOrderById(id);
        await updateFurnitureOrder(id, data);
        // Send LINE push if status changed
        if (input.status && order) {
          const userRecord = await getUserById(order.userId);
          if (userRecord?.lineUserId) {
            const statusLabel = FURNITURE_STATUS_LABELS[input.status] ?? input.status;
            const noteText = input.adminNote ? `\n\n管理員備註：${input.adminNote}` : "";
            const priceText = input.quotedPrice ? `\n報價：NT$${input.quotedPrice}` : "";
            await sendLinePush({
              lineUserId: userRecord.lineUserId,
              message: `【小跑豬家具專線】家具訂單狀態更新\n\n您的家具訂單已更新為「${statusLabel}」。${priceText}${noteText}\n\n如有問題請聯繫客服，謝謝。`,
              event: "furniture_status",
              userId: userRecord.id,
            });
          }
        }
        await createActivityLog({ action: "UPDATE_FURNITURE_ORDER", targetId: String(id), details: JSON.stringify(data), userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
        return { success: true };
      }),
  }),

  activityLogs: router({
    list: adminProcedure
      .input(z.object({
        page: z.number().min(1).default(1),
        limit: z.number().min(1).max(100).default(20),
        action: z.string().optional(),
        userId: z.number().optional(),
        startDate: z.date().optional(),
        endDate: z.date().optional(),
      }))
      .query(({ input }) => listActivityLogs(input)),
  }),

  lineBroadcast: router({
    list: adminProcedure
      .input(z.object({ page: z.number().min(1).default(1), limit: z.number().min(1).max(100).default(20), status: z.string().optional() }))
      .query(({ input }) => listLineBroadcasts(input)),
    getById: adminProcedure
      .input(z.object({ id: z.number() }))
      .query(({ input }) => getLineBroadcastById(input.id)),
    create: adminProcedure
      .input(z.object({
        title: z.string().min(1).max(256),
        message: z.string().min(1),
        imageUrl: z.string().optional(),
        targetType: z.enum(["all", "specific", "level"]).default("all"),
        targetFilter: z.any().optional(),
      }))
      .mutation(async ({ ctx, input }) => {
        const id = await createLineBroadcast({ ...input, sentBy: ctx.user.id });
        await createActivityLog({ action: "CREATE_LINE_BROADCAST", targetId: String(id), details: JSON.stringify(input), userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
        return { id };
      }),
    update: adminProcedure
      .input(z.object({ id: z.number(), title: z.string().optional(), message: z.string().optional(), imageUrl: z.string().optional(), targetType: z.enum(["all", "specific", "level"]).optional(), targetFilter: z.any().optional() }))
      .mutation(async ({ input }) => {
        const { id, ...data } = input;
        await updateLineBroadcast(id, data as any);
        return { success: true };
      }),
    delete: adminProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input }) => { await deleteLineBroadcast(input.id); return { success: true }; }),
    send: adminProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        const broadcast = await getLineBroadcastById(input.id);
        if (!broadcast) throw new TRPCError({ code: "NOT_FOUND", message: "推播不存在" });
        const channelToken = await getSettingByKey("line_channel_access_token");
        if (!channelToken?.value) throw new TRPCError({ code: "BAD_REQUEST", message: "LINE Channel Access Token 尚未設定" });
        // Get target users
        const linkedUsers = await getLineLinkedUsers();
        let targets = linkedUsers;
        if (broadcast.targetType === "level" && broadcast.targetFilter?.level) {
          targets = linkedUsers.filter(u => u.level === broadcast.targetFilter.level);
        }
        await updateLineBroadcast(input.id, { status: "sending" });
        const messageText = `${broadcast.title}\n\n${broadcast.message}`;
        // LINE broadcast in parallel (concurrent HTTP requests instead of serial)
        const pushResults = await Promise.allSettled(
          targets.filter(u => !!u.lineUserId).map(async (u) => {
            const res = await fetch("https://api.line.me/v2/bot/message/push", {
              method: "POST",
              headers: { "Content-Type": "application/json", Authorization: `Bearer ${channelToken.value}` },
              body: JSON.stringify({
                to: u.lineUserId,
                messages: [
                  { type: "text", text: messageText },
                  ...(broadcast.imageUrl ? [{ type: "image", originalContentUrl: broadcast.imageUrl, previewImageUrl: broadcast.imageUrl }] : []),
                ],
              }),
            });
            if (res.ok) {
              await writePushLog({ event: "broadcast" as any, lineUserId: u.lineUserId, userId: u.id, message: messageText, status: "sent" });
            } else {
              await writePushLog({ event: "broadcast" as any, lineUserId: u.lineUserId, userId: u.id, message: messageText, status: "failed", errorMessage: `HTTP ${res.status}` });
              throw new Error(`HTTP ${res.status}`);
            }
          })
        );
        const sentCount = pushResults.filter(r => r.status === "fulfilled").length;
        const failedCount = pushResults.filter(r => r.status === "rejected").length;
        await updateLineBroadcast(input.id, { status: "sent", sentCount, failedCount, sentAt: new Date() });
        await createActivityLog({ action: "SEND_LINE_BROADCAST", targetId: String(input.id), details: `sent:${sentCount},failed:${failedCount}`, userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
        return { sentCount, failedCount };
      }),
    linkedUsers: adminProcedure.query(() => getLineLinkedUsers()),
    // 發送測試推播給管理員自己（驗證 Logo 與格式）
    sendTest: adminProcedure
      .input(z.object({ lineUserId: z.string().min(1) }))
      .mutation(async ({ ctx, input }) => {
        const channelToken = await getSettingByKey("line_channel_access_token");
        if (!channelToken?.value) throw new TRPCError({ code: "BAD_REQUEST", message: "LINE Channel Access Token 尚未設定" });
        const now = new Date().toLocaleString("zh-TW", { timeZone: "Asia/Taipei" });
        const testMessage = `【測試推播】\n\n這是一則測試訊息，用於確認 LINE 推播格式與品牌 Logo 是否正確顯示。\n\n發送者：${ctx.user.name || ctx.user.email || "管理員"}\n時間：${now}`;
        const result = await sendLinePush({
          lineUserId: input.lineUserId,
          message: testMessage,
          event: "status_delivered",
          userId: ctx.user.id,
        });
        await createActivityLog({ action: "SEND_LINE_TEST", targetId: input.lineUserId, details: `result:${result}`, userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
        return { success: result };
      }),
  }),

  // 發票管理
  invoices: router({
    list: adminProcedure
      .input(z.object({ page: z.number().default(1), limit: z.number().default(20), status: z.string().optional(), search: z.string().optional() }))
      .query(({ input }) => listInvoices(input)),
    getById: adminProcedure
      .input(z.object({ id: z.number() }))
      .query(({ input }) => getInvoiceById(input.id)),
    stats: adminProcedure
      .query(() => getInvoiceStats()),
    allowances: adminProcedure
      .input(z.object({ invoiceId: z.number() }))
      .query(({ input }) => listInvoiceAllowances(input.invoiceId)),
    testConnection: adminProcedure
      .mutation(async () => {
        
        return testAmegoConnection();
      }),
    // 手動開立發票
    issue: adminProcedure
      .input(z.object({
        orderId: z.string().min(1),
        userId: z.number().optional(),
        shipmentId: z.number().optional(),
        buyerIdentifier: z.string().optional(),
        buyerName: z.string().optional(),
        buyerEmail: z.string().optional(),
        carrierType: z.string().optional(),
        carrierId: z.string().optional(),
        npoban: z.string().optional(),
        taxType: z.number().optional(),
        items: z.array(z.object({
          description: z.string(),
          quantity: z.number(),
          unitPrice: z.number(),
          amount: z.number(),
        })),
        mainRemark: z.string().optional(),
      }))
      .mutation(async ({ input, ctx }) => {
        
        const totalAmount = input.items.reduce((sum, item) => sum + item.amount, 0);
        const hasTaxId = !!input.buyerIdentifier && input.buyerIdentifier !== '0000000000';
        const taxAmount = hasTaxId ? totalAmount - Math.round(totalAmount / 1.05) : 0;
        const salesAmount = totalAmount - taxAmount;
        const result = await issueInvoice({
          orderId: input.orderId,
          buyerIdentifier: input.buyerIdentifier,
          buyerName: input.buyerName,
          buyerEmail: input.buyerEmail,
          carrierType: input.carrierType,
          carrierId1: input.carrierId,
          carrierId2: input.carrierId,
          npoban: input.npoban,
          taxType: input.taxType,
          items: input.items,
          mainRemark: input.mainRemark,
        });
        const isSuccess = isAmegoSuccess(result);
        const invoiceId = await createInvoice({
          orderId: input.orderId,
          userId: input.userId ?? ctx.user.id,
          shipmentId: input.shipmentId ?? null,
          invoiceNumber: isSuccess ? (result?.invoice_number ?? null) : null,
          invoiceDate: isSuccess ? new Date() : null,
          randomNumber: isSuccess ? (result?.random_number ?? null) : null,
          buyerIdentifier: input.buyerIdentifier || '0000000000',
          buyerName: input.buyerName || '消費者',
          buyerEmail: input.buyerEmail || null,
          carrierType: input.carrierType || null,
          carrierId: input.carrierId || null,
          npoban: input.npoban || null,
          salesAmount: String(salesAmount),
          taxAmount: String(taxAmount),
          totalAmount: String(totalAmount),
          items: input.items,
          status: isSuccess ? 'issued' : 'error',
          amegoResponse: result,
          errorMessage: isSuccess ? null : (result?.msg || JSON.stringify(result)),
        });
        await createActivityLog({ action: 'ISSUE_INVOICE', targetId: String(invoiceId), details: `orderId:${input.orderId} amount:${totalAmount}`, userId: ctx.user.id, userEmail: ctx.user.email ?? '' });
        if (!isSuccess) throw new TRPCError({ code: 'BAD_REQUEST', message: `發票開立失敗：${result?.msg || '光茂 API 回應異常'}` });
        return { success: true, invoiceId, invoiceNumber: result?.invoice_number };
      }),
    // 作廢發票（實際呼叫光茂 API）
    void: adminProcedure
      .input(z.object({ id: z.number(), reason: z.string() }))
      .mutation(async ({ input, ctx }) => {
        const invoice = await getInvoiceById(input.id);
        if (!invoice) throw new TRPCError({ code: 'NOT_FOUND', message: '發票不存在' });
        if (invoice.status === 'voided') throw new TRPCError({ code: 'BAD_REQUEST', message: '發票已經作廢' });
        if (!invoice.invoiceNumber) throw new TRPCError({ code: 'BAD_REQUEST', message: '發票編號不存在，無法作廢' });
        
        const result = await voidInvoice([invoice.invoiceNumber]);
        if (result?.code !== 0) {
          throw new TRPCError({ code: 'BAD_REQUEST', message: `作廢失敗：${result?.msg || '光茂 API 回應異常'}` });
        }
        await updateInvoice(input.id, { status: 'voided' as any, amegoResponse: result });
        await createActivityLog({ action: 'VOID_INVOICE', targetId: String(input.id), details: input.reason, userId: ctx.user.id, userEmail: ctx.user.email ?? '' });
        return { success: true };
      }),
    // 開立折讓（實際呼叫光茂 API）
    allowance: adminProcedure
      .input(z.object({
        invoiceId: z.number(),
        items: z.array(z.object({
          description: z.string(),
          quantity: z.number(),
          unitPrice: z.number(),
          amount: z.number(),
        })),
        reason: z.string(),
      }))
      .mutation(async ({ input, ctx }) => {
        const invoice = await getInvoiceById(input.invoiceId);
        if (!invoice) throw new TRPCError({ code: 'NOT_FOUND', message: '發票不存在' });
        if (invoice.status === 'voided') throw new TRPCError({ code: 'BAD_REQUEST', message: '已作廢發票無法開立折讓' });
        if (!invoice.invoiceNumber) throw new TRPCError({ code: 'BAD_REQUEST', message: '發票編號不存在，無法開立折讓' });
        
        const invoiceDateNum = invoice.invoiceDate
          ? parseInt(invoice.invoiceDate.toISOString().slice(0, 10).replace(/-/g, ''))
          : parseInt(new Date().toISOString().slice(0, 10).replace(/-/g, ''));
        const result = await issueAllowance({
          invoiceNumber: invoice.invoiceNumber,
          invoiceDate: invoiceDateNum,
          buyerIdentifier: invoice.buyerIdentifier ?? undefined,
          buyerName: invoice.buyerName ?? undefined,
          items: input.items,
        });
        const isSuccess = isAmegoAllowanceSuccess(result);
        const totalAmount = input.items.reduce((sum, item) => sum + item.amount, 0);
        await createInvoiceAllowance({
          invoiceId: input.invoiceId,
          invoiceNumber: invoice.invoiceNumber,
          allowanceNumber: isSuccess ? (getAllowanceNumber(result) ?? null) : null,
          amount: String(totalAmount),
          reason: input.reason,
          status: isSuccess ? 'issued' : 'error',
          amegoResponse: result,
        });
        if (isSuccess) {
          await updateInvoice(input.invoiceId, { status: 'allowance' as any });
        }
        await createActivityLog({ action: 'CREATE_ALLOWANCE', targetId: String(input.invoiceId), details: `amount:${totalAmount} reason:${input.reason}`, userId: ctx.user.id, userEmail: ctx.user.email ?? '' });
        if (!isSuccess) throw new TRPCError({ code: 'BAD_REQUEST', message: `折讓開立失敗：${result?.msg || '光茂 API 回應異常'}` });
        return { success: true, allowanceNumber: getAllowanceNumber(result) };
      }),
    // 重試失敗發票
    retry: adminProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input, ctx }) => {
        const invoice = await getInvoiceById(input.id);
        if (!invoice) throw new TRPCError({ code: 'NOT_FOUND', message: '發票不存在' });
        if (invoice.status !== 'error') throw new TRPCError({ code: 'BAD_REQUEST', message: '只能重試狀態為 error 的發票' });
        
        const items = (invoice.items as any[]) || [{ description: '服務費用', quantity: 1, unitPrice: Number(invoice.totalAmount), amount: Number(invoice.totalAmount) }];
        const result = await issueInvoice({
          orderId: invoice.orderId,
          buyerIdentifier: invoice.buyerIdentifier ?? undefined,
          buyerName: invoice.buyerName ?? undefined,
          buyerEmail: invoice.buyerEmail ?? undefined,
          carrierType: invoice.carrierType ?? undefined,
          npoban: invoice.npoban ?? undefined,
          items,
        });
        const isSuccess = isAmegoSuccess(result);
        await updateInvoice(input.id, {
          invoiceNumber: isSuccess ? (result?.invoice_number ?? null) : null,
          invoiceDate: isSuccess ? new Date() : null,
          randomNumber: isSuccess ? (result?.random_number ?? null) : null,
          status: isSuccess ? 'issued' : 'error',
          amegoResponse: result,
          errorMessage: isSuccess ? null : (result?.msg || JSON.stringify(result)),
        });
        await createActivityLog({ action: 'RETRY_INVOICE', targetId: String(input.id), details: `success:${isSuccess}`, userId: ctx.user.id, userEmail: ctx.user.email ?? '' });
        if (!isSuccess) throw new TRPCError({ code: 'BAD_REQUEST', message: `重試失敗：${result?.msg || '光茂 API 回應異常'}` });
        return { success: true, invoiceNumber: result?.invoice_number };
      }),
  }),

  // 付款管理
  payments: router({
    list: adminProcedure
      .input(z.object({ page: z.number().default(1), limit: z.number().default(20), status: z.string().optional(), relatedType: z.string().optional(), search: z.string().optional() }))
      .query(({ input }) => listPayments(input)),
    getById: adminProcedure
      .input(z.object({ id: z.number() }))
      .query(({ input }) => getPaymentById(input.id)),
    updateStatus: adminProcedure
      .input(z.object({ id: z.number(), status: z.enum(["pending", "paid", "failed", "refunded", "expired"]) }))
      .mutation(async ({ input, ctx }) => {
        await updatePayment(input.id, { status: input.status as any });
        await createActivityLog({ action: "UPDATE_PAYMENT_STATUS", targetId: String(input.id), details: `status:${input.status}`, userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
        return { success: true };
      }),
  }),

  // 轉帳管理
  transfers: router({
    list: adminProcedure
      .input(z.object({ page: z.number().default(1), limit: z.number().default(20), status: z.string().optional(), search: z.string().optional() }))
      .query(({ input }) => listBankTransfers(input)),
    getById: adminProcedure
      .input(z.object({ id: z.number() }))
      .query(({ input }) => getBankTransferById(input.id)),
    approve: adminProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input, ctx }) => {
        const transfer = await getBankTransferById(input.id);
        if (!transfer) throw new TRPCError({ code: "NOT_FOUND" });
        // 冪等性檢查：防止重複核准導致重複加值
        if (transfer.status === "approved") {
          return { success: true, message: "該轉帳已經核准過" };
        }
        if (transfer.status === "rejected") {
          throw new TRPCError({ code: "BAD_REQUEST", message: "該轉帳已被拒絕，無法核准" });
        }
        await updateBankTransfer(input.id, { status: "approved" });
        // 更新對應的付款記錄
        if (transfer.paymentId) {
          await updatePayment(transfer.paymentId, { status: "paid" as any, paymentDate: new Date() });
          // 如果是錢包儲值，原子加値（防止並發 Race Condition）
          const payment = await getPaymentById(transfer.paymentId);
          if (payment?.relatedType === "wallet_topup" && payment.userId) {
            const wallet = await getOrCreateWallet(payment.userId);
            await atomicAddBalance(wallet.id, String(payment.amount));
            // 自動開立儲值發票（fire-and-forget）
            autoIssueTopupInvoice({
              userId: payment.userId,
              amount: Math.abs(Number(payment.amount)),
              orderId: `TOPUP-TRANSFER-${input.id}`,
            }).catch(err => logger.error("AutoInvoice", "TOPUP TRANSFER 自動開立失敗", err));
          } else if (payment?.relatedType === "shipment" && payment.userId && payment.relatedId) {
            // 如果是集運單轉帳付款，自動開立集運單發票（fire-and-forget）
            const shipment = await getShipmentById(payment.relatedId);
            if (shipment) {
              autoIssueShipmentInvoice({
                userId: payment.userId,
                shipmentId: shipment.id,
                shipmentNo: shipment.shipmentNo ?? "",
                amount: Math.abs(Number(payment.amount)),
                paymentMethod: "BANK_TRANSFER",
              }).catch(err => logger.error("AutoInvoice", "SHIPMENT TRANSFER 自動開立失敗", err));
            }
          }
        }
        await createActivityLog({ action: "APPROVE_TRANSFER", targetId: String(input.id), details: `amount:${transfer.amount}`, userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
        return { success: true };
      }),
    reject: adminProcedure
      .input(z.object({ id: z.number(), reason: z.string() }))
      .mutation(async ({ input, ctx }) => {
        await updateBankTransfer(input.id, { status: "rejected" as any, rejectReason: input.reason });
        await createActivityLog({ action: "REJECT_TRANSFER", targetId: String(input.id), details: input.reason, userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
        return { success: true };
      }),
  }),

  // LINE 推播記錄
  linePushLogs: router({
    list: adminProcedure
      .input(z.object({
        page: z.number().min(1).default(1),
        limit: z.number().min(1).max(100).default(50),
        status: z.string().optional(),
        event: z.string().optional(),
      }))
      .query(({ input }) => listLinePushLogs(input)),
  }),

  // 推薦獎勵管理
  referrals: router({
    list: adminProcedure
      .input(z.object({ page: z.number().default(1), limit: z.number().default(20), status: z.string().optional() }))
      .query(async ({ input }) => {
        const result = await listAllReferralRewards({ page: input.page, limit: input.limit, status: input.status });
        // Enrich with referred user info
        const enriched = await Promise.all(result.data.map(async (r: any) => {
          const referred = await getUserById(r.referredId);
          return {
            ...r,
            referredName: referred?.name || "用戶",
            referredMemberNo: referred?.memberNo || "",
          };
        }));
        return { data: enriched, total: result.total };
      }),
    updateStatus: adminProcedure
      .input(z.object({ id: z.number(), status: z.enum(["pending", "credited", "expired"]) }))
      .mutation(async ({ input, ctx }) => {
        await updateReferralReward(input.id, { status: input.status as any });
        await createActivityLog({ action: "UPDATE_REFERRAL_STATUS", targetId: String(input.id), details: `status:${input.status}`, userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
        return { success: true };
      }),
    // 推薦人網絡（介紹人 ↔ 被介紹人關聯）
    network: adminProcedure
      .input(z.object({ page: z.number().default(1), limit: z.number().default(20), search: z.string().optional() }))
      .query(({ input }) => getReferralNetwork(input)),
    // 取得某用戶的介紹人
    getReferrer: adminProcedure
      .input(z.object({ userId: z.number() }))
      .query(({ input }) => getUserReferrerInfo(input.userId)),
    // 取得某用戶介紹的所有人
    getReferredUsers: adminProcedure
      .input(z.object({ referrerId: z.number() }))
      .query(({ input }) => getReferredByUser(input.referrerId)),
  }),

  // ─── 筆記管理 ───
  notes: router({
    list: adminProcedure
      .input(z.object({
        page: z.number().min(1).default(1),
        limit: z.number().min(1).max(100).default(20),
        search: z.string().optional(),
        isPublished: z.boolean().optional(),
      }))
      .query(({ input }) => listAllNotes(input)),
    get: adminProcedure
      .input(z.object({ id: z.number() }))
      .query(async ({ input }) => {
        const note = await getNoteById(input.id);
        if (!note) throw new TRPCError({ code: "NOT_FOUND", message: "筆記不存在" });
        return note;
      }),
    togglePublish: adminProcedure
      .input(z.object({ id: z.number(), isPublished: z.boolean() }))
      .mutation(async ({ input, ctx }) => {
        await updateNote(input.id, { isPublished: input.isPublished });
        await createActivityLog({ action: "ADMIN_TOGGLE_NOTE_PUBLISH", targetId: String(input.id), details: `isPublished:${input.isPublished}`, userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
        return { success: true };
      }),
    toggleFeatured: adminProcedure
      .input(z.object({ id: z.number(), isFeatured: z.boolean() }))
      .mutation(async ({ input, ctx }) => {
        await updateNote(input.id, { isFeatured: input.isFeatured });
        await createActivityLog({ action: "ADMIN_TOGGLE_NOTE_FEATURED", targetId: String(input.id), details: `isFeatured:${input.isFeatured}`, userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
        return { success: true };
      }),
    delete: adminProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input, ctx }) => {
        await deleteNote(input.id);
        await createActivityLog({ action: "ADMIN_DELETE_NOTE", targetId: String(input.id), details: "", userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
        return { success: true };
      }),
  }),

  // ─── Cloudinary 設定管理 ───
  cloudinary: router({
    getSettings: adminProcedure
      .query(async () => {
        const [cloudNameSetting, apiKeySetting] = await Promise.all([
          getSettingByKey("cloudinary_cloud_name"),
          getSettingByKey("cloudinary_api_key"),
        ]);
        return {
          cloudName: cloudNameSetting?.value ?? "",
          apiKey: apiKeySetting?.value ?? "",
          // Never return apiSecret to frontend
        };
      }),
    saveSettings: adminProcedure
      .input(z.object({
        cloudName: z.string().min(1, "請填寫 Cloud Name"),
        apiKey: z.string().min(1, "請填寫 API Key"),
        apiSecret: z.string().min(1, "請填寫 API Secret"),
      }))
      .mutation(async ({ ctx, input }) => {
        await Promise.all([
          upsertSetting("cloudinary_cloud_name", input.cloudName),
          upsertSetting("cloudinary_api_key", input.apiKey),
          upsertSetting("cloudinary_api_secret", input.apiSecret),
        ]);
        await createActivityLog({ action: "UPDATE_CLOUDINARY_SETTINGS", targetId: "cloudinary", details: `cloud_name:${input.cloudName}`, userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
        return { success: true };
      }),
    testConnection: adminProcedure
      .input(z.object({
        cloudName: z.string().min(1),
        apiKey: z.string().min(1),
        apiSecret: z.string().min(1),
      }))
      .mutation(async ({ input }) => {
        
        return testCloudinaryConnection(input.cloudName, input.apiKey, input.apiSecret);
      }),
  }),

  // ─── LINE 推播模板管理 ───
  pushTemplates: router({
    list: adminProcedure
      .query(() => listLinePushTemplates()),
    upsert: adminProcedure
      .input(z.object({
        event: z.string().min(1),
        title: z.string().min(1),
        body: z.string().min(1),
        isAdminTarget: z.boolean().optional().default(false),
        isEnabled: z.boolean().optional().default(true),
      }))
      .mutation(async ({ ctx, input }) => {
        await upsertLinePushTemplate(input);
        await createActivityLog({ action: "UPSERT_PUSH_TEMPLATE", targetId: input.event, details: JSON.stringify({ title: input.title }), userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
        return { success: true };
      }),
    delete: adminProcedure
      .input(z.object({ event: z.string().min(1) }))
      .mutation(async ({ ctx, input }) => {
        await deleteLinePushTemplate(input.event);
        await createActivityLog({ action: "DELETE_PUSH_TEMPLATE", targetId: input.event, details: "", userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
        return { success: true };
      }),
  }),
});

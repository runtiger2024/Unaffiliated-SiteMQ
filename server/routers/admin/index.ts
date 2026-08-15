/**
 * server/routers/admin/index.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Assembles all admin sub-routers into the top-level adminRouter.
 *
 * Sub-module breakdown (≤ 150 lines each):
 *   users     → user management (CRUD, export, member levels, admin roles)
 *   packages  → package management (CRUD, boxes, review)
 *   shipments → shipment management (CRUD, status, export)
 *   finance   → transactions, invoices, payments, transfers, referrals
 *   content   → settings, news, faqs, staticContent, serviceItems,
 *               furnitureOrders, activityLogs, lineBroadcast, linePushLogs,
 *               notes, cloudinary, pushTemplates
 */

import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { adminProcedure, router } from "../../_core/trpc";
import { getAdminDashboardStats, getAdminBadgeCounts } from "../../db";

// ─── Sub-routers ───
import { usersRouter } from "./users";
import { packagesRouter } from "./packages";
import { shipmentsRouter } from "./shipments";

// ─── Finance procedures (inline to avoid router property access issues) ───
import {
  listAllTransactions, getTransactionById, updateTransaction, approveWalletTransaction,
  getOrCreateWallet, getWalletById, atomicAddBalance,
  getUserById, getUsersByIds, createNotification, createActivityLog,
  listInvoices, getInvoiceById, updateInvoice, createInvoice,
  createInvoiceAllowance, listInvoiceAllowances, getInvoiceStats,
  listPayments, getPaymentById, updatePayment,
  listBankTransfers, getBankTransferById, updateBankTransfer,
  listAllReferralRewards, updateReferralReward,
  getReferralNetwork, getUserReferrerInfo, getReferredByUser,
  getShipmentById,
  listSettings, upsertSetting, getSettingByKey,
  listAllNews, createNews, updateNews, deleteNews,
  listAllFaqs, upsertFaq, deleteFaq,
  getStaticContent, upsertStaticContent,
  listServiceItems, upsertServiceItem, deleteServiceItem,
  listAllFurnitureOrders, getFurnitureOrderById, updateFurnitureOrder,
  listActivityLogs,
  createLineBroadcast, listLineBroadcasts, getLineBroadcastById,
  updateLineBroadcast, deleteLineBroadcast, getLineLinkedUsers,
  listLinePushLogs,
  listAllNotes, deleteNote, updateNote, getNoteById,
  listLinePushTemplates, upsertLinePushTemplate, deleteLinePushTemplate,
} from "../../db";
import { sendLinePush, writePushLog } from "../../linePush";
import { sendEmail } from "../../services/email";
import { testCloudinaryConnection } from "../../storage";
import { autoIssueTopupInvoice, autoIssueShipmentInvoice } from "../../services/autoInvoice";
import {
  testAmegoConnection, issueInvoice, isAmegoSuccess, voidInvoice,
  issueAllowance, isAmegoAllowanceSuccess, getAllowanceNumber,
} from "../../services/amego";
import { logger } from "../../utils/logger";
import {
  DEFAULT_DISCLAIMER_CLAUSES, FURNITURE_STATUS_LABELS,
  SHIPMENT_STATUS_MESSAGES, SHIPMENT_STATUS_LABELS,
} from "./shared";

export { SHIPMENT_STATUS_MESSAGES, SHIPMENT_STATUS_LABELS, FURNITURE_STATUS_LABELS, DEFAULT_DISCLAIMER_CLAUSES };

export const adminRouter = router({
  // ─── Dashboard ───
  dashboard: adminProcedure.query(() => getAdminDashboardStats()),
  badgeCounts: adminProcedure.query(() => getAdminBadgeCounts()),

  // ─── User / Package / Shipment sub-routers ───
  users: usersRouter,
  packages: packagesRouter,
  shipments: shipmentsRouter,

  // ─── Transactions ───
  transactions: router({
    list: adminProcedure
      .input(z.object({ page: z.number().min(1).default(1), limit: z.number().min(1).max(100).default(20), status: z.string().optional(), type: z.string().optional(), search: z.string().optional() }))
      .query(({ input }) => listAllTransactions(input)),
    approve: adminProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        const existing = await getTransactionById(input.id);
        if (!existing) throw new TRPCError({ code: "NOT_FOUND", message: "交易記錄不存在" });
        let approved: Awaited<ReturnType<typeof approveWalletTransaction>>;
        try {
          approved = await approveWalletTransaction(input.id);
        } catch (error) {
          const reason = error instanceof Error ? error.message : "";
          if (reason === "INSUFFICIENT_WALLET_BALANCE") throw new TRPCError({ code: "BAD_REQUEST", message: "用戶錢包餘額不足，無法核准提現" });
          if (reason === "TRANSACTION_NOT_PENDING") throw new TRPCError({ code: "BAD_REQUEST", message: "交易不存在或已被其他管理員處理" });
          throw error;
        }
        const tx = approved.transaction;
        await createActivityLog({ action: "APPROVE_TRANSACTION", targetId: String(input.id), details: `type:${tx.type} amount:${tx.amount}`, userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
        if (tx.type === "DEPOSIT") {
          const wallet = await getWalletById(tx.walletId);
          if (wallet?.userId) {
            autoIssueTopupInvoice({ userId: wallet.userId, amount: Math.abs(Number(tx.amount)), orderId: `TOPUP-${input.id}`, overrideTaxId: tx.taxId ?? undefined, overrideInvoiceTitle: tx.invoiceTitle ?? undefined })
              .catch(err => logger.error("AutoInvoice", "DEPOSIT 自動開立失敗", err));
          }
        }
        if (tx.type === "DEPOSIT" || tx.type === "WITHDRAWAL") {
          const wallet = await getWalletById(tx.walletId);
          if (wallet) {
            if (tx.type === "DEPOSIT") {
              await createNotification({ userId: wallet.userId, title: "儲値審核通過", message: `您的儲値申請 NT$${Number(tx.amount).toLocaleString()} 已審核通過，目前錢包餘額為 NT$${Number(wallet.balance).toLocaleString()}。`, type: "wallet", link: "/dashboard/wallet" });
              try {
                const u = await getUserById(wallet.userId);
                if (u?.lineUserId) await sendLinePush({ lineUserId: u.lineUserId, message: `【小跑豬家具專線】儲値審核通過\n\n您的儲値申請 NT$${Number(tx.amount).toLocaleString()} 已審核通過。\n目前錢包餘額：NT$${Number(wallet.balance).toLocaleString()}\n\n請登入系統查看詳情。`, event: "deposit_approved", actionUrl: "/dashboard/wallet" });
              } catch (e) { logger.error("LINE Push", "Deposit approval notification failed", e); }
            } else {
              await createNotification({ userId: wallet.userId, title: "提款申請已核准", message: `您的提款申請 NT$${Math.abs(Number(tx.amount)).toLocaleString()} 已核准處理。`, type: "wallet", link: "/dashboard/wallet" });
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
        if (tx.type === "DEPOSIT" || tx.type === "WITHDRAWAL") {
          const wallet = await getWalletById(tx.walletId);
          if (wallet) {
            const reasonText = input.reason ? `原因：${input.reason}` : "請聯絡客服了解詳情。";
            if (tx.type === "DEPOSIT") {
              await createNotification({ userId: wallet.userId, title: "儲値審核未通過", message: `您的儲値申請 NT$${Number(tx.amount).toLocaleString()} 審核未通過。${reasonText}`, type: "wallet", link: "/dashboard/wallet" });
              try {
                const u = await getUserById(wallet.userId);
                if (u?.lineUserId) await sendLinePush({ lineUserId: u.lineUserId, message: `【小跑豬家具專線】儲値審核未通過\n\n您的儲値申請 NT$${Number(tx.amount).toLocaleString()} 審核未通過。\n${reasonText}\n\n請登入系統查看詳情。`, event: "deposit_rejected", actionUrl: "/dashboard/wallet" });
              } catch (e) { logger.error("LINE Push", "Deposit rejection notification failed", e); }
            } else {
              await createNotification({ userId: wallet.userId, title: "提款申請未通過", message: `您的提款申請 NT$${Math.abs(Number(tx.amount)).toLocaleString()} 未通過審核。${input.reason ? `原因：${input.reason}` : ""}`, type: "wallet", link: "/dashboard/wallet" });
            }
          }
        }
        return { success: true };
      }),
  }),

  // ─── Settings ───
  settings: router({
    list: adminProcedure.input(z.object({ category: z.string().optional() })).query(({ input }) => listSettings(input.category)),
    get: adminProcedure.input(z.object({ key: z.string() })).query(({ input }) => getSettingByKey(input.key)),
    upsert: adminProcedure
      .input(z.object({ key: z.string().min(1), value: z.any(), category: z.string().optional(), group: z.string().optional(), type: z.string().optional(), description: z.string().optional() }))
      .mutation(async ({ ctx, input }) => {
        const { key, value, ...opts } = input;
        await upsertSetting(key, value, opts);
        await createActivityLog({ action: "UPDATE_SETTING", targetId: key, details: JSON.stringify(value), userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
        return { success: true };
      }),
    getDisclaimer: adminProcedure.query(async () => {
      const raw = await getSettingByKey("disclaimer_clauses");
      if (!raw) return { clauses: DEFAULT_DISCLAIMER_CLAUSES };
      const val = typeof raw === "string" ? JSON.parse(raw) : raw;
      return { clauses: Array.isArray(val) ? val : DEFAULT_DISCLAIMER_CLAUSES };
    }),
    upsertDisclaimer: adminProcedure
      .input(z.object({ clauses: z.array(z.object({ num: z.number(), text: z.string().min(1) })).min(1) }))
      .mutation(async ({ ctx, input }) => {
        await upsertSetting("disclaimer_clauses", input.clauses, { category: "legal", description: "集運單免責聲明條款" });
        await createActivityLog({ action: "UPDATE_SETTING", targetId: "disclaimer_clauses", details: `更新免責聲明，共 ${input.clauses.length} 條`, userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
        return { success: true };
      }),
    testEmail: adminProcedure
      .input(z.object({ to: z.string().email() }))
      .mutation(async ({ input }) => {
        const ok = await sendEmail({ to: input.to, subject: "【小跑豬家具專線】SMTP 測試信件", html: `<div style="font-family:sans-serif;max-width:480px;margin:auto;padding:24px"><h2 style="color:#e67e22">✅ SMTP 設定測試成功</h2><p>此信件由系統自動發送，用於確認 SMTP 設定是否正確。</p><p>若您收到此信，代表 SMTP 設定已完成，系統可正常寄送郵件。</p><hr style="border:none;border-top:1px solid #eee;margin:16px 0"/><p style="color:#999;font-size:12px">小跑豬家具專線 · 系統自動發送，請勿回覆</p></div>` });
        if (!ok) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "SMTP 設定有誤或伺服器連線失敗，請確認設定後再試。" });
        return { success: true };
      }),
  }),

  // ─── News ───
  news: router({
    list: adminProcedure.input(z.object({ page: z.number().min(1).default(1), limit: z.number().min(1).max(100).default(20) })).query(({ input }) => listAllNews(input)),
    create: adminProcedure.input(z.object({ title: z.string().min(1), content: z.string().min(1), isImportant: z.boolean().default(false), isPublished: z.boolean().default(true) })).mutation(async ({ ctx, input }) => {
      const id = await createNews(input);
      await createActivityLog({ action: "CREATE_NEWS", targetId: String(id), details: JSON.stringify({ title: input.title, isImportant: input.isImportant, isPublished: input.isPublished }), userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
      return { id };
    }),
    update: adminProcedure.input(z.object({ id: z.number(), title: z.string().optional(), content: z.string().optional(), isImportant: z.boolean().optional(), isPublished: z.boolean().optional() })).mutation(async ({ ctx, input }) => {
      const { id, ...data } = input;
      await updateNews(id, data);
      await createActivityLog({ action: "UPDATE_NEWS", targetId: String(id), details: JSON.stringify({ title: data.title, isImportant: data.isImportant, isPublished: data.isPublished, updatedFields: Object.keys(data) }), userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
      return { success: true };
    }),
    delete: adminProcedure.input(z.object({ id: z.number() })).mutation(async ({ ctx, input }) => {
      await deleteNews(input.id);
      await createActivityLog({ action: "DELETE_NEWS", targetId: String(input.id), details: "", userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
      return { success: true };
    }),
  }),

  // ─── FAQs ───
  faqs: router({
    list: adminProcedure.query(() => listAllFaqs()),
    upsert: adminProcedure.input(z.object({ id: z.number().optional(), question: z.string().min(1), answer: z.string().min(1), order: z.number().int().default(0), isActive: z.boolean().default(true) })).mutation(async ({ ctx, input }) => {
      const id = await upsertFaq(input);
      await createActivityLog({ action: input.id ? "UPDATE_FAQ" : "CREATE_FAQ", targetId: String(id), details: JSON.stringify({ question: input.question, order: input.order, isActive: input.isActive }), userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
      return { id };
    }),
    delete: adminProcedure.input(z.object({ id: z.number() })).mutation(async ({ ctx, input }) => {
      await deleteFaq(input.id);
      await createActivityLog({ action: "DELETE_FAQ", targetId: String(input.id), details: "", userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
      return { success: true };
    }),
  }),

  // ─── Static Content ───
  staticContent: router({
    get: adminProcedure.input(z.object({ key: z.string() })).query(({ input }) => getStaticContent(input.key)),
    upsert: adminProcedure.input(z.object({ key: z.string().min(1), title: z.string().min(1), content: z.string().min(1) })).mutation(async ({ ctx, input }) => {
      await upsertStaticContent(input.key, input.title, input.content);
      await createActivityLog({ action: "UPSERT_STATIC_CONTENT", targetId: input.key, details: JSON.stringify({ title: input.title }), userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
      return { success: true };
    }),
  }),

  // ─── Service Items ───
  serviceItems: router({
    list: adminProcedure.query(() => listServiceItems()),
    upsert: adminProcedure.input(z.object({ id: z.number().optional(), name: z.string().min(1), price: z.number(), description: z.string().optional(), remark: z.string().optional(), isActive: z.boolean().default(true) })).mutation(async ({ ctx, input }) => {
      const id = await upsertServiceItem(input);
      await createActivityLog({ action: input.id ? "UPDATE_SERVICE_ITEM" : "CREATE_SERVICE_ITEM", targetId: String(id), details: JSON.stringify({ name: input.name, price: input.price, isActive: input.isActive }), userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
      return { id };
    }),
    delete: adminProcedure.input(z.object({ id: z.number() })).mutation(async ({ ctx, input }) => {
      await deleteServiceItem(input.id);
      await createActivityLog({ action: "DELETE_SERVICE_ITEM", targetId: String(input.id), userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
      return { success: true };
    }),
  }),

  // ─── Furniture Orders ───
  furnitureOrders: router({
    list: adminProcedure.input(z.object({ page: z.number().min(1).default(1), limit: z.number().min(1).max(100).default(20), status: z.string().optional(), search: z.string().optional() })).query(({ input }) => listAllFurnitureOrders(input)),
    update: adminProcedure
      .input(z.object({ id: z.number(), status: z.string().optional(), adminNote: z.string().optional(), quotedPrice: z.string().optional() }))
      .mutation(async ({ ctx, input }) => {
        const { id, ...data } = input;
        const order = await getFurnitureOrderById(id);
        await updateFurnitureOrder(id, data);
        if (input.status && order) {
          const u = await getUserById(order.userId);
          if (u?.lineUserId) {
            const statusLabel = FURNITURE_STATUS_LABELS[input.status] ?? input.status;
            await sendLinePush({ lineUserId: u.lineUserId, message: `【小跑豬家具專線】家具訂單狀態更新\n\n您的家具訂單已更新為「${statusLabel}」。${input.quotedPrice ? `\n報價：NT$${input.quotedPrice}` : ""}${input.adminNote ? `\n\n管理員備註：${input.adminNote}` : ""}\n\n如有問題請聯繫客服，謝謝。`, event: "furniture_status", userId: u.id, actionUrl: "/dashboard/furniture" });
          }
        }
        await createActivityLog({ action: "UPDATE_FURNITURE_ORDER", targetId: String(id), details: JSON.stringify(data), userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
        return { success: true };
      }),
  }),

  // ─── Activity Logs ───
  activityLogs: router({
    list: adminProcedure
      .input(z.object({ page: z.number().min(1).default(1), limit: z.number().min(1).max(100).default(20), action: z.string().optional(), userId: z.number().optional(), startDate: z.date().optional(), endDate: z.date().optional() }))
      .query(({ input }) => listActivityLogs(input)),
  }),

  // ─── LINE Broadcast ───
  lineBroadcast: router({
    list: adminProcedure.input(z.object({ page: z.number().min(1).default(1), limit: z.number().min(1).max(100).default(20), status: z.string().optional() })).query(({ input }) => listLineBroadcasts(input)),
    getById: adminProcedure.input(z.object({ id: z.number() })).query(({ input }) => getLineBroadcastById(input.id)),
    create: adminProcedure
      .input(z.object({ title: z.string().min(1).max(256), message: z.string().min(1).max(5000), imageUrl: z.string().url().optional(), targetType: z.enum(["all", "specific", "level"]).default("all"), targetFilter: z.object({ level: z.string().min(1).max(32).optional() }).optional() }))
      .mutation(async ({ ctx, input }) => {
        const id = await createLineBroadcast({ ...input, sentBy: ctx.user.id });
        await createActivityLog({ action: "CREATE_LINE_BROADCAST", targetId: String(id), details: JSON.stringify({ title: input.title, targetType: input.targetType, hasImage: Boolean(input.imageUrl) }), userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
        return { id };
      }),
    update: adminProcedure
      .input(z.object({ id: z.number().int().positive(), title: z.string().min(1).max(256).optional(), message: z.string().min(1).max(5000).optional(), imageUrl: z.string().url().optional(), targetType: z.enum(["all", "specific", "level"]).optional(), targetFilter: z.object({ level: z.string().min(1).max(32).optional() }).optional() }))
      .mutation(async ({ ctx, input }) => {
        const { id, ...data } = input;
        await updateLineBroadcast(id, data as any);
        await createActivityLog({ action: "UPDATE_LINE_BROADCAST", targetId: String(id), details: JSON.stringify({ title: data.title, targetType: data.targetType, updatedFields: Object.keys(data) }), userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
        return { success: true };
      }),
    delete: adminProcedure.input(z.object({ id: z.number() })).mutation(async ({ ctx, input }) => {
      await deleteLineBroadcast(input.id);
      await createActivityLog({ action: "DELETE_LINE_BROADCAST", targetId: String(input.id), details: "", userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
      return { success: true };
    }),
    send: adminProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        const broadcast = await getLineBroadcastById(input.id);
        if (!broadcast) throw new TRPCError({ code: "NOT_FOUND", message: "推播不存在" });
        const channelToken = await getSettingByKey("line_channel_access_token");
        if (!channelToken?.value) throw new TRPCError({ code: "BAD_REQUEST", message: "LINE Channel Access Token 尚未設定" });
        const linkedUsers = await getLineLinkedUsers();
        let targets = linkedUsers;
        if (broadcast.targetType === "level" && broadcast.targetFilter?.level) {
          targets = linkedUsers.filter(u => u.level === broadcast.targetFilter.level);
        }
        await updateLineBroadcast(input.id, { status: "sending" });
        const messageText = `${broadcast.title}\n\n${broadcast.message}`;
        const pushResults = await Promise.allSettled(
          targets.filter(u => !!u.lineUserId).map(async (u) => {
            const res = await fetch("https://api.line.me/v2/bot/message/push", {
              method: "POST",
              headers: { "Content-Type": "application/json", Authorization: `Bearer ${channelToken.value}` },
              body: JSON.stringify({ to: u.lineUserId, messages: [{ type: "text", text: messageText }, ...(broadcast.imageUrl ? [{ type: "image", originalContentUrl: broadcast.imageUrl, previewImageUrl: broadcast.imageUrl }] : [])] }),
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
    sendTest: adminProcedure
      .input(z.object({ lineUserId: z.string().min(1) }))
      .mutation(async ({ ctx, input }) => {
        const channelToken = await getSettingByKey("line_channel_access_token");
        if (!channelToken?.value) throw new TRPCError({ code: "BAD_REQUEST", message: "LINE Channel Access Token 尚未設定" });
        const now = new Date().toLocaleString("zh-TW", { timeZone: "Asia/Taipei" });
        const result = await sendLinePush({ lineUserId: input.lineUserId, message: `【測試推播】\n\n這是一則測試訊息，用於確認 LINE 推播格式與品牌 Logo 是否正確顯示。\n\n發送者：${ctx.user.name || ctx.user.email || "管理員"}\n時間：${now}`, event: "status_delivered", userId: ctx.user.id });
        await createActivityLog({ action: "SEND_LINE_TEST", targetId: input.lineUserId, details: `result:${result}`, userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
        return { success: result };
      }),
  }),

  // ─── Invoices ───
  invoices: router({
    list: adminProcedure.input(z.object({ page: z.number().default(1), limit: z.number().default(20), status: z.string().optional(), search: z.string().optional() })).query(({ input }) => listInvoices(input)),
    getById: adminProcedure.input(z.object({ id: z.number() })).query(({ input }) => getInvoiceById(input.id)),
    stats: adminProcedure.query(() => getInvoiceStats()),
    allowances: adminProcedure.input(z.object({ invoiceId: z.number() })).query(({ input }) => listInvoiceAllowances(input.invoiceId)),
    testConnection: adminProcedure.mutation(async () => testAmegoConnection()),
    issue: adminProcedure
      .input(z.object({ orderId: z.string().min(1), userId: z.number().optional(), shipmentId: z.number().optional(), buyerIdentifier: z.string().optional(), buyerName: z.string().optional(), buyerEmail: z.string().optional(), carrierType: z.string().optional(), carrierId: z.string().optional(), npoban: z.string().optional(), taxType: z.number().optional(), items: z.array(z.object({ description: z.string().min(1).max(256), quantity: z.number().finite().positive().max(10_000), unitPrice: z.number().finite().positive().max(10_000_000), amount: z.number().finite().positive().max(100_000_000) })).min(1).max(100), mainRemark: z.string().max(1000).optional() }))
      .mutation(async ({ input, ctx }) => {
        const totalAmount = input.items.reduce((sum, item) => sum + item.amount, 0);
        const hasTaxId = !!input.buyerIdentifier && input.buyerIdentifier !== "0000000000";
        const taxAmount = hasTaxId ? totalAmount - Math.round(totalAmount / 1.05) : 0;
        const salesAmount = totalAmount - taxAmount;
        const result = await issueInvoice({ orderId: input.orderId, buyerIdentifier: input.buyerIdentifier, buyerName: input.buyerName, buyerEmail: input.buyerEmail, carrierType: input.carrierType, carrierId1: input.carrierId, carrierId2: input.carrierId, npoban: input.npoban, taxType: input.taxType, items: input.items, mainRemark: input.mainRemark });
        const isSuccess = isAmegoSuccess(result);
        const invoiceId = await createInvoice({ orderId: input.orderId, userId: input.userId ?? ctx.user.id, shipmentId: input.shipmentId ?? null, invoiceNumber: isSuccess ? (result?.invoice_number ?? null) : null, invoiceDate: isSuccess ? new Date() : null, randomNumber: isSuccess ? (result?.random_number ?? null) : null, buyerIdentifier: input.buyerIdentifier || "0000000000", buyerName: input.buyerName || "消費者", buyerEmail: input.buyerEmail || null, carrierType: input.carrierType || null, carrierId: input.carrierId || null, npoban: input.npoban || null, salesAmount: String(salesAmount), taxAmount: String(taxAmount), totalAmount: String(totalAmount), items: input.items, status: isSuccess ? "issued" : "error", amegoResponse: result, errorMessage: isSuccess ? null : result?.msg || JSON.stringify(result) });
        await createActivityLog({ action: "ISSUE_INVOICE", targetId: String(invoiceId), details: `orderId:${input.orderId} amount:${totalAmount}`, userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
        if (!isSuccess) throw new TRPCError({ code: "BAD_REQUEST", message: `發票開立失敗：${result?.msg || "光茂 API 回應異常"}` });
        return { success: true, invoiceId, invoiceNumber: result?.invoice_number };
      }),
    void: adminProcedure
      .input(z.object({ id: z.number(), reason: z.string() }))
      .mutation(async ({ input, ctx }) => {
        const invoice = await getInvoiceById(input.id);
        if (!invoice) throw new TRPCError({ code: "NOT_FOUND", message: "發票不存在" });
        if (invoice.status === "voided") throw new TRPCError({ code: "BAD_REQUEST", message: "發票已經作廢" });
        if (!invoice.invoiceNumber) throw new TRPCError({ code: "BAD_REQUEST", message: "發票編號不存在，無法作廢" });
        const result = await voidInvoice([invoice.invoiceNumber]);
        if (result?.code !== 0) throw new TRPCError({ code: "BAD_REQUEST", message: `作廢失敗：${result?.msg || "光茂 API 回應異常"}` });
        await updateInvoice(input.id, { status: "voided" as any, amegoResponse: result });
        await createActivityLog({ action: "VOID_INVOICE", targetId: String(input.id), details: input.reason, userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
        return { success: true };
      }),
    allowance: adminProcedure
      .input(z.object({ invoiceId: z.number(), items: z.array(z.object({ description: z.string().min(1).max(256), quantity: z.number().finite().positive().max(10_000), unitPrice: z.number().finite().positive().max(10_000_000), amount: z.number().finite().positive().max(100_000_000) })).min(1).max(100), reason: z.string().min(1).max(1000) }))
      .mutation(async ({ input, ctx }) => {
        const invoice = await getInvoiceById(input.invoiceId);
        if (!invoice) throw new TRPCError({ code: "NOT_FOUND", message: "發票不存在" });
        if (invoice.status === "voided") throw new TRPCError({ code: "BAD_REQUEST", message: "已作廢發票無法開立折讓" });
        if (!invoice.invoiceNumber) throw new TRPCError({ code: "BAD_REQUEST", message: "發票編號不存在，無法開立折讓" });
        const invoiceDateNum = invoice.invoiceDate ? parseInt(invoice.invoiceDate.toISOString().slice(0, 10).replace(/-/g, "")) : parseInt(new Date().toISOString().slice(0, 10).replace(/-/g, ""));
        const result = await issueAllowance({ invoiceNumber: invoice.invoiceNumber, invoiceDate: invoiceDateNum, buyerIdentifier: invoice.buyerIdentifier ?? undefined, buyerName: invoice.buyerName ?? undefined, items: input.items });
        const isSuccess = isAmegoAllowanceSuccess(result);
        const totalAmount = input.items.reduce((sum, item) => sum + item.amount, 0);
        await createInvoiceAllowance({ invoiceId: input.invoiceId, invoiceNumber: invoice.invoiceNumber, allowanceNumber: isSuccess ? (getAllowanceNumber(result) ?? null) : null, amount: String(totalAmount), reason: input.reason, status: isSuccess ? "issued" : "error", amegoResponse: result });
        if (isSuccess) await updateInvoice(input.invoiceId, { status: "allowance" as any });
        await createActivityLog({ action: "CREATE_ALLOWANCE", targetId: String(input.invoiceId), details: `amount:${totalAmount} reason:${input.reason}`, userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
        if (!isSuccess) throw new TRPCError({ code: "BAD_REQUEST", message: `折讓開立失敗：${result?.msg || "光茂 API 回應異常"}` });
        return { success: true, allowanceNumber: getAllowanceNumber(result) };
      }),
    retry: adminProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input, ctx }) => {
        const invoice = await getInvoiceById(input.id);
        if (!invoice) throw new TRPCError({ code: "NOT_FOUND", message: "發票不存在" });
        if (invoice.status !== "error") throw new TRPCError({ code: "BAD_REQUEST", message: "只能重試狀態為 error 的發票" });
        const items = (invoice.items as any[]) || [{ description: "理貨費", quantity: 1, unitPrice: Number(invoice.totalAmount), amount: Number(invoice.totalAmount) }];
        const result = await issueInvoice({ orderId: invoice.orderId, buyerIdentifier: invoice.buyerIdentifier ?? undefined, buyerName: invoice.buyerName ?? undefined, buyerEmail: invoice.buyerEmail ?? undefined, carrierType: invoice.carrierType ?? undefined, npoban: invoice.npoban ?? undefined, items });
        const isSuccess = isAmegoSuccess(result);
        await updateInvoice(input.id, { invoiceNumber: isSuccess ? (result?.invoice_number ?? null) : null, invoiceDate: isSuccess ? new Date() : null, randomNumber: isSuccess ? (result?.random_number ?? null) : null, status: isSuccess ? "issued" : "error", amegoResponse: result, errorMessage: isSuccess ? null : result?.msg || JSON.stringify(result) });
        await createActivityLog({ action: "RETRY_INVOICE", targetId: String(input.id), details: `success:${isSuccess}`, userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
        if (!isSuccess) throw new TRPCError({ code: "BAD_REQUEST", message: `重試失敗：${result?.msg || "光茂 API 回應異常"}` });
        return { success: true, invoiceNumber: result?.invoice_number };
      }),
  }),

  // ─── Payments ───
  payments: router({
    list: adminProcedure.input(z.object({ page: z.number().default(1), limit: z.number().default(20), status: z.string().optional(), relatedType: z.string().optional(), search: z.string().optional(), startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() })).query(({ input }) => listPayments(input)),
    getById: adminProcedure.input(z.object({ id: z.number() })).query(({ input }) => getPaymentById(input.id)),
    updateStatus: adminProcedure
      .input(z.object({ id: z.number(), status: z.enum(["pending", "paid", "failed", "refunded", "expired"]) }))
      .mutation(async ({ input, ctx }) => {
        await updatePayment(input.id, { status: input.status as any });
        await createActivityLog({ action: "UPDATE_PAYMENT_STATUS", targetId: String(input.id), details: `status:${input.status}`, userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
        return { success: true };
      }),
  }),

  // ─── Bank Transfers ───
  transfers: router({
    list: adminProcedure.input(z.object({ page: z.number().default(1), limit: z.number().default(20), status: z.string().optional(), search: z.string().optional() })).query(({ input }) => listBankTransfers(input)),
    getById: adminProcedure.input(z.object({ id: z.number() })).query(({ input }) => getBankTransferById(input.id)),
    approve: adminProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input, ctx }) => {
        const transfer = await getBankTransferById(input.id);
        if (!transfer) throw new TRPCError({ code: "NOT_FOUND" });
        if (transfer.status === "approved") return { success: true, message: "該轉帳已經核准過" };
        if (transfer.status === "rejected") throw new TRPCError({ code: "BAD_REQUEST", message: "該轉帳已被拒絕，無法核准" });
        await updateBankTransfer(input.id, { status: "approved" });
        if (transfer.paymentId) {
          await updatePayment(transfer.paymentId, { status: "paid" as any, paymentDate: new Date() });
          const payment = await getPaymentById(transfer.paymentId);
          if (payment?.relatedType === "wallet_topup" && payment.userId) {
            const wallet = await getOrCreateWallet(payment.userId);
            await atomicAddBalance(wallet.id, String(payment.amount));
            autoIssueTopupInvoice({ userId: payment.userId, amount: Math.abs(Number(payment.amount)), orderId: `TOPUP-TRANSFER-${input.id}` }).catch(err => logger.error("AutoInvoice", "TOPUP TRANSFER 自動開立失敗", err));
          } else if (payment?.relatedType === "shipment" && payment.userId && payment.relatedId) {
            const shipment = await getShipmentById(payment.relatedId);
            if (shipment) {
              autoIssueShipmentInvoice({ userId: payment.userId, shipmentId: shipment.id, shipmentNo: shipment.shipmentNo ?? "", amount: Math.abs(Number(payment.amount)), paymentMethod: "BANK_TRANSFER" }).catch(err => logger.error("AutoInvoice", "SHIPMENT TRANSFER 自動開立失敗", err));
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

  // ─── LINE Push Logs ───
  linePushLogs: router({
    list: adminProcedure
      .input(z.object({ page: z.number().min(1).default(1), limit: z.number().min(1).max(100).default(50), status: z.string().optional(), event: z.string().optional() }))
      .query(({ input }) => listLinePushLogs(input)),
  }),

  // ─── Referrals ───
  referrals: router({
    list: adminProcedure
      .input(z.object({ page: z.number().default(1), limit: z.number().default(20), status: z.string().optional() }))
      .query(async ({ input }) => {
        const result = await listAllReferralRewards({ page: input.page, limit: input.limit, status: input.status });
        const referredUsers = await getUsersByIds(result.data.map((r: any) => r.referredId));
        const referredById = new Map(referredUsers.map((user) => [user.id, user]));
        const enriched = result.data.map((r: any) => {
          const referred = referredById.get(r.referredId);
          return { ...r, referredName: referred?.name || "用戶", referredMemberNo: referred?.memberNo || "" };
        });
        return { data: enriched, total: result.total };
      }),
    updateStatus: adminProcedure
      .input(z.object({ id: z.number(), status: z.enum(["pending", "credited", "expired"]) }))
      .mutation(async ({ input, ctx }) => {
        await updateReferralReward(input.id, { status: input.status as any });
        await createActivityLog({ action: "UPDATE_REFERRAL_STATUS", targetId: String(input.id), details: `status:${input.status}`, userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
        return { success: true };
      }),
    network: adminProcedure.input(z.object({ page: z.number().default(1), limit: z.number().default(20), search: z.string().optional() })).query(({ input }) => getReferralNetwork(input)),
    getReferrer: adminProcedure.input(z.object({ userId: z.number() })).query(({ input }) => getUserReferrerInfo(input.userId)),
    getReferredUsers: adminProcedure.input(z.object({ referrerId: z.number() })).query(({ input }) => getReferredByUser(input.referrerId)),
  }),

  // ─── Notes ───
  notes: router({
    list: adminProcedure.input(z.object({ page: z.number().min(1).default(1), limit: z.number().min(1).max(100).default(20), search: z.string().optional(), isPublished: z.boolean().optional() })).query(({ input }) => listAllNotes(input)),
    get: adminProcedure.input(z.object({ id: z.number() })).query(async ({ input }) => {
      const note = await getNoteById(input.id);
      if (!note) throw new TRPCError({ code: "NOT_FOUND", message: "筆記不存在" });
      return note;
    }),
    togglePublish: adminProcedure.input(z.object({ id: z.number(), isPublished: z.boolean() })).mutation(async ({ input, ctx }) => {
      await updateNote(input.id, { isPublished: input.isPublished });
      await createActivityLog({ action: "ADMIN_TOGGLE_NOTE_PUBLISH", targetId: String(input.id), details: `isPublished:${input.isPublished}`, userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
      return { success: true };
    }),
    toggleFeatured: adminProcedure.input(z.object({ id: z.number(), isFeatured: z.boolean() })).mutation(async ({ input, ctx }) => {
      await updateNote(input.id, { isFeatured: input.isFeatured });
      await createActivityLog({ action: "ADMIN_TOGGLE_NOTE_FEATURED", targetId: String(input.id), details: `isFeatured:${input.isFeatured}`, userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
      return { success: true };
    }),
    delete: adminProcedure.input(z.object({ id: z.number() })).mutation(async ({ input, ctx }) => {
      await deleteNote(input.id);
      await createActivityLog({ action: "ADMIN_DELETE_NOTE", targetId: String(input.id), details: "", userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
      return { success: true };
    }),
  }),

  // ─── Cloudinary ───
  cloudinary: router({
    getSettings: adminProcedure.query(async () => {
      const [cloudNameSetting, apiKeySetting] = await Promise.all([getSettingByKey("cloudinary_cloud_name"), getSettingByKey("cloudinary_api_key")]);
      return { cloudName: cloudNameSetting?.value ?? "", apiKey: apiKeySetting?.value ?? "" };
    }),
    saveSettings: adminProcedure
      .input(z.object({ cloudName: z.string().min(1, "請填寫 Cloud Name"), apiKey: z.string().min(1, "請填寫 API Key"), apiSecret: z.string().min(1, "請填寫 API Secret") }))
      .mutation(async ({ ctx, input }) => {
        await Promise.all([upsertSetting("cloudinary_cloud_name", input.cloudName), upsertSetting("cloudinary_api_key", input.apiKey), upsertSetting("cloudinary_api_secret", input.apiSecret)]);
        await createActivityLog({ action: "UPDATE_CLOUDINARY_SETTINGS", targetId: "cloudinary", details: `cloud_name:${input.cloudName}`, userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
        return { success: true };
      }),
    testConnection: adminProcedure
      .input(z.object({ cloudName: z.string().min(1), apiKey: z.string().min(1), apiSecret: z.string().min(1) }))
      .mutation(async ({ input }) => testCloudinaryConnection(input.cloudName, input.apiKey, input.apiSecret)),
  }),

  // ─── LINE Push Templates ───
  pushTemplates: router({
    list: adminProcedure.query(() => listLinePushTemplates()),
    upsert: adminProcedure
      .input(z.object({ event: z.string().min(1), title: z.string().min(1), body: z.string().min(1), isAdminTarget: z.boolean().optional().default(false), isEnabled: z.boolean().optional().default(true) }))
      .mutation(async ({ ctx, input }) => {
        await upsertLinePushTemplate(input);
        await createActivityLog({ action: "UPSERT_PUSH_TEMPLATE", targetId: input.event, details: JSON.stringify({ title: input.title }), userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
        return { success: true };
      }),
    delete: adminProcedure.input(z.object({ event: z.string().min(1) })).mutation(async ({ ctx, input }) => {
      await deleteLinePushTemplate(input.event);
      await createActivityLog({ action: "DELETE_PUSH_TEMPLATE", targetId: input.event, details: "", userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
      return { success: true };
    }),
  }),
});

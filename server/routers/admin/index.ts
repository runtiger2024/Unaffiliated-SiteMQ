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
import { uiTextAdminRouter } from "../uiText";
import { UI_TEXT_SETTING_KEY } from "../../../shared/uiText";
import { adminStarBossFeatureProcedures } from './starBossFeatures';
import { adminShipmentServiceItems, assertFixedServiceItemWrite } from '../../services/transportProtectionAdminItems';
import { getAdminDashboardStats, getAdminBadgeCounts } from "../../db";

// ─── Sub-routers ───
import { usersRouter } from "./users";
import { packagesRouter } from "./packages";
import { shipmentsRouter } from "./shipments";
import { lineBroadcastRouter } from "./line";
import { dataOpsRouter } from "./dataOps";
import { financeRouter } from "./finance";
import { adminReconciliationRouter } from "../adminReconciliation";
import { warehouseExceptionsRouter } from "../warehouses";
import { proofKeySchema } from "../../../shared/paymentProof";
import { mergeClientFeatureConfig } from "../../services/clientFeatureFlags";
import { assertUnifiedRemoteSettingsWrite } from "../../services/remoteDeliverySettings";
import { validateHomeAnnouncementSetting } from "../../services/homeAnnouncement";
import { readLogisticsTutorial, saveLogisticsTutorial } from "../../services/logisticsTutorial";
import { LOGISTICS_TUTORIAL_KEY } from "../../../shared/logisticsTutorial";
import { transferProofOperationSchema } from "../../../shared/paymentProof";
import { transferProofOperation } from "../../services/transferProofOperations";
import { lineLogInput, lineOutboxInput, listSafeLinePushLogs, listSafeLineOutbox } from "../../services/lineDiagnostics";
import { readShipmentFreshness } from "../../services/shipmentFreshness";
import { database } from "../../services/mallCore";
import { readAdminShipmentRefund, refundAdminShipmentPayment, checkAdminShipmentRefund } from "../../services/adminShipmentRefund";
import { enrichTransferReviews, readTransferReceipt, transferReceiptInput, claimUpdateReceipt, claimUpdateReceiptInput } from "../../services/v402CFReads";
// ─── Finance procedures (inline to avoid router property access issues) ───
import {
  listAllTransactions, getTransactionById, updateTransaction, approveWalletTransaction,
  getWalletById,
  getUserById, getUsersByIds, createNotification, createActivityLog,
  listInvoices, getInvoiceById, updateInvoice, createInvoice,
  createInvoiceAllowance, listInvoiceAllowances, getInvoiceStats,
  listPayments, getPaymentById,
  listBankTransfers, getBankTransferById,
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
  listAllNotes, deleteNote, updateNote, getNoteById,
  listLinePushTemplates, upsertLinePushTemplate, deleteLinePushTemplate,
} from "../../db";
import { listContentReports, resolveContentReport } from "../../db/content";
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

// Preserve the exact original permission path when delegating to frozen procedures.
const originalShipmentCaller = router({ admin: router({ shipments: shipmentsRouter }) });
const cfShipmentsRouter = router({
  ...shipmentsRouter._def.record,
  list: adminProcedure.input(z.object({ page:z.number().min(1).default(1), limit:z.number().min(1).max(100).default(20), status:z.string().optional(), search:z.string().optional(), hasProof:z.boolean().optional(), onlinePayment:z.boolean().optional(), sort:z.enum(["created_desc","waiting_oldest"]).default("created_desc") }).strict())
    .query(async ({ctx,input}) => {
      const result = await originalShipmentCaller.createCaller(ctx).admin.shipments.list(input);
      const fresh = await readShipmentFreshness(await database(), result.data);
      return { ...result, data:fresh.data, dataReadAt:fresh.dataReadAt };
    }),
  getById: adminProcedure.input(z.object({id:z.number().int().positive()}).strict())
    .query(async ({ctx,input}) => {
      const row = await originalShipmentCaller.createCaller(ctx).admin.shipments.getById(input);
      return (await readShipmentFreshness(await database(), [row])).data[0];
    }),
  reject: adminProcedure.input(z.object({id:z.number().int().positive(),returnReason:z.string().min(1),publicReasonCode:z.literal("REVIEW_RETURNED").optional()}).strict())
    .mutation(({ctx,input}) => originalShipmentCaller.createCaller(ctx).admin.shipments.reject(input)),
  batchCancel: adminProcedure.input(z.object({ids:z.array(z.number()).min(1).max(50),reason:z.string().trim().min(1).max(500),publicReasonCode:z.literal("CUSTOMER_REQUEST_CANCEL").optional()}).strict())
    .mutation(({ctx,input}) => originalShipmentCaller.createCaller(ctx).admin.shipments.batchCancel(input)),
});

export const adminRouter = router({
  // ─── Dashboard ───
  dashboard: adminProcedure.query(() => getAdminDashboardStats()),
  badgeCounts: adminProcedure.query(() => getAdminBadgeCounts()),

  // ─── User / Package / Shipment sub-routers ───
  users: usersRouter,
  packages: router({ ...packagesRouter._def.record, updateReceipt:adminProcedure.input(claimUpdateReceiptInput).query(({ctx,input})=>claimUpdateReceipt(ctx.user.id,input)) }),
  shipments: cfShipmentsRouter,
  dataOps: dataOpsRouter,
  reconciliation: adminReconciliationRouter,
  warehouseExceptions: warehouseExceptionsRouter,
  uiText: uiTextAdminRouter,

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
    ...adminStarBossFeatureProcedures,
    list: adminProcedure.input(z.object({ category: z.string().optional() })).query(({ input }) => listSettings(input.category)),
    get: adminProcedure.input(z.object({ key: z.string() })).query(async ({ input }) => input.key === LOGISTICS_TUTORIAL_KEY ? { key: input.key, value: await readLogisticsTutorial() } : getSettingByKey(input.key)),
    upsert: adminProcedure
      .input(z.object({ key: z.string().min(1), value: z.any(), category: z.string().optional(), group: z.string().optional(), type: z.string().optional(), description: z.string().optional() }))
      .mutation(async ({ ctx, input }) => {
        const { key, value, ...opts } = input;
        if (key === UI_TEXT_SETTING_KEY) throw new TRPCError({ code: "BAD_REQUEST", message: "請由文字與規則管理儲存內容" });
        if (key === LOGISTICS_TUTORIAL_KEY) {
          const saved = await saveLogisticsTutorial(value);
          await createActivityLog({ action: "UPDATE_SETTING", targetId: key, details: `更新物流教學，共 ${saved.sections.length} 段`, userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
          return { success: true };
        }
        if (key.startsWith("warehouse_icon:")) throw new TRPCError({ code: "BAD_REQUEST", message: "請由倉庫資料頁儲存倉庫圖標" });
        assertUnifiedRemoteSettingsWrite(key);
        const storedValue = key === "feature_config"
          ? mergeClientFeatureConfig((await getSettingByKey(key))?.value, value)
          : key === "announcement"
            ? (() => { try { return validateHomeAnnouncementSetting(value); } catch (cause) { throw new TRPCError({ code: "BAD_REQUEST", message: cause instanceof Error ? cause.message : "公告格式不支援" }); } })()
            : value;
        await upsertSetting(key, storedValue, opts);
        await createActivityLog({ action: "UPDATE_SETTING", targetId: key, details: JSON.stringify(storedValue), userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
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
    list: adminProcedure.query(() => adminShipmentServiceItems()),
    upsert: adminProcedure.input(z.object({ id: z.number().optional(), name: z.string().min(1), price: z.number(), description: z.string().optional(), remark: z.string().optional(), isActive: z.boolean().default(true) })).mutation(async ({ ctx, input }) => {
      await assertFixedServiceItemWrite(input.id);
      const id = await upsertServiceItem(input);
      await createActivityLog({ action: input.id ? "UPDATE_SERVICE_ITEM" : "CREATE_SERVICE_ITEM", targetId: String(id), details: JSON.stringify({ name: input.name, price: input.price, isActive: input.isActive }), userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
      return { id };
    }),
    delete: adminProcedure.input(z.object({ id: z.number() })).mutation(async ({ ctx, input }) => {
      await assertFixedServiceItemWrite(input.id);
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
  lineBroadcast: lineBroadcastRouter,

  // ─── Invoices ───
  invoices: financeRouter.invoices,

  // ─── Payments ───
  payments: router({
    shipmentRefundStatus: adminProcedure
      .input(z.object({ shipmentId: z.number().int().positive().max(Number.MAX_SAFE_INTEGER) }).strict())
      .query(({ ctx, input }) => readAdminShipmentRefund(input.shipmentId, ctx.user.id)),
    refundShipment: adminProcedure
      .input(z.object({
        shipmentId: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
        paymentId: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
        expectedRevision: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
        expectedRefundedAmount: z.string().regex(/^\d{1,10}(?:\.\d{1,2})?$/),
        amount: z.string().regex(/^\d{1,10}(?:\.\d{1,2})?$/),
        operationKey: z.string().regex(/^[A-Za-z0-9_-]{16,128}$/),
        confirmed: z.literal(true),
      }).strict())
      .mutation(({ ctx, input }) => refundAdminShipmentPayment(input, ctx.user.id)),
    checkShipmentRefund: adminProcedure
      .input(z.object({ shipmentId: z.number().int().positive().max(Number.MAX_SAFE_INTEGER), paymentId: z.number().int().positive().max(Number.MAX_SAFE_INTEGER), operationKey: z.string().regex(/^[A-Za-z0-9_-]{16,128}$/).optional() }).strict())
      .mutation(({ ctx, input }) => checkAdminShipmentRefund(input, ctx.user.id)),
    list: adminProcedure.input(z.object({ page: z.number().default(1), limit: z.number().default(20), status: z.string().optional(), relatedType: z.string().optional(), search: z.string().optional(), startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() })).query(({ input }) => listPayments(input)),
    getById: adminProcedure.input(z.object({ id: z.number() })).query(({ input }) => getPaymentById(input.id)),
    updateStatus: adminProcedure
      .input(z.object({ id: z.number(), status: z.enum(["pending", "paid", "failed", "refunded", "expired"]), operationKey: proofKeySchema.optional(), expectedRevision: z.number().int().positive().optional(), expectedProofEventId: z.number().int().positive().nullable().optional() }))
      .mutation(async ({ input, ctx }) => {
        // This legacy generic status endpoint has no immutable subject/proof CAS contract.
        // No write, automatic invoice, provider or wallet fallback is allowed here.
        throw new TRPCError({code:"PRECONDITION_FAILED",message:"付款狀態不可由此入口修改；集運請使用集運憑證核對入口，銀行轉帳請使用轉帳核對入口"});
      }),
  }),

  // ─── Bank Transfers ───
  transfers: router({
    list: adminProcedure.input(z.object({ page: z.number().int().min(1).default(1), limit: z.number().int().min(1).max(100).default(20), status: z.string().optional(), search: z.string().optional(), sort: z.enum(["created_desc", "waiting_oldest"]).optional() }).strict()).query(async ({ input }) => { const result=await listBankTransfers(input); return {...result,data:await enrichTransferReviews(result.data)}; }),
    getById: adminProcedure.input(z.object({ id: z.number().int().positive() }).strict()).query(async ({ input }) => { const row=await getBankTransferById(input.id);if(!row)throw new TRPCError({code:"NOT_FOUND"});return (await enrichTransferReviews([row]))[0]; }),
    transferReceipt: adminProcedure.input(transferReceiptInput).query(({ctx,input})=>readTransferReceipt(ctx.user.id,input)),
    approve: adminProcedure
      .input(transferProofOperationSchema.omit({proofUrl:true,reasonCode:true,customerReason:true}))
      .mutation(({ input, ctx }) => transferProofOperation(input,{id:ctx.user.id,role:"STAFF"},"APPROVED")),
    reject: adminProcedure
      .input(transferProofOperationSchema.omit({proofUrl:true}).required({reasonCode:true,customerReason:true}))
      .mutation(({ input, ctx }) => transferProofOperation(input,{id:ctx.user.id,role:"STAFF"},"REJECTED")),
  }),

  // ─── LINE Push Logs ───
  linePushLogs: router({
    list: adminProcedure
      .input(lineLogInput)
      .query(({ input }) => listSafeLinePushLogs(input)),
    outbox: adminProcedure.input(lineOutboxInput).query(({input})=>listSafeLineOutbox(input)),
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

  contentSafety: router({
    listReports: adminProcedure
      .input(z.object({ page: z.number().min(1).default(1), limit: z.number().min(1).max(100).default(30), status: z.enum(["pending", "resolved", "dismissed"]).optional() }))
      .query(({ input }) => listContentReports(input)),
    resolveReport: adminProcedure
      .input(z.object({ id: z.number().int().positive(), action: z.enum(["remove", "dismiss"]), resolutionNote: z.string().max(500).optional() }))
      .mutation(async ({ ctx, input }) => {
        const report = await resolveContentReport({ ...input, reviewedBy: ctx.user.id });
        await createActivityLog({ action: "RESOLVE_CONTENT_REPORT", targetId: String(input.id), details: `target:${report.targetType}:${report.targetId};action:${input.action};note:${input.resolutionNote ?? ""}`, userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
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

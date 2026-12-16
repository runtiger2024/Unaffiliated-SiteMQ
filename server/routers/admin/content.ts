/**
 * server/routers/admin/content.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Admin procedures for content & system management:
 *   settings, news, faqs, staticContent, serviceItems, furnitureOrders,
 *   activityLogs, lineBroadcast, linePushLogs, notes, cloudinary, pushTemplates
 */

import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { UI_TEXT_SETTING_KEY } from "../../../shared/uiText";
import { adminProcedure, router } from "../../_core/trpc";
import { adminStarBossFeatureProcedures } from './starBossFeatures';
import { adminShipmentServiceItems, assertFixedServiceItemWrite } from '../../services/transportProtectionAdminItems';
import { DEFAULT_PUSH_SETTINGS, PUSH_EVENT_LABELS, sendLinePush, writePushLog } from "../../linePush";
import { sendEmail } from "../../services/email";
import { testCloudinaryConnection } from "../../storage";
import {
  listSettings,
  upsertSetting,
  getSettingByKey,
  listAllNews,
  createNews,
  updateNews,
  deleteNews,
  listAllFaqs,
  upsertFaq,
  deleteFaq,
  getStaticContent,
  upsertStaticContent,
  listServiceItems,
  upsertServiceItem,
  deleteServiceItem,
  listAllFurnitureOrders,
  getFurnitureOrderById,
  updateFurnitureOrder,
  listActivityLogs,
  createActivityLog,
  createLineBroadcast,
  listLineBroadcasts,
  getLineBroadcastById,
  updateLineBroadcast,
  deleteLineBroadcast,
  getLineLinkedUsers,
  listLinePushLogs,
  listAllNotes,
  deleteNote,
  updateNote,
  getNoteById,
  listLinePushTemplates,
  upsertLinePushTemplate,
  deleteLinePushTemplate,
  getUserById,
} from "../../db";
import { logger } from "../../utils/logger";
import { DEFAULT_DISCLAIMER_CLAUSES, FURNITURE_STATUS_LABELS } from "./shared";
import { mergeClientFeatureConfig } from "../../services/clientFeatureFlags";
import { normalizeStoredHomeAnnouncement } from "../../services/homeAnnouncement";
import { assertUnifiedRemoteSettingsWrite } from "../../services/remoteDeliverySettings";
import { LOGISTICS_TUTORIAL_KEY } from "../../../shared/logisticsTutorial";
import { readLogisticsTutorial, saveLogisticsTutorial } from "../../services/logisticsTutorial";
import { isLineNotificationEvent, LINE_NOTIFICATION_EVENTS } from '../../../shared/lineNotificationEvents';
import { validateAdminMemberSettings } from "../../../shared/adminReferralSettings";

export const contentRouter = router({
  // ─── Settings ───
  settings: router({
    ...adminStarBossFeatureProcedures,
    list: adminProcedure
      .input(z.object({ category: z.string().optional() }))
      .query(({ input }) => listSettings(input.category)),

    get: adminProcedure
      .input(z.object({ key: z.string() }))
      .query(async ({ input }) => input.key === LOGISTICS_TUTORIAL_KEY ? { key: input.key, value: await readLogisticsTutorial() } : getSettingByKey(input.key)),

    upsert: adminProcedure
      .input(
        z.object({
          key: z.string().min(1),
          value: z.any(),
          category: z.string().optional(),
          group: z.string().optional(),
          type: z.string().optional(),
          description: z.string().optional(),
        })
      )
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
        const currentMemberSetting = key === "member_config" ? (await getSettingByKey(key))?.value : undefined;
        const storedValue = key === "feature_config"
          ? mergeClientFeatureConfig((await getSettingByKey(key))?.value, value)
          : key === "announcement"
            ? normalizeStoredHomeAnnouncement(value)
            : key === "member_config"
              ? (() => { try { return validateAdminMemberSettings(value, currentMemberSetting); } catch (error) { throw new TRPCError({ code: "BAD_REQUEST", message: error instanceof Error ? error.message : "會員設定無效" }); } })()
              : value;
        await upsertSetting(key, storedValue, opts);
        await createActivityLog({
          action: "UPDATE_SETTING",
          targetId: key,
          details: JSON.stringify(storedValue),
          userId: ctx.user.id,
          userEmail: ctx.user.email ?? "",
        });
        return { success: true };
      }),

    getDisclaimer: adminProcedure.query(async () => {
      const raw = await getSettingByKey("disclaimer_clauses");
      if (!raw) return { clauses: DEFAULT_DISCLAIMER_CLAUSES };
      const val = typeof raw === "string" ? JSON.parse(raw) : raw;
      return { clauses: Array.isArray(val) ? val : DEFAULT_DISCLAIMER_CLAUSES };
    }),

    upsertDisclaimer: adminProcedure
      .input(
        z.object({
          clauses: z.array(z.object({ num: z.number(), text: z.string().min(1) })).min(1),
        })
      )
      .mutation(async ({ ctx, input }) => {
        await upsertSetting("disclaimer_clauses", input.clauses, {
          category: "legal",
          description: "集運單免責聲明條款",
        });
        await createActivityLog({
          action: "UPDATE_SETTING",
          targetId: "disclaimer_clauses",
          details: `更新免責聲明，共 ${input.clauses.length} 條`,
          userId: ctx.user.id,
          userEmail: ctx.user.email ?? "",
        });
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
        if (!ok)
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "SMTP 設定有誤或伺服器連線失敗，請確認設定後再試。",
          });
        return { success: true };
      }),
  }),

  // ─── News ───
  news: router({
    list: adminProcedure
      .input(
        z.object({
          page: z.number().min(1).default(1),
          limit: z.number().min(1).max(100).default(20),
        })
      )
      .query(({ input }) => listAllNews(input)),

    create: adminProcedure
      .input(
        z.object({
          title: z.string().min(1),
          content: z.string().min(1),
          isImportant: z.boolean().default(false),
          isPublished: z.boolean().default(true),
        })
      )
      .mutation(async ({ input }) => {
        const id = await createNews(input);
        return { id };
      }),

    update: adminProcedure
      .input(
        z.object({
          id: z.number(),
          title: z.string().optional(),
          content: z.string().optional(),
          isImportant: z.boolean().optional(),
          isPublished: z.boolean().optional(),
        })
      )
      .mutation(async ({ input }) => {
        const { id, ...data } = input;
        await updateNews(id, data);
        return { success: true };
      }),

    delete: adminProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input }) => {
        await deleteNews(input.id);
        return { success: true };
      }),
  }),

  // ─── FAQs ───
  faqs: router({
    list: adminProcedure.query(() => listAllFaqs()),

    upsert: adminProcedure
      .input(
        z.object({
          id: z.number().optional(),
          question: z.string().min(1),
          answer: z.string().min(1),
          order: z.number().int().default(0),
          isActive: z.boolean().default(true),
        })
      )
      .mutation(async ({ input }) => {
        const id = await upsertFaq(input);
        return { id };
      }),

    delete: adminProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input }) => {
        await deleteFaq(input.id);
        return { success: true };
      }),
  }),

  // ─── Static Content ───
  staticContent: router({
    get: adminProcedure
      .input(z.object({ key: z.string() }))
      .query(({ input }) => getStaticContent(input.key)),

    upsert: adminProcedure
      .input(
        z.object({
          key: z.string().min(1),
          title: z.string().min(1),
          content: z.string().min(1),
        })
      )
      .mutation(async ({ input }) => {
        await upsertStaticContent(input.key, input.title, input.content);
        return { success: true };
      }),
  }),

  // ─── Service Items ───
  serviceItems: router({
    list: adminProcedure.query(() => adminShipmentServiceItems()),

    upsert: adminProcedure
      .input(
        z.object({
          id: z.number().optional(),
          name: z.string().min(1),
          price: z.number(),
          description: z.string().optional(),
          remark: z.string().optional(),
          isActive: z.boolean().default(true),
        })
      )
      .mutation(async ({ input }) => {
        await assertFixedServiceItemWrite(input.id);
        const id = await upsertServiceItem(input);
        return { id };
      }),

    delete: adminProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        await assertFixedServiceItemWrite(input.id);
        await deleteServiceItem(input.id);
        await createActivityLog({
          action: "DELETE_SERVICE_ITEM",
          targetId: String(input.id),
          userId: ctx.user.id,
          userEmail: ctx.user.email ?? "",
        });
        return { success: true };
      }),
  }),

  // ─── Furniture Orders ───
  furnitureOrders: router({
    list: adminProcedure
      .input(
        z.object({
          page: z.number().min(1).default(1),
          limit: z.number().min(1).max(100).default(20),
          status: z.string().optional(),
          search: z.string().optional(),
        })
      )
      .query(({ input }) => listAllFurnitureOrders(input)),

    update: adminProcedure
      .input(
        z.object({
          id: z.number(),
          status: z.string().optional(),
          adminNote: z.string().optional(),
          quotedPrice: z.string().optional(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        const { id, ...data } = input;
        const order = await getFurnitureOrderById(id);
        await updateFurnitureOrder(id, data);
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
              actionUrl: "/dashboard/furniture",
            });
          }
        }
        await createActivityLog({
          action: "UPDATE_FURNITURE_ORDER",
          targetId: String(id),
          details: JSON.stringify(data),
          userId: ctx.user.id,
          userEmail: ctx.user.email ?? "",
        });
        return { success: true };
      }),
  }),

  // ─── Activity Logs ───
  activityLogs: router({
    list: adminProcedure
      .input(
        z.object({
          page: z.number().min(1).default(1),
          limit: z.number().min(1).max(100).default(20),
          action: z.string().optional(),
          userId: z.number().optional(),
          startDate: z.coerce.date().optional(),
          endDate: z.coerce.date().optional(),
        })
      )
      .query(({ input }) => listActivityLogs(input)),
  }),

  // ─── LINE Broadcast ───
  lineBroadcast: router({
    list: adminProcedure
      .input(
        z.object({
          page: z.number().min(1).default(1),
          limit: z.number().min(1).max(100).default(20),
          status: z.string().optional(),
        })
      )
      .query(({ input }) => listLineBroadcasts(input)),

    getById: adminProcedure
      .input(z.object({ id: z.number() }))
      .query(({ input }) => getLineBroadcastById(input.id)),

    create: adminProcedure
      .input(
        z.object({
          title: z.string().min(1).max(256),
          message: z.string().min(1),
          imageUrl: z.string().optional(),
          targetType: z.enum(["all", "specific", "level"]).default("all"),
          targetFilter: z.any().optional(),
        })
      )
      .mutation(async ({ ctx, input }) => {
        const id = await createLineBroadcast({ ...input, sentBy: ctx.user.id });
        await createActivityLog({
          action: "CREATE_LINE_BROADCAST",
          targetId: String(id),
          details: JSON.stringify(input),
          userId: ctx.user.id,
          userEmail: ctx.user.email ?? "",
        });
        return { id };
      }),

    update: adminProcedure
      .input(
        z.object({
          id: z.number(),
          title: z.string().optional(),
          message: z.string().optional(),
          imageUrl: z.string().optional(),
          targetType: z.enum(["all", "specific", "level"]).optional(),
          targetFilter: z.any().optional(),
        })
      )
      .mutation(async ({ input }) => {
        const { id, ...data } = input;
        await updateLineBroadcast(id, data as any);
        return { success: true };
      }),

    delete: adminProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input }) => {
        await deleteLineBroadcast(input.id);
        return { success: true };
      }),

    send: adminProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ ctx, input }) => {
        const broadcast = await getLineBroadcastById(input.id);
        if (!broadcast) throw new TRPCError({ code: "NOT_FOUND", message: "推播不存在" });
        const channelToken = await getSettingByKey("line_channel_access_token");
        if (!channelToken?.value)
          throw new TRPCError({ code: "BAD_REQUEST", message: "LINE Channel Access Token 尚未設定" });
        const linkedUsers = await getLineLinkedUsers();
        let targets = linkedUsers;
        if (broadcast.targetType === "level" && broadcast.targetFilter?.level) {
          targets = linkedUsers.filter((u) => u.level === broadcast.targetFilter.level);
        }
        await updateLineBroadcast(input.id, { status: "sending" });
        const messageText = `${broadcast.title}\n\n${broadcast.message}`;
        const pushResults = await Promise.allSettled(
          targets
            .filter((u) => !!u.lineUserId)
            .map(async (u) => {
              const res = await fetch("https://api.line.me/v2/bot/message/push", {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  Authorization: `Bearer ${channelToken.value}`,
                },
                body: JSON.stringify({
                  to: u.lineUserId,
                  messages: [
                    { type: "text", text: messageText },
                    ...(broadcast.imageUrl
                      ? [
                          {
                            type: "image",
                            originalContentUrl: broadcast.imageUrl,
                            previewImageUrl: broadcast.imageUrl,
                          },
                        ]
                      : []),
                  ],
                }),
              });
              if (res.ok) {
                await writePushLog({
                  event: "broadcast" as any,
                  lineUserId: u.lineUserId,
                  userId: u.id,
                  message: messageText,
                  status: "sent",
                });
              } else {
                await writePushLog({
                  event: "broadcast" as any,
                  lineUserId: u.lineUserId,
                  userId: u.id,
                  message: messageText,
                  status: "failed",
                  errorMessage: `HTTP ${res.status}`,
                });
                throw new Error(`HTTP ${res.status}`);
              }
            })
        );
        const sentCount = pushResults.filter((r) => r.status === "fulfilled").length;
        const failedCount = pushResults.filter((r) => r.status === "rejected").length;
        await updateLineBroadcast(input.id, {
          status: "sent",
          sentCount,
          failedCount,
          sentAt: new Date(),
        });
        await createActivityLog({
          action: "SEND_LINE_BROADCAST",
          targetId: String(input.id),
          details: `sent:${sentCount},failed:${failedCount}`,
          userId: ctx.user.id,
          userEmail: ctx.user.email ?? "",
        });
        return { sentCount, failedCount };
      }),

    linkedUsers: adminProcedure.query(() => getLineLinkedUsers()),

    sendTest: adminProcedure
      .input(z.object({ lineUserId: z.string().min(1) }))
      .mutation(async ({ ctx, input }) => {
        const channelToken = await getSettingByKey("line_channel_access_token");
        if (!channelToken?.value)
          throw new TRPCError({ code: "BAD_REQUEST", message: "LINE Channel Access Token 尚未設定" });
        const now = new Date().toLocaleString("zh-TW", { timeZone: "Asia/Taipei" });
        const testMessage = `【測試推播】\n\n這是一則測試訊息，用於確認 LINE 推播格式與品牌 Logo 是否正確顯示。\n\n發送者：${ctx.user.name || ctx.user.email || "管理員"}\n時間：${now}`;
        const result = await sendLinePush({
          lineUserId: input.lineUserId,
          message: testMessage,
          event: "status_delivered",
          userId: ctx.user.id,
        });
        await createActivityLog({
          action: "SEND_LINE_TEST",
          targetId: input.lineUserId,
          details: `result:${result}`,
          userId: ctx.user.id,
          userEmail: ctx.user.email ?? "",
        });
        return { success: result };
      }),
  }),

  // ─── LINE Push Logs ───
  linePushLogs: router({
    list: adminProcedure
      .input(
        z.object({
          page: z.number().min(1).default(1),
          limit: z.number().min(1).max(100).default(50),
          status: z.string().optional(),
          event: z.string().optional(),
        })
      )
      .query(({ input }) => listLinePushLogs(input)),
  }),

  // ─── Notes ───
  notes: router({
    list: adminProcedure
      .input(
        z.object({
          page: z.number().min(1).default(1),
          limit: z.number().min(1).max(100).default(20),
          search: z.string().optional(),
          isPublished: z.boolean().optional(),
        })
      )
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
        await createActivityLog({
          action: "ADMIN_TOGGLE_NOTE_PUBLISH",
          targetId: String(input.id),
          details: `isPublished:${input.isPublished}`,
          userId: ctx.user.id,
          userEmail: ctx.user.email ?? "",
        });
        return { success: true };
      }),

    toggleFeatured: adminProcedure
      .input(z.object({ id: z.number(), isFeatured: z.boolean() }))
      .mutation(async ({ input, ctx }) => {
        await updateNote(input.id, { isFeatured: input.isFeatured });
        await createActivityLog({
          action: "ADMIN_TOGGLE_NOTE_FEATURED",
          targetId: String(input.id),
          details: `isFeatured:${input.isFeatured}`,
          userId: ctx.user.id,
          userEmail: ctx.user.email ?? "",
        });
        return { success: true };
      }),

    delete: adminProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input, ctx }) => {
        await deleteNote(input.id);
        await createActivityLog({
          action: "ADMIN_DELETE_NOTE",
          targetId: String(input.id),
          details: "",
          userId: ctx.user.id,
          userEmail: ctx.user.email ?? "",
        });
        return { success: true };
      }),
  }),

  // ─── Cloudinary Settings ───
  cloudinary: router({
    getSettings: adminProcedure.query(async () => {
      const [cloudNameSetting, apiKeySetting] = await Promise.all([
        getSettingByKey("cloudinary_cloud_name"),
        getSettingByKey("cloudinary_api_key"),
      ]);
      return {
        cloudName: cloudNameSetting?.value ?? "",
        apiKey: apiKeySetting?.value ?? "",
      };
    }),

    saveSettings: adminProcedure
      .input(
        z.object({
          cloudName: z.string().min(1, "請填寫 Cloud Name"),
          apiKey: z.string().min(1, "請填寫 API Key"),
          apiSecret: z.string().min(1, "請填寫 API Secret"),
        })
      )
      .mutation(async ({ ctx, input }) => {
        await Promise.all([
          upsertSetting("cloudinary_cloud_name", input.cloudName),
          upsertSetting("cloudinary_api_key", input.apiKey),
          upsertSetting("cloudinary_api_secret", input.apiSecret),
        ]);
        await createActivityLog({
          action: "UPDATE_CLOUDINARY_SETTINGS",
          targetId: "cloudinary",
          details: `cloud_name:${input.cloudName}`,
          userId: ctx.user.id,
          userEmail: ctx.user.email ?? "",
        });
        return { success: true };
      }),

    testConnection: adminProcedure
      .input(
        z.object({
          cloudName: z.string().min(1),
          apiKey: z.string().min(1),
          apiSecret: z.string().min(1),
        })
      )
      .mutation(async ({ input }) => {
        return testCloudinaryConnection(input.cloudName, input.apiKey, input.apiSecret);
      }),
  }),

  // ─── LINE Push Templates ───
  pushTemplates: router({
    list: adminProcedure.query(async () => {
      const stored = await listLinePushTemplates() as Array<{ event: string; title: string; body: string; isAdminTarget?: boolean; isEnabled?: boolean }>;
      const byEvent = new Map(stored.map((item) => [item.event, item]));
      return LINE_NOTIFICATION_EVENTS.map(({ key: event }) => byEvent.get(event) ?? ({ event, title: PUSH_EVENT_LABELS[event as keyof typeof PUSH_EVENT_LABELS], body: "{{message}}", isAdminTarget: event.endsWith("_admin"), isEnabled: true }));
    }),

    upsert: adminProcedure
      .input(
        z.object({
          event: z.string().min(1),
          title: z.string().min(1),
          body: z.string().min(1),
          isAdminTarget: z.boolean().optional().default(false),
          isEnabled: z.boolean().optional().default(true),
        })
      )
      .mutation(async ({ ctx, input }) => {
        if (!isLineNotificationEvent(input.event)) throw new TRPCError({ code: "BAD_REQUEST", message: "此通知事件未開放編輯" });
        await upsertLinePushTemplate(input);
        await createActivityLog({
          action: "UPSERT_PUSH_TEMPLATE",
          targetId: input.event,
          details: JSON.stringify({ title: input.title }),
          userId: ctx.user.id,
          userEmail: ctx.user.email ?? "",
        });
        return { success: true };
      }),

    delete: adminProcedure
      .input(z.object({ event: z.string().min(1) }))
      .mutation(async ({ ctx, input }) => {
        if (!isLineNotificationEvent(input.event)) throw new TRPCError({ code: "BAD_REQUEST", message: "此通知事件未開放編輯" });
        await deleteLinePushTemplate(input.event);
        await createActivityLog({
          action: "DELETE_PUSH_TEMPLATE",
          targetId: input.event,
          details: "",
          userId: ctx.user.id,
          userEmail: ctx.user.email ?? "",
        });
        return { success: true };
      }),
  }),
});

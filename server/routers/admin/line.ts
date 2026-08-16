import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { adminProcedure, router } from "../../_core/trpc";
import { assertExternalEffectAllowed } from "../../_core/staging";
import {
  createActivityLog,
  createLineBroadcast,
  deleteLineBroadcast,
  getLineBroadcastById,
  getLineLinkedUsers,
  getSettingByKey,
  listLineBroadcasts,
  updateLineBroadcast,
} from "../../db";
import { sendLinePush, writePushLog } from "../../linePush";

const broadcastTargetFilter = z.object({
  level: z.string().min(1).max(32).optional(),
  userIds: z.union([z.array(z.number().int().positive()).min(1).max(200), z.string().min(1).max(2000)]).optional(),
}).optional();

const normalizeTargetUserIds = (value: number[] | string | undefined) => (Array.isArray(value) ? value : String(value ?? "").split(",").map(Number)).filter((id) => Number.isInteger(id) && id > 0);

export const lineBroadcastRouter = router({
  list: adminProcedure
    .input(z.object({ page: z.number().min(1).default(1), limit: z.number().min(1).max(100).default(20), status: z.string().optional() }))
    .query(({ input }) => listLineBroadcasts(input)),
  getById: adminProcedure.input(z.object({ id: z.number() })).query(({ input }) => getLineBroadcastById(input.id)),
  create: adminProcedure
    .input(z.object({ title: z.string().min(1).max(256), message: z.string().min(1).max(5000), imageUrl: z.string().url().optional(), targetType: z.enum(["all", "specific", "level"]).default("all"), targetFilter: broadcastTargetFilter }).superRefine((value, ctx) => {
      if (value.targetType === "level" && !value.targetFilter?.level) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "會員等級廣播必須選擇會員等級", path: ["targetFilter", "level"] });
      if (value.targetType === "specific" && !value.targetFilter?.userIds?.length) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "指定會員廣播至少須選擇一位已綁定會員", path: ["targetFilter", "userIds"] });
    }))
    .mutation(async ({ ctx, input }) => {
      const id = await createLineBroadcast({ ...input, sentBy: ctx.user.id });
      await createActivityLog({ action: "CREATE_LINE_BROADCAST", targetId: String(id), details: JSON.stringify({ title: input.title, targetType: input.targetType, hasImage: Boolean(input.imageUrl) }), userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
      return { id };
    }),
  update: adminProcedure
    .input(z.object({ id: z.number().int().positive(), title: z.string().min(1).max(256).optional(), message: z.string().min(1).max(5000).optional(), imageUrl: z.string().url().optional(), targetType: z.enum(["all", "specific", "level"]).optional(), targetFilter: broadcastTargetFilter }))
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
      assertExternalEffectAllowed("LINE 廣播推播");
      const broadcast = await getLineBroadcastById(input.id);
      if (!broadcast) throw new TRPCError({ code: "NOT_FOUND", message: "推播不存在" });
      const channelToken = await getSettingByKey("line_channel_access_token");
      if (!channelToken?.value) throw new TRPCError({ code: "BAD_REQUEST", message: "LINE Channel Access Token 尚未設定" });
      const linkedUsers = await getLineLinkedUsers();
      let targets = linkedUsers;
      if (broadcast.targetType === "level" && broadcast.targetFilter?.level) {
        targets = linkedUsers.filter((user) => user.level === broadcast.targetFilter.level);
      } else if (broadcast.targetType === "specific") {
        const userIds = normalizeTargetUserIds(broadcast.targetFilter?.userIds);
        if (!userIds.length) throw new TRPCError({ code: "BAD_REQUEST", message: "指定會員廣播缺少會員名單" });
        targets = linkedUsers.filter((user) => userIds.includes(user.id));
      }
      await updateLineBroadcast(input.id, { status: "sending" });
      const messageText = `${broadcast.title}\n\n${broadcast.message}`;
      const pushResults = await Promise.allSettled(
        targets.filter((user) => !!user.lineUserId).map(async (user) => {
          const response = await fetch("https://api.line.me/v2/bot/message/push", {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${channelToken.value}` },
            body: JSON.stringify({ to: user.lineUserId, messages: [{ type: "text", text: messageText }, ...(broadcast.imageUrl ? [{ type: "image", originalContentUrl: broadcast.imageUrl, previewImageUrl: broadcast.imageUrl }] : [])] }),
          });
          if (response.ok) {
            await writePushLog({ event: "broadcast" as any, lineUserId: user.lineUserId, userId: user.id, message: messageText, status: "sent" });
          } else {
            await writePushLog({ event: "broadcast" as any, lineUserId: user.lineUserId, userId: user.id, message: messageText, status: "failed", errorMessage: `HTTP ${response.status}` });
            throw new Error(`HTTP ${response.status}`);
          }
        })
      );
      const sentCount = pushResults.filter((result) => result.status === "fulfilled").length;
      const failedCount = pushResults.filter((result) => result.status === "rejected").length;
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
});

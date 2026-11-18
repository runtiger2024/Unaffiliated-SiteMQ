import { and, count, eq, isNull } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { notifications } from "../../drizzle/schema";
import { getDb } from "../db";

export async function getUnreadNotificationSummary(userId: number): Promise<{ unreadCount: number }> {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "通知暫時無法讀取，請稍後重試" });
  const [row] = await db.select({ count: count() }).from(notifications)
    .where(and(eq(notifications.userId, userId), eq(notifications.isRead, false), isNull(notifications.memberHiddenAt)));
  return { unreadCount: Number(row?.count ?? 0) };
}

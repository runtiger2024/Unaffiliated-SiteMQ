import { TRPCError } from "@trpc/server";
import { createHash } from "node:crypto";
import { getDb, withTransaction } from "../db";
import { and, eq, asc, sql } from "drizzle-orm";
import {
  mallOrders,
  mallFulfillmentGroups,
  mallOrderEvents,
  notifications,
  notificationOutbox,
  users,
  systemSettings,
} from "../../drizzle/schema";
import type { MallOrder, MallFulfillmentGroup } from "../../drizzle/schema";
import { isTrustedHttpsUrl, toUtcIso } from "../../shared/mall";
export { getDb, withTransaction };
export type Database = NonNullable<Awaited<ReturnType<typeof getDb>>>;
export type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];
export type Reader = Pick<Database, "select">;
export const now = () => new Date();
export const iso = (value: Date | null) => (value ? toUtcIso(value) : null);
export function fail(
  message: string,
  code: "BAD_REQUEST" | "NOT_FOUND" | "CONFLICT" | "FORBIDDEN" = "BAD_REQUEST"
): never {
  throw new TRPCError({ code, message });
}
export function guard<T>(fn: () => T): T {
  try {
    return fn();
  } catch (e) {
    if (e instanceof TRPCError) throw e;
    fail(e instanceof Error ? e.message : "目前無法完成此操作");
  }
}
export async function database(): Promise<Database> {
  const db = await getDb();
  if (!db) fail("服務暫時無法使用，請稍後重試");
  return db;
}
/** Per-member cart mutations and checkout share this lock, before any cart row. */
export async function cartLock(tx: Tx, userId: number) {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(39401, ${userId})`);
}
export function checkoutHash(input: {
  cartItemIds: number[];
  recipient: unknown;
  invoice: unknown;
  customerNote?: string;
}) {
  return createHash("sha256")
    .update(
      JSON.stringify({
        cartItemIds: [...input.cartItemIds].sort((a, b) => a - b),
        recipient: input.recipient,
        invoice: input.invoice,
        customerNote: input.customerNote ?? "",
      })
    )
    .digest("hex");
}
export async function orderLock(
  tx: Tx,
  id: number,
  userId?: number
): Promise<MallOrder> {
  const [order] = await tx
    .select()
    .from(mallOrders)
    .where(
      userId === undefined
        ? eq(mallOrders.id, id)
        : and(eq(mallOrders.id, id), eq(mallOrders.userId, userId))
    )
    .for("update");
  if (!order) fail("找不到訂單", "NOT_FOUND");
  return order;
}
/** Discovery never locks a child before its parent; all actions serialize on order. */
export async function groupLock(
  tx: Tx,
  id: number,
  userId?: number
): Promise<{ order: MallOrder; group: MallFulfillmentGroup }> {
  const [found] = await tx
    .select()
    .from(mallFulfillmentGroups)
    .where(eq(mallFulfillmentGroups.id, id));
  if (!found) fail("找不到配送批次", "NOT_FOUND");
  const order = await orderLock(tx, found.orderId, userId);
  const [group] = await tx
    .select()
    .from(mallFulfillmentGroups)
    .where(
      and(
        eq(mallFulfillmentGroups.id, id),
        eq(mallFulfillmentGroups.orderId, order.id)
      )
    )
    .for("update");
  if (!group) fail("找不到配送批次", "NOT_FOUND");
  return { order, group };
}
export async function bumpOrder(
  tx: Tx,
  id: number,
  changes: Partial<typeof mallOrders.$inferInsert> = {}
) {
  await tx
    .update(mallOrders)
    .set({
      ...changes,
      revision: sql`${mallOrders.revision} + 1`,
      updatedAt: now(),
    })
    .where(eq(mallOrders.id, id));
}
/** Event dedupe and in-app notification/outbox are one transaction. No nested getDb. */
export async function event(
  tx: Tx,
  order: MallOrder,
  actor: number | null,
  type: string,
  message: string,
  key: string,
  groupId: number | null = null,
  metadata?: Record<string, unknown>
) {
  const inserted = await tx
    .insert(mallOrderEvents)
    .values({
      orderId: order.id,
      userId: order.userId,
      actorUserId: actor,
      type,
      message,
      dedupeKey: key,
      groupId,
      metadata,
    })
    .onConflictDoNothing()
    .returning({ id: mallOrderEvents.id });
  if (!inserted.length || order.userId === null) return;
  const link = `/mall/orders/${order.id}?orderId=${order.id}`;
  const [notification] = await tx
    .insert(notifications)
    .values({
      userId: order.userId,
      title: "商城訂單通知",
      message,
      type: "mall",
      link,
    })
    .returning({ id: notifications.id });
  const [recipient] = await tx
    .select({ lineUserId: users.lineUserId })
    .from(users)
    .where(eq(users.id, order.userId));
  if (notification && recipient?.lineUserId)
    await tx
      .insert(notificationOutbox)
      .values({
        notificationId: notification.id,
        userId: order.userId,
        lineUserId: recipient.lineUserId,
        event: "mall_order",
        message: `【小跑豬】${message}`,
        actionUrl: link,
      });
}
export async function settingValue(db: Reader, key: string): Promise<unknown> {
  const [row] = await db
    .select({ value: systemSettings.value })
    .from(systemSettings)
    .where(eq(systemSettings.key, key));
  const value: unknown = row?.value;
  if (typeof value === "string") {
    try {
      return JSON.parse(value);
    } catch {
      return value;
    }
  }
  return value;
}
/** Same configured Cloudinary account as existing uploads; never download URLs. */
export async function assertUploadUrls(
  db: Reader,
  urls: readonly (string | null | undefined)[]
) {
  const configured = await settingValue(db, "cloudinary_cloud_name");
  const cloud =
    typeof configured === "string"
      ? configured
      : process.env.CLOUDINARY_CLOUD_NAME;
  for (const value of urls) {
    if (!value) continue;
    if (!cloud || !isTrustedHttpsUrl(value, ["res.cloudinary.com"]))
      fail("請使用系統上傳的圖片");
    const url = new URL(value);
    if (decodeURIComponent(url.pathname.split("/")[1] ?? "") !== cloud)
      fail("請使用系統上傳的圖片");
  }
}
export async function sortedSkus(tx: Tx, ids: number[]) {
  const { mallSkus } = await import("../../drizzle/schema");
  const { inArray } = await import("drizzle-orm");
  return tx
    .select()
    .from(mallSkus)
    .where(
      inArray(
        mallSkus.id,
        Array.from(new Set(ids)).sort((a, b) => a - b)
      )
    )
    .orderBy(asc(mallSkus.id))
    .for("update");
}

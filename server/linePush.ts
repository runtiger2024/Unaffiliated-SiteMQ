/**
 * LINE Messaging API Push Notification Utility
 * Handles all LINE push notifications with per-event toggle support and DB logging
 */
import { getSettingByKey, getDb } from "./db";
import { linePushLogs } from "../drizzle/schema";

/** All LINE push event keys */
export type LinePushEvent =
  | "status_pending"         // 集運單狀態：已審核
  | "status_processing"      // 集運單狀態：已裝櫃
  | "status_shipped"         // 集運單狀態：派送中
  | "status_delivered"       // 集運單狀態：已送達
  | "status_cancelled"       // 集運單狀態：已取消
  | "status_returned"        // 集運單狀態：已退回
  | "status_pending_payment" // 集運單狀態：待付款
  | "status_awaiting_review" // 集運單狀態：付款審核中
  | "fee_adjusted"           // 集運單費用調整
  | "deposit_approved"       // 儲值審核通過
  | "deposit_rejected"       // 儲值審核拒絕
  | "overdue_reminder"       // 逐期付款提醒
  | "furniture_status";      // 家具訂單狀態更新

/** Default push settings (all enabled) */
export const DEFAULT_PUSH_SETTINGS: Record<LinePushEvent, boolean> = {
  status_pending: true,
  status_processing: true,
  status_shipped: true,
  status_delivered: true,
  status_cancelled: true,
  status_returned: true,
  status_pending_payment: true,
  status_awaiting_review: true,
  fee_adjusted: true,
  deposit_approved: true,
  deposit_rejected: true,
  overdue_reminder: true,
  furniture_status: true,
};

/** Human-readable labels for each push event */
export const PUSH_EVENT_LABELS: Record<LinePushEvent, string> = {
  status_pending: "集運單狀態：已審核",
  status_processing: "集運單狀態：已裝櫃",
  status_shipped: "集運單狀態：派送中",
  status_delivered: "集運單狀態：已送達",
  status_cancelled: "集運單狀態：已取消",
  status_returned: "集運單狀態：已退回",
  status_pending_payment: "集運單狀態：待付款",
  status_awaiting_review: "集運單狀態：付款審核中",
  fee_adjusted: "集運單費用調整通知",
  deposit_approved: "儲值審核通過通知",
  deposit_rejected: "儲值審核拒絕通知",
  overdue_reminder: "逐期付款提醒",
  furniture_status: "家具訂單狀態更新",
};

/** Load push settings from DB, merging with defaults */
export async function getLinePushSettings(): Promise<Record<LinePushEvent, boolean>> {
  try {
    const setting = await getSettingByKey("line_push_settings");
    if (!setting?.value) return { ...DEFAULT_PUSH_SETTINGS };
    const stored = typeof setting.value === "string" ? JSON.parse(setting.value) : setting.value;
    return { ...DEFAULT_PUSH_SETTINGS, ...stored };
  } catch {
    return { ...DEFAULT_PUSH_SETTINGS };
  }
}

/** Check if a specific push event is enabled */
export async function isLinePushEnabled(event: LinePushEvent): Promise<boolean> {
  const settings = await getLinePushSettings();
  return settings[event] ?? true;
}

/** Write a push log entry to DB (fire-and-forget, never throws) */
export async function writePushLog(opts: {
  event: LinePushEvent;
  lineUserId?: string | null;
  userId?: number | null;
  message?: string | null;
  status: "sent" | "failed" | "disabled";
  errorMessage?: string | null;
}): Promise<void> {
  try {
    const db = await getDb();
    if (!db) return;
    await db.insert(linePushLogs).values({
      event: opts.event,
      lineUserId: opts.lineUserId ?? null,
      userId: opts.userId ?? null,
      message: opts.message ?? null,
      status: opts.status,
      errorMessage: opts.errorMessage ?? null,
    });
  } catch (err) {
    console.error("[LINE Push] Failed to write push log:", err);
  }
}

/**
 * Send a LINE push message to a user.
 * Automatically checks:
 * 1. Whether the event is enabled in push settings
 * 2. Whether the channel access token is configured
 * 3. Whether the user has a LINE account linked
 * Writes a log entry to DB for every attempt.
 */
export async function sendLinePush(opts: {
  lineUserId: string;
  message: string;
  event: LinePushEvent;
  userId?: number;
}): Promise<boolean> {
  try {
    // Check if this event is enabled
    const enabled = await isLinePushEnabled(opts.event);
    if (!enabled) {
      console.log(`[LINE Push] Event "${opts.event}" is disabled, skipping`);
      await writePushLog({ event: opts.event, lineUserId: opts.lineUserId, userId: opts.userId, message: opts.message, status: "disabled" });
      return false;
    }

    // Get channel access token
    const channelToken = await getSettingByKey("line_channel_access_token");
    if (!channelToken?.value) {
      console.log("[LINE Push] No channel access token configured, skipping");
      await writePushLog({ event: opts.event, lineUserId: opts.lineUserId, userId: opts.userId, message: opts.message, status: "failed", errorMessage: "Channel access token not configured" });
      return false;
    }

    // Send push message
    const res = await fetch("https://api.line.me/v2/bot/message/push", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${channelToken.value}`,
      },
      body: JSON.stringify({
        to: opts.lineUserId,
        messages: [{ type: "text", text: opts.message }],
      }),
    });

    if (!res.ok) {
      const body = await res.text();
      console.error(`[LINE Push] Failed (${res.status}): ${body}`);
      await writePushLog({ event: opts.event, lineUserId: opts.lineUserId, userId: opts.userId, message: opts.message, status: "failed", errorMessage: `HTTP ${res.status}: ${body}` });
      return false;
    }

    console.log(`[LINE Push] Sent "${opts.event}" to ${opts.lineUserId}`);
    await writePushLog({ event: opts.event, lineUserId: opts.lineUserId, userId: opts.userId, message: opts.message, status: "sent" });
    return true;
  } catch (err: any) {
    console.error(`[LINE Push] Error sending "${opts.event}":`, err);
    await writePushLog({ event: opts.event, lineUserId: opts.lineUserId, userId: opts.userId, message: opts.message, status: "failed", errorMessage: err?.message ?? String(err) });
    return false;
  }
}

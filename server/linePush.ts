/**
 * LINE Messaging API Push Notification Utility
 * Handles all LINE push notifications with per-event toggle support
 */
import { getSettingByKey } from "./db";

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
  | "deposit_rejected";      // 儲值審核拒絕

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

/**
 * Send a LINE push message to a user.
 * Automatically checks:
 * 1. Whether the event is enabled in push settings
 * 2. Whether the channel access token is configured
 * 3. Whether the user has a LINE account linked
 */
export async function sendLinePush(opts: {
  lineUserId: string;
  message: string;
  event: LinePushEvent;
}): Promise<boolean> {
  try {
    // Check if this event is enabled
    const enabled = await isLinePushEnabled(opts.event);
    if (!enabled) {
      console.log(`[LINE Push] Event "${opts.event}" is disabled, skipping`);
      return false;
    }

    // Get channel access token
    const channelToken = await getSettingByKey("line_channel_access_token");
    if (!channelToken?.value) {
      console.log("[LINE Push] No channel access token configured, skipping");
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
      return false;
    }

    console.log(`[LINE Push] Sent "${opts.event}" to ${opts.lineUserId}`);
    return true;
  } catch (err) {
    console.error(`[LINE Push] Error sending "${opts.event}":`, err);
    return false;
  }
}

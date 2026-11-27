/**
 * LINE Messaging API Push Notification Utility
 * Handles all LINE push notifications with per-event toggle support and DB logging.
 * Uses Flex Message (bubble card) format for rich visual presentation.
 */
import { getSettingByKey, getDb, getLinePushTemplateByEvent } from "./db";
import { linePushLogs } from "../drizzle/schema";
import { ENV } from "./_core/env";
import { externalEffectBlockedMessage } from "./_core/staging";
import { requestLinePush } from "./linePushTransport";

/** Known stale/invalid domains that should be ignored */
const STALE_DOMAINS = ["onrender.com", "localhost", "127.0.0.1", "0.0.0.0"];

export async function getSiteUrl(): Promise<string> {
  // 1. ENV variable takes highest priority
  if (ENV.appUrl) {
    const url = ENV.appUrl.replace(/\/$/, "");
    const isStale = STALE_DOMAINS.some(d => url.includes(d));
    if (!isStale) return url;
  }
  // 2. DB setting
  try {
    const setting = await getSettingByKey("site_url");
    if (setting?.value) {
      const url = String(setting.value).replace(/\/$/, "");
      const isStale = STALE_DOMAINS.some(d => url.includes(d));
      if (!isStale) return url;
    }
  } catch {}
  // 3. Final fallback: hardcoded production domain
  return "https://run-piggy.com";
}

/** All LINE push event keys */
export type LinePushEvent =
  | "status_pending"         // 集運單狀態：已審核
  | "status_ocean_express"   // 集運單狀態：已轉海快
  | "status_processing"      // 集運單狀態：已裝櫃
  | "status_customs_inspection" // 集運單狀態：海關查驗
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
  | "furniture_status"       // 家具訂單狀態更新
  | "mall_order"             // 商城訂單通知
  | "package_received"       // 包裹已入庫通知
  | "package_received_admin"  // 包裹已入庫通知（推播給管理員）
  | "new_shipment_admin"      // 新集運單通知（推播給管理員）
  | "claim_review_approved"   // 無主包裹認領審核通過
  | "claim_review_rejected"   // 無主包裹認領審核拒絕
  | "topup_request_admin"     // 新儲值申請通知（推播給管理員）
  | "payment_proof_admin"     // 新付款憑證通知（推播給管理員）
  | "claim_request_admin"    // 無主包裹認領申請通知（推播給管理員）
  | "agent_application_admin" // 代理年費申請（管理員；預設關閉）
  | "agent_payment_proof_admin" // 代理真實銀行憑證（管理員；預設關閉）
  | "agent_subscription_approved" // 星星老闆資格核准（客戶；獨立開關）
  | "package_pre_alert_admin"; // 客戶預報包裹通知（推播給管理員）

/** Existing defaults preserved; new agent manager events require explicit opt-in. */
export const DEFAULT_PUSH_SETTINGS: Record<LinePushEvent, boolean> = {
  status_pending: true,
  status_ocean_express: true,
  status_processing: true,
  status_customs_inspection: true,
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
  mall_order: true,
  package_received: true,
  package_received_admin: true,
  new_shipment_admin: true,
  claim_review_approved: true,
  claim_review_rejected: true,
  topup_request_admin: true,
  payment_proof_admin: true,
  claim_request_admin: true,
  package_pre_alert_admin: true,
  agent_application_admin: false,
  agent_payment_proof_admin: false,
  agent_subscription_approved: true,
};

/** Human-readable labels for each push event */
export const PUSH_EVENT_LABELS: Record<LinePushEvent, string> = {
  status_pending: "集運單狀態：已審核",
  status_ocean_express: "集運單狀態：已轉海快",
  status_processing: "集運單狀態：已裝櫃",
  status_customs_inspection: "集運單狀態：海關查驗",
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
  mall_order: "商城訂單通知",
  package_received: "包裹已入庫通知",
  package_received_admin: "包裹入庫通知（管理員）",
  new_shipment_admin: "新集運單通知（管理員）",
  claim_review_approved: "無主包裹認領審核通過",
  claim_review_rejected: "無主包裹認領審核拒絕",
  topup_request_admin: "新儲值申請通知（管理員）",
  payment_proof_admin: "新付款憑證通知（管理員）",
  claim_request_admin: "無主包裹認領申請通知（管理員）",
  package_pre_alert_admin: "客戶預報包裹通知（管理員）",
  agent_application_admin: "星星老闆年費申請通知（管理員）",
  agent_payment_proof_admin: "星星老闆銀行費用憑證待審通知（管理員）",
  agent_subscription_approved: "星星老闆資格核准通知（客戶）",
};

/** Event → header color mapping */
const EVENT_COLORS: Record<LinePushEvent, string> = {
  status_pending:         "#4CAF50",  // 綠
  status_ocean_express:   "#0097A7",  // 青藍
  status_processing:      "#2196F3",  // 藍
  status_customs_inspection: "#FF9800",  // 橙
  status_shipped:         "#2196F3",  // 藍
  status_delivered:       "#4CAF50",  // 綠
  status_cancelled:       "#9E9E9E",  // 灰
  status_returned:        "#FF9800",  // 橙
  status_pending_payment: "#FF5722",  // 紅橙
  status_awaiting_review: "#FF9800",  // 橙
  fee_adjusted:           "#9C27B0",  // 紫
  deposit_approved:       "#4CAF50",  // 綠
  deposit_rejected:       "#F44336",  // 紅
  overdue_reminder:       "#FF5722",  // 紅橙
  furniture_status:       "#795548",  // 棕
  mall_order:             "#1E88E5",  // 品牌藍
  package_received:       "#009688",  // 青
  package_received_admin: "#1565C0",  // 深藍（管理員用）
  new_shipment_admin:     "#1565C0",  // 深藍（管理員用）
  claim_review_approved:  "#4CAF50",  // 綠
  claim_review_rejected:  "#F44336",  // 紅
  topup_request_admin:    "#1565C0",  // 深藍（管理員用）
  payment_proof_admin:    "#1565C0",  // 深藍（管理員用）
  claim_request_admin:    "#1565C0",  // 深藍（管理員用）
  package_pre_alert_admin: "#0277BD",  // 深藍（管理員用）
  agent_application_admin: "#1565C0",
  agent_payment_proof_admin: "#1565C0",
  agent_subscription_approved: "#4CAF50",
};

/** Event → icon emoji */
const EVENT_ICONS: Record<LinePushEvent, string> = {
  status_pending:         "✅",
  status_ocean_express:   "⚡",
  status_processing:      "📦",
  status_customs_inspection: "🔎",
  status_shipped:         "🚢",
  status_delivered:       "🎉",
  status_cancelled:       "❌",
  status_returned:        "↩️",
  status_pending_payment: "💳",
  status_awaiting_review: "🔍",
  fee_adjusted:           "💰",
  deposit_approved:       "✅",
  deposit_rejected:       "❌",
  overdue_reminder:       "⏰",
  furniture_status:       "🛋️",
  mall_order:             "🛒",
  package_received:       "📬",
  package_received_admin: "📦",
  new_shipment_admin:     "🆕",
  claim_review_approved:  "✅",
  claim_review_rejected:  "⚠️",
  topup_request_admin:    "💰",
  payment_proof_admin:    "🧾",
  claim_request_admin:    "📦",
  package_pre_alert_admin: "📋",
  agent_application_admin: "📋",
  agent_payment_proof_admin: "🧾",
  agent_subscription_approved: "✅",
};

/**
 * Build a LINE Flex Message bubble from a plain text message.
 * Parses lines like "Key：Value" into a table layout inside the card body.
 * If VITE_APP_LOGO env var is set, shows brand logo image in header.
 */
function buildFlexMessage(opts: {
  event: LinePushEvent;
  title: string;
  message: string;
  actionUrl?: string;
  logoUrl?: string;
}): object {
  const color = EVENT_COLORS[opts.event] ?? "#1E88E5";
  const icon = EVENT_ICONS[opts.event] ?? "📢";
  // Brand logo URL from env var or passed in opts
  const logoUrl = opts.logoUrl || process.env.VITE_APP_LOGO || "";

  // Parse message into lines, split "key：value" pairs
  const rawLines = opts.message
    .split("\n")
    .map(l => l.trim())
    .filter(l => l.length > 0 && !l.startsWith("【") && !l.includes("請登入"));

  const rows: { key: string; value: string }[] = [];
  const freeLines: string[] = [];

  for (const line of rawLines) {
    const colonIdx = line.indexOf("：");
    if (colonIdx > 0 && colonIdx < 12) {
      rows.push({ key: line.slice(0, colonIdx), value: line.slice(colonIdx + 1) });
    } else {
      freeLines.push(line);
    }
  }

  // Build body contents
  const bodyContents: object[] = [];

  // Key-value rows
  if (rows.length > 0) {
    for (const row of rows) {
      bodyContents.push({
        type: "box",
        layout: "horizontal",
        contents: [
          {
            type: "text",
            text: row.key,
            color: "#888888",
            size: "sm",
            flex: 2,
          },
          {
            type: "text",
            text: row.value,
            color: "#333333",
            size: "sm",
            flex: 3,
            wrap: true,
            weight: "bold",
          },
        ],
        margin: "sm",
      });
    }
  }

  // Free-form lines
  if (freeLines.length > 0) {
    if (rows.length > 0) {
      bodyContents.push({ type: "separator", margin: "md" });
    }
    for (const line of freeLines) {
      bodyContents.push({
        type: "text",
        text: line,
        color: "#555555",
        size: "sm",
        wrap: true,
        margin: "sm",
      });
    }
  }

  // Footer action button
  const footerContents: object[] = [
    {
      type: "button",
      style: "primary",
      color: color,
      height: "sm",
      action: {
        type: "uri",
        label: "查看詳情",
        uri: opts.actionUrl ?? "https://line.me",
      },
    },
  ];

  return {
    type: "flex",
    altText: opts.message.slice(0, 400),
    contents: {
      type: "bubble",
      size: "kilo",
      header: {
        type: "box",
        layout: "vertical",
        backgroundColor: color,
        paddingAll: "16px",
        contents: [
          {
            type: "box",
            layout: "horizontal",
            contents: [
              // 如果有 Logo URL，顯示品牌圖片；否則顯示 emoji icon
              ...(logoUrl ? [
                {
                  type: "image",
                  url: logoUrl,
                  size: "xxs",
                  flex: 0,
                  aspectMode: "fit",
                  aspectRatio: "1:1",
                  margin: "none",
                }
              ] : [
                {
                  type: "text",
                  text: icon,
                  size: "xl",
                  flex: 0,
                }
              ]),
              {
                type: "text",
                text: opts.title,
                color: "#FFFFFF",
                size: "md",
                weight: "bold",
                flex: 1,
                margin: "sm",
                wrap: true,
              },
            ],
          },
        ],
      },
      body: {
        type: "box",
        layout: "vertical",
        paddingAll: "16px",
        spacing: "none",
        contents: bodyContents.length > 0 ? bodyContents : [
          {
            type: "text",
            text: opts.message.slice(0, 200),
            wrap: true,
            size: "sm",
            color: "#555555",
          },
        ],
      },
      footer: {
        type: "box",
        layout: "vertical",
        paddingAll: "12px",
        contents: footerContents,
      },
      styles: {
        header: { separator: false },
        footer: { separator: true },
      },
    },
  };
}

/** Extract title from the plain text message (first line or event label) */
function extractTitle(message: string, event: LinePushEvent): string {
  const firstLine = message.split("\n")[0].trim();
  // Strip 【...】 prefix if present
  const stripped = firstLine.replace(/^【.*?】/, "").trim();
  return stripped || PUSH_EVENT_LABELS[event] || "小跑豬家具專線";
}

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
  if (event === "agent_application_admin" || event === "agent_payment_proof_admin" || event === "agent_subscription_approved") return settings[event] === true;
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
  packageId?: number;
  claimActivityId?: number;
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
      ...(opts.packageId !== undefined ? { packageId: opts.packageId } : {}),
      ...(opts.claimActivityId !== undefined ? { claimActivityId: opts.claimActivityId } : {}),
    });
  } catch (err) {
    console.error("[LINE Push] Failed to write push log:", err);
  }
}

/**
 * Send a LINE push message to a user using Flex Message card format.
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
  /** Optional deep link URL shown in the "查看詳情" button */
  actionUrl?: string;
  packageId?: number;
  claimActivityId?: number;
}): Promise<boolean> {
  const writeLog = (entry: Parameters<typeof writePushLog>[0]) => writePushLog({
    ...entry,
    ...(opts.packageId !== undefined ? { packageId: opts.packageId } : {}),
    ...(opts.claimActivityId !== undefined ? { claimActivityId: opts.claimActivityId } : {}),
  });
  try {
    if (ENV.isStaging) {
      const reason = externalEffectBlockedMessage("LINE 推播");
      console.log(`[LINE Push] ${reason}`);
      await writeLog({ event: opts.event, lineUserId: opts.lineUserId, userId: opts.userId, message: opts.message, status: "disabled", errorMessage: reason });
      return false;
    }
    // Check if this event is enabled
    const enabled = await isLinePushEnabled(opts.event);
    if (!enabled) {
      console.log(`[LINE Push] Event "${opts.event}" is disabled, skipping`);
      await writeLog({ event: opts.event, lineUserId: opts.lineUserId, userId: opts.userId, message: opts.message, status: "disabled" });
      return false;
    }

    // Get channel access token
    const channelToken = await getSettingByKey("line_channel_access_token");
    if (!channelToken?.value) {
      console.log("[LINE Push] No channel access token configured, skipping");
      await writeLog({ event: opts.event, lineUserId: opts.lineUserId, userId: opts.userId, message: opts.message, status: "failed", errorMessage: "Channel access token not configured" });
      return false;
    }

    // Check DB template for custom message override
    let finalMessage = opts.message;
    let finalTitle: string;
    try {
      const tmpl = await getLinePushTemplateByEvent(opts.event);
      if (tmpl && tmpl.isEnabled === false) {
        await writeLog({ event: opts.event, lineUserId: opts.lineUserId, userId: opts.userId, message: opts.message, status: "disabled" });
        return false;
      }
      if (tmpl && tmpl.isEnabled) {
        // Replace placeholders in template body with actual message content
        // Template can use {{message}} as a placeholder for the original message
        finalMessage = tmpl.body.includes('{{message}}') ? tmpl.body.replace('{{message}}', opts.message) : tmpl.body;
        finalTitle = tmpl.title || extractTitle(finalMessage, opts.event);
      } else {
        finalTitle = extractTitle(finalMessage, opts.event);
      }
    } catch {
      finalTitle = extractTitle(finalMessage, opts.event);
    }

    // Resolve actionUrl: if relative path, prepend site base URL
    let resolvedActionUrl = opts.actionUrl;
    if (resolvedActionUrl && !resolvedActionUrl.startsWith("http")) {
      const base = await getSiteUrl();
      if (opts.event === "mall_order") {
        const site = new URL(base);
        if (site.protocol !== "https:" || site.username || site.password) {
          throw new Error("Mall order notifications require a safe HTTPS site URL");
        }
        resolvedActionUrl = new URL(resolvedActionUrl, site.origin).href;
      } else {
        resolvedActionUrl = base ? `${base}${resolvedActionUrl}` : resolvedActionUrl;
      }
    }
    // Build Flex Message
    const flexMsg = buildFlexMessage({
      event: opts.event,
      title: finalTitle,
      message: finalMessage,
      actionUrl: resolvedActionUrl,
    });

    // Send push message
    const res = await requestLinePush({
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${channelToken.value}`,
      },
      body: JSON.stringify({
        to: opts.lineUserId,
        messages: [flexMsg],
      }),
    });

    if (!res.ok) {
      const body = await res.text();
      console.error(`[LINE Push] Failed (${res.status}): ${body}`);
      // Fallback to plain text if Flex Message fails
      const fallbackRes = await requestLinePush({
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${channelToken.value}`,
        },
        body: JSON.stringify({
          to: opts.lineUserId,
          messages: [{ type: "text", text: opts.message.slice(0, 5000) }],
        }),
      });
      if (!fallbackRes.ok) {
        const fallbackBody = await fallbackRes.text();
        await writeLog({ event: opts.event, lineUserId: opts.lineUserId, userId: opts.userId, message: opts.message, status: "failed", errorMessage: `HTTP ${res.status}: ${body} | Fallback: ${fallbackBody}` });
        return false;
      }
    }

    console.log(`[LINE Push] Sent "${opts.event}" (Flex) to ${opts.lineUserId}`);
    await writeLog({ event: opts.event, lineUserId: opts.lineUserId, userId: opts.userId, message: opts.message, status: "sent" });
    return true;
  } catch (err: any) {
    console.error(`[LINE Push] Error sending "${opts.event}":`, err);
    await writeLog({ event: opts.event, lineUserId: opts.lineUserId, userId: opts.userId, message: opts.message, status: "failed", errorMessage: err?.message ?? String(err) });
    return false;
  }
}

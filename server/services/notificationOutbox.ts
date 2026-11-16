import {
  claimNextNotificationOutbox,
  getLinePushTemplateByEvent,
  getUserById,
  markNotificationOutboxRetry,
  markNotificationOutboxSent,
  markNotificationOutboxSkipped,
  recoverExpiredNotificationOutboxLeases,
} from "../db";
import { isLinePushEnabled, sendLinePush, type LinePushEvent } from "../linePush";
import { logger } from "../utils/logger";

export type NotificationOutboxDispatchResult = {
  claimed: number;
  sent: number;
  retrying: number;
  skipped: number;
};

const SUPPORTED_LINE_EVENTS = new Set<LinePushEvent>([
  "status_pending", "status_ocean_express", "status_processing",
  "status_customs_inspection", "status_shipped", "status_delivered",
  "status_cancelled", "status_returned", "status_pending_payment",
  "status_awaiting_review", "fee_adjusted", "mall_order",
]);

function isSupportedLineEvent(value: string): value is LinePushEvent {
  return SUPPORTED_LINE_EVENTS.has(value as LinePushEvent);
}

/** mallCore emits a relative member-owned order route, never an external URL. */
function isSafeMallOrderLink(value: string | null): boolean {
  if (!value) return false;
  const match = /^\/mall\/orders\/([1-9]\d*)(?:\?orderId=([1-9]\d*))?$/.exec(value);
  return !!match && Number.isSafeInteger(Number(match[1])) &&
    (match[2] === undefined || match[2] === match[1]);
}

/**
 * Drain a bounded number of durable customer notification jobs.
 *
 * The caller may be a scheduled endpoint or an on-demand operational action.
 * Every outcome is persisted, so a transient LINE outage never discards the
 * in-app notification or makes a later retry indistinguishable from success.
 */
export async function dispatchNotificationOutbox(limit = 25): Promise<NotificationOutboxDispatchResult> {
  const result: NotificationOutboxDispatchResult = { claimed: 0, sent: 0, retrying: 0, skipped: 0 };
  const boundedLimit = Math.max(1, Math.min(100, Math.floor(limit)));
  await recoverExpiredNotificationOutboxLeases();

  for (let index = 0; index < boundedLimit; index += 1) {
    const job = await claimNextNotificationOutbox();
    if (!job) break;
    result.claimed += 1;

    if (!isSupportedLineEvent(job.event)) {
      await markNotificationOutboxSkipped(job.id, `Unsupported LINE event: ${job.event}`);
      result.skipped += 1;
      continue;
    }

    try {
      if (job.event === "mall_order") {
        // Outbox snapshots may predate opt-out, unlink, or an account rebind.
        // Recheck the existing member channel preference before any provider call.
        const recipient = await getUserById(job.userId);
        const skipReason = !recipient || recipient.isActive === false
          ? "LINE recipient unavailable"
          : !recipient.lineUserId || recipient.lineUserId !== job.lineUserId
            ? "LINE account unlinked or changed"
            : recipient.notificationPrefs?.line === false
              ? "LINE member notifications disabled"
              : !isSafeMallOrderLink(job.actionUrl)
                ? "Invalid mall order action URL"
                : !job.message.trim()
                  ? "Empty mall order notification"
                  : null;
        if (skipReason) {
          await markNotificationOutboxSkipped(job.id, skipReason);
          result.skipped += 1;
          continue;
        }
        const template = await getLinePushTemplateByEvent(job.event);
        if (template?.isEnabled === false) {
          await markNotificationOutboxSkipped(job.id, "LINE template disabled: mall_order");
          result.skipped += 1;
          continue;
        }
      }

      const enabled = await isLinePushEnabled(job.event);
      if (!enabled) {
        await markNotificationOutboxSkipped(job.id, `LINE event disabled: ${job.event}`);
        result.skipped += 1;
        continue;
      }

      const sent = await sendLinePush({
        lineUserId: job.lineUserId,
        userId: job.userId,
        event: job.event,
        message: job.message,
        actionUrl: job.actionUrl ?? undefined,
      });
      if (sent) {
        await markNotificationOutboxSent(job.id);
        result.sent += 1;
      } else {
        await markNotificationOutboxRetry(job.id, job.attempts, "LINE push rejected or unavailable");
        result.retrying += 1;
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      logger.error("NotificationOutbox", `Failed to deliver outbox id=${job.id}`, error);
      await markNotificationOutboxRetry(job.id, job.attempts, message);
      result.retrying += 1;
    }
  }

  return result;
}

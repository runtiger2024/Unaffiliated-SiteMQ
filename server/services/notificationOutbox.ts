import {
  claimNextNotificationOutbox,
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

function isSupportedLineEvent(value: string): value is LinePushEvent {
  return value.startsWith("status_") || value === "fee_adjusted";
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

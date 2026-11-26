import { getDb } from '../db';
import { createDefaultScheduledLineNotificationDispatcher } from './scheduledLineNotificationDispatcher';

export type NotificationOutboxDispatchResult = {
  claimed: number;
  sent: number;
  retrying: number;
  skipped: number;
  unknown: number;
  blocked: number;
  recoveredUnknown: number;
};

/**
 * Compatibility entry point for existing operational callers. It deliberately
 * delegates to the very same application-native scheduled worker mounted at
 * /api/scheduled/notification-outbox. There must not be a second event allowlist
 * or a boolean sendLinePush/fallback route that can discard manager jobs or
 * resend after ambiguous provider acceptance. UNKNOWN remains terminal.
 *
 * No scheduler is created here. Calling this function is explicit worker
 * execution; the purchase/proof producer never calls it from its transaction.
 */
export async function dispatchNotificationOutbox(limit = 25): Promise<NotificationOutboxDispatchResult> {
  return createDefaultScheduledLineNotificationDispatcher(getDb)(limit);
}

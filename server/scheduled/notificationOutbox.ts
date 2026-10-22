import type { Request, Response } from "express";
import { timingSafeEqual } from "node:crypto";
import { ENV } from "../_core/env";
import { runScheduledMaintenance } from "../scheduler";
import { dispatchNotificationOutbox } from "../services/notificationOutbox";

function isAuthorized(req: Request): boolean {
  const supplied = req.headers.authorization?.match(/^Bearer\s+(.+)$/i)?.[1] ?? "";
  const expected = ENV.notificationOutboxCronToken;
  if (!expected || supplied.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(supplied), Buffer.from(expected));
}

/**
 * External scheduler callback. It is intentionally small, bounded and
 * idempotent: the durable queue owns retry state and at-least-once delivery.
 */
export async function notificationOutboxScheduledHandler(req: Request, res: Response): Promise<void> {
  if (!isAuthorized(req)) {
    res.status(403).json({ error: "cron-only" });
    return;
  }

  try {
    const [maintenance, outbox] = await Promise.all([
      runScheduledMaintenance(),
      dispatchNotificationOutbox(25),
    ]);
    res.status(200).json({ ok: true, maintenance, outbox });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    res.status(500).json({
      error: message,
      context: { path: req.path },
      timestamp: new Date().toISOString(),
    });
  }
}

export const notificationOutboxScheduleAuth = { isAuthorized };

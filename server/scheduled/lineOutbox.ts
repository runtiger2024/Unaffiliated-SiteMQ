import type { Request, Response } from 'express';
import { sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { createApplicationScheduleAuthenticator, notifyScheduleFailure, type ApplicationScheduleConfiguration, type ScheduleFailureNotifier } from './applicationScheduleSecurity';

export interface LineScheduleConfiguration extends ApplicationScheduleConfiguration {
  /** Explicit server-side approval only; constructor never enables a job. */
  enabled?: boolean;
  limit?: number;
  notifyFailure?: ScheduleFailureNotifier;
}
export interface LineDispatchCounts { claimed: number; sent: number; retrying: number; skipped: number; }
export interface QuoteDispatchCounts extends LineDispatchCounts { unknown: number; blocked: number; recoveredUnknown: number; }
export interface LineRunGate {
  run<T>(work: () => Promise<T>): Promise<{ executed: false; reason: 'BUSY' } | { executed: true; result: T }>;
}
/** No new table/resource. Lock is held until worker completion and automatically released on rollback/crash. */
export function createPostgresLineRunGate(database: () => Promise<NodePgDatabase<any> | null>): LineRunGate {
  return {
    async run(work) {
      const db = await database();
      if (!db) throw new Error('LINE_SCHEDULE_DATABASE_NOT_CONFIGURED');
      return db.transaction(async tx => {
        const row = (await tx.execute(sql`SELECT pg_try_advisory_xact_lock(170725, 6) AS acquired`)).rows[0];
        if (row?.acquired !== true) return { executed: false as const, reason: 'BUSY' as const };
        return { executed: true as const, result: await work() };
      });
    },
  };
}
function validateCounts(result: LineDispatchCounts | QuoteDispatchCounts, limit: number): void {
  const r = result as unknown as Record<string, number>;
  for (const name of ['claimed', 'sent', 'retrying', 'skipped', 'unknown', 'blocked', 'recoveredUnknown']) {
    if (!Number.isSafeInteger(r[name]) || r[name] < 0 || (name !== 'recoveredUnknown' && r[name] > limit)) throw new Error('LINE_DISPATCH_RESULT_UNKNOWN');
  }
  const outcomes = result.sent + result.retrying + result.skipped + ('unknown' in result ? result.unknown + result.blocked : 0);
  if (outcomes !== result.claimed) throw new Error('LINE_DISPATCH_RESULT_UNKNOWN');
}
/** Independent LINE-only entry point: never overdue reminders, mall expiry or private object cleanup.
 * Inject safe scheduled notification dispatcher, not legacy boolean dispatcher. No retry loop here. */
export function createLineOutboxScheduledOperations(dependencies: {
  gate: LineRunGate;
  dispatchNotificationOutbox(limit: number): Promise<QuoteDispatchCounts>;
  dispatchWarehouseQuoteNotifications(limit: number): Promise<QuoteDispatchCounts>;
}, configuration: LineScheduleConfiguration = {}) {
  const config = { ...configuration }, auth = createApplicationScheduleAuthenticator(config);
  const limit = config.limit ?? 25;
  const readiness = () => [
    ...(auth.readiness().length ? ['LINE_SCHEDULER_AUTH_NOT_CONFIGURED'] : []),
    ...(!Number.isSafeInteger(limit) || limit < 1 || limit > 100 ? ['LINE_SCHEDULER_BATCH_INVALID'] : []),
  ];
  return {
    readiness,
    status: () => ({ enabled: config.enabled === true, limit, endpoint: '/api/scheduled/line-outbox', schedulerInstalled: false as const, remoteScheduleVerified: false as const, externalBlockers: readiness() }),
    async handler(req: Request, res: Response): Promise<void> {
      res.setHeader('Cache-Control', 'no-store, private');
      const task = await auth.authenticate(req);
      if (!task) { res.status(403).json({ error: 'line-scheduler-only' }); return; }
      if (readiness().length) { res.status(503).json({ error: 'LINE_SCHEDULER_NOT_CONFIGURED' }); return; }
      if (config.enabled !== true) { res.status(200).json({ ok: true, executed: false, reason: 'DISABLED', schedulerInstalled: false }); return; }
      try {
        const run = await dependencies.gate.run(async () => {
          // Separate bounded queues; each <= limit, maximum combined claims is 2 * limit.
          const outbox = await dependencies.dispatchNotificationOutbox(limit);
          validateCounts(outbox, limit);
          const quote = await dependencies.dispatchWarehouseQuoteNotifications(limit);
          validateCounts(quote, limit);
          return { outbox, quote };
        });
        if (!run.executed) { res.status(200).json({ ok: true, ...run, schedulerInstalled: false }); return; }
        const { outbox, quote } = run.result;
        const unknown = outbox.unknown + outbox.recoveredUnknown + quote.unknown + quote.recoveredUnknown;
        const failed = outbox.retrying + quote.retrying + unknown;
        if (failed) await notifyScheduleFailure(config.notifyFailure, { job: 'LINE_OUTBOX', code: unknown ? 'RESULT_UNKNOWN' : 'PARTIAL_FAILURE' });
        res.status(failed ? 500 : 200).json({ ok: failed === 0, executed: true, outbox, quote, acceptanceOnly: true, schedulerInstalled: false });
      } catch {
        await notifyScheduleFailure(config.notifyFailure, { job: 'LINE_OUTBOX', code: 'RESULT_UNKNOWN' });
        res.status(500).json({ error: 'LINE_SCHEDULE_RESULT_UNKNOWN', timestamp: new Date().toISOString() });
      }
    },
  };
}

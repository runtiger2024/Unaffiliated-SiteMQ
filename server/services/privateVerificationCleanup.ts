import { randomUUID } from 'node:crypto';
import type { Request, Response } from 'express';
import { TRPCError } from '@trpc/server';
import { sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { z } from 'zod';
import type { PrivacyActor } from '../../shared/privateVerification';
import type { PrivateVerificationService } from './privateVerification';
import { createApplicationScheduleAuthenticator, notifyScheduleFailure, validBatchCounts, type ApplicationScheduleConfiguration, type ScheduleFailureNotifier } from '../scheduled/applicationScheduleSecurity';

export const cleanupScheduleInput = z.object({ enabled: z.boolean(), taskUid: z.string().regex(/^[A-Za-z0-9_-]{1,65}$/).nullable(), limit: z.number().int().min(1).max(100) }).strict();
export type CleanupSchedule = z.infer<typeof cleanupScheduleInput>;
export interface CleanupStatus extends CleanupSchedule { lastRunAt: string | null; lastOutcome: string | null; schedulerInstalled: false; }
export interface CleanupControlStore {
  status(actor: PrivacyActor): Promise<CleanupStatus>;
  configure(actor: PrivacyActor, input: CleanupSchedule): Promise<CleanupStatus>;
  run(taskUid: string, work: (limit: number) => Promise<{ deleted: number; failed: number }>): Promise<{ executed: boolean; reason?: string; deleted?: number; failed?: number }>;
}
const empty = (): CleanupStatus => ({ enabled: false, taskUid: null, limit: 25, lastRunAt: null, lastOutcome: null, schedulerInstalled: false });
function unavailable(): never { throw new TRPCError({ code: 'PRECONDITION_FAILED', message: 'PRIVATE_CLEANUP_CONTROL_SCHEMA_NOT_CONFIGURED' }); }
/** Bounded application-native job. State-row lock serializes callbacks across instances.
 * Private object reconciliation belongs to the retention worker; audit/financial/tax records stay intact. */
export function createPostgresCleanupControlStore(database: () => Promise<NodePgDatabase<any> | null>): CleanupControlStore {
  async function db() { const v = await database(); if (!v) unavailable(); return v!; }
  const map = (row: Record<string, unknown>): CleanupStatus => ({ ...cleanupScheduleInput.parse({ enabled: row.enabled, taskUid: row.task_uid, limit: row.batch_limit }), lastRunAt: row.last_run_at ? new Date(String(row.last_run_at)).toISOString() : null, lastOutcome: row.last_outcome == null ? null : String(row.last_outcome), schedulerInstalled: false });
  async function authorize(tx: Pick<NodePgDatabase<any>, 'execute'>, actor: PrivacyActor) {
    if (actor.role !== 'ADMIN' || !Number.isSafeInteger(actor.id) || actor.id < 1) throw new TRPCError({ code: 'FORBIDDEN' });
    const rows = (await tx.execute(sql`SELECT id FROM users WHERE id=${actor.id} AND role='admin' AND "isActive"=true FOR SHARE`)).rows;
    if (rows.length !== 1) throw new TRPCError({ code: 'FORBIDDEN' });
  }
  return {
    async status(actor) { const d = await db(); return d.transaction(async tx => { await authorize(tx, actor); const r = (await tx.execute(sql`SELECT * FROM private_verification_cleanup_control WHERE id=1`)).rows; return r.length ? map(r[0]) : empty(); }); },
    async configure(actor, raw) {
      const input = cleanupScheduleInput.parse(raw);
      if (input.enabled && !input.taskUid) throw new TRPCError({ code: 'BAD_REQUEST', message: 'enabled cleanup requires registered task UID' });
      const d = await db(); return d.transaction(async tx => {
        await authorize(tx, actor);
        const r = (await tx.execute(sql`INSERT INTO private_verification_cleanup_control(id,enabled,task_uid,batch_limit) VALUES(1,${input.enabled},${input.taskUid},${input.limit}) ON CONFLICT(id) DO UPDATE SET enabled=excluded.enabled,task_uid=excluded.task_uid,batch_limit=excluded.batch_limit RETURNING *`)).rows;
        await tx.execute(sql`INSERT INTO private_verification_cleanup_runs(run_id,actor_id,task_uid,outcome) VALUES(${randomUUID()},${actor.id},${input.taskUid},'CONFIGURED_NOT_SCHEDULED')`);
        if (r.length !== 1) unavailable(); return map(r[0]);
      });
    },
    async run(taskUid, work) {
      const d = await db(); return d.transaction(async tx => {
        const r = (await tx.execute(sql`SELECT * FROM private_verification_cleanup_control WHERE id=1 FOR UPDATE SKIP LOCKED`)).rows;
        if (r.length !== 1) return { executed: false, reason: 'UNREGISTERED_OR_BUSY' };
        const state = map(r[0]);
        if (!state.enabled || state.taskUid !== taskUid) return { executed: false, reason: 'DISABLED_OR_TASK_MISMATCH' };
        let result: { deleted: number; failed: number }, outcome: string;
        try {
          result = await work(state.limit);
          // Two workers at most: private retention plus optional warehouse photo cleanup.
          if (!validBatchCounts(result, state.limit * 2)) throw new Error('INVALID_CLEANUP_RESULT');
          outcome = result.failed ? 'PARTIAL_FAILURE' : 'COMPLETED';
        } catch { result = { deleted: 0, failed: 1 }; outcome = 'FAILED_RESULT_UNKNOWN'; }
        await tx.execute(sql`UPDATE private_verification_cleanup_control SET last_run_at=now(),last_outcome=${outcome} WHERE id=1`);
        await tx.execute(sql`INSERT INTO private_verification_cleanup_runs(run_id,actor_id,task_uid,outcome,deleted_count,failed_count) VALUES(${randomUUID()},NULL,${taskUid},${outcome},${result.deleted},${result.failed})`);
        return { executed: true, ...result };
      });
    },
  };
}
export interface CleanupSchedulerConfiguration extends ApplicationScheduleConfiguration {
  notifyFailure?: ScheduleFailureNotifier;
}
export function createPrivateVerificationCleanupOperations(service: Pick<PrivateVerificationService, 'runCleanup'>, store: CleanupControlStore, configuration: CleanupSchedulerConfiguration = {}, photoCleanup?: { run(limit: number): Promise<{ deleted: number; failed: number }> }) {
  const config = { ...configuration }, auth = createApplicationScheduleAuthenticator(config);
  const readiness = () => auth.readiness().length ? ['PRIVATE_CLEANUP_SCHEDULER_AUTH_NOT_CONFIGURED'] : [];
  return {
    readiness,
    async adminStatus(actor: PrivacyActor) { return { ...await store.status(actor), externalBlockers: readiness(), endpoint: '/api/scheduled/private-verification-cleanup', remoteScheduleVerified: false as const }; },
    async adminConfigure(actor: PrivacyActor, input: CleanupSchedule) {
      const parsed = cleanupScheduleInput.parse(input);
      if (parsed.enabled && (readiness().length || parsed.taskUid !== config.taskUid)) throw new TRPCError({ code: 'PRECONDITION_FAILED', message: 'PRIVATE_CLEANUP_FIXED_TASK_BINDING_REQUIRED' });
      return store.configure(actor, parsed);
    },
    async handler(req: Request, res: Response): Promise<void> {
      res.setHeader('Cache-Control', 'no-store, private');
      try {
        const taskUid = await auth.authenticate(req);
        if (!taskUid) { res.status(403).json({ error: 'cleanup-scheduler-only' }); return; }
        let workUnknown = false;
        const result = await store.run(taskUid, async limit => {
          if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) throw new Error('INVALID_CLEANUP_BATCH');
          let deleted = 0, failed = 0;
          for (const work of [() => service.runCleanup({ limit }), ...(photoCleanup ? [() => photoCleanup.run(limit)] : [])]) {
            try { const r = await work(); if (!validBatchCounts(r, limit)) throw new Error('INVALID_CLEANUP_RESULT'); deleted += r.deleted; failed += r.failed; }
            catch { workUnknown = true; failed++; }
          }
          return { deleted, failed };
        });
        if (result.failed || workUnknown) await notifyScheduleFailure(config.notifyFailure, { job: 'PRIVATE_CLEANUP', code: workUnknown ? 'RESULT_UNKNOWN' : 'PARTIAL_FAILURE' });
        res.status(result.failed || workUnknown ? 500 : 200).json({ ok: !result.failed && !workUnknown, ...result, schedulerInstalled: false });
      } catch {
        await notifyScheduleFailure(config.notifyFailure, { job: 'PRIVATE_CLEANUP', code: 'CONTROL_UNAVAILABLE' });
        res.status(500).json({ error: 'PRIVATE_CLEANUP_FAILED', timestamp: new Date().toISOString() });
      }
    },
  };
}
export type PrivateCleanupOperations = ReturnType<typeof createPrivateVerificationCleanupOperations>;

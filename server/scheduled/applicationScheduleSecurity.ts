import { timingSafeEqual } from 'node:crypto';
import type { Request } from 'express';

export interface ApplicationScheduleConfiguration {
  /** Fixed server-side task binding, never request body or query. */
  taskUid?: string;
  bearerSecret?: string;
  /** Must verify platform signature/session; isCron from req.body is never trusted. */
  authenticateCron?: (req: Request) => Promise<{ isCron: boolean; taskUid?: string } | null>;
}
export type ScheduleFailure = {
  job: 'PRIVATE_CLEANUP' | 'LINE_OUTBOX';
  code: 'PARTIAL_FAILURE' | 'RESULT_UNKNOWN' | 'CONTROL_UNAVAILABLE';
};
export type ScheduleFailureNotifier = (failure: ScheduleFailure) => Promise<void>;
const uid = /^[A-Za-z0-9_-]{1,65}$/;
const validSecret = (secret?: string): secret is string =>
  typeof secret === 'string' && /^[\x21-\x7e]{32,512}$/.test(secret);

export function createApplicationScheduleAuthenticator(configuration: ApplicationScheduleConfiguration = {}) {
  // Snapshot configuration so mutable caller objects cannot silently rebind a live callback.
  const config = { ...configuration };
  const readiness = () => !config.taskUid || !uid.test(config.taskUid) ||
    (!config.authenticateCron && !validSecret(config.bearerSecret))
    ? ['APPLICATION_SCHEDULER_AUTH_NOT_CONFIGURED'] : [];
  return {
    readiness,
    async authenticate(req: Request): Promise<string | null> {
      if (readiness().length) return null;
      // Express mounts POST; also reject an explicitly different method when used as a dispatcher.
      if (req.method && req.method !== 'POST') return null;
      if (config.authenticateCron) {
        try {
          const trusted = await config.authenticateCron(req);
          return trusted?.isCron === true && trusted.taskUid === config.taskUid ? config.taskUid! : null;
        } catch { return null; }
      }
      const authorization = req.headers.authorization;
      if (typeof authorization !== 'string' || authorization.length > 520) return null;
      const supplied = /^Bearer ([\x21-\x7e]+)$/.exec(authorization)?.[1];
      if (!supplied) return null;
      const a = Buffer.from(supplied), b = Buffer.from(config.bearerSecret!);
      return a.length === b.length && timingSafeEqual(a, b) ? config.taskUid! : null;
    },
  };
}

/** No error stacks, identities, keys, bearer tokens, request body or provider messages in alerts. */
export async function notifyScheduleFailure(notify: ScheduleFailureNotifier | undefined, failure: ScheduleFailure): Promise<void> {
  if (!notify) {
    console.error('[ApplicationScheduleFailure]', JSON.stringify(failure));
    return;
  }
  try { await notify(failure); }
  catch { console.error('[ApplicationScheduleFailure]', JSON.stringify({ ...failure, alert: 'NOTIFIER_FAILED' })); }
}

export function validBatchCounts(value: { deleted: number; failed: number }, limit: number): boolean {
  return Number.isSafeInteger(value.deleted) && value.deleted >= 0 && value.deleted <= limit &&
    Number.isSafeInteger(value.failed) && value.failed >= 0 && value.failed <= limit;
}

import { createHash } from 'node:crypto';
import { sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { sendWarehouseQuoteLine, type QuoteLineResult } from './warehouseQuoteNotifications';
import { AGENT_SUBSCRIPTION_MANAGER_LINE_EVENTS, AGENT_SUBSCRIPTION_LINE_EVENTS, AGENT_SUBSCRIPTION_APPROVAL_LINE_EVENT, activeAgentNotificationManagerPredicate } from './agentSubscriptionNotifications';

export interface ScheduledLineJob {
  id: number; notificationId: number; ownerId: number; lineUserId: string; event: string;
  message: string; actionUrl: string | null; attempts: number; createdAt: Date; lockedAt: string;
}
/** Request path may claim only newly produced subscription notification IDs. */
export interface ScheduledLineScope { notificationIds: number[]; warehouseQuotes?: true }
function validateScope(scope?: ScheduledLineScope) {
  if (scope && (!Array.isArray(scope.notificationIds) || scope.notificationIds.length < 1 || scope.notificationIds.length > 25 ||
      scope.notificationIds.some(id => !Number.isSafeInteger(id) || id < 1 || id > 2147483647) || new Set(scope.notificationIds).size !== scope.notificationIds.length)) throw Error('SCHEDULED_LINE_SCOPE_INVALID');
}
export interface ScheduledLineStore {
  recoverUnknown(): Promise<number>;
  claim(scope?: ScheduledLineScope): Promise<ScheduledLineJob | null>;
  recipient(ownerId: number): Promise<{ active: boolean; lineUserId: string | null; lineEnabled: boolean; manager?: boolean } | null>;
  stillCurrent(job: ScheduledLineJob): Promise<boolean>;
  finish(job: ScheduledLineJob, status: 'SENT' | 'RETRY' | 'SKIPPED' | 'UNKNOWN', reason: string, delaySeconds?: number): Promise<void>;
}
export const SCHEDULED_LINE_EVENTS = new Set(['status_pending', 'status_ocean_express', 'status_processing', 'status_customs_inspection', 'status_shipped', 'status_delivered', 'status_cancelled', 'status_returned', 'status_pending_payment', 'status_awaiting_review', 'fee_adjusted', 'mall_order', ...Array.from(AGENT_SUBSCRIPTION_LINE_EVENTS)]);
export function scheduledLineRetryKey(job: ScheduledLineJob): string {
  const raw = createHash('sha256').update(`notification-outbox\0${job.id}\0${job.notificationId}\0${job.ownerId}\0${job.event}`).digest('hex').slice(0, 32);
  return `${raw.slice(0, 8)}-${raw.slice(8, 12)}-5${raw.slice(13, 16)}-a${raw.slice(17, 20)}-${raw.slice(20)}`;
}
function safeLink(job: ScheduledLineJob): boolean {
  if (AGENT_SUBSCRIPTION_MANAGER_LINE_EVENTS.has(job.event)) {
    const match = /^\/admin\/agent-subscriptions\?purchaseId=([1-9]\d*)$/.exec(job.actionUrl ?? '');
    return !!match && Number.isSafeInteger(Number(match[1])) && Number(match[1]) <= 2147483647;
  }
  if (job.event === AGENT_SUBSCRIPTION_APPROVAL_LINE_EVENT) {
    const match = /^\/dashboard\/agent-subscription\?purchaseId=([1-9]\d*)$/.exec(job.actionUrl ?? '');
    return !!match && Number.isSafeInteger(Number(match[1])) && Number(match[1]) <= 2147483647;
  }
  if (!job.actionUrl) return job.event !== 'mall_order';
  if (job.event === 'mall_order') {
    const m = /^\/mall\/orders\/([1-9]\d*)(?:\?orderId=([1-9]\d*))?$/.exec(job.actionUrl);
    return !!m && Number.isSafeInteger(Number(m[1])) && (!m[2] || m[2] === m[1]);
  }
  return /^\/dashboard\/[A-Za-z0-9/_-]+(?:\?[A-Za-z0-9_=&%-]+)?$/.test(job.actionUrl) && !job.actionUrl.includes('..');
}
/** Independent scheduled worker, NOT the existing boolean sendLinePush dispatcher/fallback.
 * UNKNOWN/expired SENDING are terminal; only definitive 429 retries the original stable retry key. */
export function createScheduledLineNotificationDispatcher(dependencies: {
  store: ScheduledLineStore;
  configuration(event: string): Promise<{ credential: string | null; siteUrl: string | null; eventEnabled: boolean; templateEnabled: boolean; externalEffectsAllowed: boolean; templateBody?: string }>;
  send(input: Parameters<typeof sendWarehouseQuoteLine>[0]): Promise<QuoteLineResult>;
  clock?: () => Date;
}) {
  const now = () => dependencies.clock?.() ?? new Date();
  return async (limit = 25, inputScope?: ScheduledLineScope) => {
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) throw new Error('SCHEDULED_LINE_BATCH_INVALID');
    validateScope(inputScope);
    const scope = inputScope ? { notificationIds: [...inputScope.notificationIds], warehouseQuotes:inputScope.warehouseQuotes } : undefined;
    const remaining = scope ? new Set(scope.notificationIds) : null;
    const result = { claimed: 0, sent: 0, retrying: 0, skipped: 0, unknown: 0, blocked: 0, recoveredUnknown: scope ? 0 : await dependencies.store.recoverUnknown() };
    for (let n = 0; n < (scope ? Math.min(limit, scope.notificationIds.length) : limit); n++) {
      if (remaining?.size === 0) break;
      const job = await dependencies.store.claim(remaining ? { notificationIds: Array.from(remaining),warehouseQuotes:scope?.warehouseQuotes } : undefined); if (!job) break; result.claimed++;
      if (remaining && (!remaining.delete(job.notificationId) || !(scope?.warehouseQuotes ? job.event==='fee_adjusted' && /^\/dashboard\/sea-express-quote\?shipmentId=[1-9]\d*$/.test(job.actionUrl??'') : AGENT_SUBSCRIPTION_LINE_EVENTS.has(job.event)))) throw Error('SCHEDULED_LINE_SCOPE_MISMATCH');
      try {
        const managerEvent = AGENT_SUBSCRIPTION_MANAGER_LINE_EVENTS.has(job.event);
        const subscriptionEvent = AGENT_SUBSCRIPTION_LINE_EVENTS.has(job.event);
        if (!SCHEDULED_LINE_EVENTS.has(job.event) || !job.message.trim() || !safeLink(job) || !Number.isFinite(job.createdAt.getTime()) || subscriptionEvent && /https?:\/\//i.test(job.message)) {
          await dependencies.store.finish(job, 'SKIPPED', 'EVENT_LINK_OR_TIMESTAMP_INVALID'); result.skipped++; continue;
        }
        const recipient = await dependencies.store.recipient(job.ownerId);
        if (!recipient?.active || !recipient.lineEnabled || !recipient.lineUserId || recipient.lineUserId !== job.lineUserId || managerEvent && recipient.manager !== true) {
          await dependencies.store.finish(job, 'SKIPPED', 'LINE_CURRENT_OWNER_BINDING_OR_PREFERENCE_INVALID'); result.skipped++; continue;
        }
        const config = await dependencies.configuration(job.event);
        if (!config.eventEnabled || !config.templateEnabled) { await dependencies.store.finish(job, 'SKIPPED', 'LINE_EVENT_OR_TEMPLATE_DISABLED'); result.skipped++; continue; }
        let message = job.message;
        if (subscriptionEvent && config.templateBody) {
          // Keep the immutable application number even if the edited template
          // omits {{message}}. No proof/external URL belongs in subscription text.
          if (/https?:\/\//i.test(config.templateBody)) { await dependencies.store.finish(job, 'SKIPPED', 'LINE_MANAGER_TEMPLATE_URL_INVALID'); result.skipped++; continue; }
          message = config.templateBody.includes('{{message}}') ? config.templateBody.replaceAll('{{message}}', job.message) : `${config.templateBody}\n${job.message}`;
        }
        let site: URL;
        try { site = new URL(config.siteUrl ?? ''); if (site.protocol !== 'https:' || site.username || site.password || ['localhost', '127.0.0.1'].includes(site.hostname)) throw Error(); }
        catch { await dependencies.store.finish(job, 'RETRY', 'LINE_CONFIGURATION_UNAVAILABLE', 1800); result.blocked++; continue; }
        if (!config.externalEffectsAllowed || !config.credential) { await dependencies.store.finish(job, 'RETRY', 'LINE_CONFIGURATION_UNAVAILABLE', 1800); result.blocked++; continue; }
        const current = await dependencies.store.recipient(job.ownerId);
        if (!current?.active || !current.lineEnabled || current.lineUserId !== job.lineUserId || managerEvent && current.manager !== true || !await dependencies.store.stillCurrent(job)) {
          await dependencies.store.finish(job, 'SKIPPED', 'LINE_BINDING_OR_LEASE_CHANGED'); result.skipped++; continue;
        }
        const sent = await dependencies.send({ credential: config.credential, lineUserId: job.lineUserId, message, actionUrl: job.actionUrl ? new URL(job.actionUrl, site.origin).href : site.origin, retryKey: scheduledLineRetryKey(job) });
        if (sent.state === 'ACCEPTED') { await dependencies.store.finish(job, 'SENT', 'PROVIDER_ACCEPTED_NOT_DELIVERED'); result.sent++; }
        else if (sent.state === 'RETRYABLE_REJECTION' && job.attempts < 6) { await dependencies.store.finish(job, 'RETRY', 'LINE_THROTTLED_NOT_ACCEPTED', Math.min(1800, 60 * 2 ** Math.max(0, job.attempts - 1))); result.retrying++; }
        else if (sent.state === 'UNKNOWN') { await dependencies.store.finish(job, 'UNKNOWN', 'LINE_ACCEPTANCE_UNKNOWN_NO_AUTO_RESEND'); result.unknown++; }
        else { await dependencies.store.finish(job, 'SKIPPED', 'LINE_DEFINITIVE_REJECTION_OR_RETRY_EXHAUSTED'); result.skipped++; }
      } catch {
        // Finish itself may have committed before connection loss. CAS then fails rather than overwriting SENT.
        await dependencies.store.finish(job, 'UNKNOWN', 'LINE_PROVIDER_OR_COMMIT_UNKNOWN_NO_AUTO_RESEND'); result.unknown++;
      }
    }
    return result;
  };
}
/** Existing columns only. leased (lockedAt,attempts) pair fences stale workers; no migrations. */
export function createPostgresScheduledLineStore(database: () => Promise<NodePgDatabase<any> | null>): ScheduledLineStore {
  const db = async () => { const d = await database(); if (!d) throw Error('LINE_OUTBOX_DATABASE_UNAVAILABLE'); return d; };
  return {
    async recoverUnknown() { const d = await db(); const rows = (await d.execute(sql`UPDATE notification_outbox SET status='UNKNOWN',"lockedAt"=NULL,"lastError"='LEASE_EXPIRED_ACCEPTANCE_UNKNOWN_NO_RESEND',"updatedAt"=now() WHERE status='SENDING' AND "lockedAt"<=now()-interval '5 minutes' RETURNING id`)).rows; return rows.length; },
    async claim(scope) {
      validateScope(scope);
      const scoped = scope ? sql`AND "notificationId" IN (${sql.join(scope.notificationIds.map(id => sql`${id}`), sql`, `)}) AND event IN (${sql.join((scope.warehouseQuotes ? ["fee_adjusted"] : Array.from(AGENT_SUBSCRIPTION_LINE_EVENTS)).map(event => sql`${event}`), sql`, `)})` : sql``;
      const d = await db(); return d.transaction(async tx => {
        const r = (await tx.execute(sql`SELECT * FROM notification_outbox WHERE status IN('PENDING','RETRY') AND "availableAt"<=now() ${scoped} ORDER BY "availableAt",id LIMIT 1 FOR UPDATE SKIP LOCKED`)).rows[0];
        if (!r) return null;
        const claimed = (await tx.execute(sql`UPDATE notification_outbox SET status='SENDING',attempts=attempts+1,"lockedAt"=clock_timestamp(),"updatedAt"=now() WHERE id=${r.id} AND status IN('PENDING','RETRY') RETURNING *,to_char("lockedAt",'YYYY-MM-DD"T"HH24:MI:SS.US') AS locked_at_fence`)).rows[0];
        if (!claimed) throw Error('LINE_CLAIM_RESULT_UNKNOWN');
        if (typeof claimed.locked_at_fence !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}$/.test(claimed.locked_at_fence)) throw Error('LINE_CLAIM_LEASE_FENCE_UNKNOWN');
        return { id: Number(claimed.id), notificationId: Number(claimed.notificationId), ownerId: Number(claimed.userId), lineUserId: String(claimed.lineUserId), event: String(claimed.event), message: String(claimed.message), actionUrl: claimed.actionUrl == null ? null : String(claimed.actionUrl), attempts: Number(claimed.attempts), createdAt: new Date(String(claimed.createdAt)), lockedAt: claimed.locked_at_fence };
      });
    },
    async recipient(ownerId) { const d = await db(); const r = (await d.execute(sql`SELECT u."isActive",u."lineUserId",u."notificationPrefs",${activeAgentNotificationManagerPredicate} AS manager FROM users u WHERE u.id=${ownerId}`)).rows[0]; if (!r) return null; const prefs = typeof r.notificationPrefs === 'string' ? JSON.parse(r.notificationPrefs) : r.notificationPrefs; return { active: r.isActive === true, lineUserId: r.lineUserId ? String(r.lineUserId) : null, lineEnabled: (prefs as { line?: boolean } | null)?.line !== false, manager: r.manager === true }; },
    async stillCurrent(job) { const d = await db(); const leased=(await d.execute(sql`SELECT id FROM notification_outbox WHERE id=${job.id} AND status='SENDING' AND attempts=${job.attempts} AND "lockedAt"=${job.lockedAt}::timestamp`)).rows.length===1; if(!leased)return false;
      const match=job.event==='fee_adjusted'?/^\/dashboard\/sea-express-quote\?shipmentId=([1-9]\d*)$/.exec(job.actionUrl??''):null;
      if(!match)return true;
      const table=(await d.execute(sql`SELECT to_regclass('public.warehouse_operations') AS ready`)).rows[0]?.ready;if(!table)return false;
      return (await d.execute(sql`SELECT q.key FROM public.warehouse_operations q JOIN public.shipments s ON s.id=q.shipment_id JOIN public.notifications n ON n.id=${job.notificationId} AND n."userId"=q.owner_id WHERE q.kind='QUOTE' AND q.shipment_id=${Number(match[1])} AND q.owner_id=${job.ownerId} AND q.dto->'dto'->>'state'='AWAITING_ACCEPTANCE' AND (q.dto->'dto'->>'expiresAt')::timestamptz>now() AND (q.dto->'dto'->>'shipmentRevision')::integer=s.revision AND n.message=${job.message} AND n.message=('海快報價第'||(q.dto->'dto'->>'quoteRevision')||'版已備妥，請登入核對規格與費用並明示接受；通知不是已讀／已同意。') AND NOT EXISTS(SELECT 1 FROM public.warehouse_operations newer WHERE newer.kind='QUOTE' AND newer.shipment_id=q.shipment_id AND (newer.dto->'dto'->>'quoteRevision')::integer>(q.dto->'dto'->>'quoteRevision')::integer)`)).rows.length===1;
    },
    async finish(job, status, reason, delaySeconds = 0) {
      if (!['SENT', 'RETRY', 'SKIPPED', 'UNKNOWN'].includes(status) || !Number.isSafeInteger(delaySeconds) || delaySeconds < 0 || delaySeconds > 1800) throw Error('LINE_FINISH_INPUT_INVALID');
      const d = await db(); const rows = (await d.execute(sql`UPDATE notification_outbox SET status=${status},"lastError"=${reason.slice(0, 1000)},"availableAt"=now()+${delaySeconds}*interval '1 second',"lockedAt"=NULL,"sentAt"=CASE WHEN ${status}='SENT' THEN now() ELSE "sentAt" END,"updatedAt"=now() WHERE id=${job.id} AND status='SENDING' AND attempts=${job.attempts} AND "lockedAt"=${job.lockedAt}::timestamp RETURNING id`)).rows;
      if (rows.length !== 1) throw Error('LINE_FINISH_STALE_LEASE_OR_COMMIT_UNKNOWN');
    },
  };
}
/** Lazy settings reads only during explicitly authorized worker execution; no env reads on construction. */
export function createDefaultScheduledLineNotificationDispatcher(database: () => Promise<NodePgDatabase<any> | null>) {
  return createScheduledLineNotificationDispatcher({ store: createPostgresScheduledLineStore(database), send: sendWarehouseQuoteLine, async configuration(event) {
    const [{ getSettingByKey, getLinePushTemplateByEvent }, { isLinePushEnabled }, { ENV }] = await Promise.all([import('../db'), import('../linePush'), import('../_core/env')]);
    const [token, site, template, enabled] = await Promise.all([getSettingByKey('line_channel_access_token'), getSettingByKey('site_url'), getLinePushTemplateByEvent(event), isLinePushEnabled(event as Parameters<typeof isLinePushEnabled>[0])]);
    return { credential: typeof token?.value === 'string' ? token.value : null, siteUrl: ENV.appUrl || (typeof site?.value === 'string' ? site.value : null), eventEnabled: enabled, templateEnabled: template?.isEnabled !== false, externalEffectsAllowed: !ENV.isStaging, templateBody: template?.body ?? '{{message}}' };
  } });
}

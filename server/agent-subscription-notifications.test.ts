import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { PgDialect } from 'drizzle-orm/pg-core';
import { enqueueAgentSubscriptionManagerNotification, type AgentSubscriptionManagerNotificationPayload } from './services/agentSubscriptionNotifications';
import { createScheduledLineNotificationDispatcher, createPostgresScheduledLineStore, scheduledLineRetryKey, type ScheduledLineJob, type ScheduledLineStore } from './services/scheduledLineNotificationDispatcher';

const dialect = new PgDialect();
const base: AgentSubscriptionManagerNotificationPayload = { purchaseId: 101, userId: 7, kind: 'APPLICATION', revision: 0, annualMoneyCents: 360000 };
type Query = { sql: string; params: unknown[] };
/** In-memory SQL-statement adapter only: never a real PG connection. */
function producer(options: { enabled?: unknown; templateEnabled?: boolean; managers?: { id: number; lineUserId: string; notificationPrefs?: unknown }[]; memberNo?: string; failOutbox?: boolean; unknownReturn?: boolean } = {}) {
  const queries: Query[] = [];
  const receipts = new Map<string, Record<string, unknown>>();
  const notifications: Query[] = [], jobs: Query[] = [], logs: Query[] = [];
  const managers = options.managers ?? [{ id: 20, lineUserId: 'synthetic_admin_20' }, { id: 21, lineUserId: 'synthetic_admin_21' }];
  let nextId = 1000;
  const tx = { execute: vi.fn(async (statement: Parameters<typeof dialect.sqlToQuery>[0]) => {
    const q = dialect.sqlToQuery(statement); queries.push(q);
    const rows = (() => {
      if (q.sql.startsWith('INSERT INTO system_settings')) {
        const key = String(q.params[0]); if (receipts.has(key)) return [];
        receipts.set(key, JSON.parse(String(q.params[1]))); return [{ settingKey: key }];
      }
      if (q.sql.startsWith('SELECT value FROM system_settings')) {
        if (q.sql.includes("'line_push_settings'")) return options.enabled === undefined ? [] : [{ value: { agent_application_admin: options.enabled, agent_payment_proof_admin: options.enabled } }];
        const value = receipts.get(String(q.params[0])); return value ? [{ value }] : [];
      }
      if (q.sql.startsWith('SELECT "isEnabled"')) return options.templateEnabled === undefined ? [] : [{ isEnabled: options.templateEnabled }];
      if (q.sql.startsWith('SELECT "memberNo"')) return [{ memberNo: options.memberNo ?? 'PIGGY_007' }];
      if (q.sql.startsWith('SELECT u.id')) return managers;
      if (q.sql.startsWith('INSERT INTO notifications')) { notifications.push(q); return [{ id: nextId++ }]; }
      if (q.sql.startsWith('INSERT INTO notification_outbox')) { if (options.failOutbox) throw Error('synthetic_missing_outbox_column'); jobs.push(q); return options.unknownReturn ? [] : [{ id: nextId++ }]; }
      if (q.sql.startsWith('INSERT INTO line_push_logs')) { logs.push(q); return [{ id: nextId++ }]; }
      if (q.sql.startsWith('UPDATE system_settings')) { const receipt = JSON.parse(String(q.params[0])); receipts.set(String(q.params[1]), receipt); return [{ value: receipt }]; }
      throw Error(`unexpected synthetic statement: ${q.sql}`);
    })();
    return { rows };
  }) };
  async function transaction(work: () => Promise<void>) {
    const snapshot = new Map(receipts); const n = notifications.length, j = jobs.length, l = logs.length;
    try { await work(); } catch (e) { receipts.clear(); for (const [k, v] of snapshot) receipts.set(k, v); notifications.length = n; jobs.length = j; logs.length = l; throw e; }
  }
  return { tx, queries, receipts, notifications, jobs, logs, managers, transaction };
}

describe('agent manager notifications: synthetic same-TX persistent producer, not real SQL/LINE', () => {
  it('creates native notifications and recipient snapshot/outbox for admin recipient, not paying member', async () => {
    const h = producer({ enabled: true }); await enqueueAgentSubscriptionManagerNotification(h.tx, base);
    expect(h.notifications).toHaveLength(2); expect(h.jobs).toHaveLength(2);
    expect(h.notifications[0].params[0]).toBe(20); expect(h.jobs[0].params.slice(1, 4)).toEqual([20, 'synthetic_admin_20', 'agent_application_admin']);
    expect(h.jobs[0].params).toContain('/admin/agent-subscriptions?purchaseId=101'); expect(h.jobs[0].params).toContain('PENDING');
    expect(h.jobs[0].sql).toContain('ON CONFLICT ("notificationId") DO NOTHING');
    expect(h.queries[0].sql).toContain('ON CONFLICT ("settingKey") DO NOTHING');
    const receipt = [...h.receipts.values()][0]; expect(receipt.complete).toBe(true); expect(receipt.recipients).toEqual([expect.objectContaining({ userId: 20, lineUserId: 'synthetic_admin_20', outboxId: 1001 }), expect.objectContaining({ userId: 21 })]);
  });
  it('default-off persists SKIPPED, disabled log and completed receipt without blocking application', async () => {
    const h = producer(); await expect(enqueueAgentSubscriptionManagerNotification(h.tx, base)).resolves.toBeUndefined();
    expect(h.jobs).toHaveLength(2); expect(h.jobs.every(j => j.params.includes('SKIPPED'))).toBe(true); expect(h.logs).toHaveLength(2);
    expect(h.logs[0].sql).toContain("'disabled'"); expect([...h.receipts.values()][0].outcome).toBe('LINE_EVENT_OR_TEMPLATE_DISABLED');
  });
  it.each([false, 'true', 1, null])('only explicit true enables the two events (%j stays skipped)', async enabled => {
    const h = producer({ enabled }); await enqueueAgentSubscriptionManagerNotification(h.tx, base); expect(h.jobs[0].params).toContain('SKIPPED');
  });
  it('disabled template and admin line opt-out both remain native notifications with skipped outbox', async () => {
    const disabled = producer({ enabled: true, templateEnabled: false }); await enqueueAgentSubscriptionManagerNotification(disabled.tx, base); expect(disabled.jobs[0].params).toContain('SKIPPED');
    const opted = producer({ enabled: true, managers: [{ id: 20, lineUserId: 'synthetic_admin_20', notificationPrefs: { line: false } }] }); await enqueueAgentSubscriptionManagerNotification(opted.tx, base); expect(opted.jobs[0].params).toContain('SKIPPED'); expect(opted.notifications).toHaveLength(1);
  });
  it('no active LINE-bound manager is logged and receipt-complete, no fake recipient job', async () => {
    const h = producer({ enabled: true, managers: [] }); await enqueueAgentSubscriptionManagerNotification(h.tx, base);
    expect(h.jobs).toHaveLength(0); expect(h.logs).toHaveLength(1); expect([...h.receipts.values()][0].outcome).toBe('NO_ACTIVE_BOUND_MANAGER');
  });
  it('unknown/replay never creates another job or takes a new audience snapshot', async () => {
    const h = producer({ enabled: true }); await enqueueAgentSubscriptionManagerNotification(h.tx, base); h.managers.push({ id: 22, lineUserId: 'synthetic_added_admin' });
    const firstQueries = h.queries.length; await enqueueAgentSubscriptionManagerNotification(h.tx, base);
    expect(h.jobs).toHaveLength(2); expect(h.notifications).toHaveLength(2); expect(h.queries.slice(firstQueries)).toHaveLength(2);
    expect(h.queries.slice(firstQueries).some(q => q.sql.includes('notification_outbox'))).toBe(false);
    // Provider state is not a reason for this producer to inspect/requeue a job.
    expect(h.queries.some(q => /SELECT.*notification_outbox|UPDATE notification_outbox/s.test(q.sql))).toBe(false);
  });
  it('inconsistent application revision cannot create another application notification', async () => {
    const h = producer({ enabled: true }); await enqueueAgentSubscriptionManagerNotification(h.tx, base);
    await expect(enqueueAgentSubscriptionManagerNotification(h.tx, { ...base, revision: 1 })).rejects.toThrow('REPLAY_OR_COMMIT_UNKNOWN'); expect(h.jobs).toHaveLength(2);
  });
  it('real bank proof event/revision not HTTP attempt is deduped; a genuine replacement revision is independent', async () => {
    const h = producer({ enabled: true }); const proof = { ...base, kind: 'PAYMENT_PROOF' as const, eventId: 31, revision: 1 };
    await enqueueAgentSubscriptionManagerNotification(h.tx, proof); await enqueueAgentSubscriptionManagerNotification(h.tx, proof); expect(h.jobs).toHaveLength(2); expect(h.jobs[0].params).toContain('agent_payment_proof_admin');
    await enqueueAgentSubscriptionManagerNotification(h.tx, { ...proof, eventId: 32, revision: 2 }); expect(h.jobs).toHaveLength(4);
    await expect(enqueueAgentSubscriptionManagerNotification(h.tx, { ...proof, eventId: 99 })).rejects.toThrow('REPLAY_OR_COMMIT_UNKNOWN');
  });
  it('points application is truthful and does not generate fake bank proof', async () => {
    const h = producer({ enabled: true }); await enqueueAgentSubscriptionManagerNotification(h.tx, { ...base, paymentMethod: 'POINTS' });
    expect(String(h.jobs[0].params[4])).toContain('會員積分全額折抵');
    await expect(enqueueAgentSubscriptionManagerNotification(h.tx, { ...base, kind: 'PAYMENT_PROOF', eventId: 31, revision: 1, paymentMethod: 'POINTS' })).rejects.toThrow('REAL_BANK_PROOF_REQUIRED');
    expect(h.jobs).toHaveLength(2);
  });
  it.each([{ purchaseId: 0 }, { userId: -1 }, { revision: -1 }, { annualMoneyCents: 0 }, { kind: 'OTHER' }, { eventId: 0 }, { paymentMethod: 'FAKE' }])('invalid input fails before any persistence %j', async change => {
    const h = producer(); await expect(enqueueAgentSubscriptionManagerNotification(h.tx, { ...base, ...change } as AgentSubscriptionManagerNotificationPayload)).rejects.toThrow('INPUT_INVALID'); expect(h.queries).toHaveLength(0);
  });
  it.each([{ eventId: undefined, revision: 1 }, { eventId: 31, revision: 0 }])('bank proof requires real event identity and committed revision %j', async change => {
    const h = producer(); await expect(enqueueAgentSubscriptionManagerNotification(h.tx, { ...base, kind: 'PAYMENT_PROOF', ...change })).rejects.toThrow('REAL_BANK_PROOF_REQUIRED'); expect(h.queries).toHaveLength(0);
  });
  it('missing outbox or uncertain returning rolls back main synthetic transaction and does not claim successful enqueue', async () => {
    for (const options of [{ failOutbox: true }, { unknownReturn: true }]) {
      const h = producer({ enabled: true, ...options }); let mainOperation = false;
      await expect(h.transaction(async () => { await enqueueAgentSubscriptionManagerNotification(h.tx, base); mainOperation = true; })).rejects.toThrow();
      expect(mainOperation).toBe(false); expect(h.receipts.size).toBe(0); expect(h.notifications).toHaveLength(0); expect(h.jobs).toHaveLength(0);
    }
  });
  it('queries enforce active role admin and bound LINE, never update users or infer agent role', async () => {
    const h = producer({ enabled: true }); await enqueueAgentSubscriptionManagerNotification(h.tx, base);
    const audience = h.queries.find(q => q.sql.startsWith('SELECT u.id'))!;
    expect(audience.sql).toContain('u."isActive" = true'); expect(audience.sql).toContain("u.role = 'admin'"); expect(audience.sql).toContain('u."lineUserId" IS NOT NULL');
    expect(audience.sql).not.toContain('level'); expect(audience.sql).not.toContain('email'); expect(h.queries.some(q => q.sql.startsWith('UPDATE users'))).toBe(false);
  });
  it('never includes proof URL/private document fields; unsafe member identifier is replaced', async () => {
    const h = producer({ enabled: true, memberNo: 'https://private.invalid/image' });
    await enqueueAgentSubscriptionManagerNotification(h.tx, { ...base, kind: 'PAYMENT_PROOF', eventId: 31, revision: 1 });
    const text = String(h.jobs[0].params[4]); expect(text).toContain('申請編號：101'); expect(text).toContain('會員#7'); expect(text).not.toMatch(/https?:\/\//); expect(text).not.toContain('proofRef');
    const source = readFileSync(new URL('./services/agentSubscriptionNotifications.ts', import.meta.url), 'utf8'); expect(source).not.toContain('sendLinePush('); expect(source).not.toContain('fetch('); expect(source).not.toContain('.transaction('); expect(source).not.toContain('void import(');
  });
});

const jobBase: ScheduledLineJob = { id: 1, notificationId: 1000, ownerId: 20, lineUserId: 'synthetic_admin_20', event: 'agent_application_admin', message: '申請編號：101\n會員編號：PIGGY_007', actionUrl: '/admin/agent-subscriptions?purchaseId=101', attempts: 1, createdAt: new Date('2026-11-26T02:00:00Z'), lockedAt: '2026-11-26T02:00:00.123456' };
function dispatcher(extra: Partial<ScheduledLineJob> = {}) {
  const job = { ...jobBase, ...extra }; let queued: ScheduledLineJob | null = job;
  const recipient = { active: true, lineUserId: job.lineUserId, lineEnabled: true, manager: true };
  const store: ScheduledLineStore = { recoverUnknown: vi.fn(async () => 0), claim: vi.fn(async () => { const result = queued; queued = null; return result; }), recipient: vi.fn(async () => recipient), stillCurrent: vi.fn(async () => true), finish: vi.fn(async (_job, state) => { if (state === 'RETRY') queued = { ...job, attempts: job.attempts + 1 }; }) };
  const configuration = vi.fn(async () => ({ credential: 'synthetic_no_real_token', siteUrl: 'https://synthetic.invalid', eventEnabled: true, templateEnabled: true, externalEffectsAllowed: true, templateBody: '{{message}}' }));
  const send = vi.fn(async (_input: { retryKey: string; message: string; actionUrl: string; lineUserId: string; credential: string }) => ({ state: 'ACCEPTED' as 'ACCEPTED' | 'UNKNOWN' | 'RETRYABLE_REJECTION', reason: 'synthetic_only' }));
  return { job, store, configuration, send, run: createScheduledLineNotificationDispatcher({ store, configuration, send }) };
}
describe('agent manager events: existing safe dispatcher, no real provider', () => {
  it.each(['agent_application_admin', 'agent_payment_proof_admin'])('supports %s with strict admin link and actual recipient snapshot', async event => {
    const h = dispatcher({ event }); expect((await h.run(1)).sent).toBe(1); expect(h.send).toHaveBeenCalledWith(expect.objectContaining({ actionUrl: 'https://synthetic.invalid/admin/agent-subscriptions?purchaseId=101', lineUserId: 'synthetic_admin_20' })); expect(h.store.recipient).toHaveBeenCalledTimes(2);
  });
  it.each([null, '/admin/agent-subscriptions', '/admin/agent-subscriptions?purchaseId=0', '/admin/agent-subscriptions?purchaseId=01', '/admin/agent-subscriptions?purchaseId=2147483648', '/admin/agent-subscriptions?purchaseId=101&proof=https://private.invalid', '/admin/members?purchaseId=101', '/dashboard/agent-subscription', 'https://private.invalid/image'])('manager event rejects non-dedicated or unsafe link %j', async actionUrl => {
    const h = dispatcher({ actionUrl }); expect((await h.run(1)).skipped).toBe(1); expect(h.send).not.toHaveBeenCalled();
  });
  it('does not broaden member events to an admin link', async () => { const h = dispatcher({ event: 'status_shipped' }); expect((await h.run(1)).skipped).toBe(1); expect(h.send).not.toHaveBeenCalled(); });
  it.each([{ manager: false }, { manager: undefined }, { active: false }, { lineEnabled: false }, { lineUserId: 'synthetic_rebound' }])('current nonadmin/inactive/unbound/optedout manager is skipped %j', async change => {
    const h = dispatcher(); vi.mocked(h.store.recipient).mockResolvedValue({ active: true, lineEnabled: true, lineUserId: h.job.lineUserId, manager: true, ...change }); expect((await h.run(1)).skipped).toBe(1); expect(h.send).not.toHaveBeenCalled();
  });
  it('admin role revoked during config await is rechecked before any external send', async () => {
    const h = dispatcher(); vi.mocked(h.store.recipient).mockResolvedValueOnce({ active: true, lineEnabled: true, lineUserId: h.job.lineUserId, manager: true }).mockResolvedValueOnce({ active: true, lineEnabled: true, lineUserId: h.job.lineUserId, manager: false }); expect((await h.run(1)).skipped).toBe(1); expect(h.send).not.toHaveBeenCalled();
  });
  it.each([{ eventEnabled: false }, { templateEnabled: false }])('disabled config logs durable skipped without send %j', async change => {
    const h = dispatcher(); h.configuration.mockResolvedValue({ credential: 'synthetic', siteUrl: 'https://synthetic.invalid', eventEnabled: true, templateEnabled: true, externalEffectsAllowed: true, templateBody: '{{message}}', ...change }); expect((await h.run(1)).skipped).toBe(1); expect(h.store.finish).toHaveBeenCalledWith(h.job, 'SKIPPED', 'LINE_EVENT_OR_TEMPLATE_DISABLED'); expect(h.send).not.toHaveBeenCalled();
  });
  it('provider acceptance UNKNOWN is terminal with no fallback, no new task on repeated execution', async () => { const h = dispatcher(); h.send.mockResolvedValue({ state: 'UNKNOWN', reason: 'synthetic_timeout' }); expect((await h.run(1)).unknown).toBe(1); expect((await h.run(1)).claimed).toBe(0); expect(h.send).toHaveBeenCalledTimes(1); expect(h.store.finish).toHaveBeenCalledWith(h.job, 'UNKNOWN', 'LINE_ACCEPTANCE_UNKNOWN_NO_AUTO_RESEND'); });
  it('definitive 429 only retries the original UUID retry key', async () => { const h = dispatcher(); h.send.mockResolvedValue({ state: 'RETRYABLE_REJECTION', reason: 'synthetic_429' }); await h.run(1); await h.run(1); expect(h.send.mock.calls[0][0].retryKey).toBe(h.send.mock.calls[1][0].retryKey); expect(scheduledLineRetryKey({ ...h.job, attempts: 2 })).toBe(scheduledLineRetryKey(h.job)); });
  it('missing credentials / staging effects block delivery without falsely marking SENT', async () => { const h = dispatcher(); h.configuration.mockResolvedValue({ credential: '', siteUrl: 'https://synthetic.invalid', eventEnabled: true, templateEnabled: true, externalEffectsAllowed: false, templateBody: '{{message}}' }); const result = await h.run(1); expect(result.blocked).toBe(1); expect(result.sent).toBe(0); expect(h.send).not.toHaveBeenCalled(); });
  it('uses original generic template while retaining application number, no private URL override', async () => { const h = dispatcher(); h.configuration.mockResolvedValue({ credential: 'synthetic', siteUrl: 'https://synthetic.invalid', eventEnabled: true, templateEnabled: true, externalEffectsAllowed: true, templateBody: '管理待審提醒' }); await h.run(1); expect(h.send.mock.calls[0][0].message).toContain('申請編號：101'); const unsafe = dispatcher(); unsafe.configuration.mockResolvedValue({ credential: 'synthetic', siteUrl: 'https://synthetic.invalid', eventEnabled: true, templateEnabled: true, externalEffectsAllowed: true, templateBody: 'https://private.invalid/proof' }); expect((await unsafe.run(1)).skipped).toBe(1); expect(unsafe.send).not.toHaveBeenCalled(); });
  it('rejects a poisoned manager message containing a private image URL', async () => { const h = dispatcher({ message: 'https://private.invalid/proof.png' }); expect((await h.run(1)).skipped).toBe(1); expect(h.send).not.toHaveBeenCalled(); });
  it('SQL recipient adapter re-reads admin role and active/binding/preference without assignments or agent levels', async () => {
    const queries: Query[] = []; const d = { execute: async (statement: Parameters<typeof dialect.sqlToQuery>[0]) => { queries.push(dialect.sqlToQuery(statement)); return { rows: [{ isActive: true, lineUserId: 'synthetic_admin', notificationPrefs: {}, manager: false }] }; } };
    const store = createPostgresScheduledLineStore(async () => d as never); expect(await store.recipient(20)).toEqual({ active: true, lineUserId: 'synthetic_admin', lineEnabled: true, manager: false }); expect(queries[0].sql).toContain("u.role = 'admin'"); expect(queries[0].params).toEqual([20]); expect(queries[0].sql).not.toContain('level');
  });
  it('actual index scheduled endpoint and existing runtime both use the safe dispatcher, no second scheduler', () => {
    const index = readFileSync(new URL('./_core/index.ts', import.meta.url), 'utf8'); const endpoint = readFileSync(new URL('./scheduled/notificationOutbox.ts', import.meta.url), 'utf8'); const runtime = readFileSync(new URL('./services/completeStageRuntime.ts', import.meta.url), 'utf8');
    expect(index).toContain('app.post("/api/scheduled/notification-outbox", notificationOutboxScheduledHandler)'); expect(endpoint).toContain('createDefaultScheduledLineNotificationDispatcher(getDb)(25)'); expect(runtime).toContain('dispatchNotificationOutbox:createDefaultScheduledLineNotificationDispatcher(database)');
  });
  it('server catalog defaults both new events off with labels/colors and original generic {{message}} template', () => {
    const line = readFileSync(new URL('./linePush.ts', import.meta.url), 'utf8');
    const catalog = readFileSync(new URL('./routers/admin/content.ts', import.meta.url), 'utf8');
    expect(line).toContain('agent_application_admin: false'); expect(line).toContain('agent_payment_proof_admin: false');
    expect(line).toContain('agent_application_admin: "星星老闆年費申請通知（管理員）"'); expect(line).toContain('agent_payment_proof_admin: "星星老闆銀行費用憑證待審通知（管理員）"');
    expect(line).toContain('agent_application_admin: "#1565C0"'); expect(line).toContain('agent_payment_proof_admin: "#1565C0"');
    expect(catalog).toContain('Object.keys(DEFAULT_PUSH_SETTINGS)'); expect(catalog).toContain('body: "{{message}}"');
  });
});

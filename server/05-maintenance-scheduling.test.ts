import { describe, expect, it, vi } from 'vitest';
import { PgDialect } from 'drizzle-orm/pg-core';
import { createApplicationScheduleAuthenticator } from './scheduled/applicationScheduleSecurity';
import { createLineOutboxScheduledOperations, createPostgresLineRunGate, type QuoteDispatchCounts } from './scheduled/lineOutbox';
import { createPostgresCleanupControlStore, createPrivateVerificationCleanupOperations, type CleanupControlStore } from './services/privateVerificationCleanup';
const secret = 'synthetic_maintenance_secret_'.repeat(2), taskUid = 'synthetic_fixed_task';
const request = (extra: any = {}) => ({ method: 'POST', headers: { authorization: `Bearer ${secret}` }, body: { taskUid: 'attacker', limit: 100000 }, ...extra }) as any;
function response() { let code = 0, body: any; const res: any = { setHeader: vi.fn(), status: vi.fn((n: number) => { code = n; return res; }), json: vi.fn((value: any) => { body = value; }) }; return { res, get code() { return code; }, get body() { return body; } }; }
function cleanupHarness(configuration: any = { taskUid, bearerSecret: secret }) {
  const privateWork = vi.fn(async () => ({ deleted: 2, failed: 0, schedulerInstalled: false as const })), photoWork = vi.fn(async () => ({ deleted: 1, failed: 0 })), notify = vi.fn(async () => {});
  const store: CleanupControlStore = { status: vi.fn(async () => ({ enabled: true, taskUid, limit: 5, lastRunAt: null, lastOutcome: null, schedulerInstalled: false })), configure: vi.fn(), run: vi.fn(async (_task, work) => ({ executed: true, ...await work(5) })) };
  const ops = createPrivateVerificationCleanupOperations({ runCleanup: privateWork }, store, { ...configuration, notifyFailure: notify }, { run: photoWork });
  return { ops, privateWork, photoWork, store, notify };
}
const counts = () => ({ claimed: 1, sent: 1, retrying: 0, skipped: 0, unknown: 0, blocked: 0, recoveredUnknown: 0 });
const quoteCounts = (): QuoteDispatchCounts => ({ ...counts(), unknown: 0, blocked: 0, recoveredUnknown: 0 });
function lineHarness(config: any = {}) {
  const outbox = vi.fn(async () => counts()), quote = vi.fn(async () => quoteCounts()), notify = vi.fn(async () => {}), gate = { run: vi.fn(async (work: any) => ({ executed: true as const, result: await work() })) };
  const ops = createLineOutboxScheduledOperations({ gate, dispatchNotificationOutbox: outbox, dispatchWarehouseQuoteNotifications: quote }, { taskUid, bearerSecret: secret, enabled: true, limit: 7, notifyFailure: notify, ...config });
  return { ops, outbox, quote, notify, gate };
}
describe('05 application schedule auth (all synthetic; no provider/scheduler)', () => {
  it.each([{}, { taskUid, bearerSecret: 'short' }, { taskUid: '../unsafe', bearerSecret: secret }, { bearerSecret: secret }, { taskUid, bearerSecret: '中'.repeat(40) }])('fails closed without valid fixed config %j', async config => {
    const auth = createApplicationScheduleAuthenticator(config); expect(auth.readiness().length).toBeGreaterThan(0); expect(await auth.authenticate(request())).toBeNull();
  });
  it.each([undefined, 'Bearer wrong', `bearer ${secret}`, [`Bearer ${secret}`], `Bearer ${secret} `, `Bearer ${'a'.repeat(1000)}`, `Bearer ${'é'.repeat(secret.length)}`])('rejects malformed headers without byte-length timing failure %j', async authorization => {
    expect(await createApplicationScheduleAuthenticator({ taskUid, bearerSecret: secret }).authenticate(request({ headers: { authorization } }))).toBeNull();
  });
  it('binds bearer to fixed task; ignores attacker body/query and rejects GET', async () => {
    const auth = createApplicationScheduleAuthenticator({ taskUid, bearerSecret: secret });
    expect(await auth.authenticate(request({ query: { taskUid: 'other' } }))).toBe(taskUid);
    expect(await auth.authenticate(request({ method: 'GET' }))).toBeNull();
  });
  it.each([{ isCron: false, taskUid }, { isCron: true, taskUid: 'another' }, { isCron: true }, null])('platform identity must be cron AND match fixed task %j', async trusted => {
    expect(await createApplicationScheduleAuthenticator({ taskUid, authenticateCron: async () => trusted }).authenticate(request())).toBeNull();
  });
  it('valid signed-adapter result works; signature error never falls back to bearer', async () => {
    expect(await createApplicationScheduleAuthenticator({ taskUid, authenticateCron: async () => ({ isCron: true, taskUid }) }).authenticate(request())).toBe(taskUid);
    expect(await createApplicationScheduleAuthenticator({ taskUid, bearerSecret: secret, authenticateCron: async () => { throw Error('synthetic_signature'); } }).authenticate(request())).toBeNull();
  });
  it('snapshots configuration; caller mutation cannot rebind callback', async () => {
    const config = { taskUid, bearerSecret: secret }, auth = createApplicationScheduleAuthenticator(config); config.taskUid = 'changed'; config.bearerSecret = 'changed'; expect(await auth.authenticate(request())).toBe(taskUid);
  });
});
describe('05 private cleanup independent callback', () => {
  it('unauthorized and platform-other-task block before any store or worker', async () => {
    for (const config of [{}, { taskUid, authenticateCron: async () => ({ isCron: true, taskUid: 'other' }) }]) { const h = cleanupHarness(config), r = response(); await h.ops.handler(request(), r.res); expect(r.code).toBe(403); expect(h.store.run).not.toHaveBeenCalled(); expect(h.privateWork).not.toHaveBeenCalled(); }
  });
  it('uses durable limit for both existing bounded workers, not body input', async () => {
    const h = cleanupHarness(), r = response(); await h.ops.handler(request(), r.res); expect(r.code).toBe(200); expect(h.privateWork).toHaveBeenCalledWith({ limit: 5 }); expect(h.photoWork).toHaveBeenCalledWith(5); expect(h.store.run).toHaveBeenCalledWith(taskUid, expect.any(Function)); expect(r.body).toMatchObject({ deleted: 3, schedulerInstalled: false }); expect(r.res.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store, private');
  });
  it('disabled/busy store never runs cleanup and is acknowledged without reinstalling', async () => {
    const h = cleanupHarness(), r = response(); vi.mocked(h.store.run).mockResolvedValue({ executed: false, reason: 'UNREGISTERED_OR_BUSY' }); await h.ops.handler(request(), r.res); expect(r.body.executed).toBe(false); expect(h.privateWork).not.toHaveBeenCalled();
  });
  it('partial failure is HTTP500 and awaited redacted alert; other worker still runs', async () => {
    const h = cleanupHarness(), r = response(); h.privateWork.mockResolvedValue({ deleted: 1, failed: 1, schedulerInstalled: false }); await h.ops.handler(request(), r.res); expect(r.code).toBe(500); expect(h.photoWork).toHaveBeenCalled(); expect(h.notify).toHaveBeenCalledWith({ job: 'PRIVATE_CLEANUP', code: 'PARTIAL_FAILURE' });
  });
  it('unknown or invalid worker result cannot become completion', async () => {
    for (const outcome of ['throw', 'invalid']) { const h = cleanupHarness(), r = response(); if (outcome === 'throw') h.privateWork.mockRejectedValue(Error(`contains secret ${secret}`)); else h.privateWork.mockResolvedValue({ deleted: Number.NaN, failed: 0, schedulerInstalled: false }); await h.ops.handler(request(), r.res); expect(r.code).toBe(500); expect(h.notify).toHaveBeenCalledWith({ job: 'PRIVATE_CLEANUP', code: 'RESULT_UNKNOWN' }); expect(JSON.stringify(r.body)).not.toContain(secret); }
  });
  it('invalid durable limit blocks every worker', async () => {
    const h = cleanupHarness(), r = response(); vi.mocked(h.store.run).mockImplementation(async (_uid, work) => ({ executed: true, ...await work(1000) })); await h.ops.handler(request(), r.res); expect(r.code).toBe(500); expect(h.privateWork).not.toHaveBeenCalled(); expect(h.photoWork).not.toHaveBeenCalled();
  });
  it('admin configure cannot enable mismatched/unconfigured task and reports remote false', async () => {
    const h = cleanupHarness(); await expect(h.ops.adminConfigure({ id: 1, role: 'ADMIN' }, { enabled: true, taskUid: 'other', limit: 25 })).rejects.toThrow('FIXED_TASK'); expect(h.store.configure).not.toHaveBeenCalled(); const status = await h.ops.adminStatus({ id: 1, role: 'ADMIN' }); expect(status.remoteScheduleVerified).toBe(false); expect(status.schedulerInstalled).toBe(false);
  });
});
describe('05 LINE-only callback; no maintenance imports or real LINE', () => {
  it('default disabled job never enters durable gate or dispatchers', async () => {
    const h = lineHarness({ enabled: undefined }), r = response(); await h.ops.handler(request(), r.res); expect(r.body).toMatchObject({ executed: false, reason: 'DISABLED' }); expect(h.gate.run).not.toHaveBeenCalled(); expect(h.outbox).not.toHaveBeenCalled();
  });
  it('fixed authorization prevents body-only task and ordinary member calls', async () => {
    const h = lineHarness(), r = response(); await h.ops.handler(request({ headers: {} }), r.res); expect(r.code).toBe(403); expect(h.gate.run).not.toHaveBeenCalled();
  });
  it('bounded LINE queue adapters only, never req body limits; accepts not delivers', async () => {
    const h = lineHarness(), r = response(); await h.ops.handler(request(), r.res); expect(h.outbox).toHaveBeenCalledWith(7); expect(h.quote).toHaveBeenCalledWith(7); expect(r.code).toBe(200); expect(r.body).toMatchObject({ acceptanceOnly: true, schedulerInstalled: false }); expect(h.ops.status().remoteScheduleVerified).toBe(false);
  });
  it('BUSY cannot dispatch concurrently', async () => {
    const h = lineHarness(), r = response(); h.gate.run.mockResolvedValue({ executed: false, reason: 'BUSY' } as any); await h.ops.handler(request(), r.res); expect(r.body.executed).toBe(false); expect(h.outbox).not.toHaveBeenCalled(); expect(h.quote).not.toHaveBeenCalled();
  });
  it('UNKNOWN keeps original terminal disposition and alerts without a second send', async () => {
    const h = lineHarness(), r = response(); h.quote.mockResolvedValue({ ...quoteCounts(), sent: 0, unknown: 1 }); await h.ops.handler(request(), r.res); expect(r.code).toBe(500); expect(h.quote).toHaveBeenCalledTimes(1); expect(h.outbox).toHaveBeenCalledTimes(1); expect(h.notify).toHaveBeenCalledWith({ job: 'LINE_OUTBOX', code: 'RESULT_UNKNOWN' });
  });
  it('durable pending-configuration is blocked, not fabricated sent', async () => {
    const h = lineHarness(), r = response(); h.quote.mockResolvedValue({ ...quoteCounts(), sent: 0, blocked: 1 }); await h.ops.handler(request(), r.res); expect(r.body.quote.blocked).toBe(1); expect(r.body.quote.sent).toBe(0);
  });
  it('retrying reports 500, does not implement its own retry loop', async () => {
    const h = lineHarness(), r = response(); h.outbox.mockResolvedValue({ ...counts(), sent: 0, retrying: 1 }); await h.ops.handler(request(), r.res); expect(r.code).toBe(500); expect(h.outbox).toHaveBeenCalledTimes(1); expect(h.notify).toHaveBeenCalledWith({ job: 'LINE_OUTBOX', code: 'PARTIAL_FAILURE' });
  });
  it('unknown thrown worker result never leaks secrets or calls another queue', async () => {
    const h = lineHarness(), r = response(); h.outbox.mockRejectedValue(Error(secret)); await h.ops.handler(request(), r.res); expect(r.code).toBe(500); expect(h.quote).not.toHaveBeenCalled(); expect(JSON.stringify(r.body)).not.toContain(secret);
  });
  it.each([0, 101, Number.NaN, 1.5])('invalid fixed batch %j never dispatches', async limit => {
    const h = lineHarness({ limit }), r = response(); await h.ops.handler(request(), r.res); expect(r.code).toBe(503); expect(h.outbox).not.toHaveBeenCalled();
  });
  it('malformed aggregate results report unknown instead of success', async () => {
    const h = lineHarness(), r = response(); h.outbox.mockResolvedValue({ ...counts(), claimed: 1, sent: 7 }); await h.ops.handler(request(), r.res); expect(r.code).toBe(500); expect(h.quote).not.toHaveBeenCalled();
  });
  it('legacy boolean dispatcher without UNKNOWN statistics is rejected, never false 200', async () => {
    const h = lineHarness(), r = response(); h.outbox.mockResolvedValue({ claimed: 1, sent: 1, retrying: 0, skipped: 0 } as any); await h.ops.handler(request(), r.res); expect(r.code).toBe(500); expect(h.quote).not.toHaveBeenCalled();
  });
  it('notifier failure is redacted, still fails original job', async () => {
    const h = lineHarness(), r = response(), log = vi.spyOn(console, 'error').mockImplementation(() => {}); h.outbox.mockRejectedValue(Error(secret)); h.notify.mockRejectedValue(Error(secret)); await h.ops.handler(request(), r.res); expect(r.code).toBe(500); expect(JSON.stringify(log.mock.calls)).not.toContain(secret); log.mockRestore();
  });
});
describe('05 SQL adapter synthetic statements, not PostgreSQL validation', () => {
  const dialect = new PgDialect();
  it('LINE uses transaction-scoped separate advisory lock and skips occupied lock', async () => {
    for (const acquired of [true, false]) { const statements: any[] = [], tx = { execute: async (q: any) => { statements.push(dialect.sqlToQuery(q)); return { rows: [{ acquired }] }; } }, db: any = { transaction: async (work: any) => work(tx) }, work = vi.fn(async () => 'synthetic_done'); const r = await createPostgresLineRunGate(async () => db).run(work); expect(r.executed).toBe(acquired); expect(work).toHaveBeenCalledTimes(acquired ? 1 : 0); expect(statements[0].sql).toContain('pg_try_advisory_xact_lock(170725, 6)'); }
  });
  it('missing database fails closed without worker', async () => {
    const work = vi.fn(); await expect(createPostgresLineRunGate(async () => null).run(work)).rejects.toThrow('NOT_CONFIGURED'); expect(work).not.toHaveBeenCalled();
  });
  it('cleanup malformed work is audited unknown not fake success', async () => {
    const statements: any[] = [], db: any = { transaction: async (work: any) => work(db), execute: async (q: any) => { const s = dialect.sqlToQuery(q); statements.push(s); return { rows: s.sql.startsWith('SELECT') ? [{ enabled: true, task_uid: taskUid, batch_limit: 5, last_run_at: null, last_outcome: null }] : [] }; } };
    const r = await createPostgresCleanupControlStore(async () => db).run(taskUid, async () => ({ deleted: -1, failed: Number.NaN })); expect(r).toMatchObject({ deleted: 0, failed: 1 }); expect(statements.some(s => s.params.includes('FAILED_RESULT_UNKNOWN'))).toBe(true);
  });
});

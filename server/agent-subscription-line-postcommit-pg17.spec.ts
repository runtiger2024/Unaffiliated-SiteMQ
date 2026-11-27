import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { execFileSync } from 'node:child_process';
import { accessSync, constants, mkdirSync, mkdtempSync, existsSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { createPostgresAgentSubscriptionStore } from './services/agentSubscriptionStore';
import { createAgentSubscriptionService } from './services/agentSubscription';
import { createPostgresScheduledLineStore, createScheduledLineNotificationDispatcher } from './services/scheduledLineNotificationDispatcher';
import { sendWarehouseQuoteLine } from './services/warehouseQuoteNotifications';
import { defaultAgentConfig } from '../shared/agentSubscription';
import { enqueueAgentSubscriptionApprovalNotification, enqueueAgentSubscriptionManagerNotification } from './services/agentSubscriptionNotifications';
import { sql } from 'drizzle-orm';

const noDispatch = { claimed: 0, sent: 0, retrying: 0, skipped: 0, unknown: 0, blocked: 0, recoveredUnknown: 0 };
// Explicit already-installed local binaries; every run owns a fresh socket-only
// cluster. No old report paths, DATABASE_URL, inherited PG credentials or skip.
let root = '', tools = '', cleaned = false;
const env = { PATH: '/usr/bin:/bin', LANG: 'C.UTF-8' };
const pg = (command: string, args: string[]) => execFileSync(join(tools, command), args, { env, encoding: 'utf8', timeout: 30000 });
let pool: Pool;
let db: ReturnType<typeof drizzle>;
async function cleanup() {
  if (cleaned) return; cleaned = true;
  try { if (pool) await pool.end(); } finally {
    if (root) {
      try {
        if (existsSync(`${root}/data/postmaster.pid`)) { pg('pg_ctl', ['-D', `${root}/data`, '-m', 'fast', '-w', 'stop']); console.log('LINE_PG17_STOPPED'); }
      } finally { if (existsSync(`${root}/postgres.log`)) console.log('LINE_PG17_SERVER_LOG\n' + readFileSync(`${root}/postgres.log`, 'utf8')); }
      if (existsSync(`${root}/data/postmaster.pid`)) throw Error('OWNED_LINE_PG17_STILL_RUNNING_NO_DELETE');
      rmSync(root, { recursive: true, force: true }); console.log('LINE_PG17_CLEANED', root);
    }
  }
}
const member = { id: 7, role: 'MEMBER' as const }, admin = { id: 20, role: 'ADMIN' as const };
const create = { operationKey: 'synthetic-line-purchase-01', expectedRevision: 1, planCode: 'YEARLY' as const, expectedMoneyCents: 360000, acceptedTermsVersion: 'synthetic-v1' };
const proof = { operationKey: 'synthetic-line-proof-01', purchaseId: 1, expectedRevision: 0, proofRef: { kind: 'PAYMENT_IMAGE' as const, url: 'https://res.cloudinary.com/synthetic/image/upload/proof.jpg' } };
const review = { operationKey: 'synthetic-line-review-01', purchaseId: 1, expectedRevision: 1, expectedProofEventId: 1, decision: 'APPROVE' as const, receivedMoneyCents: 360000, bankReference: 'SYNTHETIC-ONLY' };
const flags = { agentSubscriptionEnabled: true, agentSubscriptionFinancialStageApproved: true, agentSubscriptionSchemaVersion: 1 };
// Minimal synthetic copies of existing columns/constraints only. No production
// migration is added/executed; the application's schema and flags are unchanged.
const ddl = `
CREATE TABLE users(id integer PRIMARY KEY, role text, "isActive" boolean, "lineUserId" varchar(128), "notificationPrefs" json, "memberNo" varchar(16));
CREATE TABLE system_settings(id serial PRIMARY KEY, "settingKey" varchar(128) UNIQUE, value json, category varchar(64), "settingType" varchar(32), "updatedAt" timestamp DEFAULT now());
CREATE TABLE line_push_templates(id serial PRIMARY KEY,event varchar(64) UNIQUE,"isEnabled" boolean);
CREATE TABLE notifications(id serial PRIMARY KEY,"userId" integer,title varchar(256),message text,type varchar(32),link text);
CREATE TABLE line_push_logs(id serial PRIMARY KEY,event varchar(64),"lineUserId" varchar(128),"userId" integer,message text,status varchar(16),"errorMessage" text);
CREATE TABLE agent_subscription_schema(id integer PRIMARY KEY, version integer);
CREATE TABLE agent_subscription_purchases(id serial PRIMARY KEY,user_id integer,revision integer,status text,snapshot jsonb,dto jsonb,updated_at timestamptz DEFAULT now());
CREATE TABLE agent_subscription_events(id serial PRIMARY KEY,purchase_id integer,user_id integer,actor_id integer,actor_role text,event_kind text,operation_key text,purchase_revision integer,detail jsonb,created_at timestamptz);
CREATE TABLE agent_subscription_periods(purchase_id integer PRIMARY KEY,user_id integer,start_at timestamptz,end_at timestamptz);
CREATE TABLE agent_subscription_receipts(actor_id integer,actor_role text,operation_kind text,operation_key text,request_hash text,result jsonb,PRIMARY KEY(actor_id,actor_role,operation_kind,operation_key));
`;
async function setting(key: string, value: unknown) { await pool.query('INSERT INTO system_settings("settingKey",value) VALUES($1,$2) ON CONFLICT("settingKey") DO UPDATE SET value=excluded.value', [key, JSON.stringify(value)]); }
function harness() {
  let rollback = false;
  let providerState: 'ACCEPTED' | 'UNKNOWN' | 'THROTTLE' | 'THROW' = 'ACCEPTED';
  const bodies: { to: string; messages: { text: string }[] }[] = [];
  const headers: Record<string, string>[] = [];
  const committedObservations: unknown[] = [];
  const request = vi.fn(async (init: RequestInit) => {
    // Separate connection must see purchase/receipt/outbox before first HTTP.
    committedObservations.push({ purchases: (await pool.query('SELECT status FROM agent_subscription_purchases')).rows,
      receipts: (await pool.query('SELECT operation_kind FROM agent_subscription_receipts')).rows,
      jobs: (await pool.query('SELECT status FROM notification_outbox')).rows });
    bodies.push(JSON.parse(String(init.body))); headers.push(init.headers as Record<string, string>);
    expect(init.signal).toBeInstanceOf(AbortSignal);
    if (providerState === 'THROW') throw Error('synthetic transport exception');
    return new Response('', { status: providerState === 'UNKNOWN' ? 503 : providerState === 'THROTTLE' ? 429 : 200 });
  });
  const config = vi.fn(async () => ({ credential: 'synthetic-not-a-real-token', siteUrl: 'https://synthetic.invalid', eventEnabled: true, templateEnabled: true, externalEffectsAllowed: true, templateBody: '{{message}}' }));
  const safeStore = createPostgresScheduledLineStore(async () => db);
  const run = createScheduledLineNotificationDispatcher({ store: safeStore, configuration: config, send: input => sendWarehouseQuoteLine(input, request) });
  const dispatch = vi.fn(async (notificationIds: number[]) => run(Math.min(25, notificationIds.length), { notificationIds }));
  const businessDb = { transaction: (work: any) => db.transaction(async tx => { const result = await work(tx); if (rollback) throw Error('SYNTHETIC_ROLLBACK_AFTER_OUTBOX'); return result; }) };
  const store = createPostgresAgentSubscriptionStore(async () => businessDb as any, dispatch);
  const service = createAgentSubscriptionService(store, () => new Date('2026-11-26T16:28:00.000Z'));
  return { service, store, safeStore, run, request, dispatch, config, bodies, headers, committedObservations, setRollback(v: boolean) { rollback = v; }, provider(v: typeof providerState) { providerState = v; } };
}
async function ready(h: ReturnType<typeof harness>) { await h.service.createPurchase(member, create); await h.service.submitProof(member, proof); h.request.mockClear(); h.dispatch.mockClear(); h.bodies.length = 0; h.headers.length = 0; h.committedObservations.length = 0; }

beforeAll(async () => {
  tools = process.env.PIGGY_LOCAL_PG17_BIN ?? '';
  if (!isAbsolute(tools) || process.env.DATABASE_URL) throw Error('PIGGY_LOCAL_PG17_BIN_ABSOLUTE_LOCAL_BINARY_DIRECTORY_REQUIRED_NO_DATABASE_URL');
  for (const command of ['initdb', 'pg_ctl', 'postgres']) { const file = join(tools, command); if (!statSync(file).isFile()) throw Error('LOCAL_PG17_REGULAR_BINARY_REQUIRED'); accessSync(file, constants.X_OK); }
  if (!/^postgres \(PostgreSQL\) 17\./.test(pg('postgres', ['--version']))) throw Error('LOCAL_PG17_VERSION_REQUIRED');
  root = mkdtempSync(join(tmpdir(), 'piggy-line-pg17-'));
  try {
    mkdirSync(`${root}/socket`, { mode: 0o700 });
    pg('initdb', ['-D', `${root}/data`, '-U', 'ubuntu', '-A', 'trust', '--no-locale', '--encoding=UTF8']);
    pg('pg_ctl', ['-D', `${root}/data`, '-l', `${root}/postgres.log`, '-o', `-k ${root}/socket -p 55443 -c listen_addresses=''`, '-w', 'start']);
    pool = new Pool({ host: `${root}/socket`, port: 55443, user: 'ubuntu', database: 'postgres', max: 5, connectionTimeoutMillis: 2000 });
    const version = (await pool.query('SHOW server_version')).rows[0].server_version; expect(version).toMatch(/^17\./);
    expect((await pool.query('SHOW listen_addresses')).rows[0].listen_addresses).toBe('');
    await pool.query('DROP SCHEMA IF EXISTS line_synthetic CASCADE; CREATE SCHEMA line_synthetic');
    await pool.end();
    pool = new Pool({ host: `${root}/socket`, port: 55443, user: 'ubuntu', database: 'postgres', max: 5, options: '-c search_path=line_synthetic -c timezone=UTC' });
    db = drizzle(pool);
    await pool.query(ddl);
    await pool.query(readFileSync(new URL('../drizzle/0024_aromatic_scourge.sql', import.meta.url), 'utf8'));
    console.log('LINE_PG17_ISOLATION', JSON.stringify({ root, binaryDirectory: tools, version, transport: 'Unix socket only', listenAddresses: '', realLineRequests: 0 }));
  } catch (error) {
    try { await cleanup(); } catch (cleanupError) { console.error('LINE_PG17_CLEANUP_FAILED', cleanupError); }
    throw error;
  }
}, 30000);
afterAll(async () => { await cleanup(); }, 30000);
beforeEach(async () => {
  await pool.query('TRUNCATE users,system_settings,line_push_templates,notifications,line_push_logs,notification_outbox,agent_subscription_schema,agent_subscription_purchases,agent_subscription_events,agent_subscription_periods,agent_subscription_receipts RESTART IDENTITY');
  await pool.query(`INSERT INTO users VALUES(7,'user',true,'synthetic_customer_7','{}','SYNTHETIC7'),(20,'admin',true,'synthetic_admin_20','{}','SYNTHETIC20'),(21,'admin',true,'synthetic_admin_21','{}','SYNTHETIC21'),(22,'admin',true,'synthetic_admin_optout','{"line":false}','SYNTHETIC22'),(23,'admin',true,NULL,'{}','SYNTHETIC23'); INSERT INTO agent_subscription_schema VALUES(1,1)`);
  const c = defaultAgentConfig(); c.revision = 1; c.config.enabled = true; c.config.plans.YEARLY.enabled = true; c.config.termsVersion = 'synthetic-v1';
  await setting('feature_config', flags); await setting('agent_subscription_draft', c); await setting('cloudinary_cloud_name', 'synthetic');
  await setting('line_push_settings', { agent_application_admin: true, agent_payment_proof_admin: true });
});

describe('real isolated PG17 subscription postcommit LINE, synthetic provider only', () => {
  it('BANK proof commits receipt/event/outbox before first send, approves only customer with event/period and stable original retry key', async () => {
    const h = harness(); await h.service.createPurchase(member, create); h.request.mockClear(); h.bodies.length = 0;
    const submitted = await h.service.submitProof(member, proof);
    expect(submitted.result.status).toBe('SUBMITTED'); expect(h.bodies.map(b => b.to)).toEqual(['synthetic_admin_20', 'synthetic_admin_21']);
    const proofObservation = h.committedObservations[h.committedObservations.length - 1] as any;
    expect(proofObservation.purchases).toEqual([{ status: 'SUBMITTED' }]); expect(proofObservation.receipts).toContainEqual({ operation_kind: 'PROOF' });
    expect(proofObservation.jobs.some((r: any) => r.status === 'SENDING')).toBe(true);
    h.request.mockClear(); h.bodies.length = 0;
    const approved = await h.service.adminReviewPurchase(admin, review);
    expect(approved.result.status).toBe('APPROVED'); expect(h.bodies.map(b => b.to)).toEqual(['synthetic_customer_7']);
    const text = h.bodies[0].messages[0].text;
    expect(text).toContain('資格已核准'); expect(text).toContain('核准事件：2'); expect(text).toContain('2027'); expect(text).toContain('銀行轉帳');
    expect(text).toContain('https://synthetic.invalid/dashboard/agent-subscription?purchaseId=1'); expect(text).not.toContain('cloudinary'); expect(text).not.toContain('SYNTHETIC-BANK'); expect(text).not.toContain('會員編號');
    expect(h.headers.every(header => /^[0-9a-f-]{36}$/.test(header['X-Line-Retry-Key']))).toBe(true);
    expect((await pool.query('SELECT status FROM notification_outbox WHERE event=\'agent_subscription_approved\'')).rows).toEqual([{ status: 'SENT' }]);
  });
  it('actual rollback after same-TX outbox never sends or saves proof/approval/receipt/period', async () => {
    const h = harness(); await h.service.createPurchase(member, create); h.request.mockClear(); h.dispatch.mockClear();
    h.setRollback(true); await expect(h.service.submitProof(member, proof)).rejects.toThrow('無法可靠保存');
    expect(h.request).not.toHaveBeenCalled(); expect(h.dispatch).not.toHaveBeenCalled();
    expect((await pool.query('SELECT status FROM agent_subscription_purchases')).rows).toEqual([{ status: 'AWAITING_PROOF' }]);
    expect((await pool.query("SELECT id FROM notification_outbox WHERE event='agent_payment_proof_admin'")).rowCount).toBe(0);
    h.setRollback(false); await h.service.submitProof(member, proof); h.request.mockClear(); h.dispatch.mockClear(); h.setRollback(true);
    await expect(h.service.adminReviewPurchase(admin, { ...review, expectedProofEventId: 2 })).rejects.toThrow('無法可靠保存');
    expect(h.request).not.toHaveBeenCalled(); expect(h.dispatch).not.toHaveBeenCalled();
    expect((await pool.query('SELECT * FROM agent_subscription_periods')).rowCount).toBe(0);
    expect((await pool.query("SELECT * FROM agent_subscription_receipts WHERE operation_kind='REVIEW'")).rowCount).toBe(0);
    expect((await pool.query("SELECT * FROM notification_outbox WHERE event='agent_subscription_approved'")).rowCount).toBe(0);
  });
  it('receipt replay and read-only calls never dispatch old UNKNOWN/PENDING/SKIPPED or enqueue again', async () => {
    const h = harness(); await ready(h); h.provider('UNKNOWN'); const approved = await h.service.adminReviewPurchase(admin, review);
    expect(approved.state).toBe('CONFIRMED'); expect((await pool.query("SELECT status FROM notification_outbox WHERE event='agent_subscription_approved'")).rows).toEqual([{ status: 'UNKNOWN' }]);
    const count = h.request.mock.calls.length, dispatched = h.dispatch.mock.calls.length;
    expect(await h.service.adminReviewPurchase(admin, review)).toEqual(approved);
    await h.service.getOperationReceipt(admin, { kind: 'REVIEW', operationKey: review.operationKey }); await h.service.getMyPurchases(member);
    expect(h.request).toHaveBeenCalledTimes(count); expect(h.dispatch).toHaveBeenCalledTimes(dispatched);
    expect((await pool.query('SELECT count(*)::int AS n FROM agent_subscription_periods')).rows[0].n).toBe(1);
  });
  it('scoped new proof leaves history, other purchases, quote events, expired SENDING and UNKNOWN exactly unchanged', async () => {
    const h = harness(); await h.service.createPurchase(member, create); h.request.mockClear();
    await pool.query(`INSERT INTO notification_outbox("notificationId","userId","lineUserId",event,message,"actionUrl",status,"lockedAt") VALUES
      (9001,20,'synthetic_admin_20','agent_payment_proof_admin','申請編號：999','/admin/agent-subscriptions?purchaseId=999','PENDING',NULL),
      (9002,7,'synthetic_customer_7','fee_adjusted','quote','/dashboard/shipments/9','PENDING',NULL),
      (9003,20,'synthetic_admin_20','agent_application_admin','old','/admin/agent-subscriptions?purchaseId=999','UNKNOWN',NULL),
      (9004,20,'synthetic_admin_20','agent_application_admin','old','/admin/agent-subscriptions?purchaseId=999','SKIPPED',NULL),
      (9005,20,'synthetic_admin_20','agent_application_admin','old','/admin/agent-subscriptions?purchaseId=999','SENDING',now()-interval '1 hour')`);
    const before = (await pool.query('SELECT * FROM notification_outbox WHERE "notificationId">=9001 ORDER BY id')).rows;
    await h.service.submitProof(member, proof); expect(h.request).toHaveBeenCalledTimes(2);
    expect((await pool.query('SELECT * FROM notification_outbox WHERE "notificationId">=9001 ORDER BY id')).rows).toEqual(before);
  });
  it('rejection does not enqueue any approved event or grant a period', async () => {
    const h = harness(); await ready(h);
    expect((await h.service.adminReviewPurchase(admin, { ...review, decision: 'REJECT', customerReason: '請補上完整轉帳明細' })).result.status).toBe('REJECTED');
    expect(h.request).not.toHaveBeenCalled(); expect(h.dispatch).not.toHaveBeenCalled(); expect((await pool.query("SELECT * FROM notification_outbox WHERE event='agent_subscription_approved'")).rowCount).toBe(0);
  });
  it.each(['eventOff', 'prefsOff', 'unbound', 'templateOff'] as const)('approval remains confirmed but no LINE with %s', async mode => {
    const h = harness(); await ready(h);
    if (mode === 'eventOff') await setting('line_push_settings', { agent_subscription_approved: false });
    if (mode === 'prefsOff') await pool.query(`UPDATE users SET "notificationPrefs"='{"line":false}' WHERE id=7`);
    if (mode === 'unbound') await pool.query('UPDATE users SET "lineUserId"=NULL WHERE id=7');
    if (mode === 'templateOff') await pool.query("INSERT INTO line_push_templates(event,\"isEnabled\") VALUES('agent_subscription_approved',false)");
    expect((await h.service.adminReviewPurchase(admin, review)).result.status).toBe('APPROVED'); expect(h.request).not.toHaveBeenCalled();
    expect((await pool.query('SELECT count(*)::int AS n FROM agent_subscription_periods')).rows[0].n).toBe(1);
    expect((await pool.query("SELECT * FROM notification_outbox WHERE event='agent_subscription_approved' AND status<>'SKIPPED'")).rowCount).toBe(0);
  });
  it('financial intake flagsOff cannot bypass proof/approve rules or dispatch', async () => {
    const h = harness(); await h.service.createPurchase(member, create); h.request.mockClear(); h.dispatch.mockClear();
    await setting('feature_config', { ...flags, agentSubscriptionEnabled: false });
    await expect(h.service.submitProof(member, proof)).rejects.toThrow('尚未開放'); expect(h.request).not.toHaveBeenCalled(); expect(h.dispatch).not.toHaveBeenCalled();
  });
  it.each(['UNKNOWN', 'THROW'] as const)('transport %s after commit never rolls back proof or approved qualification and replay never resends', async state => {
    const h = harness(); await h.service.createPurchase(member, create); h.provider(state);
    const submitted = await h.service.submitProof(member, proof); expect(submitted.result.status).toBe('SUBMITTED');
    const approved = await h.service.adminReviewPurchase(admin, review); expect(approved.result.status).toBe('APPROVED');
    const n = h.request.mock.calls.length; await h.service.submitProof(member, proof); await h.service.adminReviewPurchase(admin, review); expect(h.request).toHaveBeenCalledTimes(n);
    expect((await pool.query("SELECT status FROM notification_outbox WHERE event='agent_subscription_approved'")).rows).toEqual([{ status: 'UNKNOWN' }]);
  });
  it('dispatcher persistence failure is not financial failure after successful commit', async () => {
    const h = harness(); await ready(h); h.dispatch.mockRejectedValueOnce(Error('synthetic dispatcher persistence unavailable'));
    const r = await h.service.adminReviewPurchase(admin, review); expect(r.state).toBe('CONFIRMED'); expect(r.result.status).toBe('APPROVED');
    expect((await pool.query("SELECT status FROM notification_outbox WHERE event='agent_subscription_approved'")).rows).toEqual([{ status: 'PENDING' }]);
    const calls = h.dispatch.mock.calls.length; await h.service.adminReviewPurchase(admin, review); expect(h.dispatch).toHaveBeenCalledTimes(calls);
  });
  it('endpoint directly awaits scoped dispatch after COMMIT, not detached fire-and-forget', async () => {
    const h = harness(); await ready(h);
    let release!: () => void, entered!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const arrival = new Promise<void>(resolve => { entered = resolve; });
    h.dispatch.mockImplementationOnce(async () => { entered(); await gate; return noDispatch; });
    let returned = false;
    const operation = h.service.adminReviewPurchase(admin, review).then(r => { returned = true; return r; });
    await arrival;
    try {
      expect(returned).toBe(false);
      expect((await pool.query('SELECT status FROM agent_subscription_purchases')).rows).toEqual([{ status: 'APPROVED' }]);
      expect((await pool.query("SELECT * FROM agent_subscription_receipts WHERE operation_kind='REVIEW'")).rowCount).toBe(1);
    } finally { release(); }
    expect((await operation).state).toBe('CONFIRMED'); expect(returned).toBe(true);
  });
  it('request dispatch is bounded to 25 newly produced manager IDs, remainder stays pending without history drain', async () => {
    const h = harness(); await h.service.createPurchase(member, create); h.request.mockClear();
    await pool.query(`INSERT INTO users(id,role,"isActive","lineUserId","notificationPrefs","memberNo") SELECT n,'admin',true,'synthetic_admin_'||n,'{}','S'||n FROM generate_series(100,130) n`);
    await h.service.submitProof(member, proof); expect(h.request).toHaveBeenCalledTimes(25);
    const counts = (await pool.query("SELECT status,count(*)::int AS n FROM notification_outbox WHERE event='agent_payment_proof_admin' GROUP BY status ORDER BY status")).rows;
    expect(counts).toEqual([{ status: 'PENDING', n: 8 }, { status: 'SENT', n: 25 }, { status: 'SKIPPED', n: 1 }]);
  });
  it('definitive 429 retries only the same original key; scoped endpoint never repeats within batch', async () => {
    const h = harness(); await ready(h); h.provider('THROTTLE'); await h.service.adminReviewPurchase(admin, review); expect(h.request).toHaveBeenCalledTimes(1);
    const id = (await pool.query("SELECT \"notificationId\" FROM notification_outbox WHERE event='agent_subscription_approved'")).rows[0].notificationId;
    const firstKey = h.headers[0]['X-Line-Retry-Key']; await pool.query('UPDATE notification_outbox SET "availableAt"=now() WHERE "notificationId"=$1', [id]);
    h.provider('ACCEPTED'); expect((await h.run(25, { notificationIds: [id] })).sent).toBe(1); expect(h.headers[1]['X-Line-Retry-Key']).toBe(firstKey);
  });
  it('producer replay itself returns no produced IDs, cannot resnapshot the audience', async () => {
    const h = harness(); const produced = vi.fn();
    const payload = { purchaseId: 999, userId: 7, kind: 'APPLICATION' as const, revision: 0, annualMoneyCents: 360000 };
    await db.transaction(tx => enqueueAgentSubscriptionManagerNotification(tx, payload, produced)); expect(produced).toHaveBeenCalledTimes(1);
    await db.transaction(tx => enqueueAgentSubscriptionManagerNotification(tx, payload, produced)); expect(produced).toHaveBeenCalledTimes(1); expect(h.request).not.toHaveBeenCalled();
  });
  it('POINTS approval producer preserves event/period/method, customer only, never claims bank receipt', async () => {
    const produced = vi.fn(); const payload = { purchaseId: 999, userId: 7, kind: 'APPROVED' as const, eventId: 808, revision: 2, annualMoneyCents: 360000, paymentMethod: 'POINTS' as const,
      period: { purchaseId: 999, startAt: '2026-11-26T16:28:00Z', endAt: '2027-11-26T16:28:00Z' } };
    await db.transaction(tx => enqueueAgentSubscriptionApprovalNotification(tx, payload, produced));
    const job = (await pool.query("SELECT * FROM notification_outbox WHERE event='agent_subscription_approved'")).rows[0];
    expect(job.userId).toBe(7); expect(job.message).toContain('會員積分全額折抵'); expect(job.message).not.toMatch(/銀行|入帳|憑證|身分證/); expect(job.message).toContain('核准事件：808');
    expect(produced).toHaveBeenCalledWith([job.notificationId]); const h = harness(); expect((await h.run(1, { notificationIds: [job.notificationId] })).sent).toBe(1);
  });
  it.each(['APPROVE', 'REJECT'] as const)('POINTS service %s notifies only on approval; settlement boundary is synthetic, PG mutation/outbox real', async decision => {
    const h = harness(); await h.service.createPurchase(member, create); h.request.mockClear(); h.dispatch.mockClear(); h.bodies.length = 0;
    const p = (await pool.query('SELECT dto FROM agent_subscription_purchases WHERE id=1')).rows[0].dto;
    p.payment = { method: 'POINTS', points: 3600, status: 'RESERVED' }; p.status = 'SUBMITTED'; p.revision = 1; p.proofEventId = 1;
    await pool.query('UPDATE agent_subscription_purchases SET dto=$1,revision=1,status=\'SUBMITTED\' WHERE id=1', [JSON.stringify(p)]);
    const settle = vi.fn(async () => {});
    const service = createAgentSubscriptionService({ transaction: work => h.store.transaction(tx => work({ ...tx, settleAnnualPoints: settle })) });
    const r = await service.adminReviewPurchase(admin, { operationKey: 'synthetic-points-review-01', purchaseId: 1, expectedRevision: 1, expectedProofEventId: 1,
      paymentMethod: 'POINTS', decision, ...(decision === 'REJECT' ? { customerReason: '合成積分退回測試' } : {}) });
    expect(settle).toHaveBeenCalledTimes(1); expect(settle).toHaveBeenCalledWith(expect.objectContaining({ payment: expect.objectContaining({ method: 'POINTS' }) }), decision, expect.any(String));
    expect(r.result.payment?.status).toBe(decision === 'APPROVE' ? 'CONSUMED' : 'RELEASED');
    expect(h.bodies.map(b => b.to)).toEqual(decision === 'APPROVE' ? ['synthetic_customer_7'] : []);
    if (decision === 'APPROVE') expect(h.bodies[0].messages[0].text).not.toMatch(/銀行|入帳|憑證/);
  });
  it('lease CAS fences stale workers and current customer rebinding before send prevents delivery', async () => {
    const h = harness(); await ready(h); h.dispatch.mockResolvedValueOnce(noDispatch); await h.service.adminReviewPurchase(admin, review);
    const id = (await pool.query("SELECT \"notificationId\" FROM notification_outbox WHERE event='agent_subscription_approved'")).rows[0].notificationId;
    const job = (await h.safeStore.claim({ notificationIds: [id] }))!; expect(job).not.toBeNull();
    await expect(h.safeStore.finish({ ...job, attempts: job.attempts + 1 }, 'SENT', 'stale')).rejects.toThrow('STALE_LEASE');
    expect(await h.safeStore.stillCurrent(job)).toBe(true); await h.safeStore.finish(job, 'RETRY', 'synthetic pre-send pause');
    h.config.mockImplementationOnce(async () => { await pool.query("UPDATE users SET \"lineUserId\"='synthetic_rebound' WHERE id=7"); return { credential: 'synthetic', siteUrl: 'https://synthetic.invalid', eventEnabled: true, templateEnabled: true, externalEffectsAllowed: true, templateBody: '{{message}}' }; });
    expect((await h.run(1, { notificationIds: [id] })).skipped).toBe(1); expect(h.request).not.toHaveBeenCalled();
  });
  it.each(['/admin/agent-subscriptions?purchaseId=1', '/dashboard/agent-subscription?purchaseId=01', '/dashboard/agent-subscription?purchaseId=1&proof=https://private.invalid', 'https://private.invalid'])('customer rejects unsafe/non-dedicated link %s', async actionUrl => {
    const h = harness(); await ready(h); h.dispatch.mockResolvedValueOnce(noDispatch); await h.service.adminReviewPurchase(admin, review);
    await pool.query("UPDATE notification_outbox SET \"actionUrl\"=$1 WHERE event='agent_subscription_approved'", [actionUrl]);
    const id = (await pool.query("SELECT \"notificationId\" FROM notification_outbox WHERE event='agent_subscription_approved'")).rows[0].notificationId;
    expect((await h.run(1, { notificationIds: [id] })).skipped).toBe(1); expect(h.request).not.toHaveBeenCalled();
  });
  it('customer edited template keeps immutable details; external URL template blocked before send', async () => {
    const h = harness(); await ready(h); h.config.mockResolvedValueOnce({ credential: 'synthetic', siteUrl: 'https://synthetic.invalid', eventEnabled: true, templateEnabled: true, externalEffectsAllowed: true, templateBody: '資格審核結果通知' });
    await h.service.adminReviewPurchase(admin, review); expect(h.bodies[0].messages[0].text).toContain('申請編號：1'); expect(h.bodies[0].messages[0].text).toContain('資格期間結束');
    h.request.mockClear(); h.config.mockResolvedValueOnce({ credential: 'synthetic', siteUrl: 'https://synthetic.invalid', eventEnabled: true, templateEnabled: true, externalEffectsAllowed: true, templateBody: 'https://private.invalid/proof.jpg' });
    const produced = vi.fn();
    await db.transaction(tx => enqueueAgentSubscriptionApprovalNotification(tx, { purchaseId: 999, userId: 7, kind: 'APPROVED', eventId: 100, revision: 2, annualMoneyCents: 360000, paymentMethod: 'BANK_TRANSFER', period: { purchaseId: 999, startAt: '2026-11-26T16:28:00Z', endAt: '2027-11-26T16:28:00Z' } }, produced));
    expect((await h.run(1, { notificationIds: produced.mock.calls[0][0] })).skipped).toBe(1); expect(h.request).not.toHaveBeenCalled();
  });
  it('scope input invalid refuses even a DB claim', async () => {
    const h = harness(); for (const notificationIds of [[], [0], [1, 1], Array.from({ length: 26 }, (_, n) => n + 1)]) await expect(h.run(25, { notificationIds })).rejects.toThrow('SCOPE_INVALID'); expect(h.request).not.toHaveBeenCalled();
    console.log('LINE_PG17_ACCEPTANCE_COMPLETE', JSON.stringify({ commitBeforeSend: true, rollbackNoSend: true, replayNoResend: true, scopedNoHistory: true, unknownTerminal: true, actualPgLeaseCAS: true, syntheticOnly: true }));
  });
});

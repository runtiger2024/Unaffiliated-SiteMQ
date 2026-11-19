import { beforeAll, afterAll, beforeEach, describe, it, expect, vi } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import { Pool, type PoolClient } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { eq, inArray, and, getTableName } from 'drizzle-orm';
import * as s from '../drizzle/schema';
const seam = vi.hoisted(() => ({ getDb: vi.fn(), db: {} as Record<string, any>, deny: vi.fn(() => { throw Error('V411_OUTSIDE_SCOPE_OR_PROVIDER_DENIED'); }), auto: vi.fn(async () => ({ success: false, status: 'NOT_SENT' })), transactionHash: '' }));
vi.mock('./_core/env', () => ({ ENV: {} }));
vi.mock('./linePush', () => ({ sendLinePush: seam.deny, writePushLog: seam.deny, getSiteUrl: seam.deny }));
vi.mock('./services/autoInvoice', () => ({ autoIssueShipmentInvoice: seam.auto, autoIssueTopupInvoice: seam.deny }));
vi.mock('./services/ecpay', () => ({ createPaymentOrder: seam.deny, verifyCallback: seam.deny, creditCardRefund: seam.deny }));
vi.mock('./services/newebpay', () => ({ createNewebpayOrder: seam.deny, createNewebpayFormHtml: seam.deny }));
vi.mock('./services/sinopac', () => ({ createSinopacOrder: seam.deny, querySinopacPayment: seam.deny, getSinopacConfig: seam.deny }));
vi.mock('./db', async () => {
  const ts = await import('typescript'); const fs = await import('node:fs'); const c = await import('node:crypto');
  const source = fs.readFileSync('/home/ubuntu/piggy-code-review/server/db.ts', 'utf8');
  const fn = source.match(/export async function withTransaction<T>\(fn: \(tx: any\) => Promise<T>\): Promise<T> \{[\s\S]*?\n\}/)![0];
  seam.transactionHash = c.createHash('sha256').update(fn).digest('hex');
  const js = ts.transpileModule(fn.replace(/^export /, ''), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
  const names = ['listAllShipments','getShipmentById','getShipmentsByIds','getUsersByIds','updateShipment','deleteShipment','getShipmentPackages','exportAllShipments','getUserById','getOrCreateWallet','atomicAddBalance','atomicAddPoints','createTransaction','createNotification','createActivityLog','createReferralReward','getReferralShipmentRewardPointsTotal','getSettingByKey','updatePackage','listShipmentBoxes','listShipmentBoxesByShipmentIds','listShipmentStatusEvents','getPaymentByShipmentId','getUserPermissions'];
  seam.db = Object.fromEntries(names.map(n => [n, vi.fn(seam.deny)]));
  return { ...seam.db, getDb: seam.getDb, withTransaction: new Function('getDb', js + '\nreturn withTransaction;')(seam.getDb) };
});
vi.mock('./db/shipments', () => ({ getShipmentPackagesByShipmentIds: seam.deny }));
import { shipmentsRouter } from './routers/admin/shipments';
import { router } from './_core/trpc';
import { approveShipmentProof } from './services/shipmentProofApproval';
import { writeShipmentProof, shipmentProofReview } from './services/shipmentPaymentProof';
import { cancelShipments } from './services/shipmentCancellation';
import { reconciliationQuerySchema } from '../shared/adminReconciliation';
import { reconciliationPredicate, reconciliationList, reconciliationDetail } from './services/adminReconciliation';

const R = '/home/ubuntu/reports/v411/backend-contracts';
const hash = (x: string | Buffer) => createHash('sha256').update(x).digest('hex');
const quote = (x: string) => '"' + x.replaceAll('"', '""') + '"';
const ns = 'v411_backend_' + randomUUID().replaceAll('-', '').slice(0, 16);
const context = new AsyncLocalStorage<{ db: any }>();
const result: any = { schema: ns, productionAccess: false, providerCalls: 0, tests: [], sqlCount: 0, transactionHash: '' };
const root = router({ admin: router({ shipments: shipmentsRouter }) });
let pool: Pool, c: PoolClient, db: any, member: number, staff: number, warehouse: number, created = false;
const recorded: Record<string, number[]> = {};
const proof = 'https://res.cloudinary.com/v411-synthetic/image/upload/proof.jpg';
const actor = () => ({ role: 'STAFF' as const, id: staff, userId: member });
const caller = () => root.createCaller({ user: { id: staff, role: 'admin', email: null }, req: { headers: {} }, res: {} } as any).admin.shipments;
const currentDb = () => context.getStore()?.db ?? db;
async function conn() {
  const client = await pool.connect();
  const original = client.query.bind(client) as any;
  (client as any).query = (input: any, ...args: any[]) => {
    const text = typeof input === 'string' ? input : input.text;
    if (/\bpublic\s*\.|"public"\s*\.|\b(DROP|TRUNCATE)\b/i.test(text) || /\bDELETE\s+FROM\b/i.test(text) && !/\bWHERE\b/i.test(text)) throw Error('V411_UNBOUNDED_SQL_DENIED');
    result.sqlCount++; return original(input, ...args);
  };
  await client.query(`SET search_path TO ${quote(ns)},pg_catalog`); return client;
}
async function insert(table: string, data: Record<string, any>) {
  const keys = Object.keys(data); const row = (await c.query(`INSERT INTO ${quote(table)} (${keys.map(quote)}) VALUES (${keys.map((_, i) => '$' + (i + 1))}) RETURNING *`, Object.values(data))).rows[0];
  (recorded[table] ??= []).push(row.id); return row;
}
async function seed(label: string, transfer = false) {
  const sh = await insert('shipments', { shipmentNo: 'SYNTH_' + ns + '_' + label, userId: member, warehouseId: warehouse, recipientName: 'SYNTHETIC', phone: 'NOT_PHONE', shippingAddress: 'NOT_ADDRESS', idNumber: 'NOT_ID', status: 'AWAITING_REVIEW', revision: 2, paymentMethod: 'TRANSFER', totalCost: 100, packageCount: 1, paymentProof: proof, paymentProofUploadedAt: new Date('2026-11-18T00:00:00Z') });
  const pkg = await insert('packages', { trackingNumber: 'SYNTH_' + ns + '_' + label, productName: 'Synthetic parcel', userId: member, warehouseId: warehouse, shipmentId: sh.id, status: 'SHIPPED' });
  const pay = await insert('payments', { merchantTradeNo: 'SYNTH_' + ns + '_' + label, userId: member, relatedType: 'shipment', relatedId: sh.id, amount: '100.00', paymentMethod: 'transfer', status: 'pending' });
  const ev = await insert('payment_proof_events', { shipmentId: sh.id, eventType: 'SUBMITTED', proofUrl: proof, originalSubmittedAt: sh.paymentProofUploadedAt, actorUserId: member, operationKey: 'submit_' + label + '_' + ns, requestHash: 'a'.repeat(64) });
  if (transfer) await insert('bank_transfers', { paymentId: pay.id, userId: member, amount: '100.00', status: 'reviewing' });
  return { id: sh.id, pkg: pkg.id, pay: pay.id, event: ev.id, review: { operationKey: 'approve_' + label + '_' + ns, expectedRevision: 2, expectedProofEventId: ev.id } };
}
async function snap(id: number) {
  const tables: Record<string, any[]> = {};
  tables.shipments = (await c.query('SELECT * FROM shipments WHERE id=$1', [id])).rows;
  for (const t of ['payment_proof_events','shipment_status_events','packages','invoices']) tables[t] = (await c.query(`SELECT * FROM ${quote(t)} WHERE "shipmentId"=$1 ORDER BY id`, [id])).rows;
  tables.payments = (await c.query('SELECT * FROM payments WHERE "relatedType"=\'shipment\' AND "relatedId"=$1 ORDER BY id', [id])).rows;
  tables.transfers = (await c.query('SELECT * FROM bank_transfers WHERE "paymentId"=ANY($1::int[]) ORDER BY id', [tables.payments.map(x => x.id)])).rows;
  const link = '/dashboard/shipments?shipmentId=' + id;
  tables.notifications = (await c.query('SELECT * FROM notifications WHERE link=$1 ORDER BY id', [link])).rows;
  tables.outbox = (await c.query('SELECT * FROM notification_outbox WHERE "actionUrl"=$1 ORDER BY id', [link])).rows;
  return tables;
}
function withClient<T>(client: PoolClient, fn: () => Promise<T>) { return context.run({ db: drizzle(client, { schema: s }) }, fn); }
async function check(name: string, fn: () => Promise<void>) { try { await fn(); result.tests.push({ name, passed: true }); } catch (e: any) { result.tests.push({ name, passed: false, code: e.code ?? e.cause?.code, message: String(e.message).slice(0, 350) }); throw e; } }

describe.skipIf(process.env.V411_BACKEND_CONTRACTS_PG !== '1')('V411 backend-contracts real independent PostgreSQL', () => {
  beforeAll(async () => {
    const target = JSON.parse(readFileSync(R + '/local-target.json', 'utf8'));
    expect(target).toMatchObject({ host: '127.0.0.1', database: 'v411_fixture', fresh: true, productionAccess: false });
    expect(target.port).not.toBe(5432); expect(target.ownedCluster).toBe(R + '/local-pg-data');
    expect(process.env.DATABASE_URL).toBeUndefined(); expect(process.env.V394_TEST_DATABASE_URL).toBeUndefined();
    pool = new Pool({ host: target.host, port: target.port, database: target.database, user: 'ubuntu', ssl: false, max: 8, options: '-c statement_timeout=15000 -c lock_timeout=12000' });
    c = await conn(); result.target = (await c.query("SELECT current_database() AS database,host(inet_server_addr()) AS host,inet_server_port() AS port,current_setting('server_version') AS version")).rows[0];
    expect(result.target.database).toBe('v411_fixture');
    const sources = JSON.parse(readFileSync('/home/ubuntu/reports/v402/pg-migration/sources.json', 'utf8'));
    const ddl = readFileSync('/home/ubuntu/reports/v402/pg-migration/empty-to-head.sql', 'utf8');
    expect(hash(readFileSync('/home/ubuntu/piggy-code-review/drizzle/schema.ts'))).toBe(sources.hashes.currentSchema); expect(hash(ddl)).toBe(sources.hashes.emptyToHeadDDL);
    result.schemaHash = sources.hashes.currentSchema; result.ddlHash = sources.hashes.emptyToHeadDDL;
    await c.query('BEGIN');
    try {
      await c.query(`CREATE SCHEMA ${quote(ns)}`);
      const statements = ddl.replaceAll('"public".', quote(ns) + '.').split('--> statement-breakpoint').map(x => x.trim()).filter(Boolean);
      const fk = (x: string) => /^ALTER TABLE .* ADD CONSTRAINT .* FOREIGN KEY /s.test(x);
      for (const x of [...statements.filter(x => !fk(x)), ...statements.filter(fk)]) await c.query(x);
      await c.query('COMMIT'); created = true;
    } catch (e) { await c.query('ROLLBACK'); throw e; }
    db = drizzle(c, { schema: s }); seam.getDb.mockImplementation(async () => currentDb());
    seam.db.getShipmentById.mockImplementation(async (id: number) => (await currentDb().select().from(s.shipments).where(eq(s.shipments.id, id)).limit(1))[0] ?? null);
    seam.db.getShipmentsByIds.mockImplementation(async (ids: number[]) => currentDb().select().from(s.shipments).where(inArray(s.shipments.id, ids)));
    seam.db.getUserById.mockImplementation(async (id: number) => (await currentDb().select().from(s.users).where(eq(s.users.id, id)).limit(1))[0]);
    seam.db.getPaymentByShipmentId.mockImplementation(async (id: number) => (await currentDb().select().from(s.payments).where(and(eq(s.payments.relatedType, 'shipment'), eq(s.payments.relatedId, id))).limit(1))[0]);
    seam.db.getUserPermissions.mockImplementation(async () => ['super_admin', 'shipments', 'invoices', 'mall_orders']);
    seam.db.createActivityLog.mockImplementation(async (data: any) => currentDb().insert(s.activityLogs).values(data));
    member = (await insert('users', { openId: 'member_' + ns, name: 'Synthetic member', lineUserId: 'SYNTHETIC_LINE_RECIPIENT' })).id;
    staff = (await insert('users', { openId: 'staff_' + ns, name: 'Synthetic staff', role: 'admin' })).id;
    warehouse = (await insert('warehouses', { code: 'SYNTH_' + ns.slice(-16), name: 'Synthetic warehouse', recipient: 'Synthetic', phone: 'NOT_PHONE', address: 'NOT_ADDRESS' })).id;
    await insert('system_settings', { settingKey: 'cloudinary_cloud_name', value: '"v411-synthetic"' });
    for (const fn of [approveShipmentProof, writeShipmentProof, cancelShipments, shipmentProofReview, reconciliationPredicate]) expect(vi.isMockFunction(fn)).toBe(false);
    result.transactionHash = seam.transactionHash;
  }, 90000);
  beforeEach(() => { seam.auto.mockClear(); });

  it('01 actual invoice enum negative control and payment/invoice contract separated', () => check('enum contract and actual SQL execution', async () => {
    const f = await seed('enum');
    await expect(c.query('SELECT id FROM invoices WHERE status=$1', ['pending'])).rejects.toMatchObject({ code: '22P02' });
    expect(reconciliationQuerySchema.safeParse({ scope: 'SHIPMENT', invoiceStatus: 'pending' }).success).toBe(false);
    for (const status of s.invoiceStatusEnum.enumValues) {
      const q = reconciliationQuerySchema.parse({ scope: 'SHIPMENT', invoiceStatus: status });
      const invoiced = await seed('invoice_' + status);
      await insert('invoices', { orderId: 'SYNTH_' + ns + '_' + status, userId: member, shipmentId: invoiced.id, status });
      const matches = await db.select({ id: s.shipments.id }).from(s.shipments).where(reconciliationPredicate(db, q));
      expect(matches.map((row: any) => row.id)).toContain(invoiced.id);
    }
    const q = reconciliationQuerySchema.parse({ scope: 'SHIPMENT', paymentStatus: 'pending', invoiceStatus: 'NONE' });
    const ids = await db.select({ id: s.shipments.id }).from(s.shipments).where(reconciliationPredicate(db, q)); expect(ids.map((r: any) => r.id)).toContain(f.id);
    const list: any = await reconciliationList(staff, { scope: 'SHIPMENT', paymentStatus: 'pending', invoiceStatus: 'NONE' }); expect(list.items.some((r: any) => r.entityId === f.id)).toBe(true);
    const exported: any = await reconciliationList(staff, { scope: 'SHIPMENT', paymentStatus: 'pending', invoiceStatus: 'NONE' }, true);
    expect(exported.count).toBe(list.total); expect(Buffer.from(exported.base64, 'base64').toString('utf8')).toContain('SYNTH_' + ns + '_enum');
    expect((await reconciliationDetail(staff, 'SHIPMENT', f.id)).payments[0].status).toBe('pending');
    expect(() => reconciliationPredicate(db, { ...q, invoiceStatus: 'pending' } as any)).toThrow();
    expect(reconciliationQuerySchema.safeParse({ scope: 'MALL', invoiceStatus: 'ISSUING', paymentStatus: 'PENDING' }).success).toBe(true);
  }));
  it('02 real router single approval atomic writes with transfer and no-transfer supported', () => check('single router approval', async () => {
    for (const hasTransfer of [false, true]) {
      const f = await seed('single_' + hasTransfer, hasTransfer); const before = await snap(f.id);
      const x = await caller().updateStatus({ id: f.id, status: 'PENDING', expectedRevision: 2, proofReview: f.review }); expect((x as any).operation.outcome).toBe('APPLIED');
      const after = await snap(f.id); expect(after.shipments[0]).toMatchObject({ status: 'PENDING', revision: 3, totalCost: 100 }); expect(after.payments[0].status).toBe('paid');
      expect(after.payment_proof_events.filter(e => e.eventType === 'APPROVED')).toHaveLength(1); expect(after.shipment_status_events).toHaveLength(1); expect(after.notifications).toHaveLength(1); expect(after.outbox).toHaveLength(1); expect(after.outbox[0]).toMatchObject({ event: 'status_pending', status: 'PENDING', attempts: 0 });
      expect(after.packages).toEqual(before.packages); expect(after.invoices).toEqual([]); if (hasTransfer) expect(after.transfers[0].status).toBe('approved');
    }
    expect(seam.auto).toHaveBeenCalledTimes(2); expect(seam.deny).not.toHaveBeenCalled();
  }));
  it('03 same-key router approval replay validates original operation and never re-invoices', () => check('router replay', async () => {
    const f = await seed('replay'); const input = { id: f.id, status: 'PENDING', expectedRevision: 2, proofReview: f.review };
    await caller().updateStatus(input); const before = await snap(f.id); const replay: any = await caller().updateStatus(input);
    expect(replay.operation?.outcome).toBe('REPLAYED'); expect(await snap(f.id)).toEqual(before); expect(seam.auto).toHaveBeenCalledTimes(1);
    await expect(caller().updateStatus({ ...input, proofReview: { ...f.review, expectedProofEventId: null } })).rejects.toMatchObject({ code: 'CONFLICT' }); expect(await snap(f.id)).toEqual(before);
  }));
  it('04 wrong proof/revision, missing proof DTO, mixed logistics fields reject with exact rows unchanged', () => check('fail closed inputs', async () => {
    const f = await seed('guards'); const before = await snap(f.id);
    for (const input of [{ id: f.id, status: 'PENDING', expectedRevision: 2 }, { id: f.id, status: 'PENDING', expectedRevision: 2, proofReview: f.review, totalCost: 100 }]) await expect(caller().updateStatus(input)).rejects.toMatchObject({ code: 'PRECONDITION_FAILED' });
    await expect(caller().updateStatus({ id: f.id, status: 'PENDING', proofReview: { ...f.review, expectedProofEventId: f.event + 100000 } })).rejects.toMatchObject({ code: 'CONFLICT' });
    await expect(caller().updateStatus({ id: f.id, status: 'PENDING', proofReview: { ...f.review, expectedRevision: 1 } })).rejects.toMatchObject({ code: 'CONFLICT' });
    expect(await snap(f.id)).toEqual(before); expect(seam.auto).not.toHaveBeenCalled();
  }));
  it('05 real notification SQL constraint failure rolls back payment, proof, shipment, status, notification, outbox', () => check('late notification rollback', async () => {
    const f = await seed('rollback', true); const before = await snap(f.id);
    await c.query(`ALTER TABLE notifications ADD CONSTRAINT v411_fault CHECK (link <> '/dashboard/shipments?shipmentId=${f.id}')`);
    let caught: any; try { await caller().updateStatus({ id: f.id, status: 'PENDING', proofReview: f.review }); } catch (e) { caught = e; }
    expect(caught?.cause?.cause?.code ?? caught?.cause?.code ?? caught?.code).toBe('23514');
    expect(await snap(f.id)).toEqual(before); expect(seam.auto).not.toHaveBeenCalled(); result.rollbackWholeRowHashes = { before: hash(JSON.stringify(before)), after: hash(JSON.stringify(await snap(f.id))), sqlstate: '23514', fixtureConstraintOnly: true };
    // Constraint is confined to the destroyed test schema and never modifies product schema.
  }));
  it('06 two genuine backend sessions observe common parent lock: one approve winner, one version conflict', () => check('two connection approval race', async () => {
    const f = await seed('race'); const a = await conn(), b = await conn(), blocker = await conn();
    try {
      const pids = await Promise.all([a,b].map(async x => (await x.query('SELECT pg_backend_pid() pid')).rows[0].pid)); expect(pids[0]).not.toBe(pids[1]);
      await blocker.query('BEGIN'); await blocker.query('SELECT id FROM shipments WHERE id=$1 FOR UPDATE', [f.id]);
      const pending = [a,b].map((x,i) => withClient(x, () => approveShipmentProof({ id: f.id, ...f.review, operationKey: f.review.operationKey + '_' + i }, actor())).then(value => ({ ok: true, value }), (e: any) => ({ ok: false, code: e.code })));
      let both = false; for (let i=0;i<100;i++) { const rows=(await c.query('SELECT wait_event_type FROM pg_stat_activity WHERE pid=ANY($1::int[])',[pids])).rows; if(rows.length===2&&rows.every(r=>r.wait_event_type==='Lock')) { both=true; break; } await new Promise(r=>setTimeout(r,20)); }
      expect(both).toBe(true); await blocker.query('COMMIT'); const outcomes = await Promise.all(pending); expect(outcomes.filter(x=>x.ok)).toHaveLength(1); expect(outcomes.filter(x=>!x.ok)).toEqual([{ok:false,code:'CONFLICT'}]);
      const after=await snap(f.id); expect(after.payment_proof_events.filter(e=>e.eventType==='APPROVED')).toHaveLength(1); expect(after.notifications).toHaveLength(1); expect(after.outbox).toHaveLength(1); result.race={distinctPids:pids,bothParentLockWait:true,winners:1,conflicts:1};
    } finally { await blocker.query('ROLLBACK'); a.release(); b.release(); blocker.release(); }
  }, 30000));
  it('07 review start advances revision; stale approval rejects; rejection clears only proof and notification stays atomic', () => check('review and reject', async () => {
    const f=await seed('review'); const x:any=await caller().startProofReview({ id:f.id,...f.review,operationKey:'start_'+ns }); expect(x.revision).toBe(3); expect(x.operation.outcome).toBe('APPLIED');
    await expect(caller().updateStatus({id:f.id,status:'PENDING',proofReview:f.review})).rejects.toMatchObject({code:'CONFLICT'});
    const reject={...f.review,operationKey:'reject_'+ns,expectedRevision:3,reasonCode:'UNREADABLE' as const,customerReason:'Synthetic proof is unreadable'};
    await caller().updateStatus({id:f.id,status:'PENDING_PAYMENT',proofReview:reject}); const after=await snap(f.id); expect(after.shipments[0]).toMatchObject({status:'PENDING_PAYMENT',revision:4,paymentProof:null}); expect(after.payments[0].status).toBe('pending'); expect(after.payment_proof_events.filter(e=>e.eventType==='REJECTED')).toHaveLength(1); expect(after.notifications).toHaveLength(1); expect(seam.auto).not.toHaveBeenCalled();
    const replay: any = await caller().updateStatus({id:f.id,status:'PENDING_PAYMENT',proofReview:reject}); expect(replay.operation.outcome).toBe('REPLAYED'); expect(await snap(f.id)).toEqual(after);
  }));
  it('08 batch approval uses complete per-row proofs; raw batch logistics never approves review rows', () => check('batch contract', async () => {
    const f=await seed('batch'), g=await seed('batch_missing'); const before=await snap(g.id);
    const x=await caller().batchApprove({ids:[f.id,g.id],proofs:[{id:f.id,...f.review}]}); expect(x).toMatchObject({approved:1,skipped:1}); expect((await snap(f.id)).payments[0].status).toBe('paid'); expect(await snap(g.id)).toEqual(before); expect(seam.auto).toHaveBeenCalledTimes(1);
    const y=await caller().batchUpdateStatus({ids:[g.id],status:'PENDING'}); expect(y).toMatchObject({updated:0,skipped:1}); expect(await snap(g.id)).toEqual(before);
  }));
  it('09 cancellation wins parent lock then approval rejects; approved shipment cancellation is blocked', () => check('cancel approve common lock', async () => {
    const f=await seed('cancel'); const a=await conn(), b=await conn();
    try {
      await a.query('BEGIN'); await a.query('SELECT id FROM shipments WHERE id=$1 FOR UPDATE',[f.id]);
      const pending=withClient(b,()=>approveShipmentProof({id:f.id,...f.review},actor())).then(()=>({ok:true}), (e:any)=>({ok:false,code:e.code}));
      const cancelled=await withClient(a,()=>cancelShipments({ids:[f.id],source:'admin_batch_cancel',reason:'Synthetic cancellation'}, {role:'STAFF',id:staff})); expect(cancelled.cancelled).toEqual([f.id]); await a.query('COMMIT'); expect(await pending).toEqual({ok:false,code:'CONFLICT'});
      const after=await snap(f.id); expect(after.shipments[0].status).toBe('CANCELLED'); expect(after.payments[0].status).toBe('pending'); expect(after.payment_proof_events.filter(e=>e.eventType==='APPROVED')).toHaveLength(0); expect((await c.query('SELECT "shipmentId",status FROM packages WHERE id=$1',[f.pkg])).rows[0]).toMatchObject({shipmentId:null,status:'RECEIVED'});
      const g=await seed('cancel_blocked'); await approveShipmentProof({id:g.id,...g.review},actor()); const before=await snap(g.id); const no=await caller().batchCancel({ids:[g.id],reason:'Synthetic request'}); expect(no.cancelled).toEqual([]); expect(no.skipped).toHaveLength(1); expect(await snap(g.id)).toEqual(before); expect(seam.auto).not.toHaveBeenCalled();
    }finally{await a.query('ROLLBACK');a.release();b.release();}
  },30000));
  it('10 ordinary logistics note edit never promotes pending payment or emits proof approval', () => check('logistics edit separated', async () => {
    const f = await seed('edit'); const before = await snap(f.id);
    const x: any = await caller().updateStatus({ id: f.id, expectedRevision: 2, adminNote: 'Synthetic logistics note' });
    expect(x.success).toBe(true); expect(x.operation).toBeUndefined();
    const after = await snap(f.id); expect(after.shipments[0]).toMatchObject({ status: 'AWAITING_REVIEW', revision: 3, adminNote: 'Synthetic logistics note' });
    for (const table of ['payments', 'transfers', 'payment_proof_events', 'notifications', 'outbox', 'invoices', 'packages']) expect(after[table]).toEqual(before[table]);
    expect(seam.auto).not.toHaveBeenCalled();
  }));
  afterAll(async () => {
    try {
      if(c && created) {
        await c.query('ROLLBACK'); await c.query('BEGIN');
        const users=[member,staff]; const shipmentIds=recorded.shipments??[];
        const cleanup:any[]=[]; const del=async(t:string,where:string,values:any[])=>{const x=await c.query(`DELETE FROM ${quote(t)} WHERE ${where}`,values);cleanup.push({table:t,where,deleted:x.rowCount});};
        await del('notification_outbox','"userId"=ANY($1::int[])',[users]); await del('notifications','"userId"=ANY($1::int[])',[users]);
        await del('payment_proof_events','"shipmentId"=ANY($1::int[])',[shipmentIds]); await del('shipment_status_events','"shipmentId"=ANY($1::int[])',[shipmentIds]); await del('activity_logs','"userId"=ANY($1::int[])',[users]);
        for(const t of ['invoices','bank_transfers','payments','packages','shipments','system_settings','warehouses','users']) await del(t,'id=ANY($1::int[])',[recorded[t]??[]]);
        const tables=(await c.query('SELECT tablename FROM pg_tables WHERE schemaname=$1',[ns])).rows; const remaining:any={};
        for(const t of tables){const n=(await c.query(`SELECT count(*)::int n FROM ${quote(t.tablename)}`)).rows[0].n;if(n)remaining[t.tablename]=n;}
        expect(remaining).toEqual({}); await c.query('COMMIT'); result.cleanup={success:true,tablesChecked:tables.length,remainingRows:remaining,deletions:cleanup,drop:false,truncate:false};
      }
      expect(seam.deny).not.toHaveBeenCalled(); result.providerCalls=seam.deny.mock.calls.length;
    } finally { if(c)c.release();if(pool)await pool.end();result.finished=true;writeFileSync(R+'/pg-evidence.json',JSON.stringify(result,null,2)+'\n');console.log('V411_PG_EVIDENCE '+JSON.stringify({tests:result.tests.length,passed:result.tests.filter((x:any)=>x.passed).length,cleanup:result.cleanup?.success,providerCalls:result.providerCalls,sqlCount:result.sqlCount})); }
  },90000);
});

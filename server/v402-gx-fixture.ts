import { fixture409 } from './v409-cancellation-fixture';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { initTRPC, TRPCError } from '@trpc/server';
import superjson from 'superjson';
import { z } from 'zod';
import * as orm from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import * as schema from '../drizzle/schema';
import * as guidance from '../shared/shipmentCustomerGuidance';
import { warehouseIdSchema } from '../shared/warehouse';
import { shipmentCompletionInputSchema } from '../shared/shipmentCompletion';
import { proofReviewSchema, proofKeySchema, paymentOperation } from '../shared/paymentProof';
import { vi } from 'vitest';

const root = '/home/ubuntu/piggy-code-review';
export function loadGX(path: string, imports: Record<string, unknown>, source?: string) {
  const module = { exports: {} as any };
  const code = ts.transpileModule(source ?? readFileSync(root + path, 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText;
  runInNewContext(code, { module, exports: module.exports, console, Error, Set, Map, Date, Object, Number, Promise, JSON, require: (id: string) => {
    if (!Object.hasOwn(imports, id)) throw Error('GX_UNAPPROVED_IMPORT:' + id);
    return imports[id];
  } });
  return module.exports;
}
export function fixtureGX() {
  const state = {
    members: new Map<number, any>([[37, { id: 37, isActive: true, lineUserId: 'LOCAL', notificationPrefs: { email: false, line: false, historical: true } }], [99, { id: 99, isActive: true, lineUserId: 'OTHER', notificationPrefs: { email: false, line: true } }]]),
    shipments: new Map<number, any>(), payments: new Map<number, any>(),
    events: [] as any[], notifications: [] as any[], patches: [] as any[], locks: [] as any[],
    permissions: [] as string[], queue: Promise.resolve(), writerFailure: false, racePatch: null as any,
  };
  const forbidden = vi.fn(() => { throw Error('GX_PROVIDER_OR_FINANCIAL_PATH_FORBIDDEN'); });
  const profile = vi.fn(async (id: number, patch: any) => { Object.assign(state.members.get(id), patch); });
  const activities = vi.fn(async () => undefined);
  const packageWrites = vi.fn(async (_id: number, _patch: any) => undefined);
  const dialect = new PgDialect();
  function idFrom(condition: any, table: any): number {
    const params = dialect.sqlToQuery(condition).params;
    const id = params.find(p => typeof p === 'number');
    if (typeof id !== 'number') throw Error('GX_MISSING_SCOPED_ID');
    if (![schema.users, schema.shipments].includes(table)) throw Error('GX_UNAPPROVED_TABLE');
    return id;
  }
  const tx: any = {
    select: () => {
      let table: any, id: number;
      const chain: any = {
        from: (t: any) => { table = t; return chain; },
        where: (condition: any) => { id = idFrom(condition, table); return chain; },
        for: async (lock: string) => {
          if (lock !== 'update') throw Error('GX_ROW_LOCK_REQUIRED');
          state.locks.push({ table: table === schema.users ? 'users' : 'shipments', id, lock });
          const rows = table === schema.users ? state.members : state.shipments;
          const row = rows.get(id);
          return row ? [structuredClone(row)] : [];
        },
      };
      return chain;
    },
    update: (table: any) => ({ set: (patch: any) => ({ where: (condition: any) => ({ returning: async () => {
      const id = idFrom(condition, table);
      if (state.writerFailure) throw Error('GX_LOCAL_TX_UPDATE_FAILURE');
      const rows = table === schema.users ? state.members : state.shipments;
      const row = rows.get(id);
      if (!row) return [];
      if (table === schema.users) {
        const query = dialect.sqlToQuery(patch.notificationPrefs);
        const raw = query.params.find(p => typeof p === 'string' && p.startsWith('{'));
        if (typeof raw !== 'string') throw Error('GX_MISSING_JSON_MERGE');
        state.patches.push(query);
        row.notificationPrefs = { ...(row.notificationPrefs ?? {}), ...JSON.parse(raw) };
      } else {
        Object.assign(row, patch);
      }
      return [structuredClone(row)];
    } }) }) }),
    insert: (table: any) => ({ values: async (values: any) => {
      if (table !== schema.shipmentStatusEvents) throw Error('GX_UNAPPROVED_INSERT');
      state.events.push(structuredClone(values));
    } }),
  };
  const withTransaction = async (fn: any) => {
    const prior = state.queue;
    let release!: () => void;
    state.queue = new Promise<void>(resolve => { release = resolve; });
    await prior;
    if (state.racePatch) {
      Object.assign(state.shipments.get(8), state.racePatch);
      state.racePatch = null;
    }
    const snapshot = structuredClone({ members: state.members, shipments: state.shipments, events: state.events, notifications: state.notifications });
    try { return await fn(tx); }
    catch (error) { Object.assign(state, snapshot); throw error; }
    finally { release(); }
  };
  const db: any = {
    withTransaction, updateUserProfile: profile,
    getShipmentById: vi.fn(async (id: number) => state.shipments.has(id) ? structuredClone(state.shipments.get(id)) : undefined),
    getPaymentByShipmentId: vi.fn(async (id: number) => state.payments.get(id)),
    getShipmentPackages: vi.fn(async () => [{ id: 51 }]), updatePackage: packageWrites,
    createActivityLog: activities, getUserPermissions: async () => state.permissions,
    getOrCreateWallet: forbidden, atomicAddBalance: forbidden, atomicAddPoints: forbidden, createTransaction: forbidden,
    getSettingByKey: forbidden, getDb: forbidden, getUserById: forbidden, getUserByEmail: forbidden,
  };
  const completion = {
    validateShipmentStatusSources: forbidden,
    persistShipmentNotification: async (_tx: any, after: any, title: string, message: string, event: string) => { state.notifications.push({ id: after.id, title, message, event }); },
  };
  const lifecycle = loadGX('/server/services/shipmentLifecycle.ts', { '@trpc/server': { TRPCError }, 'drizzle-orm': orm, '../../drizzle/schema': schema, './shipmentCompletion': completion, '../../shared/shipmentCustomerGuidance': guidance });
  // Execute the exact existing db.ts wrapper, not a substitute product writer.
  const dbSource = readFileSync(root + '/server/db.ts', 'utf8');
  const wrapper = dbSource.slice(dbSource.indexOf('export async function updateShipment('), dbSource.indexOf('export async function deleteShipment('));
  db.updateShipment = loadGX('/server/db.ts', { './services/shipmentLifecycle': lifecycle, './db': { withTransaction } }, "import { withTransaction } from './db';\n" + wrapper).updateShipment;
  const core = loadGX('/server/_core/trpc.ts', { '@shared/const': { NOT_ADMIN_ERR_MSG: 'NOT_ADMIN', UNAUTHED_ERR_MSG: 'UNAUTHORIZED' }, '@trpc/server': { initTRPC, TRPCError }, superjson, './env': { ENV: {} }, './rateLimiter': {}, '../db': db });
  const channels = loadGX('/server/services/notificationChannels.ts', { 'drizzle-orm': orm, '@trpc/server': { TRPCError }, '../../drizzle/schema': schema, '../db': db });
  const auth = loadGX('/server/routers/auth.ts', {
    zod: { z }, '@trpc/server': { TRPCError }, crypto: {}, '@shared/const': { COOKIE_NAME: 'LOCAL' }, '../_core/cookies': {}, '../_core/trpc': core,
    '../db': db, '../../drizzle/schema': schema, 'drizzle-orm': orm, '../services/email': {}, bcryptjs: {},
    '../services/companyInvoice': loadGX('/server/services/companyInvoice.ts', {}), '../services/notificationChannels': channels,
  }).authRouter;
  // V409 cancellation now owns one transaction; retain old caller tests using the actual new service, not a replacement writer.
  const cancellation = { cancelShipments: async (request: any, actor: any) => {
    const f = fixture409();
    f.state.rows.users.find((u: any) => u.id === actor.id)!.role = 'admin';
    for (const [id, row] of Array.from(state.shipments.entries())) {
      const seeded = f.seed(id, { ...row, warehouseId: row.warehouseId ?? null, packageCount: 1 });
      f.state.rows.packages.find((p: any) => p.shipmentId === id)!.warehouseId = seeded.warehouseId;
      if (state.payments.has(id)) f.state.rows.payments.push({ id, relatedType: 'shipment', relatedId: id, userId: row.userId, paymentMethod: 'transfer', ...state.payments.get(id) });
    }
    if (state.racePatch) { Object.assign(f.state.rows.shipments.find((r: any) => r.id === 8), state.racePatch); state.racePatch = null; }
    if (state.writerFailure) f.state.failTable = 'shipments';
    const result = await f.service.cancelShipments(request, actor);
    for (const id of result.cancelled) {
      state.shipments.set(id, f.state.rows.shipments.find((row: any) => row.id === id));
      await packageWrites(51, { shipmentId: null, status: 'RECEIVED' });
    }
    state.events.push(...f.state.rows.shipment_status_events); state.notifications.push(...f.state.notifications);
    state.locks.push(...f.state.locks); return result;
  } };
  const shipments = loadGX('/server/routers/admin/shipments.ts', {
    zod: { z }, '@trpc/server': { TRPCError }, '../../_core/trpc': core, xlsx: {}, '../../linePush': { sendLinePush: forbidden },
    '../../services/autoInvoice': { autoIssueShipmentInvoice: forbidden }, '../../services/adminShipmentOwner': {}, '../../db': db,
    '../../db/shipments': {}, '../../utils/logger': {}, './shared': lifecycle, '../../services/shipmentLifecycle': lifecycle,
    '../../services/warehouses': {}, '../../../shared/warehouse': { warehouseIdSchema }, '../../services/shipmentCompletion': {},
    '../../../shared/shipmentCompletion': { shipmentCompletionInputSchema }, '../../services/confirmSeaExpressPacking': {},
    '../../services/seaExpressSettlement': { confirmSeaExpressPackingSchema: z.any(), readSeaSettlementContext: forbidden, assertSeaSettlementReady: forbidden },
    '../../services/seaExpressShipmentFinancial': {}, '../../../shared/paymentProof': { proofReviewSchema, proofKeySchema, paymentOperation },
    '../../services/shipmentPaymentProof': {}, '../../services/paymentProofReceipt': {}, '../../services/shipmentProofApproval': {},
    '../../services/adminShipmentWaiting': {}, '../../../shared/shipmentCustomerGuidance': guidance, '../../services/shipmentCancellation': cancellation,
  }).shipmentsRouter;
  const mounted = core.router({ auth, admin: core.router({ shipments }) });
  const caller = (role = 'admin', id: number | null = 37) => mounted.createCaller({ user: id === null ? null : { id, role, email: null } });
  const seed = (id = 8, patch: any = {}) => {
    const row = { id, userId: 37, shipmentNo: 'LOCAL-8', revision: 4, status: 'PENDING', totalCost: '0', pointsUsed: '0', paymentProof: null, invoiceNumber: null, invoiceStatus: null, containerDate: null, loadingDate: null, completedAt: null, deliveredAt: null, ...patch };
    state.shipments.set(id, row); return row;
  };
  return { state, db, caller, seed, forbidden, profile, packageWrites, activities, channels, lifecycle, tx };
}

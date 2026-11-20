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
import * as operationRejection from './services/v414OperationRejection';
import * as invoiceEmail from './services/v414InvoiceEmail';
import * as seaSettlement from './services/seaExpressSettlement';
import * as proofHistory from './services/paymentProofHistory';
import * as proofEligibility from './services/v414ProofEligibility';
import { createInvoiceEmailStore } from './services/v414InvoiceEmailPersistence';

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
    members: new Map<number, any>([[37, { id: 37, isActive: true, lineUserId: 'LOCAL', role: 'admin', email: null, invoiceEmail: null, permissions: [], notificationPrefs: { email: false, line: false, historical: true } }], [99, { id: 99, isActive: true, lineUserId: 'OTHER', role: 'user', email: null, invoiceEmail: null, permissions: [], notificationPrefs: { email: false, line: true } }]]),
    shipments: new Map<number, any>(), payments: new Map<number, any>(), packages: new Map<number, any>(), audits: [] as any[],
    events: [] as any[], notifications: [] as any[], patches: [] as any[], locks: [] as any[],
    permissions: [] as string[], queue: Promise.resolve(), writerFailure: false, racePatch: null as any,
    invoices: [] as any[], transfers: [] as any[], proofEvents: [] as any[], roleAssignments: [] as any[], roles: [] as any[],
  };
  const forbidden = vi.fn(() => { throw Error('GX_PROVIDER_OR_FINANCIAL_PATH_FORBIDDEN'); });
  const profile = vi.fn(async (id: number, patch: any) => { Object.assign(state.members.get(id), patch); });
  const activities = vi.fn(async (values: any) => { state.audits.push(structuredClone(values)); });
  const packageWrites = vi.fn(async (id: number, patch: any) => {
    const row = state.packages.get(id);
    if (!row || Object.keys(patch).some(key => !Object.hasOwn(orm.getTableColumns(schema.packages), key))) throw Error('GX_UNAPPROVED_PACKAGE_WRITE');
    Object.assign(row, structuredClone(patch));
  });
  const dialect = new PgDialect();
  // Only the actual GX callers' scoped SQL forms are modeled. Full token
  // consumption is mandatory: an unknown table, column or operator fails closed.
  const tables = new Map<any, () => any[]>([
    [schema.users, () => Array.from(state.members.values())],
    [schema.shipments, () => Array.from(state.shipments.values())],
    [schema.packages, () => Array.from(state.packages.values())],
    // Legacy tests key this map by shipment ID and supply only a status patch.
    [schema.payments, () => Array.from(state.payments).map(([id, patch]) => ({ id, relatedType: 'shipment', relatedId: id, userId: state.shipments.get(id)?.userId, paymentMethod: 'transfer', ...patch }))],
    [schema.shipmentStatusEvents, () => state.events],
    [schema.activityLogs, () => state.audits],
    [schema.invoices, () => state.invoices], [schema.bankTransfers, () => state.transfers],
    [schema.paymentProofEvents, () => state.proofEvents], [schema.adminRoleAssignments, () => state.roleAssignments],
    [schema.adminRoles, () => state.roles],
  ]);
  function rowsFor(table: any) {
    const rows = tables.get(table);
    if (!rows) throw Error('GX_UNAPPROVED_TABLE');
    return rows();
  }
  function predicate(condition: any, table: any): (row: any) => boolean {
    if (!condition) throw Error('GX_MISSING_SCOPED_ID');
    const query = dialect.sqlToQuery(condition);
    const tokenPattern = new RegExp(/\s*("[^\"]+"\."[^\"]+"|\$\d+|[(),=]|and\b|or\b|in\b|is\b|null\b)\s*/gi.source, 'giy');
    const tokens: string[] = [];
    let offset = 0;
    while (offset < query.sql.length) {
      tokenPattern.lastIndex = offset;
      const match = tokenPattern.exec(query.sql);
      if (!match) throw Error('GX_UNSUPPORTED_WHERE:' + query.sql);
      tokens.push(match[1]); offset = tokenPattern.lastIndex;
    }
    let at = 0;
    const take = (expected: string) => { if (tokens[at++] !== expected) throw Error('GX_UNSUPPORTED_WHERE:' + query.sql); };
    const parameter = () => {
      const match = /^\$(\d+)$/.exec(tokens[at++] ?? '');
      if (!match || Number(match[1]) > query.params.length) throw Error('GX_UNSUPPORTED_WHERE:' + query.sql);
      return query.params[Number(match[1]) - 1];
    };
    function atom(): (row: any) => boolean {
      if (tokens[at] === '(') { at++; const nested = disjunction(); take(')'); return nested; }
      const column = /^"([^\"]+)"\."([^\"]+)"$/.exec(tokens[at++] ?? '');
      if (!column || column[1] !== orm.getTableName(table) || !Object.values(orm.getTableColumns(table)).some((col: any) => col.name === column[2])) throw Error('GX_UNAPPROVED_COLUMN');
      const key = column[2], operator = tokens[at++];
      if (operator === '=') { const value = parameter(); return row => row[key] != null && value != null && row[key] === value; }
      if (operator === 'is') { take('null'); return row => row[key] == null; }
      if (operator === 'in') {
        take('('); const values = [parameter()];
        while (tokens[at] === ',') { at++; values.push(parameter()); }
        take(')'); return row => row[key] != null && values.includes(row[key]);
      }
      throw Error('GX_UNSUPPORTED_WHERE:' + query.sql);
    }
    function conjunction(): (row: any) => boolean {
      let fn = atom();
      while (tokens[at] === 'and') { at++; const left = fn, right = atom(); fn = row => left(row) && right(row); }
      return fn;
    }
    function disjunction(): (row: any) => boolean {
      let fn = conjunction();
      while (tokens[at] === 'or') { at++; const left = fn, right = conjunction(); fn = row => left(row) || right(row); }
      return fn;
    }
    const fn = disjunction();
    if (at !== tokens.length) throw Error('GX_UNSUPPORTED_WHERE:' + query.sql);
    return fn;
  }
  function project(table: any, row: any, columns?: any) {
    if (!columns) return structuredClone(row);
    return Object.fromEntries(Object.entries(columns).map(([key, column]: any) => {
      if (!Object.values(orm.getTableColumns(table)).includes(column)) throw Error('GX_UNAPPROVED_PROJECTION');
      return [key, structuredClone(row[column.name])];
    }));
  }
  const tx: any = {
    select: (columns?: any) => {
      let table: any, condition: any, limit: number | undefined;
      const rows = () => rowsFor(table).filter(predicate(condition, table)).sort((a, b) => a.id - b.id).slice(0, limit).map(row => project(table, row, columns));
      const chain: any = {
        from: (value: any) => { rowsFor(value); table = value; return chain; },
        where: (value: any) => { predicate(value, table); condition = value; return chain; },
        orderBy: (value: any) => { if (dialect.sqlToQuery(value).sql !== `"${orm.getTableName(table)}"."id" asc`) throw Error('GX_UNAPPROVED_ORDER'); return chain; },
        limit: (value: number) => { if (value !== 1) throw Error('GX_UNAPPROVED_LIMIT'); limit = value; return chain; },
        for: async (lock: string) => {
          if (!['update', 'share'].includes(lock)) throw Error('GX_ROW_LOCK_REQUIRED');
          const found = rows(), query = dialect.sqlToQuery(condition);
          if ([schema.users, schema.shipments].includes(table) && lock === 'update' && !query.sql.includes(' in ')) state.locks.push({ table: orm.getTableName(table), id: query.params[0], lock });
          else state.locks.push({ table: orm.getTableName(table), mode: lock, ids: found.map(row => row.id) });
          return found;
        },
        then: (resolve: any, reject: any) => Promise.resolve().then(rows).then(resolve, reject),
      };
      return chain;
    },
    update: (table: any) => {
      if (![schema.users, schema.shipments, schema.packages].includes(table)) throw Error('GX_UNAPPROVED_UPDATE');
      return { set: (patch: any) => ({ where: (condition: any) => ({ returning: async (columns?: any) => {
        const matches = predicate(condition, table);
        if (state.writerFailure) throw Error('GX_LOCAL_TX_UPDATE_FAILURE');
        const found = rowsFor(table).filter(matches);
        for (const row of found) {
          if (Object.keys(patch).some(key => !Object.hasOwn(orm.getTableColumns(table), key))) throw Error('GX_UNAPPROVED_PATCH');
          if (table === schema.users && patch.notificationPrefs !== undefined) {
            const query = dialect.sqlToQuery(patch.notificationPrefs);
            if (query.sql !== `(coalesce("users"."notificationPrefs"::jsonb, '{}'::jsonb) || $1::jsonb)::json` || query.params.length !== 1 || typeof query.params[0] !== 'string') throw Error('GX_MISSING_JSON_MERGE');
            state.patches.push(query);
            row.notificationPrefs = { ...(row.notificationPrefs ?? {}), ...JSON.parse(query.params[0] as string) };
            const { notificationPrefs: _merge, ...rest } = patch; Object.assign(row, rest);
          } else {
            if (Object.values(patch).some(value => value instanceof orm.SQL)) throw Error('GX_UNAPPROVED_SQL_PATCH');
            Object.assign(row, patch);
          }
        }
        return found.map(row => project(table, row, columns));
      } }) }) };
    },
    insert: (table: any) => {
      if (![schema.shipmentStatusEvents, schema.activityLogs].includes(table)) throw Error('GX_UNAPPROVED_INSERT');
      return { values: (values: any) => {
        let saved: any[] | undefined;
        const apply = () => {
          if (!saved) {
            if (state.writerFailure) throw Error('GX_LOCAL_TX_UPDATE_FAILURE');
            saved = (Array.isArray(values) ? values : [values]).map(value => {
              if (Object.keys(value).some(key => !Object.hasOwn(orm.getTableColumns(table), key))) throw Error('GX_UNAPPROVED_INSERT_COLUMNS');
              const row = { id: rowsFor(table).length + 1, createdAt: new Date(), ...structuredClone(value) };
              rowsFor(table).push(row); return row;
            });
          }
          return saved;
        };
        return { returning: async (columns?: any) => apply().map(row => project(table, row, columns)), then: (resolve: any, reject: any) => Promise.resolve().then(apply).then(resolve, reject) };
      } };
    },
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
    const snapshot = structuredClone({ members: state.members, shipments: state.shipments, packages: state.packages, events: state.events, audits: state.audits, notifications: state.notifications });
    try {
      const result = await fn(tx);
      // Observe committed local releases only; the actual service owns the update.
      for (const [id, before] of Array.from(snapshot.packages)) {
        const after = state.packages.get(id);
        if (before.shipmentId !== null && after?.shipmentId === null) await packageWrites(id, { shipmentId: after.shipmentId, status: after.status });
      }
      return result;
    }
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
    getSettingByKey: forbidden, getDb: forbidden,
    getUserById: vi.fn(async (id: number) => state.members.has(id) ? structuredClone(state.members.get(id)) : undefined), getUserByEmail: forbidden,
    // Explicit memory factory only; production getDb remains a throwing sentinel.
    invoiceEmailStore: createInvoiceEmailStore(async () => ({ transaction: withTransaction }) as any),
  };
  const completion = {
    validateShipmentStatusSources: forbidden,
    persistShipmentNotification: async (_tx: any, after: any, title: string, message: string, event: string) => { state.notifications.push({ id: after.id, title, message, event }); },
  };
  const lifecycle = loadGX('/server/services/shipmentLifecycle.ts', { '@trpc/server': { TRPCError }, 'drizzle-orm': orm, '../../drizzle/schema': schema, './shipmentCompletion': completion, '../../shared/shipmentCustomerGuidance': guidance });
  const priceAdjustment = loadGX('/server/services/v414ShipmentPriceAdjustment.ts', {
    '@trpc/server': { TRPCError }, 'drizzle-orm': orm, '../../drizzle/schema': schema,
    './shipmentCompletion': completion, './shipmentLifecycle': lifecycle,
    './seaExpressSettlement': seaSettlement, './paymentProofHistory': proofHistory,
    './v414ProofEligibility': proofEligibility,
  });
  // Execute the exact existing db.ts wrapper, not a substitute product writer.
  const dbSource = readFileSync(root + '/server/db.ts', 'utf8');
  const wrapper = dbSource.slice(dbSource.indexOf('export async function updateShipment('), dbSource.indexOf('export async function deleteShipment('));
  db.updateShipment = loadGX('/server/db.ts', { './services/shipmentLifecycle': lifecycle, './services/v414ShipmentPriceAdjustment': priceAdjustment, './db': { withTransaction } }, "import { withTransaction } from './db';\n" + wrapper).updateShipment;
  const core = loadGX('/server/_core/trpc.ts', { '@shared/const': { NOT_ADMIN_ERR_MSG: 'NOT_ADMIN', UNAUTHED_ERR_MSG: 'UNAUTHORIZED' }, '@trpc/server': { initTRPC, TRPCError }, superjson, './env': { ENV: {} }, './rateLimiter': {}, '../db': db, '../services/v414OperationRejection': operationRejection });
  const channels = loadGX('/server/services/notificationChannels.ts', { 'drizzle-orm': orm, '@trpc/server': { TRPCError }, '../../drizzle/schema': schema, '../db': db });
  const auth = loadGX('/server/routers/auth.ts', {
    zod: { z }, '@trpc/server': { TRPCError }, crypto: {}, '@shared/const': { COOKIE_NAME: 'LOCAL' }, '../_core/cookies': {}, '../_core/trpc': core,
    '../db': db, '../../drizzle/schema': schema, 'drizzle-orm': orm, '../services/email': {}, bcryptjs: {},
    '../services/companyInvoice': loadGX('/server/services/companyInvoice.ts', {}), '../services/notificationChannels': channels,
    '../services/v414InvoiceEmail': invoiceEmail,
  }).authRouter;
  // GX owns its local DB model; never initialize unrelated approval services.
  const sourceSafety = loadGX('/server/services/packageSourceSafety.ts', {
    '@trpc/server': { TRPCError }, 'drizzle-orm': orm, '../../drizzle/schema': schema, '../db': db,
  });
  const cancellation = loadGX('/server/services/shipmentCancellation.ts', {
    '@trpc/server': { TRPCError }, 'drizzle-orm': orm, '../../drizzle/schema': schema,
    '../db': db, '../_core/env': { ENV: {} }, './shipmentLifecycle': lifecycle,
    './packageSourceSafety': sourceSafety,
  });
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
    '../../services/v414ShipmentPriceAdjustment': priceAdjustment,
  }).shipmentsRouter;
  const mounted = core.router({ auth, admin: core.router({ shipments }) });
  const caller = (role = 'admin', id: number | null = 37) => {
    const actor = id === null ? undefined : state.members.get(id);
    if (actor) actor.role = role;
    return mounted.createCaller({ user: id === null ? null : { ...(actor ? structuredClone(actor) : {}), id, role, email: actor?.email ?? null, invoiceEmail: actor?.invoiceEmail ?? null } });
  };
  const seed = (id = 8, patch: any = {}) => {
    const row = { id, userId: 37, shipmentNo: 'LOCAL-8', revision: 4, status: 'PENDING', totalCost: '0', pointsUsed: '0', paymentProof: null, invoiceNumber: null, invoiceStatus: null, containerDate: null, loadingDate: null, completedAt: null, deliveredAt: null, ...patch };
    state.shipments.set(id, row);
    row.warehouseId = row.warehouseId ?? null; row.packageCount = 1;
    state.packages.set(id === 8 ? 51 : id + 100, { id: id === 8 ? 51 : id + 100, shipmentId: id, userId: row.userId, warehouseId: row.warehouseId, status: 'SHIPPED', sourceOrderId: null, sourceOrderItemId: null });
    return row;
  };
  return { state, db, caller, seed, forbidden, profile, packageWrites, activities, channels, lifecycle, tx };
}

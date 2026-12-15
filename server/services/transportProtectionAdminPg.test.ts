import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { eq } from 'drizzle-orm';
import express from 'express';
import { createExpressMiddleware } from '@trpc/server/adapters/express';
import { createTRPCProxyClient, httpLink } from '@trpc/client';
import superjson from 'superjson';
import { systemSettings, shipmentServiceItems } from '../../drizzle/schema';
const state = vi.hoisted(() => ({ db: null as any, tokens: null as any }));
vi.mock('react-native', () => ({ Platform: { OS: 'ios' } }));
vi.mock('expo-crypto', () => ({ randomUUID: () => 'synthetic-only' }));
vi.mock('../../../app/src/auth/tokenStore', () => ({ tokenStore: {
  read: (...args: any[]) => state.tokens.read(...args), access: (...args: any[]) => state.tokens.access(...args),
  refresh: (...args: any[]) => state.tokens.refresh(...args), replace: (...args: any[]) => state.tokens.replace(...args),
  save: (...args: any[]) => state.tokens.save(...args), clear: (...args: any[]) => state.tokens.clear(...args),
  takeAndClear: (...args: any[]) => state.tokens.takeAndClear(...args),
} }));
vi.mock('../../../app/src/lib/packages/nativeDrafts', () => ({}));
// The shared registry is parent-owned and concurrently integrated; not part of this module fixture.
vi.mock('../routers', async () => { const { router } = await import('../_core/trpc'); return { appRouter: router({}) }; });
// Only inject the DB boundary; all SQL/transactions/locks execute on isolated PG17.
vi.mock('./mallCore', async importOriginal => ({ ...await importOriginal<any>(), database: async () => state.db }));
vi.mock('../db', async importOriginal => ({ ...await importOriginal<any>(), getDb: async () => state.db,
  getSettingByKey: async (key: string) => (await state.db.select().from(systemSettings).where(eq(systemSettings.key, key)))[0],
  getUserByOpenId: async (openId: string) => openId === 'protection-synthetic-member' ? { id: 1, openId, role: 'user', isActive: true } : null,
  listServiceItems: async () => state.db.select().from(shipmentServiceItems).where(eq(shipmentServiceItems.isActive, true)),
}));
import { transportProtectionServiceRouter } from '../routers/transportProtectionService';
import { router, protectedProcedure } from '../_core/trpc';
import { memberShipmentServiceItems, resolveShipmentAdditionalServices, assertLockedProtectionSelection } from './transportProtectionService';
import { DEFAULT_PROTECTION_TERMS } from '../../client/src/lib/transportProtectionTerms';
import { TRANSPORT_PROTECTION_SETTING } from '../../shared/transportProtectionService';
import { buildProtectionAdminSave, protectionSettingsDraft } from '../../client/src/lib/transportProtectionSettingsDomain';
const connectionString = 'postgresql://ubuntu@127.0.0.1:55423/protection_qa';
const pool = new Pool({ connectionString, max: 5 });
const db = drizzle(pool);
const ctx = (id = 90, role = 'admin') => ({ user: { id, role, email: null }, req: { headers: {} }, res: {} } as any);
const caller = () => transportProtectionServiceRouter.createCaller(ctx());
const body = { expectedConfig: null, name: '合成運輸保障', rateBps: 500, termsVersion: '1', termsText: DEFAULT_PROTECTION_TERMS };
let config: any, server: any, baseUrl: string;
const apiRouter = router({ transportProtectionService: transportProtectionServiceRouter,
  shipments: router({ listServiceItems: protectedProcedure.query(() => memberShipmentServiceItems()) }) });
beforeAll(async () => {
  if (process.env.DATABASE_URL) throw new Error('DATABASE_URL_MUST_BE_EMPTY');
  expect((await pool.query('SHOW server_version')).rows[0].server_version).toMatch(/^17\./);
  await pool.query(`DROP TABLE IF EXISTS system_settings, shipment_service_items, users;
    CREATE TABLE users(id integer PRIMARY KEY, role text NOT NULL, email text, "isActive" boolean NOT NULL);
    INSERT INTO users VALUES(90,'admin',null,true),(91,'user',null,true),(92,'admin',null,false);
    CREATE TABLE system_settings(id serial PRIMARY KEY,"settingKey" varchar(128) UNIQUE NOT NULL,value json,category varchar(64),"settingGroup" varchar(64),"settingType" varchar(32),description text,"updatedAt" timestamp NOT NULL DEFAULT now());
    CREATE TABLE shipment_service_items(id serial PRIMARY KEY,name varchar(128) NOT NULL,description text,remark text,price real NOT NULL DEFAULT 0,unit varchar(16) NOT NULL DEFAULT 'PIECE',"isActive" boolean NOT NULL DEFAULT true,"createdAt" timestamp NOT NULL DEFAULT now(),"updatedAt" timestamp NOT NULL DEFAULT now());`);
  state.db = db;
  const { ENV } = await import('../_core/env'); ENV.cookieSecret = 'protection-test-only-not-a-provider-or-formal-secret';
  const app = express();
  const { appApiRouter } = await import('../appApiRoute');
  app.use(express.json()); app.use(appApiRouter);
  app.use('/api/trpc', createExpressMiddleware({ router: apiRouter, createContext: () => ctx() }));
  server = await new Promise<any>(resolve => { const listener = app.listen(0, '127.0.0.1', () => resolve(listener)); });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});
afterAll(async () => { if (server) await new Promise<void>(resolve => server.close(() => resolve())); await pool.end(); });
describe('protection PG17 real admin caller + HTTP, never production', () => {
  it('reads empty, saves default 5% and 3/2/1 through real HTTP client, then reads back inactive', async () => {
    expect(await caller().adminGet()).toEqual({ config: null, serviceItem: null, invalid: false });
    const client = createTRPCProxyClient<typeof apiRouter>({ links: [httpLink({ url: `${baseUrl}/api/trpc`, transformer: superjson })] });
    const saved = await client.transportProtectionService.adminSave.mutate(body); config = saved.config;
    expect(saved.createdInactive).toBe(true);
    expect(await client.transportProtectionService.adminGet.query()).toMatchObject({ config, serviceItem: { price: 0, isActive: false }, invalid: false });
    expect(await memberShipmentServiceItems()).toEqual([]);
  });
  it('rejects stale CAS and same-version rate or multiplier/terms changes without a write', async () => {
    await expect(caller().adminSave(body)).rejects.toMatchObject({ code: 'CONFLICT' });
    await expect(caller().adminSave({ ...body, expectedConfig: config, rateBps: 600 })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(caller().adminSave({ ...body, expectedConfig: config, termsText: DEFAULT_PROTECTION_TERMS.replace('運費3倍', '運費4倍') })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect((await caller().adminGet()).config).toEqual(config);
  });
  it('enables, reads through real App transport tRPC call, disables; feature gate is independent', async () => {
    const { createTransport } = await import('../../../app/src/api/transport');
    const { createSessionManager } = await import('../../../app/src/auth/session');
    const { createTokenVault } = await import('../../../app/src/auth/tokenVault');
    const owner = createSessionManager(); owner.observeAccount(1, owner.current());
    const values = new Map<string, string>();
    const tokens = createTokenVault({ getItemAsync: async key => values.get(key) ?? null, setItemAsync: async (key, value) => { values.set(key, value); }, deleteItemAsync: async key => { values.delete(key); } }, owner);
    await tokens.save('synthetic-access', 'synthetic-refresh');
    const transport = createTransport({ baseUrl, tokens, session: owner });
    await caller().adminSetActive({ expectedConfig: config, expectedIsActive: false, isActive: true });
    expect(await transport.queryTrpc('shipments.listServiceItems', undefined, { auth: true, retryRead: false })).toEqual([]);
    await db.insert(systemSettings).values({ key: 'feature_config', value: { transportProtectionServiceEnabled: true } });
    const rows = await transport.queryTrpc<any[]>('shipments.listServiceItems', undefined, { auth: true, retryRead: false });
    expect(rows).toEqual([expect.objectContaining({ price: null, pricingBasis: 'BASIC_FREIGHT_PERCENTAGE', protection: config })]);
    await caller().adminSetActive({ expectedConfig: config, expectedIsActive: true, isActive: false });
    expect(await transport.queryTrpc('shipments.listServiceItems', undefined, { auth: true, retryRead: false })).toEqual([]);
    expect((await caller().adminGet()).serviceItem?.isActive).toBe(false);
    await expect(caller().adminSetActive({ expectedConfig: config, expectedIsActive: true, isActive: false })).rejects.toMatchObject({ code: 'CONFLICT' });
  });
  it('original appData.serviceItems reads real REST handler, serializer, JWT guard and service resolver on PG17', async () => {
    const { session } = await import('../../../app/src/auth/session');
    const { createTokenVault } = await import('../../../app/src/auth/tokenVault');
    const { createAppAccessToken } = await import('../_core/appJwt');
    const values = new Map<string, string>();
    state.tokens = createTokenVault({ getItemAsync: async key => values.get(key) ?? null, setItemAsync: async (key, value) => { values.set(key, value); }, deleteItemAsync: async key => { values.delete(key); } }, session);
    session.observeAccount(1, session.current());
    await state.tokens.save(await createAppAccessToken({ userId: 1, openId: 'protection-synthetic-member', sessionId: 'isolated-test', scope: ['app'] }), 'synthetic-refresh');
    process.env.EXPO_PUBLIC_API_BASE_URL = baseUrl;
    const { appData } = await import('../../../app/src/api/client');
    await caller().adminSetActive({ expectedConfig: config, expectedIsActive: false, isActive: true });
    expect(await appData.serviceItems()).toEqual([expect.objectContaining({ id: String(config.serviceItemId), price: null, pricingBasis: 'BASIC_FREIGHT_PERCENTAGE', protection: config, remark: DEFAULT_PROTECTION_TERMS })]);
    await caller().adminSetActive({ expectedConfig: config, expectedIsActive: true, isActive: false });
    expect(await appData.serviceItems()).toEqual([]);
    expect((await fetch(`${baseUrl}/api/v1/service-items`)).status).toBe(401);
  });
  it('one of two concurrent expectedConfig saves wins; keeps old frozen snapshot, changes multiplier only by new version', async () => {
    const draft = protectionSettingsDraft(config, body.name); draft.general = '4'; draft.termsVersion = '2';
    const input = buildProtectionAdminSave(draft, config);
    const before = structuredClone(config);
    const results = await Promise.allSettled([caller().adminSave(input), caller().adminSave({ ...input, name: '另一管理員' })]);
    expect(results.filter(row => row.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter(row => row.status === 'rejected')).toHaveLength(1);
    config = (await caller().adminGet()).config;
    expect(config.termsVersion).toBe('2'); expect(config.termsText).toContain('運費4倍'); expect(before.termsText).toContain('運費3倍');
    expect((await pool.query('SELECT count(*)::int n FROM shipment_service_items')).rows[0].n).toBe(1);
  });
  it('locked old selection rejects after changed terms before any monetary write', async () => {
    await caller().adminSetActive({ expectedConfig: config, expectedIsActive: false, isActive: true });
    const item = (await caller().adminGet()).serviceItem!;
    const selected = resolveShipmentAdditionalServices([String(config.serviceItemId)], [item], { config, reservedId: config.serviceItemId, enabled: true });
    await db.transaction(tx => assertLockedProtectionSelection(tx as any, selected));
    const saved = await caller().adminSave({ ...body, expectedConfig: config, termsVersion: '3', termsText: config.termsText + '。合成新條款。' });
    config = saved.config;
    await expect(db.transaction(tx => assertLockedProtectionSelection(tx as any, selected))).rejects.toMatchObject({ code: 'CONFLICT' });
    await caller().adminSetActive({ expectedConfig: config, expectedIsActive: true, isActive: false });
  });
  it('late PG settings failure rolls back service metadata in the same transaction', async () => {
    const before = await caller().adminGet();
    await pool.query(`CREATE FUNCTION protection_qa_reject() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'PROTECTION_QA_LATE_FAILURE'; END $$;
      CREATE TRIGGER protection_qa_late BEFORE UPDATE ON system_settings FOR EACH ROW EXECUTE FUNCTION protection_qa_reject();`);
    try {
      await expect(caller().adminSave({ ...body, expectedConfig: config, name: '不得殘留', termsVersion: '4' })).rejects.toThrow();
      expect(await caller().adminGet()).toEqual(before);
    } finally { await pool.query('DROP TRIGGER protection_qa_late ON system_settings; DROP FUNCTION protection_qa_reject()'); }
  });
  it('cached role=admin cannot bypass persistent demotion or disabled user; owner/admin checks stay server side', async () => {
    for (const id of [91,92]) {
      const stale = transportProtectionServiceRouter.createCaller(ctx(id));
      await expect(stale.adminGet()).rejects.toMatchObject({ code: 'FORBIDDEN' });
      await expect(stale.adminSave({ ...body, expectedConfig: config, termsVersion: '3' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
      await expect(stale.adminSetActive({ expectedConfig: config, expectedIsActive: false, isActive: true })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    }
  });
  it('missing bound service is invalid, never a success-shaped editable config', async () => {
    await pool.query('DELETE FROM shipment_service_items');
    expect(await caller().adminGet()).toMatchObject({ invalid: true, serviceItem: null });
    await expect(caller().adminSave({ ...body, expectedConfig: config })).rejects.toMatchObject({ code: 'CONFLICT' });
  });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { PgDialect } from 'drizzle-orm/pg-core';
import { DEFAULT_NEW_CLIENT_FEATURES, agentMasterEntryPatch } from '../shared/newClientFeatures';
import { buildAdminStarBossFeatureSave, mergeAdminStarBossFeatureSave, readAdminStarBossFeatureConfig, withoutNewClientFeatureEntries } from '../shared/adminStarBossFeatures';
import { createAdminStarBossFeatureSaveController } from '../client/src/lib/adminStarBossFeatureSave';
import { resetWebSession } from '../client/src/lib/v402W0/session';
const io = vi.hoisted(() => ({ db: null as any, permissions: [] as string[] }));
vi.mock('./db', () => ({ getDb: async () => io.db, getUserPermissions: async () => io.permissions }));
import { mergeClientFeatureConfig } from './services/clientFeatureFlags';
import { router } from './_core/trpc';
import { adminStarBossFeatureProcedures } from './routers/admin/starBossFeatures';
const settings = readFileSync(new URL('../client/src/pages/admin/AdminSettings.tsx', import.meta.url), 'utf8');
const config = () => ({ ...DEFAULT_NEW_CLIENT_FEATURES, walletEnabled: false, transferEnabled: true, onlinePaymentsEnabled: false, agentRewardFinancialStageApproved: true, agentRewardsSchemaVersion: 1, ecpayFeeRate: 0.03, other: { preserved: 42 } });
const input = (current = config(), enabled = true) => buildAdminStarBossFeatureSave(current, { ...current, ...agentMasterEntryPatch(enabled) }, enabled);
const api = router({ admin: router({ settings: router(adminStarBossFeatureProcedures) }) });
const ctx = (role = 'admin') => ({ user: { id: 11, role, email: null }, req: { headers: {} }, res: {} }) as any;
function fake(initial?: unknown) {
  let stored = structuredClone(arguments.length ? initial : config()), committed = false, audits = 0;
  let failWrite = false, failAudit = false, badReturn = false;
  const statements: { sql: string; params: unknown[] }[] = [];
  const dialect = new PgDialect();
  const execute = async (statement: any) => {
    const q = dialect.sqlToQuery(statement); statements.push(q);
    if (q.sql.startsWith('SELECT')) return { rows: stored === undefined ? [] : [{ value: structuredClone(stored) }] };
    throw Error('OUTSIDE_TRANSACTION_WRITE_FORBIDDEN');
  };
  const db = { execute, async transaction(work: (tx: any) => Promise<unknown>) {
    let candidate = stored;
    const tx = { async execute(statement: any) {
      const q = dialect.sqlToQuery(statement); statements.push(q);
      if (q.sql.startsWith('SELECT')) return { rows: stored === undefined ? [] : [{ value: structuredClone(stored) }] };
      if (q.sql.startsWith('UPDATE')) { if (failWrite) throw Error('UNKNOWN_WRITE'); candidate = JSON.parse(q.params[0] as string); return { rows: badReturn ? [] : [{ value: candidate }] }; }
      throw Error('UNEXPECTED_SQL');
    }, insert() { return { async values() { if (failAudit) throw Error('AUDIT_FAILURE'); audits++; } }; } };
    const result = await work(tx); stored = candidate; committed = true; return result;
  } };
  return { db, statements, get stored() { return stored; }, get committed() { return committed; }, get audits() { return audits; }, failWrite() { failWrite = true; }, failAudit() { failAudit = true; }, badReturn() { badReturn = true; } };
}
beforeEach(async () => { io.db = null; io.permissions = []; await resetWebSession(11); });
describe('approved option A actual admin save wiring', () => {
  it('actual new feature save uses dedicated strict admin mutation, not generic side effects', () => {
    expect(settings).toContain('utils.client.admin.settings.saveStarBossFeatures.mutate(input)');
    expect(settings).toContain('onClick={saveNewFeatureSettings}');
    expect(settings).toContain('featureAdmin && featureRead.isCurrent() && featureRead.hasConfirmedData');
    expect(settings).toContain("user?.role === 'admin'");
    expect(settings).toContain("featureSaveController.state === 'unknown'");
    expect(settings).toContain('withoutNewClientFeatureEntries(value)');
    for (const path of ['./routers/admin/index.ts', './routers/admin/content.ts']) expect(readFileSync(new URL(path, import.meta.url), 'utf8')).toContain('...adminStarBossFeatureProcedures');
  });
});
describe('strict dedicated merge without activation side effects in generic/prep path', () => {
  it('false→true merges points with entries while preserving wallet false and every other key', () => {
    const old = config(); expect(mergeAdminStarBossFeatureSave(old, input(old))).toEqual({ ...old, ...agentMasterEntryPatch(true), pointsEnabled: true });
    expect(old).not.toHaveProperty('pointsEnabled');
  });
  it.each([undefined, false, true])('false→false preserves points %j including absence', points => {
    const old = { ...config(), ...(points === undefined ? {} : { pointsEnabled: points }) };
    expect(mergeAdminStarBossFeatureSave(old, input(old, false))).toEqual(old);
  });
  it.each([undefined, false, true])('true→false only closes three entries and preserves points %j', points => {
    const old = { ...config(), ...agentMasterEntryPatch(true), ...(points === undefined ? {} : { pointsEnabled: points }) };
    expect(mergeAdminStarBossFeatureSave(old, input(old, false))).toEqual({ ...old, ...agentMasterEntryPatch(false) });
  });
  it('true→true child changes do not silently repair/open points', () => {
    const old = { ...config(), ...agentMasterEntryPatch(true), pointsEnabled: false };
    const save = buildAdminStarBossFeatureSave(old, { ...old, agentLeaderboardEnabled: false }, null);
    expect(mergeAdminStarBossFeatureSave(old, save)).toEqual({ ...old, agentLeaderboardEnabled: false });
  });
  it.each([undefined, null, [], 'bad-json', {}, { agentSubscriptionEnabled: 'true' }])('unknown/invalid current %j cannot establish activation baseline', current => {
    expect(() => readAdminStarBossFeatureConfig(current)).toThrow();
    expect(() => mergeAdminStarBossFeatureSave(current, input())).toThrow();
  });
  it('requires explicit action and rejects stringtrue, extra keys, mismatched state or intent', () => {
    const old = config(); const on = { ...old, ...agentMasterEntryPatch(true) };
    expect(() => buildAdminStarBossFeatureSave(old, on, null)).toThrow();
    expect(() => buildAdminStarBossFeatureSave(old, { ...on, agentSubscriptionEnabled: 'true' }, true)).toThrow();
    expect(() => mergeAdminStarBossFeatureSave(old, { ...input(), expectedMaster: true })).toThrow();
    expect(() => mergeAdminStarBossFeatureSave(old, { ...input(), enablePointsWithMaster: false })).toThrow();
    expect(() => mergeAdminStarBossFeatureSave(old, { ...input(), entries: { ...input().entries, walletEnabled: true } as any })).toThrow();
  });
  it('generic patch/helper/prep never infer points from master and other UI save cannot carry stale master/points', () => {
    const old = config(); const on = mergeClientFeatureConfig(old, agentMasterEntryPatch(true));
    expect(on).toEqual({ ...old, ...agentMasterEntryPatch(true) }); expect(on).not.toHaveProperty('pointsEnabled');
    expect(() => mergeClientFeatureConfig(old, { agentSubscriptionEnabled: 'true' })).toThrow();
    expect(mergeClientFeatureConfig(old, { agentSubscriptionEnabled: false, agentRewardsEnabled: true })).not.toHaveProperty('pointsEnabled');
    expect(withoutNewClientFeatureEntries({ ...on, pointsEnabled: false })).toEqual({ walletEnabled: false, transferEnabled: true, onlinePaymentsEnabled: false, agentRewardFinancialStageApproved: true, agentRewardsSchemaVersion: 1, ecpayFeeRate: 0.03, other: { preserved: 42 } });
  });
});
describe('real strict admin caller and locked atomic setting save with fixture SQL', () => {
  it('writes one locked merged row plus audit in one committed transaction; unrelated latest keys preserved', async () => {
    const f = fake({ ...config(), latestUnrelated: 'concurrent-prior-write' }); io.db = f.db;
    const result = await api.createCaller(ctx()).admin.settings.saveStarBossFeatures(input());
    expect(result).toEqual({ success: true, value: { ...config(), latestUnrelated: 'concurrent-prior-write', ...agentMasterEntryPatch(true), pointsEnabled: true } });
    expect(f.stored).toEqual(result.value); expect(f.committed).toBe(true); expect(f.audits).toBe(1);
    expect(f.statements[0].sql).toContain('FOR UPDATE'); expect(f.statements[0].sql).toContain('public.system_settings');
    expect(f.statements.filter(q => q.sql.startsWith('UPDATE'))).toHaveLength(1);
    expect(f.statements.every(q => !q.sql.includes('concurrent-prior-write'))).toBe(true);
  });
  it.each([false, true])('real caller master %j→false preserves points true, wallet false and other keys', async master => {
    const old = { ...config(), ...agentMasterEntryPatch(master), pointsEnabled: true };
    const f = fake(old); io.db = f.db;
    const result = await api.createCaller(ctx()).admin.settings.saveStarBossFeatures(input(old, false));
    expect(result).toEqual({ success: true, value: { ...old, ...agentMasterEntryPatch(false) } });
    expect(f.committed).toBe(true); expect(f.stored).toEqual(result.value);
  });
  it('dedicated read returns current truth and refuses missing/invalid baseline', async () => {
    const f = fake(); io.db = f.db;
    expect(await api.createCaller(ctx()).admin.settings.starBossFeatures()).toEqual(config());
    for (const value of [undefined, null, { agentSubscriptionEnabled: 'true' }]) {
      io.db = fake(value).db;
      await expect(api.createCaller(ctx()).admin.settings.starBossFeatures()).rejects.toMatchObject({ code: 'PRECONDITION_FAILED' });
    }
    io.db = null; await expect(api.createCaller(ctx()).admin.settings.starBossFeatures()).rejects.toMatchObject({ code: 'SERVICE_UNAVAILABLE' });
  });
  it.each(['user', 'agent'])('non-admin role %s even with settings permission cannot read or save', async role => {
    const f = fake(); io.db = f.db; io.permissions = ['settings', 'super_admin']; const caller = api.createCaller(ctx(role)).admin.settings;
    await expect(caller.saveStarBossFeatures(input())).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(caller.starBossFeatures()).rejects.toMatchObject({ code: 'FORBIDDEN' }); expect(f.statements).toHaveLength(0);
  });
  it('strict caller rejects literal-string and unknown request fields before transaction', async () => {
    const f = fake(); io.db = f.db; const caller = api.createCaller(ctx()).admin.settings;
    for (const bad of [{ ...input(), expectedMaster: 'false' }, { ...input(), unknown: true }, { ...input(), entries: { ...input().entries, agentSubscriptionEnabled: 'true' } }, { ...input(), entries: { ...input().entries, pointsEnabled: true } }]) await expect(caller.saveStarBossFeatures(bad as any)).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(f.statements).toHaveLength(0);
  });
  it('changed master and invalid current reject without writing', async () => {
    for (const current of [{ ...config(), agentSubscriptionEnabled: true }, { agentSubscriptionEnabled: 'true' }, null, undefined]) {
      const f = fake(current); io.db = f.db;
      await expect(api.createCaller(ctx()).admin.settings.saveStarBossFeatures(input())).rejects.toBeDefined();
      expect(f.committed).toBe(false); expect(f.statements.filter(q => q.sql.startsWith('UPDATE'))).toHaveLength(0);
    }
  });
  it.each(['failWrite', 'failAudit', 'badReturn'] as const)('%s fails without confirmed commit or partial points', async failure => {
    const f = fake(); f[failure](); io.db = f.db;
    await expect(api.createCaller(ctx()).admin.settings.saveStarBossFeatures(input())).rejects.toBeDefined();
    expect(f.stored).toEqual(config()); expect(f.committed).toBe(false);
  });
  it('missing DB never returns synthetic success', async () => {
    await expect(api.createCaller(ctx()).admin.settings.saveStarBossFeatures(input())).rejects.toMatchObject({ code: 'SERVICE_UNAVAILABLE' });
  });
});
describe('actual controller noRetry, readiness, scope and double-save guards', () => {
  it('unloaded/error readiness and invalid current do not write', async () => {
    const c = createAdminStarBossFeatureSaveController(), write = vi.fn();
    expect(await c.save(false, config(), input().entries, true, write)).toBe('ignored');
    expect(await c.save(true, undefined, input().entries, true, write)).toBe('invalid'); expect(write).not.toHaveBeenCalled();
  });
  it('one pending save excludes repeated saves and checks confirmed literal success', async () => {
    const c = createAdminStarBossFeatureSaveController(); let resolve!: (v: unknown) => void;
    const write = vi.fn(() => new Promise(r => { resolve = r; }));
    const pending = c.save(true, config(), input().entries, true, write);
    expect(c.state).toBe('saving'); expect(await c.save(true, config(), input().entries, true, write)).toBe('ignored');
    resolve({ success: true }); expect(await pending).toBe('saved'); expect(write).toHaveBeenCalledTimes(1); expect(write.mock.calls[0][0]).toEqual(input());
  });
  it.each([undefined, { success: 'true' }, 'throws'])('unknown result %j locks noRetry until valid explicit read, failed/invalid reads do not unlock', async result => {
    const c = createAdminStarBossFeatureSaveController(); const write = vi.fn(async () => { if (result === 'throws') throw Error('NETWORK_UNKNOWN'); return result; });
    expect(await c.save(true, config(), input().entries, true, write)).toBe('unknown');
    expect(await c.save(true, config(), input().entries, true, write)).toBe('ignored'); expect(write).toHaveBeenCalledTimes(1);
    expect(await c.confirm(async () => { throw Error('READ_FAIL'); })).toBe(false); expect(c.state).toBe('unknown');
    expect(await c.confirm(async () => ({ agentSubscriptionEnabled: 'true' }))).toBe(false); expect(c.state).toBe('unknown');
    expect(await c.confirm(async () => config())).toBe(true); expect(c.state).toBe('idle');
  });
  it('late previous-account save/read and invalidated role scope cannot publish success', async () => {
    const c = createAdminStarBossFeatureSaveController(); let resolve!: (v: unknown) => void;
    const pending = c.save(true, config(), input().entries, true, () => new Promise(r => { resolve = r; }));
    await resetWebSession(22); resolve({ success: true }); expect(await pending).toBe('ignored'); expect(c.isCurrent()).toBe(false);
    const d = createAdminStarBossFeatureSaveController(); let resolveRead!: (v: unknown) => void;
    const reading = d.confirm(() => new Promise(r => { resolveRead = r; })); d.invalidate(); resolveRead(config()); expect(await reading).toBe(false);
    expect(await d.save(true, config(), input().entries, true, vi.fn())).toBe('ignored');
  });
});

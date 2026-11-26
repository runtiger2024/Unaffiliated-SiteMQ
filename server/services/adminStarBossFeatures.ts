import { sql } from 'drizzle-orm';
import { TRPCError } from '@trpc/server';
import { getDb } from '../db';
import { mergeAdminStarBossFeatureSave, readAdminStarBossFeatureConfig, type AdminStarBossFeatureSave } from '../../shared/adminStarBossFeatures';
import { activityLogs } from '../../drizzle/schema';

type DatabaseFactory = typeof getDb;
export async function readStarBossFeatures(getDatabase: DatabaseFactory = getDb) {
  const db = await getDatabase();
  if (!db) throw new TRPCError({ code: 'SERVICE_UNAVAILABLE', message: '目前功能設定未確認' });
  const result = await db.execute(sql`SELECT value FROM public.system_settings WHERE "settingKey" = ${'feature_config'}`);
  if (result.rows.length !== 1) throw new TRPCError({ code: 'PRECONDITION_FAILED', message: '目前功能設定未確認' });
  try { return readAdminStarBossFeatureConfig(result.rows[0].value); }
  catch { throw new TRPCError({ code: 'PRECONDITION_FAILED', message: '目前功能設定無效' }); }
}
export async function saveStarBossFeatures(actor: { id: number; email: string | null }, input: AdminStarBossFeatureSave, getDatabase: DatabaseFactory = getDb) {
  const db = await getDatabase();
  if (!db) throw new TRPCError({ code: 'SERVICE_UNAVAILABLE', message: '尚未確認保存結果，請讀取核對，勿重送' });
  return db.transaction(async tx => {
    const result = await tx.execute(sql`SELECT value FROM public.system_settings WHERE "settingKey" = ${'feature_config'} FOR UPDATE`);
    if (result.rows.length !== 1) throw new TRPCError({ code: 'PRECONDITION_FAILED', message: '目前功能設定未確認' });
    let next: Record<string, unknown>;
    try { next = mergeAdminStarBossFeatureSave(result.rows[0].value, input); }
    catch (error) { throw new TRPCError({ code: 'CONFLICT', message: error instanceof Error ? error.message : '目前功能設定已變更' }); }
    const saved = await tx.execute(sql`UPDATE public.system_settings SET value = ${JSON.stringify(next)}::json, "updatedAt" = now() WHERE "settingKey" = ${'feature_config'} RETURNING value`);
    if (saved.rows.length !== 1 || JSON.stringify(saved.rows[0].value) !== JSON.stringify(next)) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: '尚未確認保存結果，請讀取核對，勿重送' });
    await tx.insert(activityLogs).values({ action: 'UPDATE_SETTING', targetId: 'feature_config', details: JSON.stringify({ entries: input.entries, enablePointsWithMaster: input.enablePointsWithMaster }), userId: actor.id, userEmail: actor.email ?? '' });
    return { success: true as const, value: next };
  });
}

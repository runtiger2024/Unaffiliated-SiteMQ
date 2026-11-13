import { createHash } from "node:crypto";
import { inArray, sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { systemSettings, activityLogs } from "../../drizzle/schema";
import { getDb, withTransaction } from "../db";
import { DEFAULT_REMOTE_ZIPCODES } from "../../shared/remoteAreaData";
import {
  normalizeRemoteDeliveryConfig,
  toLegacyRemoteAreas,
  validateRemoteDeliveryConfig,
  type RemoteDeliveryConfig,
  type RemoteDeliveryZone,
} from "../../shared/remoteDeliveryConfig";

export const REMOTE_SETTING_KEYS = ["remote_area_zipcodes", "remote_areas"] as const;
export const remoteDeliveryUpdateSchema = z.object({
  zones: z.array(z.object({
    id: z.string().trim().min(1).max(128),
    label: z.string().trim().min(1).max(2000),
    level: z.enum(["normal", "remote_1", "remote_2", "island"]),
    fee: z.number().finite().min(0),
    zipCodes: z.array(z.string().regex(/^\d{3}$/)).max(800),
    areas: z.array(z.string().trim().min(1).max(2000)).max(800),
  })).max(200),
  expectedRevision: z.string().regex(/^[a-f0-9]{64}$/).optional(),
});

type SettingRow = { key: string; value: unknown };
function stableValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => [key, stableValue(item)]));
  }
  return value ?? null;
}
export function remoteSettingsRevision(rows: SettingRow[]): string {
  const values = REMOTE_SETTING_KEYS.map(key => [key, stableValue(rows.find(row => row.key === key)?.value)]);
  return createHash("sha256").update(JSON.stringify(values)).digest("hex");
}

async function readRows(db: any): Promise<SettingRow[]> {
  return db.select({ key: systemSettings.key, value: systemSettings.value })
    .from(systemSettings).where(inArray(systemSettings.key, [...REMOTE_SETTING_KEYS]));
}

export function remoteConfigFromRows(rows: SettingRow[], defaultLegacy?: Record<string, string[]>): RemoteDeliveryConfig {
  const zipcodeRow = rows.find(row => row.key === "remote_area_zipcodes");
  const legacyRow = rows.find(row => row.key === "remote_areas");
  if (!zipcodeRow && !legacyRow) {
    const fallback = { zones: Object.entries(DEFAULT_REMOTE_ZIPCODES).map(([id, zone]) => ({ id, ...zone })) };
    return normalizeRemoteDeliveryConfig(fallback, defaultLegacy ?? null);
  }
  // A partially configured or malformed production setting must not be replaced by defaults.
  return normalizeRemoteDeliveryConfig(zipcodeRow?.value ?? null, legacyRow?.value ?? null);
}

export async function loadRemoteDeliverySettings(defaultLegacy?: Record<string, string[]>): Promise<RemoteDeliveryConfig & { revision: string }> {
  const db = await getDb();
  // One SELECT observes both setting keys in the same PostgreSQL statement snapshot.
  const rows = db ? await readRows(db) : [];
  return { ...remoteConfigFromRows(rows, defaultLegacy), revision: remoteSettingsRevision(rows) };
}

export async function saveRemoteDeliverySettings(input: { zones: RemoteDeliveryZone[]; expectedRevision?: string }, actor: { id: number; email?: string | null }) {
  let config: RemoteDeliveryConfig;
  try {
    config = validateRemoteDeliveryConfig({ zones: input.zones });
  } catch (cause) {
    throw new TRPCError({ code: "BAD_REQUEST", message: cause instanceof Error ? cause.message : "偏遠地區設定格式不正確" });
  }
  const legacy = toLegacyRemoteAreas(config);
  const values: SettingRow[] = [
    { key: "remote_area_zipcodes", value: { version: 2, zones: config.zones } },
    { key: "remote_areas", value: legacy },
  ];
  const revision = remoteSettingsRevision(values);
  await withTransaction(async (tx) => {
    // Serialize even an initial save where neither row exists yet; lock is transaction-scoped.
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('runpiggy.remote-delivery-settings.v389'))`);
    const current = await readRows(tx);
    if (input.expectedRevision && input.expectedRevision !== remoteSettingsRevision(current)) {
      throw new TRPCError({ code: "CONFLICT", message: "偏遠地區設定已由其他管理員更新，請重新載入後再修改。" });
    }
    for (const row of values) {
      await tx.insert(systemSettings).values({ ...row, category: "shipping", updatedAt: new Date() })
        .onConflictDoUpdate({ target: systemSettings.key, set: { value: row.value, category: "shipping", updatedAt: new Date() } });
    }
    await tx.insert(activityLogs).values({
      action: "UPDATE_REMOTE_DELIVERY_SETTINGS",
      targetId: "remote_delivery",
      details: JSON.stringify({ revision, previousRevision: remoteSettingsRevision(current), zones: config.zones, warnings: config.warnings }),
      userId: actor.id,
      userEmail: actor.email ?? "",
    });
  });
  return { success: true as const, config, revision };
}

export function assertUnifiedRemoteSettingsWrite(key: string): void {
  if ((REMOTE_SETTING_KEYS as readonly string[]).includes(key)) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "偏遠地區設定請使用費率管理中的統一儲存功能，避免地名與郵遞區號不同步。" });
  }
}

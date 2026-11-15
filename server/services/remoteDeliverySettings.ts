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
export const remoteAddressRuleSchema = z.object({
  id: z.string().trim().min(1).max(128),
  label: z.string().trim().min(1).max(2000),
  scopeType: z.enum(["district", "village", "road", "landmark"]),
  county: z.string().trim().min(1).max(128),
  district: z.string().trim().min(1).max(128),
  zipCodes: z.array(z.string().regex(/^\d{3}$/)).min(1).max(20),
  matchTerms: z.array(z.string().trim().min(1).max(200)).max(50),
  requiresConfirmation: z.boolean().optional(),
  note: z.string().trim().max(2000).optional(),
}).strict();
export const remoteDeliveryUpdateSchema = z.object({
  zones: z.array(z.object({
    id: z.string().trim().min(1).max(128),
    label: z.string().trim().min(1).max(2000),
    level: z.enum(["normal", "remote_1", "remote_2", "island"]),
    fee: z.number().finite().min(0),
    zipCodes: z.array(z.string().regex(/^\d{3}$/)).max(800),
    areas: z.array(z.string().trim().min(1).max(2000)).max(800),
    addressRules: z.array(remoteAddressRuleSchema).max(800).optional(),
  })).max(200),
  expectedRevision: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  acknowledgeAddressRules: z.boolean().optional(),
  coveragePolicy: z.enum(["legacy", "confirmed_only"]).optional(),
});

type SettingRow = { key: string; value: unknown };
type UpdateInput = {
  zones: RemoteDeliveryZone[];
  expectedRevision?: string;
  acknowledgeAddressRules?: boolean;
  coveragePolicy?: "legacy" | "confirmed_only";
};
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
  return normalizeRemoteDeliveryConfig(zipcodeRow?.value ?? null, legacyRow?.value ?? null);
}
export async function loadRemoteDeliverySettings(defaultLegacy?: Record<string, string[]>): Promise<RemoteDeliveryConfig & { revision: string; addressRuleSupport: 1 }> {
  const db = await getDb();
  const rows = db ? await readRows(db) : [];
  return { ...remoteConfigFromRows(rows, defaultLegacy), revision: remoteSettingsRevision(rows), addressRuleSupport: 1 };
}
function validateInput(input: { zones: RemoteDeliveryZone[]; coveragePolicy?: "legacy" | "confirmed_only" }): RemoteDeliveryConfig {
  try { return validateRemoteDeliveryConfig(input); }
  catch (cause) { throw new TRPCError({ code: "BAD_REQUEST", message: cause instanceof Error ? cause.message : "偏遠地區設定格式不正確" }); }
}
export async function saveRemoteDeliverySettings(input: UpdateInput, actor: { id: number; email?: string | null }) {
  // Validate before attempting persistence; effective inherited policy is revalidated under lock.
  validateInput(input);
  return withTransaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('runpiggy.remote-delivery-settings.v389'))`);
    const current = await readRows(tx);
    const previousRevision = remoteSettingsRevision(current);
    const previous = remoteConfigFromRows(current);
    const protectedContract = previous.zones.some(zone => zone.addressRules?.length) ||
      input.zones.some(zone => zone.addressRules?.length) ||
      previous.coveragePolicy === "confirmed_only" || input.coveragePolicy !== undefined;
    if (protectedContract && !input.expectedRevision) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "此設定包含詳細地址規則或涵蓋政策，必須以最新版後台及目前設定版本儲存，請重新載入。" });
    }
    if (input.expectedRevision && input.expectedRevision !== previousRevision) {
      throw new TRPCError({ code: "CONFLICT", message: "偏遠地區設定已由其他管理員更新，請重新載入後再修改。" });
    }
    const coveragePolicy = input.coveragePolicy ?? previous.coveragePolicy;
    const config = validateInput({ zones: input.zones, ...(coveragePolicy === undefined ? {} : { coveragePolicy }) });
    if (!input.acknowledgeAddressRules) {
      for (const zone of previous.zones) {
        if (!zone.addressRules?.length) continue;
        const submitted = config.zones.find(item => item.id === zone.id);
        if (JSON.stringify(submitted?.addressRules) !== JSON.stringify(zone.addressRules)) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "此設定含詳細地址規則；請使用最新版網頁費率管理確認規則後再儲存，避免舊介面刪除派送範圍。" });
        }
      }
    }
    const values: SettingRow[] = [
      { key: "remote_area_zipcodes", value: { version: 2, zones: config.zones, ...(config.coveragePolicy === undefined ? {} : { coveragePolicy: config.coveragePolicy }) } },
      { key: "remote_areas", value: toLegacyRemoteAreas(config) },
    ];
    const revision = remoteSettingsRevision(values);
    for (const row of values) {
      await tx.insert(systemSettings).values({ ...row, category: "shipping", updatedAt: new Date() })
        .onConflictDoUpdate({ target: systemSettings.key, set: { value: row.value, category: "shipping", updatedAt: new Date() } });
    }
    await tx.insert(activityLogs).values({
      action: "UPDATE_REMOTE_DELIVERY_SETTINGS",
      targetId: "remote_delivery",
      details: JSON.stringify({ revision, previousRevision, coveragePolicy: config.coveragePolicy, zones: config.zones, warnings: config.warnings }),
      userId: actor.id,
      userEmail: actor.email ?? "",
    });
    return { success: true as const, config, revision };
  });
}
export function assertUnifiedRemoteSettingsWrite(key: string): void {
  if ((REMOTE_SETTING_KEYS as readonly string[]).includes(key)) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "偏遠地區設定請使用費率管理中的統一儲存功能，避免地名與郵遞區號不同步。" });
  }
}

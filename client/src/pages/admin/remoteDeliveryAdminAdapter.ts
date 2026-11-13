import {
  validateRemoteDeliveryConfig,
  type RemoteDeliveryConfig,
  type RemoteDeliveryZone,
} from "@shared/remoteDeliveryConfig";

export interface RemoteAreaItem {
  id: string;
  name: string;
  fee: number;
  areas: string[];
  level: RemoteDeliveryZone["level"];
  zipCodes: string[];
}

export interface RemoteAreaEditorSnapshot {
  items: RemoteAreaItem[];
  warnings: RemoteDeliveryConfig["warnings"];
  revision?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(item => typeof item === "string");
}

/** Accept only the unified, successful response. Never reconstruct defaults or split labels. */
export function initializeRemoteAreaEditor(raw: unknown): RemoteAreaEditorSnapshot {
  if (!isRecord(raw) || raw.version !== 2 || !Array.isArray(raw.zones) || !Array.isArray(raw.warnings)) {
    throw new Error("偏遠地區設定格式不完整，請重新載入；不會使用預設值覆蓋設定。");
  }
  if (raw.revision !== undefined && typeof raw.revision !== "string") {
    throw new Error("設定版本格式錯誤，請重新載入。");
  }
  const items = raw.zones.map((zone): RemoteAreaItem => {
    if (!isRecord(zone) || typeof zone.id !== "string" || !zone.id.trim()
      || typeof zone.label !== "string" || !zone.label.trim()
      || typeof zone.fee !== "number" || !Number.isFinite(zone.fee) || zone.fee < 0
      || !["normal", "remote_1", "remote_2", "island"].includes(String(zone.level))
      || !isStringArray(zone.zipCodes) || !isStringArray(zone.areas)) {
      throw new Error("地區設定資料不完整，禁止保存，請確認後重新載入。");
    }
    return {
      id: zone.id, name: zone.label, fee: zone.fee,
      level: zone.level as RemoteDeliveryZone["level"],
      areas: [...zone.areas], zipCodes: [...zone.zipCodes],
    };
  });
  const warnings = raw.warnings.map(warning => {
    if (!isRecord(warning) || typeof warning.code !== "string" || typeof warning.message !== "string"
      || (warning.zoneId !== undefined && typeof warning.zoneId !== "string")) {
      throw new Error("設定警告資料不完整，請重新載入。");
    }
    return { code: warning.code, message: warning.message,
      ...(typeof warning.zoneId === "string" ? { zoneId: warning.zoneId } : {}) };
  });
  return { items, warnings, ...(typeof raw.revision === "string" ? { revision: raw.revision } : {}) };
}

/** Parse every token, including invalid tokens, so validation cannot silently discard typos. */
export function parseRemoteAreaZipCodes(text: string): string[] {
  return text.split(/[,，、\s]+/).map(token => token.trim()).filter(Boolean);
}

export function buildRemoteAreaUpdate(
  items: RemoteAreaItem[], revision: string | undefined, ready: boolean,
): { zones: RemoteDeliveryZone[]; expectedRevision?: string } {
  if (!ready) throw new Error("偏遠地區設定尚未成功載入，禁止保存。");
  const config = validateRemoteDeliveryConfig({ zones: items.map(item => ({
    id: item.id, label: item.name, fee: item.fee, level: item.level,
    zipCodes: [...item.zipCodes], areas: [...item.areas],
  })) });
  return { zones: config.zones, ...(revision !== undefined ? { expectedRevision: revision } : {}) };
}

export function inspectRemoteAreaDraft(items: RemoteAreaItem[]): {
  warnings: RemoteDeliveryConfig["warnings"]; error: string | null;
} {
  try {
    const payload = buildRemoteAreaUpdate(items, undefined, true);
    return { warnings: validateRemoteDeliveryConfig(payload).warnings, error: null };
  } catch (error) {
    return { warnings: [], error: error instanceof Error ? error.message : "地區設定驗證失敗" };
  }
}

/** All edits, saves, reloads and unmounts invalidate success, error and finally alike. */
export function createAdminSavedDetectionGuard() {
  let sequence = 0;
  return {
    invalidate() { sequence += 1; },
    begin() { sequence += 1; return sequence; },
    isCurrent(token: number) { return token === sequence; },
  };
}

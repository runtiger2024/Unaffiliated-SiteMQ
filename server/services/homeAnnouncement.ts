import { createHash } from "node:crypto";
import {
  EMPTY_ANNOUNCEMENT, HOME_ANNOUNCEMENT_TONES, normalizeAnnouncementImageUrl,
  validateHomeAnnouncementSetting, validateAnnouncementPolicy, announcementContentPolicy, isHomeAnnouncementActive,
  type HomeAnnouncementSetting, type HomeAnnouncementTone,
} from "../../shared/homeAnnouncement";
export { HOME_ANNOUNCEMENT_TONES, normalizeAnnouncementImageUrl, validateHomeAnnouncementSetting };
export type { HomeAnnouncementSetting, HomeAnnouncementTone };

export function normalizeStoredHomeAnnouncement(value: unknown): HomeAnnouncementSetting {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return { ...EMPTY_ANNOUNCEMENT };
  const raw = value as Record<string, unknown>;
  if (raw.schemaVersion !== undefined) {
    try {
      const result = validateHomeAnnouncementSetting(raw);
      // Preserve the V399 canonical order/hash. Dates and explicit default policy do not reset snooze.
      const { enabled: _enabled, importance: _importance, actionKind: _action, startsAt: _starts, endsAt: _ends, confirmationPolicy: _confirmation, ...canonical } = result;
      return { ...result, contentVersion: createHash("sha256").update(JSON.stringify({ ...canonical, ...announcementContentPolicy(result) }), "utf8").digest("hex") };
    } catch { return { ...EMPTY_ANNOUNCEMENT }; }
  }
  let policy;
  try { policy = validateAnnouncementPolicy(raw); } catch { return { ...EMPTY_ANNOUNCEMENT }; }
  return {
    enabled: raw.enabled === true,
    text: typeof raw.text === "string" ? raw.text.trim().slice(0, 2500) : "",
    color: HOME_ANNOUNCEMENT_TONES.includes(raw.color as HomeAnnouncementTone) ? raw.color as HomeAnnouncementTone : "info",
    imageUrl: normalizeAnnouncementImageUrl(raw.imageUrl),
    ...policy,
  };
}
/** Both public APIs use this allowlisted projection. Disabled/future/expired drafts never leave the server. */
export function toPublicHomeAnnouncement(value: unknown, now: Date | number = Date.now()): HomeAnnouncementSetting {
  const announcement = normalizeStoredHomeAnnouncement(value);
  if (!announcement.enabled || (!announcement.text && !announcement.imageUrl) || !isHomeAnnouncementActive(announcement, now instanceof Date ? now.getTime() : now)) return { ...EMPTY_ANNOUNCEMENT };
  return announcement;
}

import { createHash } from "node:crypto";
import {
  EMPTY_ANNOUNCEMENT, HOME_ANNOUNCEMENT_TONES, normalizeAnnouncementImageUrl,
  validateHomeAnnouncementSetting, type HomeAnnouncementSetting, type HomeAnnouncementTone,
} from "../../shared/homeAnnouncement";
export { HOME_ANNOUNCEMENT_TONES, normalizeAnnouncementImageUrl, validateHomeAnnouncementSetting };
export type { HomeAnnouncementSetting, HomeAnnouncementTone };

export function normalizeStoredHomeAnnouncement(value: unknown): HomeAnnouncementSetting {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return { ...EMPTY_ANNOUNCEMENT };
  const raw = value as Record<string, unknown>;
  if (raw.schemaVersion !== undefined) {
    try {
      const result = validateHomeAnnouncementSetting(raw);
      // Fixed field order comes from the strict validator, never raw JSON or update timestamps.
      const { enabled: _enabled, ...canonical } = result;
      return { ...result, contentVersion: createHash("sha256").update(JSON.stringify(canonical), "utf8").digest("hex") };
    } catch { return { ...EMPTY_ANNOUNCEMENT }; }
  }
  return {
    enabled: raw.enabled === true,
    text: typeof raw.text === "string" ? raw.text.trim().slice(0, 2500) : "",
    color: HOME_ANNOUNCEMENT_TONES.includes(raw.color as HomeAnnouncementTone) ? raw.color as HomeAnnouncementTone : "info",
    imageUrl: normalizeAnnouncementImageUrl(raw.imageUrl),
  };
}
/** Both public APIs use this allowlisted projection. Disabled drafts never leave the server. */
export function toPublicHomeAnnouncement(value: unknown): HomeAnnouncementSetting {
  const announcement = normalizeStoredHomeAnnouncement(value);
  if (!announcement.enabled || (!announcement.text && !announcement.imageUrl)) return { ...EMPTY_ANNOUNCEMENT };
  return announcement;
}

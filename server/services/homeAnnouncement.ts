export const HOME_ANNOUNCEMENT_TONES = ["info", "warning", "success", "error"] as const;

export type HomeAnnouncementTone = (typeof HOME_ANNOUNCEMENT_TONES)[number];

export type HomeAnnouncementSetting = {
  enabled: boolean;
  text: string;
  color: HomeAnnouncementTone;
  imageUrl: string;
};

const EMPTY_ANNOUNCEMENT: HomeAnnouncementSetting = {
  enabled: false,
  text: "",
  color: "info",
  imageUrl: "",
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function normalizeAnnouncementImageUrl(value: unknown): string {
  if (typeof value !== "string") return "";
  const candidate = value.trim();
  if (!candidate || candidate.length > 2_048) return "";

  try {
    const url = new URL(candidate);
    return url.protocol === "https:" ? url.toString() : "";
  } catch {
    return "";
  }
}

export function normalizeStoredHomeAnnouncement(value: unknown): HomeAnnouncementSetting {
  if (!isRecord(value)) return { ...EMPTY_ANNOUNCEMENT };

  const text = typeof value.text === "string" ? value.text.trim().slice(0, 2_500) : "";
  const color = HOME_ANNOUNCEMENT_TONES.includes(value.color as HomeAnnouncementTone)
    ? value.color as HomeAnnouncementTone
    : "info";

  return {
    enabled: value.enabled === true,
    text,
    color,
    imageUrl: normalizeAnnouncementImageUrl(value.imageUrl),
  };
}

/** Returns only publishable announcement content for the public calculator.config API. */
export function toPublicHomeAnnouncement(value: unknown): HomeAnnouncementSetting {
  const announcement = normalizeStoredHomeAnnouncement(value);
  if (!announcement.enabled || (!announcement.text && !announcement.imageUrl)) {
    return { ...EMPTY_ANNOUNCEMENT };
  }
  return announcement;
}

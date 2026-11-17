export const HOME_ANNOUNCEMENT_TONES = ["info", "warning", "success", "error"] as const;
export type HomeAnnouncementTone = (typeof HOME_ANNOUNCEMENT_TONES)[number];
export type AnnouncementRun = Readonly<{ text: string; size: 16 | 18 | 20; bold: boolean; color: "neutral" | "blue" | "red" }>;
export type AnnouncementBlock = Readonly<{ type: "paragraph" | "important"; runs: readonly AnnouncementRun[] }> | Readonly<{ type: "bullet"; items: readonly (readonly AnnouncementRun[])[] }>;
export type AnnouncementDocument = Readonly<{
  schemaVersion: 2; title: string; summary: string; body: readonly AnnouncementBlock[];
  imageAlt: string; imageCaption: string; imageFallbackText: string;
}>;
export type HomeAnnouncementSetting = { enabled: boolean; text: string; color: HomeAnnouncementTone; imageUrl: string } & Partial<AnnouncementDocument> & { contentVersion?: string };
export type HomeAnnouncement = Readonly<{ text: string; tone: HomeAnnouncementTone; imageUrl?: string; version: string; rich?: AnnouncementDocument; contentVersion?: string }>;
export const HOME_ANNOUNCEMENT_SNOOZE_MS = 3 * 24 * 60 * 60 * 1000;
export type HomeAnnouncementSnooze = { version: string; until: number };
export const EMPTY_ANNOUNCEMENT: HomeAnnouncementSetting = { enabled: false, text: "", color: "info", imageUrl: "" };
const record = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
function fail(): never { throw new Error("公告格式不支援或內容超過限制，請檢查文字、樣式及圖片欄位。"); }
function keys(value: Record<string, unknown>, allowed: readonly string[]) { if (Object.keys(value).some(key => !allowed.includes(key))) fail(); }
function text(value: unknown, max: number): string {
  if (typeof value !== "string" || value.length > max || /<\/?[a-z!][^>]*>/i.test(value) || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value)) fail();
  return value.trim();
}
export function normalizeAnnouncementImageUrl(value: unknown): string {
  if (typeof value !== "string") return "";
  const candidate = value.trim();
  if (!candidate || candidate.length > 2048) return "";
  try { const url = new URL(candidate); return url.protocol === "https:" && !url.username && !url.password ? url.toString() : ""; } catch { return ""; }
}
function runs(value: unknown): readonly AnnouncementRun[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > 20) fail();
  return value.map(run => {
    if (!record(run)) fail();
    keys(run, ["text", "size", "bold", "color"]);
    if (![16, 18, 20].includes(run.size as number) || typeof run.bold !== "boolean" || !["neutral", "blue", "red"].includes(run.color as string)) fail();
    // Preserve whitespace between styled runs; only the whole document is trimmed.
    text(run.text, 2500);
    if (!(run.text as string).trim()) fail();
    return { text: run.text as string, size: run.size as 16 | 18 | 20, bold: run.bold, color: run.color as AnnouncementRun["color"] };
  });
}
export function announcementPlainText(document: AnnouncementDocument): string {
  return [document.title, ...document.body.map(block => block.type === "bullet" ? block.items.map(item => `• ${item.map(run => run.text).join("")}`).join("\n") : `${block.type === "important" ? "重要提醒：" : ""}${block.runs.map(run => run.text).join("")}`), document.imageCaption, document.imageFallbackText].filter(Boolean).join("\n\n").trim();
}
export function parseAnnouncementDocument(value: unknown): AnnouncementDocument {
  if (!record(value) || value.schemaVersion !== 2) fail();
  if (!Array.isArray(value.body) || value.body.length > 30) fail();
  const body: AnnouncementBlock[] = value.body.map(block => {
    if (!record(block)) fail();
    if (block.type === "bullet") {
      keys(block, ["type", "items"]);
      if (!Array.isArray(block.items) || block.items.length < 1 || block.items.length > 20) fail();
      return { type: "bullet", items: block.items.map(runs) };
    }
    if (block.type !== "paragraph" && block.type !== "important") fail();
    keys(block, ["type", "runs"]);
    return { type: block.type, runs: runs(block.runs) };
  });
  const document: AnnouncementDocument = { schemaVersion: 2, title: text(value.title, 120), summary: text(value.summary, 300), body, imageAlt: text(value.imageAlt, 200), imageCaption: text(value.imageCaption, 300), imageFallbackText: text(value.imageFallbackText, 500) };
  const total = [announcementPlainText(document), document.summary, document.imageAlt].join("");
  if (total.length > 2500) fail();
  return document;
}
/** Strict writer contract. Only announcement settings use this validation. */
export function validateHomeAnnouncementSetting(value: unknown): HomeAnnouncementSetting {
  if (!record(value)) fail();
  keys(value, ["enabled", "text", "color", "imageUrl", "schemaVersion", "title", "summary", "body", "imageAlt", "imageCaption", "imageFallbackText", "contentVersion"]);
  if (typeof value.enabled !== "boolean" || !HOME_ANNOUNCEMENT_TONES.includes(value.color as HomeAnnouncementTone)) fail();
  const imageUrl = normalizeAnnouncementImageUrl(value.imageUrl);
  if (typeof value.imageUrl !== "string" || (value.imageUrl.trim() && !imageUrl)) fail();
  const legacyText = text(value.text, 2500);
  if (value.schemaVersion !== undefined) {
    const document = parseAnnouncementDocument(value);
    if (imageUrl && (!document.imageAlt || !document.imageFallbackText)) fail();
    const plain = announcementPlainText(document);
    if (value.enabled && !plain && !imageUrl) fail();
    return { enabled: value.enabled, text: plain, color: value.color as HomeAnnouncementTone, imageUrl, ...document };
  }
  if (["title", "summary", "body", "imageAlt", "imageCaption", "imageFallbackText", "contentVersion"].some(key => value[key] !== undefined)) fail();
  if (value.enabled && !legacyText && !imageUrl) fail();
  return { enabled: value.enabled, text: legacyText, color: value.color as HomeAnnouncementTone, imageUrl };
}
export function normalizeHomeAnnouncement(value: unknown): HomeAnnouncement | null {
  if (!record(value) || value.enabled !== true) return null;
  const textValue = typeof value.text === "string" ? value.text.trim() : "";
  // Exact v1 client semantics: do not canonicalize a legacy URL and invalidate its existing snooze.
  const candidate = typeof value.imageUrl === "string" ? value.imageUrl.trim() : "";
  const imageUrl = /^https:\/\/[^\s]+$/i.test(candidate) ? candidate : undefined;
  const tone: HomeAnnouncementTone = HOME_ANNOUNCEMENT_TONES.includes(value.color as HomeAnnouncementTone) ? value.color as HomeAnnouncementTone : "info";
  if (!textValue && !imageUrl) return null;
  const plain = { text: textValue, tone, imageUrl, version: JSON.stringify({ text: textValue, tone, imageUrl: imageUrl ?? "" }) };
  if (value.schemaVersion === 2 && typeof value.contentVersion === "string" && /^[a-f0-9]{64}$/.test(value.contentVersion)) {
    try {
      // Validate every rich field before trusting a server version; unknown fields are never rendered.
      const validated = validateHomeAnnouncementSetting(value);
      const rich = parseAnnouncementDocument(validated);
      return { ...plain, rich, contentVersion: value.contentVersion, version: value.contentVersion };
    } catch { /* Old readable text remains available if a response has an invalid rich document. */ }
  }
  return plain;
}
export function parseHomeAnnouncementSnooze(value: string | null): HomeAnnouncementSnooze | null {
  if (!value) return null;
  try { const parsed = JSON.parse(value); return typeof parsed.version === "string" && Number.isFinite(parsed.until) ? { version: parsed.version, until: Number(parsed.until) } : null; } catch { return null; }
}
export function shouldShowHomeAnnouncement(announcement: HomeAnnouncement | null, snooze: HomeAnnouncementSnooze | null, now = Date.now()): boolean {
  return !!announcement && (!snooze || snooze.version !== announcement.version || snooze.until <= now);
}
export function createHomeAnnouncementSnooze(announcement: HomeAnnouncement, now = Date.now()): HomeAnnouncementSnooze { return { version: announcement.version, until: now + HOME_ANNOUNCEMENT_SNOOZE_MS }; }

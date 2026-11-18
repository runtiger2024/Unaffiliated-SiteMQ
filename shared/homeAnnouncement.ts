export const HOME_ANNOUNCEMENT_TONES = ["info", "warning", "success", "error"] as const;
export type HomeAnnouncementTone = (typeof HOME_ANNOUNCEMENT_TONES)[number];
export type AnnouncementRun = Readonly<{ text: string; size: 16 | 18 | 20; bold: boolean; color: "neutral" | "blue" | "red" }>;
export type AnnouncementBlock = Readonly<{ type: "paragraph" | "important"; runs: readonly AnnouncementRun[] }> | Readonly<{ type: "bullet"; items: readonly (readonly AnnouncementRun[])[] }>;
export type AnnouncementDocument = Readonly<{
  schemaVersion: 2; title: string; summary: string; body: readonly AnnouncementBlock[];
  imageAlt: string; imageCaption: string; imageFallbackText: string;
}>;
export type HomeAnnouncementImportance = "general" | "important" | "action";
export type HomeAnnouncementActionKind = "none" | "service_info" | "support";
/** confirmationPolicy is legacy metadata only: it never creates a read/consent receipt. */
export type HomeAnnouncementPolicy = { importance?: HomeAnnouncementImportance; actionKind?: HomeAnnouncementActionKind; startsAt?: string | null; endsAt?: string | null; confirmationPolicy?: "dismiss" | "acknowledge" };
export type HomeAnnouncementSetting = { enabled: boolean; text: string; color: HomeAnnouncementTone; imageUrl: string } & Partial<AnnouncementDocument> & HomeAnnouncementPolicy & { contentVersion?: string };
export type HomeAnnouncement = Readonly<{ text: string; tone: HomeAnnouncementTone; imageUrl?: string; version: string; rich?: AnnouncementDocument; contentVersion?: string } & HomeAnnouncementPolicy>;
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
  keys(value, ["enabled", "text", "color", "imageUrl", "schemaVersion", "title", "summary", "body", "imageAlt", "imageCaption", "imageFallbackText", "contentVersion", "importance", "actionKind", "startsAt", "endsAt", "confirmationPolicy"]);
  const policy = validateAnnouncementPolicy(value);
  if (typeof value.enabled !== "boolean" || !HOME_ANNOUNCEMENT_TONES.includes(value.color as HomeAnnouncementTone)) fail();
  const imageUrl = normalizeAnnouncementImageUrl(value.imageUrl);
  if (typeof value.imageUrl !== "string" || (value.imageUrl.trim() && !imageUrl)) fail();
  const legacyText = text(value.text, 2500);
  if (value.schemaVersion !== undefined) {
    const document = parseAnnouncementDocument(value);
    if (imageUrl && (!document.imageAlt || !document.imageFallbackText)) fail();
    const plain = announcementPlainText(document);
    if (value.enabled && !plain && !imageUrl) fail();
    return { enabled: value.enabled, text: plain, color: value.color as HomeAnnouncementTone, imageUrl, ...document, ...policy };
  }
  if (["title", "summary", "body", "imageAlt", "imageCaption", "imageFallbackText", "contentVersion"].some(key => value[key] !== undefined)) fail();
  if (value.enabled && !legacyText && !imageUrl) fail();
  return { enabled: value.enabled, text: legacyText, color: value.color as HomeAnnouncementTone, imageUrl, ...policy };
}
export function normalizeHomeAnnouncement(value: unknown, now = Date.now()): HomeAnnouncement | null {
  if (!record(value) || value.enabled !== true) return null;
  let policy: HomeAnnouncementPolicy;
  try { policy = validateAnnouncementPolicy(value); } catch { return null; }
  if (!isHomeAnnouncementActive(policy, now)) return null;
  const textValue = typeof value.text === "string" ? value.text.trim() : "";
  // Exact v1 client semantics: do not canonicalize a legacy URL and invalidate its existing snooze.
  const candidate = typeof value.imageUrl === "string" ? value.imageUrl.trim() : "";
  const imageUrl = /^https:\/\/[^\s]+$/i.test(candidate) ? candidate : undefined;
  const tone: HomeAnnouncementTone = HOME_ANNOUNCEMENT_TONES.includes(value.color as HomeAnnouncementTone) ? value.color as HomeAnnouncementTone : "info";
  if (!textValue && !imageUrl) return null;
  const plain = { text: textValue, tone, imageUrl, ...policy, version: JSON.stringify({ text: textValue, tone, imageUrl: imageUrl ?? "", ...announcementContentPolicy(policy) }) };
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
  return !!announcement && isHomeAnnouncementActive(announcement, now) && (!snooze || snooze.version !== announcement.version || snooze.until <= now);
}
export function createHomeAnnouncementSnooze(announcement: HomeAnnouncement, now = Date.now()): HomeAnnouncementSnooze {
  if (typeof announcement.version !== "string" || !announcement.version || !Number.isFinite(now)) fail();
  return { version: announcement.version, until: now + HOME_ANNOUNCEMENT_SNOOZE_MS };
}
export function validateAnnouncementPolicy(value: Record<string, unknown>): HomeAnnouncementPolicy {
  if (value.importance !== undefined && !["general", "important", "action"].includes(value.importance as string)) fail();
  if (value.actionKind !== undefined && !["none", "service_info", "support"].includes(value.actionKind as string)) fail();
  // Actions are navigation only, never arbitrary URLs, writes or compulsory confirmation.
  if (value.importance === "action" && !["service_info", "support"].includes(value.actionKind as string)) fail();
  if (value.importance !== "action" && value.actionKind !== undefined && value.actionKind !== "none") fail();
  if (value.confirmationPolicy !== undefined && !["dismiss", "acknowledge"].includes(value.confirmationPolicy as string)) fail();
  const instant = (v: unknown): string | null | undefined => {
    if (v === undefined || v === null) return v;
    if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(v)) fail();
    const y = Number(v.slice(0, 4)), m = Number(v.slice(5, 7)), d = Number(v.slice(8, 10));
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d || !Number.isFinite(Date.parse(v)) || Number(v.slice(11, 13)) > 23 || Number(v.slice(14, 16)) > 59 || Number(v.slice(17, 19)) > 59) fail();
    return new Date(v).toISOString();
  };
  const startsAt = instant(value.startsAt), endsAt = instant(value.endsAt);
  if (startsAt && endsAt && startsAt >= endsAt) fail();
  return { ...(value.importance !== undefined ? { importance: value.importance as HomeAnnouncementImportance } : {}), ...(value.actionKind !== undefined ? { actionKind: value.actionKind as HomeAnnouncementActionKind } : {}), ...(startsAt !== undefined ? { startsAt } : {}), ...(endsAt !== undefined ? { endsAt } : {}), ...(value.confirmationPolicy !== undefined ? { confirmationPolicy: value.confirmationPolicy as "dismiss" | "acknowledge" } : {}) };
}
/** Only substantive policy affects content identity; explicit default metadata preserves old snooze. */
export function announcementContentPolicy(policy: HomeAnnouncementPolicy): HomeAnnouncementPolicy {
  return { ...(policy.importance === "important" || policy.importance === "action" ? { importance: policy.importance } : {}), ...(policy.confirmationPolicy === "acknowledge" ? { confirmationPolicy: "acknowledge" as const } : {}), ...(policy.actionKind === "service_info" || policy.actionKind === "support" ? { actionKind: policy.actionKind } : {}) };
}
export function isHomeAnnouncementActive(policy: HomeAnnouncementPolicy, now = Date.now()): boolean { return Number.isFinite(now) && (!policy.startsAt || Date.parse(policy.startsAt) <= now) && (!policy.endsAt || now < Date.parse(policy.endsAt)); }
/** This UI strategy never creates a member receipt or blocks unrelated functions. */
export function homeAnnouncementConfirmation(announcement: HomeAnnouncement) {
  const actionKind: HomeAnnouncementActionKind = announcement.importance === "action" && (announcement.actionKind === "service_info" || announcement.actionKind === "support") ? announcement.actionKind : "none";
  return { importanceLabel: announcement.importance === "action" ? "需採取行動" : announcement.importance === "important" ? "重要公告" : "普通公告", actionKind, actionLabel: actionKind === "service_info" ? "查看服務說明" : actionKind === "support" ? "聯絡客服" : null, canSnooze: true, closeLabel: "知道了", requiresAcknowledgement: false, marksAsRead: false, blocksAccountFunctions: false, blocksPublicFunctions: false, recordsMemberReceipt: false };
}

/** Safe, readable local-storage results; no raw provider/OS errors or member receipt. */
export type HomeAnnouncementSnoozeReadResult =
  | { ok: true; status: "loaded" | "empty"; snooze: HomeAnnouncementSnooze | null; message: null }
  | { ok: false; status: "storage_unavailable" | "invalid_data"; snooze: null; message: string };
export type HomeAnnouncementSnoozeWriteResult =
  | { ok: true; status: "saved"; snooze: HomeAnnouncementSnooze; message: string }
  | { ok: false; status: "storage_unavailable" | "invalid_announcement"; snooze: null; message: string };
export function homeAnnouncementSnoozeReadResult(value: string | null): HomeAnnouncementSnoozeReadResult {
  if (value === null) return { ok: true, status: "empty", snooze: null, message: null };
  const snooze = parseHomeAnnouncementSnooze(value);
  return snooze ? { ok: true, status: "loaded", snooze, message: null } : { ok: false, status: "invalid_data", snooze: null, message: "公告暫停設定無法讀取，本次仍可查看公告及使用其他功能。" };
}
export function homeAnnouncementSnoozeReadFailure(): HomeAnnouncementSnoozeReadResult {
  return { ok: false, status: "storage_unavailable", snooze: null, message: "暫時無法讀取公告暫停設定，本次仍可查看公告及使用其他功能。" };
}
export function homeAnnouncementSnoozeWriteFailure(status: "storage_unavailable" | "invalid_announcement" = "storage_unavailable"): HomeAnnouncementSnoozeWriteResult {
  return { ok: false, status, snooze: null, message: "暫時無法保存暫停設定，可關閉本次公告後再試。" };
}

import { describe, it, expect, vi, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as rules from "../shared/homeAnnouncement";
import * as service from "./services/homeAnnouncement";

const root = "/home/ubuntu/piggy-code-review";
const app = "/home/ubuntu/piggy-mobile-full";
const before = "/home/ubuntu/reports/v402/tests/CA/before";
function load(path: string, imports: Record<string, unknown>, globals: Record<string, unknown> = {}) {
  const module = { exports: {} as any };
  const output = ts.transpileModule(readFileSync(path, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  runInNewContext(output, { module, exports: module.exports, URL, Date, console, ...globals, process: { env: {} }, fetch: () => { throw new Error("CA_NETWORK_FORBIDDEN"); }, require: (id: string) => { if (Object.hasOwn(imports, id)) return imports[id]; throw new Error(`CA_UNMOCKED_IMPORT:${id}`); } });
  return module.exports;
}
const oldRules = load(`${before}/piggy-code-review/shared/homeAnnouncement.ts`, {});
const oldService = load(`${before}/piggy-code-review/server/services/homeAnnouncement.ts`, { "node:crypto": { createHash }, "../../shared/homeAnnouncement": oldRules });
const legacy = () => ({ enabled: true, text: " 舊服務公告 ", color: "warning", imageUrl: "https://cdn.example.test/photo.png" });
const rich = () => ({ enabled: true, text: "備援文字", color: "info", imageUrl: "", schemaVersion: 2, title: "服務提醒", summary: "寄送前查閱", body: [{ type: "paragraph", runs: [{ text: "原正文 ", size: 18, bold: false, color: "neutral" }, { text: "含樣式", size: 20, bold: true, color: "blue" }] }, { type: "important", runs: [{ text: "必要重點", size: 16, bold: false, color: "red" }] }, { type: "bullet", items: [[{ text: "保留原規格", size: 18, bold: false, color: "neutral" }]] }], imageAlt: "", imageCaption: "", imageFallbackText: "" });
const now = Date.parse("2026-11-18T00:00:00Z");
const normalized = (input: unknown) => rules.normalizeHomeAnnouncement(service.toPublicHomeAnnouncement(input, now), now)!;
afterEach(() => { vi.useRealTimers(); });

describe("CA canonical / legacy hashes / unchanged plain text and RTE", () => {
  it("public App canonical is byte-for-byte identical", () => expect(readFileSync(`${root}/shared/homeAnnouncement.ts`)).toEqual(readFileSync(`${app}/src/announcements/homeAnnouncement.ts`)));
  it.each([legacy, rich])("old output and hash are unchanged for every old metadata combination", fixture => {
    for (const importance of [undefined, "general", "important"]) for (const confirmationPolicy of [undefined, "dismiss", "acknowledge"]) {
      const input = { ...fixture(), ...(importance ? { importance } : {}), ...(confirmationPolicy ? { confirmationPolicy } : {}) };
      const old = oldService.toPublicHomeAnnouncement(input, now);
      const current = service.toPublicHomeAnnouncement(input, now);
      expect(current).toEqual(old);
      expect(rules.normalizeHomeAnnouncement(current, now)?.version).toBe(oldRules.normalizeHomeAnnouncement(old, now)?.version);
    }
  });
  it.each([legacy, rich])("explicit defaults and date-only changes preserve old identity and snooze", fixture => {
    const initial = normalized(fixture());
    const next = normalized({ ...fixture(), importance: "general", actionKind: "none", confirmationPolicy: "dismiss", startsAt: "2026-11-17T00:00:00Z", endsAt: "2026-11-20T00:00:00Z" });
    expect(next.version).toBe(initial.version);
    expect(rules.shouldShowHomeAnnouncement(next, rules.createHomeAnnouncementSnooze(initial, now), now + 1)).toBe(false);
  });
  it("raw ordering and untrusted supplied contentVersion cannot control server identity", () => {
    const input = { ...rich(), importance: "action", actionKind: "support", contentVersion: "a".repeat(64) };
    const a = service.toPublicHomeAnnouncement(input, now);
    expect(service.toPublicHomeAnnouncement(Object.fromEntries(Object.entries(input).reverse()), now)).toEqual(a);
    expect(a.contentVersion).not.toBe(input.contentVersion);
  });
  it("legacy client URL spelling, leading zeros and text remain exact", () => {
    const input = { ...legacy(), text: "000123", imageUrl: "https://EXAMPLE.test/image" };
    expect(rules.normalizeHomeAnnouncement(input, now)?.version).toBe(oldRules.normalizeHomeAnnouncement(input, now)?.version);
  });
  it.each(["title", "summary", "imageAlt", "imageCaption", "imageFallbackText", "text", "size", "bold", "color"])("RTE %s still changes substantive identity", field => {
    const input: any = rich(); const initial = normalized(input);
    if (["text", "size", "bold", "color"].includes(field)) { const run = input.body[0].runs[0]; run[field] = field === "size" ? 16 : field === "bold" ? true : field === "color" ? "red" : `${run.text}新`; }
    else input[field] += "新";
    expect(normalized(input).version).not.toBe(initial.version);
  });
});

describe("CA item24 three levels, bounded actions, non-compulsory close", () => {
  it.each(["general", "important", "action"] as const)("%s can snooze exactly 72h and keeps the boundary", importance => {
    const a = normalized({ ...rich(), importance, ...(importance === "action" ? { actionKind: "service_info" } : {}) });
    expect(a.importance).toBe(importance);
    const s = rules.createHomeAnnouncementSnooze(a, now);
    expect(s).toEqual({ version: a.version, until: now + 72 * 60 * 60 * 1000 });
    expect(rules.shouldShowHomeAnnouncement(a, s, s.until - 1)).toBe(false);
    expect(rules.shouldShowHomeAnnouncement(a, s, s.until)).toBe(true);
    expect(rules.homeAnnouncementConfirmation(a)).toMatchObject({ canSnooze: true, closeLabel: "知道了", requiresAcknowledgement: false, marksAsRead: false, recordsMemberReceipt: false, blocksAccountFunctions: false, blocksPublicFunctions: false });
  });
  it.each(["service_info", "support"] as const)("action %s survives real projection and provides only navigation metadata", actionKind => {
    const a = normalized({ ...legacy(), importance: "action", actionKind });
    const strategy = rules.homeAnnouncementConfirmation(a);
    expect(strategy).toMatchObject({ importanceLabel: "需採取行動", actionKind, actionLabel: actionKind === "support" ? "聯絡客服" : "查看服務說明" });
    expect(Object.keys(strategy)).not.toContain("url");
  });
  it.each([legacy, rich])("importance/action destination edits reset identity but start/end never do", fixture => {
    const general = normalized(fixture()); const important = normalized({ ...fixture(), importance: "important" });
    const info = normalized({ ...fixture(), importance: "action", actionKind: "service_info" });
    const support = normalized({ ...fixture(), importance: "action", actionKind: "support" });
    expect(new Set([general.version, important.version, info.version, support.version]).size).toBe(4);
    const dated = normalized({ ...fixture(), importance: "action", actionKind: "support", startsAt: "2026-11-17T23:59:59Z", endsAt: "2026-11-19T00:00:00Z" });
    expect(dated.version).toBe(support.version);
    expect(rules.shouldShowHomeAnnouncement(dated, rules.createHomeAnnouncementSnooze(support, now), now + 1)).toBe(false);
  });
  it("legacy acknowledge metadata keeps old hash but never claims read/consent", () => {
    const a = normalized({ ...rich(), confirmationPolicy: "acknowledge" });
    expect(a.version).toBe(oldService.toPublicHomeAnnouncement({ ...rich(), confirmationPolicy: "acknowledge" }, now).contentVersion);
    expect(rules.homeAnnouncementConfirmation(a)).toMatchObject({ closeLabel: "知道了", marksAsRead: false, recordsMemberReceipt: false, requiresAcknowledgement: false });
  });
  it.each([
    { importance: "critical" }, { actionKind: "https://outside.test" }, { actionKind: "payment" }, { importance: "action" }, { importance: "action", actionKind: "none" }, { importance: "general", actionKind: "support" }, { importance: "important", actionKind: "service_info" }, { actionKind: "support" }, { confirmationPolicy: "mandatory" }, { actionUrl: "https://outside.test" }, { memberReceipt: true }, { startsAt: "2026-11-31T00:00:00Z" }, { startsAt: "2026-11-18T00:00:00" }, { startsAt: "2026-11-19T00:00:00Z", endsAt: "2026-11-18T00:00:00Z" },
  ])("invalid policy is refused by strict writer (%j)", policy => {
    const input = { ...rich(), ...policy };
    expect(() => rules.validateHomeAnnouncementSetting(input)).toThrow();
    expect(service.toPublicHomeAnnouncement(input, now)).toEqual(rules.EMPTY_ANNOUNCEMENT);
  });
  it("invalid client policy is never rendered", () => expect(rules.normalizeHomeAnnouncement({ ...legacy(), importance: "action", actionKind: "payment" }, now)).toBeNull());
  it("future/expired/disabled settings never expose draft text, start inclusive and end exclusive", () => {
    const input = { ...rich(), startsAt: "2026-11-18T00:00:00Z", endsAt: "2026-11-19T00:00:00Z" };
    expect(service.toPublicHomeAnnouncement(input, now - 1)).toEqual(rules.EMPTY_ANNOUNCEMENT);
    expect(service.toPublicHomeAnnouncement(input, now).enabled).toBe(true);
    expect(service.toPublicHomeAnnouncement(input, Date.parse(input.endsAt))).toEqual(rules.EMPTY_ANNOUNCEMENT);
    expect(service.toPublicHomeAnnouncement({ ...input, enabled: false }, now)).toEqual(rules.EMPTY_ANNOUNCEMENT);
  });
  it("RTE strictness unchanged for HTML/unknown runs/types/image metadata", () => {
    for (const mutate of [ (x: any) => x.body[0].runs[0].text = "<script>x</script>", (x: any) => x.body[0].runs[0].style = "red", (x: any) => x.body[0].type = "html", (x: any) => x.imageUrl = "javascript:alert(1)", (x: any) => x.imageUrl = "https://cdn.example.test/photo.png" ]) {
      const x = rich(); mutate(x); expect(() => rules.validateHomeAnnouncementSetting(x)).toThrow();
    }
  });
});

function storeFixture(platform: "web" | "app", value: string | null = null) {
  let stored = value; let readFailure = false; let writeFailure = false;
  const get = vi.fn((_key?: string) => { if (readFailure) throw new Error("SECRET_OS_STORAGE_ERROR"); return stored; });
  const set = vi.fn((_key: string, value: string) => { if (writeFailure) throw new Error("SECRET_OS_WRITE_ERROR"); stored = value; });
  const store = platform === "web"
    ? load(`${root}/client/src/lib/homeAnnouncementStore.ts`, { "@shared/homeAnnouncement": rules }, { window: { localStorage: { getItem: get, setItem: set } } })
    : load(`${app}/src/announcements/homeAnnouncementStore.ts`, { "./homeAnnouncement": rules, "expo-secure-store": { getItemAsync: async (key: string) => get(key), setItemAsync: async (key: string, value: string) => set(key, value) } });
  return { store, get, set, stored: () => stored, failRead: () => { readFailure = true; }, failWrite: () => { writeFailure = true; } };
}
for (const platform of ["web", "app"] as const) describe(`CA ${platform} real store result behavior (storage IO only mocked)`, () => {
  it("old fixed key reads prior serialized snooze and never rewrites it", async () => {
    const old = { version: oldRules.normalizeHomeAnnouncement(legacy(), now).version, until: now + 9999 };
    const f = storeFixture(platform, JSON.stringify(old));
    expect(await f.store.getHomeAnnouncementSnoozeResult()).toEqual({ ok: true, status: "loaded", snooze: old, message: null });
    expect(await f.store.getHomeAnnouncementSnooze()).toEqual(old);
    expect(f.get).toHaveBeenCalledWith("runpiggy_home_announcement_snooze_v1"); expect(f.set).not.toHaveBeenCalled();
    expect(rules.shouldShowHomeAnnouncement(rules.normalizeHomeAnnouncement(legacy(), now), old, now)).toBe(false);
  });
  it("absent / malformed / denied read are distinct readable results and never reject home", async () => {
    expect(await storeFixture(platform).store.getHomeAnnouncementSnoozeResult()).toEqual({ ok: true, status: "empty", snooze: null, message: null });
    const malformed = storeFixture(platform, "invalid");
    expect(await malformed.store.getHomeAnnouncementSnoozeResult()).toMatchObject({ ok: false, status: "invalid_data", snooze: null, message: expect.any(String) });
    expect(malformed.stored()).toBe("invalid"); expect(malformed.set).not.toHaveBeenCalled();
    const f = storeFixture(platform); f.failRead();
    const result = await f.store.getHomeAnnouncementSnoozeResult(); expect(result).toMatchObject({ ok: false, status: "storage_unavailable", snooze: null, message: expect.any(String) });
    expect(JSON.stringify(result)).not.toContain("SECRET_OS");
    expect(await f.store.getHomeAnnouncementSnooze()).toBeNull();
    expect(rules.shouldShowHomeAnnouncement(normalized(legacy()), result.snooze, now)).toBe(true);
  });
  it.each(["general", "important", "action"] as const)("%s saved result is only after the actual store write succeeds", async importance => {
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(now);
    const f = storeFixture(platform); const a = normalized({ ...legacy(), importance, ...(importance === "action" ? { actionKind: "support" } : {}) });
    const result = await f.store.snoozeHomeAnnouncementResult(a);
    expect(result).toMatchObject({ ok: true, status: "saved", snooze: { version: a.version, until: now + rules.HOME_ANNOUNCEMENT_SNOOZE_MS } });
    expect(f.set).toHaveBeenCalledWith("runpiggy_home_announcement_snooze_v1", JSON.stringify(result.snooze));
    expect(Object.keys(JSON.parse(f.stored()!))).toEqual(["version", "until"]);
  });
  it("write denial preserves old data, resolves readable failure and legacy web returns false", async () => {
    const f = storeFixture(platform, "old serialized setting"); f.failWrite(); const a = normalized(legacy());
    const result = await f.store.snoozeHomeAnnouncementResult(a);
    expect(result).toMatchObject({ ok: false, status: "storage_unavailable", snooze: null, message: "暫時無法保存暫停設定，可關閉本次公告後再試。" });
    expect(JSON.stringify(result)).not.toContain("SECRET_OS"); expect(f.stored()).toBe("old serialized setting");
    const compatible = await f.store.snoozeHomeAnnouncement(a);
    expect(platform === "web" ? compatible : compatible.ok).toBe(false);
  });
  it("invalid announcement cannot write a false saved result", async () => {
    const f = storeFixture(platform); expect(await f.store.snoozeHomeAnnouncementResult({ version: "" })).toMatchObject({ ok: false, status: "invalid_announcement" }); expect(f.set).not.toHaveBeenCalled();
  });
});

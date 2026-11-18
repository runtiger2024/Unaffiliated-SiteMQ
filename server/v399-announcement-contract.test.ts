import { tutorialServiceForDb, tutorialRules } from './v403-web-compat-test-helper';
import { describe, expect, it, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { z } from "zod";
import * as rules from "../shared/homeAnnouncement";
import * as service from "./services/homeAnnouncement";
import * as pricing from "./services/pricing";
import * as fees from "../shared/customerFeeSummary";
import * as doc from "../shared/customerFeeDocument";
import * as customerRules from "./services/customerPricingRules";
import * as proof from "../shared/paymentProof";
import * as remote from "../shared/remoteDeliveryConfig";
const io = vi.hoisted(() => ({ getSettingByKey: vi.fn(), upsertSetting: vi.fn(), createActivityLog: vi.fn(), getUserPermissions: vi.fn() }));
vi.mock("/home/ubuntu/piggy-code-review/server/db.ts", () => new Proxy(io, { get(target, key) { if (key in target) return Reflect.get(target, key); if (key === "then") return undefined; return () => { throw new Error(`ANN_DB_UNMOCKED:${String(key)}`); }; } }));
import * as trpc from "./_core/trpc";
const require = createRequire(import.meta.url);
const root = "/home/ubuntu/piggy-code-review";
const forbidden = () => { throw new Error("ANN_UNMOCKED_IO"); };
const inert = new Proxy({}, { get: (_, key) => key === "then" ? undefined : forbidden });
function load(relative: string, imports: Record<string, unknown>) {
  const module = { exports: {} as any };
  const output = ts.transpileModule(readFileSync(`${root}/${relative}`, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  runInNewContext(output, { module, exports: module.exports, console, URL, Date, process: { env: {} }, fetch: forbidden, require: (id: string) => { if (Object.hasOwn(imports, id)) return imports[id]; throw new Error(`ANN_UNMOCKED_IMPORT:${id}`); } });
  return module.exports;
}
export const fixture = () => ({ enabled: true, text: "舊備援由伺服器生成", color: "info", imageUrl: "https://cdn.example.test/real-photo.png", schemaVersion: 2, title: "服務時間提醒", summary: "出貨前請確認資料", body: [{ type: "paragraph", runs: [{ text: "請確認收件資料。", size: 18, bold: false, color: "neutral" }] }, { type: "important", runs: [{ text: "保留包裹照片供核對。", size: 20, bold: true, color: "blue" }] }, { type: "bullet", items: [[{ text: "查看寄送說明", size: 16, bold: false, color: "red" }]] }], imageAlt: "服務說明照片", imageCaption: "寄送前確認事項", imageFallbackText: "請確認資料並保留照片。" });
function actualRouter() {
  const empty = trpc.router({});
  const db = new Proxy(io, { get: (target, key) => key === "then" ? undefined : Reflect.get(target, key) ?? forbidden });
  const admin = load("server/routers/admin/index.ts", {
    "../../services/logisticsTutorial": tutorialServiceForDb(db), "../../../shared/logisticsTutorial": tutorialRules,
    "../adminReconciliation": { adminReconciliationRouter: empty }, "../warehouses": { warehouseExceptionsRouter: empty }, "../../../shared/paymentProof": proof,
    "../../services/transferProofOperations": inert, "../../services/lineDiagnostics": { lineLogInput: z.any(), lineOutboxInput: z.any(), listSafeLinePushLogs: forbidden, listSafeLineOutbox: forbidden }, "../../services/shipmentFreshness": inert, "../../services/mallCore": inert, "../../services/v402CFReads": { transferReceiptInput: z.any(), claimUpdateReceiptInput: z.any(), enrichTransferReviews: forbidden, readTransferReceipt: forbidden, claimUpdateReceipt: forbidden },
    zod: { z }, "@trpc/server": require("@trpc/server"), "../../_core/trpc": trpc, "../../db": db,
    "./users": { usersRouter: empty }, "./packages": { packagesRouter: empty }, "./shipments": { shipmentsRouter: empty }, "./line": { lineBroadcastRouter: empty }, "./dataOps": { dataOpsRouter: empty }, "./finance": { financeRouter: { invoices: empty }, updateSeaFinancePayment: forbidden, autoInvoiceSeaFinancePayment: forbidden },
    "../../services/seaExpressFinancialGuard": inert, "../../services/clientFeatureFlags": { mergeClientFeatureConfig: forbidden }, "../../services/remoteDeliverySettings": { assertUnifiedRemoteSettingsWrite: (key: string) => { if (key !== "announcement" && key !== "unrelated") forbidden(); } }, "../../services/homeAnnouncement": service,
    "../../db/content": inert, "../../linePush": inert, "../../services/email": inert, "../../storage": inert, "../../services/autoInvoice": inert, "../../services/amego": inert, "../../utils/logger": inert, "./shared": { DEFAULT_DISCLAIMER_CLAUSES: [], FURNITURE_STATUS_LABELS: {}, SHIPMENT_STATUS_MESSAGES: {}, SHIPMENT_STATUS_LABELS: {} },
  }).adminRouter;
  const publicRouter = load("server/routers/public.ts", {
    "../services/logisticsTutorial": tutorialServiceForDb(db),
    zod: { z }, "@trpc/server": require("@trpc/server"), "../_core/trpc": trpc, "../db": db, "../../drizzle/schema": {}, "drizzle-orm": inert, "../services/email": inert, "../_core/sdk": inert, "../_core/cookies": inert, "@shared/const": {}, crypto: require("node:crypto"), bcryptjs: inert, "../_core/rateLimiter": inert, "../_core/env": { ENV: {} }, "../_core/staging": { isStagingMode: false }, "../services/appAuth": inert, "../services/appOAuthHandoff": inert, "../services/appleAppAuth": inert, "../services/googleAppAuth": inert, "../services/googleIdentityLogin": inert, "../services/clientFeatureFlags": inert, "../services/homeAnnouncement": service,
  }).publicRouter;
  const calculator = load("server/routers/calculator.ts", {
    zod: { z }, "@trpc/server": require("@trpc/server"), "../_core/trpc": trpc, "../db": db, "@shared/remoteAreaDetector": inert, "@shared/remoteDeliveryConfig": remote,
    "../services/remoteDeliverySettings": { loadRemoteDeliverySettings: vi.fn(async () => remote.normalizeRemoteDeliveryConfig({ zones: [] })), saveRemoteDeliverySettings: forbidden, remoteDeliveryUpdateSchema: z.any() }, "../services/pricing": pricing,
    "../../shared/customerFeeSummary": fees, "../../shared/customerFeeDocument": doc, "../services/customerPricingRules": customerRules,
    "../services/homeAnnouncement": service, "../services/remoteDeliverySelection": { remoteDeliverySelectionSchema: z.any(), resolveRemoteDeliverySelectionRate: forbidden },
  }).calculatorRouter;
  const imports: Record<string, unknown> = { "./_core/trpc": trpc, "./routers/admin": { adminRouter: admin }, "./routers/public": { publicRouter }, "./routers/calculator": { calculatorRouter: calculator } };
  for (const match of readFileSync(`${root}/server/routers.ts`, "utf8").matchAll(/import \{ (\w+) \} from "([^"]+)"/g)) if (!imports[match[2]]) imports[match[2]] = { [match[1]]: empty };
  return load("server/routers.ts", imports).appRouter;
}
beforeEach(() => { vi.clearAllMocks(); io.getSettingByKey.mockResolvedValue(null); io.upsertSetting.mockResolvedValue(undefined); io.createActivityLog.mockResolvedValue(undefined); io.getUserPermissions.mockResolvedValue([]); });
describe("V399 公告受控 AST 與穩定內容版本", () => {
  it("plain version exact 與72h邊界保留", () => {
    const a = rules.normalizeHomeAnnouncement({ enabled: true, text: "舊內容", color: "warning", imageUrl: "https://cdn.example.test/x.png" })!;
    expect(a.version).toBe(JSON.stringify({ text: "舊內容", tone: "warning", imageUrl: "https://cdn.example.test/x.png" }));
    const snooze = rules.createHomeAnnouncementSnooze(a, 100);
    expect(snooze.until).toBe(100 + 72 * 60 * 60 * 1000);
    expect(rules.shouldShowHomeAnnouncement(a, snooze, snooze.until - 1)).toBe(false);
    expect(rules.shouldShowHomeAnnouncement(a, snooze, snooze.until)).toBe(true);
  });
  it("new document canonical hash stable across raw key ordering and authoritative legacy text", () => {
    const input = fixture(); const a = service.toPublicHomeAnnouncement(input);
    const shuffled = Object.fromEntries(Object.entries(input).reverse());
    expect(service.toPublicHomeAnnouncement(shuffled)).toEqual(a);
    expect(a.contentVersion).toMatch(/^[a-f0-9]{64}$/);
    expect(a.text).toContain("保留包裹照片供核對。"); expect(a.text).not.toContain("舊備援由伺服器生成");
    expect(rules.normalizeHomeAnnouncement(a)?.version).toBe(a.contentVersion);
  });
  it.each(["title", "summary", "imageAlt", "imageCaption", "imageFallbackText", "imageUrl", "color", "size", "bold", "runColor", "text"])("%s changes hash and breaks sameversion snooze", field => {
    const original = service.toPublicHomeAnnouncement(fixture()); const changed: any = fixture();
    if (field === "size") changed.body[0].runs[0].size = 16;
    else if (field === "bold") changed.body[0].runs[0].bold = true;
    else if (field === "runColor") changed.body[0].runs[0].color = "blue";
    else if (field === "text") changed.body[0].runs[0].text += "新提醒";
    else if (field === "color") changed.color = "warning";
    else changed[field] += field === "imageUrl" ? "?v=2" : "新";
    const next = rules.normalizeHomeAnnouncement(service.toPublicHomeAnnouncement(changed))!;
    expect(next.version).not.toBe(original.contentVersion);
    expect(rules.shouldShowHomeAnnouncement(next, { version: original.contentVersion!, until: Date.now() + 999999 })).toBe(true);
  });
  it.each(["html", "css", "event", "size", "color", "version", "length", "type", "image", "metadata", "nodes"])("invalid AST %s rejected not silently stored", field => {
    const input: any = fixture();
    if (field === "html") input.body[0].runs[0].text = '<script>alert(1)</script>';
    if (field === "css") input.body[0].runs[0].style = "position:fixed";
    if (field === "event") input.body[0].onClick = "fetch()";
    if (field === "size") input.body[0].runs[0].size = 19;
    if (field === "color") input.body[0].runs[0].color = "#ff0000";
    if (field === "version") input.schemaVersion = 3;
    if (field === "length") input.body[0].runs[0].text = "字".repeat(2501);
    if (field === "type") input.body[0].type = "link";
    if (field === "image") input.imageUrl = "javascript:alert(1)";
    if (field === "metadata") input.imageFallbackText = "";
    if (field === "nodes") input.body = Array(31).fill(input.body[0]);
    expect(() => rules.validateHomeAnnouncementSetting(input)).toThrow();
    expect(service.toPublicHomeAnnouncement(input).enabled).toBe(false);
  });
  it("invalid client AST never uses a supplied hash", () => { const input = { ...fixture(), contentVersion: "a".repeat(64), body: [{ type: "html", html: "x" }] }; expect(rules.normalizeHomeAnnouncement(input)?.rich).toBeUndefined(); expect(rules.normalizeHomeAnnouncement(input)?.version).not.toBe(input.contentVersion); });
});
describe("V399 真 appRouter / admin.index.settings.upsert / 兩公開分支（每個IO全mock）", () => {
  it("actual admin validates writes and keeps exact audit actor/options; unrelated setting unchanged", async () => {
    const caller = actualRouter().createCaller({ user: { id: 42, email: "qa@example.test", role: "admin" }, req: {}, res: {} });
    await caller.admin.settings.upsert({ key: "announcement", value: fixture(), category: "display" });
    const stored = rules.validateHomeAnnouncementSetting(fixture());
    expect(io.upsertSetting).toHaveBeenCalledWith("announcement", stored, { category: "display" });
    expect(io.createActivityLog).toHaveBeenCalledWith({ action: "UPDATE_SETTING", targetId: "announcement", details: JSON.stringify(stored), userId: 42, userEmail: "qa@example.test" });
    const unrelated = { untouched: "arbitrary existing settings" }; await caller.admin.settings.upsert({ key: "unrelated", value: unrelated }); expect(io.upsertSetting).toHaveBeenLastCalledWith("unrelated", unrelated, {});
  });
  it("invalid AST at real write is BAD_REQUEST and does not write/audit", async () => {
    const caller = actualRouter().createCaller({ user: { id: 42, role: "admin" }, req: {}, res: {} });
    await expect(caller.admin.settings.upsert({ key: "announcement", value: { ...fixture(), body: [{ type: "rawHTML" }] } })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(io.upsertSetting).not.toHaveBeenCalled(); expect(io.createActivityLog).not.toHaveBeenCalled();
  });
  it.each([null, { id: 8, role: "MEMBER", email: "qa@example.test" }])("existing permission guard cannot be bypassed (%s)", async user => {
    await expect(actualRouter().createCaller({ user, req: {}, res: {} }).admin.settings.upsert({ key: "announcement", value: fixture() })).rejects.toMatchObject({ code: "FORBIDDEN" }); expect(io.upsertSetting).not.toHaveBeenCalled();
  });
  it("settings-only role passes actual path permission, no broad privilege change", async () => { io.getUserPermissions.mockResolvedValue(["settings"]); await actualRouter().createCaller({ user: { id: 8, role: "MEMBER" }, req: {}, res: {} }).admin.settings.upsert({ key: "announcement", value: fixture() }); expect(io.upsertSetting).toHaveBeenCalledOnce(); });
  it.each([false, true])("calculator.config/public.setting agree and disabled drafts sanitized (%s)", async enabled => {
    const value = { ...fixture(), enabled }; io.getSettingByKey.mockImplementation(async key => key === "announcement" ? { key, value, description: "private draft metadata", updatedAt: "ignored" } : null);
    const caller = actualRouter().createCaller({ user: null, req: {}, res: {} });
    const [config, setting] = await Promise.all([caller.calculator.config(), caller.public.setting({ key: "announcement" })]);
    expect(config.announcement).toEqual(setting.value); expect(setting).toEqual({ key: "announcement", value: service.toPublicHomeAnnouncement(value) });
    expect(JSON.stringify(setting)).not.toContain("private draft"); if (!enabled) { expect(setting.value).toEqual(rules.EMPTY_ANNOUNCEMENT); expect(JSON.stringify(setting)).not.toContain("服務時間提醒"); }
    expect(io.upsertSetting).not.toHaveBeenCalled(); expect(io.createActivityLog).not.toHaveBeenCalled();
  });
});

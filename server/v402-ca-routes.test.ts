import { tutorialServiceForDb, tutorialRules } from './v403-web-compat-test-helper';
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { z } from "zod";
import * as service from "./services/homeAnnouncement";
import * as remote from "../shared/remoteDeliveryConfig";
import * as pricing from "./services/pricing";
import * as customerPricing from "./services/customerPricingRules";
import { validateHomeAnnouncementSetting, EMPTY_ANNOUNCEMENT } from "../shared/homeAnnouncement";
import { rbnAdminRouterImports } from "./RBN-testImports";
const io = vi.hoisted(() => ({ getSettingByKey: vi.fn(), upsertSetting: vi.fn(), createActivityLog: vi.fn(), getUserPermissions: vi.fn() }));
vi.mock("/home/ubuntu/piggy-code-review/server/db.ts", () => new Proxy(io, { get(target, key) { if (key === "then") return undefined; if (key in target) return Reflect.get(target, key); return () => { throw new Error(`CA_DB_FORBIDDEN:${String(key)}`); }; } }));
import * as trpc from "./_core/trpc";
const require = createRequire(import.meta.url);
const root = "/home/ubuntu/piggy-code-review";
const forbidden = () => { throw new Error("CA_IO_FORBIDDEN"); };
const inert = new Proxy({}, { get: (_target, key) => key === "then" ? undefined : forbidden });
function load(relative: string, imports: Record<string, unknown>) {
  const module = { exports: {} as any };
  const output = ts.transpileModule(readFileSync(`${root}/${relative}`, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  runInNewContext(output, { module, exports: module.exports, console, URL, Date, process: { env: {} }, fetch: forbidden, require: (id: string) => { if (Object.hasOwn(imports, id)) return imports[id]; throw new Error(`CA_ROUTE_UNMOCKED_IMPORT:${id}`); } });
  return module.exports;
}
function actualRouter() {
  const empty = trpc.router({});
  const db = new Proxy(io, { get: (target, key) => key === "then" ? undefined : Reflect.get(target, key) ?? forbidden });
  const admin = load("server/routers/admin/index.ts", {
    "../../services/logisticsTutorial": tutorialServiceForDb(db), "../../../shared/logisticsTutorial": tutorialRules,
    zod: { z }, "@trpc/server": require("@trpc/server"), "../../_core/trpc": trpc, "../../db": db,
    "./users": { usersRouter: empty }, "./packages": { packagesRouter: empty }, "./shipments": { shipmentsRouter: empty }, "./line": { lineBroadcastRouter: empty }, "./dataOps": { dataOpsRouter: empty }, "./finance": { financeRouter: { invoices: empty }, updateSeaFinancePayment: forbidden, autoInvoiceSeaFinancePayment: forbidden },
    "../adminReconciliation": { adminReconciliationRouter: empty }, "../warehouses": { warehouseExceptionsRouter: empty }, ...rbnAdminRouterImports(forbidden),
    "../../services/seaExpressFinancialGuard": inert, "../../services/clientFeatureFlags": { mergeClientFeatureConfig: forbidden }, "../../services/remoteDeliverySettings": { assertUnifiedRemoteSettingsWrite: (key: string) => { if (key !== "announcement" && key !== "unrelated") forbidden(); } }, "../../services/homeAnnouncement": service,
    "../../db/content": inert, "../../linePush": inert, "../../services/email": inert, "../../storage": inert, "../../services/autoInvoice": inert, "../../services/amego": inert, "../../utils/logger": inert, "./shared": { DEFAULT_DISCLAIMER_CLAUSES: [], FURNITURE_STATUS_LABELS: {}, SHIPMENT_STATUS_MESSAGES: {}, SHIPMENT_STATUS_LABELS: {} },
  }).adminRouter;
  const publicRouter = load("server/routers/public.ts", {
    "../services/logisticsTutorial": tutorialServiceForDb(db),
    zod: { z }, "@trpc/server": require("@trpc/server"), "../_core/trpc": trpc, "../db": db, "../../drizzle/schema": {}, "drizzle-orm": inert, "../services/email": inert, "../_core/sdk": inert, "../_core/cookies": inert, "@shared/const": {}, crypto: require("node:crypto"), bcryptjs: inert, "../_core/rateLimiter": inert, "../_core/env": { ENV: {} }, "../_core/staging": { isStagingMode: false }, "../services/appAuth": inert, "../services/appOAuthHandoff": inert, "../services/appleAppAuth": inert, "../services/googleAppAuth": inert, "../services/googleIdentityLogin": inert, "../services/clientFeatureFlags": inert, "../services/homeAnnouncement": service,
  }).publicRouter;
  const calculator = load("server/routers/calculator.ts", {
    zod: { z }, "@trpc/server": require("@trpc/server"), "../_core/trpc": trpc, "../db": db, "@shared/remoteAreaDetector": inert, "@shared/remoteDeliveryConfig": remote,
    "../services/remoteDeliverySettings": { loadRemoteDeliverySettings: vi.fn(async () => remote.normalizeRemoteDeliveryConfig({ zones: [] }, {})), saveRemoteDeliverySettings: forbidden, remoteDeliveryUpdateSchema: z.any() }, "../services/pricing": pricing,
    "../services/homeAnnouncement": service, "../services/remoteDeliverySelection": { remoteDeliverySelectionSchema: z.any(), resolveRemoteDeliverySelectionRate: forbidden },
    "../../shared/customerFeeSummary": inert, "../../shared/customerFeeDocument": inert, "../services/customerPricingRules": customerPricing,
  }).calculatorRouter;
  return trpc.router({ admin, public: publicRouter, calculator });
}
const plain = () => ({ enabled: true, text: "本機公告測試", color: "info", imageUrl: "" });
const rich = () => ({ ...plain(), schemaVersion: 2, title: "本機服務說明", summary: "短摘要", body: [{ type: "paragraph", runs: [{ text: "原正文", size: 18, bold: false, color: "neutral" }] }], imageAlt: "", imageCaption: "", imageFallbackText: "" });
// VM-loaded router lacks compile-time exports; only test boundary gets dynamic type.
const caller = (user: any = { id: 42, role: "admin", email: "qa@example.test" }): any => actualRouter().createCaller({ user, req: {} as any, res: {} as any });
beforeEach(() => { vi.clearAllMocks(); io.getSettingByKey.mockResolvedValue(null); io.upsertSetting.mockResolvedValue(undefined); io.createActivityLog.mockResolvedValue(undefined); io.getUserPermissions.mockResolvedValue([]); });
describe("CA actual current admin/public/calculator routes; no real DB/provider", () => {
  it.each(["general", "important", "action"] as const)("actual settings.upsert validates/stores/audits %s with original key and actor", async importance => {
    const input = { ...rich(), importance, ...(importance === "action" ? { actionKind: "support" } : { actionKind: "none" }) };
    await expect(caller().admin.settings.upsert({ key: "announcement", value: input, category: "display" })).resolves.toEqual({ success: true });
    const stored = validateHomeAnnouncementSetting(input);
    expect(io.upsertSetting).toHaveBeenCalledWith("announcement", stored, { category: "display" });
    expect(io.createActivityLog).toHaveBeenCalledWith({ action: "UPDATE_SETTING", targetId: "announcement", details: JSON.stringify(stored), userId: 42, userEmail: "qa@example.test" });
    expect(io.upsertSetting).toHaveBeenCalledOnce(); expect(io.createActivityLog).toHaveBeenCalledOnce();
  });
  it.each([plain, rich])("both existing editors' plain/RTE payloads remain accepted", async fixture => {
    await caller().admin.settings.upsert({ key: "announcement", value: fixture() });
    expect(io.upsertSetting).toHaveBeenCalledWith("announcement", validateHomeAnnouncementSetting(fixture()), {});
  });
  it.each(["payment", "https://external.test", "none"])("actual write rejects invalid actionKind=%s without any write/audit", async actionKind => {
    await expect(caller().admin.settings.upsert({ key: "announcement", value: { ...rich(), importance: "action", actionKind } })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(io.upsertSetting).not.toHaveBeenCalled(); expect(io.createActivityLog).not.toHaveBeenCalled();
  });
  it("unrelated setting is untouched", async () => {
    const value = { existing: "unrelated" }; await caller().admin.settings.upsert({ key: "unrelated", value });
    expect(io.upsertSetting).toHaveBeenCalledWith("unrelated", value, {});
  });
  it.each([null, { id: 8, role: "MEMBER" }])("existing unauth/member guard remains closed (%j)", async user => {
    await expect(caller(user).admin.settings.upsert({ key: "announcement", value: plain() })).rejects.toMatchObject({ code: "FORBIDDEN" }); expect(io.upsertSetting).not.toHaveBeenCalled();
  });
  it("original settings permission accepts but unrelated permission rejects", async () => {
    io.getUserPermissions.mockResolvedValueOnce(["settings"]);
    await caller({ id: 8, role: "MEMBER" }).admin.settings.upsert({ key: "announcement", value: plain() });
    expect(io.upsertSetting).toHaveBeenCalledOnce(); io.upsertSetting.mockClear(); io.getUserPermissions.mockResolvedValueOnce(["users"]);
    await expect(caller({ id: 8, role: "MEMBER" }).admin.settings.upsert({ key: "announcement", value: plain() })).rejects.toMatchObject({ code: "FORBIDDEN" }); expect(io.upsertSetting).not.toHaveBeenCalled();
  });
  it("storage failure rejects actual write (no false success/receipt) and no audit", async () => {
    io.upsertSetting.mockRejectedValueOnce(new Error("LOCAL_DB_BOUNDARY_ERROR"));
    await expect(caller().admin.settings.upsert({ key: "announcement", value: plain() })).rejects.toThrow(); expect(io.createActivityLog).not.toHaveBeenCalled();
  });
  it("post-write audit failure is rejected, not fabricated APPLIED; caller must only GET", async () => {
    io.createActivityLog.mockRejectedValueOnce(new Error("LOCAL_AUDIT_BOUNDARY_ERROR"));
    await expect(caller().admin.settings.upsert({ key: "announcement", value: plain() })).rejects.toThrow(); expect(io.upsertSetting).toHaveBeenCalledOnce();
    io.getSettingByKey.mockResolvedValueOnce({ key: "announcement", value: plain() });
    expect(await caller().admin.settings.get({ key: "announcement" })).toEqual({ key: "announcement", value: plain() }); expect(io.upsertSetting).toHaveBeenCalledOnce();
  });
  it.each([
    { ...rich(), importance: "action", actionKind: "service_info" },
    { ...rich(), importance: "important", actionKind: "none" },
    { ...rich(), enabled: false },
    { ...rich(), startsAt: "2099-01-01T00:00:00Z" },
    { ...rich(), endsAt: "2000-01-01T00:00:00Z" },
  ])("calculator.config/public.setting return same allowlisted metadata (%j)", async value => {
    io.getSettingByKey.mockImplementation(async key => key === "announcement" ? { key, value, description: "private draft metadata", updatedAt: "ignored" } : null);
    const c = caller(null); const [config, setting] = await Promise.all([c.calculator.config(), c.public.setting({ key: "announcement" })]);
    expect(config.announcement).toEqual(setting.value);
    expect(setting).toEqual({ key: "announcement", value: service.toPublicHomeAnnouncement(value) });
    expect(JSON.stringify(setting)).not.toContain("private draft metadata");
    if (!service.toPublicHomeAnnouncement(value).enabled) expect(setting.value).toEqual(EMPTY_ANNOUNCEMENT);
    expect(io.upsertSetting).not.toHaveBeenCalled(); expect(io.createActivityLog).not.toHaveBeenCalled();
  });
});

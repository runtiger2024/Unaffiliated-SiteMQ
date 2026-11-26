import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import { z } from "zod";
import * as helper from "../shared/adminReferralSettings";
import { trustedV414OperationRejection } from "./services/v414OperationRejection";

const root = resolve(import.meta.dirname, "..");
function load(relative: string, imports: Record<string, unknown>) {
  const module = { exports: {} as any };
  const code = ts.transpileModule(readFileSync(resolve(root, relative), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  runInNewContext(code, { module, exports: module.exports, URL, Date, console, setInterval: () => 0,
    require: (name: string) => {
      if (!Object.hasOwn(imports, name)) throw Error(`UNMODELED_IMPORT_FORBIDDEN:${name}`);
      return imports[name];
    },
  });
  return module.exports;
}
const historic = {
  memberNoPrefix: "RP", memberNoStart: 1079241, defaultLevel: "NORMAL",
  enableReferral: true, referrerPoints: "10.99", refereePoints: 50,
  pointsPerShipment: 10, maxMonthlyReferralPoints: 1000, monthlyMaxPoints: 80,
  version: 7, unrelated: { preserve: true },
};

function fixture(existing: unknown = historic, role = "admin", permissions: string[] = []) {
  const getSettingByKey = vi.fn(async () => ({ value: existing }));
  const upsertSetting = vi.fn(async () => undefined);
  const createActivityLog = vi.fn(async () => undefined);
  const getUserPermissions = vi.fn(async () => permissions);
  const db = { getSettingByKey, upsertSetting, createActivityLog, getUserPermissions };
  const rate = load("server/_core/rateLimiter.ts", {});
  const trpc = load("server/_core/trpc.ts", {
    "@shared/const": { UNAUTHED_ERR_MSG: "登入", NOT_ADMIN_ERR_MSG: "權限" },
    "@trpc/server": { initTRPC, TRPCError }, superjson, "./env": { ENV: {} }, "./rateLimiter": rate,
    "../services/v414OperationRejection": { trustedV414OperationRejection }, "../db": db,
  });
  // Load the real added procedures; their unrelated persistence must never run here.
  const starBossFeatures = load("server/routers/admin/starBossFeatures.ts", {
    zod: { z }, "@trpc/server": { TRPCError }, "../../_core/trpc": trpc,
    "../../services/adminStarBossFeatures": {
      readStarBossFeatures: () => { throw Error("UNRELATED_STAR_BOSS_READ_FORBIDDEN"); },
      saveStarBossFeatures: () => { throw Error("UNRELATED_STAR_BOSS_WRITE_FORBIDDEN"); },
    },
  });
  const content = load("server/routers/admin/content.ts", {
    zod: { z }, "@trpc/server": { TRPCError }, "../../_core/trpc": trpc,
    "./starBossFeatures": starBossFeatures,
    "../../linePush": {}, "../../services/email": {}, "../../storage": {},
    "../../db": db, "../../utils/logger": {}, "./shared": {},
    "../../services/clientFeatureFlags": { mergeClientFeatureConfig: (_old: unknown, value: unknown) => value },
    "../../services/homeAnnouncement": { normalizeStoredHomeAnnouncement: (value: unknown) => value },
    "../../services/remoteDeliverySettings": { assertUnifiedRemoteSettingsWrite: () => undefined },
    "../../../shared/logisticsTutorial": { LOGISTICS_TUTORIAL_KEY: "logistics_tutorial" },
    "../../services/logisticsTutorial": {}, "../../../shared/adminReferralSettings": helper,
    "../../services/transportProtectionAdminItems": {
      adminShipmentServiceItems: () => { throw Error("UNRELATED_TRANSPORT_SERVICE_CALL_FORBIDDEN"); },
      assertFixedServiceItemWrite: () => { throw Error("UNRELATED_TRANSPORT_SERVICE_CALL_FORBIDDEN"); },
    },
  }).contentRouter;
  const app = trpc.router({ admin: content });
  const caller = app.createCaller({ user: role === "anonymous" ? null : { id: 88, role, email: "offline@example.test" }, req: { headers: {} }, res: {} });
  return { caller, getSettingByKey, upsertSetting, createActivityLog };
}

describe("existing referral admin control: exact source and fail closed draft", () => {
  it.each([undefined, null, "{", "null", "[]", [], false, "true"])("missing/malformed %s has no open flag or reward defaults", value => {
    const result = helper.readAdminMemberSettings(value);
    expect(result.stored).toBeNull();
    expect(result.draft.enableReferral).toBe(false);
    expect(result.draft.referrerPoints).toBe("");
    expect(result.draft.refereePoints).toBe("");
    expect(() => helper.buildAdminMemberSettings(result.stored, result.draft)).toThrow();
  });
  it.each([undefined, false, null, "true", "false", 1, 0, {}, []])("non-exact-true flag %s cannot display open", flag => {
    expect(helper.readAdminMemberSettings({ enableReferral: flag }).draft.enableReferral).toBe(false);
  });
  it("reads JSON without aliasing either monthly cap", () => {
    const result = helper.readAdminMemberSettings(JSON.stringify(historic));
    expect(result.draft).toMatchObject({ enableReferral: true, referrerPoints: "10.99", maxMonthlyReferralPoints: "1000", monthlyMaxPoints: "80" });
  });
  it("OFF preserves fractional legacy values, version, unknown fields and both caps exactly", () => {
    const { stored, draft } = helper.readAdminMemberSettings(historic);
    const result = helper.buildAdminMemberSettings(stored, { ...draft, enableReferral: false });
    expect(result).toEqual({ ...historic, enableReferral: false });
    expect(historic.enableReferral).toBe(true);
  });
  it("missing reward fields remain missing, without 100/50/10/1000 defaults", () => {
    const { stored, draft } = helper.readAdminMemberSettings({ version: 2 });
    expect(helper.buildAdminMemberSettings(stored, draft)).toEqual({ version: 2, enableReferral: false });
  });
  it("updates only the edited cap and retains the display cap", () => {
    const { stored, draft } = helper.readAdminMemberSettings(historic);
    expect(helper.buildAdminMemberSettings(stored, { ...draft, monthlyMaxPoints: "0" })).toEqual({ ...historic, monthlyMaxPoints: 0 });
  });
  it.each(["", " ", "-1", "1.5", "1e3", "NaN", "Infinity", "9007199254740992", null, NaN, Infinity, -1, 0.1])("rejects changed invalid integer %s", value => {
    expect(() => helper.adminReferralInteger(value, "referrerPoints")).toThrow();
  });
  it.each(["0", "123", 0, 123])("accepts explicit nonnegative integer %s", value => {
    expect(helper.adminReferralInteger(value, "points")).toBe(Number(value));
  });
  it("new ON is explicit and cannot silently accept a fractional old reward", () => {
    const { stored, draft } = helper.readAdminMemberSettings({ ...historic, enableReferral: false });
    expect(() => helper.buildAdminMemberSettings(stored, { ...draft, enableReferral: true })).toThrow();
    expect(helper.buildAdminMemberSettings(stored, { ...draft, enableReferral: true, referrerPoints: "10" }).enableReferral).toBe(true);
  });
  it("cannot delete a previously configured reward by clearing its input", () => {
    const { stored, draft } = helper.readAdminMemberSettings(historic);
    expect(() => helper.buildAdminMemberSettings(stored, { ...draft, refereePoints: "" })).toThrow();
  });
});

describe("actual admin.settings.upsert: isolated API validation and permissions", () => {
  it("OFF merges untouched legacy settings and preserves options/audit", async () => {
    const h = fixture();
    await expect(h.caller.admin.settings.upsert({ key: "member_config", value: { enableReferral: false }, category: "member", group: "existing" })).resolves.toEqual({ success: true });
    expect(h.getSettingByKey).toHaveBeenCalledWith("member_config");
    expect(h.upsertSetting).toHaveBeenCalledWith("member_config", { ...historic, enableReferral: false }, { category: "member", group: "existing" });
    expect(h.createActivityLog).toHaveBeenCalledWith(expect.objectContaining({ action: "UPDATE_SETTING", targetId: "member_config", userId: 88 }));
  });
  for (const field of helper.ADMIN_REFERRAL_POINT_FIELDS) {
    it.each([-1, 1.5, "", null, "1e3"])(`rejects invalid ${field} %s before upsert or audit`, async value => {
      const h = fixture();
      await expect(h.caller.admin.settings.upsert({ key: "member_config", value: { [field]: value } })).rejects.toMatchObject({ code: "BAD_REQUEST" });
      expect(h.upsertSetting).not.toHaveBeenCalled(); expect(h.createActivityLog).not.toHaveBeenCalled();
    });
  }
  it.each(["true", 1, null])("rejects nonboolean ON/OFF %s", async enableReferral => {
    const h = fixture();
    await expect(h.caller.admin.settings.upsert({ key: "member_config", value: { enableReferral } })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(h.upsertSetting).not.toHaveBeenCalled();
  });
  it("new ON rejects legacy fractional rewards but OFF still works", async () => {
    const h = fixture({ ...historic, enableReferral: false });
    await expect(h.caller.admin.settings.upsert({ key: "member_config", value: { enableReferral: true } })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(h.upsertSetting).not.toHaveBeenCalled();
  });
  it("actual integer edits do not touch reward_config or other member fields", async () => {
    const h = fixture();
    await h.caller.admin.settings.upsert({ key: "member_config", value: { refereePoints: 0, monthlyMaxPoints: 60 } });
    expect(h.upsertSetting).toHaveBeenCalledWith("member_config", { ...historic, refereePoints: 0, monthlyMaxPoints: 60 }, {});
    expect(h.upsertSetting).toHaveBeenCalledTimes(1);
  });
  it("unrelated settings upsert remains untouched", async () => {
    const h = fixture();
    await h.caller.admin.settings.upsert({ key: "company_info", value: { companyName: "OFFLINE" }, category: "company" });
    expect(h.getSettingByKey).not.toHaveBeenCalled();
    expect(h.upsertSetting).toHaveBeenCalledWith("company_info", { companyName: "OFFLINE" }, { category: "company" });
  });
  it.each(["anonymous", "user"])("%s without permission cannot read or write settings", async role => {
    const h = fixture(historic, role);
    await expect(h.caller.admin.settings.upsert({ key: "member_config", value: { enableReferral: false } })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(h.getSettingByKey).not.toHaveBeenCalled(); expect(h.upsertSetting).not.toHaveBeenCalled();
  });
  it("existing settings permission can still turn OFF", async () => {
    const h = fixture(historic, "user", ["settings"]);
    await h.caller.admin.settings.upsert({ key: "member_config", value: { enableReferral: false } });
    expect(h.upsertSetting).toHaveBeenCalledTimes(1);
  });
});

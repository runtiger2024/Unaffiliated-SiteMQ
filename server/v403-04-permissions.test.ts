import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { createRequire } from "node:module";
import ts from "typescript";
import { z } from "zod";
import { DEFAULT_LOGISTICS_TUTORIAL, LOGISTICS_TUTORIAL_KEY } from "../shared/logisticsTutorial";
const h = vi.hoisted(() => ({ permissions: vi.fn(), read: vi.fn(), save: vi.fn(), audit: vi.fn() }));
vi.mock("./db", () => ({ getUserPermissions: (...args: any[]) => h.permissions(...args) }));
vi.mock("./_core/env", () => ({ ENV: {} }));
import * as core from "./_core/trpc";
const require = createRequire(import.meta.url);
// Execute the actual settings router AST, with only unrelated settings IO replaced.
function productionProperty(file: string, property: string) {
  const source = readFileSync(new URL(file, import.meta.url), "utf8");
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  let found = "";
  function walk(node: ts.Node) { if (ts.isPropertyAssignment(node) && node.name.getText(sf) === property && !found) found = node.initializer.getText(sf); ts.forEachChild(node, walk); }
  walk(sf); if (!found) throw new Error("MISSING_PRODUCTION_PROPERTY");
  return ts.transpileModule(`module.exports = ${found};`, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
}
function fixture() {
  const module = { exports: {} as any };
  const forbidden = () => { throw new Error("UNRELATED_SETTING_IO_FORBIDDEN"); };
  runInNewContext(productionProperty("./routers/admin/index.ts", "settings"), {
    module, z, ...core, TRPCError: require("@trpc/server").TRPCError, LOGISTICS_TUTORIAL_KEY,
    readLogisticsTutorial: h.read, saveLogisticsTutorial: h.save, createActivityLog: h.audit,
    listSettings: forbidden, getSettingByKey: forbidden, upsertSetting: forbidden,
    Date, JSON, Error,
  });
  const root = core.router({ admin: core.router({ settings: module.exports }) });
  return (role = "user", id = 4) => root.createCaller({ user: { id, role, email: null }, req: {}, res: {} } as any).admin.settings;
}
beforeEach(() => { vi.clearAllMocks(); h.permissions.mockResolvedValue([]); h.read.mockResolvedValue(DEFAULT_LOGISTICS_TUTORIAL); h.save.mockResolvedValue(DEFAULT_LOGISTICS_TUTORIAL); h.audit.mockResolvedValue(undefined); });
describe("V403-04 正式設定路由與既有權限", () => {
  it.each([{ permissions: [] }, { permissions: ["packages"] }, { permissions: ["news"] }, { permissions: ["logs"] }, { permissions: ["warehouse_scan"] }])("非設定職務不得讀寫教學 $permissions", async ({ permissions }) => { h.permissions.mockResolvedValue(permissions); const api = fixture()(); await expect(api.get({ key: LOGISTICS_TUTORIAL_KEY })).rejects.toMatchObject({ code: "FORBIDDEN" }); await expect(api.upsert({ key: LOGISTICS_TUTORIAL_KEY, value: DEFAULT_LOGISTICS_TUTORIAL })).rejects.toMatchObject({ code: "FORBIDDEN" }); expect(h.read).not.toHaveBeenCalled(); expect(h.save).not.toHaveBeenCalled(); });
  it.each([["user", ["settings"]], ["user", ["super_admin"]], ["admin", []]])("現有允許角色 %s %j 維持可用且只有同一鍵", async (role, permissions) => { h.permissions.mockResolvedValue(permissions); const api = fixture()(role as string); expect(await api.get({ key: LOGISTICS_TUTORIAL_KEY })).toEqual({ key: LOGISTICS_TUTORIAL_KEY, value: DEFAULT_LOGISTICS_TUTORIAL }); expect(await api.upsert({ key: LOGISTICS_TUTORIAL_KEY, value: DEFAULT_LOGISTICS_TUTORIAL })).toEqual({ success: true }); expect(h.save).toHaveBeenCalledWith(DEFAULT_LOGISTICS_TUTORIAL); expect(h.audit).toHaveBeenCalledWith(expect.objectContaining({ targetId: LOGISTICS_TUTORIAL_KEY, userId: 4 })); });
  it("服務失敗不回 success", async () => { h.permissions.mockResolvedValue(["settings"]); h.save.mockRejectedValueOnce(new Error("LOCAL_FAILED")); await expect(fixture()().upsert({ key: LOGISTICS_TUTORIAL_KEY, value: DEFAULT_LOGISTICS_TUTORIAL })).rejects.toThrow("LOCAL_FAILED"); expect(h.audit).not.toHaveBeenCalled(); });
  it("公開路由直接共用同一 reader 不讀其他設定", async () => { const module = { exports: {} as any }; runInNewContext(productionProperty("./routers/public.ts", "logisticsTutorial"), { module, publicProcedure: core.publicProcedure, readLogisticsTutorial: h.read }); const api = core.router({ logisticsTutorial: module.exports }).createCaller({ user: null, req: {}, res: {} } as any); expect(await api.logisticsTutorial()).toEqual(DEFAULT_LOGISTICS_TUTORIAL); expect(h.read).toHaveBeenCalledOnce(); expect(h.save).not.toHaveBeenCalled(); });
});

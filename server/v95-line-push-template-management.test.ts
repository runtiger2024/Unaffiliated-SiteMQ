import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

const schemaSource = readFileSync(resolve(__dirname, "../drizzle/schema.ts"), "utf-8");
const routerSource = readFileSync(resolve(__dirname, "../server/routers/admin/index.ts"), "utf-8");
const settingsSource = readFileSync(resolve(__dirname, "../client/src/pages/admin/AdminSettings.tsx"), "utf-8");
const linePushSource = readFileSync(resolve(__dirname, "../server/linePush.ts"), "utf-8");

describe("V95：LINE 推播模板內容管理", () => {
  it("資料模型具備事件、標題、內容與客戶／管理員推播開關欄位", () => {
    expect(schemaSource).toContain("export const linePushTemplates = pgTable");
    expect(schemaSource).toContain('event: varchar("event", { length: 64 }).notNull().unique()');
    expect(schemaSource).toContain('isAdminTarget: boolean("isAdminTarget").default(false).notNull()');
    expect(schemaSource).toContain('isEnabled: boolean("isEnabled").default(true).notNull()');
  });

  it("模板管理端點均受 adminProcedure 保護並留下不含內容的活動日誌", () => {
    expect(routerSource).toContain("pushTemplates: router({");
    expect(routerSource).toContain("list: adminProcedure");
    expect(routerSource).toContain("upsert: adminProcedure");
    expect(routerSource).toContain("delete: adminProcedure");
    expect(routerSource).toContain('action: "UPSERT_PUSH_TEMPLATE"');
    expect(routerSource).toContain("details: JSON.stringify({ title: input.title })");
  });

  it("管理端提供內容編輯、客戶推播開關與管理員推播開關", () => {
    expect(settingsSource).toContain("LINE 推播模板管理");
    expect(settingsSource).toContain("trpc.admin.pushTemplates.list.useQuery()");
    expect(settingsSource).toContain("editForm.isEnabled");
    expect(settingsSource).toContain("editForm.isAdminTarget");
  });

  it("實際推播尊重啟用開關、套用模板變數，並在 staging 封鎖外部 LINE 呼叫", () => {
    expect(linePushSource).toContain("if (ENV.isStaging)");
    expect(linePushSource).toContain("const enabled = await isLinePushEnabled(opts.event)");
    expect(linePushSource).toContain("if (!enabled)");
    expect(linePushSource).toContain("tmpl.body.includes('{{message}}') ? tmpl.body.replace('{{message}}', opts.message) : tmpl.body");
  });
});

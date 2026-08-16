import { describe, expect, it } from "vitest";
import fs from "node:fs";
describe("V136 LINE 推播事件開關", () => { const service = fs.readFileSync("server/linePush.ts", "utf8"); const router = fs.readFileSync("server/routers/admin/content.ts", "utf8"); it("停用模板會阻擋實際推播", () => { expect(service).toContain("tmpl.isEnabled === false"); expect(service).toContain('status: "disabled"'); }); it("管理端列出全部預設事件", () => { expect(router).toContain("Object.keys(DEFAULT_PUSH_SETTINGS)"); expect(router).toContain("PUSH_EVENT_LABELS"); }); });

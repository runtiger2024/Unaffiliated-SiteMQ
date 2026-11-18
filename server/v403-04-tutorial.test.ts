import { beforeEach, describe, expect, it, vi } from "vitest";
const h = vi.hoisted(() => ({ db: null as any, value: undefined as unknown, failRead: false, failWrite: false, receipt: true, write: vi.fn() }));
vi.mock("./db", () => ({ getDb: async () => h.db }));
import { readLogisticsTutorial, saveLogisticsTutorial } from "./services/logisticsTutorial";
import { DEFAULT_LOGISTICS_TUTORIAL as defaults, isSafeTutorialUrl, logisticsTutorialSchema, parseLogisticsTutorial, LOGISTICS_TUTORIAL_KEY } from "../shared/logisticsTutorial";
beforeEach(() => {
  h.value = undefined; h.failRead = false; h.failWrite = false; h.receipt = true; h.write.mockReset();
  h.db = {
    select: () => ({ from: () => ({ where: () => ({ limit: async () => { if (h.failRead) throw new Error("READ_FAILED"); return h.value === undefined ? [] : [{ value: h.value }]; } }) }) }),
    insert: () => ({ values: (row: any) => ({ onConflictDoUpdate: () => ({ returning: async () => { if (h.failWrite) throw new Error("WRITE_FAILED"); h.write(row); h.value = row.value; return h.receipt ? [{ key: row.key }] : []; } }) }) }),
  };
});
describe("V403-04 共用物流教學持久設定", () => {
  it("只有不存在的設定才回 V402 預設四步，不自動寫入", async () => { expect(await readLogisticsTutorial()).toEqual(defaults); expect(h.write).not.toHaveBeenCalled(); });
  it("單一鍵保存排序、標題、多段、連結、圖片，可讀回且不改進度模型", async () => {
    const value = { ...defaults, title: "使用物流教學", sections: [...defaults.sections].reverse().concat([{ ...defaults.sections[0], id: "extra", title: "補充", linkUrl: "https://example.com/guide", imageUrl: "https://example.com/image.png" }]) };
    expect(await saveLogisticsTutorial(value)).toEqual(value); expect(h.write.mock.calls[0][0].key).toBe(LOGISTICS_TUTORIAL_KEY); expect(await readLogisticsTutorial()).toEqual(value);
  });
  it("舊 JSON 字串與可選欄位缺少可讀；未知欄位不洩漏至公開 DTO", async () => { h.value = JSON.stringify({ title: "舊教學", sections: [{ id: "old", step: 1, title: "舊段落", description: "舊說明", privateNote: "not public" }], privateField: "not public" }); expect(await readLogisticsTutorial()).toEqual({ schemaVersion: 1, title: "舊教學", description: "", sections: [{ id: "old", step: 1, title: "舊段落", description: "舊說明", linkUrl: "", imageUrl: "" }] }); });
  it("DB不可用不當作空教學，也不假保存", async () => { h.db = null; await expect(readLogisticsTutorial()).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" }); await expect(saveLogisticsTutorial(defaults)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" }); expect(h.write).not.toHaveBeenCalled(); });
  it("讀寫錯誤保留 reject；無持久確認不成功", async () => { h.failRead = true; await expect(readLogisticsTutorial()).rejects.toThrow("READ_FAILED"); h.failWrite = true; await expect(saveLogisticsTutorial(defaults)).rejects.toThrow("WRITE_FAILED"); h.failWrite = false; h.receipt = false; await expect(saveLogisticsTutorial(defaults)).rejects.toThrow("尚未確認"); });
  it("壞資料不退回假預設，明確空段落可保存", async () => { h.value = "{"; await expect(readLogisticsTutorial()).rejects.toThrow("格式待確認"); await expect(saveLogisticsTutorial({ ...defaults, sections: [] })).resolves.toMatchObject({ sections: [] }); });
  it.each(["javascript:alert(1)", "JaVaScRiPt:alert(1)", "java\nscript:alert(1)", "data:image/svg+xml,test", "file:///test", "//evil.test", "/guide", "https://user:pass@example.com", "https://example.com\\evil", "https://exa mple.com"])('拒絕不安全連結與圖片 %s', async bad => {
    expect(isSafeTutorialUrl(bad)).toBe(false); await expect(saveLogisticsTutorial({ ...defaults, sections: [{ ...defaults.sections[0], linkUrl: bad }] })).rejects.toMatchObject({ code: "BAD_REQUEST" }); await expect(saveLogisticsTutorial({ ...defaults, sections: [{ ...defaults.sections[0], imageUrl: bad }] })).rejects.toMatchObject({ code: "BAD_REQUEST" }); expect(h.write).not.toHaveBeenCalled();
  });
  it("允許 http(s)，限制重複ID與長度；parse無資料獨立複本不污染預設", () => { expect(isSafeTutorialUrl("https://example.com/guide?a=1#step")).toBe(true); expect(isSafeTutorialUrl("http://example.com/image.png")).toBe(true); expect(logisticsTutorialSchema.safeParse({ ...defaults, sections: [defaults.sections[0], defaults.sections[0]] }).success).toBe(false); expect(logisticsTutorialSchema.safeParse({ ...defaults, title: "x".repeat(121) }).success).toBe(false); const clone = parseLogisticsTutorial(null); clone.sections[0].title = "modified"; expect(defaults.sections[0].title).not.toBe("modified"); });
});

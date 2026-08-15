import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

const adminSource = readFileSync(resolve(__dirname, "../server/routers/admin/index.ts"), "utf-8");
const lineSource = readFileSync(resolve(__dirname, "../server/routers/admin/line.ts"), "utf-8");

describe("V95：管理端關鍵內容寫入活動日誌覆蓋", () => {
  it("為新聞、FAQ、靜態內容與服務項目建立管理員責任紀錄", () => {
    for (const action of [
      "CREATE_NEWS",
      "UPDATE_NEWS",
      "DELETE_NEWS",
      "CREATE_FAQ",
      "UPDATE_FAQ",
      "DELETE_FAQ",
      "UPSERT_STATIC_CONTENT",
      "CREATE_SERVICE_ITEM",
      "UPDATE_SERVICE_ITEM",
    ]) {
      expect(adminSource).toContain(`action: ${action.includes("input.id") ? action : `"${action}"`}`.replace('action: "CREATE_FAQ"', 'action: input.id ? "UPDATE_FAQ" : "CREATE_FAQ"').replace('action: "UPDATE_FAQ"', 'action: input.id ? "UPDATE_FAQ" : "CREATE_FAQ"').replace('action: "CREATE_SERVICE_ITEM"', 'action: input.id ? "UPDATE_SERVICE_ITEM" : "CREATE_SERVICE_ITEM"').replace('action: "UPDATE_SERVICE_ITEM"', 'action: input.id ? "UPDATE_SERVICE_ITEM" : "CREATE_SERVICE_ITEM"'));
    }
  });

  it("為 LINE 廣播建立、更新與刪除建立活動日誌", () => {
    expect(lineSource).toContain('action: "CREATE_LINE_BROADCAST"');
    expect(lineSource).toContain('action: "UPDATE_LINE_BROADCAST"');
    expect(lineSource).toContain('action: "DELETE_LINE_BROADCAST"');
  });

  it("活動日誌僅保存安全的中繼資料，不保存新聞正文、FAQ 回答或廣播訊息", () => {
    expect(adminSource).toContain("updatedFields: Object.keys(data)");
    expect(adminSource).not.toContain("details: JSON.stringify({ content:");
    expect(adminSource).not.toContain("details: JSON.stringify({ answer:");
    expect(lineSource).toContain("hasImage: Boolean(input.imageUrl)");
    expect(lineSource).not.toContain('details: JSON.stringify(input), userId: ctx.user.id');
    expect(lineSource).not.toContain("details: JSON.stringify({ message:");
  });
});

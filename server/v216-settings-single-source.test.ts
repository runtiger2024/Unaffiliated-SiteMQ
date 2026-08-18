import { describe, expect, it } from "vitest";
import fs from "node:fs";

describe("V216 設定單一來源與內容安全保留", () => {
  const staticContent = fs.readFileSync("/home/ubuntu/piggy-code-review/client/src/pages/admin/AdminStaticContent.tsx", "utf8");
  const settings = fs.readFileSync("/home/ubuntu/piggy-code-review/client/src/pages/admin/AdminSettings.tsx", "utf8");
  const appApi = fs.readFileSync("/home/ubuntu/piggy-code-review/server/appApiRoute.ts", "utf8");
  const mobileHome = fs.readFileSync("/home/ubuntu/piggy-mobile/app/index.tsx", "utf8");
  const notesRouter = fs.readFileSync("/home/ubuntu/piggy-code-review/server/routers/notes.ts", "utf8");

  it("移除重複的靜態倉庫地址編輯，並指引管理員至系統設定", () => {
    expect(staticContent).not.toContain('key: "warehouse_address"');
    expect(staticContent).toContain("系統設定／倉庫收件資訊");
    expect(staticContent).toContain('href="/admin/settings"');
  });

  it("保留 bank_info 與 warehouse_info 作為可同步讀取的正式設定來源", () => {
    expect(settings).toContain("warehouseInfo");
    expect(settings).toContain('saveSection("warehouse_info"');
    expect(appApi).toContain('getSettingByKey("bank_info")');
    expect(mobileHome).toContain("warehouse.address");
  });

  it("不移除受內容安全控管的筆記功能", () => {
    expect(notesRouter).toContain('from "../db/content"');
    expect(notesRouter).toContain("blockUser");
    expect(notesRouter).toContain("report");
  });
});

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const read = (path: string) => readFileSync(resolve(here, path), "utf8");

describe("V370：首頁公告跨平台單一資料來源", () => {
  it("網頁管理端的公告管理會以 announcement 設定寫入正式設定服務", () => {
    const settings = read("../client/src/pages/admin/AdminSettings.tsx");
    expect(settings).toContain('TabsTrigger value="announcement"');
    expect(settings).toContain("首頁公告");
    expect(settings).toContain('saveSection("announcement", announcement, "display")');
  });

  it("網站首頁與公開 calculator.config 共同讀取 announcement 設定", () => {
    const calculator = read("./routers/calculator.ts");
    const home = read("../client/src/pages/Home.tsx");
    expect(calculator).toContain('getSettingByKey("announcement")');
    expect(calculator).toContain("announcement: toPublicHomeAnnouncement(announcementSetting?.value)");
    expect(home).toContain("config?.announcement?.enabled");
  });
});

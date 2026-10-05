import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  normalizeStoredHomeAnnouncement,
  toPublicHomeAnnouncement,
} from "./services/homeAnnouncement";

const here = dirname(fileURLToPath(import.meta.url));
const read = (path: string) => readFileSync(resolve(here, path), "utf8");

describe("V375：首頁公告圖片跨平台單一來源", () => {
  it("保留啟用公告的 HTTPS 圖片，並拒絕非 HTTPS 或無內容公告", () => {
    expect(normalizeStoredHomeAnnouncement({
      enabled: true,
      text: "倉庫休假公告",
      color: "warning",
      imageUrl: " https://cdn.example.com/notice.png ",
    })).toEqual({
      enabled: true,
      text: "倉庫休假公告",
      color: "warning",
      imageUrl: "https://cdn.example.com/notice.png",
    });

    expect(toPublicHomeAnnouncement({ enabled: true, text: "", imageUrl: "https://cdn.example.com/notice.png" }))
      .toMatchObject({ enabled: true, imageUrl: "https://cdn.example.com/notice.png" });
    expect(toPublicHomeAnnouncement({ enabled: true, text: "", imageUrl: "http://example.com/notice.png" }))
      .toEqual({ enabled: false, text: "", color: "info", imageUrl: "" });
    expect(toPublicHomeAnnouncement({ enabled: true, text: "", imageUrl: "" }))
      .toEqual({ enabled: false, text: "", color: "info", imageUrl: "" });
  });

  it("管理端、公開 API 與網站首頁使用同一 announcement.imageUrl 欄位", () => {
    const settings = read("../client/src/pages/admin/AdminSettings.tsx");
    const calculator = read("./routers/calculator.ts");
    const contentRouter = read("./routers/admin/content.ts");
    const home = read("../client/src/pages/Home.tsx");

    expect(settings).toContain('label="公告圖片"');
    expect(settings).toContain("maxFiles={1}");
    expect(settings).toContain("imageUrl: urls[0] ?? \"\"");
    expect(contentRouter).toContain('key === "announcement"');
    expect(contentRouter).toContain("normalizeStoredHomeAnnouncement(value)");
    expect(calculator).toContain("toPublicHomeAnnouncement(announcementSetting?.value)");
    expect(home).toContain("config.announcement.imageUrl");
    expect(home).toContain('alt="首頁公告圖片"');
  });
});

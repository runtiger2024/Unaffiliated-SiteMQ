import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const read = (relative: string) => fs.readFileSync(path.join(root, relative), "utf8");

describe("V176 原生 App 通知偏好契約", () => {
  it("App profile bridge 只允許 Email 與 LINE 布林偏好，並將既有偏好安全回傳給本人", () => {
    const route = read("server/appApiRoute.ts");
    expect(route).toContain("notificationPrefs: u.notificationPrefs");
    expect(route).toContain('const allowedPreferenceKeys = ["email", "line"] as const');
    expect(route).toContain("通知偏好格式無效");
    expect(route).toContain("typeof value !== \"boolean\"");
  });

  it("會員中心提供中文 Email／LINE 開關，並在未綁定 LINE 時禁止啟用 LINE 偏好", () => {
    const profile = read("../piggy-mobile/app/profile.tsx");
    expect(profile).toContain("接收 Email 服務通知");
    expect(profile).toContain("接收 LINE 物流通知");
    expect(profile).toContain("disabled={!lineLinked}");
    expect(profile).toContain("appData.updateProfile({ notificationPrefs })");
  });
});

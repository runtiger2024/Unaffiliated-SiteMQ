import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const root = "/home/ubuntu";
const read = (relativePath: string) => readFileSync(path.join(root, relativePath), "utf8");

describe("V153：雙 App 啟動相容性", () => {
  it("將 Expo 原生模組鎖定在 SDK 54 相容版本", () => {
    const client = JSON.parse(read("piggy-mobile/package.json"));
    const admin = JSON.parse(read("piggy-admin-mobile/package.json"));

    expect(client.dependencies["expo-linking"]).toMatch(/^[~^]8\.0\./);
    expect(client.dependencies["expo-web-browser"]).toMatch(/^[~^]15\.0\./);
    expect(client.dependencies["expo-apple-authentication"]).toMatch(/^[~^]8\.0\./);
    expect(client.dependencies["expo-crypto"]).toMatch(/^[~^]15\.0\./);
    expect(admin.dependencies["expo-linking"]).toMatch(/^[~^]8\.0\./);
    expect(admin.dependencies["expo-web-browser"]).toMatch(/^[~^]15\.0\./);
  });

  it("讓管理端實際入口使用管理端 LINE 主登入流程", () => {
    const route = read("piggy-admin-mobile/app/admin/login.tsx");
    const login = read("piggy-admin-mobile/app/login.tsx");

    expect(route).toContain('export { default } from "../login"');
    expect(login).toContain("adminAuth.lineAppLoginUrl");
    expect(login).toContain("adminAuth.exchangeLineCode");
    expect(login).not.toContain("requestEmailOtp");
  });
});

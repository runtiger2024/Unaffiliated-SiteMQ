import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const adminRoot = path.resolve(import.meta.dirname, "../../piggy-admin-mobile");
const read = (relative: string) => fs.readFileSync(path.join(adminRoot, relative), "utf8");

describe("V363 Android 管理端登出入口", () => {
  it("在所有 AdminShell 畫面提供安全登出並回到管理端登入頁", () => {
    const shell = read("src/admin/AdminShell.tsx");
    const api = read("src/admin/adminApi.ts");
    expect(shell).toContain('accessibilityLabel="登出管理端"');
    expect(shell).toContain('router.replace("/admin/login" as any)');
    expect(shell).toContain("await adminAuth.logout()");
    expect(api).toContain("async logout() { await tokenStore.clear(); }");
  });
});

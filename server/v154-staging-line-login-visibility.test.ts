import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(path, "utf8");

describe("V154：staging LINE 主登入可見性", () => {
  it("客戶端在 staging 仍顯示 LINE 登入／註冊，白名單僅為附加入口", () => {
    const source = read("/home/ubuntu/piggy-mobile/app/login.tsx");
    expect(source).toContain('label={loading ? "LINE 登入處理中…" : "使用 LINE 登入／註冊"}');
    expect(source).toContain("白名單測試登入（僅測試用）");
    expect(source).not.toContain('appAuth.isStagingPreview ? <View accessibilityLabel="staging-preview-test-login"><PiggyButton label={loading ? "登入處理中…" : "使用預覽測試登入"}');
  });

  it("管理端在 staging 仍顯示 LINE 管理員登入，白名單僅為附加入口", () => {
    const source = read("/home/ubuntu/piggy-admin-mobile/app/login.tsx");
    expect(source).toContain('label={loading ? "LINE 登入處理中…" : "使用 LINE 管理員帳號登入"}');
    expect(source).toContain("白名單測試登入（僅測試用）");
    expect(source).not.toContain('adminAuth.isStagingPreview ? <View accessibilityLabel="staging-preview-test-login"><PiggyButton label={loading ? "登入處理中…" : "使用預覽測試登入"}');
  });
});

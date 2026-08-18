import { describe, expect, it } from "vitest";
import fs from "node:fs";

const officialUrl = "https://lin.ee/Z7Tv87f";

describe("V223 全域 LINE 官方帳號入口", () => {
  const webApp = fs.readFileSync("/home/ubuntu/piggy-code-review/client/src/App.tsx", "utf8");
  const webButton = fs.readFileSync("/home/ubuntu/piggy-code-review/client/src/components/LineFloatingButton.tsx", "utf8");
  const clientLayout = fs.readFileSync("/home/ubuntu/piggy-mobile/app/_layout.tsx", "utf8");
  const clientButton = fs.readFileSync("/home/ubuntu/piggy-mobile/src/ui/FloatingLineButton.tsx", "utf8");
  const adminShell = fs.readFileSync("/home/ubuntu/piggy-admin-mobile/src/admin/AdminShell.tsx", "utf8");
  const adminButton = fs.readFileSync("/home/ubuntu/piggy-admin-mobile/src/ui/FloatingLineButton.tsx", "utf8");

  it("網站在 App 全域外殼掛載可拖曳的 LINE 官方帳號入口", () => {
    expect(webApp).toContain("<LineFloatingButton />");
    expect(webButton).toContain(`const LINE_OFFICIAL_URL = "${officialUrl}"`);
    expect(webButton).toContain("onPointerDown={onPointerDown}");
    expect(webButton).toContain("onPointerMove={onPointerMove}");
    expect(webButton).toContain('window.open(lineUrl, "_blank", "noopener,noreferrer")');
    expect(webButton).toContain('aria-label="LINE 官方帳號"');
  });

  it("客戶端與管理端使用相同官方連結並在全域外殼掛載浮動按鈕", () => {
    expect(clientLayout).toContain("<FloatingLineButton />");
    expect(clientButton).toContain(officialUrl);
    expect(adminShell).toContain("<FloatingLineButton />");
    expect(adminButton).toContain(officialUrl);
    expect(clientButton).toContain("PanResponder");
    expect(adminButton).toContain("PanResponder");
  });
});

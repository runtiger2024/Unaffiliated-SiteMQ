import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const read = (relative: string) => fs.readFileSync(path.join(root, relative), "utf8");

describe("V174 雙 App 全域錯誤邊界契約", () => {
  it("客戶端與管理端根路由均以 ErrorBoundary 包覆導航，OTA 更新流程仍保留", () => {
    for (const relative of ["../piggy-mobile/app/_layout.tsx", "../piggy-admin-mobile/app/_layout.tsx"]) {
      const layout = read(relative);
      expect(layout).toContain('import { AppErrorBoundary } from "@/src/ui/AppErrorBoundary"');
      expect(layout).toContain("<AppErrorBoundary");
      expect(layout).toContain("Updates.checkForUpdateAsync");
      expect(layout).toContain("Updates.reloadAsync");
    }
  });
  it("復原畫面不清除憑證、提供中文重試且不顯示錯誤細節", () => {
    for (const relative of ["../piggy-mobile/src/ui/AppErrorBoundary.tsx", "../piggy-admin-mobile/src/ui/AppErrorBoundary.tsx"]) {
      const boundary = read(relative);
      expect(boundary).toContain("getDerivedStateFromError");
      expect(boundary).toContain("重新載入畫面");
      expect(boundary).toContain("登入狀態與既有資料不會因此被清除");
      expect(boundary).not.toContain("tokenStore.clear");
      expect(boundary).not.toContain("error.message");
    }
  });
});

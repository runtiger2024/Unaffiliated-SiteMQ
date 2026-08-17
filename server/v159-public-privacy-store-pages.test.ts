import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const root = "/home/ubuntu/piggy-code-review";
const read = (relative: string) => fs.readFileSync(path.join(root, relative), "utf8");

describe("V159 公開隱私與商店送審頁面", () => {
  it("保留公開隱私權網址並提供 Google Play 可匿名開啟的帳號刪除網址", () => {
    const app = read("client/src/App.tsx");
    expect(app).toContain('path="/privacy"');
    expect(app).toContain('path="/account-deletion"');
    expect(app).toContain('const AccountDeletion = lazy(() => import("./pages/AccountDeletion"))');
  });

  it("政策頁揭露實際資料類別、第三方處理與客服窗口，但不承諾未驗證的固定刪除期限", () => {
    const privacy = read("client/src/pages/Privacy.tsx");
    expect(privacy).toContain("2runtigers@gmail.com");
    expect(privacy).toContain("物流與收件資料");
    expect(privacy).toContain("付款與發票資料");
    expect(privacy).toContain("LINE 與 Apple");
    expect(privacy).toContain("未完成的物流、付款、發票、稅務");
    expect(privacy).not.toContain("30 天內刪除");
  });

  it("帳號刪除頁提供公開申請、身分核驗與依法保留例外的說明", () => {
    const deletion = read("client/src/pages/AccountDeletion.tsx");
    expect(deletion).toContain("帳號／資料刪除申請");
    expect(deletion).toContain("核驗申請人身分");
    expect(deletion).toContain("依法或為未完成交易保留");
    expect(deletion).toContain("2runtigers@gmail.com");
  });

  it("商店隱私揭露文件區分客戶端與管理端，並列出雙平台的送審核對資料", () => {
    const disclosure = read("docs/APP_STORE_PRIVACY_DISCLOSURE_PREP_2026-08-17.md");
    expect(disclosure).toContain("com.runpiggy.client");
    expect(disclosure).toContain("com.runpiggy.admin");
    expect(disclosure).toContain("App Privacy");
    expect(disclosure).toContain("Data safety");
    expect(disclosure).toContain("account-deletion");
  });

  it("關於我們頁只導向唯一的公開政策頁，避免保留互相矛盾的內嵌版本", () => {
    const about = read("client/src/pages/About.tsx");
    expect(about).toContain('href="/privacy"');
    expect(about).toContain("隱私權政策已統一於公開頁面維護");
    expect(about).not.toContain("const PRIVACY_POLICY =");
  });
});

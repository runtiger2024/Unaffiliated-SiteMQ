import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const root = "/home/ubuntu";
const read = (relative: string) => fs.readFileSync(path.join(root, relative), "utf8");

describe("V158 管理端新角色 LINE 登入", () => {
  it("App OAuth 交換碼會接受具有效管理權限的新指派使用者，並拒絕無權限會員", () => {
    const source = read("piggy-code-review/server/services/appOAuthHandoff.ts");
    expect(source).toContain('import { getUserPermissions } from "../db/system"');
    expect(source).toContain("const permissions = await getUserPermissions(user.id)");
    expect(source).toContain("if (permissions.length === 0) throw new Error");
    expect(source).toContain('"此 LINE 帳號未具備管理端權限"');
  });

  it("管理端根路由會等待 SecureStore token 與工作區，再導向總覽、倉庫或登入頁", () => {
    const source = read("piggy-admin-mobile/app/index.tsx");
    expect(source).toContain("void Promise.all([tokenStore.access(), tokenStore.workspace()])");
    expect(source).toContain('workspace === "warehouse" ? "/admin/warehouse" : "/admin/dashboard"');
    expect(source).toContain(': "/admin/login"');
    expect(source).not.toContain('return <Redirect href={"/admin/login" as any} />;');
  });
});

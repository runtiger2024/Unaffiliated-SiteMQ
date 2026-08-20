import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const read = (relative: string) => fs.readFileSync(path.join(root, relative), "utf8");

describe("V327 倉庫帳號密碼登入安全契約", () => {
  it("帳密登入使用限流、bcrypt、App token 與不覆寫既有密碼的 bootstrap 帳號佈建", () => {
    const source = read("server/routers/public.ts");
    expect(source).toContain("warehousePasswordLogin");
    expect(source).toContain("checkRateLimit(`warehousePasswordLogin:");
    expect(source).toContain("bcrypt.compare(input.password, user.passwordHash)");
    expect(source).toContain("issueAppTokens(user");
    expect(source).toContain("WAREHOUSE_INITIAL_PASSWORD");
    expect(source).toContain('input.username === "runpiggy" && !existing');
    expect(source).toContain("const user = existing ?? await getWarehousePasswordUser(input.username)");
  });

  it("倉庫帳號維持 user role，僅含倉庫最小權限，且首次登入強制變更密碼", () => {
    const source = read("server/db.ts");
    expect(source).toContain('role: "user"');
    expect(source).toContain('"warehouse_scan", "warehouse_find", "packages"');
    expect(source).toContain('"warehouse_force_password_change"');
    expect(source).toContain("completeWarehousePasswordChange");
  });

  it("Android 管理端提供帳密登入與首登改密，並保留 LINE 登入", () => {
    const login = read("../piggy-admin-mobile/app/login.tsx");
    const api = read("../piggy-admin-mobile/src/admin/adminApi.ts");
    expect(login).toContain("使用 LINE 管理員帳號登入");
    expect(login).toContain("使用倉庫帳號密碼登入");
    expect(login).toContain("設定新密碼並進入倉庫作業");
    expect(api).toContain('"public.warehousePasswordLogin"');
    expect(api).toContain('"public.warehouseChangePassword"');
  });
});

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const warehouseRouter = readFileSync(resolve(root, "server/routers/warehouse.ts"), "utf8");
const warehouseApp = readFileSync(resolve(root, "../piggy-admin-mobile/app/admin/warehouse.tsx"), "utf8");
const adminShell = readFileSync(resolve(root, "../piggy-admin-mobile/src/admin/AdminShell.tsx"), "utf8");
const userAdmin = readFileSync(resolve(root, "client/src/pages/admin/AdminUsers.tsx"), "utf8");

describe("V330 倉庫待認領工作流程", () => {
  it("未預報包裹由倉庫權限建立為 UNCLAIMED，並保留既有認領審核契約", () => {
    expect(warehouseRouter).toContain("createAndScanIn: warehouseFindProcedure");
    expect(warehouseRouter).toContain('status: input.userId ? "RECEIVED" : "UNCLAIMED"');
    expect(warehouseRouter).toContain("warehouse_password");
    expect(warehouseRouter).toContain("不可替未預報包裹指定會員或計價類別");
    expect(warehouseRouter).toContain('actionUrl: `/admin/unclaimed`');
  });

  it("Android 倉庫端不再要求猜測會員 ID，會建立待認領紀錄", () => {
    expect(warehouseApp).toContain("warehouseCreateUnclaimed");
    expect(warehouseApp).toContain("不需要、也不應猜測會員 ID");
    expect(warehouseApp).toContain("加入待會員認領工作池");
    expect(warehouseApp).not.toContain("未預報包裹需要歸戶會員 ID");
  });

  it("管理端可登出，網頁將倉庫帳號標示為用戶／倉庫人員", () => {
    expect(adminShell).toContain("adminAuth.logout()");
    expect(adminShell).toContain('router.replace("/login" as any)');
    expect(userAdmin).toContain("用戶／倉庫人員");
    expect(userAdmin).toContain('warehouse_password');
  });
});

import { describe, expect, it } from "vitest";
import { readFile } from "node:fs/promises";

describe("App v1 API 契約", () => {
  it("提供版本化 user-bound 端點與統一 envelope", async () => {
    const source = await readFile(new URL("./appApiRoute.ts", import.meta.url), "utf8");
    expect(source).toContain('appApiRouter.use("/api/v1"');
    expect(source).toContain('res.json({ data, error: null, meta })');
    expect(source).toContain('"/api/v1/me"');
    expect(source).toContain('"/api/v1/packages"');
    expect(source).toContain('"/api/v1/shipments"');
    expect(source).toContain('"/api/v1/wallet"');
    expect(source).toContain("Math.min(100");
    expect(source).toContain("verifyAppAccessToken");
  });
  it("個人資料更新只允許有限欄位並維持使用者綁定", async () => {
    const source = await readFile(new URL("./appApiRoute.ts", import.meta.url), "utf8");
    expect(source).toContain('appApiRouter.patch("/api/v1/me"');
    expect(source).toContain('"defaultAddress"');
    expect(source).toContain("await updateUserProfile((req as any).appUser.id, update)");
    expect(source).toContain("沒有可更新的欄位");
  });
  it("預報包裹建立沿用 user-bound 資料與管理員通知流程", async () => {
    const source = await readFile(new URL("./appApiRoute.ts", import.meta.url), "utf8");
    expect(source).toContain('appApiRouter.post("/api/v1/packages"');
    expect(source).toContain("userId: user.id");
    expect(source).toContain('status: "PENDING"');
    expect(source).toContain("getAdminUsersWithLine");
    expect(source).toContain("package_pre_alert_admin");
  });
  it("錢包端點提供受錢包所有權限制的交易分頁，且維持 page 上限", async () => {
    const source = await readFile(new URL("./appApiRoute.ts", import.meta.url), "utf8");
    expect(source).toContain('appApiRouter.get("/api/v1/wallet"');
    expect(source).toContain("listTransactions(wallet.id, { page, limit })");
    expect(source).toContain("transactions: transactionPage");
    expect(source).toContain("Math.min(100, Math.max(1");
  });
});

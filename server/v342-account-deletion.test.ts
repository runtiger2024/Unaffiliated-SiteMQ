import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

describe("V342 App 內帳戶刪除", () => {
  it("提供受 Bearer／session 保護的 DELETE /api/v1/me，僅要求明確確認而不要求客服、Email 或密碼", async () => {
    const source = await readFile(new URL("./appApiRoute.ts", import.meta.url), "utf8");
    expect(source).toContain('appApiRouter.delete("/api/v1/me"');
    expect(source).toContain('req.body?.confirmed !== true');
    expect(source).toContain('await deleteUserById(user.id)');
    expect(source).toContain('"CONFIRMATION_REQUIRED"');
    expect(source).not.toContain('deleteAccountPassword');
  });

  it("會在交易中移除原生 refresh token、推播裝置、OAuth handoff 與外部身份，避免刪除後仍可登入", async () => {
    const source = await readFile(new URL("./db/users.ts", import.meta.url), "utf8");
    expect(source).toContain('tx.delete(appRefreshTokens).where(eq(appRefreshTokens.userId, userId))');
    expect(source).toContain('tx.delete(appPushDevices).where(eq(appPushDevices.userId, userId))');
    expect(source).toContain('tx.delete(appOAuthHandoffs).where(or(');
    expect(source).toContain('tx.delete(userExternalIdentities).where(eq(userExternalIdentities.userId, userId))');
    expect(source).toContain('tx.delete(users).where(eq(users.id, userId))');
  });

  it("已入庫但未加入集運單的包裹只允許補交商品照片與商品連結，不能修改倉庫既有資料", async () => {
    const source = await readFile(new URL("./routers/packages.ts", import.meta.url), "utf8");
    expect(source).toContain('pkg.status !== "PENDING" && pkg.status !== "RECEIVED"');
    expect(source).toContain('const receivedAllowedFields = new Set(["productUrl", "productImages"])');
    expect(source).toContain('已入庫包裹僅可補交商品照片與商品連結');
    expect(source).toContain('z.array(z.string().url("商品照片網址格式無效")).min(1');
  });
});

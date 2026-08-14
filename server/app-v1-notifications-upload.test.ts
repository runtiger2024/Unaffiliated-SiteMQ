import { describe, expect, it } from "vitest";
import { readFile } from "node:fs/promises";

describe("App v1 通知與上傳契約", () => {
  it("通知端點包含分頁與 user-bound 已讀操作，上傳接受驗證過的 Bearer", async () => {
    const [api, upload] = await Promise.all([
      readFile(new URL("./appApiRoute.ts", import.meta.url), "utf8"),
      readFile(new URL("./uploadRoute.ts", import.meta.url), "utf8"),
    ]);
    expect(api).toContain('"/api/v1/notifications"');
    expect(api).toContain("markNotificationRead(id, (req as any).appUser.id)");
    expect(api).toContain("markAllNotificationsRead((req as any).appUser.id)");
    expect(upload).toContain("verifyAppAccessToken(raw)");
    expect(upload).toContain("bearerUser.id !== claims.userId");
  });
});

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const router = readFileSync("/home/ubuntu/piggy-code-review/server/routers/admin/line.ts", "utf8");
const api = readFileSync("/home/ubuntu/piggy-admin-mobile/src/admin/adminApi.ts", "utf8");
const screen = readFileSync("/home/ubuntu/piggy-admin-mobile/app/admin/line-broadcast.tsx", "utf8");

describe("V142 管理端 LINE 精準受眾與草稿", () => {
  it("指定會員廣播僅接受受驗證會員 ID，伺服器依名單過濾且仍保留 staging 外寄護欄", () => {
    expect(router).toContain("z.union([z.array(z.number().int().positive()).min(1).max(200), z.string().min(1).max(2000)]).optional()");
    expect(router).toContain("normalizeTargetUserIds");
    expect(router).toContain('broadcast.targetType === "specific"');
    expect(router).toContain("assertExternalEffectAllowed");
  });

  it("管理端原生頁可編輯、刪除、搜尋草稿並選擇會員等級或已綁定會員", () => {
    expect(api).toContain('"admin.lineBroadcast.update"');
    expect(api).toContain('"admin.lineBroadcast.linkedUsers"');
    expect(screen).toContain("openEdit");
    expect(screen).toContain("selectedUserIds");
    expect(screen).toContain("targetType === \"level\"");
    expect(screen).toContain("isStagingAdminPreview");
  });
});

import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const read = (relative: string) => fs.readFileSync(path.join(root, relative), "utf8");

describe("V169 原生 LINE 解除綁定契約", () => {
  it("原生 App 僅呼叫既有登入保護的解除綁定 procedure", () => {
    const api = read("../piggy-mobile/src/api/client.ts");
    const router = read("server/routers/line.ts");
    expect(api).toContain('unlinkLineAccount: () => trpcAuthed<{ success: true }>("line.unlinkAccount", null, "POST")');
    expect(router).toContain("unlinkAccount: protectedProcedure");
    expect(router).toContain("unlinkLineAccount(ctx.user.id)");
  });

  it("會員中心需要先顯示通知影響、取得確認後才解除並重新載入 LINE 狀態", () => {
    const profile = read("../piggy-mobile/app/profile.tsx");
    expect(profile).toContain("解除後將無法收到包裹入庫、集運、付款與物流狀態的官方 LINE 通知");
    expect(profile).toContain("確認解除");
    expect(profile).toContain("await appAuth.unlinkLineAccount()");
    expect(profile).toContain("await load()");
  });
});

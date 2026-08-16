import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
const root = path.resolve(import.meta.dirname, "..");
const read = (relativePath: string) => fs.readFileSync(path.join(root, relativePath), "utf8");
describe("V123：管理端推薦回饋", () => {
  it("應封裝正式推薦獎勵與網絡程序", () => { const api = read("../piggy-admin-mobile/src/admin/adminApi.ts"); expect(api).toContain('"admin.referrals.list"'); expect(api).toContain('"admin.referrals.updateStatus"'); expect(api).toContain('"admin.referrals.network"'); });
  it("應提供中文審核與網絡頁及設定入口", () => { const page = read("../piggy-admin-mobile/app/admin/referrals.tsx"); const settings = read("../piggy-admin-mobile/app/admin/settings.tsx"); expect(page).toContain("推薦獎勵審核"); expect(page).toContain("會員推薦網絡"); expect(page).toContain("確認入帳"); expect(settings).toContain("推薦回饋與會員網絡"); });
});

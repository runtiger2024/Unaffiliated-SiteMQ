import { describe, expect, it } from "vitest";
import fs from "node:fs"; import path from "node:path";
const root = path.resolve(import.meta.dirname, ".."); const read = (relativePath: string) => fs.readFileSync(path.join(root, relativePath), "utf8");
describe("V128：管理端會員等級", () => {
  it("應封裝正式會員等級清單、儲存、刪除與手動指派程序", () => { const api = read("../piggy-admin-mobile/src/admin/adminApi.ts"); for (const procedure of ["memberLevels.adminList", "memberLevels.upsert", "memberLevels.delete", "memberLevels.setUserLevel"]) expect(api).toContain(procedure); });
  it("應提供中文等級設定、權益與手動指派入口", () => { const page = read("../piggy-admin-mobile/app/admin/member-levels.tsx"); const settings = read("../piggy-admin-mobile/app/admin/settings.tsx"); expect(page).toContain("新增會員等級"); expect(page).toContain("手動指派會員等級"); expect(page).toContain("運費折扣"); expect(settings).toContain("會員等級與權益"); });
});

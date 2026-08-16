import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
const root = path.resolve(import.meta.dirname, "..");
const read = (relativePath: string) => fs.readFileSync(path.join(root, relativePath), "utf8");
describe("V125：客戶端筆記社群", () => {
  it("應封裝正式筆記、按讚與留言程序", () => { const api = read("../piggy-mobile/src/api/client.ts"); for (const procedure of ["notes.list", "notes.create", "notes.update", "notes.toggleLike", "notes.myLikes", "notes.comments.list", "notes.comments.create"]) expect(api).toContain(procedure); });
  it("應提供原生瀏覽、發表、按讚、留言與會員中心入口", () => { const page = read("../piggy-mobile/app/notes.tsx"); const profile = read("../piggy-mobile/app/profile.tsx"); expect(page).toContain("發表筆記"); expect(page).toContain("送出留言"); expect(page).toContain("按讚"); expect(profile).toContain("我的筆記與社群"); });
});

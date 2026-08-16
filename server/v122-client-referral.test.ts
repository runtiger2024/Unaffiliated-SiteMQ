import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
const root = path.resolve(import.meta.dirname, "..");
const read = (relativePath: string) => fs.readFileSync(path.join(root, relativePath), "utf8");
describe("V122：客戶端推薦回饋", () => {
  it("應封裝正式推薦碼、回饋、介紹人與分享程序", () => { const api = read("../piggy-mobile/src/api/client.ts"); for (const procedure of ["referral.getConfig", "referral.getMyCode", "referral.myRewards", "referral.myReferrer", "referral.useCode", "referral.getShareLink"]) expect(api).toContain(procedure); });
  it("應提供推薦碼複製、分享、套用與回饋紀錄的原生頁及會員中心入口", () => { const page = read("../piggy-mobile/app/referral.tsx"); const profile = read("../piggy-mobile/app/profile.tsx"); expect(page).toContain("分享邀請連結"); expect(page).toContain("套用推薦碼"); expect(page).toContain("推薦回饋紀錄"); expect(profile).toContain("推薦好友"); });
});

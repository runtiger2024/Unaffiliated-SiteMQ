import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const read = (relative: string) => fs.readFileSync(path.join(root, relative), "utf8");

describe("V171 原生會員預設收件與發票資料契約", () => {
  it("App /me 只回傳既有 user-bound 預設欄位，更新仍採既有白名單與長度限制", () => {
    const api = read("server/appApiRoute.ts");
    expect(api).toContain("defaultAddress: u.defaultAddress");
    expect(api).toContain("defaultTaxId: u.defaultTaxId");
    expect(api).toContain("defaultInvoiceTitle: u.defaultInvoiceTitle");
    expect(api).toContain('["name", "phone", "defaultAddress", "defaultTaxId", "defaultInvoiceTitle"]');
    expect(api).toContain('key === "defaultAddress" ? 500');
  });
  it("會員中心以現有 updateProfile 儲存預設地址與發票資料，且提示僅為建立訂單時的預設值", () => {
    const profile = read("../piggy-mobile/app/profile.tsx");
    const client = read("../piggy-mobile/src/api/client.ts");
    expect(profile).toContain("預設收件地址（選填）");
    expect(profile).toContain("預設統一編號（選填）");
    expect(profile).toContain("預設發票抬頭（選填）");
    expect(profile).toContain("實際開立前請在訂單中再次確認");
    expect(client).toContain("defaultInvoiceTitle?: string");
  });
});

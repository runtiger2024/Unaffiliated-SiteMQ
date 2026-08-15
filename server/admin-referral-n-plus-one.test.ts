import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

describe("管理端推薦獎勵清單查詢效能", () => {
  for (const file of ["routers/admin/finance.ts", "routers/admin/index.ts"]) {
    it(`${file} 以單次批次查詢補齊被推薦人資料`, () => {
      const source = readFileSync(resolve(__dirname, file), "utf-8");
      expect(source).toContain("getUsersByIds");
      expect(source).toContain("const referredUsers = await getUsersByIds(result.data.map");
      expect(source).toContain("const referredById = new Map(referredUsers.map");
      expect(source).not.toContain("result.data.map(async (r: any) => {");
      expect(source).not.toContain("await getUserById(r.referredId)");
    });
  }
});

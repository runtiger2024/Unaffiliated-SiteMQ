import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

describe("推薦獎勵清單查詢效能", () => {
  it("使用單次批次使用者查詢 enrichment，而非每筆獎勵執行 getUserById", () => {
    const router = readFileSync(resolve(__dirname, "routers/referral.ts"), "utf-8");
    const legacyDb = readFileSync(resolve(__dirname, "db.ts"), "utf-8");
    expect(legacyDb).toContain("export async function getUsersByIds(ids: number[])");
    expect(legacyDb).toContain("where(inArray(users.id, uniqueIds))");
    expect(router).toContain("const referredUsers = await getUsersByIds(");
    expect(router).toContain("const referredById = new Map(referredUsers.map");
    expect(router).not.toContain("await Promise.all(rewards.map(async");
    expect(router).not.toContain("const referred = await getUserById(r.referredId)");
  });
});

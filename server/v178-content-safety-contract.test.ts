import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

describe("V178 使用者內容安全契約", () => {
  it("具備封鎖與檢舉資料模型、唯一檢舉防重與待審核索引", () => {
    const schema = read("drizzle/schema.ts");
    expect(schema).toContain('pgTable(\n  "user_blocks"');
    expect(schema).toContain('pgTable(\n  "content_reports"');
    expect(schema).toContain("contentReports_reporter_target_unique");
    expect(schema).toContain("contentReports_status_createdAt_idx");
  });

  it("筆記 router 僅允許登入使用者檢舉或封鎖，且過濾已封鎖作者", () => {
    const router = read("server/routers/notes.ts");
    expect(router).toContain("report: protectedProcedure");
    expect(router).toContain("blockUser: protectedProcedure");
    expect(router).toContain("excludedUserIds");
    expect(router).toContain("不能檢舉自己的內容");
  });

  it("筆記 router 與內容資料層維持 blockUser 命名匯出契約", () => {
    const router = read("server/routers/notes.ts");
    const content = read("server/db/content.ts");
    expect(router).toContain('from "../db/content"');
    expect(content).toContain("export async function blockUser(");
    expect(content).toContain("export async function unblockUser(");
  });

  it("管理端內容安全結案具 adminProcedure 與活動日誌，原生端有檢舉、封鎖及下架入口", () => {
    const admin = read("server/routers/admin/index.ts");
    const mobile = read("../piggy-mobile/app/notes.tsx");
    const adminMobile = read("../piggy-admin-mobile/app/admin/notes.tsx");
    expect(admin).toContain("contentSafety: router");
    expect(admin).toContain("RESOLVE_CONTENT_REPORT");
    expect(mobile).toContain("reportContent");
    expect(mobile).toContain("blockCommunityUser");
    expect(adminMobile).toContain("下架並結案");
  });
});
